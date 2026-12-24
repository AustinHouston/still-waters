// exercises.js — what the four practice exercises need besides the screen: choices for a gap, the words that were said, and reading aloud.
// window.Exercises = { plain, choices, heard, read, hush, listen, canListen }
(function () {
  'use strict';

  const CHOICES = 4;
  const NEAR = 5;        // from this length on, one letter may differ: "path" is not "bath", but "commandment" is "commandments"
  const READ_RATE = 0.9; // a little slower than talking
  const LAST_WORDS_MS = 900; // after Stop, how long the last words may still take to arrive
  const REFUSED = ['not-allowed', 'service-not-allowed', 'audio-capture'];

  function plain(word) { return word.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}]/gu, ''); }

  // The right word and up to three others of the same verse, in an order that stays the same for a given gap.
  function choices(words, at) {
    const right = plain(words[at]);
    const others = Array.from(new Map(words.map((w, i) => [plain(w), i])).entries()).filter((e) => e[0] && e[0] !== right).map((e) => e[1]);
    const mix = (i) => ((i + 1) * 7919 + (at + 1) * 104729) % 1009;
    others.sort((a, b) => Math.abs(plain(words[a]).length - right.length) - Math.abs(plain(words[b]).length - right.length) || mix(a) - mix(b)); // near in length: harder to rule out
    return others.slice(0, CHOICES - 1).concat(at).sort((a, b) => mix(a) - mix(b));
  }

  function same(a, b) {
    if (a === b) return true;
    if (Math.min(a.length, b.length) < NEAR || Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
  }
  // Which words of the verse were said, in order: the longest run of matches that keeps the order of both.
  function heard(words, said) {
    const a = words.map(plain);
    const b = said.split(/\s+/).map(plain).filter(Boolean);
    const best = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = same(a[i], b[j]) ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
    const found = [];
    for (let i = 0, j = 0; i < a.length && j < b.length;) {
      if (same(a[i], b[j])) { found.push(i); i++; j++; } else if (best[i + 1][j] >= best[i][j + 1]) i++; else j++;
    }
    return found;
  }

  // Read the words aloud with the phone's own voice. onWord gets the index of the word being said, where the voice tells.
  let voice = null;
  function read(words, onWord, onEnd) {
    hush();
    const starts = [];
    words.reduce((at, w) => { starts.push(at); return at + w.length + 1; }, 0);
    const u = new SpeechSynthesisUtterance(words.join(' '));
    u.lang = 'en-US';
    u.rate = READ_RATE;
    u.onboundary = (e) => { if (voice === u && e.name !== 'sentence') onWord(starts.filter((s) => s <= e.charIndex).length - 1); };
    u.onend = u.onerror = () => { if (voice === u) { voice = null; onEnd(); } };
    voice = u;
    window.speechSynthesis.speak(u);
  }
  function hush() { voice = null; if (window.speechSynthesis) window.speechSynthesis.cancel(); }

  // Listen until the speaker stops or stop() is called. onSaid gets everything said so far, onEnd the reason: '' or the browser's error word.
  const Ear = window.SpeechRecognition || window.webkitSpeechRecognition;
  function listen(onSaid, onEnd) {
    const ear = new Ear();
    let why = '';
    let over = false;
    const end = () => { if (!over) { over = true; onEnd(why); } };
    ear.lang = 'en-US';
    ear.continuous = true;
    ear.interimResults = true;
    ear.onresult = (e) => { if (!over) onSaid(Array.from(e.results, (r) => r[0].transcript).join(' ')); };
    let begun = false;
    ear.onstart = ear.onaudiostart = () => { begun = true; };
    ear.onerror = (e) => { why = e.error; if (REFUSED.includes(why)) end(); }; // an iPhone may never say that it ended
    ear.onend = end;
    ear.start();
    return { stop() { if (!begun) { why = why || 'not-allowed'; ear.abort(); end(); return; } ear.stop(); setTimeout(() => { if (!over) { ear.abort(); end(); } }, LAST_WORDS_MS); }, drop() { over = true; ear.abort(); } };
  }

  window.Exercises = { plain, choices, heard, read, hush, listen, canListen: !!Ear, canRead: !!window.speechSynthesis };
})();
