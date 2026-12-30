// settings-view.js — the Settings screen, and messages to the creator: window.SettingsView.
//
// SettingsView.render(host, ctx)   draws the screen into host, or brings the one that is there up to date without redrawing what did not change,
//                                  so that a menu, the file chooser or a finger on a control is not lost when the app redraws itself
// SettingsView.send()              tries the messages that are still waiting; it also happens by itself, see the end of this file
//
// ctx, from app.js: { state, save(), say(text), rerender(), sprite(name, scale), progress() }. progress() is the inside of the "Your progress"
// panel. The controls that the app has always had (data-act: std, rday, lines, export, import, own, ownno, ownyes) are answered by app.js, as before.
// What is new here (data-set) is answered in this file: theme, light or dark, sky, messages and the inbox.
//
// Kept in localStorage, beside the record and never in it:
//   stillwaters.draft.v1     what is being written: { kind, text }
//   stillwaters.outbox.v1    messages no server has taken yet: [{ id, kind, text, facts, at }]
//   stillwaters.error.v1     the last fault in a script: { text, at }, without the parts of it that could quote a verse
//   stillwaters.creator.v1   the creator's token, once typed into the Inbox line
(function () {
  'use strict';

  const MADE = 'Dec 24, 2026';    // the day this version was made; it goes with a bug report
  const DRAFT = 'stillwaters.draft.v1';
  const OUTBOX = 'stillwaters.outbox.v1';
  const FAULT = 'stillwaters.error.v1';
  const TOKEN = 'stillwaters.creator.v1';
  const MOST_CHARS = 2000;        // as in server/app.py, and so is the next one
  const FACT_CHARS = 200;
  const TIMEOUT_MS = 12000;
  const POP_MS = 600;             // history.back() is answered well within this
  const INBOX_FIRST = 10;         // messages shown before "Show all"
  const FAULT_DAYS = 7;           // an older fault has nothing to do with today's message
  const CLOSE = 0.7;              // as the meters on the usage screen: getting close from here,
  const AT = 0.9;                 // and at the limit from here
  const KINDS = [['help', 'Help', 'What do you need help with?'], ['bug', 'Bug', 'What went wrong?'], ['idea', 'Idea', 'What would you like?']];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const SHADES = [['light', 'Light'], ['dark', 'Dark'], ['', 'System']]; // the last keeps nothing, and is what there is before anything is chosen
  const SKIES = [['', 'Clock'], ['dawn', 'Dawn', -44], ['day', 'Midday', -4], ['golden', 'Golden', -40], ['dusk', 'Dusk', -46], ['night', 'Night', -4]]; // and how far down each painting its sun, moon or glow is
  const TABS = { today: 'Today', history: 'History', games: 'Games', friends: 'Friends', trophies: 'Trophies', add: 'Add', awards: 'Awards' };

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (n) => Number(n).toLocaleString('en-US');
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };
  const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } };
  const drop = (key) => { try { localStorage.removeItem(key); } catch (e) { /* storage blocked: there was nothing in it */ } };
  const when = (at) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  let ctx = null;          // as last handed over by the app
  let page = null;         // the screen, while it is on
  let from = 'today';      // the tab he came from, which is also where Back goes

  // ---------- the server ----------
  const served = () => !!window.VerseStore && window.VerseStore.hasServer(); // a server of ours has answered at this address. Until then nothing is sent anywhere.
  // Ask it something. Rejects with { code }: one of the server's own, or 'offline' when there is no answer or it is not ours.
  async function ask(path, body, token) {
    const stop = new AbortController();
    const limit = setTimeout(() => stop.abort(), TIMEOUT_MS);
    try {
      const headers = Object.assign({}, body && { 'Content-Type': 'application/json' }, token && { 'X-Creator-Token': token });
      const response = await fetch(path, { method: body ? 'POST' : 'GET', headers: headers, body: body && JSON.stringify(body), cache: 'no-store', signal: stop.signal });
      const answer = await response.json();
      if (response.ok && answer && (answer.ok === true || Array.isArray(answer.messages))) return answer;
      throw (answer && answer.error) || {};
    } catch (error) {
      throw typeof error.code === 'string' ? error : { code: 'offline' };
    } finally {
      clearTimeout(limit);
    }
  }

  // ---------- messages on their way ----------
  const waiting = () => { const all = read(OUTBOX); return Array.isArray(all) ? all.filter((m) => m && typeof m.id === 'string' && typeof m.text === 'string') : []; };
  let refused = '';        // why the server did not take the last one it was asked to
  let sending = null;
  // Send what waits, oldest first. The list is read again each time, since a message may be written meanwhile; one that arrives twice is kept once by the server.
  async function deliver() {
    const tried = new Set();
    for (let m = waiting()[0]; m; m = waiting().find((x) => !tried.has(x.id))) {
      tried.add(m.id);
      try {
        await ask('/api/message', { id: m.id, kind: m.kind, text: m.text, facts: m.facts || {} });
        keep(OUTBOX, waiting().filter((x) => x.id !== m.id));
        refused = '';
      } catch (error) {
        refused = error.code;
        if (refused === 'offline') break; // the others would meet the same silence
      }
    }
  }
  function send() {
    if (!served() || !waiting().length) return Promise.resolve();
    if (!sending) sending = deliver().finally(() => { sending = null; draw(); if (inbox) loadInbox(); });
    return sending;
  }
  const whyKept = () => (!served() ? 'This page has no server to send it. Copy it to pass it on.'
    : { busy: 'The server has taken many messages this hour. It goes out later.', full: 'The inbox is full. It goes out once there is room.', offline: 'The server did not answer. It goes out by itself later.', signin: 'Sign in, and it goes out by itself.' }[refused] || 'The server did not take it. It is tried again later.');

  // ---------- what goes with a bug ----------
  // A fault's own words can quote what the script was reading, which may be a verse or his record, so everything in quotes is left out, and references.
  function noteFault(error, file, line) {
    const known = error && typeof error === 'object';
    const own = !known || !error.name || error.name === 'Error'; // thrown by the app itself, whose words may name a verse: only its code is kept
    const words = own ? 'Error' + (known && typeof error.code === 'string' ? ': ' + error.code : '') : error.name + ': ' + error.message;
    const plain = words.replace(/["“][\s\S]*["”]/g, '…').replace(/'[^']*[\d\s][^']*'/g, '…').replace(/\d+:\d+(-\d+)?/g, '…');
    const place = file ? ', ' + String(file).split(/[?#]/)[0].split('/').pop() + ' line ' + line : '';
    keep(FAULT, { text: (plain.slice(0, 120) + place + ', on ' + TABS[from]).slice(0, FACT_CHARS), at: Date.now() });
  }
  window.addEventListener('error', (e) => { if (e.message) noteFault(e.error, e.filename, e.lineno); });
  window.addEventListener('unhandledrejection', (e) => {
    const at = /([\w.-]+\.js)[^\s:]*:(\d+)/.exec((e.reason && e.reason.stack) || '') || [];
    noteFault(e.reason, at[1], at[2]);
  });

  function browser() {
    const ua = navigator.userAgent;
    const name = [['Edge', /Edg\w*\/([\d]+)/], ['Firefox', /(?:Firefox|FxiOS)\/([\d]+)/], ['Chrome', /(?:Chrome|CriOS)\/([\d]+)/], ['Safari', /Version\/([\d.]+).*Safari/]].find((b) => b[1].test(ua));
    const device = (/iPhone|iPad|Android|Macintosh|Windows|Linux/.exec(ua) || [''])[0].replace('Macintosh', 'Mac');
    const system = (/OS (\d+[_\d]*) like Mac/.exec(ua) || ['', ''])[1].replace(/_/g, '.');
    const app = navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
    return [name ? name[0] + ' ' + name[1].exec(ua)[1] : 'browser', device && 'on ' + device, system && 'iOS ' + system, app && 'from the home screen'].filter(Boolean).join(' ');
  }
  function facts() {
    const root = document.documentElement;
    const fault = read(FAULT);
    const theme = window.Themes.list.find((t) => t.id === root.dataset.theme) || window.Themes.list[0];
    const all = { app: MADE, screen: window.innerWidth + ' x ' + window.innerHeight, browser: browser(), theme: theme.name + ' ' + root.dataset.shade + ', ' + root.dataset.phase, tab: TABS[from], server: served() ? 'server there' : 'no server' };
    if (fault && typeof fault.text === 'string' && Date.now() - fault.at < FAULT_DAYS * 86400000) all.error = fault.text;
    return all;
  }
  const factsLine = (f) => 'App ' + f.app + ', ' + f.screen + ', ' + f.browser + ', ' + f.theme + ', ' + f.tab + ', ' + f.server + (f.error ? ', last fault: ' + f.error : '');

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* not allowed in this frame: the old way */ }
    const held = document.activeElement;
    const t = document.createElement('textarea');
    t.value = text;
    t.readOnly = true;
    t.style.cssText = 'position: fixed; top: 0; left: 0; font-size: 16px; opacity: 0';
    (form && !form.hidden ? form : document.body).appendChild(t);
    t.select();
    let done = false;
    try { done = document.execCommand('copy'); } catch (e) { /* neither: the words stay on screen to be picked by hand */ }
    t.remove();
    if (held) held.focus({ preventScroll: true });
    return done;
  }
  const asText = (m) => KINDS.find((k) => k[0] === m.kind)[1] + ': ' + m.text + (m.facts && m.facts.app ? '\n\n' + factsLine(m.facts) : '');

  // ---------- writing one ----------
  let form = null;         // the sheet, once it has been opened
  let field = null;
  let kind = 'help';
  let opener = null;       // the button that opened it, by its data-set
  let pushed = false;      // whether it stands on a history entry of its own, so that the phone's Back closes it
  let popping = null;      // our own history.back(), until it has landed: { timer, again }

  function build() {
    form = document.createElement('div');
    form.className = 'st-over';
    form.hidden = true;
    form.innerHTML = '<div class="st-sheet" role="dialog" aria-modal="true" aria-labelledby="st-h" tabindex="-1">'
      + '<header class="st-head"><h2 id="st-h">Message</h2><button class="icon" data-set="shut" aria-label="Close">' + ctx.sprite('btn_close', 2) + '</button></header>'
      + '<form class="st-form" novalidate><div class="seg st-kinds" role="group" aria-label="What it is about">' + KINDS.map((k) => '<button type="button" data-set="kind" data-v="' + k[0] + '">' + k[1] + '</button>').join('') + '</div>'
      + '<label class="st-field"><span></span><textarea maxlength="' + MOST_CHARS + '" autocapitalize="sentences" aria-describedby="st-facts st-said"></textarea></label>'
      + '<p class="st-facts" id="st-facts"></p><p class="st-said" id="st-said" role="alert"></p><button class="go frame lip" type="submit">Send</button></form>'
      + '<div class="st-done" hidden></div></div>';
    document.body.appendChild(form);
    window.PX.hydrate(form);
    field = form.querySelector('textarea');
    field.addEventListener('input', () => { keep(DRAFT, { kind: kind, text: field.value }); said(''); });
    form.addEventListener('click', onForm);
    form.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  }
  const said = (text) => { form.querySelector('.st-said').textContent = text; };
  function setKind(k) {
    kind = k;
    form.querySelectorAll('[data-set="kind"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === k)));
    form.querySelector('.st-field span').textContent = KINDS.find((x) => x[0] === k)[2];
    form.querySelector('.st-facts').textContent = k === 'bug' ? 'Goes with it: ' + factsLine(facts()) : '';
  }
  // The sheet covers what is left of the screen above the keyboard, so that Send stands right on top of the keys.
  function fit() {
    const v = window.visualViewport;
    if (!v || !form || form.hidden) return;
    form.style.top = v.offsetTop + 'px';
    form.style.height = v.height + 'px';
    form.classList.toggle('typing', window.innerHeight - v.height > 120); // the home bar is under the keys then, and needs no room
  }
  function open(el) {
    if (!form) build();
    opener = el.dataset.set;
    const draft = read(DRAFT) || {};
    field.value = typeof draft.text === 'string' ? draft.text : '';
    form.querySelector('.st-form').hidden = false;
    form.querySelector('.st-done').hidden = true;
    form.hidden = false;
    said('');
    setKind(KINDS.some((k) => k[0] === draft.kind) ? draft.kind : 'help');
    fit();
    document.getElementById('app').inert = true;
    if (popping) popping.again = pushed = true; else push();
    field.focus({ preventScroll: true }); // while the tap is still being answered, or an iPhone would not bring up its keyboard
  }
  function push() { if (navigator.standalone === true) return; try { // see APP in app.js
     history.pushState(Object.assign({}, history.state, { message: true }), ''); pushed = true; } catch (e) { pushed = false; } }
  function shut() {
    if (!form || form.hidden) return;
    form.hidden = true;
    document.getElementById('app').inert = false;
    draw();
    const back = page && page.querySelector('[data-set="' + opener + '"]');
    if (back) back.focus({ preventScroll: true });
    if (!pushed) return;
    pushed = false;
    popping = { timer: setTimeout(landed, POP_MS), again: false };
    history.back();
  }
  function landed() {
    const p = popping;
    popping = null;
    clearTimeout(p.timer);
    if (p.again && !form.hidden) push();
  }
  async function submit() {
    const text = field.value.trim();
    if (!text) { said('Write a few words first.'); field.focus({ preventScroll: true }); return; }
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    const m = { id: id, kind: kind, text: text, facts: kind === 'bug' ? facts() : {}, at: Date.now() };
    if (!keep(OUTBOX, waiting().concat(m))) { said('No room on this phone. Copy your words.'); return; } // they stay in the field
    drop(DRAFT);
    field.value = '';
    form.querySelector('.st-form').hidden = true;
    done('Sending', m);
    refused = '';
    await send();
    if (waiting().some((x) => x.id === id) && served() && !refused) await send(); // the round it joined had already ended
    const kept = waiting().some((x) => x.id === id);
    if (!form.hidden && field.value === '' && form.querySelector('.st-form').hidden) done(kept ? 'Kept here. ' + whyKept() : 'Sent', m, kept ? 'kept' : 'sent');
  }
  // In place of the form: how it went, with the words still there to read.
  function done(line, m, end) {
    const box = form.querySelector('.st-done');
    box.hidden = false;
    box.innerHTML = '<p role="status">' + esc(line) + '</p><p class="st-words">' + esc(m.text) + '</p>'
      + (end ? '<div class="sacts">' + (end === 'kept' ? '<button class="act frame lip" data-set="copy" data-v="' + m.id + '">Copy</button>' : '') + '<button class="act frame lip sure" data-set="shut">Done</button></div>' : '');
    (end ? box.querySelector('.sure') : form.querySelector('.st-sheet')).focus({ preventScroll: true });
  }
  function onForm(e) {
    const el = e.target.closest('[data-set]');
    if (!el) { if (e.target === form) shut(); return; } // a tap beside it: what was written is kept
    if (el.dataset.set === 'shut') shut();
    else if (el.dataset.set === 'copy') copyOne(el);
    else if (el.dataset.set === 'kind') { setKind(el.dataset.v); if (field.value) keep(DRAFT, { kind: kind, text: field.value }); }
  }
  async function copyOne(el) {
    const m = waiting().find((x) => x.id === el.dataset.v);
    const ok = !!m && await copy(asText(m));
    el.textContent = ok ? 'Copied' : 'Hold the words to copy';
    const status = el.closest('.st-done') && form.querySelector('[role="status"]'); // the app's own live region is out of reach under the sheet
    if (status) status.textContent = el.textContent; else ctx.say(el.textContent);
  }
  window.addEventListener('popstate', (e) => {
    if (popping) { e.stopImmediatePropagation(); landed(); } // our own step back: nobody else's business
    else if (form && !form.hidden) { e.stopImmediatePropagation(); pushed = false; shut(); }
  }, true);
  document.addEventListener('keydown', (e) => { // first in line, so that Escape does not reach what is underneath
    if (!form || form.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut(); return; }
    if (e.key !== 'Tab') return;
    const all = [...form.querySelectorAll('button, textarea')].filter((b) => b.offsetParent);
    const at = all.indexOf(document.activeElement);
    if (at < 0 || (e.shiftKey ? at === 0 : at === all.length - 1)) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
  }, true);
  if (window.visualViewport) ['resize', 'scroll'].forEach((name) => window.visualViewport.addEventListener(name, fit));

  // ---------- the inbox ----------
  // The server answers only this machine itself, or someone with the creator's token. To anyone else there is no such line, unless a token has been set.
  let inbox = null;        // { messages } or { locked: true }, or null: nothing to show
  let inboxOpen = false;
  let inboxAll = false;
  let inboxSaid = '';
  let fresh = [];          // the ones that were new when it was opened, so that they stay marked while they are read
  async function loadInbox() {
    if (!served()) return;
    try { inbox = await ask('/api/messages', null, read(TOKEN)); inboxSaid = ''; } catch (error) {
      if (error.code === 'private') inbox = error.token ? { locked: true } : null; // offline: what was read stays
    }
    draw();
  }
  async function openInbox() {
    inboxOpen = !inboxOpen;
    fresh = inboxOpen && inbox.messages ? inbox.messages.filter((m) => !m.read).map((m) => m.number) : [];
    draw();
    const first = inboxOpen && page.querySelector('.st-inbox');
    if (first) first.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); // it is the last thing on the page: what it holds would open under the tab bar
    if (fresh.length) try { inbox = await ask('/api/messages', { read: fresh }, read(TOKEN)); draw(); } catch (error) { /* they stay new */ }
  }
  async function unlock() {
    const token = page.querySelector('.st-token input').value.trim();
    try {
      inbox = await ask('/api/messages', null, token);
      keep(TOKEN, token);
      inboxOpen = false;
      openInbox();
      page.querySelector('[data-set="inbox"]').focus({ preventScroll: true });
    } catch (error) {
      page.querySelector('.st-token [role="alert"]').textContent = error.code === 'private' ? 'That is not it.' : 'The server did not answer.';
    }
  }

  // ---------- the screen ----------
  const art = (phase, x, y) => 'background: url(scene/bg-' + phase + '.png) ' + x + 'px ' + y + 'px, ' + window.Themes.skies[phase][1]; // a piece of the painting, or its own sky until that is in
  function themeHTML() {
    const phase = document.documentElement.dataset.phase;
    const on = document.documentElement.dataset.theme;
    const how = SHADES.find((s) => s[0] === ctx.state.shade) || SHADES[2];
    return '<h2>Theme</h2><div class="daybs" role="group" aria-label="Light or dark">' + SHADES.map((s) => '<button class="dayb" data-set="shade" data-v="' + s[0] + '" aria-pressed="' + (s === how) + '"' + (s[0] ? '' : ' aria-label="System, as this phone is"') + '>' + s[1] + '</button>').join('') + '</div>'
      + '<div class="st-themes" role="group" aria-label="Theme">' + window.Themes.list.map((t) => {
      const all = window.Themes.tokens(t.id, phase, document.documentElement.dataset.shade);
      return '<button data-set="theme" data-v="' + t.id + '" aria-pressed="' + (t.id === on) + '"><span class="st-pic"><span class="st-mini" aria-hidden="true" style="--k: 1; ' + Object.keys(all).map((name) => name + ': ' + all[name]).join('; ') + '">'
        + '<i class="st-lake" style="' + art(phase, -58, -62) + '"></i><span class="st-row">' + ctx.sprite('fish_bluegill', 1) + '<i></i></span><span class="st-row">' + ctx.sprite('fish_bluegill', 1) + '<i class="on"></i></span><i class="st-go"></i></span></span>'
        + '<span class="st-name">' + (t.id === on ? ctx.sprite('btn_check', 1) : '') + t.name + '</span></button>';
    }).join('') + '</div>';
  }
  function skyHTML() {
    const on = window.Themes.phases.includes(ctx.state.sky) ? ctx.state.sky : '';
    return '<h2>Sky</h2><div class="st-skies" role="group" aria-label="Sky">' + SKIES.map((s) => '<button data-set="sky" data-v="' + s[0] + '" aria-pressed="' + (s[0] === on) + '"' + (s[0] ? '' : ' aria-label="Follow the clock"') + '>'
      + (s[0] ? '<i style="' + art(s[0], -138, s[2]) + '"></i>' : '<i class="st-five">' + window.Themes.phases.map((p) => '<b style="background: ' + window.Themes.skies[p][1] + '"></b>').join('') + '</i>') + '<span>' + s[1] + '</span></button>').join('') + '</div>';
  }
  const choice = (title, act, all, on) => '<h2>' + title + '</h2><div class="daybs" role="group" aria-label="' + title + '">'
    + all.map((v, i) => '<button class="dayb" data-act="' + act + '" data-i="' + v[0] + '" aria-pressed="' + (v[0] === on) + '"' + (v[2] ? ' aria-label="' + v[2] + '"' : '') + '>' + v[1] + '</button>').join('') + '</div>';
  function versesHTML() {
    if (!page.pair) page.pair = window.VersionPick.common(); // for as long as the screen is up
    return '<h2>Standard version</h2>' + window.VersionPick.html({ key: 'std', name: 'Standard version', pair: page.pair, current: ctx.state.translation, attr: (v) => 'data-act="std" data-i="' + v + '"', group: 'daybs', button: 'dayb' }) + choice('Review day', 'rday', DAYS.map((d, i) => [i, d[0], 'Review on ' + d]), ctx.state.reviewDay)
      + choice('Each verse on a new line', 'lines', [[0, 'Off'], [1, 'On']], ctx.state.lines ? 1 : 0);
  }

  let gone = null;         // the waiting message just removed, while it can be put back
  function helpHTML() {
    const list = waiting();
    return '<h2>Help</h2><button class="st-line" data-set="write"><span>Send a message</span>' + (((read(DRAFT) || {}).text || '').trim() ? '<small>Draft</small>' : '') + ctx.sprite('btn_next', 1) + '</button>'
      + (list.length ? '<p class="st-quiet">Kept here. ' + whyKept() + '</p>' : '')
      + (list.length || gone ? '<ul class="st-kept">' + list.map((m) => '<li><p class="st-words">' + esc(m.text) + '</p><div class="st-two"><button class="undo" data-set="copy" data-v="' + esc(m.id) + '">Copy</button><button class="undo" data-set="remove" data-v="' + esc(m.id) + '">Remove</button></div></li>').join('')
        + (gone ? '<li class="st-gone"><p>Removed</p><button class="undo" data-set="putback">Undo</button></li>' : '') + '</ul>' : '');
  }
  // The meter nearest its limit, of those that count calls (the others have a unit of their own).
  function apiHTML() {
    if (window.Account.isFriend()) return ''; // the owner's to watch, like the inbox
    const all = ((window.USAGE && window.USAGE.providers) || []).flatMap((p) => p.meters).filter((m) => !m.unit && m.limit);
    const m = all.sort((a, b) => b.used / b.limit - a.used / a.limit)[0];
    const part = m ? m.used / m.limit : 0;
    return '<h2>API calls</h2><a class="st-line" href="#usage"><span>' + (m ? num(m.used) + ' of ' + num(m.limit) + ' ' + esc(m.label) : 'Not counted yet') + (part >= CLOSE ? '<b class="st-close">' + (part >= AT ? 'At the limit' : 'Getting close') + '</b>' : '') + '</span>'
      + (window.USAGE_LIVE ? '' : '<span class="tag">sample</span>') + ctx.sprite('btn_next', 1) + '</a>';
  }
  function inboxHTML() {
    if (!inbox || window.Account.isFriend()) return '';
    const list = inbox.messages || [];
    const count = list.filter((m) => !m.read).length;
    const line = '<h2>Inbox</h2><button class="st-line" data-set="inbox" aria-expanded="' + inboxOpen + '"><span>' + (inbox.locked ? 'Locked' : count ? count + ' new' : list.length ? num(list.length) + (list.length === 1 ? ' message' : ' messages') : 'Empty') + '</span>' + ctx.sprite('btn_next', 1) + '</button>';
    if (!inboxOpen) return line;
    if (inbox.locked) return line + '<form class="st-token"><label>Creator token<input type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></label><button class="act frame lip">Open</button><p role="alert"></p></form>';
    const shown = inboxAll ? list : list.slice(0, INBOX_FIRST);
    return line + '<ul class="st-mail">' + shown.map((m) => '<li><p class="st-from"><b>' + esc(m.kind[0].toUpperCase() + m.kind.slice(1)) + '</b>' + (fresh.includes(m.number) || !m.read ? '<b class="st-new">New</b>' : '') + '<span>' + esc(when(m.at)) + '</span></p><p class="st-words">' + esc(m.text) + '</p>'
      + (Object.keys(m.facts).length ? '<p class="st-quiet">' + esc(Object.values(m.facts).join(', ')) + '</p>' : '') + '</li>').join('') + '</ul>'
      + (shown.length < list.length ? '<button class="act frame lip" data-set="all">Show all ' + num(list.length) + '</button>' : '');
  }

  const PARTS = [['st-account', () => window.Account.html(ctx.sprite)], ['st-look', themeHTML], ['st-sky', skyHTML], ['st-verses', versesHTML], ['prog', () => ctx.progress()], ['st-help', helpHTML], ['st-api', apiHTML], ['st-inbox', inboxHTML]];
  function draw() {
    if (!page || !page.isConnected) return;
    PARTS.forEach((part) => {
      const el = page.querySelector('.' + part[0]);
      const html = part[1]();
      if (part[0] === 'prog') { // app.js also redraws this one by itself, so what counts is what is there now
        const t = document.createElement('template');
        t.innerHTML = html;
        if (t.innerHTML === el.innerHTML) return;
      } else if (el.html === html) return;
      const at = el.contains(document.activeElement) && document.activeElement.dataset;
      const typed = el.querySelector('.st-token input');
      el.html = html;
      el.innerHTML = html;
      el.hidden = !html;
      window.PX.hydrate(el);
      if (typed && el.querySelector('.st-token input')) el.querySelector('.st-token input').value = typed.value;
      const same = at && at.set && (el.querySelector('[data-set="' + at.set + '"]' + (at.v === undefined ? '' : '[data-v="' + at.v + '"]')) || el.querySelector('[data-set]'));
      if (same) same.focus({ preventScroll: true });
    });
  }

  function onPage(e) {
    const el = e.target.closest('[data-set]');
    if (!el) return;
    const what = el.dataset.set;
    if (window.Account.press(el)) return;
    if (what === 'theme' || what === 'shade' || what === 'sky') {
      if (el.dataset.v) ctx.state[what] = el.dataset.v; else delete ctx.state[what]; // nothing kept: as the phone is, or as the clock is
      ctx.save();
      ctx.rerender();
      ctx.say(what === 'shade' ? (el.dataset.v ? el.textContent + ' colors' : 'Light or dark as this phone is') : el.dataset.v ? el.textContent + ' ' + what : 'The sky follows the clock');
    } else if (what === 'write') { gone = null; open(el); }
    else if (what === 'copy') copyOne(el);
    else if (what === 'remove') {
      gone = waiting().find((m) => m.id === el.dataset.v) || null;
      keep(OUTBOX, waiting().filter((m) => m.id !== el.dataset.v));
      draw();
      page.querySelector('[data-set="putback"]').focus({ preventScroll: true });
      ctx.say('Removed');
    } else if (what === 'putback') {
      if (keep(OUTBOX, waiting().concat(gone))) gone = null;
      draw();
      send();
    } else if (what === 'inbox') openInbox();
    else if (what === 'all') { inboxAll = true; draw(); }
  }

  function render(host, handed) {
    ctx = handed;
    if (!page || page.parentNode !== host) {
      page = document.createElement('div');
      page.className = 'page st-page';
      page.innerHTML = '<header class="phead"><a class="icon" href="#' + from + '" aria-label="Back to ' + TABS[from] + '">' + ctx.sprite('btn_back', 2) + '</a><h1 class="title">Settings</h1></header>'
        + PARTS.map((part) => '<section class="st-set frame ' + part[0] + '"></section>').join('');
      host.replaceChildren(page);
      page.addEventListener('click', onPage);
      page.addEventListener('submit', (e) => { e.preventDefault(); unlock(); });
      gone = null;
      inboxOpen = inboxAll = false;
      loadInbox();
    }
    draw();
  }

  // ---------- which tab he was on, and when to try again ----------
  function tab() { const at = location.hash.slice(1) || 'today'; if (TABS[at]) from = at; }
  tab();
  window.addEventListener('hashchange', tab, true);
  ['stillwaters:live', 'stillwaters:server', 'online'].forEach((name) => window.addEventListener(name, () => { send(); if (page && page.isConnected && !inbox) loadInbox(); }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) send(); });
  window.addEventListener('stillwaters:account', draw);

  window.SettingsView = { render: render, send: send };
})();
