// account.js — who is using the app, when server/app.py serves it: window.Account. Settings draws its part (html, press), and the sheet to sign in is here.
//
// The server keeps one record per person. Signing in brings that person's record to this phone; signing out saves it there first and then takes it off the phone.
// An invitation arrives as a link ending in #join=<code>: after the #, so that it is never sent to a server or kept in its log.
// Someone's first sign-in leaves stillwaters.welcome.v1 behind for app.js, which then clears the sample days once.
(function () {
  'use strict';

  const TIMEOUT_MS = 15000;
  const SPENT = 'stillwaters.welcome.v1';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let known = null;        // the server's answer: { person: { id, name, owner, record } or null, accounts, people }. null until there is one
  let invited = '';        // the code this visit came with
  let link = null;         // an invitation just made: { url, name }, name when it is for someone's new password
  let said = '';
  let busy = false;

  async function ask(path, body) {
    const stop = new AbortController();
    const limit = setTimeout(() => stop.abort(), TIMEOUT_MS);
    try {
      const response = await fetch('/api/' + path, Object.assign({ cache: 'no-store', signal: stop.signal }, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
      const answer = await response.json();
      if (response.ok && answer && (typeof answer.accounts === 'boolean' || typeof answer.code === 'string')) return answer;
      throw (answer && answer.error) || {};
    } catch (error) {
      throw typeof error.code === 'string' ? error : { code: 'offline', message: 'The server did not answer.' };
    } finally {
      clearTimeout(limit);
    }
  }
  function changed() { window.dispatchEvent(new Event('stillwaters:account')); }
  // An iPhone that puts the app on its Home Screen copies the sign-in there, but nothing the app itself kept. Then the server knows
  // who this is and the app does not, so it takes that person's record as if they had just signed in.
  const learn = () => ask('me').then(async (answer) => {
    known = answer;
    changed();
    if (answer.person && !invited && !window.Persist.status().who && await window.Persist.enter(answer.person)) location.reload();
  }, () => {}); // no server: known stays null

  // ---------- its part of Settings ----------
  function html(sprite) {
    if (!known) return '<h2>Sign in</h2><p class="st-quiet">' + (window.Persist.status().serverAt ? 'The server did not answer. Changes are kept on this phone and sent later.' : 'Everything is kept on this phone. Signing in starts once the app runs on your own server.') + '</p>';
    const row = (what, words, more) => '<button class="st-line" data-set="' + what + '"' + (more || '') + '><span>' + words + '</span>' + sprite('btn_next', 1) + '</button>';
    if (!known.person) return '<h2>Sign in</h2>' + row('signin', known.accounts ? 'Sign in' : 'Make your account') + '<p class="st-quiet">' + (known.accounts ? 'Your verses and fish are kept with your name.' : 'The first account is the owner’s. Friends join by invitation.') + '</p>';
    const others = known.people.filter((p) => p.id !== known.person.id);
    return '<h2>Signed in</h2><div class="ac-me"><b>' + esc(known.person.name) + '</b><button class="act frame lip" data-set="signout"' + (busy ? ' disabled' : '') + '>Sign out</button></div>'
      + (known.person.owner ? '<h2>Friends</h2>' + (others.length ? '<ul class="ac-people">' + others.map((p) => '<li><span>' + esc(p.name) + '</span><button class="undo" data-set="newpass" data-v="' + p.id + '" aria-label="New password for ' + esc(p.name) + '">New password</button></li>').join('') + '</ul>' : '')
        + '<button class="act frame lip ac-wide" data-set="invite"' + (busy ? ' disabled' : '') + '>Invite a friend</button>'
        + (link ? '<div class="ac-link"><p class="st-quiet">' + (link.name ? 'A link for ' + esc(link.name) + ' to choose a new password.' : 'A link for one friend.') + ' It works once, for 7 days.</p><p class="ac-url">' + esc(link.url) + '</p><button class="act frame lip ac-wide" data-set="share">' + (navigator.share ? 'Share' : 'Copy') + '</button></div>' : '') : '')
      + '<p class="ac-said" role="status">' + esc(said) + '</p>';
  }
  // A press on one of its buttons. Says whether it was one.
  function press(el) {
    const what = el.dataset.set;
    if (what === 'signin') open(el);
    else if (what === 'signout') signOut();
    else if (what === 'invite' || what === 'newpass') invite(what === 'newpass' ? Number(el.dataset.v) : null);
    else if (what === 'share') share();
    else return false;
    return true;
  }

  async function invite(person) {
    if (busy) return;
    busy = true;
    try {
      const answer = await ask('invite', { person: person });
      link = { url: location.origin + location.pathname + '#join=' + answer.code, name: person === null ? '' : known.people.find((p) => p.id === person).name };
      said = '';
    } catch (error) { said = error.message; }
    busy = false;
    changed();
  }
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'Still Waters', url: link.url });
      else { await navigator.clipboard.writeText(link.url); said = 'Copied'; }
    } catch (error) { if (error.name !== 'AbortError') said = 'Hold the link to copy it.'; }
    changed();
  }

  async function signOut() {
    if (busy) return;
    busy = true;
    said = 'Saving';
    changed();
    if (await window.Persist.leave(() => ask('sign-out', {}))) { location.replace(location.pathname); location.reload(); return; }
    busy = false;
    said = 'Still signed in: the server did not answer, and your last changes are only on this phone.';
    changed();
  }

  // ---------- the sheet ----------
  // At the top of the screen, so that the keyboard never covers it. A real form, so that the phone offers to keep the password and to fill it in.
  function open(opener) {
    const fresh = !!invited || !known.accounts;
    const sheet = document.createElement('dialog');
    sheet.className = 'ac-over';
    sheet.setAttribute('aria-label', fresh ? 'Make your account' : 'Sign in');
    sheet.innerHTML = '<form class="ac-sheet" method="dialog"><div class="st-head"><h2>' + (fresh ? 'Make your account' : 'Sign in') + '</h2><button type="button" class="icon" data-close aria-label="Close">' + '<img class="px" data-sprite="btn_close" data-scale="2" alt="">' + '</button></div>'
      + '<label>Name<input name="username" autocomplete="username" autocapitalize="words" spellcheck="false" maxlength="24" required></label>'
      + '<label>Password<input name="password" type="password" autocomplete="' + (fresh ? 'new-password' : 'current-password') + '" maxlength="200"' + (fresh ? ' minlength="8"' : '') + ' required>' + (fresh ? '<small>8 characters or more</small>' : '') + '</label>'
      + '<p class="ac-said" role="alert"></p><button class="go frame lip">' + (fresh ? 'Start' : 'Sign in') + '</button></form>';
    document.getElementById('app').appendChild(sheet);
    window.PX.hydrate(sheet);
    const form = sheet.firstChild;
    const button = form.querySelector('.go');
    sheet.addEventListener('close', () => { sheet.remove(); if (opener && opener.isConnected) opener.focus(); });
    sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      form.querySelector('[role="alert"]').textContent = '';
      try {
        const answer = await ask(fresh ? 'join' : 'sign-in', { name: form.elements.username.value, password: form.elements.password.value, code: invited });
        if (fresh && invited && !answer.person.record) try { localStorage.setItem(SPENT, '1'); } catch (error) { /* the sample stays until he clears it */ }
        await window.Persist.enter(answer.person);
        location.replace(location.pathname);
        location.reload(); // the address may differ only after the #, which loads nothing
      } catch (error) {
        form.querySelector('[role="alert"]').textContent = error.message || 'That did not work. Try again.';
        button.disabled = false;
      }
    });
    sheet.showModal();
    form.elements.username.focus();
  }

  // An invitation: kept out of the address at once, then the sheet opens as soon as the server has said it is there.
  function arrive() {
    const code = location.hash.match(/^#join=([\w-]+)$/);
    if (!code) return;
    invited = code[1];
    window.history.replaceState(window.history.state, '', '#settings');
    learn().then(() => { if (known) open(null); });
  }
  arrive();
  if (!invited) learn();
  window.addEventListener('hashchange', arrive, true);
  window.addEventListener('online', learn);

  window.Account = { html: html, press: press };
})();
