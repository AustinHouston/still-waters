// app.js — Still Waters: a few verses a week, practiced every day, at a lake dock.
// Every verse is a fish under the dock; getting it right lands it.
// The fish are real freshwater species, drawn in fish-1.js to fish-6.js (window.FISH).
// A caught fish keeps growing as its verse is practiced, and the best can be hung in the cabin.
// The five tabs: History (weeks, months, year), Games (games.js), Today (the dock), Friends (friends.js) and Trophies (the cabin), which shares its tab with Awards.
// Off them: Add (next week, this week and his lures), from Today and History, and Settings, from Today and Add.
//
// All state is one plain JSON object (see seed()). It is saved through store.load/store.save, which hand it to persist.js.
(function () {
  'use strict';

  const KEY = 'stillwaters.state.v1';
  const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const PIP_DAYS = [1, 3, 5];      // days practiced to earn pip 1, 2 and 3; at three pips the fish is caught for good
  const GROW_DAYS = [5, 9, 14, 21, 30]; // days practiced for a caught fish to be size 1 to 5 (size 1 is the day it is caught)
  const MAX_PER_WEEK = 6;
  const NEW_DAYS = 7;              // days with something landed before the first words of help go
  const LURES = [['lure_red', 'Red'], ['lure_orange', 'Orange'], ['lure_yellow', 'Yellow'], ['lure_green', 'Green'], ['lure_teal', 'Teal'], ['lure_blue', 'Blue'], ['lure_purple', 'Purple'], ['lure_pink', 'Pink'], ['lure_white', 'White'], ['lure_brown', 'Brown']];
  const LURE_NAME_MOST = 24;       // characters in the name of a lure, as in persist.js
  const TRAY_MOST = 6;             // verses a tray of the tackle box shows before it is opened
  const LURE_MARKS = 3;            // lures drawn beside a fish; past that a number says how many more
  const UNDO_MS = 5000;            // how long a removed verse can be put back from its own row
  const FADE_STEPS = 4;            // from the whole verse to every word gone
  const LONG_TEXT = 110;           // characters from which the verse steps down a type size
  const XLONG_TEXT = 260;          // and from which it steps down again; past what fits, the card scrolls
  const SHOAL_ROW = 7;             // fish of a session that fit in one row of finger-sized targets
  const WEEK_DONE_DAYS = 5;        // met days that count a week as completed
  const SEED_DAYS = 118;           // how far back the made-up history goes
  // The way to knowing a verse by heart. cue is what to do before the card is turned, tool the exercise that goes with the step.
  const STEPS = [
    { id: 'read', label: 'Read', cue: 'Read it aloud', tool: 'listen', toolLabel: 'Listen' },
    { id: 'fade', label: 'Fade', cue: 'Say it, gaps and all', next: 'a few words fade', tool: 'blanks', toolLabel: 'Fill in' },
    { id: 'letters', label: 'Letters', cue: 'Say it from the letters', next: 'only first letters', tool: 'type', toolLabel: 'Type' },
    { id: 'heart', label: 'Memory', cue: 'Say it from memory', next: 'from memory', tool: 'say', toolLabel: 'Say it' }
  ];
  const FADE_FROM = 2;             // Fade starts with half the words gone
  const HINT_WORDS = 3;
  const MISSES = 2;                // wrong keys before the first letter shows
  const SLIDE = { duration: 340, easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)' }; // one card giving way to the next
  const SWIPE_AT = 0.22;           // of the card's width: past this, letting go moves on
  const SWIPE_SPEED = 0.35;        // pixels a millisecond: a flick moves on from anywhere
  const DECK_GAP = 28;
  const ANSWER_GAP_MS = 350;       // a second tap this soon was meant for the card that just left
  const ROUTES = ['history', 'games', 'today', 'friends', 'trophies', 'awards', 'add', 'settings', 'usage'];
  const TABS = { history: 'History', games: 'Games', today: 'Today', friends: 'Friends', trophies: 'Trophies' }; // the bar at the bottom, and where Add can be left for
  const MOVED = { week: ['history', 'weeks'], year: ['history', 'year'], wall: ['trophies'] }; // where the old addresses live now
  const VIEWS = [['weeks', 'Weeks'], ['months', 'Months'], ['year', 'Year']];                 // the three ways to look at History
  const WEEKS_PAGE = 8;    // weeks of History drawn at a time
  const GAUGE_SEGS = 20;   // segments in a usage meter
  const GAUGE_WARN = 0.7;  // a meter turns amber from here
  const GAUGE_BAD = 0.9;   // and red from here

  // ---------- the lake ----------
  const ROSTER = window.FISH || [];   // every species in the lake: [{ id, name, rows }]
  const NET_FULL = ROSTER.length;     // a full net is one of each (153 of them, as in John 21:11)
  const SPECIES = {};
  ROSTER.forEach((f) => { SPECIES[f.id] = f; });
  // Rare and legendary species (rarity.js). A new verse meets one now and then: about 1 in 8 is rare, 1 in 40 legendary.
  const LEGEND_ODDS = 1 / 40;
  const RARE_ODDS = 1 / 8;
  const TIER_WORD = { rare: 'Rare', legend: 'Legendary' };
  const TIER_TOKEN = { rare: 'brass', legend: 'gold' }; // the edge each wears, a token in app.css
  const TIERS = {};
  Object.keys(TIER_WORD).forEach((t) => { ((window.RARITY && window.RARITY[t]) || []).forEach((f) => { TIERS[f] = t; }); });
  const GLINT_FRAMES = 40; // of 100 ms: light crosses a special fish's shadow in the first dozen, and the rest is dark
  const GLINT_STILL = 6;   // the frame shown under reduced motion
  const PHASES = ['dawn', 'day', 'golden', 'dusk', 'night'];
  const PHASE_WORD = { dawn: 'Dawn', day: 'Midday', golden: 'Golden hour', dusk: 'Dusk', night: 'Night' };
  const PREVIEW_MS = 10000; // how long another hour is shown after a tap on the picture
  const PREVIEW_HOUR = { dawn: 6.5, day: 12, golden: 17, dusk: 19.4, night: 23 }; // the hour shown while previewing a phase
  const SCENE_W = 125;     // scene pixels across a 375px phone, so 3 screen pixels each
  const UNDER = 26;        // rows of water under the surface, where the fish swim
  const DOCK_RISE = 10;    // the dock's top surface, in rows above the water
  const DOCK_TILES = 4;    // 16px tiles from the left edge; the last one is dock_end
  const SEAT_ROW = 22;     // the row of the angler sprite that rests on the dock
  const SEAT_COL = 12;     // the column of the angler sprite where the dock ends
  const BODY_INSET = 22;   // sun and moon stay this far from the left edge, clear of the lantern's post
  const RILL_H = 32;       // the strip of water on the practice screen, in rows
  const RILL_SURFACE = 16; // its waterline; the rows above are air for the fish to leap into
  const WALL_PX = 3;       // the trophy wall's pixel grid in CSS px: planks, window and lantern are drawn at 3x
  const FIX_ROWS = 50;     // rows of the strip across the top of the wall that holds the window and the lantern
  const PLATE_H = 15;      // a brass plate, in CSS px, without its frame
  const PLATE_PAD = 8;       // beside the reference, with room for the two pins
  const PLATE_GAP = 6;     // from the fish down to its plate
  const WALL_MIN = 504;    // the least height of the cabin's wall, as in app.css; a shorter window scrolls it
  const WALL_FULL = 'The wall is full. Take one down first.';
  const DUSTY_DAYS = [30, 60]; // days without practice after which a plaque has a cobweb, and a bigger one
  const DUST_GAPS = 3;     // words to fill in to dust it off
  const DUST_WORD = 4;     // letters a word needs to be worth asking for, while there are such words
  const DUSTED_MS = 1100;  // the whole verse is shown again this long before the wall comes back
  const GUEST_SCALES = [4, 3, 2]; // how large a friend's fish are drawn: his card does not say how big they have grown
  const GUEST_ASIDE = 90;  // CSS px a friend's plaque may step aside before all of them are drawn smaller instead
  const SWITCH_ROOM = 56;  // the switch over the wall, with a little air under it: nothing hangs there
  const HIT = 44;          // the smallest box a finger can be asked to hit
  const DRAG_START = 6;    // a press that moves further than this is a drag, not a tap
  const HOLD_MS = 350;     // how long a verse's row is held before it lifts; a finger that moves sooner is scrolling
  const EDGE = 64;         // how near the top or bottom a carried row makes the list scroll, in CSS px
  const CATCH_MS = 900;
  const DIP_MS = 140;      // the bobber goes under
  const RISE_MS = 320;     // and the fish comes out
  const FIGHT_MS = { rare: 900, legend: 1150 }; // how long a special fish pulls before it comes up
  const SHOW_MS = { rare: 2500, legend: Infinity }; // how long it is held up, with its name; a legendary one until he taps
  const KEPT_MS = 300;     // and a little longer when it is caught for good
  const SKIP_AFTER = 300;  // a tap this soon belongs to the button that landed it, not to the picture
  const FLEE_MS = 420;
  const SCENE_MIN = 184;   // the least height, in CSS px, that keeps the man and the lantern in the picture
  const SCENE_LEAST = 170; // and on a short phone, where the man's hat meets the top
  const TEXT_MOST = 1.3;   // the largest step up in text size
  const VERSE_MOST = 2;    // and for the verses themselves, which can scroll
  const TICK_MS = 250;
  const IDLE_MS = 10 * 60 * 1000; // a session left alone this long past midnight is over; one in use finishes on the day it began
  // What the canvases need per phase. Water and page colours are tokens in app.css. wall is the shade laid over the trophy wall's wood.
  // What the lake remembers and answers (scene-view.js draws it).
  const STARS_KEY = 'stillwaters.stars.v1'; // the verses whose star has come out on this phone. Only a moment hangs on it, so it is no part of the record
  const STARS_AT_ONCE = 3;   // new stars that come up out of the water one after the other; any more are simply there
  const STAR_WAIT = 900;     // before the first, so that he is looking
  const STAR_GAP = 2600;     // from one to the next
  const NAMED_MS = 4200;     // how long a new star's verse is shown beside it
  // How the fish on the practice strip answers: it keeps nearer the float the more of the verse is there, and takes it when all of it is.
  const PULL_MOST = 0.85;    // how near it comes before the last word, where 1 is at the float
  const PULL_FROM = [45, 80]; // art pixels to the right of the float, where there is room: it goes to and fro between these while there are words to find, and nearer by its pull
  const PULL_TURNED = 0.6;   // the card turned to check: it is close, and waits for his answer
  const PULL_MS = 460;       // from one place to the next
  const SPOOK_MS = 760;      // a miss: off, and back to where it was
  const SPOOK_PX = 13;
  const TAKE_MS = 620;       // the float goes under
  const SKY = {
    dawn: { bands: ['#3a3f7a', '#6b5a9a', '#b8749a', '#f0a08a', '#ffd9a0'], tint: 'rgba(92, 62, 112, 0.34)', far: 'rgba(132, 104, 156, 0.6)', cloud: 'rgba(255, 190, 170, 0.75)', cloudAlpha: 0.9, stars: 0.25, glow: 0.55, wall: 'rgba(70, 48, 96, 0.22)' },
    day: { bands: ['#3f8fd8', '#62aee8', '#8ecaf2', '#b9e0f7', '#e2f3fb'], tint: 'rgba(0, 0, 0, 0)', far: 'rgba(160, 204, 232, 0.36)', cloud: 'rgba(255, 255, 255, 0)', cloudAlpha: 1, stars: 0, glow: 0.2, wall: 'rgba(0, 0, 0, 0)' },
    golden: { bands: ['#4a78bc', '#8b9cc6', '#e39a6c', '#f5ab5c', '#ffd98a'], tint: 'rgba(255, 150, 60, 0.22)', far: 'rgba(196, 116, 70, 0.52)', cloud: 'rgba(255, 186, 120, 0.6)', cloudAlpha: 1, stars: 0, glow: 0.35, wall: 'rgba(255, 150, 60, 0.14)' },
    dusk: { bands: ['#1f2452', '#4a3470', '#8a4a80', '#d9647a', '#f7a26a'], tint: 'rgba(58, 30, 92, 0.46)', far: 'rgba(52, 34, 84, 0.74)', cloud: 'rgba(150, 90, 140, 0.8)', cloudAlpha: 0.8, stars: 0.5, glow: 0.8, wall: 'rgba(48, 26, 80, 0.34)' },
    night: { bands: ['#0b0e24', '#11163a', '#182050', '#1f2a62', '#2a3a78'], tint: 'rgba(10, 16, 48, 0.62)', far: 'rgba(10, 14, 40, 0.84)', cloud: 'rgba(28, 38, 86, 0.88)', cloudAlpha: 0.55, stars: 1, glow: 1, wall: 'rgba(12, 14, 44, 0.5)' },
  };
  // The painted scene's own average sky and water, for the moment before its pictures are in, and the top row of its sky; its water is 52 rows of 2 CSS px.
  const PAINT = { dawn: ['#a1a8c4', '#adb1c4', '#8e9bb9'], day: ['#afcbca', '#9fb6b1', '#9dbfc4'], golden: ['#caa775', '#b3917b', '#b79a78'], dusk: ['#6f6688', '#717086', '#4d5477'], night: ['#232b51', '#2e375b', '#1c2247'] };
  const PAINT_UNDER = 104;
  const CLOSE_X = 90;      // where the close view of the painted lake begins, in its own pixels: the end of the dock, and the open water past it
  const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = calm.matches;
  calm.addEventListener('change', () => { reduced = calm.matches; });

  const root = document.documentElement;
  root.classList.toggle('athome', !!navigator.standalone || window.matchMedia('(display-mode: standalone)').matches);
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const app = document.getElementById('app');
  const view = document.getElementById('view');
  const cta = document.getElementById('cta');
  const nav = document.getElementById('nav');
  const practice = document.getElementById('practice');
  const sheet = document.getElementById('sheet');

  let state;
  const trays = new Set();  // the trays of the tackle box opened all the way
  let sheetView = null;   // null, { kind: 'add' }, { kind: 'fish', id, note, back }, { kind: 'species' }, { kind: 'hang' }, { kind: 'dust', ... }, see `openDust`, or a lure's, see `openLure`
  let sheetDrawn = null;  // the one that is on the page now
  let route = 'today';
  let addFrom = 'today';  // the tab that Add was opened from, which its arrow goes back to
  let usageFrom = 'settings'; // and the same for the API calls screen, which Settings and Friends both lead to
  let justDusted = null;  // the verse whose plaque was just dusted off, so its cobweb can fly
  practice.setAttribute('role', 'dialog');
  practice.setAttribute('aria-modal', 'true');
  const spoken = document.createElement('p'); // says which card came up, for a screen reader
  spoken.className = 'spoken';
  spoken.setAttribute('aria-live', 'polite');
  app.appendChild(spoken);
  let drag = null;        // a trophy being pressed or dragged: { el, id, pid, x0, y0, left0, top0, moved }
  let dragEndedAt = 0;    // so the click that follows a drag does not open the fish
  let carry = null;       // a verse's row being pressed or carried to another place: see `reordering`
  let justHung = null;    // the verse whose fish was just hung, so it can settle onto the wall
  let moving = null;      // the verse whose trophy was picked up with Move and waits for a tap on the wall
  let shifted = {};       // trophies drawn a little aside for this visit, because the wall is another size today: id -> { left, top }
  let caps = {};          // and the most screen pixels per sprite pixel there is room for: { all, [id] }
  let netOpen = false;    // whether Today's review fish are spread out
  let histView = 'weeks'; // which of VIEWS History shows
  let histYear = null;    // the year in its Year view; null is this one
  let dayOpen = null;     // the day whose card is open in its Weeks or Months view, as openDay made it
  let justAdded = null;   // { key, id }: the verse just chosen on Add, so its row can drop into place
  let preview = null;     // a phase being previewed for this visit; null follows the clock
  let phase = null;
  let themed = null;      // the theme the page is drawn in, and whether light or dark
  let rillAnim = null;    // { kind: 'catch' | 'flee' | 'special', id, t0, done }
  const tok = {};         // water colours read from the CSS tokens of the current phase

  // ---------- storage ----------
  // persist.js (window.Persist) keeps the save: on this phone, with a copy on the server. Without it, localStorage alone.
  const store = {
    load() { // { status: 'ok' | 'empty' | 'bad', state, badKey }
      if (window.Persist) return window.Persist.load();
      let raw = null;
      try {
        raw = localStorage.getItem(KEY);
        const s = JSON.parse(raw);
        return { status: s ? 'ok' : 'empty', state: s };
      } catch (e) {
        try { if (raw) localStorage.setItem(KEY + '.bad', raw); } catch (err) { /* storage blocked: there is nothing to keep it in */ }
        return { status: 'empty', state: null };
      }
    },
    save(s) { // whether the phone took it
      if (window.Persist) return window.Persist.save(s) !== false;
      try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; }
    },
  };
  function save() {
    counts = null;
    stateSaved = store.save(state);
    showSaved(stateSaved);
  }
  // When the phone refuses a save, one line says so on every screen until one succeeds: what is on screen would be gone tomorrow.
  let stateSaved = true;
  const saveline = document.createElement('div');
  saveline.id = 'saveline';
  saveline.hidden = true;
  saveline.innerHTML = '<p role="alert"></p><button class="undo" aria-label="Try to save again">Retry</button>';
  app.insertBefore(saveline, app.firstChild);
  saveline.lastChild.addEventListener('click', () => save());
  // The other thing it can say: the server is there and will not take anything until he signs in.
  function showSignin() {
    const needed = !!window.Persist && window.Persist.status().server === 'signin';
    if (needed === app.classList.contains('signin')) return;
    app.classList.toggle('signin', needed);
    signline.hidden = !needed;
  }
  const signline = document.createElement('a');
  signline.id = 'signline';
  signline.href = '#settings';
  signline.hidden = true;
  signline.textContent = 'Sign in to save on the server';
  app.insertBefore(signline, view);
  function showSaved(ok) {
    if (saveline.hidden === ok) return;
    const held = saveline.contains(document.activeElement);
    saveline.hidden = ok;
    saveline.firstChild.textContent = ok ? '' : 'Not saved on this phone'; // put in after it is shown, so it is read out
    app.classList.toggle('unsaved', !ok);
    if (held) (state.session ? practice.querySelector('button') : view).focus({ preventScroll: true });
  }
  window.addEventListener('stillwaters:saved', (e) => { const ok = !e.detail || e.detail.ok !== false; showSaved(ok && stateSaved); });

  // ---------- dates (local time, ISO keys) ----------
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parse(s) { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function clockDay() { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
  // A session belongs to the day it began, so one that runs past midnight still finishes that day's goal.
  function today() { return state && state.session && state.session.date ? parse(state.session.date) : clockDay(); }
  function weekStart(d) { return addDays(d, -d.getDay()); }
  function rangeLabel(start) {
    const end = addDays(start, 6);
    const tail = end.getMonth() === start.getMonth() ? end.getDate() : MONTHS[end.getMonth()] + ' ' + end.getDate();
    return MONTHS[start.getMonth()] + ' ' + start.getDate() + ' – ' + tail + (end.getFullYear() < today().getFullYear() ? ', ' + end.getFullYear() : '');
  }
  function dateLabel(d) { return DAY_NAMES[d.getDay()] + ', ' + MONTHS[d.getMonth()] + ' ' + d.getDate(); }

  // ---------- first-open sample data ----------
  function seed() {
    const t = today();
    const w0 = weekStart(t);
    const s = { v: 1, sample: true, translation: 'esv', versions: {}, mode: 'flip', reviewDay: 6, weeks: {}, days: {}, steps: {}, fish: {}, wall: [], session: null, ...sampleLures() };
    s.weeks[iso(w0)] = ['ps119-105', 'ps119-11', 'jos1-9'];
    s.weeks[iso(addDays(w0, -7))] = ['pr3-5', 'pr3-6', 'php4-13'];
    s.weeks[iso(addDays(w0, -14))] = ['jn3-16', 'ro8-28'];
    s.weeks[iso(addDays(w0, -63))] = ['isa40-31']; // long ago, and not looked at since: its plaque has gathered dust
    let r = 20261223; // fixed, so the sample history looks the same on every first open
    const rand = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff; };
    for (let n = 1; n <= SEED_DAYS; n++) {
      const d = addDays(t, -n);
      const roll = rand();
      let level = roll < 0.74 ? 2 : roll < 0.86 ? 1 : 0;
      if (n <= 4) level = 2; // a four-day streak ending yesterday
      if (n === 5) level = 0;
      if (!level) continue;
      const ids = s.weeks[iso(weekStart(d))] || [];
      // Day 2 skips the last verse so this week's pips are not all the same.
      const got = level === 1 ? ids.slice(0, 1) : n === 2 ? ids.slice(0, -1) : ids.slice();
      s.days[iso(d)] = { got: got, met: level === 2 };
    }
    // Core verses were also practiced on their own, from the fish sheet, on many more days: that is how a fish grows.
    // Each is topped up to a number of practiced days, on days that already count in the year, so the calendar agrees.
    const core = { 'jn3-16': 31, 'ro8-28': 22, 'isa40-31': 20, 'pr3-5': 10, 'php4-13': 5 }; // sizes 5, 4, 3, 2, 1
    const keys = Object.keys(s.days).sort();
    const left = iso(addDays(t, -DUSTY_DAYS[0] - 8)); // the last day the dusty one was practiced, or a little before
    Object.keys(core).forEach((id, n) => {
      const open = keys.filter((k) => !s.days[k].got.includes(id) && (id !== 'isa40-31' || k <= left));
      const need = core[id] - keys.filter((k) => s.days[k].got.includes(id)).length;
      const since = Object.keys(s.weeks).find((k) => s.weeks[k].includes(id));
      const after = open.filter((k) => k >= since);
      const pool = after.length >= need ? after : open; // after its own week if there are days enough, else all through the history
      for (let j = 0; j < need && j < pool.length; j++) s.days[pool[Math.floor((j + (n % 3) / 3) * pool.length / need)]].got.push(id);
    });
    s.weeks[iso(w0)].forEach((id) => { s.steps[id] = { day: iso(t), base: 0, at: 0, next: 0, held: false }; }); // whoever tries the sample has not read these yet
    // Three of them hang on the wall already; the rest wait behind the wall's plus button.
    s.wall = [{ id: 'ro8-28', x: 0.5, y: 0.36 }, { id: 'jn3-16', x: 0.3, y: 0.58 }, { id: 'isa40-31', x: 0.7, y: 0.63 }];
    settleFish(s);
    return s;
  }

  // Three groups to begin with, so that what a lure is for can be seen.
  function sampleLures() {
    return {
      lures: [{ id: 'word', lure: 'lure_blue', name: 'His word' }, { id: 'hope', lure: 'lure_green', name: 'Hope' }, { id: 'trust', lure: 'lure_red', name: 'Trust' }],
      tied: { 'ps119-105': ['word'], 'ps119-11': ['word'], 'jos1-9': ['hope', 'trust'], 'pr3-5': ['trust'], 'pr3-6': ['trust'], 'php4-13': ['trust'], 'jn3-16': ['hope'], 'ro8-28': ['hope', 'trust'], 'isa40-31': ['hope'] },
    };
  }

  // ---------- which fish is which verse ----------
  // A verse gets its fish once, when it first joins a week, and keeps it for good (state.fish: verse id -> fish id).
  // Each new verse takes a species no verse has yet. The roster lists close relatives side by side, so the pick
  // steps through it by the golden ratio: fish handed out one after another come from far apart and look different.
  // Whether it is a special one is settled by the verse's own id, so taking a verse out and adding it again cannot roll the dice twice.
  function tierFor(id) {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    h ^= h >>> 16;
    h = Math.imul(h, 2246822507);
    h ^= h >>> 13;
    const roll = (h >>> 0) / 4294967296;
    return roll < LEGEND_ODDS ? 'legend' : roll < LEGEND_ODDS + RARE_ODDS ? 'rare' : 'common';
  }
  function tierOfFish(fish) { return TIERS[fish] || 'common'; }
  function giveFish(s, id) {
    const n = ROSTER.length;
    if (!n || SPECIES[s.fish[id]]) return;
    const taken = new Set(Object.values(s.fish));
    const start = Math.floor(((0.07 + Object.keys(s.fish).length * 0.618034) % 1) * n);
    const next = (ok) => {
      for (let i = 0; i < n; i++) if (ok(ROSTER[(start + i) % n].id)) return ROSTER[(start + i) % n].id;
      return null;
    };
    const want = tierFor(id);
    s.fish[id] = next((f) => tierOfFish(f) === want && !taken.has(f)) // the tier it drew, or common once that has run out
      || next((f) => tierOfFish(f) === 'common' && !taken.has(f))
      || next((f) => !taken.has(f))                                   // the common ones are all out: the special ones fill in
      || next((f) => tierOfFish(f) === want) || ROSTER[start].id;     // once every species is out, they repeat
  }
  // Make sure every verse in every week has a fish, this week's first.
  function settleFish(s) {
    if (!s.fish) s.fish = {};
    Object.keys(s.weeks).sort().reverse().forEach((k) => { s.weeks[k].forEach((id) => giveFish(s, id)); });
  }
  function fishOf(id) { return SPECIES[state.fish[id]] ? 'fish_' + state.fish[id] : 'hook'; } // the sprite name
  function fishName(id) { const f = SPECIES[state.fish[id]]; return f ? f.name : ''; }        // "Bluegill"
  function tierOf(id) { return SPECIES[state.fish[id]] ? tierOfFish(state.fish[id]) : 'common'; }
  function found(id) { return daysOf(id) > 0; }                                               // landed at least once, on any day
  function hinting(id) { return tierOf(id) !== 'common' && !found(id); }                      // something special that has never been up yet: it glints
  function saidFish(id) { return (!found(id) ? (hinting(id) ? 'something glints' : 'a fish not caught yet') : fishName(id) + (TIER_WORD[tierOf(id)] ? ', ' + TIER_WORD[tierOf(id)].toLowerCase() : '')) + (luresOf(id).length ? ', ' + saidLures(id) : ''); } // its name is kept for the catch
  function tierTag(tier) { return TIER_WORD[tier] ? '<b class="tier ' + tier + '">' + TIER_WORD[tier] + '</b>' : ''; }
  // Where the fish sits inside its sprite: the box around its painted pixels. Species differ a lot in size.
  const boxes = {};
  function fishBox(name) {
    if (boxes[name]) return boxes[name];
    const size = PX.size(name);
    let x0 = size.w, x1 = -1, y0 = size.h, y1 = -1;
    window.SPRITES.sprites[name].forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === '.') continue;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    });
    (window.SPRITES.sprites[name.replace(/^fish_/, 'fishhd_')] || []).forEach((row, y) => { if (row.length === size.w * 2) for (let x = 0; x < row.length; x++) if (row[x] !== '.') { x0 = Math.min(x0, x >> 1); x1 = Math.max(x1, x >> 1); y0 = Math.min(y0, y >> 1); y1 = Math.max(y1, y >> 1); } });
    boxes[name] = x1 < 0 ? { x: 0, y: 0, w: size.w, h: size.h } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    return boxes[name];
  }

  // ---------- verses ----------
  // Verses live in window.VerseStore (store.js): the built-in ones and every verse or passage added since. Without it
  // (the published mockup) the stand-ins in verses.js are all there is.
  const BUILT_IN = {};
  window.VERSES.list.forEach((v) => { BUILT_IN[v.id] = v; });
  function verseOf(id) { return (window.VerseStore ? window.VerseStore.get(id) : BUILT_IN[id]) || null; }
  function known(id) { return !!verseOf(id); }
  function refOf(id) { const v = verseOf(id); return v ? v.ref : ''; }
  // state.translation is the standard version. A verse whose version he changed keeps the one he chose, whatever the standard becomes
  // (state.versions: verse id -> version), until the standard is chosen for that verse again.
  function versionOf(id) { return state.versions[id] || state.translation; }
  function setVersion(id, version) { if (version === state.translation) delete state.versions[id]; else state.versions[id] = version; }
  function label(version) { return window.VersionPick.label(version); }
  // A verse is to be read in another version: only that verse, and its words are fetched now if they are not here.
  function changeVersion(id, version) {
    setVersion(id, version);
    save();
    if (window.VerseStore) window.VerseStore.want(id);
  }
  function ownVersion(id) { return versionOf(id) === state.translation ? '' : label(versionOf(id)); } // shown beside its reference; nothing for the standard
  function saidRef(id) { return refOf(id) + (ownVersion(id) ? ', ' + ownVersion(id) : ''); }
  // The text to show for a verse in a version: { text, parts, asked, version, real, pending, missing, standIn, other }. standIn names
  // the public-domain text these words are from, where they are not the publisher's. other means the text is
  // in another version than the one asked for, which version names: the asked one lacks this verse (missing) or has not arrived.
  function textOf(id, version) {
    const want = version || versionOf(id);
    if (window.VerseStore) {
      const t = window.VerseStore.textFor(id, want) || { pending: true };
      return { text: t.text || '', parts: t.parts && t.parts.length ? t.parts : null, asked: want, version: t.version || want, real: !!t.real, pending: !!t.pending || !t.text, missing: !!t.missing, tooLong: !!t.tooLong, standIn: t.standIn || '', other: !!t.text && !!t.version && t.version !== want };
    }
    const v = BUILT_IN[id];
    const has = window.VERSES.standIn[want] ? want : 'esv';
    return { text: v ? v.text[has] : '', parts: null, asked: want, version: has, real: false, pending: !v, missing: false, standIn: window.VERSES.standIn[has], other: has !== want };
  }
  function ready(id) { return known(id) && !textOf(id).pending; } // it has text, so it can be practiced
  // null for a verse with text; otherwise why there is none yet: 'pending' or 'error'.
  function waiting(id) {
    if (ready(id)) return null;
    return window.VerseStore && window.VerseStore.status(id) === 'error' ? 'error' : 'pending';
  }
  function noSuch(id) { return waiting(id) === 'error' && (window.VerseStore.error(id) || {}).code === 'no_such_verse'; } // asking again would not help
  function noServer() { return !!window.VerseStore && !window.VerseStore.hasServer(); }
  function retry(id) {
    if (!window.VerseStore) return;
    Promise.resolve(window.VerseStore.retry(id)).catch(() => {}).then(() => { if (!drag) render(); });
    render();
  }

  // ---------- derived values ----------
  function met(d) { const rec = state.days[iso(d)]; return !!(rec && rec.met); }
  function gotToday(id) { const rec = state.days[iso(today())]; return !!(rec && rec.got.includes(id)); }
  // Verses just removed on the Add screen, for as long as their row still offers Undo: { key, id, h, at, saved, timer }. They count as
  // gone already. saved is set once the plan itself no longer holds the verse (the page was hidden and may not come back); at is where it was.
  let leaving = [];
  function isLeaving(key, id) { return leaving.some((l) => l.key === key && l.id === id); }
  function weekIds(d) {
    const key = iso(weekStart(d));
    return (state.weeks[key] || []).filter((id) => known(id) && !isLeaving(key, id));
  }
  // What the review day brings back: the two weeks before, without anything that is in the water this week already.
  function reviewIds(d) {
    const w = weekStart(d);
    const own = weekIds(d);
    return Array.from(new Set([7, 14].flatMap((n) => weekIds(addDays(w, -n))))).filter((id) => !own.includes(id));
  }
  // The fish that have to be landed on day d to light the lantern. A verse still waiting for its text cannot be asked for.
  // Once the day is met its goal is fixed (rec.goal): a verse added or a review day moved after that counts from tomorrow.
  // A day gone by that was met and kept no goal asked for exactly what was landed (see startDate).
  // Kept goals are listed in the order the week has now, like everything else.
  function goalIds(d) {
    const rec = state.days[iso(d)];
    const past = d < today();
    const kept = rec && rec.goal && (rec.met || past) ? rec.goal : rec && rec.met && past ? rec.got : null;
    if (!kept) return planIds(d);
    const week = weekIds(d);
    const at = (id) => (week.includes(id) ? week.indexOf(id) : week.length);
    return kept.filter(ready).sort((a, b) => at(a) - at(b));
  }
  function planIds(d) {
    const ids = (d.getDay() === state.reviewDay ? weekIds(d).concat(reviewIds(d)) : weekIds(d)).filter(ready);
    return ids.length || !weekIds(d).length ? ids : reviewIds(d).filter(ready); // the whole week is waiting for its text: earlier fish stand in, so the day can be met
  }
  function streak() {
    let d = today();
    let n = 0;
    if (!met(d)) d = addDays(d, -1); // today still counts as pending
    while (met(d)) { n++; d = addDays(d, -1); }
    return n;
  }
  function weeksDone(year) { // full weeks that began in that year
    const lit = {};
    Object.keys(state.days).forEach((k) => {
      if (!state.days[k].met) return;
      const w = iso(weekStart(parse(k)));
      if (w.slice(0, 4) !== String(year)) return;
      lit[w] = (lit[w] || 0) + 1;
    });
    return Object.values(lit).filter((n) => n >= WEEK_DONE_DAYS).length;
  }
  // Days practiced, counted for every verse at once and kept until something changes (save, or a landing just before it).
  let counts = null;
  let lastOn = {};    // counted along with them: the last day each verse was practiced
  let keptOrder = []; // counted along with them: every verse that has the days to be kept, in the order they got there
  function daysOf(id) {
    if (!counts) {
      counts = {};
      keptOrder = [];
      lastOn = {};
      Object.keys(state.days).sort().forEach((k) => new Set(state.days[k].got).forEach((g) => { counts[g] = (counts[g] || 0) + 1; lastOn[g] = k; if (counts[g] === PIP_DAYS[PIP_DAYS.length - 1]) keptOrder.push(g); }));
    }
    return counts[id] || 0;
  }
  function keptInOrder() { daysOf(''); return keptOrder.filter(known); }
  // How dusty the plaque of a verse is: 0, then 1 and 2 as the days go by since it was last practiced, or dusted off (state.dusted: verse id -> day).
  function dust(id) {
    const last = daysOf(id) ? [lastOn[id], (state.dusted || {})[id] || ''].sort().pop() : '';
    const gone = last ? Math.round((today() - parse(last)) / 86400000) : 0;
    return DUSTY_DAYS.filter((n) => gone >= n).length;
  }
  function pips(id) { const days = daysOf(id); return PIP_DAYS.filter((need) => days >= need).length; }
  function isKeeper(id) { return pips(id) === PIP_DAYS.length; }
  function keepWords(id) { const all = PIP_DAYS[PIP_DAYS.length - 1]; return Math.min(all, daysOf(id)) + ' of ' + all + ' days'; }
  // 0 for a fish still in the water, then 1 to 5 as its verse is practiced on more days.
  function sizeOf(id) { const days = daysOf(id); return isKeeper(id) ? Math.max(1, GROW_DAYS.filter((need) => days >= need).length) : 0; }
  // Every verse that has been in the water: in this week or an earlier one, or practiced at any time, so one taken out of its week
  // stays in the catch log. A verse only planned for next week is not there yet.
  function allIds() {
    const now = iso(weekStart(today()));
    const planned = Object.keys(state.weeks).filter((k) => k <= now).sort().reverse().flatMap((k) => state.weeks[k]);
    return Array.from(new Set(planned.concat(Object.keys(state.days).sort().reverse().flatMap((k) => state.days[k].got)))).filter(known);
  }
  // Species landed at least once, each with the verses that carry it and the day it first came up.
  function foundSpecies() {
    const out = {};
    Object.keys(state.days).sort().forEach((k) => state.days[k].got.forEach((id) => {
      const f = state.fish[id];
      if (!SPECIES[f] || !known(id)) return;
      const rec = out[f] || (out[f] = { since: k, ids: [] });
      if (!rec.ids.includes(id)) rec.ids.push(id);
    }));
    return out;
  }
  // The first day History has anything to say about: the first practiced day or the first planned week.
  function firstDay() {
    const t = iso(today());
    const keys = Object.keys(state.days).concat(Object.keys(state.weeks).filter((k) => state.weeks[k].length).map((k) => (state.began > k ? state.began : k))).filter((k) => k <= t).sort(); // state.began: the day someone started, which may be in the middle of a week
    return parse(keys[0] || t);
  }
  // Someone in the first days. A few words of help are there for them, and then are gone.
  function newHere() { return !state.sample && Object.keys(state.days).length < NEW_DAYS; }
  function caughtIds() { return allIds().filter(isKeeper); }
  function hungFish() { return state.wall.filter((m) => known(m.id) && isKeeper(m.id)); } // one whose verse is not loaded, or whose days were unticked, keeps its place in the save, unseen
  function onWall(id) { return state.wall.some((m) => m.id === id); }
  // Today's lantern lights when everything in today's goal is landed, and then it stays lit: no change of plan can put it out.
  function settleToday() {
    const t = today();
    const rec = state.days[iso(t)];
    if (!rec || (rec.met && rec.goal)) return;
    const goal = planIds(t);
    if (rec.met) { rec.goal = goal.filter((g) => rec.got.includes(g)); return; } // met before goals were kept
    if (!goal.length || !goal.every((g) => rec.got.includes(g))) return;
    rec.met = true;
    rec.goal = goal;
  }
  // The first look at a new week. With nothing planned for it, last week's fish that are not kept yet stay in the water (all of them, if
  // all are kept), so there is always something to practice and the day can always be met.
  function startWeek() {
    const key = iso(weekStart(today()));
    if (state.started === key) return;
    state.started = key;
    if ((state.weeks[key] || []).some(known)) return;
    const before = Object.keys(state.weeks).filter((k) => k < key && state.weeks[k].some(known)).sort().pop();
    if (!before) return;
    const ids = state.weeks[before].filter(known);
    const open = ids.filter((id) => !isKeeper(id));
    state.weeks[key] = (state.weeks[key] || []).concat(open.length ? open : ids);
  }
  // Move on to a new day, at boot and when the day turns over while the page is open. Returns whether it did.
  let dayShown = null;
  function startDate() {
    const key = iso(today());
    if (dayShown === key) return false;
    dayShown = key;
    startWeek();
    dayOpen = null;
    Object.keys(state.days).forEach((k) => { // once a day is over, a goal that is all it landed need not be kept twice
      const rec = state.days[k];
      if (k !== key && rec.met && rec.goal && rec.goal.length === rec.got.length) delete rec.goal;
    });
    settleFish(state);
    settleToday();
    save();
    return true;
  }

  // ---------- lures: his own groups ----------
  // A group is a lure with a name he gave it (state.lures: [{ id, lure, name }], in his order, each lure used once), and a verse can carry
  // several (state.tied: verse id -> [group id]). A verse's lures are drawn by its fish, on every screen.
  function luresOf(id) { const own = state.tied[id] || []; return state.lures.filter((l) => own.includes(l.id)); }
  function saidLures(id) { const names = luresOf(id).map((l) => l.name); return (names.length > 1 ? 'lures ' : 'lure ') + names.join(' and '); }
  // A verse's lures as HTML, for the lower right corner of any box that holds its fish; nothing for a verse without one.
  function lureMarks(id) {
    const own = luresOf(id);
    return !own.length ? '' : '<span class="hooks" role="img" aria-label="' + esc(saidLures(id)) + '">' + own.slice(0, LURE_MARKS).map((l) => lureImg(l.lure, 1)).join('') + (own.length > LURE_MARKS ? '<b>+' + (own.length - LURE_MARKS) + '</b>' : '') + '</span>';
  }
  function withLures(id, fish) { // hooked to the fish itself: a small one leaves part of its picture empty
    const marks = lureMarks(id);
    const scale = Number((/data-scale="(\d+)"/.exec(fish) || [0, 1])[1]);
    const box = fishBox(fishOf(id));
    const bare = (PX.size(fishOf(id)).w - box.x - box.w) * scale;
    return marks ? '<span class="rigged"' + (bare > 0 ? ' style="--bare:' + bare + 'px"' : '') + '>' + fish + marks + '</span>' : fish;
  }
  function lureImg(lure, scale) { return sp(sprite(lure, 'bobber'), scale); }
  function lureWord(lure) { return LURES.find((l) => l[0] === lure)[1]; }
  function tie(id, group, on) {
    const own = (state.tied[id] || []).filter((g) => g !== group);
    if (on) own.push(group);
    if (own.length) state.tied[id] = own; else delete state.tied[id];
  }
  function isTied(id, group) { return (state.tied[id] || []).includes(group); }
  // Every verse he has, planned or practiced, the latest week first.
  function myVerses() {
    const planned = Object.keys(state.weeks).sort().reverse().flatMap((k) => state.weeks[k].filter((id) => !isLeaving(k, id)));
    return Array.from(new Set(planned.concat(allIds()))).filter(known);
  }

  // The one order for every list that can grow long (state.sort), changed by the button that sortHTML draws.
  const SORTS = [['recent', 'Recent', 'the ones practiced last'], ['az', 'A to Z', 'book'], ['added', 'Oldest', 'when they were added']];
  function sortNow() { return SORTS.find((o) => o[0] === state.sort) || SORTS[0]; }
  function sortHTML() { return '<button class="sortby" data-act="sort" aria-label="Sorted by ' + sortNow()[2] + '. Change">' + sp('btn_sort', 1) + sortNow()[1] + '</button>'; }
  function nextSort() {
    state.sort = SORTS[(SORTS.indexOf(sortNow()) + 1) % SORTS.length][0];
    save();
    spoken.textContent = 'Sorted by ' + sortNow()[2];
  }
  function sorted(ids) {
    const how = sortNow()[0];
    const at = {};
    if (how === 'az') { // by the name of the book, "1 John" beside "John", then through it
      ids.forEach((id) => { const r = refOf(id).match(/^(?:(\d) )?(.*?) (\d+)(?::(\d+))?/); at[id] = r ? [r[2], Number(r[1] || 0), Number(r[3]), Number(r[4] || 0)] : [refOf(id), 0, 0, 0]; });
      return ids.slice().sort((a, b) => at[a][0].localeCompare(at[b][0]) || at[a][1] - at[b][1] || at[a][2] - at[b][2] || at[a][3] - at[b][3]);
    }
    if (how === 'added') Object.keys(state.weeks).sort().reverse().forEach((k) => state.weeks[k].forEach((id, i) => { at[id] = k + '.' + String(i).padStart(3, '0'); })); // its first week, and its place in it
    else Object.keys(state.days).sort().forEach((k) => (state.days[k].got || []).forEach((id) => { at[id] = k; }));
    const of = (id) => at[id] || (how === 'added' ? '9' : ''); // never planned, or not practiced yet: last
    return ids.slice().sort((a, b) => (of(a) === of(b) ? 0 : (of(a) < of(b)) === (how === 'added') ? -1 : 1));
  }

  // ---------- text size ----------
  // Type is set in rem. On an iPhone it follows Larger Text: the system's body text is 17px at its usual setting, and what it is now,
  // against that, sets the size of a rem, up to a limit past which the screens would no longer hold together.
  function fitText() {
    if (!window.CSS || !CSS.supports('-webkit-touch-callout', 'none')) return; // elsewhere a rem already follows the browser's own setting
    const p = document.createElement('p');
    p.style.cssText = 'position: absolute; visibility: hidden; font: -apple-system-body';
    document.body.appendChild(p);
    const body = parseFloat(getComputedStyle(p).fontSize) || 17;
    p.remove();
    root.style.fontSize = Math.round(1600 * Math.min(TEXT_MOST, Math.max(1, body / 17))) / 100 + 'px';
    root.style.setProperty('--more', Math.max(1, Math.min(VERSE_MOST, body / 17) / TEXT_MOST)); // the verses go on from there
  }

  // ---------- the clock ----------
  function heldSky() { return state && PHASES.includes(state.sky) ? state.sky : null; } // one hour's sky all day, chosen in Settings
  function hourNow() {
    const shown = preview || heldSky();
    if (shown) return PREVIEW_HOUR[shown];
    const n = new Date();
    return n.getHours() + n.getMinutes() / 60;
  }
  function phaseAt(h) { return h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 16 ? 'day' : h >= 16 && h < 18 ? 'golden' : h >= 18 && h < 20 ? 'dusk' : 'night'; }
  // Point the page at the current phase. Returns true when it changed.
  function applyPhase() {
    root.toggleAttribute('data-lines', !!(state && state.lines)); // each verse of a passage on a line of its own: app.css does the rest
    const p = preview || phaseAt(hourNow());
    const theme = (state && state.theme) || 'lake';
    const shade = window.Themes ? window.Themes.shade(state && state.shade) : 'dark'; // his choice, or as the phone is
    if (p === phase && theme + shade === themed) return false;
    phase = p;
    themed = theme + shade;
    if (window.Themes) window.Themes.apply(theme, p, shade); else root.dataset.phase = p;
    const cs = getComputedStyle(root);
    ['w1', 'w2', 'w3', 'w4', 'ground', 'shadow', 'ghost', 'gold', 'brass'].forEach((k) => { tok[k] = cs.getPropertyValue('--' + k).trim(); });
    Object.keys(layers).forEach((k) => { delete layers[k]; });
    return true;
  }

  // ---------- small drawing helpers ----------
  const layers = {};      // still layers and silhouettes, built once per phase
  const scratch = document.createElement('canvas');
  function rng(seedValue) { let r = seedValue; return () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff; }; }
  function fade(hex, a) { return 'rgba(' + parseInt(hex.slice(1, 3), 16) + ', ' + parseInt(hex.slice(3, 5), 16) + ', ' + parseInt(hex.slice(5, 7), 16) + ', ' + a + ')'; }
  function layer(key, w, h, paint) {
    if (layers[key]) return layers[key];
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    paint(c.getContext('2d'));
    layers[key] = c;
    return c;
  }
  // Hard colour bands, top to bottom, with a dithered edge between neighbours like the sprites' own shading.
  function bands(ctx, colors, x0, y0, w, h) {
    const n = colors.length;
    for (let y = 0; y < h; y++) {
      const t = (y / h) * n;
      const i = Math.min(n - 1, Math.floor(t));
      ctx.fillStyle = colors[i];
      ctx.fillRect(x0, y0 + y, w, 1);
      const level = (t - i - 0.55) / 0.45; // the last part of each band mixes into the next
      if (i === n - 1 || level <= 0) continue;
      ctx.fillStyle = colors[i + 1];
      for (let x = 0; x < w; x++) if ((BAYER[y & 3][x & 3] + 0.5) / 16 < level) ctx.fillRect(x0 + x, y0 + y, 1, 1);
    }
  }
  // A sprite as one flat colour: a fish that is still in the water.
  function shadowCanvas(name, color) {
    const s = PX.size(name);
    return layer('shadow|' + name + '|' + color, s.w, s.h, (g) => {
      g.drawImage(PX.canvas(name), 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = color;
      g.fillRect(0, 0, s.w, s.h);
    });
  }
  function shadowURL(name, color) {
    const key = 'url|' + name + '|' + color;
    if (!layers[key]) layers[key] = shadowCanvas(name, color).toDataURL('image/png');
    return layers[key];
  }
  // The shadow of a special fish that has never been landed: now and then a band of light crosses it, and a spark shows at its back.
  function glintCanvas(name, color, now) {
    const f = reduced ? GLINT_STILL : Math.floor(now / 100) % GLINT_FRAMES;
    if (f > 13) return shadowCanvas(name, color);
    const s = PX.size(name);
    const fb = fishBox(name);
    return layer('glint|' + name + '|' + color + '|' + f, s.w, s.h, (g) => {
      g.drawImage(shadowCanvas(name, color), 0, 0);
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = '#ffe9b0';
      const at = fb.x - 6 + Math.round(f / 13 * (fb.w + 10));
      for (let y = 0; y < s.h; y++) g.fillRect(at - Math.floor((y - s.h / 2) / 2), y, 3, 1);
      g.globalCompositeOperation = 'source-over';
      if (f < 5 || f > 9) return;
      const cx = Math.round(fb.x + fb.w * 0.6);
      const cy = Math.max(1, fb.y);
      const arm = f === 7 || reduced ? 2 : 1;
      g.fillStyle = '#fff6dc';
      g.fillRect(cx - arm, cy, arm * 2 + 1, 1);
      g.fillRect(cx, cy - arm, 1, arm * 2 + 1);
    });
  }
  function waterShape(id, color, now) { return hinting(id) ? glintCanvas(fishOf(id), color, now) : shadowCanvas(fishOf(id), color); }
  // A fish cut down to its painted pixels, as an image URL. With flat it is a single colour: the shadow it casts on the wall.
  const crops = {};
  function cropURL(name, flat, from) {
    const key = from + '|' + (flat || '');
    if (crops[key]) return crops[key];
    const fb = fishBox(name);
    const f = PX.size(from).w / PX.size(name).w;
    const c = document.createElement('canvas');
    c.width = fb.w * f;
    c.height = fb.h * f;
    const g = c.getContext('2d');
    g.drawImage(PX.canvas(from), -fb.x * f, -fb.y * f);
    if (flat) {
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = flat;
      g.fillRect(0, 0, c.width, c.height);
    }
    crops[key] = c.toDataURL('image/png');
    return crops[key];
  }
  function blit(ctx, img, x, y, flip) {
    if (!flip) { ctx.drawImage(img, x, y); return; }
    ctx.save();
    ctx.translate(x + img.width, y);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }
  // Paint things on a spare canvas, lay the phase's tint over just those things, and hand the canvas back.
  function tinted(w, h, tint, paint) {
    if (scratch.width !== w || scratch.height !== h) { scratch.width = w; scratch.height = h; }
    const g = scratch.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    paint(g);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = tint;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    return scratch;
  }
  // Whatever is already painted below the waterline takes on the water's colour, so it looks sunk.
  function sink(g, y, w, h) {
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = fade(tok.w3, 0.55);
    g.fillRect(0, y, w, h);
    g.globalCompositeOperation = 'source-over';
  }
  // Where the rod ends in an angler sprite: the right-most pixel in the rod's own palette colour.
  const tips = {};
  function rodTip(name) {
    if (tips[name]) return tips[name];
    let best = null;
    window.SPRITES.sprites[name].forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === 'R' && (!best || x > best.x)) best = { x: x, y: y };
    });
    tips[name] = best || { x: 30, y: 6 };
    return tips[name];
  }
  // A cast line: it leaves the rod flat and drops more steeply toward the far end.
  function castLine(ctx, x0, y0, x1, y1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
    ctx.fillStyle = 'rgba(244, 244, 244, 0.8)';
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      ctx.fillRect(Math.round(x0 + (x1 - x0) * s), Math.round(y0 + (y1 - y0) * s * s), 1, 1);
    }
  }
  // Lantern light, dithered so it is made of the same chunky pixels as the sprites.
  function glow(ctx, cx, cy, radius, strength, w, h) {
    const alpha = [0, 0.07, 0.14, 0.22, 0.32];
    for (let y = Math.max(0, Math.floor(cy - radius)); y < Math.min(h, cy + radius); y++) {
      for (let x = Math.max(0, Math.floor(cx - radius)); x < Math.min(w, cx + radius); x++) {
        const v = 1 - Math.hypot(x - cx, y - cy) / radius;
        if (v <= 0) continue;
        const level = Math.min(4, Math.floor(v * 4 + BAYER[y & 3][x & 3] / 16));
        if (!level) continue;
        ctx.fillStyle = 'rgba(255, 205, 117, ' + alpha[level] * strength + ')';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  // Where a fish is on its slow back-and-forth: x across the span, and whether it is heading left.
  function swim(now, i, span) {
    const period = 30000 + (i % 4) * 8000;
    const p = reduced ? (0.22 + i * 0.27) % 2 : (now / period + i * 0.61) % 2;
    return { x: Math.round(2 + (p < 1 ? p : 2 - p) * span), left: p >= 1 };
  }
  // Now and then a duck paddles across the far water: one way, and some time later, back again.
  function duckAt(now, w) {
    const t = (now % 75000) / 30000; // a crossing takes 30 s out of every 75
    if (t > 1) return null;
    const left = Math.floor(now / 75000) % 2 === 0;
    return { x: Math.round(-18 + (w + 20) * (left ? 1 - t : t)), left: left };
  }

  // ---------- the dock scene ----------
  // The painted scene (scene-view.js, DOCK-ART-NOTES.md). The older drawn scene in drawPond stays as the fallback for when its pictures cannot be fetched.
  // The stars over it: one for each verse he keeps. One that has not been seen yet waits for the next night on Today, and comes up out of the water.
  let starsOut = null;  // the ids whose star is out, on this phone
  const rising = {};    // id -> when its star sets out
  function starsOver(c, now) {
    if (phase !== 'dusk' && phase !== 'night') return [];
    const ids = keptInOrder();
    if (!starsOut) {
      let seen = null;
      try { seen = JSON.parse(localStorage.getItem(STARS_KEY)); } catch (e) { /* storage blocked: as on a new phone */ }
      starsOut = new Set(Array.isArray(seen) ? seen : ids.slice(0, -1)); // on a new phone they are all out already, but for the last: that one shows him what they are
    }
    const inSight = window.SceneView.inSight(c, phase, ids.map((id) => ({ id: id })));
    const fresh = ids.filter((id) => !starsOut.has(id) && inSight.has(id)); // one whose place this screen cuts off waits until it can be seen
    if (fresh.length && phase === 'night' && view.contains(c) && !state.session && !sheetView && !document.hidden && !app.querySelector('.aw-won')) {
      fresh.forEach((id) => starsOut.add(id));
      fresh.slice(-STARS_AT_ONCE).forEach((id, i) => { rising[id] = now + STAR_WAIT + i * STAR_GAP; });
      try { localStorage.setItem(STARS_KEY, JSON.stringify(ids.filter((id) => starsOut.has(id)))); } catch (e) { /* storage blocked: it comes up again next time */ }
      spoken.textContent = 'New star: ' + fresh.slice(-STARS_AT_ONCE).map((id) => refOf(id)).join(', ');
      if (reduced) setTimeout(drawAll, STAR_WAIT + (Math.min(fresh.length, STARS_AT_ONCE) - 1) * STAR_GAP + window.SceneView.RISE_MS + NAMED_MS + 50); // nothing else would take the name away again
    }
    Object.keys(rising).forEach((id) => { if (now > rising[id] + window.SceneView.RISE_MS + NAMED_MS) delete rising[id]; });
    return ids.map((id) => ({ id: id, bright: (sizeOf(id) - 1) / (GROW_DAYS.length - 1), tier: tierOf(id), from: starsOut.has(id) ? rising[id] : Infinity }));
  }
  // The verse of the fish that came to his hand, or of a star that has just come out. A tap on it opens the verse, as its row does; the row is
  // the way in for the keyboard, so this is no stop for it.
  function nameIt(box, at, kept) {
    let el = box.querySelector('.glimpse');
    if (el && (!at || el.dataset.id !== at.id)) { el.remove(); el = null; }
    if (!at) return;
    if (!el) {
      el = document.createElement('button');
      el.className = 'glimpse';
      el.tabIndex = -1;
      el.dataset.act = 'open';
      el.dataset.id = at.id;
      el.innerHTML = '<span>' + refHTML(refOf(at.id)) + (kept ? ' <small>kept</small>' : '') + '</span>';
      box.appendChild(el);
    }
    const w = el.offsetWidth;
    const above = at.y - el.offsetHeight - 4;
    el.style.transform = 'translate(' + Math.round(Math.max(6, Math.min(box.clientWidth - w - 6, at.x - w / 2))) + 'px, ' + Math.round(above < 0 ? at.y + 8 : above) + 'px)';
  }
  // A touch on the water: a ring, and the fish close by notice. It is a click, so a finger that is scrolling never makes one.
  function touchWater(e) {
    const box = e.target.closest('.scene');
    const c = box && box.querySelector('canvas.pond');
    if (!c || !window.SceneView) return;
    const r = box.getBoundingClientRect();
    const now = Date.now();
    const i = window.SceneView.touch(c, e.clientX - r.left, e.clientY - r.top, now);
    if (i === null) return;
    if (i >= 0 && view.contains(c)) spoken.textContent = refOf(c.dataset.fish.split(',')[i]);
    drawPond(c, now);
    if (reduced) setTimeout(drawAll, window.SceneView.TOUCH_MS + 20); // and still again: a page held still is hardly drawn otherwise
  }
  [view, practice].forEach((el) => el.addEventListener('click', touchWater));
  function drawDock(c, now) {
    const lit = c.dataset.lit === '1';
    const ids = c.dataset.fish ? c.dataset.fish.split(',') : [];
    const tug = !reduced && c.dataset.pose === 'idle' && !lit && ids.length > 0 && now % 9000 < 700; // now and then something tugs
    const held = c.dataset.held;
    const at = window.SceneView.draw(c, { phase: phase, now: now, reduced: reduced, pose: tug ? 'bite' : c.dataset.pose, lit: lit, stars: starsOver(c, now), fish: ids.map((id) => waterShape(id, tok.shadow, now)), held: held ? PX.canvas(held) : null });
    if (!at) return;
    const box = c.closest('.scene');
    box.classList.add('fine');
    const top = box.clientHeight - c.height * at.scale; // the canvas sits on the box's bottom edge
    const burst = box.querySelector('.burst');
    burst.style.left = at.lantern.x + 3 * at.scale + 'px';
    burst.style.top = top + at.lantern.y + 4 * at.scale + 'px';
    if (c.dataset.water !== String(at.water)) { c.dataset.water = at.water; box.style.setProperty('--water', at.water + 'px'); } // the sky's button ends where the water begins
    c.dataset.stars = at.stars;
    const it = at.up ? { id: ids[at.up.i], x: at.up.x, y: top + at.up.y } : at.risen && top + at.risen.y > 0 ? { id: at.risen.id, x: at.risen.x, y: top + at.risen.y } : null;
    nameIt(box, view.contains(c) ? it : null, !at.up);
    if (at.flying && !c.dataset.flying) { // the heron's flight, a ring, a fish coming up and a star are drawn every frame, not every tick
      c.dataset.flying = '1';
      requestAnimationFrame(() => { delete c.dataset.flying; if (c.isConnected) drawPond(c, Date.now()); });
    }
  }
  // While its pictures are on their way: only the hour's sky and water, so nothing is drawn that is about to be replaced.
  function paint(k) { const own = window.SceneView && window.SceneView.flat(phase); return (own || PAINT[phase])[k]; } // the hour's sky, water and top row, where he fishes
  function drawStill(c) {
    const box = c.closest('.scene');
    if (!box.clientWidth) return;
    c.width = 1;
    c.height = box.clientHeight;
    c.style.width = box.clientWidth + 'px';
    c.style.height = box.clientHeight + 'px';
    const wl = Math.max(0, box.clientHeight - PAINT_UNDER);
    const g = c.getContext('2d');
    g.fillStyle = paint(0);
    g.fillRect(0, 0, 1, wl);
    g.fillStyle = paint(1);
    g.fillRect(0, wl, 1, box.clientHeight - wl);
  }
  function whereHe() { return window.SceneView ? window.SceneView.said(phase) : 'The dock'; }
  function drawPond(c, now) {
    const stars = Number(c.dataset.stars);
    const said = whereHe() + (c.dataset.more || '') + (stars ? ', ' + stars + (stars === 1 ? ' star' : ' stars') + ' out for verses kept' : '');
    if (c.dataset.more !== undefined && c.parentNode.getAttribute('aria-label') !== said) c.parentNode.setAttribute('aria-label', said); // the pictures of a place may not have come
    if (window.SceneView && !window.SceneView.failed(phase)) {
      window.SceneView.want(phase);
      if (window.SceneView.loaded(phase)) drawDock(c, now); else drawStill(c);
      return;
    }
    const box = c.closest('.scene');
    const cw = box.clientWidth;
    const ch = box.clientHeight;
    if (!cw || !ch) return;
    const scale = Math.max(2, Math.round(cw / SCENE_W));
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
    const sky = SKY[phase];
    const waterY = H - UNDER;
    const dockY = waterY - DOCK_RISE;
    const dockEnd = DOCK_TILES * 16;
    const hour = hourNow();
    const frame = reduced ? 0 : Math.floor(now / 900) % 2;
    const lit = c.dataset.lit === '1';
    const ids = c.dataset.fish ? c.dataset.fish.split(',') : [];
    let pose = c.dataset.pose;
    const biting = !reduced && pose === 'idle' && !lit && ids.length > 0 && now % 9000 < 700; // now and then something tugs
    if (biting) pose = 'bite';

    // Sky and stars.
    ctx.drawImage(layer('sky|' + W + 'x' + waterY, W, waterY, (g) => {
      bands(g, sky.bands, 0, 0, W, waterY);
      if (!sky.stars) return;
      const r = rng(7);
      for (let i = 0; i < 34; i++) {
        const x = Math.floor(r() * W);
        const y = Math.floor(r() * waterY * 0.8);
        g.fillStyle = 'rgba(242, 232, 201, ' + (i % 4 === 0 ? 0.9 : 0.45) * sky.stars + ')';
        g.fillRect(x, y, 1, 1);
      }
    }), 0, 0);

    // Sun and moon ride an arc set by the clock, and set behind the trees.
    const bodyAt = (t) => ({ x: Math.round(BODY_INSET + t * (W - BODY_INSET - 22)), y: Math.round(waterY - 26 - Math.sin(t * Math.PI) * (waterY - 34)) });
    const sunT = (hour - 5) / 14.5;                  // up from 5:00 to 19:30
    const moonT = ((hour - 18.5 + 24) % 24) / 11.5;  // up from 18:30 to 6:00
    let light = null;
    if (sunT >= 0 && sunT <= 1) {
      light = bodyAt(sunT);
      light.rgb = '255, 214, 130';
      PX.draw(ctx, 'sun', light.x, light.y, 1);
    }
    if (moonT >= 0 && moonT <= 1) {
      const m = bodyAt(moonT);
      PX.draw(ctx, 'moon', m.x, m.y, 1);
      if (!light || moonT > 0.12) { light = m; light.rgb = '226, 232, 244'; }
    }

    // Clouds drift a pixel every few seconds.
    const drift = reduced ? 40 : now / 6000;
    ctx.globalAlpha = sky.cloudAlpha;
    ctx.drawImage(tinted(W, waterY, sky.cloud, (g) => {
      PX.draw(g, 'cloud_a', Math.round(drift % (W + 40)) - 36, Math.round(waterY * 0.16), 1);
      PX.draw(g, 'cloud_b', Math.round((drift * 0.6 + W * 0.6) % (W + 30)) - 26, Math.round(waterY * 0.4), 1);
    }), 0, 0);
    ctx.globalAlpha = 1;

    // The far shore.
    ctx.drawImage(tinted(W, waterY, sky.far, (g) => {
      for (let x = 0; x < W; x += 64) PX.draw(g, 'treeline', x, waterY - 16, 1);
    }), 0, 0);

    // Water: a bright surface line, then bands going down.
    ctx.drawImage(layer('water|' + W, W, UNDER, (g) => {
      g.fillStyle = tok.w1;
      g.fillRect(0, 0, W, 1);
      bands(g, [tok.w2, tok.w3, tok.w4], 0, 1, W, UNDER - 1);
    }), 0, waterY);
    if (light) {
      const cx = light.x + 8;
      for (let k = 0; k < 5; k++) {
        const w = 7 - k + ((k + frame) % 2) * 2;
        ctx.fillStyle = 'rgba(' + light.rgb + ', ' + (0.5 - k * 0.07) + ')';
        ctx.fillRect(Math.round(cx - w / 2), waterY + 1 + k * 2, w, 1);
      }
    }
    const r = rng(11);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    for (let i = 0; i < 12; i++) {
      const x = Math.floor(r() * W);
      const y = waterY + 2 + Math.floor(r() * r() * (UNDER - 4));
      const len = 2 + Math.floor(r() * 3);
      if ((i + frame) % 2 === 0) ctx.fillRect(x, y, len, 1);
    }

    // This week's fish that are still in the water.
    ctx.globalAlpha = 0.85;
    ids.forEach((id, i) => {
      const name = fishOf(id);
      const at = swim(now, i, W - 4 - PX.size(name).w);
      const y = waterY + 2 + (i % 3) * 4 - fishBox(name).y + (reduced ? 0 : Math.round(Math.sin(now / 1900 + i * 2)));
      blit(ctx, waterShape(id, tok.shadow, now), at.x, y, at.left);
    });
    ctx.globalAlpha = 1;

    // The dock and everything on it, tinted for the hour.
    const ax = dockEnd - SEAT_COL;
    const ay = dockY - SEAT_ROW;
    const tip = rodTip('angler_' + pose);
    const bobX = Math.min(W - 9, ax + tip.x + 8);
    const bobY = waterY - 4 + frame + (biting ? 2 : 0);
    const held = c.dataset.held;
    const duck = reduced ? null : duckAt(now, W);
    ctx.drawImage(tinted(W, H, sky.tint, (g) => {
      if (duck) blit(g, PX.canvas('duck'), duck.x, waterY - 9 + frame, duck.left); // first, so it passes behind the dock
      for (let x = 6; x < dockEnd - 8; x += 32) PX.draw(g, 'dock_post', x, dockY + 4, 1);
      for (let t = 0; t < DOCK_TILES; t++) PX.draw(g, t === DOCK_TILES - 1 ? 'dock_end' : 'dock_plank', t * 16, dockY, 1);
      g.fillStyle = '#5d3a1a';
      g.fillRect(8, dockY - 28, 2, 28); // the post that carries the lantern
      PX.draw(g, 'lantern_off', 3, dockY - 16, 1);
      PX.draw(g, 'tackle_box', 19, dockY - 12, 1);
      PX.draw(g, 'bucket', 37, dockY - 12, 1);
      PX.draw(g, 'cattail', W - 12, waterY - 19, 1);
      blit(g, PX.canvas('cattail'), W - 21, waterY - 16, true);
      PX.draw(g, 'lilypad', bobX + 12, waterY - 2, 1);
      PX.draw(g, 'angler_' + pose, ax, ay, 1);
      if (pose !== 'catch') {
        castLine(g, ax + tip.x, ay + tip.y, bobX + 3, bobY + 1);
        PX.draw(g, 'bobber', bobX, bobY, 1);
      } else if (held) {
        g.fillStyle = 'rgba(244, 244, 244, 0.8)';
        const fb = fishBox(held); // hang the fish itself, not its sprite's empty margin, under the rod tip
        g.fillRect(ax + tip.x, ay + tip.y, 1, 5);
        PX.draw(g, held, ax + tip.x - fb.x - Math.floor(fb.w / 2), ay + tip.y + 5 - fb.y, 1);
      }
      sink(g, waterY + 1, W, UNDER - 1);
    }), 0, 0);

    // The lantern shines over the tint, so it carries at night.
    if (lit) {
      PX.draw(ctx, 'lantern_on', 3, dockY - 16, 1);
      glow(ctx, 9, dockY - 8, 17 + frame, sky.glow, W, H);
    }

    const burst = box.querySelector('.burst');
    burst.style.left = 9 * scale + 'px';
    burst.style.bottom = (H - (dockY - 8)) * scale + 'px';
  }

  // ---------- the strip of water on the practice screen ----------
  function lakePicture() { // the painted lake at this hour, or the place he fishes at, if it is here
    if (!window.SceneView) return null;
    window.SceneView.want(phase);
    return window.SceneView.picture(phase);
  }
  // Water going down into the page's own colour, from row a to row b, in flat steps with ragged edges as in the painted scene.
  function sinkAway(g, w, a, b) {
    const steps = 9;
    g.fillStyle = tok.ground;
    for (let s = 1; s <= steps; s++) {
      const y = a + (b - a) * (s - 1) / (steps - 1);
      g.globalAlpha = s === steps ? 1 : 1 / (steps - s + 1); // each step takes the same share of what light is left
      const r = rng(40 + s);
      for (let x = 0; x < w;) {
        const len = 7 + Math.floor(r() * 16);
        const top = Math.round(y) - Math.floor(r() * 3);
        g.fillRect(x, top, Math.min(len, w - x), g.canvas.height - top);
        x += len;
      }
    }
    g.globalAlpha = 1;
  }
  // How much of the verse is there: 0 is none of what was hidden, 1 all of it. Words he finds and words a hint gives count the same.
  function nearness() {
    const card = state.session.card;
    if (!card) return 0;
    if (!askHasVerse(card)) return card.shown.length / Math.max(1, allWords(state.session.left[0]).length); // no words yet while its text is on the way
    const gaps = practice.querySelector('.card.up .ask .w') ? wordEls().filter((w) => w.dataset.gap) : [];
    return gaps.length ? 1 - hiddenWords().length / gaps.length : 0;
  }
  // The fish and the float on the strip follow it. { id, near, pull, free: nothing to find, so it swims where it likes, t0: when that changed, x: where the fish was then, spook, took: when a miss and the take began }
  let nibble = {};
  let answering = false; // it is being drawn every frame
  let rillFish = null;   // where the strip's fish was last drawn, so what it does next starts there: { id, x, y, left }
  // Called whenever the card has changed. It only ever draws; nothing waits for it.
  function answerWork(missed) {
    const s = state.session;
    const id = s.left[0];
    if (!id || !s.card) return;
    const now = Date.now();
    if (nibble.id !== id) nibble = { id: id, near: 0, pull: 0, free: true, t0: 0, x: null, spook: 0, took: 0 };
    const near = nearness();
    const pull = near === 1 ? 1 : Math.max(near * PULL_MOST, s.card.turned ? PULL_TURNED : 0);
    const word = pull > nibble.pull;
    const free = STEPS[s.card.step].id === 'read' && !pull;
    if (pull !== nibble.pull || free !== nibble.free) Object.assign(nibble, { pull: pull, free: free, t0: now, word: word, x: rillFish && rillFish.id === id ? rillFish.x : null });
    if (near === 1 && nibble.near < 1) nibble.took = now;
    if (near < 1) nibble.took = 0;
    nibble.near = near;
    if (missed) nibble.spook = now;
    const c = practice.querySelector('canvas.rill');
    if (answering || rillAnim || !c || !c.parentNode.clientHeight) return;
    answering = true;
    const step = () => {
      const canvas = practice.querySelector('canvas.rill');
      const t = Date.now();
      if (canvas && state.session && !rillAnim) drawRill(canvas, t);
      if (canvas && !rillAnim && !reduced && t < Math.max(nibble.t0 + PULL_MS, nibble.spook + SPOOK_MS, nibble.took + TAKE_MS)) requestAnimationFrame(step); else answering = false;
    };
    step();
  }
  function drawRill(c, now) {
    const s = state.session;
    const box = c.parentNode;
    const cw = box.clientWidth;
    if (!cw || !s) return;
    const scale = Math.max(2, Math.round(cw / SCENE_W));
    const W = Math.ceil(cw / scale);
    if (c.width !== W || c.height !== RILL_H) {
      c.width = W;
      c.height = RILL_H;
      c.style.width = W * scale + 'px';
      c.style.height = RILL_H * scale + 'px';
      box.style.height = RILL_H * scale + 'px';
    }
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, RILL_H);
    const frame = reduced ? 0 : Math.floor(now / 900) % 2;
    const top = RILL_SURFACE;
    // The painted lake's own open water for this hour, going down into the colour of the page, so the strip has no hard lower edge.
    const pic = lakePicture();
    ctx.drawImage(layer('rill|' + W + (pic ? pic.at : '-'), W, RILL_H - top, (g) => {
      g.fillStyle = paint(1);
      g.fillRect(0, 0, W, RILL_H - top);
      if (pic) g.drawImage(pic.bg, Math.max(0, Math.min(CLOSE_X - 24, pic.w - W)), pic.waterline + 18, W, RILL_H - top, 0, 0, W, RILL_H - top);
      sinkAway(g, W, 6, RILL_H - top - 1);
    }), 0, top);
    ctx.fillStyle = pic ? pic.colours.dash : 'rgba(255, 255, 255, 0.4)';
    ctx.fillRect(0, top, W, 1); // the light along its surface
    for (let i = 0; i < 4; i++) if ((i + frame) % 2 === 0) ctx.fillRect(Math.round(W * (0.12 + i * 0.24)), top + 3 + (i % 2) * 3, 3 + i % 3, 1);

    const bobX = Math.round(W * 0.32);
    const anim = rillAnim;
    const id = anim ? anim.id : s.left[0];
    const fish = id ? fishOf(id) : null;
    const fb = fish ? fishBox(fish) : null; // the fish inside its sprite
    const f = anim ? Math.floor((now - anim.t0) / 100) : -1;
    let bobY = top - 4 + frame;
    const shade = fish ? (anim ? shadowCanvas(fish, tok.shadow) : waterShape(id, tok.shadow, now)) : null;
    const over = window.innerHeight <= 660 || practice.classList.contains('working') || practice.classList.contains('typing'); // the card lies over the lower part (app.css)
    const deepY = fish ? top + (over ? 1 : 2 + Math.max(0, Math.floor((RILL_H - top - 3 - fb.h) / 2))) - fb.y : 0; // the shadow rides mid-water, or as high as it can
    const midX = fish ? bobX + 4 - fb.x - Math.floor(fb.w / 2) : 0;                                   // centred under the bobber
    const from = rillFish && rillFish.id === id ? rillFish : null;

    if (anim && anim.kind === 'catch') {
      // The bobber dips, the water breaks, and the fish comes up in colour: quickly out, slowing to the top, and there it hangs.
      const ms = now - anim.t0;
      const p = Math.max(0, Math.min(1, (ms - DIP_MS) / RISE_MS));
      bobY = top - 4 + Math.round(3 * Math.max(0, Math.min(1, ms / DIP_MS, 1 - p * 2)));
      const dip = Math.min(1, ms / DIP_MS);
      if (!p) blit(ctx, shade, from ? Math.round(from.x + (midX - from.x) * dip) : midX, from ? Math.round(from.y + (deepY - from.y) * dip) : deepY, !!from && from.left);
      const out = Math.round((fb.h + 2) * (1 - Math.pow(1 - p, 3)));
      if (p) PX.draw(ctx, fish, midX, Math.max(-fb.y, top - out - fb.y), 1);
      if (f >= 1 && f <= 3) PX.draw(ctx, 'splash', bobX - 4, top - 6, 1);
      const side = Math.ceil(fb.w / 2) + 3;
      if (f >= 4) PX.draw(ctx, 'spark', bobX + 4 - side - 8, top - 12, 1);
      if (f >= 5) PX.draw(ctx, 'star', bobX + 4 + side, top - 13, 1);
    } else if (anim && anim.kind === 'flee') {
      blit(ctx, shade, Math.round(anim.x0 + Math.pow((now - anim.t0) / FLEE_MS, 2) * W), from ? from.y : deepY, false);
    } else if (shade) {
      const at = swim(now, 0, W - 4 - shade.width);
      let { x, left } = at;
      let y = deepY;
      const mine = nibble.id === id;
      const pull = mine ? nibble.pull : 0;
      if (mine && !nibble.free) {
        const hook = bobX + 4 - (shade.width - fb.x - fb.w); // facing left, with its nose at the line
        x = Math.round(hook + (PULL_FROM[0] + (PULL_FROM[1] - PULL_FROM[0]) * at.x / W) * (1 - pull));
        if (pull) left = true;
        y = Math.max(top + 1 - fb.y, deepY - Math.round(pull * 2));
      }
      if (mine && !reduced && nibble.x !== null && now - nibble.t0 < PULL_MS) { // on its way there
        const to = x;
        x = Math.round(to + (nibble.x - to) * Math.pow(1 - (now - nibble.t0) / PULL_MS, 3));
        if (Math.abs(to - x) > 2) left = to < x;
      }
      const t = mine ? (now - nibble.spook) / SPOOK_MS : 1;
      if (t < 1 && !reduced) { // off it darts, away from the float, and comes back slowly
        x += Math.round(SPOOK_PX * (t < 0.16 ? t / 0.16 : Math.pow(1 - (t - 0.16) / 0.84, 2)));
        if (t < 0.4) left = false;
      }
      ctx.globalAlpha = 0.6 + 0.25 * pull;
      blit(ctx, shade, x, y, left);
      ctx.globalAlpha = 1;
      rillFish = { id: id, x: x, y: y, left: left };
      if (mine) {
        const word = nibble.word && now - nibble.t0 < 170 && !reduced; // each word gives the float a nudge
        const taken = nibble.took ? reduced ? 1 : Math.min(1, (now - nibble.took) / TAKE_MS) : 0;
        if (taken) bobY = top - 4 + Math.round(taken < 0.6 ? 5 * Math.sin(taken / 0.6 * Math.PI / 2) : 5 - 3 * (taken - 0.6) / 0.4); // under it goes, and then it rides low: there is a fish on it
        else if (word) bobY++;
        if (taken && taken < 1) {
          ctx.fillStyle = pic ? pic.colours.dash : 'rgba(255, 255, 255, 0.4)';
          const wide = 5 + Math.round(taken * 11);
          ctx.globalAlpha = 1 - taken;
          [-1, 1].forEach((side) => { ctx.fillRect(bobX + 4 + side * wide - 2, top + 1, 4, 1); if (taken < 0.4) ctx.fillRect(bobX + 4 + side * (wide - 1), top - 2 - Math.round(taken * 8), 1, 1); });
          ctx.globalAlpha = 1;
        }
      }
    }
    ctx.drawImage(tinted(W, RILL_H, SKY[phase].tint, (g) => {
      PX.draw(g, 'bobber', bobX, bobY, 1);
      sink(g, top + 1, W, RILL_H - top - 1);
    }), 0, 0);
  }
  // Run the catch or the dart-away on the practice strip. Practice goes on meanwhile, unless something is to follow it (done).
  function playRill(kind, id, done) {
    const c = practice.querySelector('canvas.rill');
    if (reduced || !c || !c.offsetParent) { if (done) done(); return; } // no strip in a short window
    const mine = rillAnim = { kind: kind, id: id, t0: Date.now(), done: done || null, x0: rillFish && rillFish.id === id ? rillFish.x : swim(Date.now(), 0, c.width - 4 - PX.size(fishOf(id)).w).x };
    if (done) practice.classList.add('busy');
    const step = () => {
      if (rillAnim !== mine) return;
      const canvas = practice.querySelector('canvas.rill');
      if (!canvas || Date.now() - mine.t0 >= (kind === 'catch' ? CATCH_MS : FLEE_MS)) {
        rillAnim = null;
        if (done) done(); else if (canvas) drawRill(canvas, Date.now());
        return;
      }
      drawRill(canvas, Date.now());
      requestAnimationFrame(step);
    };
    step();
  }
  // ---------- landing something special ----------
  // A rare or legendary fish, the first time it is landed and again when it is caught for good: it pulls, the water flashes, and it
  // comes up big, named, with a gold or brass edge. A few seconds over the whole practice screen, or as long as he likes for a legendary one; a tap goes straight on.
  function showLanding(id, kept, done) {
    const tier = tierOf(id);
    const el = document.createElement('div');
    el.className = 'landing ' + tier + (kept ? ' keeps' : '');
    el.innerHTML = '<canvas aria-hidden="true"></canvas><div class="lname"><p>' + esc(fishName(id)) + '</p><div>' + tierTag(tier) + (kept ? '<b class="keptword">Kept</b>' : '') + '</div>' + (tier === 'legend' ? '<button>Tap to go on</button>' : '') + '</div>';
    practice.appendChild(el);
    practice.classList.add('busy');
    const fight = reduced ? 0 : FIGHT_MS[tier];
    rillAnim = { kind: 'special', id: id, tier: tier, kept: kept, el: el, t0: Date.now(), fight: fight, length: fight + SHOW_MS[tier] + (kept ? KEPT_MS : 0) + (reduced ? 700 : 0), done: done };
    const mine = rillAnim;
    spoken.textContent = fishName(id) + ', ' + TIER_WORD[tier].toLowerCase() + (kept ? ', kept' : '');
    const step = () => {
      if (rillAnim !== mine) return; // skipped, or practice was closed
      if (Date.now() - mine.t0 >= mine.length) { endLanding(); return; }
      drawLanding(mine, Date.now());
      setTimeout(step, 50);
    };
    step();
  }
  function endLanding() {
    const a = rillAnim;
    if (!a || a.kind !== 'special') return;
    rillAnim = null;
    a.el.remove();
    a.done();
  }
  function skipLanding() { if (rillAnim && rillAnim.kind === 'special' && Date.now() - rillAnim.t0 > SKIP_AFTER) endLanding(); }
  function drawLanding(a, now) {
    const c = a.el.firstChild;
    const cw = a.el.clientWidth;
    if (!cw) return;
    const scale = Math.max(2, Math.round(cw / SCENE_W));
    const W = Math.ceil(cw / scale);
    const H = Math.ceil(a.el.clientHeight / scale);
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
      c.style.width = W * scale + 'px';
      c.style.height = H * scale + 'px';
    }
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const t = reduced ? 1e6 : now - a.t0; // held still, long after everything has settled
    const up = t - a.fight; // since it broke the surface; negative while it is still pulling
    const frame = reduced ? 0 : Math.floor(now / 300) % 2;
    const wy = Math.round(H * 0.46);
    const name = fishOf(a.id);
    const fb = fishBox(name);
    const color = tok[TIER_TOKEN[a.tier]];

    // It happens where he fishes: the painted water at this hour, seen closer, its water going down into the dark, where the name will be.
    const pic = lakePicture();
    ctx.drawImage(layer('landing|' + W + 'x' + H + (pic ? pic.at : '-'), W, H, (g) => {
      g.fillStyle = paint(0);
      g.fillRect(0, 0, W, wy);
      g.fillStyle = paint(1);
      g.fillRect(0, wy, W, H - wy);
      if (pic) {
        const px = Math.max(0, Math.min(CLOSE_X, pic.w - W));
        const py = wy - pic.waterline;
        if (py > 0) g.drawImage(pic.bg, px, 0, W, 1, 0, 0, W, py); // more sky above: the top row carried upward
        g.drawImage(pic.bg, px, 0, W, pic.h, 0, py, W, pic.h);
      }
      sinkAway(g, W, wy + Math.round(H * 0.07), wy + Math.round(H * 0.145));
    }), 0, 0);

    const k = !a.kept ? 2 : fb.w * 4 + 8 <= W ? 4 : 3; // screen art pixels per fish pixel: a keeper is held up bigger
    const hangY = Math.round(wy * 0.58);
    let fx = W / 2;  // the fish's middle
    let fy = hangY;
    let tip;
    if (up < 0) {
      const p = t / a.fight;
      const turn = t / 120;
      const reach = (W - 64) / 2 * (1 - p * 0.6);
      fx = Math.round(W / 2 + reach * Math.sin(turn));
      fy = Math.round(wy + 10 + fb.h + (1 - p) * 12 + Math.sin(t / 70) * 2);
      tip = { x: Math.round(W * 0.44 + Math.sin(turn) * 5), y: Math.round(wy - 40 + Math.sin(t / 45) * 2 + p * 6) };
      const shape = glintCanvas(name, tok.shadow, Math.round(t * 1.6) % 1400); // the glint runs over it the whole time
      const left = Math.cos(turn) < 0;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(left ? -2 : 2, 2);
      ctx.globalAlpha = 0.75;
      ctx.drawImage(shape, -fb.x - fb.w / 2, -fb.y - fb.h / 2);
      ctx.restore();
      line(ctx, tip.x, tip.y, fx + (left ? -fb.w + 4 : fb.w - 4), fy);
      const cut = Math.round(tip.x + (fx - tip.x) * (wy - tip.y) / Math.max(1, fy - tip.y)); // where the line meets the water
      if (Math.abs(Math.cos(turn)) < 0.6) PX.draw(ctx, 'splash', cut - 8, wy - 7, 1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillRect(cut - 7 - frame, wy + 2, 15 + frame * 2, 1);
    } else {
      const q = Math.min(1, up / 280);
      const rise = 1 - Math.pow(1 - q, 3);
      fy = Math.round(wy + 10 + (hangY - wy - 10) * rise) - (up > 280 && up < 420 ? 3 : 0);
      tip = { x: Math.round(W / 2), y: Math.max(5, fy - Math.round(fb.h * k / 2) - 9) };
      const x = Math.round(fx - (fb.x + fb.w / 2) * k);
      const y = Math.round(fy - (fb.y + fb.h / 2) * k);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, wy);
      ctx.clip(); // it comes up through the surface
      line(ctx, tip.x, tip.y, tip.x, fy);
      const edge = shadowCanvas(PX.art(name, k % 2 ? 1 : k), color);
      const z = PX.size(name);
      [[k, 0], [-k, 0], [0, k], [0, -k]].forEach((o) => ctx.drawImage(edge, x + o[0], y + o[1], z.w * k, z.h * k));
      PX.draw(ctx, name, x, y, k);
      ctx.restore();
      if (!reduced && up < 420) { // the water it broke
        PX.draw(ctx, 'splash', Math.round(W / 2) - 16, wy - 15, 2);
        PX.draw(ctx, 'splash', Math.round(W / 2) - 34 - Math.round(up / 50), wy - 7, 1);
        PX.draw(ctx, 'splash', Math.round(W / 2) + 18 + Math.round(up / 50), wy - 7, 1);
      }
      ctx.fillStyle = color; // its colour lies on the water under it, as the lantern's does
      for (let i = 0; i < 7; i++) {
        const w = 22 - i * 3 + ((i + frame) % 2) * 5;
        ctx.globalAlpha = 0.75 - i * 0.09;
        ctx.fillRect(Math.round(W / 2 - w / 2), wy + 2 + i * 3, w, 1);
      }
      ctx.globalAlpha = 1;
      // Sparks fly out and stay a moment, then a few go on twinkling around it.
      const count = (a.tier === 'legend' ? 14 : 9) + (a.kept ? 6 : 0);
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (i % 2) * 0.35;
        const far = fb.w * k / 2 + 8 + (i % 3) * 5;
        const out = reduced ? 1 : 1 - Math.pow(1 - Math.min(1, up / 520), 3);
        if (reduced ? i % 2 : up > 620 && (Math.floor(now / 200) + i) % 3) continue;
        const sx = Math.round(W / 2 + Math.cos(angle) * far * out) - 4;
        const sy = Math.round(hangY + Math.sin(angle) * (fb.h * k / 2 + 10 + (i % 3) * 5) * out) - 4;
        if (sy >= wy - 6) continue;
        const bit = i % 3 ? 'spark' : 'star';
        const dark = shadowCanvas(bit, tok.ground); // a dark edge, so they hold on a pale daytime sky
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach((o) => ctx.drawImage(dark, sx + o[0], sy + o[1]));
        PX.draw(ctx, bit, sx, sy, 1);
      }
    }
    // The rod comes in from the left, bent hard while it pulls.
    ctx.fillStyle = window.SPRITES.palette.R || '#c98f4a';
    const cx = W * 0.12;
    const cy = Math.max(2, tip.y - (up < 0 ? 16 : 4));
    for (let i = 0; i <= 160; i++) {
      const s = i / 160;
      const w = s < 0.4 ? 2 : 1;
      ctx.fillRect(Math.round((1 - s) * (1 - s) * -2 + 2 * (1 - s) * s * cx + s * s * tip.x), Math.round((1 - s) * (1 - s) * (wy - 3) + 2 * (1 - s) * s * cy + s * s * tip.y), w, w);
    }
    if (up >= 0 && up < 180 && !reduced) { // one flash, soft and short
      ctx.fillStyle = 'rgba(255, 243, 208, ' + [0.8, 0.5, 0.25][Math.floor(up / 60)] + ')';
      ctx.fillRect(0, 0, W, H);
    }
    const named = up >= 180 || reduced;
    if (named === a.el.classList.contains('named')) return;
    a.el.classList.toggle('named', named);
    const on = a.el.querySelector('button'); // a legendary one waits, so there is something to press with a keyboard or VoiceOver
    if (on) on.focus({ preventScroll: true });
  }
  function line(ctx, x0, y0, x1, y1) { // taut: straight, one pixel wide
    const n = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0));
    ctx.fillStyle = 'rgba(244, 244, 244, 0.8)';
    for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), 1, 1);
  }

  function drawAll() {
    const now = Date.now();
    (state.session ? practice : view).querySelectorAll('canvas.pond').forEach((c) => drawPond(c, now)); // the dock behind an open practice screen can wait
    const rill = practice.querySelector('canvas.rill');
    if (rill && !rillAnim) drawRill(rill, now);
    const fix = state.session ? null : view.querySelector('canvas.wfix');
    if (fix) drawFixtures(fix, now);
    const room = state.session ? null : view.querySelector('canvas.room');
    if (room && !sheetView) drawRoom(room, now); // nor does the cabin behind an open sheet
  }

  // ---------- small HTML helpers ----------
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function sp(name, scale, cls) { return '<img class="px' + (cls ? ' ' + cls : '') + '" data-sprite="' + name + '" data-scale="' + scale + '" alt="">'; }
  // A sprite as a flat silhouette. tone 'paper' is for the verse card; otherwise it is the panel's ghost colour.
  function shade(name, scale, tone) { return '<img class="px" data-shade="' + name + '" data-scale="' + scale + '"' + (tone ? ' data-tone="' + tone + '"' : '') + ' alt="">'; }
  function sprite(name, instead) { return window.SPRITES.sprites[name] ? name : instead; } // for icons that may not have been drawn yet
  function fishImg(id, scale, landed) {
    if (landed) return sp(fishOf(id), scale);
    return hinting(id) ? '<span class="glint">' + shade(fishOf(id), scale) + '<i></i>' + sp('spark', scale > 2 ? 2 : 1) + '</span>' : shade(fishOf(id), scale);
  }
  // A fish cut down to its painted pixels (no empty margin); flat makes it the dark shape of its shadow.
  // flat 'ghost' is instead the silhouette of a fish still in the water.
  function crop(name, scale, flat, style) {
    return '<img class="px' + (flat ? flat === 'ghost' ? ' flat' : ' cast' : '') + '" data-crop="' + name + '" data-scale="' + scale + '"' + (flat ? ' data-flat="' + (flat === 'ghost' ? 'ghost' : 'cast') + '"' : '') + (style ? ' style="' + style + '"' : '') + ' alt="">';
  }
  // The collection has over a hundred silhouettes, most of them below the fold: they keep their room and are drawn a few at a time.
  let late = [];
  let lateTimer = 0;
  function drawLate() {
    lateTimer = 0;
    const until = performance.now() + 8;
    while (late.length && performance.now() < until) {
      const img = late.shift();
      if (img.isConnected) img.src = shadowURL(img.dataset.shade, tok.ghost);
    }
    if (late.length) lateTimer = setTimeout(drawLate, 16);
  }
  function hydrate(el) {
    late = late.filter((img) => img.isConnected);
    PX.hydrate(el);
    el.querySelectorAll('img[data-crop]').forEach((img) => {
      const fb = fishBox(img.dataset.crop);
      const k = Number(img.dataset.scale);
      img.src = cropURL(img.dataset.crop, img.dataset.flat === 'ghost' ? tok.ghost : img.dataset.flat ? 'rgba(12, 8, 20, 0.35)' : '', img.dataset.flat === 'ghost' ? img.dataset.crop : PX.art(img.dataset.crop, k));
      img.width = fb.w * k;
      img.height = fb.h * k;
      img.draggable = false;
    });
    // Coloured fish carry their scale to the stylesheet, which rims them by one sprite pixel so dark outlines hold on dark water.
    el.querySelectorAll('img[data-sprite^="fish_"], img[data-crop]').forEach((img) => { img.style.setProperty('--k', img.dataset.scale); });
    // A special fish has a gold or brass rim instead, wherever it is shown in colour.
    el.querySelectorAll('img[data-sprite^="fish_"], img[data-crop]:not(.flat):not(.cast)').forEach((img) => {
      const tier = tierOfFish((img.dataset.sprite || img.dataset.crop).slice(5));
      if (tier !== 'common') img.dataset.tier = tier;
    });
    el.querySelectorAll('img[data-shade]').forEach((img) => {
      const name = img.dataset.shade;
      const size = PX.size(name);
      const k = Number(img.dataset.scale);
      const color = img.dataset.tone === 'paper' ? '#9a7f48' : img.dataset.tone === 'mark' ? getComputedStyle(root).getPropertyValue('--mark-ink').trim() : tok.ghost; // paper: a shape on the card; mark: a sign on a bright button
      if (img.dataset.late && !layers['url|' + name + '|' + color]) late.push(img); else img.src = shadowURL(name, color);
      img.width = size.w * k;
      img.height = size.h * k;
      img.draggable = false;
      const light = img.parentNode.classList.contains('glint') ? img.nextElementSibling : null; // light that crosses only the fish's own shape
      if (light) light.style.webkitMaskImage = light.style.maskImage = 'url(' + img.src + ')';
    });
    if (late.length && !lateTimer) lateTimer = setTimeout(drawLate, 16);
  }
  // fresh: the last one was just earned, and pops.
  function pipsHTML(id, fresh) {
    const p = pips(id);
    const half = p && p < PIP_DAYS.length && daysOf(id) > PIP_DAYS[p - 1]; // the days between fill half a dot, so that every day shows
    return '<span class="pips" role="img" aria-label="' + keepWords(id) + '">' + PIP_DAYS.map((_, i) => (i < p ? sp('pip_on', 2, fresh && !half && i === p - 1 ? 'earned' : '')
      : i === p && half ? '<span class="half' + (fresh ? ' earned' : '') + '">' + shade('pip_off', 2) + sp('pip_on', 2) + '</span>' : shade('pip_off', 2))).join('') + '</span>';
  }
  function sizesHTML(id, fresh) {
    const n = sizeOf(id);
    return '<span class="sizes" role="img" aria-label="Size ' + n + ' of ' + GROW_DAYS.length + '">' + GROW_DAYS.map((_, i) => (i < n ? sp('size_on', 2, fresh && i === n - 1 ? 'earned' : '') : shade('size_off', 2))).join('') + '</span>';
  }
  // One verse's version switch: it changes that verse and no other. A version that does not have this verse is struck through; it can still be chosen.
  function transHTML(id) {
    if (!sheetView.pair) sheetView.pair = window.VersionPick.common(); // for as long as the sheet is open
    return window.VersionPick.html({ key: 'verse', name: 'Version', pair: sheetView.pair, current: versionOf(id), attr: (v) => 'data-act="version" data-i="' + v + '"', lacks: (v) => textOf(id, v).missing });
  }
  function pickVersion(id) { // the list of all of them, from the verse's sheet
    window.VersionPick.open({ key: 'verse', current: versionOf(id), lacks: (v) => textOf(id, v).missing, onPick: (v) => { if (sheetView && sheetView.id === id) { changeVersion(id, v); render(); } } });
  }
  // Whose text this is, per verse and per version: the publisher's notice, or which public-domain text is standing in. named: the version is
  // not named right beside it, so a stand-in is. With it goes the way to the owner, where the licence asks for one.
  function tagHTML(t, open, named) {
    if (t.pending) return '';
    return ownerHTML(t) + '<button class="tag" data-act="note" aria-expanded="' + !!open + '" aria-label="' + (t.real ? 'Copyright' : 'Sample text' + (named ? ', ' + t.standIn : '')) + '">' + (t.real ? '©' : (named ? t.standIn + ' ' : '') + 'sample') + '</button>';
  }
  function ownerHTML(t) { return t.real ? window.VersionPick.linkHTML(t.version) : ''; }
  // The version as it is named beside its text. Where a public-domain text stands in, it goes by its own name: "KJV" is not to be read as ESV.
  function versionName(id) {
    const t = textOf(id);
    return (!t.pending && !t.other && t.standIn) || label(versionOf(id));
  }
  function noteHTML(t) {
    const from = window.VerseStore;
    const bible = window.BIBLES.find((b) => b.id === t.version);
    const own = esc(bible.name) + (bible.free ? ', public domain' : ''); // where the service sends no notice
    if (t.real) return '<p class="note">' + (from && from.copyright(t.version) ? esc(from.copyright(t.version)) : own) + ownerHTML(t) + '</p>';
    return '<p class="note">' + (t.standIn === bible.label ? own : esc(t.standIn) + ' standing in for ' + bible.label) + '</p>';
  }
  // The chosen version has no text for this verse, so another one is shown: say which.
  function lackHTML(t) {
    const line = window.VerseStore && window.VerseStore.lack(t, t.asked);
    return line ? '<p class="lack">' + esc(line) + '</p>' : '';
  }
  // A reference that wraps between the book and the numbers, never inside "5:16-18" or after the 1 of "1 Thessalonians".
  // own is a verse's own version, which stays with the numbers.
  function refHTML(ref, own) {
    const at = ref.lastIndexOf(' ');
    if (at < 0) return esc(ref);
    return esc(ref.slice(0, at)).replace(/^(\d) /, '$1&nbsp;') + ' <span class="nb">' + esc(ref.slice(at + 1)).replace(/-/g, '–') + (own ? ' <small class="own">' + own + '</small>' : '') + '</span>';
  }
  // One verse or passage as a row: its fish, its reference, its pips. The whole row is one button; o.tail is an extra button beside it.
  // A tap on a verse opens it, wherever it is; only the big button on Today starts the day's run.
  // o: { done: landed today, colour: draw the fish in colour, week: the week it is listed under, fresh: just added, tail,
  //      move: the week whose order this row can be moved in, which gives it a grip }. With a tail the pips go under the reference.
  function rowHTML(id, o) {
    const wait = waiting(id);
    const gone = noSuch(id);
    const said = saidRef(id) + ', ' + saidFish(id) + (wait ? gone ? ', no such verse' : wait === 'error' ? ', text could not be fetched' : noServer() ? ', words to come' : ', text on its way' : ', ' + keepWords(id) + (o.done === undefined ? '' : o.done ? ', landed today' : ', still in the water'));
    const tail = (wait === 'error' && !gone ? '<button class="undo" data-act="retry" data-id="' + id + '" aria-label="Retry ' + esc(refOf(id)) + '">Retry</button>' : '') + (o.tail || '');
    const mark = wait === 'error' ? '<span></span>' : wait ? sp('bobber', 2) : pipsHTML(id);
    const under = gone ? '<small class="own">No such verse</small>' : (o.tail ? mark : '') + (ownVersion(id) ? '<small class="own">' + ownVersion(id) + '</small>' : '');
    const grip = !o.move ? '' : '<button class="grip" data-act="grip" data-id="' + id + '" data-week="' + o.move + '" role="slider" aria-orientation="vertical" aria-valuemin="1" aria-valuemax="' + o.of + '" aria-valuenow="' + (o.of - o.at) + '" aria-valuetext="' + (o.at + 1) + ' of ' + o.of + '" aria-label="Place of ' + esc(refOf(id)) + ' in the week"><i></i></button>';
    const edge = tierOf(id) !== 'common' && found(id) ? ' ' + tierOf(id) : ''; // a gold or brass frame once it has been landed
    return '<li class="vrow frame' + edge + (o.fresh ? ' fresh' : '') + (o.done ? ' done' : '') + (tail ? ' tailed' : '') + (wait ? ' wait' : '') + '"' + (o.move ? ' data-id="' + id + '" data-week="' + o.move + '"' : '') + '>' + (o.tail ? grip : '') + '<button class="vopen" data-act="open" data-id="' + id + '"' + (o.week ? ' data-week="' + o.week + '"' : '') + ' aria-label="' + esc(said) + '">'
      + withLures(id, fishImg(id, 2, o.colour && !wait)) + '<span><span class="ref' + (/^(\d )?\S+/.exec(refOf(id))[0].length > 11 ? ' slim' : '') + '">' + refHTML(refOf(id)) + '</span>' + (under ? '<span class="under">' + under + '</span>' : '') + '</span>' + (o.tail ? '' : mark) + '</button>' + tail + (o.tail ? '' : grip) + '</li>';
  }
  // o: { lit, fish: ids still in the water, pose, held: sprite on the line }
  function sceneHTML(o) {
    const more = o.lit ? ', the lantern lit: today is done' : o.fish.length ? ', ' + o.fish.length + ' fish still in the water' : '';
    return '<div class="scene"><div role="img" aria-label="' + whereHe() + more + '">'
      + '<canvas class="pond" data-more="' + more + '" data-lit="' + (o.lit ? 1 : 0) + '" data-pose="' + (o.pose || 'idle') + '" data-fish="' + o.fish.join(',') + '" data-held="' + (o.held || '') + '"></canvas></div>'
      + '<button class="skytap" data-act="sky" aria-label="Show another time of day"></button>' + (preview ? '<p class="hourtag">' + PHASE_WORD[preview] + '</p>' : '') + '<div class="burst"></div></div>';
  }
  function stripHTML(fresh) {
    const t = today();
    const w0 = weekStart(t);
    const first = firstDay();
    let out = '<ol class="strip frame" aria-label="This week">';
    for (let i = 0; i < 7; i++) {
      const d = addDays(w0, i);
      const done = met(d);
      const isToday = +d === +t;
      const early = !done && d < first; // before he began there was nothing to miss
      const review = i === state.reviewDay && reviewIds(d).length > 0;
      const cls = 'day' + (isToday ? ' today' : '') + (d > t ? ' future' : '') + (early ? ' early' : '') + (isToday && fresh ? ' new' : '');
      const label = DAY_NAMES[i] + (done ? ', goal met' : d > t || early ? '' : dayKind(d, first) === 'part' ? ', some done' : ', not met') + (review ? ', review day' : '');
      out += '<li class="' + cls + '" aria-label="' + label + '"><span class="d">' + DAY_LETTERS[i] + '</span>'
        + dayMark(isToday && !done ? 'missed' : dayKind(d, first), 3, 'catchmark')
        + (review ? sp('net', 1, 'rev') : '') + '</li>';
    }
    return out + '</ol>';
  }

  // ---------- today ----------
  function renderToday() {
    const t = today();
    const lit = met(t);
    const ids = goalIds(t);
    const older = reviewIds(t); // fish from earlier weeks
    const review = !lit && t.getDay() === state.reviewDay ? older : ids.filter((id) => older.includes(id));
    const own = lit ? ids.filter((id) => !older.includes(id)) : weekIds(t); // before the day is met, with the ones still waiting for their text
    // A shadow until it is landed today; a kept fish that review brings back is known already, so it shows its colours.
    const week = weekIds(t);
    const row = (id) => rowHTML(id, { done: gotToday(id), colour: gotToday(id) || (isKeeper(id) && !own.includes(id)), move: own.length > 1 && own.includes(id) && week.includes(id) ? iso(weekStart(t)) : '', at: week.indexOf(id), of: week.length }); // only the week's own have an order
    let rows = own.map(row).join('');
    if (review.length) { // the review fish share one net, right under the week, which opens in place
      const got = review.filter(gotToday).length;
      rows = '<li class="vrow frame' + (got === review.length ? ' done' : '') + '"><button class="vopen" data-act="net" aria-expanded="' + netOpen + '" aria-label="Review: ' + got + ' of ' + review.length + ' landed">'
        + '<span class="netpic">' + sp('net', 2) + '</span><span class="ref">Review ' + got + ' / ' + review.length + '</span>' + sp('btn_next', 1, 'chev') + '</button></li>'
        + (netOpen ? review.map(row).join('').replace(/class="vrow/g, 'class="netted vrow') : '') + rows;
    }
    if (lit && own.length && own.every(isKeeper) && !rowsOf(nextWeek()).length) rows += '<li class="vrow frame"><button class="vopen" data-act="add" data-week="' + nextWeek() + '"><span></span><span class="ref">Pick next week’s verses</span>' + sp('btn_next', 1) + '</button></li>';
    const count = own.length + (review.length ? 1 : 0);
    view.innerHTML = '<div class="lake"><header class="dayhead"><h1 class="date">' + dateLabel(t) + '</h1>' + (state.sample ? sampleTag() : '') + '<a class="icon" href="#settings" aria-label="Settings">' + sp('btn_gear', 2) + '</a></header>' + sceneHTML({ lit: lit, fish: ids.filter((id) => !gotToday(id)) })
      + '<div class="deep">' + stripHTML() + (newHere() && !Object.keys(state.days).length && own.length > 1 ? '<p class="starter">' + own.length + ' verses to start with</p>' : '') + '<ul class="verses' + (count > 3 ? ' tight' : '') + (count > 4 ? ' many' : '') + '" data-week="' + iso(weekStart(t)) + '">' + rows + '</ul></div></div>';
    cta.innerHTML = ids.length
      ? '<button class="go frame lip' + (lit ? ' quiet' : '') + '" data-act="go">' + sp(sprite('btn_rod', 'btn_play'), 2) + 'Go fishing</button>' + addLink('beside go')
      : rows ? addLink('go') : '<button class="go frame lip" data-act="add" data-week="' + iso(weekStart(t)) + '">' + shade('btn_plus', 2, 'mark') + 'Add a verse</button>'; // nothing to fish for yet
  }

  // The way to Add, on Today and History.
  function addLink(cls) { return '<a class="' + cls + ' frame lip" href="#add" data-f="add">' + shade('btn_plus', 2, 'mark') + '<span>Add a verse</span></a>'; }

  // The rows come first: when they need more room than the screen has left, the scene gives up some sky.
  function fitScene(scroller) {
    const scene = scroller.querySelector('.scene');
    if (!scene || !scroller.clientHeight) return;
    scroller.classList.add('measuring'); // the opened net does not count, so opening it moves nothing above it
    scene.style.height = '';
    const over = scroller.scrollHeight - scroller.clientHeight;
    const h = scene.offsetHeight;
    if (over > 0) scene.style.height = Math.max(Math.min(h, scroller.clientHeight < 600 ? SCENE_LEAST : SCENE_MIN), h - over) + 'px';
    scroller.classList.remove('measuring');
    markCut(scroller);
  }
  // Where a scrolling box hides something, its edge fades out rather than slicing a line of text.
  function markCut(el) {
    el.classList.toggle('cut-top', el.scrollTop > 2);
    el.classList.toggle('cut-bottom', el.scrollHeight - el.clientHeight - el.scrollTop > 2);
  }
  app.addEventListener('scroll', (e) => { if (e.target.classList && (e.target.classList.contains('cuts') || e.target === view)) markCut(e.target); }, true);

  // ---------- add: next week, this week, and his lures ----------
  // For the plain add sheet: the built-in verses not planned for this week or a later one. One from an earlier week can come back.
  function unusedVerses() {
    const now = iso(weekStart(today()));
    const used = new Set(Object.keys(state.weeks).filter((k) => k >= now).flatMap((k) => state.weeks[k]));
    return window.VERSES.list.filter((v) => !used.has(v.id));
  }
  // One week's verses, each with a way to take it out. A verse just taken out leaves its row behind for a moment, the same height, with
  // Undo in it: nothing moves under the thumb, and Undo is not where the trash was.
  function orderOf(key) { // the week as it stands on Add: a row that still offers Undo keeps its place, saved or not
    const ids = (state.weeks[key] || []).slice();
    leaving.filter((l) => l.key === key && l.saved && !ids.includes(l.id)).sort((a, b) => a.at - b.at).forEach((l) => ids.splice(l.at, 0, l.id));
    return ids;
  }
  function rowsOf(key) { return orderOf(key).filter(known); }
  function weekRows(key, planned) {
    const ids = rowsOf(key);
    return '<ul class="verses tight plan" data-week="' + key + '">' + ids.map((id) => {
      const gone = leaving.find((l) => l.key === key && l.id === id);
      const at = ' data-id="' + id + '" data-week="' + key + '"';
      if (gone) return '<li class="vrow frame leaving" data-id="' + id + '" style="min-height:' + gone.h + 'px"><span class="ref">' + refHTML(refOf(id)) + '</span><button class="undo" data-act="putback"' + at + ' aria-label="Undo: keep ' + esc(refOf(id)) + '">' + sp('btn_back', 1) + 'Undo</button></li>';
      return rowHTML(id, { colour: found(id), week: key, move: key, at: ids.indexOf(id), of: ids.length, fresh: !!justAdded && justAdded.key === key && justAdded.id === id, tail: '<button class="icon" data-act="remove"' + at + ' aria-label="Remove ' + esc(refOf(id)) + '">' + sp('btn_trash', 2) + '</button>' });
    }).join('')
      + '<li class="empty">' + (planned ? 'Drag a verse here' : 'No verses yet') + '</li></ul>'; // seen only while the week holds nothing
  }
  function takeOut(key, id, h) {
    const l = { key: key, id: id, h: h, at: state.weeks[key].indexOf(id), saved: false };
    l.timer = setTimeout(() => { finishLeaving([l]); if (route === 'add') render(); }, UNDO_MS);
    leaving.push(l);
  }
  // Write the removals into the plan. Undo still works afterwards, for as long as its row is there.
  function saveLeaving() {
    const open = leaving.filter((l) => !l.saved);
    if (!open.length) return;
    open.forEach((l) => {
      state.weeks[l.key] = (state.weeks[l.key] || []).filter((id) => id !== l.id);
      l.saved = true;
    });
    settleToday();
    save();
  }
  // The time for Undo is over: the rows go, and with them the text of a verse that is in no week and was never practiced.
  function finishLeaving(which) {
    if (!which.length) return;
    saveLeaving();
    which.forEach((l) => clearTimeout(l.timer));
    leaving = leaving.filter((l) => !which.includes(l));
    if (window.VerseStore && window.VerseStore.remove) {
      const lost = which.map((l) => l.id).filter((id) => !daysOf(id) && !onWall(id) && !Object.values(state.weeks).some((ids) => ids.includes(id)) && !leaving.some((o) => o.id === id));
      lost.forEach((id) => { window.VerseStore.remove(id); delete state.versions[id]; delete state.tied[id]; });
      if (lost.length) save();
    }
  }
  function putBack(key, id) {
    const l = leaving.find((o) => o.key === key && o.id === id);
    if (!l) return;
    clearTimeout(l.timer);
    leaving = leaving.filter((o) => o !== l);
    const ids = state.weeks[key] || (state.weeks[key] = []);
    if (!l.saved || ids.includes(id)) return;
    ids.splice(l.at, 0, id);
    settleToday();
    save();
  }
  function weekName(key) {
    const n = Math.round((parse(key) - weekStart(today())) / (7 * 86400000));
    return n === 0 ? 'This week' : n === 1 ? 'Next week' : rangeLabel(parse(key));
  }
  function nextWeek() { return iso(addDays(weekStart(today()), 7)); }
  // His lures as a tackle box: a tray for each, with the verses tied to it, and one for those without. A verse on two lures lies in both trays.
  // A full tray shows its first few verses until it is opened (trays).
  function tackleHTML() {
    const mine = sorted(myVerses());
    const tray = (key, head, ids) => {
      const all = trays.has(key) || ids.length <= TRAY_MOST + 1; // never a button for a single verse
      return '<li class="tray"><div class="thead">' + head + '</div>' + (ids.length ? '<ul class="inlay">' + (all ? ids : ids.slice(0, TRAY_MOST)).map((id) => '<li><button class="tverse" data-act="open" data-id="' + id + '" data-i="' + key + '" aria-label="' + esc(saidRef(id) + ', ' + saidFish(id)) + '">'
        + '<span class="tfish">' + crop(fishOf(id), fishBox(fishOf(id)).w > 21 ? 1 : 2, found(id) ? '' : 'ghost') + '</span><span class="ref">' + refHTML(refOf(id), ownVersion(id)) + '</span></button></li>').join('')
        + (all ? '' : '<li><button class="tverse more" data-act="tray" data-i="' + key + '">All ' + ids.length + '</button></li>') + '</ul>' : '<p class="tnone">No verses yet</p>') + '</li>';
    };
    const loose = mine.filter((id) => !luresOf(id).length);
    return '<section class="tackle"><i class="thandle" aria-hidden="true"></i><div class="tlid"><h2>Tackle box</h2>' + (mine.length > 1 ? sortHTML() : '') + '</div>' + '<ul class="trays">' + (newHere() ? '<li class="tnote">A lure for each topic</li>' : '')
      + state.lures.map((l) => {
        const ids = mine.filter((id) => isTied(id, l.id));
        return tray(l.id, '<h3><button class="lure" data-act="lure" data-i="' + l.id + '" aria-label="' + esc(l.name) + ', ' + ids.length + (ids.length === 1 ? ' verse' : ' verses') + '. Change">' + lureImg(l.lure, 3) + '<b>' + esc(l.name) + '</b>' + sp('btn_next', 1) + '</button></h3>' + (ids.some(ready) ? '<button class="trun" data-act="lurerun" data-i="' + l.id + '" aria-label="Practice ' + esc(l.name) + '">Practice</button>' : ''), ids);
      }).join('')
      + (state.lures.length && loose.length ? tray('loose', '<h3 class="tloose">No lure yet</h3>', loose) : '')
      + (state.lures.length < LURES.length ? '<li><button class="lure new" data-act="newlure">' + sp('btn_plus', 2) + '<b>New lure</b></button></li>' : '') + '</ul></section>';
  }
  // Next week first, then this one. A later week is there only while it still holds verses, from when four could be planned.
  function renderAdd() {
    const now = iso(weekStart(today()));
    const next = nextWeek();
    const weeks = [next, now].concat(Object.keys(state.weeks).filter((k) => k > next && rowsOf(k).length).sort());
    const planned = weeks.some((k) => rowsOf(k).length);
    const to = [next, now].find((k) => rowsOf(k).length < MAX_PER_WEEK);
    view.innerHTML = '<div class="page"><header class="phead"><a class="icon" href="#' + addFrom + '" aria-label="Back to ' + TABS[addFrom] + '">' + sp('btn_back', 2) + '</a><h1 class="title">Add</h1>'
      + '<a class="icon" href="#settings" aria-label="Settings">' + sp('btn_gear', 2) + '</a></header>'
      + '<button class="go frame lip addone" data-act="addfirst"' + (to ? ' aria-label="Add a verse, ' + weekName(to).toLowerCase() + '">' + shade('btn_plus', 2, 'mark') + 'Add a verse' : ' disabled>Both weeks are full') + '</button>'
      + weeks.map((k, i) => '<section><h2 class="title next">' + weekName(k) + (i < 2 ? ' <small>' + rangeLabel(parse(k)) + '</small>' : '') + '</h2>' + weekRows(k, planned) + '</section>').join('')
      + tackleHTML() + '</div>';
    cta.innerHTML = '';
    justAdded = null;
  }

  // ---------- usage: how close the Pi is to each Bible service's limits ----------
  // window.USAGE (usage.js) is shaped like what the Pi will serve at /api/usage. Reached from the gear on Add, under the one other setting there is: the review day.
  function num(n) { return Number(n).toLocaleString('en-US'); }
  function clock(isoTime) {
    const d = new Date(isoTime);
    const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase();
    return iso(d) === iso(today()) ? time : MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + time; // the day too, once it is not today
  }
  // A stepped meter: whole segments only, green, then amber, then red. The numbers are always there as text too.
  // Where the service names no limit there is nothing to measure against, so it is a count alone.
  function gaugeHTML(who, m) {
    if (!m.limit) return '<div class="gauge"><div class="ghead"><span>' + esc(m.label) + '</span><span class="gv"><b>' + num(m.used) + '</b> ' + esc(m.unit || (m.used === 1 ? 'call' : 'calls')) + '</span></div></div>';
    const part = m.used / m.limit;
    const level = part >= GAUGE_BAD ? 'bad' : part >= GAUGE_WARN ? 'warn' : 'ok';
    const on = m.used > 0 ? Math.max(1, Math.min(GAUGE_SEGS, Math.round(part * GAUGE_SEGS))) : 0;
    const unit = m.unit ? ' ' + m.unit : '';
    const resets = m.resets ? parse(m.resets) : null;
    const said = num(m.used) + ' of ' + num(m.limit) + unit + (level === 'bad' ? ', at the limit' : level === 'warn' ? ', getting close' : '')
      + (resets ? ', resets ' + resets.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) : '');
    let segs = '';
    for (let i = 0; i < GAUGE_SEGS; i++) segs += i < on ? '<i class="on"></i>' : '<i></i>';
    return '<div class="gauge"><div class="ghead"><span>' + esc(m.label) + (resets ? '<small>resets ' + MONTHS[resets.getMonth()] + ' ' + resets.getDate() + '</small>' : '') + '</span>'
      + '<span class="gv"><b>' + num(m.used) + '</b> / ' + num(m.limit) + esc(unit) + '</span></div>'
      + '<div class="bar ' + level + '" role="meter" aria-label="' + esc(who + ', ' + m.label) + '" aria-valuemin="0" aria-valuemax="' + m.limit + '" aria-valuenow="' + m.used + '" aria-valuetext="' + esc(said) + '">' + segs + '</div></div>';
  }
  // Calls per day for the last 30 days as small bars in whole pixel steps: no axes, today marked.
  function monthBarsHTML(who, days) {
    const top = Math.max(1, Math.max.apply(null, days));
    const total = days.reduce((a, b) => a + b, 0);
    const bars = days.map((n, i) => {
      const steps = n > 0 ? 1 + Math.max(1, Math.round(n / top * 9)) : 1; // an empty day keeps a one-step stub, so the month reads as a row
      return '<i class="' + (n > 0 ? '' : 'z') + (i === days.length - 1 ? ' now' : '') + '" style="height:' + steps * 3 + 'px"></i>';
    }).join('');
    return '<div class="d30"><div class="cap" aria-hidden="true"><span>' + days.length + ' days</span><span>' + num(total) + '</span></div>'
      + '<div class="bars30" role="img" aria-label="' + esc(who) + ', calls per day over the last ' + days.length + ' days: ' + num(total) + ' in total, ' + num(days[days.length - 1]) + ' today">' + bars + '</div></div>';
  }
  function listed(names) { return names.length < 2 ? names.join() : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]; }
  function providerHTML(p) {
    const who = p.versions.join(' \u00b7 ');
    const spoken = listed(p.versions);
    const call = p.lastCall || {};
    const when = call.time ? clock(call.time) : '';
    const status = !p.lastCall ? '<p class="stat">' + shade('pip_off', 2) + '<span>' + (p.key === false ? 'no key yet' : 'no calls yet') + '</span></p>' : '<p class="stat' + (call.ok ? '' : ' fail') + '" role="img" aria-label="' + (call.ok ? 'Last call succeeded at ' + when : 'Last call failed with code ' + esc(call.code) + ' at ' + when) + '">'
      + (call.ok ? sp('pip_on', 2) : shade('pip_off', 2)) + '<span>' + (call.ok ? '' : esc(call.code) + ' \u00b7 ') + when + '</span></p>';
    const gauges = p.meters.filter((m) => m.key !== 'bibles').map((m) => gaugeHTML(spoken, m)).join('');
    const lines = p.meters.filter((m) => m.key === 'bibles').map((m) => '<p class="uline">' + num(m.used) + ' of ' + num(m.limit) + ' ' + esc(m.unit || m.label) + '</p>').join('');
    return '<section class="prov frame" aria-label="' + esc(spoken + ', from ' + p.name) + '"><div class="pvhead"><h2 class="pv">' + esc(who) + '<small>' + esc(p.name) + '</small></h2>' + status + '</div>'
      + gauges + lines + monthBarsHTML(spoken, p.daily || []) + '</section>';
  }
  // Where the days are kept, and how to take them along. confirming: Start my own was pressed once and waits for the second press.
  let confirming = false;
  let importSaid = '';
  function progressHTML() {
    const P = window.Persist;
    const st = P ? P.status() : { saved: stateSaved, server: 'off', serverAt: null };
    const at = st.serverAt ? clock(st.serverAt) : '';
    const server = { ok: at || 'Saved', pending: 'Waiting to save', failed: 'Not reached' + (at ? ', last ' + at : ''), off: 'No server copy', signin: 'Sign in to save' }[st.server];
    return '<h2>Your progress</h2><dl><div><dt>This phone</dt><dd>' + (st.saved && stateSaved ? 'Saved' : 'Not saved') + '</dd></div><div><dt>Server</dt><dd>' + server + '</dd></div></dl>'
      + (P ? '<div class="sacts"><button class="act frame lip" data-act="export">Export</button><label class="act frame lip">Import<input type="file" accept="application/json,.json" data-act="import" aria-label="Import a saved file"></label></div>' : '')
      + (importSaid ? '<p role="alert">' + esc(importSaid) + '</p>' : '')
      + (!state.sample ? '' : !confirming ? '<p>These days, fish and trophies started as a sample.</p><div class="sacts"><button class="act frame lip" data-act="own">Start my own</button></div>'
        : '<p id="ownsure">This clears every day, fish, trophy and award so far, and the past weeks. This week, next week, your lures and your settings stay.</p>'
          + '<div class="sacts"><button class="act frame lip" data-act="ownno">Cancel</button><button class="act frame lip sure gone" data-act="ownyes" aria-describedby="ownsure">Clear and start</button></div>');
  }
  function drawProgress(focus) {
    const box = view.querySelector('.prog');
    if (!box) return;
    const held = focus || (box.contains(document.activeElement) ? focusKey(document.activeElement) : null);
    box.innerHTML = progressHTML();
    const el = held && (box.querySelector(held) || view.querySelector('.phead a'));
    if (el) el.focus({ preventScroll: true });
  }
  // Leave the sample behind: no days, no fish found, an empty wall. What is planned from this week on stays, each verse with its fish.
  function startOwn() {
    const now = iso(weekStart(today()));
    const weeks = {};
    Object.keys(state.weeks).filter((k) => k >= now).forEach((k) => { weeks[k] = state.weeks[k]; });
    const kept = new Set(Object.values(weeks).flat());
    Object.keys(state.fish).forEach((id) => { if (!kept.has(id)) delete state.fish[id]; });
    Object.assign(state, { weeks: weeks, days: {}, wall: [], fades: {}, steps: {}, awards: {}, wear: {}, room: {}, byHeart: {}, dusted: {}, sample: false, session: null, started: now, began: iso(today()) });
    delete state.games; // what was played on the made-up record goes with it
    Object.keys(state.tied).forEach((id) => { if (!kept.has(id)) delete state.tied[id]; }); // the sample's own choices, for verses he has not picked // the prizes were won by the sample
    delete state.place;
    window.AwardsView.dress(state);
    confirming = false;
    save();
    render();
    spoken.textContent = 'Cleared. Your own days start today.';
  }
  view.addEventListener('change', (e) => {
    const file = e.target.dataset.act === 'import' && e.target.files[0];
    if (!file) return;
    file.text().then((text) => window.Persist.importText(text), () => ({ ok: false })).then((r) => {
      if (r && r.ok) { location.reload(); return; }
      importSaid = (r && r.message) || 'That file could not be read. Nothing was changed.';
      drawProgress('[data-act="import"]');
    });
  });
  function renderSettings() {
    cta.innerHTML = '';
    window.SettingsView.render(view, { state: state, save: save, say: (text) => { spoken.textContent = text; }, rerender: render, sprite: sp, progress: progressHTML });
  }
  function renderUsage() {
    cta.innerHTML = '';
    const data = window.USAGE || { providers: [] };
    view.innerHTML = '<div class="page"><header class="phead"><a class="icon" href="#' + usageFrom + '" aria-label="Back to ' + (TABS[usageFrom] || 'Settings') + '">' + sp('btn_back', 2) + '</a>'
      + '<h1 class="title">API calls</h1>' + (window.USAGE_LIVE ? '' : '<span class="tag">sample</span>') + '</header>' + data.providers.map(providerHTML).join('') + '</div>';
  }

  // ---------- sheets ----------
  // In place of the text of a verse that has none yet: a bobber on still water, or what went wrong and a way to try again.
  function waitHTML(id) {
    if (waiting(id) !== 'error') return '<p class="waitmsg">' + sp('bobber', 3) + '<span>' + (noServer() ? 'The words come once the server is running.' : 'Text on its way') + '</span></p>';
    const err = window.VerseStore.error(id) || {};
    const resets = err.resets && /^\d{4}-\d\d-\d\d/.test(err.resets) ? parse(err.resets.slice(0, 10)) : null;
    return '<div class="waitmsg"><p>' + esc(err.message || 'The text could not be fetched.') + (resets ? ' Resets ' + MONTHS[resets.getMonth()] + ' ' + resets.getDate() + '.' : '') + '</p>'
      + (noSuch(id) ? '' : '<button class="act frame lip" data-act="retry" data-id="' + id + '">Try again</button>') + '</div>';
  }
  function renderSheet() {
    sheet.hidden = !sheetView;
    if (!sheetView) { sheet.innerHTML = ''; sheetDrawn = null; return; }
    if (sheetView === sheetDrawn && document.activeElement === sheet.querySelector('.naming')) return; // not under a name that is being typed
    sheetDrawn = sheetView;
    const focus = sheet.contains(document.activeElement) ? focusKey(document.activeElement) : null;
    const was = sheet.querySelector('.sbody');
    const of = sheetView.id ? sheetView.id + versionOf(sheetView.id) : sheetView.kind;
    const at = was && was.dataset.of === of ? was.scrollTop : 0; // redrawn where it was, unless the text changed
    const tags = sheet.querySelector('.tags');
    const along = tags && was.dataset.of === of ? tags.scrollLeft : 0;
    const body = '<div class="sbody cuts" data-of="' + of + '">';
    const dialog = '<div class="sheet" role="dialog" aria-modal="true" aria-label="';
    const shut = '<button class="icon" data-act="shut" aria-label="Close">' + sp('btn_close', 2) + '</button>';
    if (sheetView.kind === 'fish') {
      const id = sheetView.id;
      const v = verseOf(id);
      const t = textOf(id);
      const keeper = isKeeper(id);
      const seen = found(id);
      const dusty = route === 'trophies' && onWall(id) && dust(id) > 0;
      sheet.innerHTML = dialog + esc(v.ref) + '"><div class="shead">' + transHTML(id) + '<span class="grow"></span>'
        + shut + '</div>' + body + '<div class="vfish" role="img" aria-label="' + esc(saidFish(id)) + (keeper ? ', kept' : seen ? ', not kept yet' : '') + '">' + withLures(id, fishImg(id, 5, seen)) + '</div>'
        + '<div class="vmeta">' + (keeper ? sizesHTML(id) : pipsHTML(id)) + '<p>' + nextHTML(id) + '</p></div>' + tagsHTML(id)
        + '<article class="vcard frame"><div class="chead"><div><h2 class="ref">' + refHTML(v.ref) + '</h2><p class="species">' + (seen ? esc(fishName(id)) + tierTag(tierOf(id)) : '') + '</p></div>'
        + tagHTML(t, sheetView.note, true) + '</div>' + (sheetView.note ? noteHTML(t) : '') + lackHTML(t)
        + (t.pending ? waitHTML(id) : '<p class="text' + sizeCls(t.text) + '">' + plainHTML(id, t) + '</p>') + '</article></div>'
        + '<div class="sfoot">' + (sheetView.full ? '<p class="watered">' + WALL_FULL + '</p>' : '') + '<div class="sacts">' + placeHTML(id) + waterHTML(id)
        + (!keeper ? '' : '<button class="act frame lip" data-act="mount">' + (onWall(id) ? 'Take down' : 'Hang in cabin') + '</button>')
        + (keeper && route === 'trophies' && onWall(id) ? '<button class="act frame lip" data-act="move">Move</button>' : '')
        + (dusty && !t.pending ? '<button class="act frame lip" data-act="practice" aria-label="Practice ' + esc(v.ref) + '">Practice</button>' : '') + '</div>'
        + (t.pending ? '' : dusty ? '<button class="go frame lip" data-act="dust">' + shade('web_small', 2, 'mark') + 'Dust it off</button>' : '<button class="go frame lip" data-act="practice" aria-label="Practice ' + esc(v.ref) + '">' + sp(sprite('btn_rod', 'btn_play'), 2) + 'Practice</button>') + '</div></div>';
    } else if (sheetView.kind === 'dust') {
      sheet.innerHTML = dialog + 'Dust off ' + esc(refOf(sheetView.id)) + '"><div class="shead"><h2 class="stitle">Dust it off</h2>' + shut + '</div>' + body + dustHTML() + '</div></div>';
    } else if (sheetView.kind === 'hang') {
      const free = sorted(caughtIds().filter((id) => !onWall(id)));
      const cells = free.map((id) => '<li><button class="catch keeper" data-act="hang" data-id="' + id + '" aria-label="Hang ' + esc(refOf(id)) + ', ' + esc(saidFish(id)) + ', size ' + sizeOf(id) + ' of ' + GROW_DAYS.length + '">'
        + withLures(id, sp(fishOf(id), 3)) + '<span class="ref">' + refHTML(refOf(id)) + '</span>' + sizesHTML(id) + '</button></li>').join('');
      sheet.innerHTML = dialog + 'Hang a fish on the wall"><div class="shead">' + (free.length > 1 ? sortHTML() : '') + '<span class="grow"></span>' + shut + '</div>'
        + (sheetView.full ? '<p class="watered">' + WALL_FULL + '</p>' : '') + body + '<ul class="catches" aria-label="Caught fish not on the wall">' + cells + '</ul></div></div>';
    } else if (sheetView.kind === 'lure') {
      sheet.innerHTML = dialog + 'Lure"><div class="shead">' + lureHTML(shut, body) + '</div>';
    } else if (sheetView.kind === 'species') {
      sheet.innerHTML = dialog + 'Fish found"><div class="shead"><h2 class="stitle">Fish found</h2>' + (Object.keys(foundSpecies()).length > 1 ? sortHTML() : '') + shut + '</div>' + body + speciesHTML() + '</div></div>';
    } else {
      const rows = unusedVerses().map((v) => '<li><button class="verse pick frame" data-act="pick" data-id="' + v.id + '" aria-label="Add ' + esc(v.ref) + '">'
        + (daysOf(v.id) ? sp(fishOf(v.id), 1) : sp('hook', 2)) + '<span><span class="ref">' + esc(v.ref) + '</span><span class="snip">' + esc(textOf(v.id).text.split(' ').slice(0, 5).join(' ').replace(/[^\p{L}\p{N}]+$/u, '')) + '…</span></span>'
        + sp('btn_plus', 2) + '</button></li>').join('');
      sheet.innerHTML = dialog + 'Add a verse"><div class="shead"><span class="tag">sample</span>'
        + '<p>' + (rows ? '' : 'No more sample verses to add.') + '</p>'
        + shut + '</div>' + body + '<ul class="verses">' + rows + '</ul></div></div>';
    }
    hydrate(sheet);
    if (sheetView.kind === 'dust') paintDust();
    const box = sheet.querySelector('.sbody');
    box.scrollTop = at;
    if (along) sheet.querySelector('.tags').scrollLeft = along;
    markCut(box);
    if (sheetView.kind === 'dust') { const w = box.querySelector('.w.next'); if (w) w.scrollIntoView({ block: 'nearest' }); }
    const el = focus && (sheet.querySelector(focus) || sheet.querySelector('[data-act="shut"]'));
    if (el) el.focus({ preventScroll: true });
  }
  // On a verse's sheet: every lure he has, by name. One press ties it on, the next takes it off. Those it carried when the sheet was opened come first.
  function tagsHTML(id) {
    if (!sheetView.first) sheetView.first = luresOf(id);
    const first = sheetView.first.filter((l) => state.lures.includes(l));
    return '<div class="tags" role="group" aria-label="Lures">' + first.concat(state.lures.filter((l) => !first.includes(l))).map((l) => {
      const on = isTied(id, l.id);
      return '<button class="ltag" data-act="tie" data-i="' + l.id + '" aria-pressed="' + on + '">' + lureImg(l.lure, 2) + '<span>' + esc(l.name) + '</span>' + sp(on ? 'btn_check' : 'btn_plus', 1) + '</button>';
    }).join('') + (state.lures.length < LURES.length ? '<button class="ltag new" data-act="newlure">' + sp('btn_plus', 1) + '<span>New lure</span></button>' : '') + '</div>';
  }
  // The sheet of one lure: its name, its colour, and every verse he has, to tie on or take off. ids is the list as it was when it was
  // opened, those on the lure first, so that nothing moves by being ticked. A new one (group null) lives in draft until it has a verse,
  // or is closed with a name. verse is the one it was made for, from that verse's own sheet.
  function openLure(group, verse) {
    const free = LURES.find((l) => !state.lures.some((o) => o.lure === l[0]));
    const mine = sorted(myVerses());
    const on = (id) => (group ? isTied(id, group) : id === verse);
    const back = sheetView;
    if (back) back.top = sheet.querySelector('.sbody').scrollTop;
    openSheet({ kind: 'lure', group: group || null, draft: group ? null : { lure: free[0], name: '', verse: verse || null }, typed: null, sure: false, born: !group, ids: mine.filter(on).concat(mine.filter((id) => !on(id))), back: back });
    if (!group) sheet.querySelector('.naming').focus({ preventScroll: true });
  }
  function lureOpen() { return state.lures.find((l) => l.id === sheetView.group) || sheetView.draft; }
  function lureHTML(shut, body) {
    const l = lureOpen();
    const isNew = !sheetView.group;
    const colours = LURES.map((c) => {
      const other = state.lures.find((o) => o !== l && o.lure === c[0]);
      return '<button class="icon" data-act="lurecolour" data-i="' + c[0] + '" aria-pressed="' + (l.lure === c[0]) + '" aria-label="' + c[1] + (other ? ', used for ' + esc(other.name) : '') + '"' + (other ? ' disabled' : '') + '>' + lureImg(c[0], 2) + '</button>';
    }).join('');
    const rows = sheetView.ids.filter(known).map((id) => {
      const on = isNew ? id === l.verse : isTied(id, l.id);
      return '<li><button class="chip" role="checkbox" aria-checked="' + on + '" data-act="tie" data-id="' + id + '" aria-label="' + esc(saidRef(id) + ', ' + saidFish(id)) + '">' + withLures(id, fishImg(id, 2, found(id))) + '<span class="ref">' + refHTML(refOf(id), ownVersion(id)) + '</span><span class="tick"><i>' + (on ? sp('btn_check', 2) : '') + '</i></span></button></li>';
    }).join('');
    return lureImg(l.lure, 3) + '<input class="naming" type="text" maxlength="' + LURE_NAME_MOST + '" value="' + esc(sheetView.typed === null ? l.name : sheetView.typed) + '" placeholder="Name, like Hope" aria-label="Name of this lure" autocomplete="off" enterkeyhint="done">' + shut + '</div>'
      + body + '<div class="colours" role="group" aria-label="Lure">' + colours + '</div>'
      + (rows ? '<div class="ltie"><h2>Tie it to</h2>' + (sheetView.ids.length > 1 ? sortHTML() : '') + '</div><ul class="chips">' + rows + '</ul>' : '<p class="ltie">Verses you add can be tied to it.</p>') + '</div>'
      + '<div class="sfoot">' + (sheetView.sure ? '<p id="luresure" class="watered">Remove ' + esc(l.name) + '? The verses stay.</p><div class="sacts"><button class="act frame lip" data-act="lurekeep">Cancel</button><button class="act frame lip sure gone" data-act="luregone" aria-describedby="luresure">Remove</button></div>'
        : '<div class="sacts">' + (isNew || sheetView.born ? '' : '<button class="act frame lip" data-act="lureask">Remove</button>') + '<button class="act frame lip sure" data-act="luredone">Done</button></div>') + '</div>';
  }
  function makeLure() { // the draft becomes one of his lures; without a name it goes by its colour
    const d = sheetView.draft;
    sheetView.group = 'lure-' + Date.now().toString(36);
    state.lures.push({ id: sheetView.group, lure: d.lure, name: d.name || lureWord(d.lure) });
    if (d.verse) tie(d.verse, sheetView.group, true);
    save();
  }
  // What is pressed on a lure's sheet. Returns whether it was one of these.
  function pressLure(act, el) {
    const l = lureOpen();
    const naming = sheet.querySelector('.naming');
    if (act === 'luredone') {
      if (!sheetView.group && l.verse) makeLure();
      shutSheet();
      return true;
    }
    if (act === 'sort') { // now those on the lure come first again
      nextSort();
      const all = sorted(sheetView.ids);
      const on = (id) => (sheetView.group ? isTied(id, l.id) : id === l.verse);
      sheetView.ids = all.filter(on).concat(all.filter((id) => !on(id)));
      if (document.activeElement === naming) el.focus({ preventScroll: true });
      render();
      return true;
    }
    if (act === 'luregone') {
      state.lures = state.lures.filter((o) => o !== l);
      Object.keys(state.tied).forEach((id) => tie(id, l.id, false));
      save();
      sheetView.group = null;
      sheetView.draft = null;
      shutSheet();
      spoken.textContent = l.name + ' removed';
      return true;
    }
    if (act === 'tie') {
      const id = el.dataset.id;
      if (sheetView.group) { tie(id, l.id, !isTied(id, l.id)); save(); }
      else if (l.verse === id) l.verse = null;
      else { makeLure(); tie(id, sheetView.group, true); save(); }
    } else if (act === 'lurecolour') {
      if (l.name === lureWord(l.lure)) l.name = lureWord(el.dataset.i); // still going by its colour
      l.lure = el.dataset.i;
      if (sheetView.group) save();
    } else if (act === 'lureask' || act === 'lurekeep') sheetView.sure = act === 'lureask';
    else return false;
    if (document.activeElement === naming) el.focus({ preventScroll: true }); // a tap on an iPhone leaves the name in hand
    render();
    const to = { lureask: 'lurekeep', lurekeep: 'lureask' }[act];
    if (to) sheet.querySelector('[data-act="' + to + '"]').focus({ preventScroll: true });
    return true;
  }
  sheet.addEventListener('input', (e) => {
    if (!e.target.matches('.naming')) return;
    const name = e.target.value.trim();
    const l = lureOpen();
    sheetView.typed = e.target.value;
    l.name = name || (sheetView.group ? lureWord(l.lure) : '');
    if (sheetView.group) save();
  });
  sheet.addEventListener('keydown', (e) => { // the name is done: on to the verses
    if (e.key !== 'Enter' || e.isComposing || !e.target.matches('.naming')) return;
    e.preventDefault();
    (sheet.querySelector('.chip') || sheet.querySelector('[data-act="luredone"]')).focus({ preventScroll: true });
    renderSheet();
  });
  // What the dots beside it count toward, in a few words.
  function nextHTML(id) {
    const days = daysOf(id);
    const plural = (n) => n + (n === 1 ? ' day' : ' days');
    if (!isKeeper(id)) { const n = PIP_DAYS[PIP_DAYS.length - 1] - days; return n + (n === 1 ? ' more day to keep' : ' more days to keep'); }
    const next = GROW_DAYS.find((need) => need > days);
    return next ? 'Next size in ' + plural(next - days) : 'Full size';
  }
  // On Add, the sheet of a planned verse can do what dragging its row does.
  function plannedIn(id) { return [today(), addDays(today(), 7)].map((d) => iso(weekStart(d))).find((key) => rowsOf(key).includes(id) && !isLeaving(key, id)); }
  function placeHTML(id) {
    const key = route === 'add' && plannedIn(id);
    if (!key) return '';
    const rows = rowsOf(key);
    const at = rows.indexOf(id);
    const next = iso(weekStart(addDays(today(), 7)));
    return (rows.length < 2 ? '' : '<div class="rank"><button class="act frame lip up" data-act="up" aria-label="Move up"' + (at ? '' : ' disabled') + '>' + sp('btn_back', 2) + '</button><span>' + (at + 1) + ' of ' + rows.length + '</span>'
      + '<button class="act frame lip down" data-act="down" aria-label="Move down"' + (at < rows.length - 1 ? '' : ' disabled') + '>' + sp('btn_back', 2) + '</button></div>')
      + (key === next || noRoom(id, key, next) ? '' : '<button class="act frame lip" data-act="later" aria-label="Move ' + esc(refOf(id)) + ' to next week">Next week</button>');
  }
  // In the sheet of a verse that is not in this week: one press puts it back in the water. The line that answers takes the same room.
  function waterHTML(id) {
    const ids = weekIds(today());
    if (ids.includes(id)) return sheetView.watered ? '<p class="watered" role="status">' + sp('hook_fish', 2) + 'In this week</p>' : '';
    if (rowsOf(iso(weekStart(today()))).length >= MAX_PER_WEEK) return '<p class="watered">This week is full</p>';
    return '<button class="act frame lip" data-act="water" aria-label="Put ' + esc(refOf(id)) + ' in this week">' + sp('btn_plus', 2) + 'This week</button>';
  }
  function putInWeek(key, id) {
    const ids = state.weeks[key] || (state.weeks[key] = []);
    if (isLeaving(key, id)) { putBack(key, id); return true; } // it was only just taken out
    if (ids.includes(id) || rowsOf(key).length >= MAX_PER_WEEK) return false;
    ids.push(id);
    giveFish(state, id); // the verse meets its fish here, and keeps it
    settleToday();
    save();
    return true;
  }

  // ---------- history ----------
  // What has been done, never what is planned: the streak and the fish found on top, then the days as weeks, months or a year,
  // newest first in each. A day that was done away from the phone can be counted afterwards, on its card; the weeks ahead are on Add.
  function renderHistory() {
    const done = Object.values(state.days).filter((d) => d.met).length; // said instead of a streak of none
    const tally = '<ul class="tally frame"><li>' + (streak() || !done ? '<b>' + streak() + '</b><span>day streak</span>' : '<b>' + done + '</b><span>' + (done === 1 ? 'day' : 'days') + ' done</span>') + (state.sample ? sampleTag() : '') + '</li>'
      + '<li><button data-act="species"><b>' + Object.keys(foundSpecies()).length + '<small> of ' + NET_FULL + '</small></b><span>fish found</span>' + sp('btn_next', 1) + '</button></li></ul>';
    const pick = '<div class="hbar"><div class="seg views" role="group" aria-label="Show history by">'
      + VIEWS.map((v) => '<button data-act="hist" data-i="' + v[0] + '" aria-pressed="' + (histView === v[0]) + '">' + v[1] + '</button>').join('') + '</div></div>';
    view.innerHTML = '<div class="page"><h1 class="spoken">History</h1>' + tally + addLink('act sure addlink') + pick + keyHTML() + { weeks: weeksHTML, months: monthsHTML, year: yearHTML }[histView]() + '</div>';
    cta.innerHTML = '';
  }
  // On the made-up history, for as long as it is there; it leads to the setting that clears it.
  function sampleTag() { return '<button class="tag" data-act="ownask" aria-label="This is a sample. Start my own">sample</button>'; }
  // How a day went, which is also its class in Months, in Year and in the key. from is firstDay(): before it there was nothing to miss.
  const DAY_WORD = { future: 'to come', met: 'done', part: 'some done', before: 'not done', now: 'not done yet', missed: 'missed' };
  function dayKind(d, from) {
    const rec = state.days[iso(d)];
    return d > today() ? 'future' : rec && rec.met ? 'met' : rec && rec.got.length ? 'part' : d < from ? 'before' : +d === +today() ? 'now' : 'missed';
  }
  // What the marks mean, made of the marks themselves. Each day says the same in words to a screen reader.
  function dayMark(kind, scale, cls) { // some done is half a fish on its hook, as half a dot is half a step
    if (kind !== 'part') return sp(kind === 'met' ? 'hook_fish' : 'hook', scale, cls);
    return '<span class="halfday">' + sp('hook', scale) + sp('hook_fish', scale) + '</span>';
  }
  function keyHTML() {
    const days = [['met', 'Done'], ['part', 'Some done'], ['missed', 'Missed'], ['now today', 'Today']];
    const marks = histView === 'weeks' ? [[dayMark('met', 2), 'Done'], [dayMark('part', 2), 'Some done'], [dayMark('missed', 2), 'Not done']]
      : days.map((k) => [histView === 'months' ? '<i class="cell ' + k[0] + '"></i>' : '<span class="mini"><i class="' + k[0] + '"></i></span>', k[1]]);
    return '<ul class="key" aria-hidden="true">' + marks.map((m) => '<li>' + m[0] + m[1] + '</li>').join('') + '</ul>';
  }
  // The bare board on the wall: what it is for, and once something has been landed, how long until that hangs here.
  function boardHTML(bare) {
    const near = allIds().filter(found).sort((a, b) => daysOf(b) - daysOf(a))[0];
    const left = near && PIP_DAYS[PIP_DAYS.length - 1] - daysOf(near);
    return '<a class="nomount words"' + bare + ' href="#today">' + (near ? crop(fishOf(near), fishBox(fishOf(near)).w > 21 ? 1 : 2) + '<span>Hangs here in ' + left + (left === 1 ? ' day' : ' days') + '</span>' : sp('hook', 2) + '<span>Kept fish hang here</span>') + '</a>';
  }
  // One verse as a line in a week: its fish, its reference, its pips.
  function chipHTML(id, week) {
    return '<li><button class="chip" data-act="open" data-id="' + id + '"' + (week ? ' data-week="' + week + '"' : '') + ' aria-label="' + esc(saidRef(id) + ', ' + saidFish(id) + ', ' + keepWords(id)) + '">'
      + withLures(id, fishImg(id, 2, found(id))) + '<span class="ref">' + refHTML(refOf(id), ownVersion(id)) + '</span>' + pipsHTML(id) + '</button></li>';
  }
  // A few weeks at a time: the rest are added as he scrolls down to them, or with the button that stands at the end of the list.
  let weeksShown = WEEKS_PAGE;
  function weeksHTML() {
    const total = weeksTotal();
    return '<ul class="weeks">' + weekCards(0, weeksShown) + '</ul>' + (total > weeksShown ? '<button class="act frame lip older" data-act="older">Earlier weeks</button>' : '');
  }
  function weeksTotal() { return Math.round((weekStart(today()) - weekStart(firstDay())) / (7 * 86400000)) + 1; }
  function moreWeeks() {
    const end = view.querySelector('.older');
    if (!end) return;
    const list = view.querySelector('.weeks');
    const held = document.activeElement === end;
    const next = list.children.length;
    list.insertAdjacentHTML('beforeend', weekCards(weeksShown, weeksShown + WEEKS_PAGE));
    weeksShown += WEEKS_PAGE;
    for (let i = next; i < list.children.length; i++) hydrate(list.children[i]);
    if (weeksTotal() <= weeksShown) end.remove();
    if (held) { const to = list.children[next] && list.children[next].querySelector('button'); (to || view).focus({ preventScroll: true }); }
  }
  view.addEventListener('scroll', () => {
    const end = view.querySelector('.older');
    if (end && end.offsetTop - view.scrollTop - view.clientHeight < 600) moreWeeks();
  });
  function weekCards(from, to) {
    const t = today();
    const first = firstDay();
    const stop = weekStart(first);
    let out = '';
    for (let w = addDays(weekStart(t), -7 * from), n = from; w >= stop && n < to; w = addDays(w, -7), n++) {
      const key = iso(w);
      const ids = weekIds(w);
      let open = false;
      const days = DAY_LETTERS.map((l, i) => {
        const d = addDays(w, i);
        const at = iso(d);
        const cls = 'day' + (+d === +t ? ' today' : '') + (d > t ? ' future' : '') + (d < first && !met(d) ? ' early' : '');
        const said = ' aria-label="' + dateLabel(d) + ', ' + DAY_WORD[dayKind(d, first)] + '"';
        const mark = '<span class="d">' + l + '</span>' + dayMark(dayKind(d, first), 2);
        if (d > t) return '<li class="' + cls + '"' + said + '>' + mark + '</li>';
        const on = !!dayOpen && dayOpen.key === at;
        open = open || on;
        return '<li><button class="' + cls + '" data-act="day" data-i="' + at + '" aria-expanded="' + on + '"' + (+d === +t ? ' aria-current="date"' : '') + said + '>' + mark + '</button></li>';
      }).join('');
      out += '<li class="past frame"><h2 class="range">' + (+w === +weekStart(t) ? '<b>This week</b> ' : '') + rangeLabel(w) + '</h2><ol class="wdays">' + days + '</ol>'
        + (open ? dayHTML(first) : ids.length ? '<ul class="chips">' + ids.map((id) => chipHTML(id, key)).join('') + '</ul>' : '') + '</li>'; // an open day lists its verses itself
    }
    return out;
  }
  function monthId(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function monthLength(d) { return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); }
  // Real month calendars, Sunday first, from this month back to the first one with anything in it.
  function monthsHTML() {
    const t = today();
    const from = firstDay();
    let out = '';
    for (let m = new Date(t.getFullYear(), t.getMonth(), 1); m >= new Date(from.getFullYear(), from.getMonth(), 1); m = new Date(m.getFullYear(), m.getMonth() - 1, 1)) out += monthHTML(m, t, from);
    return out;
  }
  function monthHTML(m, t, from) {
    const name = MONTH_NAMES[m.getMonth()];
    const length = monthLength(m);
    let cells = '';
    let open = '';
    for (let n = 1; n <= length; n++) {
      const d = new Date(m.getFullYear(), m.getMonth(), n);
      const key = iso(d);
      const rec = state.days[key];
      const kind = dayKind(d, from);
      const cls = 'cell ' + kind + (+d === +t ? ' today' : '');
      const at = n === 1 ? ' style="grid-column-start:' + (d.getDay() + 1) + '"' : '';
      if (d > t) cells += '<span class="' + cls + '"' + at + '>' + n + '</span>';
      else {
        const got = rec ? rec.got.filter(known).length : 0;
        cells += '<button class="' + cls + '"' + at + ' data-act="day" data-i="' + key + '" aria-expanded="' + (!!dayOpen && dayOpen.key === key) + '"' + (+d === +t ? ' aria-current="date"' : '')
          + ' aria-label="' + DAY_NAMES[d.getDay()] + ', ' + name + ' ' + n + ', ' + DAY_WORD[kind] + (got ? ', ' + got + ' landed' : '') + '">' + n + '</button>';
        if (dayOpen && dayOpen.key === key) open = dayHTML(from);
      }
      if (open && (d.getDay() === 6 || n === length)) { cells += open; open = ''; } // the card opens under the day's own week
    }
    return '<section class="cal" id="m' + monthId(m) + '"><h2 tabindex="-1">' + name + ' ' + m.getFullYear() + '</h2><div class="weekdays" aria-hidden="true">' + DAY_LETTERS.map((l) => '<span>' + l + '</span>').join('') + '</div><div class="cells">' + cells + '</div></section>';
  }
  // The card of a day: what it asked for (goal) and whatever else was landed on it, listed (ids) as they were when it was opened, so that
  // nothing leaves the list by being unticked. was is the day's record from before "Count it done", for Undo: null for none.
  function openDay(key) {
    const goal = goalIds(parse(key));
    const rec = state.days[key];
    return { key: key, goal: goal, ids: Array.from(new Set(goal.concat(rec ? rec.got.filter(known) : []))), was: undefined };
  }
  // On a day gone by each verse can be ticked or unticked, or the whole day counted. Today is only shown: its fish are landed by fishing.
  function dayHTML(from) {
    const past = dayOpen.key !== iso(today());
    if (!past) dayOpen = openDay(dayOpen.key); // it may have been fished since
    const d = parse(dayOpen.key);
    const rec = state.days[dayOpen.key] || { got: [], met: false };
    const word = DAY_WORD[dayKind(d, from)];
    const rows = dayOpen.ids.map((id) => {
      const on = rec.got.includes(id);
      const mark = '<i>' + (on ? sp('btn_check', 2) : '') + '</i>';
      return '<li><button class="chip" data-act="open" data-id="' + id + '" data-i="' + dayOpen.key + '" aria-label="' + esc(saidRef(id) + ', ' + saidFish(id)) + '">' + withLures(id, fishImg(id, 2, found(id))) + '<span class="ref">' + refHTML(refOf(id), ownVersion(id)) + '</span></button>'
        + (past ? '<button class="tick" role="checkbox" aria-checked="' + on + '" data-act="tick" data-id="' + id + '" aria-label="' + esc(refOf(id)) + ' done">' + mark + '</button>'
          : '<span class="tick" role="img" aria-label="' + (on ? 'Landed' : 'Still in the water') + '">' + mark + '</span>') + '</li>';
    }).join('');
    return '<div class="dayc frame"><h3>' + sp(rec.met ? 'hook_fish' : 'hook', 2) + '<span>' + dateLabel(d) + '<small>' + word[0].toUpperCase() + word.slice(1) + '</small></span></h3>'
      + (rows ? '<ul class="chips">' + rows + '</ul>' : '')
      + (past ? '<button class="act frame lip' + (rec.met ? '' : ' sure') + '" data-act="dayall">' + (rec.met ? sp('btn_back', 1) + 'Undo' : 'Count it done') + '</button>'
        : rec.met || !rows ? '' : '<button class="act frame lip sure" data-act="fish">' + sp(sprite('btn_rod', 'btn_play'), 2) + 'Go fishing</button>') + '</div>';
  }
  // Write the open day down: done when he counted it done, or when everything it asked for is ticked. A day with nothing in it has no record.
  function setDay(got, done) {
    const goal = dayOpen.goal;
    const all = goal.length > 0 && goal.every((id) => got.includes(id));
    if (got.length || done) state.days[dayOpen.key] = { got: got, met: done || all, goal: goal }; else delete state.days[dayOpen.key];
  }
  function tickDay(id) { // null for the whole day: count it done, or take that back
    const rec = state.days[dayOpen.key] || { got: [], met: false };
    if (id) {
      dayOpen.was = undefined;
      setDay(rec.got.includes(id) ? rec.got.filter((g) => g !== id) : rec.got.concat(id), rec.met && !dayOpen.goal.length);
    } else if (!rec.met) {
      dayOpen.was = state.days[dayOpen.key] ? JSON.stringify(rec) : null;
      setDay(Array.from(new Set(rec.got.concat(dayOpen.goal))), true);
    } else {
      if (dayOpen.was) state.days[dayOpen.key] = JSON.parse(dayOpen.was); else setDay(rec.got.filter((g) => !dayOpen.goal.includes(g)), false);
      dayOpen.was = undefined;
    }
    save();
    const top = view.scrollTop;
    render();
    view.scrollTop = top;
    const now = state.days[dayOpen.key];
    const d = parse(dayOpen.key);
    spoken.textContent = dateLabel(d) + ', ' + (dayOpen.ids.length ? dayOpen.ids.filter((g) => now && now.got.includes(g)).length + ' of ' + dayOpen.ids.length + ', ' : '') + DAY_WORD[dayKind(d, firstDay())] + '. ' + streak() + ' day streak.';
  }
  // A year at once, newest month first, with its totals: this year from this month back, an earlier one from December.
  // A month with anything in it opens in Months.
  function yearHTML() {
    const t = today();
    const from = firstDay();
    const y = Math.min(t.getFullYear(), Math.max(from.getFullYear(), histYear || t.getFullYear()));
    let months = '';
    let total = 0;
    for (let i = y === t.getFullYear() ? t.getMonth() : 11; i >= 0; i--) {
      const m = new Date(y, i, 1);
      let lit = 0;
      let cells = '<i class="blank"></i>'.repeat(m.getDay());
      for (let n = 1; n <= monthLength(m); n++) {
        const d = new Date(y, i, n);
        const kind = dayKind(d, from);
        if (kind === 'met') lit++;
        cells += '<i class="' + kind + (+d === +t ? ' today' : '') + '"></i>'; // one still to come is not drawn
      }
      total += lit;
      const inside = '<span class="mname">' + MONTHS[i] + '</span><span class="mini">' + cells + '</span>';
      const has = m <= t && new Date(y, i + 1, 0) >= from;
      months += '<li>' + (has ? '<button class="month" data-act="month" data-i="' + monthId(m) + '" aria-label="' + MONTH_NAMES[i] + ' ' + y + ', ' + lit + (lit === 1 ? ' day done' : ' days done') + '">' + inside + '</button>' : '<div class="month off" aria-hidden="true">' + inside + '</div>') + '</li>';
    }
    const fish = foundSpecies();
    const fresh = Object.keys(fish).filter((f) => fish[f].since.slice(0, 4) === String(y)).length;
    const step = (to, icon, word) => '<button class="icon" data-act="yearto" data-i="' + icon + '" data-year="' + to + '" aria-label="' + word + '"' + (to < from.getFullYear() || to > t.getFullYear() ? ' disabled' : '') + '>' + sp(icon, 2) + '</button>';
    const sum = (n, one, many) => '<li><b>' + n + '</b> ' + (n === 1 ? one : many) + '</li>';
    return '<div class="stepper">' + step(y - 1, 'btn_back', 'Earlier year') + '<h2>' + y + '</h2>' + step(y + 1, 'btn_next', 'Later year') + '</div>'
      + '<ul class="sums">' + sum(total, 'day done', 'days done') + sum(weeksDone(y), 'full week', 'full weeks') + sum(fresh, 'new fish', 'new fish') + '</ul><ul class="months">' + months + '</ul>';
  }

  // Every species in the lake, the special ones first. One that has been landed shows its colours, its name and its verse; the rest
  // are shapes in the water, so what is still out there can be seen but not read.
  function speciesHTML() {
    const have = foundSpecies();
    const order = sorted(Object.values(have).map((h) => h.ids[0]));
    const cell = (f) => {
      const id = have[f].ids[0];
      const keeper = isKeeper(id);
      return '<li><button class="catch keeper ' + tierOfFish(f) + '" data-act="open" data-id="' + id + '" aria-label="' + esc(saidFish(id) + ', ' + refOf(id)) + (keeper ? ', kept, size ' + sizeOf(id) + ' of ' + GROW_DAYS.length : ', ' + keepWords(id)) + '">'
        + withLures(id, sp('fish_' + f, 3)) + '<span class="name">' + esc(SPECIES[f].name) + '</span><span class="ref">' + refHTML(refOf(id)) + '</span>' + (keeper ? sizesHTML(id) : pipsHTML(id)) + '</button></li>';
    };
    return ['legend', 'rare', 'common'].map((tier) => {
      const all = ROSTER.map((f) => f.id).filter((f) => tierOfFish(f) === tier);
      if (!all.length) return '';
      const got = all.filter((f) => have[f]).sort((a, b) => order.indexOf(have[a].ids[0]) - order.indexOf(have[b].ids[0]));
      const out = all.filter((f) => !have[f]);
      return '<section class="kin ' + tier + '"><h3>' + (tierTag(tier) || 'Common') + '<span>' + got.length + ' of ' + all.length + '</span></h3>'
        + (got.length ? '<ul class="catches">' + got.map(cell).join('') + '</ul>' : '')
        + (out.length ? '<div class="unseen" role="img" aria-label="' + out.length + ' not found yet">' + out.map((f) => '<span>' + shade('fish_' + f, 2).replace('<img', '<img data-late="1"') + '</span>').join('') + '</div>' : '') + '</section>';
    }).join('');
  }

  // ---------- trophies: the wall of the cabin ----------
  // The room is painted by cabin-view.js (window.CabinView), and every fish hangs on a wooden plaque in the part of the wall it leaves
  // free. If its pictures cannot be fetched there is the older wall of planks, where the fish hang bare and the whole screen is wall.
  // state.wall is the ordered list of hung fish, last on top: { id, x, y }, with x and y the fish's centre as fractions
  // of that free part, so an arrangement survives a different screen. On the wall one sprite pixel is (size + 1) CSS pixels.
  function cabin() { return !!(window.CabinView && !window.CabinView.failed()); } // its measures are known before its pictures are in
  // The switch over the wall and over Awards: one tab, two rooms. Each side says in a word or two how things stand there.
  function roomsHTML() {
    const dusty = hungFish().filter((m) => dust(m.id)).length;
    const won = window.Awards.list.filter((a) => (state.awards || {})[a.id]).length;
    return '<div class="rooms" role="group" aria-label="Trophies">' + [['trophies', 'Wall', dusty ? dusty + ' dusty' : ''], ['awards', 'Awards', won + ' of ' + window.Awards.list.length]].map((r) => '<a href="#' + r[0] + '" data-f="' + r[0] + '"' + (route === r[0] ? ' aria-current="page"' : '') + '>' + r[1] + (r[2] ? ' <small>' + r[2] + '</small>' : '') + '</a>').join('') + '</div>';
  }
  // Paint the room into its canvas; CabinView sizes it. Returns where plaques may hang, in CSS px: { x, y, w, h, back, wide, deep, from, home }. w and h are the
  // part over the hearth, which a fish's place is a share of; the wall goes on to wide, and past from it goes down to deep; to the left it goes on to -back. The rest scrolls into view, home being the hearth.
  // guest: it is a friend's cabin, of which only the fish are known, so it is furnished as it is before anything is won.
  function drawRoom(c, now, guest) {
    const sky = SKY[phase].bands;
    window.CabinView.furnish(guest ? {} : state.room);
    const at = window.CabinView.draw(c, { now: now, reduced: reduced, sky: [sky[0], sky[sky.length - 1]] });
    if (!at) return null;
    const bar = parseFloat(getComputedStyle(practice).paddingTop) || 0;
    const low = Math.max(0, (guest ? bar - c.getBoundingClientRect().top : bar + SWITCH_ROOM) - at.hang.y); // nothing hangs behind the phone's status bar, nor behind the switch
    return Object.assign(at.hang, { home: at.home, y: at.hang.y + low, h: at.hang.h - low, deep: at.hang.deep - low });
  }
  function wallBox() {
    const box = view.querySelector('.hang');
    if (box) return box._wall || { w: box.clientWidth, h: box.clientHeight };
    if (!cabin()) return { w: view.clientWidth, h: view.clientHeight }; // from another screen, the wall would fill the same box
    const wall = document.createElement('div'); // and the room is measured by painting it once, out of sight, as tall as it is on its own screen
    wall.className = 'wall cabin';
    wall.style.cssText = 'visibility: hidden; bottom: auto; height: ' + (view.clientHeight + cta.offsetHeight) + 'px';
    wall.appendChild(document.createElement('canvas'));
    view.appendChild(wall);
    const hang = drawRoom(wall.firstChild, Date.now());
    wall.remove();
    return hang || { w: view.clientWidth, h: view.clientHeight };
  }
  // All of the wall, from x to w, and what of it is not for plaques: over the hearth and the door it ends higher than over the far end.
  const whole = (box) => ({ x: -(box.back || 0), w: box.wide || box.w, h: box.deep || box.h });
  const ledge = (box) => (box.wide ? [{ x: -box.back - 9, y: box.h + 4, w: box.back + box.from + 9, h: box.deep }] : []);
  const boards = {}; // plaques, by fish and tier: { url, w, h, x, y } in art pixels, x and y where the fish's box sits on it
  function boardFor(name, least) { // least: the narrowest it may be, in art pixels, to carry its plate
    const key = name + '|' + least;
    if (boards[key]) return boards[key];
    const fb = fishBox(name);
    const tier = tierOfFish(name.slice(5));
    const c = window.CabinView.plaque(fb.w, fb.h, tier, least);
    const inset = window.CabinView.plaqueInset(fb.w, fb.h, tier, least);
    boards[key] = { url: c.toDataURL('image/png'), w: c.width, h: c.height, x: inset.x, y: inset.y };
    return boards[key];
  }
  let plateInk = null;
  function plateWidth(text) { // a plate is as wide as its reference, measured in the plate's own font, on the wall's grid
    if (!plateInk) plateInk = document.createElement('canvas').getContext('2d');
    plateInk.font = '600 12px Rubik, system-ui, sans-serif';
    return Math.ceil((plateInk.measureText(text).width + 2 * PLATE_PAD + 2) / WALL_PX) * WALL_PX;
  }
  // The box of one trophy in CSS px. The button is the hit area: the fish, its shadow and its plate, and never less than 44 x 44.
  // fx, fy and px are where the fish and the plate sit inside it.
  // H is the height of the wall it hangs on, which no plaque may outgrow.
  function mountGeom(id, H) { return geomOf(fishOf(id), Math.min(sizeOf(id) + 1, caps.all || 9, caps[id] || 9), refOf(id), H); }
  function geomOf(name, most, text, H) { // text: what its plate says
    const fb = fishBox(name);
    let k = most;
    while (H && k > 2 && (fb.h + 15) * k + PLATE_H + WALL_PX > H) k--;
    const fw = fb.w * k;
    const fh = fb.h * k;
    const pw = plateWidth(text);
    if (cabin()) { // the plaque is what hangs: the fish sits on it, and the plate is pinned over its foot
      const b = boardFor(name, Math.ceil((pw + 2 * WALL_PX) / k) + 4);
      const plate = (b.h - 1) * k - window.CabinView.plateOver;
      const all = Math.max(b.h * k, plate + PLATE_H + 2 * WALL_PX);
      const w = Math.max(b.w * k, pw + 2 * WALL_PX, HIT);
      const h = Math.max(all, HIT);
      const bx = Math.floor((w - (b.w - 1) * k) / 2);
      const by = Math.floor((h - all) / 2);
      return { name: name, k: k, fw: fw, fh: fh, pw: pw, bw: w, bh: h, fx: bx + b.x * k, fy: by + b.y * k, px: Math.floor((w - pw) / 2), py: by + plate, board: b, bx: bx, by: by };
    }
    const stack = fh + PLATE_GAP + PLATE_H + WALL_PX;
    const bw = Math.max(fw + 2 * k, pw + 2 * WALL_PX, HIT);
    const bh = Math.max(stack, HIT);
    const fy = Math.floor((bh - stack) / 2);
    return { name: name, k: k, fw: fw, fh: fh, pw: pw, bw: bw, bh: bh, fx: Math.floor((bw - fw) / 2), fy: fy, px: Math.floor((bw - pw) / 2), py: fy + fh + PLATE_GAP };
  }
  // Where a trophy's button goes: the fish's corner snapped to the wall's grid, and the whole box kept on the wall.
  function mountPlace(m, g, box) {
    const snap = (v, lo, hi) => {
      if (hi < lo) return Math.round((lo + hi) / 2); // larger than the wall itself: centred on it
      let at = Math.round(v / WALL_PX) * WALL_PX;
      if (at < lo) at = Math.ceil(lo / WALL_PX) * WALL_PX;
      if (at > hi) at = Math.floor(hi / WALL_PX) * WALL_PX;
      return at;
    };
    const left = snap(m.x * box.w - g.fw / 2, whole(box).x + g.fx, whole(box).w - g.bw + g.fx) - g.fx;
    return { left: left, top: snap(m.y * box.h - g.fh / 2, g.fy, footAt(left, box) - g.bh + g.fy) - g.fy };
  }
  function footAt(left, box) { return left >= box.from + 4 ? box.deep : box.h; } // how far down the wall goes for a plaque this far along it
  function centreFrom(m, g, left, top, box) {
    m.x = (left + g.fx + g.fw / 2) / box.w;
    m.y = (top + g.fy + g.fh / 2) / box.h;
  }
  // The window and the lantern, in wall pixels from the top-left of the wall.
  function fixtures(w) {
    const wx = Math.floor((Math.ceil(w / WALL_PX) - 32) / 2);
    return { wx: wx, wy: 8, lx: wx + 38, ly: 14 };
  }
  // The window's panes: its transparent pixels that the frame closes in. The clear margin around the frame is wall, not glass.
  let panes = null;
  function paneMask() {
    if (panes) return panes;
    const size = PX.size('wall_window');
    const w = size.w;
    const h = size.h;
    const data = PX.canvas('wall_window').getContext('2d').getImageData(0, 0, w, h).data;
    const clear = (i) => data[i * 4 + 3] === 0;
    const out = new Uint8Array(w * h);
    const todo = [];
    const reach = (x, y) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = y * w + x;
      if (out[i] || !clear(i)) return;
      out[i] = 1;
      todo.push(i);
    };
    for (let x = 0; x < w; x++) { reach(x, 0); reach(x, h - 1); }
    for (let y = 0; y < h; y++) { reach(0, y); reach(w - 1, y); }
    while (todo.length) {
      const i = todo.pop();
      const x = i % w;
      const y = (i - x) / w;
      reach(x + 1, y); reach(x - 1, y); reach(x, y + 1); reach(x, y - 1);
    }
    panes = document.createElement('canvas');
    panes.width = w;
    panes.height = h;
    const g = panes.getContext('2d');
    g.fillStyle = '#000';
    for (let i = 0; i < w * h; i++) if (clear(i) && !out[i]) g.fillRect(i % w, Math.floor(i / w), 1, 1);
    return panes;
  }
  function drawFixtures(c, now) {
    const box = c.parentNode;
    const W = Math.ceil(box.clientWidth / WALL_PX);
    if (!W) return;
    if (c.width !== W || c.height !== FIX_ROWS) {
      c.width = W;
      c.height = FIX_ROWS;
      c.style.width = W * WALL_PX + 'px';
      c.style.height = FIX_ROWS * WALL_PX + 'px';
    }
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, FIX_ROWS);
    const sky = SKY[phase];
    const f = fixtures(box.clientWidth);
    const frame = reduced ? 0 : Math.floor(now / 900) % 2;
    // Through the window: this hour's sky, the far shore and a little water, as on the dock.
    ctx.drawImage(layer('window', 32, 32, (g) => {
      bands(g, sky.bands, 0, 0, 32, 26);
      const r = rng(5);
      for (let i = 0; i < 9 && sky.stars; i++) {
        g.fillStyle = 'rgba(242, 232, 201, ' + 0.8 * sky.stars + ')';
        g.fillRect(Math.floor(r() * 32), Math.floor(r() * 14), 1, 1);
      }
      g.drawImage(tinted(32, 32, sky.far, (t) => { PX.draw(t, 'treeline', 0, 10, 1); }), 0, 0);
      g.fillStyle = tok.w1;
      g.fillRect(0, 26, 32, 1);
      g.fillStyle = tok.w2;
      g.fillRect(0, 27, 32, 5);
      g.globalCompositeOperation = 'destination-in'; // keep only what shows through the glass
      g.drawImage(paneMask(), 0, 0);
      g.globalCompositeOperation = 'source-over';
    }), f.wx, f.wy);
    // The frame and the lantern take the same shade as the wood around them; the flame does not.
    ctx.drawImage(tinted(W, FIX_ROWS, sky.wall, (g) => {
      PX.draw(g, 'wall_window', f.wx, f.wy, 1);
      PX.draw(g, 'lantern_off', f.lx, f.ly, 1);
    }), 0, 0);
    if (met(today())) {
      PX.draw(ctx, 'lantern_on', f.lx, f.ly, 1);
      glow(ctx, f.lx + 6, f.ly + 8, 17 + frame, sky.glow, W, FIX_ROWS);
    }
  }
  function trophyHTML(m, box) {
    const g = mountGeom(m.id, box.h);
    const at = shifted[m.id] || mountPlace(m, g, box);
    const web = !sheetView && m.id === justDusted ? 3 : dust(m.id);
    return '<button class="trophy' + (m.id === justHung ? ' drop' : '') + (m.id === moving ? ' picked' : '') + '" data-act="trophy" data-id="' + m.id + '"'
      + ' style="left:' + at.left + 'px;top:' + at.top + 'px;width:' + g.bw + 'px;height:' + g.bh + 'px;--step:' + g.k + 'px"'
      + ' aria-label="' + esc(refOf(m.id)) + ', ' + esc(saidFish(m.id)) + ', size ' + sizeOf(m.id) + ' of ' + GROW_DAYS.length + (web && web < 3 ? ', dusty' : '') + '. Press to open it, or drag it or use the arrow keys to move it.">'
      + mountedHTML(g)
      + (g.board ? '<span class="onboard' + (g.k > 2 ? ' twice' : '') + '" style="left:' + (g.bx + 5 * g.k) + 'px;top:' + (g.by + (tierOfFish(g.name.slice(5)) === 'legend' ? 2 * g.k : 0) - (g.k > 2 ? 8 : 5)) + 'px">' + lureMarks(m.id) + '</span>' : '') // hooked over the board's upper edge: the plate has its foot
      + webHTML(g, web) + plateHTML(g, refOf(m.id)) + '</button>';
  }
  function mountedHTML(g) { // the board and the fish on it, with its shadow
    const spot = 'left:' + g.fx + 'px;top:' + g.fy + 'px';
    return (g.board ? '<img class="px board" src="' + g.board.url + '" width="' + g.board.w * g.k + '" height="' + g.board.h * g.k + '" style="left:' + g.bx + 'px;top:' + g.by + 'px" draggable="false" alt="">' : '')
      + crop(g.name, g.k, true, spot) + crop(g.name, g.k, false, spot);
  }
  function plateHTML(g, text) { return '<span class="plate frame" style="left:' + g.px + 'px;top:' + g.py + 'px;width:' + g.pw + 'px">' + esc(text) + '</span>'; }
  // A cobweb across the upper right corner of the board (the lures hang over the left one), in the board's own pixels. how: 1 or 2 as dust() says,
  // or 3 for one that is just being blown off, with a puff of dust.
  function webHTML(g, how) {
    if (!how) return '';
    const name = how === 1 ? 'web_small' : how === 2 ? 'web_big' : justDustedWeb;
    const right = g.board ? g.bx + (g.board.w - 1) * g.k : g.fx + g.fw;
    const top = g.board ? g.by + (tierOfFish(g.name.slice(5)) === 'legend' ? 2 * g.k : 0) : g.fy;
    return '<span class="web' + (how === 3 ? ' blown' : '') + '" style="left:' + (right - PX.size(name).w * g.k) + 'px;top:' + top + 'px">' + sp(name, g.k) + (how === 3 ? '<i></i><i></i><i></i><i></i><i></i><i></i>' : '') + '</span>';
  }
  function renderTrophies() {
    cta.innerHTML = '';
    const lit = met(today());
    if (window.CabinView) window.CabinView.want();
    const inside = cabin();
    const top = '<h1 class="spoken">Trophies</h1>' + roomsHTML();
    const along = view.querySelector('.wall:not(.visit) .along');
    const across = along ? along.scrollLeft : null; // he comes in by the hearth, and stays where he went
    view.innerHTML = inside
      ? '<div class="wall cabin" role="group" aria-label="Trophies">' + top + '<div class="along"><canvas class="room" role="img" aria-label="Inside the cabin, with a fire burning"></canvas><div class="hang"></div></div></div>'
      : '<div class="wall" role="group" aria-label="Trophies">' + top + '<div class="wallbox hang">'
        + '<canvas class="wfix" role="img" aria-label="A window onto the lake' + (lit ? ', and a lit lantern' : ', and an unlit lantern') + '"></canvas></div></div>';
    const wall = view.firstChild;
    const box = wall.querySelector('.hang');
    if (inside) {
      const at = drawRoom(wall.querySelector('.room'), Date.now()) || { x: 0, y: 0, w: wall.clientWidth, h: wall.clientHeight };
      box._wall = at;
      [['left', at.x], ['top', at.y], ['width', whole(at).w], ['height', whole(at).h]].forEach((side) => { box.style[side[0]] = side[1] + 'px'; });
    } else wall.style.backgroundImage = 'linear-gradient(' + SKY[phase].wall + ', ' + SKY[phase].wall + '), url(' + PX.url('wall_plank') + ')';
    const area = wallBox();
    if (inside && area.w && area.h) arrange(area);
    const hung = hungFish();
    let html = hung.map((m) => trophyHTML(m, area)).join('');
    if (!hung.length) {
      let bare = '';
      if (inside) { // a bare board over the mantel, waiting for its fish
        const c = window.CabinView.plaque(26, 12, 'common');
        const spot = window.CabinView.places([{ w: c.width * WALL_PX, h: c.height * WALL_PX }], wallBox())[0] || { x: 0, y: 0 };
        bare = ' style="left:' + spot.x + 'px;top:' + spot.y + 'px;width:' + c.width * WALL_PX + 'px;height:' + c.height * WALL_PX + 'px;background-image:url(' + c.toDataURL('image/png') + ')"';
      }
      html += caughtIds().length
        ? '<button class="nomount"' + bare + ' data-act="hang" aria-label="Hang a fish on the wall">' + sp('btn_plus', 3) + '</button>'
        : boardHTML(bare);
    } else if (caughtIds().some((id) => !onWall(id))) {
      wall.insertAdjacentHTML('beforeend', '<button class="wplus frame lip" data-act="hang" aria-label="Hang another fish">' + shade('btn_plus', 2, 'mark') + '</button>');
    }
    if (state.sample && !moving) wall.insertAdjacentHTML('beforeend', sampleTag());
    box.insertAdjacentHTML('beforeend', html);
    if (moving && onWall(moving)) {
      wall.classList.add('moving');
      wall.insertAdjacentHTML('beforeend', '<div class="movebar"><p>Tap a spot</p><button class="act frame lip" data-act="stay">Cancel</button></div>');
    }
    if (inside) {
      const strip = wall.querySelector('.along');
      strip.scrollLeft = across === null ? area.home : across;
      const fresh = justHung && strip.querySelector('.trophy.drop');
      if (fresh) reveal(strip, fresh);
      panners(wall, strip);
    }
    justHung = null;
    if (!sheetView) justDusted = null;
  }
  // The arrows at the foot of a cabin that is wider than the screen.
  function panners(wall, strip) {
    wall.insertAdjacentHTML('beforeend', [[-1, 'btn_back', 'left'], [1, 'btn_next', 'right']].map((b) => '<button class="pan ' + b[2] + ' frame lip" data-by="' + b[0] + '" aria-label="More of the cabin, to the ' + b[2] + '">' + sp(b[1], 2) + '</button>').join(''));
    wall.querySelectorAll('.pan').forEach((b) => b.addEventListener('click', () => pan(strip, Number(b.dataset.by))));
    const ends = () => { // an arrow stands wherever there is more to see
      const more = strip.scrollWidth - strip.clientWidth;
      wall.querySelector('.pan.left').hidden = strip.scrollLeft < 8;
      wall.querySelector('.pan.right').hidden = strip.scrollLeft > more - 8;
    };
    strip.addEventListener('scroll', ends, { passive: true });
    ends();
  }
  function reveal(strip, el) { // bring a trophy into view, with a little wall beside it
    const left = strip.querySelector('.hang').offsetLeft + el.offsetLeft;
    if (left < strip.scrollLeft + 12) strip.scrollLeft = left - 24;
    else if (left + el.offsetWidth > strip.scrollLeft + strip.clientWidth - 12) strip.scrollLeft = left + el.offsetWidth - strip.clientWidth + 24;
  }
  function pan(strip, by) {
    strip.scrollBy({ left: by * strip.clientWidth * 0.8, behavior: reduced ? 'auto' : 'smooth' });
  }
  // Keep trophies off each other when something other than the owner's hand has changed the wall: a fish that grew, or a wall of another
  // size (the phone turned round, another phone). Only the ones that newly overlap step aside, each to the nearest free spot, and two that
  // were hung over each other on purpose stay so. m.s is the size a fish had when its place was last settled; state.wallAt is the wall the
  // places were chosen on. On any other wall the step aside is for this visit only (shifted) and nothing is saved.
  // Where there is no free spot, things are drawn smaller instead (caps): a fish that grew waits at its old size until there is room.
  // Until he moves one himself (m.hand), the wall is laid out in CabinView's rows, afresh for each size of wall. state.hung is the cabin the
  // places were chosen in: a wall arranged in an older one is laid out once more, in the order it hung in.
  // The wall goes on past the hearth, both ways: what hangs out there is laid out there, and nothing goes from one part to another by itself.
  function layOut(box) {
    const near = hungFish().filter((m) => !box.wide || (m.x >= 0 && m.x <= 1));
    const far = hungFish().filter((m) => box.wide && m.x > 1);
    const door = hungFish().filter((m) => box.wide && m.x < 0);
    const lay = (list, area, x) => {
      const geoms = list.map((m) => mountGeom(m.id, box.h));
      const spots = window.CabinView.places(geoms.map((g) => ({ w: g.bw, h: g.bh })), area);
      return spots.includes(null) ? null : list.map((m, i) => ({ m: m, g: geoms[i], x: spots[i].x + x, y: spots[i].y }));
    };
    for (let most = GROW_DAYS.length + 1; most >= 2; most--) { // when they do not all fit, the largest are drawn smaller first
      caps = { all: most };
      const here = lay(near, box, 0);
      const there = here && (far.length ? lay(far, { w: box.wide - box.from - 4, h: box.deep }, box.from + 4) || lay(far, { w: box.wide - box.w - 36, h: box.h }, box.w + 36) : []);
      const byDoor = there && (door.length ? lay(door, { w: box.back - 36, h: box.h }, -box.back) : []);
      if (!byDoor) continue;
      here.concat(there, byDoor).forEach((t) => { centreFrom(t.m, t.g, t.x, t.y, box); t.m.s = sizeOf(t.m.id); });
      state.most = most;
      return true;
    }
    return false;
  }
  function byHand() { return state.hung === window.CabinView.version && state.wall.some((m) => m.hand); }
  function arrange(box) {
    const W = box.w;
    const H = box.h;
    const all = whole(box);
    shifted = {};
    if (!byHand()) {
      const was = JSON.stringify([state.wall, state.most, state.hung]);
      if (state.hung !== window.CabinView.version) {
        const band = (m) => Math.round(m.y * 4);
        state.wall.sort((a, b) => band(a) - band(b) || a.x - b.x);
        state.wall.forEach((m) => { delete m.hand; });
        state.hung = window.CabinView.version;
      }
      if (layOut(box)) {
        state.plaques = true;
        state.wallAt = { w: W, h: H };
        if (was !== JSON.stringify([state.wall, state.most, state.hung])) save();
        return;
      }
    }
    caps = state.most ? { all: state.most } : {};
    const first = !state.plaques;
    const at = state.wallAt;
    const short = view.clientHeight + cta.offsetHeight < WALL_MIN; // the wall is scrolling in a short window: nothing chosen there is kept
    const home = !short && (!at || (Math.abs(at.w - W) < 2 && Math.abs(at.h - H) < 16)); // the switch took a few pixels of the wall's height: that is not another phone
    const over = (a, b, gap) => a.x + a.w + gap > b.x && b.x + b.w + gap > a.x && a.y + a.h + gap > b.y && b.y + b.h + gap > a.y;
    const put = (list, start, near) => list.reduce((done, t) => { // each keeps its place if it can, else the nearest free one
      const clear = (x, y) => done.concat(ledge(box)).every((r) => !over({ x: x, y: y, w: t.w, h: t.h }, r, WALL_PX));
      if (near && clear(t.x, t.y)) return done.concat({ t: t, x: t.x, y: t.y, w: t.w, h: t.h });
      let best = null;
      for (let y = 0; y + t.h <= all.h; y += WALL_PX * 2) {
        for (let x = all.x; x + t.w <= all.w; x += WALL_PX * 2) {
          if (near && Math.abs(x - t.x) > W) continue; // a step aside, not a walk to the other end of the room
          const far = near ? Math.hypot(x - t.x, y - t.y) : (x < 0 || x + t.w > W ? 1e7 : 0) + y * W + x;
          if ((!best || far < best.far) && clear(x, y)) best = { x: x, y: y, far: far };
        }
      }
      return best ? done.concat({ t: t, x: best.x, y: best.y, w: t.w, h: t.h }) : done;
    }, start);
    const settle = () => {
      const all = hungFish().map((m) => {
        const g = mountGeom(m.id, H);
        const from = mountPlace(m, g, box);
        return { m: m, g: g, x: from.left, y: from.top, w: g.bw, h: g.bh, grew: m.s !== sizeOf(m.id) };
      });
      const old = at && Object.assign({}, box, { w: at.w, h: at.h }, box.wide && { wide: box.wide - W + at.w, from: box.from - W + at.w, deep: box.deep - H + at.h });
      const before = home || !at ? null : all.map((t) => { const p = mountPlace(t.m, t.g, old); return { x: p.left, y: p.top, w: t.w, h: t.h }; });
      const crossed = new Set();
      all.forEach((a, i) => all.forEach((b, j) => {
        if (j <= i || !over(a, b, 0)) return;
        if (a.grew || b.grew || (before && !over(before[i], before[j], 0))) { crossed.add(a); crossed.add(b); }
      }));
      const still = all.filter((t) => !crossed.has(t)).map((t) => ({ t: t, x: t.x, y: t.y, w: t.w, h: t.h }));
      const turn = Array.from(crossed).sort((a, b) => b.grew - a.grew); // the fish that grew keeps its place, its neighbours step aside
      return { all: all, crossed: turn, laid: put(turn, still, true) };
    };
    const fits = (r) => r.laid.length === r.all.length;
    let r = settle();
    if (!fits(r) && home && first) r.laid = put(r.all.slice().sort((a, b) => b.h - a.h), [], false); // the wall's first day as a cabin: all afresh, the tallest first
    else if (!fits(r) && home) {
      r.crossed.filter((t) => t.grew && t.m.s).forEach((t) => { caps[t.m.id] = t.m.s + 1; });
      r = settle();
    } else for (let k = Math.min(GROW_DAYS.length, state.most || 9); !fits(r) && k >= 2; k--) { caps.all = k; r = settle(); }
    r.laid.forEach((p) => {
      if (p.x === p.t.x && p.y === p.t.y) return;
      if (home) centreFrom(p.t.m, p.t.g, p.x, p.y, box); else shifted[p.t.m.id] = { left: p.x, top: p.y };
    });
    const settled = r.all.filter((t) => t.grew && !caps[t.m.id]);
    if (!home || !(first || !at || settled.length)) return;
    settled.forEach((t) => { t.m.s = sizeOf(t.m.id); });
    state.plaques = true;
    state.wallAt = { w: W, h: H };
    save();
  }
  // Hang a caught fish at the first free spot: the first box, scanning the wall, that touches no other trophy,
  // the window, the lantern or the plus button.
  // Returns whether it hangs. With no free spot left the wall is full: a plaque never goes on top of another by itself.
  function hang(id) {
    if (onWall(id)) return true;
    if (!isKeeper(id)) return false;
    const box = wallBox();
    const g = mountGeom(id, box.h);
    const inside = cabin();
    if (inside) {
      arrange(box);
      const one = { id: id, x: 0.5, y: 0.5, s: sizeOf(id) };
      let room = false;
      if (!byHand()) {
        const full = state.most || GROW_DAYS.length + 1;
        const on = (x) => { one.x = x; return layOut(box) ? state.most : 0; };
        state.wall.push(one);
        let best = 0.5;
        let most = on(best);
        (box.wide ? [2, -1] : []).forEach((x) => { // rather at the far end or by the door than have the others drawn smaller
          const there = most < full ? on(x) : 0;
          if (there > most) { most = there; best = x; }
        });
        room = !!on(best);
        if (!room) { state.wall.pop(); layOut(box); }
      } else for (let most = state.most || GROW_DAYS.length + 1; !room && most >= 2; most--) { // his own places stay; all of it a little smaller if it must be
        caps = Object.assign({}, caps, { all: most });
        const mine = mountGeom(id, box.h);
        const taken = hungFish().map((m) => {
          const mg = mountGeom(m.id, box.h);
          const at = shifted[m.id] || mountPlace(m, mg, box);
          return { x: at.left, y: at.top, w: mg.bw, h: mg.bh };
        });
        const free = window.CabinView.spot({ w: mine.bw, h: mine.bh }, taken, box) || window.CabinView.spot({ w: mine.bw, h: mine.bh }, taken.concat(ledge(box)), whole(box)); // by the hearth, or else further along
        if (!free) continue;
        centreFrom(one, mine, free.x, free.y, box);
        state.wall.push(one);
        state.most = most;
        room = true;
      }
      if (!room) { spoken.textContent = WALL_FULL; return false; }
      justHung = id;
      return true;
    }
    const f = fixtures(box.w);
    const taken = hungFish().map((m) => {
      const mg = mountGeom(m.id, box.h);
      const at = shifted[m.id] || mountPlace(m, mg, box);
      return { x: at.left, y: at.top, w: mg.bw, h: mg.bh };
    });
    if (!inside) taken.push({ x: f.wx * WALL_PX, y: f.wy * WALL_PX, w: 32 * WALL_PX, h: 32 * WALL_PX }, { x: f.lx * WALL_PX, y: f.ly * WALL_PX, w: 12 * WALL_PX, h: 16 * WALL_PX },
      { x: box.w - 72, y: box.h - 72, w: 56, h: 56 });
    const pad = inside ? WALL_PX : 2 * WALL_PX;
    const edge = inside ? WALL_PX : 4 * WALL_PX; // the cabin's free wall has its own margins already
    const clear = (x, y) => taken.every((r) => x + g.bw + pad <= r.x || r.x + r.w + pad <= x || y + g.bh + pad <= r.y || r.y + r.h + pad <= y);
    const strip = inside ? edge : FIX_ROWS * WALL_PX;
    const rows = []; // below the window first, then beside it
    for (let y = strip; y + g.bh <= box.h - edge; y += edge) rows.push(y);
    for (let y = edge; y < strip && y + g.bh <= box.h - edge; y += edge) rows.push(y);
    const m = { id: id, x: 0.5, y: 0.5, s: sizeOf(id) };
    const free = rows.some((y) => {
      for (let x = edge; x + g.bw <= box.w - edge; x += edge) {
        if (!clear(x, y)) continue;
        centreFrom(m, g, x, y, box);
        return true;
      }
      return false;
    });
    if (!free) { spoken.textContent = WALL_FULL; return false; }
    state.wall.push(m);
    justHung = id;
    return true;
  }

  // ---------- dusting off a plaque ----------
  // One short fill-in on a verse that has hung unpracticed for a month: a few of its words are gone, and each is picked out of four, as in
  // Fade. It is beside the day's session: nothing is landed and state.days is not touched, only state.dusted.
  let justDustedWeb = 'web_small'; // the web that flies off
  function openDust(id) {
    const words = allWords(id);
    const order = fadeOrder(id + iso(today()), words.length).filter((i) => window.Exercises.plain(words[i])); // other words each time
    const worth = order.filter((i) => window.Exercises.plain(words[i]).length >= DUST_WORD);
    const gaps = (worth.length >= DUST_GAPS ? worth : order).slice(0, DUST_GAPS).sort((a, b) => a - b);
    openSheet({ kind: 'dust', id: id, version: versionOf(id), gaps: gaps, wrong: [], done: false });
  }
  function dustHTML() {
    const v = sheetView;
    const words = allWords(v.id);
    const at = v.gaps[0];
    return '<article class="vcard frame dustcard"><div class="chead"><h3 class="ref">' + refHTML(refOf(v.id)) + '</h3><span class="grow"></span>' + ownerHTML(textOf(v.id)) + '</div><p class="text' + sizeCls(textOf(v.id).text) + '">' + verseHTML(v.id, textOf(v.id)) + '</p></article>'
      + '<div class="dustfoot">' + (v.done ? '<p class="dusted" role="status">' + sp('spark', 2) + 'Clean again</p>'
        : '<div class="bank" role="group" aria-label="Pick the missing word">' + window.Exercises.choices(words, at).map((i) => '<button data-pick="' + i + '"' + (v.wrong.includes(i) ? ' class="wrong" aria-disabled="true"' : '') + '>' + esc(words[i].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')) + '</button>').join('') + '</div>') + '</div>';
  }
  function paintDust() { // the gaps still open, the next one marked
    sheet.querySelectorAll('.dustcard .w').forEach((w) => {
      const gone = sheetView.gaps.includes(Number(w.dataset.w));
      w.classList.toggle('gone', gone);
      w.classList.toggle('next', gone && Number(w.dataset.w) === sheetView.gaps[0]);
      if (gone) { w.setAttribute('role', 'img'); w.setAttribute('aria-label', 'blank'); }
    });
  }
  function wipe(i, button) {
    const v = sheetView;
    if (v.done || button.classList.contains('wrong')) return;
    const words = allWords(v.id);
    const at = v.gaps[0];
    if (window.Exercises.plain(words[i]) !== window.Exercises.plain(words[at])) {
      v.wrong.push(i);
      button.classList.add('wrong');
      button.setAttribute('aria-disabled', 'true');
      spoken.textContent = 'Not that one';
      return;
    }
    v.gaps.shift();
    v.wrong = [];
    if (!v.gaps.length) {
      v.done = true;
      justDusted = v.id;
      justDustedWeb = dust(v.id) > 1 ? 'web_big' : 'web_small';
      if (!state.dusted) state.dusted = {};
      state.dusted[v.id] = iso(today());
      save();
      setTimeout(() => { if (sheetView === v) shutSheet(v.id); }, DUSTED_MS); // unless he has closed it himself
    }
    renderSheet();
    const next = sheet.querySelector('.dustfoot [data-pick]') || sheet.querySelector('[data-act="shut"]');
    next.focus({ preventScroll: true });
  }

  // ---------- a friend's cabin ----------
  // Someone else's wall drawn into host, to look at: wall is their card's list of { fish, x, y }, x and y as in state.wall. Nothing here reads or
  // writes the record. The plates carry the fish's name, since a card holds no reference. Answers a function that stops it and takes it away.
  function visit(host, wall) {
    const fish = (Array.isArray(wall) ? wall : []).filter((m) => m && SPECIES[m.fish] && Number.isFinite(m.x) && Number.isFinite(m.y));
    const el = document.createElement('div');
    let timer = 0;
    let there = false; // whether it has been on the page yet
    let drawn = false;
    if (window.CabinView) window.CabinView.want();
    const layOutGuest = (box) => {
      let done = [];
      GUEST_SCALES.some((k) => {
        let far = 0;
        done = [];
        fish.forEach((m) => {
          const g = geomOf('fish_' + m.fish, k, SPECIES[m.fish].name, box.h);
          const at = mountPlace(m, g, box);
          const free = window.CabinView ? window.CabinView.rest({ w: g.bw, h: g.bh }, { x: at.left, y: at.top }, done.map((d) => ({ x: d.x, y: d.y, w: d.g.bw, h: d.g.bh })).concat(ledge(box)), whole(box)) : { x: at.left, y: at.top };
          if (!free) { far = Infinity; return; } // no room at this size
          far = Math.max(far, Math.hypot(free.x - at.left, free.y - at.top));
          done.push({ m: m, g: g, x: free.x, y: free.y });
        });
        return far <= GUEST_ASIDE;
      });
      return done;
    };
    const build = () => {
      const inside = cabin();
      const was = el.querySelector('.along');
      const across = drawn && was ? was.scrollLeft : null;
      el.className = 'wall visit' + (inside ? ' cabin' : '');
      el.style.backgroundImage = inside ? '' : 'linear-gradient(' + SKY[phase].wall + ', ' + SKY[phase].wall + '), url(' + PX.url('wall_plank') + ')';
      el.innerHTML = inside ? '<div class="along"><canvas class="guestroom" aria-hidden="true"></canvas><div class="mounts"></div></div>' : '<div class="wallbox mounts"></div>';
      const box = el.querySelector('.mounts');
      const at = inside ? drawRoom(el.querySelector('canvas'), Date.now(), true) : { w: box.clientWidth, h: box.clientHeight };
      drawn = !!(at && at.w && at.h);
      if (!drawn) return;
      if (inside) [['left', at.x], ['top', at.y], ['width', whole(at).w], ['height', whole(at).h]].forEach((side) => { box.style[side[0]] = side[1] + 'px'; });
      box.innerHTML = layOutGuest(at).map((d) => '<div class="mount" role="img" aria-label="' + esc(SPECIES[d.m.fish].name) + (TIER_WORD[tierOfFish(d.m.fish)] ? ', ' + TIER_WORD[tierOfFish(d.m.fish)].toLowerCase() : '') + '" style="left:' + d.x + 'px;top:' + d.y + 'px;width:' + d.g.bw + 'px;height:' + d.g.bh + 'px;--step:' + d.g.k + 'px">' + mountedHTML(d.g) + plateHTML(d.g, SPECIES[d.m.fish].name) + '</div>').join('');
      if (!fish.length) el.insertAdjacentHTML('beforeend', '<p class="barewall">No trophies yet</p>');
      hydrate(el);
      if (!inside) return;
      const strip = el.querySelector('.along');
      strip.scrollLeft = across === null ? at.home : across;
      panners(el, strip);
      hydrate(el);
    };
    const stop = () => {
      clearInterval(timer);
      window.removeEventListener('stillwaters:cabin', build);
      window.removeEventListener('resize', build);
      el.remove();
    };
    host.replaceChildren(el);
    window.addEventListener('stillwaters:cabin', build); // its pictures have come, or never will
    window.addEventListener('resize', build);
    timer = setInterval(() => {
      if (!el.isConnected) { if (there) stop(); return; }
      there = true;
      if (document.hidden) return;
      if (!drawn) { build(); return; }
      const c = el.querySelector('canvas');
      if (c) drawRoom(c, Date.now(), true);
    }, TICK_MS);
    build();
    return stop;
  }

  // ---------- games and friends: what games.js and friends.js are given ----------
  // Their pictures are ready to show as they come, since these screens draw parts of themselves without a render of the whole.
  function drawnHTML(html) {
    const box = document.createElement('div');
    box.innerHTML = html;
    hydrate(box);
    return box.innerHTML;
  }
  const extra = () => ({ state: state, save: save, say: (text) => { spoken.textContent = text; }, rerender: render, sprite: (name, scale) => (window.SPRITES.sprites[name] ? drawnHTML(sp(name, scale)) : '') });
  // His verses for a game: those with words here, in the version he reads each in, this week's first.
  function gameVerses() {
    const week = weekIds(today());
    return week.concat(myVerses().filter((id) => !week.includes(id))).map((id) => ({ id: id, t: textOf(id) })).filter((v) => !v.t.pending)
      .map((v) => ({ id: v.id, ref: refOf(v.id), text: v.t.text, parts: v.t.parts || [{ n: null, text: v.t.text }], owner: ownerHTML(v.t), kept: isKeeper(v.id), thisWeek: week.includes(v.id), tier: cardTier(state.fish[v.id]) }));
  }
  const cardTier = (fish) => ({ rare: 'rare', legend: 'legendary' }[tierOfFish(fish)] || 'common'); // as a card and these two screens name it
  // What friends see of him: numbers, days and fish. No reference and no words.
  function card() {
    const t = today();
    const have = foundSpecies();
    const special = Object.keys(have).filter((f) => tierOfFish(f) !== 'common').sort((a, b) => (have[a].since < have[b].since ? 1 : -1))[0];
    const share = (n) => Math.round(n * 10000) / 10000;
    return {
      streak: streak(), best: bestStreak(), fish: Object.keys(have).length,
      week: DAY_LETTERS.map((_, i) => (met(addDays(weekStart(t), i)) ? 1 : 0)), today: met(t) ? 1 : 0,
      catch: special ? { fish: special, tier: cardTier(special), day: have[special].since } : null,
      wall: hungFish().filter((m) => SPECIES[state.fish[m.id]]).slice(0, WALL_SHOWN).map((m) => ({ fish: state.fish[m.id], x: share(m.x), y: share(m.y) })),
    };
  }
  const WALL_SHOWN = 60;
  // Choose a verse for someone else. The picker keeps what it is given among his own verses, so one he does not have himself is taken out again.
  function pick(onPick, label) {
    if (!window.Picker) return;
    window.Picker.open({
      label: label || '',
      taken: () => [],
      onPick(verse) {
        const place = { book: verse.book, chapter: verse.chapter, first: verse.first, last: verse.last, ref: verse.ref };
        window.Picker.close();
        if (window.VerseStore && !Object.values(state.weeks).some((ids) => ids.includes(verse.id)) && !daysOf(verse.id) && !onWall(verse.id)) window.VerseStore.remove(verse.id);
        onPick(place);
        return { ok: true };
      },
    });
  }
  // A verse someone sent goes into this week, or the next when this one is full.
  function take(place) {
    const book = place && window.BOOKS.find((b) => b.id === place.book);
    const whole = (n) => Number.isInteger(n) && n > 0 && n < 1000;
    if (!window.VerseStore || !book || !whole(place.chapter) || place.chapter > book.chapters || !whole(place.first) || !whole(place.last) || place.last < place.first) return { ok: false, message: 'That verse could not be read.' };
    const at = { book: place.book, chapter: place.chapter, first: place.first, last: place.last };
    const id = window.VerseStore.idFor(at);
    const now = iso(weekStart(today()));
    const has = [now, nextWeek()].find((k) => rowsOf(k).includes(id) && !isLeaving(k, id));
    if (has) return { ok: true, message: 'Already in ' + weekName(has).toLowerCase() };
    const to = [now, nextWeek()].find((k) => rowsOf(k).length < MAX_PER_WEEK);
    if (!to) return { ok: false, message: 'Both weeks are full. Take a verse out first.' };
    window.VerseStore.add(at);
    if (!putInWeek(to, id)) return { ok: false, message: 'That could not be added.' };
    return { ok: true, message: 'Added to ' + weekName(to).toLowerCase() };
  }
  const inGame = () => route === 'games' && !!window.GamesView && !!window.GamesView.playing && window.GamesView.playing();
  const soon = (title) => { view.innerHTML = '<div class="page"><h1 class="title">' + title + '</h1><p>Not here yet</p></div>'; }; // its file did not come
  function renderGames() {
    cta.innerHTML = '';
    if (!window.GamesView) { soon('Games'); return; }
    window.GamesView.render(view, Object.assign(extra(), { today: () => iso(today()), verses: gameVerses, fish: (id, scale) => drawnHTML(fishImg(id, scale, found(id))) }));
  }
  function renderFriends() {
    cta.innerHTML = '';
    if (!window.FriendsView) { soon('Friends'); return; }
    window.FriendsView.render(view, Object.assign(extra(), { card: card, gauge: (meter) => gaugeHTML('Bible text', meter), fishPic: (f, scale) => (SPECIES[f] ? drawnHTML(sp('fish_' + f, scale)) : ''), fishName: (f) => (SPECIES[f] ? SPECIES[f].name : ''), tierOfFish: cardTier, pick: pick, take: take, visit: visit }));
  }
  // A dot on the Friends tab while something waits there.
  function showWaiting() {
    const tab = nav.querySelector('[data-nav="friends"]');
    const n = window.FriendsView && window.FriendsView.unseen ? window.FriendsView.unseen() : 0;
    tab.classList.toggle('waiting', n > 0);
    if (n > 0) tab.setAttribute('aria-label', 'Friends, ' + n + ' waiting'); else tab.removeAttribute('aria-label');
  }
  window.addEventListener('stillwaters:friends', showWaiting);

  // ---------- practice ----------
  // How a card stands. shown: words opened by a hint or an exercise; work: the exercise that is on; missed: words not heard, or wrong keys at the gap.
  function freshCard(id) {
    if (!id) return null;
    return { step: stepOf(id).at, turned: false, stage: fadeStart(id), shown: [], work: '', missed: [], wrong: 0, note: false };
  }
  // Where a verse is on the way. state.steps: verse id -> { day, base, at, next, held }: base is the step the day began on, at the one
  // it is on, next the one for the following day. Landing it without a hint moves it up; a hint keeps it; Again takes it down.
  function stepOf(id) {
    const day = iso(today());
    const r = state.steps[id];
    if (r) return r.day === day ? r : { day: day, base: r.next, at: r.next, next: r.next, held: false };
    const days = daysOf(id);
    const from = days >= 5 ? 3 : days >= 3 ? 2 : days >= 1 ? 1 : 0; // a verse from before there were steps starts where its practice got it
    return { day: day, base: from, at: from, next: from, held: false };
  }
  function keepStep(id, change) { state.steps[id] = Object.assign(stepOf(id), change); }
  // Fading picks up where it was: today at the amount a verse was left on, and on a later day a little further.
  // state.fades: verse id -> { day, stage }
  function fadeStart(id) {
    const f = state.fades && state.fades[id];
    if (!f) return FADE_FROM;
    return Math.max(1, Math.min(FADE_STEPS, f.day === iso(today()) ? f.stage : f.stage + 1));
  }
  function keepFade(id, stage) { (state.fades || (state.fades = {}))[id] = { day: iso(today()), stage: stage }; }
  // ids is everything the session is about, in order; done is what of it was landed before the session began. left is the queue.
  // back holds the ones that will come round again,
  // helped those that got a hint, second those landed with one, which come back once to be said without. undo is how things stood before the last landing.
  function startSession(ids, done) {
    ids = ids.filter(ready); // a verse still waiting for its text sits this one out
    done = (done || []).filter((id) => ids.includes(id));
    const left = ids.filter((id) => !done.includes(id));
    if (!left.length) return;
    endPreview();
    state.session = { date: iso(clockDay()), ids: ids, left: left, done: done, back: [], helped: [], second: [], landed: [], gained: [], grown: [], kept: [], card: freshCard(left[0]), finished: false, grew: false, undo: null };
    touchedAt = Date.now();
    save();
    openLayer();
    render();
    focusPractice();
  }
  // The day's run: what is still in the water, with what was landed earlier already counted. Once the day is met, all of it again.
  function startDay() {
    const goal = goalIds(today());
    startSession(goal, met(today()) ? [] : goal.filter(gotToday));
  }
  function closeSession() {
    rillAnim = null;
    stopWork();
    endPreview();
    state.session = null;
    if (!startDate()) save(); // past midnight, this is where the new day begins
    closeLayer();
    render();
    giveFocusBack();
  }
  let answeredAt = 0;
  function tooSoon() { // the card just changed under the finger
    const soon = Date.now() - answeredAt < ANSWER_GAP_MS;
    if (!soon) answeredAt = Date.now();
    return soon;
  }
  function gotIt() {
    if (tooSoon()) return;
    const s = state.session;
    const id = s.left[0];
    const key = iso(today());
    if (STEPS[s.card.step].id === 'fade') keepFade(id, s.card.stage);
    if (s.helped.includes(id)) {
      s.helped = s.helped.filter((x) => x !== id);
      keepStep(id, { held: true, next: stepOf(id).base });
      if (!s.second.includes(id)) { // known with some help: once more at the end, without
        s.second.push(id);
        s.left.push(s.left.shift());
        if (!s.back.includes(id)) s.back.push(id);
        s.undo = null;
        s.card = freshCard(s.left[0]);
        save();
        playRill('flee', id);
        slide(1);
        return;
      }
    }
    const undo = { day: state.days[key] ? JSON.stringify(state.days[key]) : null, step: state.steps[id] ? JSON.stringify(state.steps[id]) : null };
    UNDONE.forEach((k) => { undo[k] = Array.isArray(s[k]) ? s[k].slice() : s[k]; });
    if (STEPS[s.card.step].id === 'heart' && !s.second.includes(id) && !(state.byHeart || {})[id]) { // said from memory, and no hint today: awards.js counts these. state.byHeart: verse id -> the first day of it
      (state.byHeart || (state.byHeart = {}))[id] = key;
      undo.byHeart = id;
    }
    s.left.shift();
    const rec = state.days[key] || (state.days[key] = { got: [], met: false });
    const wasMet = rec.met;
    const sizeBefore = sizeOf(id);
    const daysBefore = daysOf(id);
    const first = !found(id);
    const r = stepOf(id);
    keepStep(id, { next: r.held ? r.base : Math.max(r.base, Math.min(STEPS.length - 1, r.at + 1)) });
    if (!rec.got.includes(id)) rec.got.push(id);
    counts = null;
    s.landed.push(id);
    if (daysOf(id) > daysBefore) s.gained.push(id);
    if (!sizeBefore && isKeeper(id)) s.kept.push(id); // caught for good, just now
    if (!s.done.includes(id)) s.done.push(id);
    s.back = s.back.filter((x) => x !== id);
    if (sizeOf(id) > sizeBefore) s.grown.push(id); // this practice took the fish over a size
    settleToday();
    if (rec.met && !wasMet) s.grew = true; // the day was met in this session, whether or not cards are left
    s.undo = undo;
    s.card = freshCard(s.left[0]);
    s.finished = !s.left.length;
    save();
    const kept = s.kept.includes(id);
    // The next card comes at once and the fish leaps behind it; only a special fish, and the last one of the day, have the screen to themselves.
    if (tierOf(id) !== 'common' && (first || kept)) showLanding(id, kept, () => { slide(1); focusPractice(); });
    else if (s.finished) { slide(1); playRill('catch', id, () => { renderPractice(); focusPractice(); }); }
    else { playRill('catch', id); slide(1); }
  }
  // Take back the last landing: the day, the pips, the growth and the lantern all follow from what is restored here.
  const UNDONE = ['left', 'done', 'back', 'helped', 'second', 'landed', 'gained', 'grown', 'kept', 'grew'];
  function undoGot() {
    const s = state.session;
    const u = s.undo;
    if (!u || (rillAnim && rillAnim.done)) return;
    const key = iso(today());
    if (u.day) state.days[key] = JSON.parse(u.day); else delete state.days[key];
    if (u.step) state.steps[u.left[0]] = JSON.parse(u.step); else delete state.steps[u.left[0]];
    if (u.byHeart) delete state.byHeart[u.byHeart];
    counts = null;
    UNDONE.forEach((k) => { s[k] = u[k]; });
    s.undo = null;
    s.finished = false;
    s.card = freshCard(s.left[0]);
    settleToday();
    save();
    slide(-1);
    focusPractice();
  }
  // A missed card comes back after two others, while the words are still warm, one step easier.
  function again() {
    if (tooSoon()) return;
    const s = state.session;
    const id = s.left.shift();
    s.left.splice(2, 0, id);
    if (!s.back.includes(id)) s.back.push(id);
    s.helped = s.helped.filter((x) => x !== id);
    s.undo = null;
    if (STEPS[s.card.step].id === 'fade') keepFade(id, Math.max(1, s.card.stage - 1)); // too blank too soon: it comes back with a few more words
    const down = Math.max(0, stepOf(id).base - 1);
    keepStep(id, { base: down, at: down, next: down });
    s.card = freshCard(s.left[0]);
    save();
    playRill('flee', id);
    slide(1);
  }
  // Go to another card of this session. What comes after it follows in order, and what was skipped waits at the end.
  function jump(id, dir, from) {
    const s = state.session;
    if (id === s.left[0]) return;
    const left = s.left.filter((x) => !s.done.includes(x) || s.back.includes(x)); // a landed card that was only being looked at drops out again
    const at = left.indexOf(id);
    s.left = at < 0 ? [id].concat(left) : left.slice(at).concat(left.slice(0, at));
    s.card = freshCard(id);
    save();
    slide(dir, from);
  }
  // ---------- opening and closing what covers the screen ----------
  // Practice and the sheets each put one entry in the browser's history, so Back closes them and nothing underneath moves.
  let covered = false;   // our entry is on the history stack
  // From an iPhone's home screen there is no Back button, and Safari's own swipe back leaves a picture of the old screen that swallows the next tap.
  // So there the app keeps no history at all, and answers that swipe itself; the same goes for pulling a sheet down.
  const APP = window.navigator.standalone === true;
  const BRINK = 24;      // how near the left edge a swipe back begins
  const FAR = 70;        // and how far it has to go
  nav.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (a && a.hash === '#' + route) { e.preventDefault(); view.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); }
  });
  if (APP) {
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="#"]');
      if (a && !e.defaultPrevented) { e.preventDefault(); window.location.replace(a.hash); }
    });
    let from = null;
    document.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      const grip = e.target.closest('.shead, .st-head, .pk-head');
      from = e.touches.length > 1 || (t.clientX > BRINK && !grip) ? null : { x: t.clientX, y: t.clientY, grip: !!grip };
    }, { passive: true });
    document.addEventListener('touchend', (e) => {
      const t = e.changedTouches[0];
      const dx = from ? t.clientX - from.x : 0;
      const dy = from ? t.clientY - from.y : 0;
      const back = from && ((from.x <= BRINK && dx > FAR && dx > Math.abs(dy) * 1.5) || (from.grip && dy > FAR && dy > Math.abs(dx) * 1.5));
      from = null;
      if (!back || carry || drag) return;
      const up = view.querySelector('.phead a[aria-label^="Back"]');
      if (up && !state.session && !document.querySelector('.st-over:not([hidden]), .pk:not([hidden]), #sheet:not([hidden]), dialog[open]')) window.location.replace(up.hash);
      else (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    }, { passive: true });
  }
  let skipPops = 0;      // Backs we asked for ourselves, after closing from a button
  let touchedAt = 0;     // when practice was last touched
  let openedFrom = null; // a selector for the control that opened the layer; focus goes back to it
  let lastPress = null;  // the same for the control pressed last: a tap on an iPhone does not focus a button, so focus cannot tell us
  app.addEventListener('click', (e) => { lastPress = focusKey(e.target.closest('button, a')); }, true);
  function openLayer() {
    if (covered) return;
    openedFrom = lastPress;
    if (APP) return;
    try { window.history.pushState({ layer: 1 }, ''); covered = true; } catch (e) { /* no history here: the close buttons still work */ }
  }
  function closeLayer() {
    if (!covered) return;
    covered = false;
    skipPops++;
    window.history.back();
  }
  window.addEventListener('popstate', () => {
    if (skipPops) { skipPops--; return; }
    if (!covered) return;
    covered = false;
    if (sheetView) shutSheet(); else if (state.session) closeSession();
  });
  // Screens are redrawn whole, so a control is remembered by its data attributes rather than by its element.
  function focusKey(el) {
    if (!el || !el.dataset) return null;
    const parts = ['act', 'id', 'week', 'i', 'mode', 'w', 'step', 'nav', 'f'].filter((k) => el.dataset[k] !== undefined);
    return parts.length ? parts.map((k) => '[data-' + k + '="' + el.dataset[k] + '"]').join('') : null;
  }
  function giveFocusBack() {
    const key = openedFrom;
    openedFrom = null;
    const el = key && Array.from(app.querySelectorAll(key)).find((e) => !practice.contains(e) && !sheet.contains(e));
    (el || view).focus({ preventScroll: true });
  }
  function focusPractice() {
    const el = practice.querySelector('.pfoot .got') || practice.querySelector('.go');
    if (el) el.focus({ preventScroll: true });
  }

  // The order words disappear in: shuffled, but always the same for a given verse.
  function fadeOrder(id, n) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    const idx = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      h = (h * 1664525 + 1013904223) >>> 0;
      const j = h % (i + 1);
      const swap = idx[i];
      idx[i] = idx[j];
      idx[j] = swap;
    }
    return idx;
  }
  function wordsOf(text) { return text.split(/\s+/).filter(Boolean); }
  // A passage is one card, with a small number before each verse; the numbers are never blanked.
  function versesIn(id, t) { return t.parts && t.parts.length > 1 ? t.parts : [{ n: null, text: t.text }]; }
  function plainHTML(id, t) { return versesIn(id, t).map((p) => '<span class="v">' + numHTML(p.n) + esc(p.text) + '</span>').join(' '); }
  function numHTML(n) { return n === null ? '' : '<span class="vn">' + esc(n) + '</span>&nbsp;'; }
  function sizeCls(text) { return text.length > XLONG_TEXT ? ' xlong' : text.length > LONG_TEXT ? ' long' : ''; }
  // The verse as words that can be hidden and shown where they stand. Which ones are hidden is paintWords' business.
  function verseHTML(id, t) {
    let from = 0;
    return versesIn(id, t).map((p) => {
      const words = wordsOf(p.text);
      from += words.length;
      return '<span class="v">' + numHTML(p.n) + wordsHTML(words, from - words.length) + '</span>';
    }).join(' ');
  }
  function wordsHTML(words, from) {
    return words.map((word, at) => {
      const part = word.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u); // leading marks, the word, trailing marks
      if (!part[2]) return esc(word);
      const first = Array.from(part[2])[0];
      return '<span class="nb">' + esc(part[1]) + '<span class="w" data-w="' + (from + at) + '">' + esc(first) + '<span class="rest">' + esc(part[2].slice(first.length)) + '</span></span>' + esc(part[3]) + '</span>';
    }).join(' ');
  }
  function allWords(id) { return versesIn(id, textOf(id)).flatMap((p) => wordsOf(p.text)); }
  function wordEls() { return Array.from(practice.querySelectorAll('.card.up .ask .w')); }
  // The words still hidden on the card, in reading order.
  function hiddenWords() { return wordEls().filter((w) => w.classList.contains('gone') || w.classList.contains('initial')).map((w) => Number(w.dataset.w)); }
  // Bring the words on the card in line with s.card. Nothing is rebuilt, so they fade where they stand and a long verse keeps its place.
  function paintWords() {
    const s = state.session;
    const card = s.card;
    const step = STEPS[card.step].id;
    const gone = new Set();
    practice.querySelectorAll('.card.up .ask .v').forEach((v, k) => { // each verse of a passage loses the same share of its words
      const all = Array.from(v.querySelectorAll('.w')).map((w) => Number(w.dataset.w));
      if (step === 'fade') fadeOrder(s.left[0] + (k ? ':' + k : ''), all.length).slice(0, Math.ceil(all.length * card.stage / FADE_STEPS)).forEach((i) => gone.add(all[i]));
      else if (step !== 'read') v.querySelectorAll('.w').forEach((w) => { if (step === 'heart' || card.work || w.lastChild.textContent) gone.add(Number(w.dataset.w)); }); // "a" is its own first letter
    });
    const open = new Set(card.shown);
    const next = card.work === 'blanks' || card.work === 'type' ? Array.from(gone).filter((i) => !open.has(i)).sort((a, b) => a - b)[0] : -1;
    wordEls().forEach((w) => {
      const i = Number(w.dataset.w);
      const hide = gone.has(i) && !open.has(i);
      w.dataset.gap = gone.has(i) ? 1 : ''; // whether it is one of the hidden ones at all: nearness() counts them
      const initial = hide && (step === 'letters' && !card.work || i === next && card.wrong >= MISSES);
      w.classList.toggle('initial', initial);
      w.classList.toggle('gone', hide && !initial);
      w.classList.toggle('next', i === next);
      w.classList.toggle('missed', hide && card.missed.includes(i));
      if (!hide) { w.removeAttribute('role'); w.removeAttribute('aria-label'); return; }
      w.setAttribute('role', 'img');
      w.setAttribute('aria-label', initial ? 'word starting with ' + w.firstChild.textContent : 'blank');
    });
    const at = practice.querySelector('.card.up .ask .w.next');
    if (at) keepInSight(at);
  }
  function keepInSight(w) {
    const box = w.closest('.ctext');
    const at = w.getBoundingClientRect();
    const edge = box.getBoundingClientRect();
    if (at.top < edge.top || at.bottom > edge.bottom) box.scrollBy({ top: at.top - edge.top - edge.height / 3, behavior: reduced ? 'auto' : 'smooth' });
  }

  // ---------- help and the exercises ----------
  let ear = null;       // while the phone listens
  let reading = false;  // while it reads aloud
  let trouble = '';     // why listening could not start or stopped
  function stopWork() {
    if (ear) { ear.drop(); ear = null; }
    if (reading) { reading = false; window.Exercises.hush(); }
    trouble = '';
  }
  // The next three words. On a card with only the reference they come from the start; elsewhere they fill the first gaps.
  function hint() {
    const s = state.session;
    const card = s.card;
    const id = s.left[0];
    const more = askHasVerse(card) ? hiddenWords() : allWords(id).map((w, i) => i).filter((i) => !card.shown.includes(i));
    if (!more.length) return;
    card.shown = card.shown.concat(more.slice(0, HINT_WORDS));
    card.wrong = 0;
    if (!s.helped.includes(id)) s.helped.push(id);
    save();
    if (askHasVerse(card)) paintWords(); else paintOpening(true);
    const words = allWords(id);
    spoken.textContent = more.slice(0, HINT_WORDS).map((i) => words[i]).join(' ');
    paintChrome();
  }
  // Whether the asking side holds the verse with words missing, not just its reference.
  function askHasVerse(card) { return STEPS[card.step].id !== 'heart' || card.work === 'say'; }
  // From memory: the opening words that hints have given so far, under the reference.
  function paintOpening(fresh) {
    const s = state.session;
    const p = practice.querySelector('.card.up .opening');
    const n = s.card.shown.length;
    const words = allWords(s.left[0]);
    p.innerHTML = !n ? '' : words.slice(0, n).map((w, i) => '<span' + (fresh && i >= n - HINT_WORDS ? ' class="fresh"' : '') + '>' + esc(w) + '</span>').join(' ') + (n < words.length ? ' …' : '');
    p.scrollTop = p.scrollHeight;
  }
  function openWord(i) {
    const card = state.session.card;
    card.shown.push(i);
    card.wrong = 0;
    if (!hiddenWords().filter((x) => x !== i).length) { spoken.textContent = 'That is all of it'; practice.classList.remove('typing'); if (document.activeElement && document.activeElement.id === 'keys') document.activeElement.blur(); }
  }
  function pickWord(i, button) {
    const card = state.session.card;
    const next = practice.querySelector('.card.up .ask .w.next');
    const words = allWords(state.session.left[0]);
    const at = Number(next.dataset.w);
    if (window.Exercises.plain(words[i]) !== window.Exercises.plain(words[at])) {
      button.classList.add('wrong');
      button.setAttribute('aria-disabled', 'true');
      spoken.textContent = 'Not that one';
      answerWork(true);
      return;
    }
    openWord(at);
    save();
    paintWords();
    paintChrome();
  }
  // The first letter of each word, one after the other; a wrong one shakes the gap, and after two the letter shows.
  function typed(text) {
    const card = state.session.card;
    const words = allWords(state.session.left[0]);
    window.Exercises.plain(text).split('').forEach((ch) => {
      const next = hiddenWords()[0];
      if (next === undefined) return;
      if (window.Exercises.plain(words[next])[0] === ch) openWord(next);
      else {
        card.wrong++;
        answerWork(true);
        const w = practice.querySelector('.card.up .ask .w[data-w="' + next + '"]');
        if (!reduced) w.animate([{ transform: 'none' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], { duration: 180 });
      }
      paintWords();
    });
    save();
    paintChrome();
  }
  function saidSoFar(said, before) {
    const card = state.session.card;
    const found = window.Exercises.heard(allWords(state.session.left[0]), said);
    card.shown = Array.from(new Set(before.concat(found)));
    const last = Math.max(-1, ...found);
    card.missed = allWords(state.session.left[0]).map((w, i) => i).filter((i) => i < last && !card.shown.includes(i));
    paintWords();
    paintChrome();
  }
  const EAR_SAYS = { 'not-allowed': 'The microphone is off for this page', 'service-not-allowed': 'Turn on Dictation in iPhone Settings', 'no-speech': 'Nothing heard', 'audio-capture': 'No microphone found', network: 'Listening needs the internet' };
  function useTool(tool) {
    const s = state.session;
    const card = s.card;
    const id = s.left[0];
    if (tool === 'listen') {
      if (reading) { stopWork(); clearSaying(); paintChrome(); return; }
      reading = true;
      window.Exercises.read(allWords(id), (i) => {
        clearSaying();
        const w = practice.querySelector('.card.up .ask .w[data-w="' + i + '"]');
        if (w) { w.classList.add('saying'); keepInSight(w); }
      }, () => { reading = false; clearSaying(); if (state.session) paintChrome(); });
      paintChrome();
      return;
    }
    if (tool === 'say' && card.work === 'say') { // stop, or go on from where it stopped
      if (ear) { ear.stop(); return; }
    } else if (card.work === tool) { // out of the exercise
      Object.assign(card, { work: '', shown: [], missed: [], wrong: 0 });
      stopWork();
      practice.querySelector('#keys').blur();
      practice.classList.remove('typing');
      save();
      renderPractice();
      return;
    } else {
      Object.assign(card, { work: tool, turned: false, shown: tool === 'blanks' ? card.shown : [], missed: [], wrong: 0 });
      save();
      renderPractice();
    }
    if (tool === 'type') startTyping();
    if (tool === 'say') {
      trouble = '';
      if (!window.Exercises.canListen) trouble = 'This browser cannot listen';
      else {
        const before = card.shown.slice();
        ear = window.Exercises.listen((said) => saidSoFar(said, before), (why) => { ear = null; trouble = EAR_SAYS[why] || ''; save(); if (state.session) paintChrome(); });
      }
      paintChrome();
    }
  }
  function clearSaying() { practice.querySelectorAll('.saying').forEach((w) => w.classList.remove('saying')); }
  function startTyping() { // called from a tap, or the phone will not bring its keyboard up
    if (!hiddenWords().length) return;
    practice.querySelector('#keys').focus({ preventScroll: true });
  }
  // Every verse of this session as its own small fish: a shadow while it waits, in colour once landed, framed when it is up,
  // with an orange turn-back arrow when it was missed and will come round again. Tapping one goes to its card.
  function shoalHTML() {
    const s = state.session;
    return '<ol class="shoal' + (s.ids.length > SHOAL_ROW ? ' two" style="--cols:' + Math.ceil(s.ids.length / 2) : '') + '" aria-label="' + s.done.length + ' of ' + s.ids.length + ' landed">' + s.ids.map((id) => {
      const now = id === s.left[0];
      const landed = s.done.includes(id);
      const back = s.back.includes(id);
      const name = fishOf(id);
      return '<li><button class="swims' + (now ? ' now' : '') + '" data-act="jump" data-id="' + id + '"' + (now ? ' aria-current="step"' : '') + ' aria-label="' + esc(refOf(id)) + (landed ? ', landed' : back ? ', coming back' : ', still in the water') + '">'
        + crop(name, fishBox(name).w > 21 ? 1 : 2, landed ? '' : 'ghost') + (back ? sp('btn_again', 1, 'backmark') : '') + '</button></li>';
    }).join('') + '</ol>';
  }

  function undoHTML() {
    const s = state.session;
    if (!s.undo) return '';
    return '<button class="undo" data-act="undo" aria-label="Undo ' + esc(refOf(s.undo.left[0])) + '">' + sp('btn_back', 1) + 'Undo</button>';
  }

  // What is different next time, for verses that moved up a step today: otherwise a first day of only reading looks like all there is.
  function tomorrowHTML(landed) {
    const t = addDays(today(), 1);
    const there = weekIds(t);
    const last = (id) => daysOf(id) === PIP_DAYS[PIP_DAYS.length - 1] - 1;
    const ids = landed.filter((id) => (stepOf(id).next > stepOf(id).base || last(id)) && !isKeeper(id) && (there.length ? there.includes(id) : t.getDay() === 0)); // a week with nothing planned goes on with these
    const steps = new Set(ids.map((id) => stepOf(id).next));
    const who = ids.length === landed.length ? '' : ids.length > 2 ? ids.length + ' verses, ' : ids.map(refOf).join(' and ') + ', ';
    return !met(today()) || !ids.length ? '' : '<p class="tomorrow">Tomorrow: ' + esc(who) + (ids.every(last) ? 'yours to keep' : steps.size > 1 ? 'one step further' : STEPS[[...steps][0]].next) + '</p>';
  }

  // The end of a session: back at the dock, holding the catch.
  function renderFinished(enter) {
    const s = state.session;
    const t = today();
    const lit = met(t);
    const landed = Array.from(new Set(s.landed || []));
    const move = !!enter && !reduced;
    const lighting = move && lit && s.grew; // the lantern comes on in front of you
    const grown = s.grown || [];
    // Screen pixels per sprite pixel among the landed fish: the same for all, as large as every one of them fits in its column.
    const across = Math.min(3, landed.length || 1);
    const room = (practice.clientWidth - 40 - 8 * (across - 1)) / across;
    const hk = Math.max(2, Math.min(landed.length > 3 ? 3 : 6, ...landed.map((id) => Math.floor(room / fishBox(fishOf(id)).w) - (grown.includes(id) ? 1 : 0))));
    practice.innerHTML = '<div class="fin"><div class="finview cuts">'
      + sceneHTML({ lit: lit && !lighting, pose: 'catch', fish: goalIds(t).filter((id) => !gotToday(id)), held: landed.length ? fishOf(landed[landed.length - 1]) : '' })
      + '<div class="deep">' + stripHTML(lighting) + (lit && s.grew ? '<p class="streak' + (lighting ? ' lighting' : '') + '"><b>' + streak() + '</b> day streak</p>' : '')
      + '<ul class="haul' + (move ? ' enter' : '') + '" style="--across:' + across + '" aria-label="Landed: ' + esc(landed.map((id) => refOf(id) + ' (' + saidFish(id) + (s.kept.includes(id) ? ', kept' : grown.includes(id) ? ', grew to size ' + sizeOf(id) : '') + ')').join(', ')) + '">'
      + landed.map((id) => {
        // A fish that grew this session is shown one step larger than the rest, and gets there in front of you.
        const big = grown.includes(id);
        const fb = fishBox(fishOf(id));
        // One that is caught for good right now gets a moment of its own after the rest: stars, and the word.
        const kept = s.kept.includes(id);
        const fresh = s.gained.includes(id) || (big && !kept);
        return '<li class="' + (big ? 'grew' + (move ? '' : ' now') : '') + (kept ? ' kept' : '') + '"><span class="hfish" style="width:' + fb.w * (hk + big) + 'px;height:' + fb.h * (hk + big) + 'px">'
          + crop(fishOf(id), hk + (big && !move ? 1 : 0)) + (big ? sp('spark', 3, 'gspark') : '') + (kept ? sp('star', 3, 'kstar a') + sp('star', 2, 'kstar b') : '') + lureMarks(id) + '</span>'
          + '<span class="ref">' + refHTML(refOf(id)) + '</span>' + (isKeeper(id) && !kept ? sizesHTML(id, fresh) : pipsHTML(id, fresh)) + '<span class="marks">' + (kept ? '<b class="keptword">Kept</b>' : '') + tierTag(tierOf(id)) + '</span></li>';
      }).join('') + '</ul>' + tomorrowHTML(landed) + '</div></div>'
      + '<div class="finfoot">' + undoHTML() + '<button class="go frame lip" data-act="close" >' + shade('btn_check', 2, 'mark') + 'Done</button></div></div>';
    hydrate(practice);
    fitScene(practice.querySelector('.finview'));
    const pond = practice.querySelector('canvas.pond');
    if (move) {
      practice.querySelectorAll('.haul li').forEach((li, i) => {
        li.style.setProperty('--wait', i * 110 + 'ms');
        if (!li.classList.contains('grew')) return;
        setTimeout(() => {
          if (!li.isConnected) return;
          const img = li.querySelector('img[data-crop]');
          img.dataset.scale = hk + 1;
          hydrate(li);
          li.classList.add('now');
        }, 1000 + i * 110);
      });
    }
    if (lighting) {
      setTimeout(() => {
        if (!pond.isConnected) return;
        pond.dataset.lit = '1';
        const box = practice.querySelector('.burst');
        const bits = ['star', 'spark', 'spark', 'star'];
        const count = 14;
        for (let i = 0; i < count; i++) {
          const bit = PX.img(bits[i % bits.length], 3);
          const angle = (i / count) * Math.PI * 2 + (i % 2) * 0.3;
          const reach = 56 + (i % 3) * 24;
          bit.style.setProperty('--dx', Math.round(Math.cos(angle) * reach) + 'px');
          bit.style.setProperty('--dy', Math.round(Math.sin(angle) * reach * 0.8 - 16) + 'px');
          bit.style.animationDelay = (i % 4) * 60 + 'ms';
          box.appendChild(bit);
        }
        drawAll();
      }, 520);
    }
    if (move) setTimeout(() => { if (pond.isConnected) { pond.dataset.pose = 'idle'; drawAll(); } }, 1900);
    drawAll();
    practice.querySelector('.go').focus({ preventScroll: true });
  }

  // The card has two sides: what it asks, and the whole verse. Both are always there, so it can be turned at any moment, even halfway round.
  function cardNode(id, card) {
    const t = textOf(id);
    const ref = refOf(id);
    const el = document.createElement('article');
    const head = (withRef) => '<div class="chead">' + (withRef ? '<h2 class="ref">' + refHTML(ref) + '</h2>' + lureMarks(id) : '') + '<span class="grow"></span>' + tagHTML(t, card.note)
      + '<button class="ver" data-act="version" aria-haspopup="listbox" aria-expanded="false" aria-label="' + versionName(id) + '. Change the version">' + versionName(id) + '<i class="vp-chev" aria-hidden="true"></i></button></div>' + (card.note ? noteHTML(t) : '') + lackHTML(t);
    const verse = (words, cls) => '<div class="ctext cuts' + cls + sizeCls(t.text) + '">' + (cls ? '<p>' : '<p class="spoken">' + plainHTML(id, t) + '</p><p aria-hidden="true">') + words + '</p></div>'; // a whole verse is read out as one text, not word by word
    const step = STEPS[card.step].id;
    el.className = 'card up';
    el.dataset.act = 'card';
    el.innerHTML = '<div class="turner' + (card.turned ? ' turned' : '') + '">'
      + '<div class="side frame ask">' + (askHasVerse(card) ? head(true) + verse(verseHTML(id, t), step === 'read' ? '' : ' gaps')
        : head(false) + '<div class="front">' + withLures(id, shade(fishOf(id), 4, 'paper')) + '<h2 class="ref">' + refHTML(ref) + '</h2><p class="opening"></p></div>')
      + '<button class="cue" data-act="card"></button></div>'
      // Read asks with the whole verse, so its other side is the reference: what is it, without looking?
      + '<div class="side frame tell">' + (step === 'read' ? head(false) + '<div class="front">' + withLures(id, shade(fishOf(id), 4, 'paper')) + '<h2 class="ref">' + refHTML(ref) + '</h2></div>' : head(true) + verse(plainHTML(id, t), ''))
      + '<button class="cue" data-act="card">Tap to turn back</button></div></div>';
    hydrate(el);
    el.sig = cardSig(id, card);
    return el;
  }
  // What a card is built from; the rest of it is painted on.
  function cardSig(id, card) {
    const t = textOf(id);
    return JSON.stringify([id, card.step, askHasVerse(card), card.note, t.text, t.version, t.asked, t.real, versionOf(id)]);
  }
  function setSide() { // only the side that faces you can be reached
    const turned = state.session.card.turned;
    const el = practice.querySelector('.card.up');
    el.querySelector('.turner').classList.toggle('turned', turned);
    el.querySelector('.ask').inert = turned;
    el.querySelector('.tell').inert = !turned;
  }
  function turn() {
    const card = state.session.card;
    card.turned = !card.turned;
    save();
    const held = document.activeElement && document.activeElement.classList.contains('cue');
    setSide();
    paintChrome();
    if (held) practice.querySelector('.card.up ' + (card.turned ? '.tell' : '.ask') + ' .cue').focus({ preventScroll: true });
    spoken.textContent = card.turned === (STEPS[card.step].id === 'read') ? refOf(state.session.left[0]) : 'The whole verse';
  }
  function cueOf(step) { return step.cue + (step.id === 'read' ? '' : ', then tap to check'); }
  // Everything round the card. It stays put while cards come and go.
  function paintChrome() {
    const s = state.session;
    const card = s.card;
    practice.querySelector('#keys').disabled = !card || card.work !== 'type'; // no card once the last one has landed
    const focus = document.activeElement && practice.contains(document.activeElement) ? Object.assign({}, document.activeElement.dataset) : null;
    practice.querySelector('.pbar .steps').innerHTML = STEPS.map((m, i) => '<button data-step="' + i + '" aria-pressed="' + (!!card && card.step === i) + '">' + m.label + '</button>').join('');
    practice.querySelector('.shoalbox').innerHTML = shoalHTML();
    practice.querySelector('.undobox').innerHTML = undoHTML();
    hydrate(practice.querySelector('.shoalbox'));
    hydrate(practice.querySelector('.undobox'));
    const up = practice.querySelector('.swims.now');
    if (up) up.closest('.shoal').scrollLeft = up.parentNode.offsetLeft - 150; // more than fit: keep the current one in the middle
    if (!card) return;
    const step = STEPS[card.step];
    const left = askHasVerse(card) ? hiddenWords() : [];
    const words = allWords(s.left[0]);
    const working = !!card.work && !!left.length;
    practice.classList.toggle('working', card.work === 'blanks' && working);
    practice.classList.toggle('unfinished', working && !card.turned);

    const cue = practice.querySelector('.card.up .ask .cue');
    cue.textContent = trouble || (ear ? 'Listening…' : card.work && !left.length ? 'That’s all of it' : card.work ? left.length + (left.length === 1 ? ' word to go' : ' words to go')
      : s.second.includes(s.left[0]) && !s.helped.includes(s.left[0]) ? 'Once more, no hint. Tap to check' : (s.back.includes(s.left[0]) ? 'Once more. ' : '') + cueOf(step));
    practice.querySelector('.bank').innerHTML = card.work === 'blanks' && working && !card.turned
      ? window.Exercises.choices(words, left[0]).map((i) => '<button data-pick="' + i + '">' + esc(words[i].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')) + '</button>').join('') : '';
    if (working) setTimeout(() => { const w = practice.querySelector('.card.up .ask .w.next'); if (w) keepInSight(w); }, 280); // once the card has made room for the choices
    answerWork();
    const noHint = card.turned || (askHasVerse(card) ? !left.length : card.shown.length >= words.length);
    const pending = textOf(s.left[0]).pending;
    practice.querySelector('.tools').innerHTML = (step.id === 'read' ? '' : '<button data-act="hint"' + (noHint ? ' disabled' : '') + '>Hint</button>')
      + (step.id === 'fade' && !card.work && state.fades && state.fades[s.left[0]] ? '<button data-act="more"' + (card.turned || card.stage >= FADE_STEPS ? ' disabled' : '') + '>Hide more</button>' : '')
      + (step.tool === 'listen' && !window.Exercises.canRead ? '' : '<button data-act="tool" data-tool="' + step.tool + '" aria-pressed="' + (step.tool === 'listen' ? reading : !!card.work) + '"' + (pending ? ' disabled' : '') + '>'
        + (reading || ear ? 'Stop' : card.work === 'say' ? (left.length ? 'Go on' : 'Say it') : card.work ? 'Stop' : step.toolLabel) + '</button>');
    if (focus && !practice.contains(document.activeElement)) { // put keyboard focus back on the control that was just used
      const key = ['tool', 'act', 'step', 'pick'].find((k) => focus[k] !== undefined);
      const el = key && practice.querySelector('.pbar [data-' + key + '="' + focus[key] + '"], .shoalbox [data-' + key + '="' + focus[key] + '"]' + (key === 'act' && focus.id ? '[data-id="' + focus.id + '"]' : '') + ', .tools [data-' + key + '="' + focus[key] + '"]:not(:disabled)');
      (el || practice.querySelector('.got')).focus({ preventScroll: true });
    }
  }
  function paintCard() {
    const s = state.session;
    if (askHasVerse(s.card)) paintWords(); else paintOpening(false);
    setSide();
    practice.querySelectorAll('.card.up .cuts').forEach(markCut);
  }

  // Draw practice as it stands. A card already on screen and still right is left alone, so nothing it is doing is cut short.
  function renderPractice() {
    const s = state.session;
    if (practice.hidden === !!s) spoken.textContent = '';
    practice.hidden = !s;
    view.inert = cta.inert = nav.inert = !!s || !!sheetView;
    if (s && rillAnim && rillAnim.done) return; // a fish has the screen: what comes next is drawn when it is done
    practice.classList.remove('busy');
    themeMeta.setAttribute('content', s && s.finished ? paint(2) : tok.ground); // the bar above the page goes on from what is at its top
    root.style.setProperty('--lid', s && s.finished ? paint(2) : 'var(--ground)');
    if (!s) { app.appendChild(spoken); practice.innerHTML = ''; practice.classList.remove('typing', 'working', 'unfinished'); return; }
    if (s.finished) {
      const enter = !!practice.querySelector('.deck'); // it has just been finished, not reopened
      stopWork();
      practice.classList.remove('typing', 'working', 'unfinished');
      renderFinished(enter);
      practice.appendChild(spoken);
      if (enter) spoken.textContent = 'All landed.' + (met(today()) ? ' Today is done.' + (s.grew ? ' ' + streak() + ' day streak.' : '') : '');
      return;
    }
    if (!practice.querySelector('.deck')) {
      practice.innerHTML = '<header class="pbar"><button class="icon" data-act="close" aria-label="Close practice">' + sp('btn_close', 2) + '</button><div class="seg steps" role="group" aria-label="Step"></div></header>'
        + '<div class="shoalbox"></div>'
        + '<div class="rillwrap"><div class="rillbox" aria-hidden="true"><canvas class="rill"></canvas></div><div class="undobox"></div></div>'
        + '<div class="deck"></div><div class="bank" role="group" aria-label="Which word?"></div><div class="tools"></div>'
        + '<footer class="pfoot"><button class="big again frame lip" data-act="again">' + sp('btn_again', 3) + '<span>Again</span></button>'
        + '<button class="big got frame lip" data-act="got">' + shade('btn_check', 3, 'mark') + '<span>Got it</span></button></footer>'
        + '<input id="keys" type="text" disabled autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" aria-label="First letter of the next word">'; // last, and only there for Type: it hides the two buttons while it has the keyboard
      hydrate(practice);
      practice.appendChild(spoken); // a screen reader hears nothing from outside an open dialog
    }
    const id = s.left[0];
    const deck = practice.querySelector('.deck');
    const old = deck.querySelector('.card.up');
    if (!old || old.sig !== cardSig(id, s.card)) {
      const el = cardNode(id, s.card);
      const tops = old ? Array.from(old.querySelectorAll('.ctext'), (b) => b.scrollTop) : [];
      const same = old && JSON.parse(old.sig)[0] === id;
      if (old) old.remove();
      deck.appendChild(el);
      if (same) el.querySelectorAll('.ctext').forEach((b, i) => { b.scrollTop = tops[i] || 0; }); // a long passage stays where it was read to
    }
    paintCard();
    paintChrome();
    drawAll();
  }

  // One card gives way to the next: the old one leaves on one side while the new one comes from the other. The new one can be used at once.
  // dir 1 comes from the right, -1 from the left; from is how far a finger had already carried the old card.
  function slide(dir, from) {
    const s = state.session;
    stopWork();
    practice.classList.remove('typing', 'working');
    if (!practice.querySelector('.deck')) { renderPractice(); return; } // undone from the finish
    const deck = practice.querySelector('.deck');
    const width = deck.clientWidth + DECK_GAP;
    const old = deck.querySelector('.card.up');
    deck.querySelectorAll('.card:not(.up)').forEach((c) => c.remove());
    if (old) {
      old.classList.remove('up');
      old.inert = true;
      old.style.transform = '';
      if (reduced) old.remove();
      else old.animate([{ transform: 'translate3d(' + (from || 0) + 'px, 0, 0)' }, { transform: 'translate3d(' + -dir * width + 'px, 0, 0)' }], Object.assign({ fill: 'forwards' }, SLIDE)).onfinish = () => old.remove();
    }
    if (s.finished) { paintChrome(); return; }
    const el = cardNode(s.left[0], s.card);
    deck.appendChild(el);
    if (!reduced) el.animate([{ transform: 'translate3d(' + ((from || 0) + dir * width) + 'px, 0, 0)' }, { transform: 'none' }], SLIDE);
    paintCard();
    paintChrome();
    drawAll();
    spoken.textContent = refOf(s.left[0]) + ', ' + s.done.length + ' of ' + s.ids.length + ' landed';
  }
  // The verse beside this one in the row of fish, round the ends.
  function beside(dir) {
    const s = state.session;
    return s.ids[(s.ids.indexOf(s.left[0]) + dir + s.ids.length) % s.ids.length];
  }

  // A swipe carries the card with the finger, its neighbour close behind. Up and down still scrolls a long verse.
  let swipe = null; // { x, y, t, dx, on, el, side, vx }
  let swipedAt = 0;
  practice.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.card.up');
    if (!el || !e.isPrimary || e.button || practice.classList.contains('typing')) return;
    swipe = { x: e.clientX, y: e.clientY, at: e.clientX, t: e.timeStamp, dx: 0, vx: 0, on: false, el: el, side: null, dir: 0 };
  });
  practice.addEventListener('pointermove', (e) => {
    if (!swipe || !e.isPrimary) return;
    const w = swipe;
    if (!w.el.isConnected || !w.el.classList.contains('up')) { swipe = null; return; }
    const dx = e.clientX - w.x;
    if (!w.on) {
      if (Math.abs(e.clientY - w.y) > 10 && Math.abs(e.clientY - w.y) > Math.abs(dx)) { swipe = null; return; }
      if (Math.abs(dx) < 8) return;
      w.on = true;
      w.x += Math.sign(dx) * 8; // start under the finger, not with a jump
      w.el.getAnimations().forEach((a) => a.cancel());
      practice.setPointerCapture(e.pointerId);
    }
    const dt = e.timeStamp - w.t;
    if (dt > 0) w.vx = w.vx * 0.4 + (e.clientX - w.at) / dt * 0.6;
    w.at = e.clientX;
    w.t = e.timeStamp;
    const alone = state.session.ids.length < 2;
    w.dx = (e.clientX - w.x) * (alone ? 0.25 : 1); // nothing beside it: it gives a little and comes back
    const dir = w.dx < 0 ? 1 : -1;
    if (!alone && dir !== w.dir) {
      if (w.side) w.side.remove();
      w.dir = dir;
      w.side = cardNode(beside(dir), freshCard(beside(dir)));
      w.side.classList.remove('up');
      w.side.inert = true;
      w.el.before(w.side);
      dressSide(w.side, beside(dir));
    }
    const width = w.el.clientWidth + DECK_GAP;
    w.el.style.transform = 'translate3d(' + w.dx + 'px, 0, 0)';
    if (w.side) w.side.style.transform = 'translate3d(' + (w.dx + w.dir * width) + 'px, 0, 0)';
  });
  // A neighbour looks as it will when it arrives: its words hidden, its cue in place.
  function dressSide(el, id) {
    const s = state.session;
    const was = { card: s.card, left: s.left };
    const up = practice.querySelector('.card.up');
    s.card = freshCard(id);
    s.left = [id];
    up.classList.remove('up');
    el.classList.add('up');
    if (askHasVerse(s.card)) paintWords();
    el.querySelector('.ask .cue').textContent = cueOf(STEPS[s.card.step]);
    el.classList.remove('up');
    up.classList.add('up');
    Object.assign(s, was);
  }
  function endSwipe(e) {
    if (!swipe || !e.isPrimary) return;
    const w = swipe;
    swipe = null;
    if (!w.on) return;
    swipedAt = Date.now();
    const far = Math.abs(w.dx) > w.el.clientWidth * SWIPE_AT || (Math.abs(w.vx) > SWIPE_SPEED && Math.sign(w.vx) === Math.sign(w.dx));
    if (w.side && far && e.type === 'pointerup') { touchedAt = Date.now(); jump(beside(w.dir), w.dir, w.dx); return; }
    const back = (el, x, end) => { el.style.transform = ''; if (!reduced) el.animate([{ transform: 'translate3d(' + x + 'px, 0, 0)' }, { transform: 'translate3d(' + end + 'px, 0, 0)' }], SLIDE).onfinish = () => { if (el === w.side) el.remove(); }; else if (el === w.side) el.remove(); };
    back(w.el, w.dx, 0);
    if (w.side) back(w.side, w.dx + w.dir * (w.el.clientWidth + DECK_GAP), w.dir * (w.el.clientWidth + DECK_GAP));
  }
  practice.addEventListener('pointerup', endSwipe);
  practice.addEventListener('pointercancel', endSwipe);
  practice.addEventListener('keydown', (e) => {
    const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!dir || !state.session || state.session.finished || state.session.ids.length < 2 || e.target.id === 'keys' || (rillAnim && rillAnim.done)) return;
    e.preventDefault();
    jump(beside(dir), dir);
  });

  // Typing: the keyboard takes the lower half, so everything but the card steps aside, and the screen ends where the keyboard begins.
  practice.addEventListener('focusin', (e) => { if (e.target.id === 'keys') { practice.classList.add('typing'); fitKeys(); } });
  practice.addEventListener('focusout', (e) => { if (e.target.id === 'keys') { practice.classList.remove('typing'); fitKeys(); } });
  // Hint and Stop leave the keyboard alone: an iPhone would put it away at the touch, and the button would be gone from under the finger before the tap counted.
  practice.addEventListener('mousedown', (e) => { if (practice.classList.contains('typing') && e.target.closest('.tools button')) e.preventDefault(); });
  practice.addEventListener('input', (e) => { if (e.target.id === 'keys') { const text = e.target.value; e.target.value = ''; if (state.session && state.session.card.work === 'type') typed(text); } });
  function fitKeys() {
    const v = window.visualViewport;
    const on = practice.classList.contains('typing') && v;
    practice.style.height = on ? v.height + 'px' : '';
    practice.style.top = on ? v.offsetTop + 'px' : '';
  }
  if (window.visualViewport) ['resize', 'scroll'].forEach((k) => window.visualViewport.addEventListener(k, fitKeys));
  // Look at the next time of day for a moment. The picture says which hour it is showing, and goes back to the clock by itself.
  let previewTimer = 0;
  function previewNext() {
    const real = heldSky() || phaseAt(new Date().getHours() + new Date().getMinutes() / 60);
    const next = PHASES[(PHASES.indexOf(phase) + 1) % PHASES.length];
    clearTimeout(previewTimer);
    preview = next === real ? null : next;
    if (preview) previewTimer = setTimeout(() => { endPreview(); render(); }, PREVIEW_MS);
    render();
    spoken.textContent = preview ? 'Showing ' + PHASE_WORD[preview].toLowerCase() : 'Back to now';
  }
  function endPreview() { clearTimeout(previewTimer); preview = null; }

  practice.addEventListener('click', (e) => {
    const s = state.session;
    if (e.target.closest('a[href]')) return; // to the owner of these words, not a turn of the card
    const el = e.target.closest('[data-act], [data-step], [data-pick]');
    skipLanding();
    if (!s || !el || !el.isConnected || el.closest('[aria-disabled="true"]') || (rillAnim && rillAnim.done) || Date.now() - swipedAt < 60) return;
    touchedAt = Date.now();
    const card = s.card;
    const act = el.dataset.act;
    const id = s.left[0];
    if (act === 'sky') previewNext();
    else if (act === 'close') closeSession();
    else if (act === 'undo') undoGot();
    else if (el.dataset.step) { // his own choice of step holds for today
      const step = Number(el.dataset.step);
      keepStep(id, { at: step });
      stopWork();
      practice.classList.remove('typing');
      s.card = Object.assign(freshCard(id), { step: step });
      save();
      renderPractice();
    } else if (el.dataset.pick) pickWord(Number(el.dataset.pick), el);
    else if (act === 'got') gotIt();
    else if (act === 'again') again();
    else if (act === 'jump') jump(el.dataset.id, s.ids.indexOf(el.dataset.id) > s.ids.indexOf(id) ? 1 : -1);
    else if (act === 'hint') hint();
    else if (act === 'more') { card.stage++; if (!state.session.helped.includes(state.session.left[0])) card.shown = []; keepFade(id, card.stage); save(); paintWords(); paintChrome(); }
    else if (act === 'tool') useTool(el.dataset.tool);
    else if (act === 'note') { card.note = !card.note; save(); renderPractice(); }
    else if (act === 'version') {
      window.VersionPick.open({ key: 'card', find: () => practice.querySelector('.card.up .side:not([inert]) .ver'), current: versionOf(id), lacks: (v) => textOf(id, v).missing, onPick(version) {
        if (state.session !== s || s.card !== card || version === versionOf(id)) return;
        stopWork();
        Object.assign(card, { shown: [], missed: [], work: '', wrong: 0 }); // other words, so other gaps
        changeVersion(id, version);
        renderPractice();
      } });
    } else if (act === 'card') {
      if (card.work === 'type' && !card.turned && !practice.classList.contains('typing') && hiddenWords().length) startTyping(); // the keyboard was put away: bring it back
      else if (!practice.classList.contains('typing')) turn();
    }
  });
  // ---------- taps on the main screens ----------
  view.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || Date.now() - carriedAt < 350) return; // that click was the end of a row being carried
    const act = el.dataset.act;
    if (act === 'sky') previewNext();
    else if (act === 'retry') retry(el.dataset.id);
    else if (act === 'trophy') {
      if (Date.now() - dragEndedAt < 350) return; // that click was the end of a drag
      openSheet({ kind: 'fish', id: el.dataset.id, note: false });
    } else if (act === 'hang') openSheet({ kind: 'hang' });
    else if (act === 'open' || (act === 'grip' && e.detail)) openSheet({ kind: 'fish', id: el.dataset.id, note: false }); // a tap on the grip is a tap on its row
    else if (act === 'grip') spoken.textContent = 'Up and down arrow keys move ' + refOf(el.dataset.id);
    else if (act === 'net') {
      netOpen = !netOpen;
      render();
      view.querySelector('[data-act="net"]').focus({ preventScroll: true });
    }
    else if (act === 'add' || act === 'addfirst') openAdd(el.dataset.week, el);
    else if (act === 'species') openSheet({ kind: 'species' });
    else if (act === 'lure' || act === 'newlure') openLure(el.dataset.i);
    else if (act === 'lurerun') startSession(sorted(myVerses().filter((id) => isTied(id, el.dataset.i)))); // every verse on this lure, one after the other
    else if (act === 'sort') {
      nextSort();
      render();
      view.querySelector('.sortby').focus({ preventScroll: true });
    }
    else if (act === 'tray') {
      trays.add(el.dataset.i);
      render();
      view.querySelectorAll('.tverse[data-i="' + el.dataset.i + '"]')[TRAY_MOST].focus({ preventScroll: true });
    }
    else if (act === 'older') moreWeeks();
    else if (act === 'hist') { histView = el.dataset.i; weeksShown = WEEKS_PAGE; dayOpen = null; view.scrollTop = 0; render(); }
    else if (act === 'yearto') { // at either end the button just used goes dead, so focus moves to the other one
      histYear = Number(el.dataset.year);
      render();
      const to = view.querySelector('[data-act="yearto"][data-i="' + el.dataset.i + '"]:not(:disabled)') || view.querySelector('[data-act="yearto"]:not(:disabled)');
      if (to) to.focus({ preventScroll: true });
    }
    else if (act === 'month') { // from the year to that month's own calendar
      histView = 'months';
      dayOpen = null;
      render();
      const sec = document.getElementById('m' + el.dataset.i);
      if (!sec) return;
      sec.scrollIntoView({ block: 'start' });
      sec.firstChild.focus({ preventScroll: true });
    }
    else if (act === 'day') {
      dayOpen = dayOpen && dayOpen.key === el.dataset.i ? null : openDay(el.dataset.i);
      render();
      const card = view.querySelector('.dayc');
      if (card) card.scrollIntoView({ block: 'nearest' });
    }
    else if (act === 'tick') tickDay(el.dataset.id);
    else if (act === 'dayall') tickDay(null);
    else if (act === 'fish') startDay();
    else if (act === 'remove' || act === 'putback') {
      const at = '[data-id="' + el.dataset.id + '"][data-week="' + el.dataset.week + '"]';
      if (act === 'remove') takeOut(el.dataset.week, el.dataset.id, el.closest('li').offsetHeight); else putBack(el.dataset.week, el.dataset.id);
      render();
      const swap = view.querySelector('[data-act="' + (act === 'remove' ? 'putback' : 'remove') + '"]' + at);
      if (swap) swap.focus({ preventScroll: true });
    }
    else if (act === 'export') window.Persist.exportFile();
    else if (act === 'own') { confirming = true; drawProgress('[data-act="ownno"]'); }
    else if (act === 'ownno') { confirming = false; drawProgress('[data-act="own"]'); }
    else if (act === 'ownask') { location.hash = '#settings'; setTimeout(() => { confirming = true; drawProgress('[data-act="ownno"]'); view.querySelector('.prog').scrollIntoView({ block: 'center' }); }, 60); }
    else if (act === 'ownyes') { startOwn(); view.querySelector('.phead a').focus({ preventScroll: true }); }
    else if (act === 'std') {
      const to = (version) => { state.translation = version; save(); if (window.VerseStore) window.VerseStore.wantAll(); render(); }; // a verse with a version of its own keeps it
      if (el.dataset.i === 'more') window.VersionPick.open({ key: 'std', current: state.translation, onPick: to }); else to(el.dataset.i);
    }
    else if (act === 'lines') { if (el.dataset.i === '1') state.lines = true; else delete state.lines; applyPhase(); save(); render(); }
    else if (act === 'rday') { state.reviewDay = Number(el.dataset.i); settleToday(); save(); render(); }
  });
  cta.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="go"]')) startDay();
    else if (e.target.closest('[data-act="add"]')) openAdd(iso(weekStart(today())), view); // the button is gone once there is a verse
  });
  sheet.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act], [data-pick]');
    if (!el && e.target !== sheet) return; // a tap on the dark backdrop closes the sheet
    if (el && el.dataset.act === 'version') {
      if (el.dataset.i === 'more') pickVersion(sheetView.id); else { changeVersion(sheetView.id, el.dataset.i); render(); } // all of it: the row under the sheet shows its version too
      return;
    }
    if (el && el.dataset.act === 'retry') { retry(el.dataset.id); return; }
    if (el && ['up', 'down', 'later'].includes(el.dataset.act)) {
      const id = sheetView.id;
      const key = plannedIn(id);
      const rows = rowsOf(key);
      const at = rows.indexOf(id);
      if (el.dataset.act === 'later') moveVerse(id, key, iso(weekStart(addDays(today(), 7)))); else moveVerse(id, key, key, rows[el.dataset.act === 'up' ? at - 1 : at + 2]);
      sheetView.watered = false;
      render();
      return;
    }
    if (el && el.dataset.act === 'water') {
      const now = iso(weekStart(today()));
      sheetView.watered = putInWeek(now, sheetView.id);
      if (sheetView.watered) { // planned for later, wanted now: it moves
        Object.keys(state.weeks).filter((k) => k > now).forEach((k) => { state.weeks[k] = state.weeks[k].filter((id) => id !== sheetView.id); });
        save();
      }
      render();
      (sheet.querySelector('.go') || sheet.querySelector('[data-act="shut"]')).focus({ preventScroll: true });
      return;
    }
    if (el && el.dataset.act === 'newlure') { openLure(null, sheetView.id); return; }
    if (el && el.dataset.act === 'sort' && sheetView.kind !== 'lure') { nextSort(); render(); sheet.querySelector('.sbody').scrollTop = 0; return; }
    if (el && sheetView.kind === 'lure' && pressLure(el.dataset.act, el)) return;
    if (el && el.dataset.act === 'tie') {
      const id = sheetView.id;
      const on = !isTied(id, el.dataset.i);
      tie(id, el.dataset.i, on);
      save();
      render();
      return;
    }
    if (el && el.dataset.act === 'note') { sheetView.note = !sheetView.note; renderSheet(); return; }
    if (el && el.dataset.act === 'open') { // from the collection to one fish, and back to it afterwards
      const from = sheetView;
      from.top = sheet.querySelector('.sbody').scrollTop;
      sheetView = { kind: 'fish', id: el.dataset.id, note: false, back: from };
      renderSheet();
      sheet.querySelector('[data-act="shut"]').focus({ preventScroll: true });
      return;
    }
    if (el && el.dataset.act === 'practice') {
      const id = sheetView.id;
      sheetView = null;
      startSession([id]);
      return;
    }
    if (el && el.dataset.act === 'dust') { openDust(sheetView.id); return; }
    if (el && el.dataset.pick) { wipe(Number(el.dataset.pick), el); return; }
    if (el && el.dataset.act === 'move') { // back to the wall with this one in hand
      const id = sheetView.id;
      moving = id;
      shutSheet();
      spoken.textContent = 'Tap a spot on the wall for ' + refOf(id);
      return;
    }
    if (el && el.dataset.act === 'mount') { // hang this fish, or take it down; the sheet stays open to show which
      const id = sheetView.id;
      sheetView.full = false;
      if (onWall(id)) state.wall = state.wall.filter((m) => m.id !== id); else sheetView.full = !hang(id);
      save();
      render();
      sheet.querySelector('[data-act="mount"]').focus({ preventScroll: true });
      return;
    }
    let hung = null;
    if (el && el.dataset.act === 'hang') {
      hung = el.dataset.id;
      sheetView.full = !hang(hung);
      if (sheetView.full) { renderSheet(); return; } // it stays open: a smaller fish may still fit
      save();
    }
    if (el && el.dataset.act === 'pick') {
      putInWeek(sheetView.week, el.dataset.id);
    }
    shutSheet(hung);
  });
  // Adding goes through the picker (picker.js), for any verse, range or chapter; without it, the plain sheet of built-in verses.
  // The picker looks after its own history entry, its own Escape and its own closing.
  // key is the week it goes into. Without one, as from the button on Add, that is next week, and this week once next week is full.
  function openAdd(key, el) {
    const now = iso(weekStart(today()));
    const next = nextWeek();
    const room = (k) => rowsOf(k).length < MAX_PER_WEEK;
    let want = newHere() && !Object.keys(state.days).some((k) => k < now) ? now : next; // in someone's first week there is no reason to wait
    const into = () => key || (room(want) ? want : room(next) ? next : now);
    const inWeek = (k) => (state.weeks[k] || []).filter((id) => !isLeaving(k, id));
    if (!window.Picker) { openSheet({ kind: 'add', week: into() }); return; }
    let last = null; // the week the verse just picked went into, while the picker says so
    window.Picker.open({
      label: () => weekName(last || into()),
      taken: () => inWeek(into()),
      weeks: () => (key ? [] : [now, next].map((k) => ({ key: k, name: weekName(k), on: (last || into()) === k, full: !room(k) }))),
      setWeek: (k) => { want = k; },
      returnFocus: el,
      // The sheet stays open for the next verse, so what is under it is only redrawn. What comes back is said in the sheet.
      // version is the one it was picked in, when the picker says so: it is the verse's own unless it is the standard.
      onPick(verse, version) {
        const to = into();
        const has = [to].concat(key ? [] : [next, now]).find((k) => inWeek(k).includes(verse.id));
        const ok = !has && putInWeek(to, verse.id);
        if (ok) {
          justAdded = { key: to, id: verse.id };
          last = to;
          setTimeout(() => { last = null; });
        }
        if (ok && window.BIBLES.some((b) => b.id === version)) changeVersion(verse.id, version);
        render();
        const row = view.querySelector('.vrow.fresh');
        if (row) row.scrollIntoView({ block: 'nearest' });
        const full = rowsOf(into()).length >= MAX_PER_WEEK;
        const named = (k) => (/week$/.test(weekName(k)) ? weekName(k).toLowerCase() : weekName(k));
        if (ok) return { ok: true, full: full };
        return { ok: false, message: has ? 'Already in ' + named(has) + '.' : full ? weekName(to) + ' is full.' : 'That could not be added.' };
      },
    });
  }
  function openSheet(what) {
    openLayer();
    sheetView = what;
    render();
    sheet.querySelector('[data-act="shut"]').focus({ preventScroll: true });
  }
  // Close the sheet and put focus back where it came from; on the wall that may be the fish just hung, or the plus button once a fish is taken down.
  function shutSheet(hung) {
    const was = sheetView;
    if (was && was.draft && !was.group && was.draft.name) makeLure(); // it was given a name: that is enough to keep it
    if (was && was.back) { // one step back, to what it was opened from
      sheetView = was.back;
      if (!covered && !APP) try { window.history.pushState({ layer: 1 }, ''); covered = true; } catch (e) { /* no history here */ }
      render();
      sheet.querySelector('.sbody').scrollTop = was.back.top;
      const cell = sheet.querySelector(was.kind === 'lure' ? '[data-act="tie"][data-i="' + was.group + '"]' : '[data-act="open"][data-id="' + was.id + '"]') || sheet.querySelector('[data-act="shut"]');
      cell.focus({ preventScroll: true });
      return;
    }
    sheetView = null;
    closeLayer();
    render();
    giveFocusBack();
    if (route !== 'trophies' || !was) return;
    const id = hung || (was.kind === 'fish' ? was.id : null);
    const back = (id && view.querySelector('.trophy[data-id="' + id + '"]')) || view.querySelector('[data-act="hang"]');
    if (back) back.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (carry && carry.up) putDown(false); else if (sheetView) shutSheet(); else if (moving) stopMoving(); else if (rillAnim && rillAnim.kind === 'special') skipLanding(); else if (state.session) closeSession();
  });

  // ---------- arranging the wall ----------
  // No edit mode: press a trophy and move, and it comes with you. A press that does not move is a tap (the click opens the fish).
  view.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.trophy');
    if (!el || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { el: el, id: el.dataset.id, pid: e.pointerId, x0: e.clientX, y0: e.clientY, left0: el.offsetLeft, top0: el.offsetTop, x: e.clientX, y: e.clientY, strip: el.closest('.along'), moved: false };
    drag.s0 = drag.strip ? drag.strip.scrollLeft : 0;
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* the pointer has already gone */ }
  });
  view.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.moved && Math.hypot(drag.x - drag.x0, drag.y - drag.y0) <= DRAG_START) return;
    if (!drag.moved) {
      drag.moved = true;
      drag.el.classList.add('lift'); // off the wall: in front of the others, its shadow further away
      if (drag.strip) nudge();
    }
    follow();
  });
  function follow() { // the fish is where the finger is, on whatever part of the wall is under it
    const box = wallBox();
    const g = mountGeom(drag.id, box.h);
    const left = Math.max(whole(box).x, Math.min(whole(box).w - g.bw, drag.left0 + drag.x - drag.x0 + (drag.strip ? drag.strip.scrollLeft - drag.s0 : 0)));
    drag.el.style.left = left + 'px';
    drag.el.style.top = Math.max(0, Math.min(footAt(left, box) - g.bh, drag.top0 + drag.y - drag.y0)) + 'px';
  }
  const NUDGE_PX = 44; // held this near the side of the screen, a fish takes the room along, faster the nearer it is
  function nudge() {
    if (!drag || !drag.moved) return;
    const at = drag.strip.getBoundingClientRect();
    const past = Math.max(0, NUDGE_PX - (at.right - drag.x)) - Math.max(0, NUDGE_PX - (drag.x - at.left));
    if (past) { drag.strip.scrollLeft += Math.sign(past) * Math.ceil(Math.min(NUDGE_PX, Math.abs(past)) / 6); follow(); }
    requestAnimationFrame(nudge);
  }
  function letGo(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    drag = null;
    if (!d.moved) return;
    dragEndedAt = Date.now();
    if (e.type === 'pointercancel') { // the phone took the touch away: that was not a move
      d.el.classList.remove('lift');
      d.el.style.left = d.left0 + 'px';
      d.el.style.top = d.top0 + 'px';
      return;
    }
    putAt(d.id, d.el.offsetLeft, d.el.offsetTop);
  }
  view.addEventListener('pointerup', letGo);
  view.addEventListener('pointercancel', letGo);
  // Leave a trophy with its box's corner here, snapped to the wall's grid and kept on the wall, and say where that is.
  function putAt(id, left, top) {
    const m = state.wall.find((w) => w.id === id);
    if (m) {
      const box = wallBox();
      const g = mountGeom(id, box.h);
      const was = [m.x, m.y];
      centreFrom(m, g, left, top, box);
      let at = mountPlace(m, g, box);
      if (cabin()) { // never on top of another: it slides to the nearest clear place, or goes back where it was
        const free = window.CabinView.rest({ w: g.bw, h: g.bh }, { x: at.left, y: at.top }, hungFish().filter((o) => o.id !== id).map((o) => {
          const og = mountGeom(o.id, box.h);
          const there = shifted[o.id] || mountPlace(o, og, box);
          return { x: there.left, y: there.top, w: og.bw, h: og.bh };
        }).concat(ledge(box)), whole(box));
        if (free) at = { left: free.x, top: free.y };
        else { [m.x, m.y] = was; at = mountPlace(m, g, box); }
      }
      centreFrom(m, g, at.left, at.top, box);                    // remember where it snapped to, not where the finger left it
      m.hand = true;                                             // and from now on the wall is arranged by him, not in rows
      state.wall = state.wall.filter((w) => w !== m).concat(m);  // the one moved last hangs in front
      save();
      sayPlace(m);
    }
    render();
    const again = view.querySelector('.trophy[data-id="' + id + '"]');
    if (again && cabin()) reveal(view.querySelector('.along'), again); // set down at the edge of the screen: all of it, not half
    if (again) again.focus({ preventScroll: true });
  }
  function sayPlace(m) { spoken.textContent = refOf(m.id) + ' moved, ' + Math.round((m.x * wallBox().w - whole(wallBox()).x) / (whole(wallBox()).w - whole(wallBox()).x) * 100) + '% across, ' + Math.round(m.y * wallBox().h / whole(wallBox()).h * 100) + '% down'; }
  // Without dragging: Move in a trophy's sheet picks it up, and the next tap on the wall is where it goes.
  function stopMoving() {
    const id = moving;
    moving = null;
    render();
    const el = view.querySelector('.trophy[data-id="' + id + '"]');
    if (el) el.focus({ preventScroll: true });
  }
  view.addEventListener('click', (e) => {
    if (!moving) return;
    e.stopImmediatePropagation(); // while one is in hand, a tap is a place or Cancel and nothing else
    if (Date.now() - dragEndedAt < 350) { moving = null; render(); return; } // it was dragged after all
    if (e.target.closest('[data-act="stay"]') || !e.target.closest('.wall') || e.target.closest('.trophy[data-id="' + moving + '"]')) { stopMoving(); return; }
    const box = view.querySelector('.hang').getBoundingClientRect();
    const g = mountGeom(moving, wallBox().h);
    const id = moving;
    moving = null;
    putAt(id, e.clientX - box.left - g.bw / 2, e.clientY - box.top - g.bh / 2);
  }, true);
  // With the keyboard: arrows move the focused trophy one step of the wall's grid, Enter opens it (a button's own click).
  view.addEventListener('keydown', (e) => {
    const el = e.target.closest('.trophy');
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const m = el && step && state.wall.find((w) => w.id === el.dataset.id);
    if (!m) return;
    e.preventDefault();
    const box = wallBox();
    const g = mountGeom(m.id, box.h);
    let at = { left: el.offsetLeft, top: el.offsetTop };
    centreFrom(m, g, at.left + step[0] * WALL_PX, at.top + step[1] * WALL_PX, box);
    at = mountPlace(m, g, box); // the wall's edge may have stopped it
    centreFrom(m, g, at.left, at.top, box);
    m.hand = true;
    el.style.left = at.left + 'px';
    el.style.top = at.top + 'px';
    if (el.closest('.along')) reveal(el.closest('.along'), el);
    save();
    sayPlace(m);
  });

  // ---------- reordering: the verses of a week, on Today and on Add ----------
  // A row is carried by its grip at once, or from anywhere on it after a short hold; a finger that moves sooner is scrolling. The row
  // comes with the finger, a gap shows where it would go and the others make way. On Add it can go into another week.
  // carry: { li, id, from: its week, pid, grip, x0, y0, y, timer, up: it has left the list, then gap, h, dy, no: why it cannot go where it is }
  let carriedAt = 0;
  // Put a verse in front of another (next; null for the end), in its own week or another, and say where. Days already practiced are not touched.
  function moveVerse(id, from, to, next) {
    const was = JSON.stringify([orderOf(from), orderOf(to)]);
    const old = orderOf(from).filter((x) => x !== id);
    const ids = from === to ? old : orderOf(to);
    ids.splice(next ? ids.indexOf(next) : ids.length, 0, id);
    [[from, old], [to, ids]].forEach((w) => {
      leaving.forEach((l) => { if (l.key === w[0]) l.at = w[1].indexOf(l.id); });
      state.weeks[w[0]] = w[1].filter((x) => !leaving.some((l) => l.key === w[0] && l.id === x && l.saved));
    });
    if (JSON.stringify([orderOf(from), orderOf(to)]) === was) return;
    settleToday();
    save();
    const rows = rowsOf(to);
    spoken.textContent = refOf(id) + ', ' + (rows.indexOf(id) + 1) + ' of ' + rows.length + (route === 'add' ? ', ' + weekName(to) : '');
  }
  function noRoom(id, from, to) { return from === to ? '' : rowsOf(to).includes(id) ? 'Already here' : rowsOf(to).length >= MAX_PER_WEEK ? 'Full' : ''; }
  view.addEventListener('pointerdown', (e) => {
    const li = e.target.closest('.grip, .vopen') && e.target.closest('.vrow[data-week]');
    if (!li || carry || drag || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    carry = { li: li, id: li.dataset.id, from: li.dataset.week, pid: e.pointerId, grip: !!e.target.closest('.grip') || e.pointerType === 'mouse', x0: e.clientX, y0: e.clientY, y: e.clientY, up: false, no: '' };
    carry.timer = setTimeout(pickUp, HOLD_MS);
  });
  function pickUp() {
    const c = carry;
    clearTimeout(c.timer);
    if (!c.li.isConnected) { carry = null; return; } // the screen was redrawn under the finger
    c.up = true;
    c.h = c.li.offsetHeight;
    c.dy = c.y0 - view.getBoundingClientRect().top + view.scrollTop - c.li.offsetTop; // where on the row it is held
    c.gap = document.createElement('li');
    c.gap.className = 'gap';
    c.gap.style.height = c.h + 'px';
    c.li.style.cssText = 'left:' + c.li.offsetLeft + 'px;top:' + c.li.offsetTop + 'px;width:' + c.li.offsetWidth + 'px;height:' + c.h + 'px';
    c.li.classList.add('carried');
    // Where it could be put down: in front of each verse, and after the last one. Measured once, with the row out of its list and no gap
    // in any, so that moving the gap cannot change the answer.
    c.places = Array.from(view.querySelectorAll('.verses')).flatMap((l) => {
      const rows = Array.from(l.querySelectorAll('li[data-id]')).filter((r) => r !== c.li);
      const last = rows[rows.length - 1];
      const end = Array.from(l.children).find((el) => el !== c.li && (!last || last.compareDocumentPosition(el) & 4)) || null; // 4: it follows the last one
      return rows.map((r) => ({ list: l, before: r, y: r.offsetTop })).concat({ list: l, before: end, y: last ? last.offsetTop + last.offsetHeight + parseFloat(getComputedStyle(l).rowGap) : l.offsetTop });
    });
    c.li.before(c.gap);
    try { c.li.setPointerCapture(c.pid); } catch (err) { /* the pointer has already gone */ }
    c.frame = requestAnimationFrame(edgeScroll);
    carryTo();
  }
  // Near the top or the bottom of the screen the list moves on under the row.
  function edgeScroll() {
    const c = carry;
    if (!c || !c.up) return;
    const box = view.getBoundingClientRect();
    const by = c.y < box.top + EDGE ? c.y - box.top - EDGE : c.y > box.bottom - EDGE ? c.y - box.bottom + EDGE : 0;
    const top = view.scrollTop;
    if (by && c.y !== c.y0) view.scrollTop += Math.sign(by) * Math.ceil(Math.min(Math.abs(by), EDGE) / 8);
    if (view.scrollTop !== top) carryTo();
    c.frame = requestAnimationFrame(edgeScroll);
  }
  // The row goes where the finger is, and the gap to the nearest place it could be put down.
  function carryTo() {
    const c = carry;
    const top = Math.max(0, Math.min(view.scrollHeight - c.h, c.y - view.getBoundingClientRect().top + view.scrollTop - c.dy));
    c.li.style.top = top + 'px';
    const best = c.places.reduce((a, b) => (Math.abs(b.y - top) < Math.abs(a.y - top) ? b : a));
    const list = best.list;
    c.no = noRoom(c.id, c.from, list.dataset.week);
    view.querySelectorAll('h2[data-no]').forEach((h) => delete h.dataset.no);
    if (c.no) list.previousElementSibling.dataset.no = c.no;
    const before = c.no ? c.li : best.before; // where it may not go, the gap waits at home
    const after = (el) => { const n = el.nextElementSibling; return n === c.li && before !== c.li ? n.nextElementSibling : n; };
    if (c.gap.parentNode === (c.no ? c.li.parentNode : list) && after(c.gap) === before) return;
    const others = Array.from(view.querySelectorAll('.verses > li, section > h2')).filter((el) => el !== c.li && el !== c.gap);
    const tops = others.map((el) => el.offsetTop);
    (before ? before.parentNode : list).insertBefore(c.gap, before);
    if (!reduced) others.forEach((el, i) => { if (el.offsetTop !== tops[i]) el.animate([{ transform: 'translateY(' + (tops[i] - el.offsetTop) + 'px)' }, { transform: 'none' }], { duration: 120, easing: 'steps(4)' }); });
  }
  // The row is let go: where the gap is, or back where it came from.
  function putDown(keep) {
    const c = carry;
    clearTimeout(c.timer);
    cancelAnimationFrame(c.frame);
    carry = null;
    if (!c.up) return;
    carriedAt = Date.now();
    const list = c.gap.parentNode;
    let next = c.gap.nextElementSibling;
    if (next === c.li) next = next.nextElementSibling;
    const to = keep && !c.no ? list.dataset.week : c.from;
    if (keep && !c.no) moveVerse(c.id, c.from, to, next && next.dataset.id); // what follows the last verse has no id: the end
    else if (c.no) spoken.textContent = weekName(c.gap.parentNode.dataset.week) + ': ' + refOf(c.id) + ' stays';
    const top = view.scrollTop;
    const was = c.li.offsetTop;
    render();
    view.scrollTop = top;
    const li = view.querySelector('.vrow[data-id="' + c.id + '"][data-week="' + to + '"]');
    if (li && !reduced) li.animate([{ transform: 'translateY(' + (was - li.offsetTop) + 'px)', zIndex: 3, position: 'relative' }, { transform: 'none', zIndex: 3, position: 'relative' }], { duration: 160, easing: 'steps(5)' });
  }
  view.addEventListener('pointermove', (e) => {
    const c = carry;
    if (!c || e.pointerId !== c.pid) return;
    c.y = e.clientY;
    if (c.up) { carryTo(); return; }
    if (Math.hypot(e.clientX - c.x0, e.clientY - c.y0) <= DRAG_START) return;
    if (c.grip) pickUp(); else putDown(false); // a finger on the row itself has begun to scroll
  });
  view.addEventListener('pointerup', (e) => { if (carry && e.pointerId === carry.pid) putDown(true); });
  view.addEventListener('pointercancel', (e) => { if (carry && e.pointerId === carry.pid) putDown(false); });
  // Once a row is up the page must not scroll with the finger, nor the phone make a click or a menu of a long press.
  view.addEventListener('touchmove', (e) => { if (carry && carry.up && e.cancelable) e.preventDefault(); }, { passive: false });
  view.addEventListener('touchend', (e) => { if (((carry && carry.up) || Date.now() - carriedAt < 50) && e.cancelable) e.preventDefault(); }, { passive: false });
  view.addEventListener('contextmenu', (e) => { if (carry) e.preventDefault(); });
  // With the keyboard: the arrows move the row whose grip has focus, on Add out of one week into the one above or below it.
  view.addEventListener('keydown', (e) => {
    const el = e.target.closest('.grip');
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!el || !step || carry) return;
    e.preventDefault();
    const id = el.dataset.id;
    const from = el.dataset.week;
    const shown = Array.from(el.closest('.verses').querySelectorAll('li[data-id]')).map((li) => li.dataset.id);
    const at = shown.indexOf(id) + step;
    let to = from;
    let next = step < 0 ? shown[at] : shown[at + 1];
    if (at < 0 || at >= shown.length) {
      const lists = Array.from(view.querySelectorAll('.plan'));
      const beside = lists[lists.indexOf(el.closest('.plan')) + step];
      if (route !== 'add' || !beside) return;
      to = beside.dataset.week;
      const no = noRoom(id, from, to);
      if (no) { spoken.textContent = weekName(to) + ': ' + no; return; }
      next = step > 0 ? rowsOf(to)[0] : null;
    }
    moveVerse(id, from, to, next);
    const top = view.scrollTop;
    render();
    view.scrollTop = top;
    const moved = view.querySelector('.grip[data-id="' + id + '"][data-week="' + to + '"]');
    moved.focus({ preventScroll: true });
    moved.scrollIntoView({ block: 'nearest' });
  });

  // ---------- routing and boot ----------
  function render() {
    if (carry && carry.up) return; // not under a row that is being carried: it is drawn when that is put down
    const active = document.activeElement;
    const held = view.contains(active) || cta.contains(active) ? focusKey(active) : null; // the control in use is about to be redrawn
    applyPhase();
    let hash = location.hash.slice(1);
    if (MOVED[hash]) { // an address from before the screens were rearranged
      const to = MOVED[hash];
      if (to[1]) histView = to[1];
      hash = to[0];
      window.history.replaceState(window.history.state, '', '#' + hash);
    }
    route = ROUTES.includes(hash) ? hash : 'today';
    view.classList.toggle('walled', route === 'trophies');
    view.classList.toggle('barred', route === 'history' || route === 'awards');
    nav.querySelectorAll('a').forEach((a) => {
      if (a.dataset.nav === (route === 'awards' ? 'trophies' : route)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); // Awards shares a tab; Add, Settings and API calls have none
    });
    showWaiting();
    ({ games: renderGames, friends: renderFriends, today: renderToday, history: renderHistory, trophies: renderTrophies, add: renderAdd, awards: renderAwards, settings: renderSettings, usage: renderUsage })[route]();
    hydrate(app);
    if (route === 'today') fitScene(view); else markCut(view);
    renderSheet();
    renderPractice();
    drawAll();
    if (held && !state.session && !sheetView) {
      const el = view.querySelector(held) || cta.querySelector(held) || view;
      if (el !== document.activeElement) el.focus({ preventScroll: true });
    }
    clearTimeout(awardTimer);
    awardTimer = setTimeout(award, AWARD_MS); // every change ends in a render
  }

  // ---------- awards ----------
  const AWARD_MS = 700; // a moment to take a tick back, and for the screen to settle first
  let awardTimer = 0;
  let newAwards = null; // whether some came with an update since he was last here: what his record had earned already is one moment, not a box for each
  const lengths = {};   // verses in a chapter, once asked for; 0 while not known
  function chapterCount(book, chapter) {
    const key = book + '.' + chapter;
    if (lengths[key] === undefined) {
      lengths[key] = 0;
      if (window.VerseStore) window.VerseStore.chapterVerses(book, chapter).then((n) => { lengths[key] = n; }, () => { delete lengths[key]; });
    }
    return lengths[key];
  }
  function bestStreak() {
    let run = 0;
    let top = 0;
    let last = '';
    Object.keys(state.days).filter((k) => state.days[k].met).sort().forEach((k) => {
      run = last && iso(addDays(parse(last), 1)) === k ? run + 1 : 1;
      last = k;
      top = Math.max(top, run);
    });
    return top;
  }
  function awardCtx() {
    return { rooms: roomsHTML, state: state, save: save, say: (text) => { spoken.textContent = text; }, today: () => iso(today()), streak: streak, best: bestStreak, daysOf: daysOf, keeper: isKeeper, landed: found, tier: tierOf,
      verse: verseOf, text: (id) => { const t = textOf(id); return t.pending ? '' : t.text; }, chapterCount: chapterCount, rerender: render, sprite: sp };
  }
  function renderAwards() {
    cta.innerHTML = '';
    window.AwardsView.render(view, awardCtx());
  }
  // Never over a catch, an open sheet or a row in his hand: each of those ends in a render, which asks again.
  function award() {
    if (state.session || sheetView || carry || drag || moving || document.hidden) return;
    if (window.VersionPick.isOpen() || inGame()) { awardTimer = setTimeout(award, AWARD_MS); return; } // a game ends without a render
    if ([...document.querySelectorAll('[role="dialog"], dialog')].some((el) => el.offsetParent || el.open)) { // the picker, a message or the sign-in: they close without a render
      awardTimer = setTimeout(award, AWARD_MS);
      return;
    }
    const won = window.Awards.settle(awardCtx(), iso(today()));
    if (newAwards === null) newAwards = state.awardCount !== window.Awards.list.length;
    state.awardCount = window.Awards.list.length;
    if (won.length || newAwards) save();
    if (!won.length) return;
    window.AwardsView.unlock(won, awardCtx(), newAwards).then(() => { window.AwardsView.dress(state); render(); });
  }
  // The day turned over while the page was open (a phone keeps it open for days).
  function checkDay() {
    const s = state.session;
    if (s && s.date !== iso(clockDay()) && Date.now() - touchedAt > IDLE_MS) { closeSession(); return true; }
    if (s || !startDate()) return false;
    render();
    return true;
  }

  function start(data) {
    fitText();
    if (data && data.v === 1) { boot(data); return; }
    const got = store.load();
    if (got.status === 'bad') showBad(); else boot(got.state && got.state.v === 1 ? got.state : seed());
  }
  // The save is there but cannot be read. Nothing is seeded and nothing is written until the owner has chosen.
  function showBad() {
    applyPhase();
    const el = document.createElement('section');
    el.id = 'bad';
    el.setAttribute('role', 'alertdialog');
    el.setAttribute('aria-labelledby', 'badh');
    el.setAttribute('aria-describedby', 'badp');
    el.innerHTML = '<h1 id="badh">Your progress could not be read</h1><p id="badp">It is still on this phone, and a copy has been kept. Nothing has been written over it.</p>'
      + '<button class="go frame lip" data-bad="again">Try again</button><button class="act frame lip" data-bad="export">Export it</button><button class="act frame lip" data-bad="over">Start again</button>';
    app.appendChild(el);
    view.inert = cta.inert = nav.inert = true;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bad]');
      if (!b) return;
      if (b.dataset.bad === 'again') location.reload();
      else if (b.dataset.bad === 'export') window.Persist.exportFile();
      else {
        window.Persist.startOver();
        el.remove();
        boot(seed());
        view.focus({ preventScroll: true });
      }
    });
    el.querySelector('button').focus({ preventScroll: true });
  }
  function boot(saved) {
    state = saved;
    if (state.sample === undefined) state.sample = true; // saves from before this was kept all began as the sample
    if (!state.days) state.days = {};
    if (!state.versions) state.versions = {}; // from before a verse could keep its own
    if (!Array.isArray(state.lures)) Object.assign(state, state.sample ? sampleLures() : { lures: [], tied: {} }); // and from before there were lures
    if (!state.tied) state.tied = {};
    if (!state.steps) state.steps = {}; // and before practice had steps
    if (state.session && state.session.date !== iso(clockDay())) state.session = null; // left open on another day: its landings are already saved
    if (state.session && !state.session.second) Object.assign(state.session, { helped: [], second: [], undo: null, card: freshCard(state.session.left[0]) }); // left open by the practice screen before this one
    settleFish(state); // a save from before the fish were chosen this way gets them now
    if (!Array.isArray(state.wall)) state.wall = []; // and an empty wall
    if (!state.awards) { state.awards = {}; window.Awards.replay(awardCtx()); state.awardCount = window.Awards.list.length; } // and what was already won, on the days it was won, without the boxes
    window.AwardsView.dress(state);
    if (localStorage.getItem('stillwaters.welcome.v1')) { // a friend's first visit after an invitation: the sample days go, the verses to begin with stay
      localStorage.removeItem('stillwaters.welcome.v1');
      if (state.sample) startOwn();
    }
    window.VersionPick.setup({ ids: myVerses, versionOf: versionOf, standard: () => state.translation });
    startDate();
    save();
    if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(() => state);
    window.addEventListener('hashchange', () => {
      const from = route;
      if (TABS[from]) addFrom = from;
      if (location.hash === '#usage' && (from === 'friends' || from === 'settings')) usageFrom = from;
      spoken.textContent = ''; // what was said belongs to the screen before
      if (carry) putDown(false);
      sheetView = null;
      endPreview();
      netOpen = false;
      dayOpen = null;
      histYear = null;
      moving = null;
      confirming = false;
      importSaid = '';
      weeksShown = WEEKS_PAGE;
      finishLeaving(leaving);
      if (!state.session) covered = false;
      view.scrollTop = 0;
      render();
      // Into the usage screen and back out again, focus follows: to its back button, then to the gear that opened it.
      const both = ['trophies', 'awards'];
      const next = route === 'settings' || route === 'usage' || (route === 'add' && from !== 'settings') ? view.querySelector('.phead a') : from === 'settings' ? view.querySelector('a[href="#settings"]')
        : from === 'add' ? app.querySelector('a[href="#add"]') : both.includes(route) && both.includes(from) ? view.querySelector('.rooms [aria-current]') : null; // and the same for Add, and for the two rooms of the Trophies tab
      if (next) next.focus({ preventScroll: true });
    });
    window.addEventListener('stillwaters:live', () => { if (!drag) render(); }); // real text or real usage numbers arrived from the server (live.js, store.js)
    ['stillwaters:cabin', 'stillwaters:scene'].forEach((name) => window.addEventListener(name, () => { if (route === 'awards') render(); })); // the prizes' pictures
    window.addEventListener('stillwaters:cabin', () => { if (route === 'trophies' && !drag) render(); }); // and the cabin's (cabin-view.js)
    window.addEventListener('stillwaters:scene', drawAll); // the painted dock's pictures finished loading (scene-view.js)
    window.addEventListener('resize', () => { // trophies sit at fractions of the wall, and the scene takes what the rows leave
      if (route === 'trophies' && !drag) { render(); return; }
      if (route === 'today') fitScene(view); else markCut(view);
      app.querySelectorAll('.cuts').forEach((el) => { if (el.classList.contains('finview')) fitScene(el); else markCut(el); });
      drawAll();
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { // plates are sized to their text, and so is what fits
      if (route === 'trophies' && !drag) { render(); return; }
      if (route === 'today') fitScene(view);
      app.querySelectorAll('.cuts').forEach(markCut);
    });
    // The lake moves a little, and the hour may turn while the page is open.
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveLeaving(); else fitText(); }); // the page may never come back
    window.addEventListener('pagehide', saveLeaving);
    let ticks = 0;
    setInterval(() => {
      ticks++;
      if (checkDay()) return;
      if (applyPhase()) render(); else if (!reduced || ticks % 120 === 0) drawAll();
    }, TICK_MS);
    if (state.session) { // picked up where it was left; a reload keeps our history entry, a fresh visit needs one
      touchedAt = Date.now();
      if (window.history.state && window.history.state.layer) covered = true; else openLayer();
    }
    if (window.FriendsView && window.FriendsView.init) window.FriendsView.init({ card: () => (state.sample ? { streak: 0, best: 0, fish: 0, week: DAY_LETTERS.map(() => 0), today: 0, catch: null, wall: [] } : card()) }); // the made-up days are not his, so friends are not sent them
    render();
    window.addEventListener('stillwaters:server', () => { drawProgress(); showSignin(); });
    // Nothing is loaded again under his hands: not in a run through the verses, not with anything open, not while a row or a fish is being carried.
    if (window.Persist && window.Persist.whileBusy) window.Persist.whileBusy(() => !!(state.session || sheetView || carry || drag || moving || confirming || inGame() || window.VersionPick.isOpen()) || [...document.querySelectorAll('[role="dialog"], dialog, #keys:focus, input:focus, textarea:focus')].some((el) => el.open || el.offsetParent));
    window.addEventListener('stillwaters:replaced', () => location.reload());
    if (window.Persist && window.Persist.sync) window.Persist.sync().then((r) => { if (r && r.adopted) location.reload(); }).catch(() => {}); // the server had a newer copy
  }

  if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(start);
  else start((window.claude && window.claude.hot && window.claude.hot.data) || {});
})();
