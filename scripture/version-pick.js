// version-pick.js — choosing a Bible version, the same way everywhere: window.VersionPick. The look is in version-pick.css.
//
// The two versions this person reads most stand as buttons; a third button opens a list of all there are.
//
// VersionPick.setup({ ids, versionOf, standard })   called once by app.js: what common() counts from
// VersionPick.common()      the ids of those two. A screen asks once as it opens and keeps the answer, so that no button moves under a finger
//                           when a choice changes the count.
// VersionPick.html({ key, name, pair, current, attr, group, button, lacks, disabled })   the three buttons
//   key       tells this control from the others on the page; it is also how the list finds its button again after a redraw
//   name      what the row is, for a screen reader
//   attr(v)   the attributes by which the page around it knows a press: v is a version's id, or 'more' for the third button
//   group, button   classes, where the page has a look of its own
//   lacks(v)  whether that version does not have the verse
// VersionPick.open({ key, current, onPick, lacks, find })   the list, at the button with that key (or at the one find() answers)
// VersionPick.close(), isOpen(), label(id), linkHTML(id)
// The list stands at the end of <body>, over a pane that takes any tap beside it, so that such a tap does nothing but close it.
(function () {
  'use strict';

  const GAP = 6;            // between the button and the list
  const WIDEST = 340;
  const FEW = 176;          // room for about three rows: with less than this on both sides of the button, the list takes the whole height

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const bible = (id) => window.BIBLES.find((b) => b.id === id);
  const label = (id) => (bible(id) || { label: String(id).toUpperCase() }).label;
  const available = () => window.VerseStore.available();
  const CHEVRON = '<i class="vp-chev" aria-hidden="true"></i>';

  // ---------- the two ----------
  let from = null;
  function common() {
    const can = available();
    const standard = from ? from.standard() : can[0];
    const count = {};
    if (from) from.ids().forEach((id) => { const v = from.versionOf(id); count[v] = (count[v] || 0) + 1; });
    const first = (v) => (v === standard ? 0 : 1);
    // The sort keeps the catalogue's order between equals. A version nobody reads counts as none, so the same order also fills the places left over.
    const two = can.slice().sort((a, b) => (count[b] || 0) - (count[a] || 0) || first(a) - first(b)).slice(0, 2);
    return can.filter((v) => two.includes(v));
  }

  // ---------- the buttons ----------
  function html(o) {
    const lacks = o.lacks || (() => false);
    const other = !o.pair.includes(o.current);
    const cls = (more) => [o.button, more].filter(Boolean).join(' ');
    const off = o.disabled ? ' disabled' : '';
    return '<div class="' + (o.group || 'seg trans') + ' vp" role="group" aria-label="' + esc(o.name) + '">'
      + o.pair.map((v) => '<button class="' + cls(lacks(v) && 'lacks') + '" ' + o.attr(v) + ' aria-pressed="' + (v === o.current) + '"' + (lacks(v) ? ' aria-label="' + label(v) + ', does not have this verse"' : '') + off + '>' + label(v) + '</button>').join('')
      + '<button class="' + cls('vp-more') + '" ' + o.attr('more') + ' data-vp="' + o.key + '" aria-label="Other versions" aria-haspopup="listbox" aria-expanded="' + (!!list && list.key === o.key) + '" aria-pressed="' + other + '"' + (other ? ' aria-description="' + label(o.current) + ' is chosen"' : '') + off + '>'
      + '<span>' + (other ? label(o.current) : 'Other') + CHEVRON + '</span></button></div>';
  }

  // The way to a version's owner, which its licence asks for wherever its words are shown. Nothing for the others.
  function linkHTML(id) {
    const link = (bible(id) || {}).link;
    return link ? '<a class="owner" href="' + link.href + '" target="_blank" rel="noopener">' + esc(link.text) + '</a>' : '';
  }

  // ---------- the list ----------
  let list = null;          // while open: { key, find, onPick, el, box }
  const anchor = (l) => (l.find ? l.find() : [...document.querySelectorAll('[data-vp="' + l.key + '"]')].find((b) => b.offsetParent)) || null; // looked up each time: the page may have drawn it anew
  const rows = () => [...list.box.children];

  function open(o) {
    if (list) close();
    const el = document.createElement('div');
    el.className = 'vp-over';
    el.innerHTML = '<div class="vp-list frame" role="listbox" aria-label="Versions">' + available().map((v) => {
      const lack = !!o.lacks && o.lacks(v);
      return '<button role="option" tabindex="-1" data-v="' + v + '" aria-selected="' + (v === o.current) + '"' + (lack ? ' class="lacks"' : '') + '><b>' + label(v) + '</b><span>' + esc(bible(v).name) + (lack ? '<span class="spoken">, does not have this verse</span>' : '') + '</span></button>';
    }).join('') + '</div>';
    list = { key: o.key, find: o.find, onPick: o.onPick, el: el, box: el.firstChild };
    document.body.appendChild(el);
    el.addEventListener('click', (e) => {
      const row = e.target.closest('[data-v]');
      if (row) close(false, row.dataset.v); else if (e.target === el) close();
    });
    place();
    const at = anchor(list);
    if (at) at.setAttribute('aria-expanded', 'true');
    const now = list.box.querySelector('[aria-selected="true"]') || list.box.firstChild;
    if (!now) return;
    list.box.scrollTop = now.offsetTop - (list.box.clientHeight - now.offsetHeight) / 2;
    now.focus({ preventScroll: true });
  }

  // Under the button, or over it where there is more room, and never past the edges that the phone keeps for itself (the padding of .vp-over).
  function place() {
    const at = anchor(list);
    if (!at) { close(true); return; }
    const b = at.getBoundingClientRect();
    const pad = getComputedStyle(list.el);
    const edge = (side) => parseFloat(pad['padding' + side]);
    const [top, bottom] = [edge('Top'), list.el.clientHeight - edge('Bottom')];
    const [left, right] = [edge('Left'), list.el.clientWidth - edge('Right')];
    const box = list.box;
    box.style.width = Math.min(WIDEST, right - left) + 'px';
    box.style.maxHeight = 'none';
    const tall = box.offsetHeight;
    const under = bottom - b.bottom - GAP;
    const over = b.top - GAP - top;
    const cramped = tall > Math.max(under, over) && Math.max(under, over) < FEW;
    const down = cramped || under >= tall || under >= over;
    const height = Math.floor(Math.min(tall, cramped ? bottom - top : down ? under : over));
    box.style.maxHeight = height + 'px';
    box.style.top = (cramped ? top : down ? b.bottom + GAP : b.top - GAP - height) + 'px';
    box.style.left = Math.max(left, Math.min((at.closest('.vp') || at).getBoundingClientRect().left, right - box.offsetWidth)) + 'px';
  }

  // quiet: the screen under it is going away, and looks after the keyboard's place itself.
  // version: the one chosen, if that is why.
  function close(quiet, version) {
    if (!list) return;
    const was = list;
    list.el.remove();
    list = null; // before onPick, since the page then draws its buttons again, and they say whether the list is open
    if (version) was.onPick(version);
    const at = anchor(was);
    if (!at) return;
    at.setAttribute('aria-expanded', 'false');
    if (quiet !== true) at.focus({ preventScroll: true });
  }

  // First in line for the keyboard while open, before the picker and the sheets, which answer Escape and Tab too.
  window.addEventListener('keydown', (e) => {
    if (!list) return;
    const all = rows();
    const at = all.indexOf(document.activeElement);
    const to = { ArrowDown: Math.min(at + 1, all.length - 1), ArrowUp: Math.max(at - 1, 0), Home: 0, End: all.length - 1 }[e.key];
    if (e.key === 'Escape' || e.key === 'Tab') close();
    else if (to !== undefined) { if (all[to]) all[to].focus(); }
    else { e.stopImmediatePropagation(); return; } // Enter and the space bar press the row, which is a button
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener('resize', () => { if (list) place(); });
  ['hashchange', 'popstate'].forEach((name) => window.addEventListener(name, () => close(true), true)); // the phone's Back

  window.VersionPick = { setup: (o) => { from = o; }, common: common, html: html, open: open, close: close, isOpen: () => !!list, label: label, linkHTML: linkHTML };
})();
