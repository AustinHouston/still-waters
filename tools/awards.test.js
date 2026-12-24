// node awards.test.js <scripture folder>: builds records and proves each rule turns on exactly when it should.
const fs = require('fs'), path = require('path'), assert = require('assert');
const DIR = process.argv[2];
global.window = {};
for (const f of ['books.js', 'fish-1.js', 'fish-2.js', 'fish-3.js', 'fish-4.js', 'fish-5.js', 'fish-6.js', 'rarity.js', 'awards.js']) (0, eval)(fs.readFileSync(path.join(DIR, f), 'utf8'));
const A = window.Awards, FISH = window.FISH.map((f) => f.id);
const wanted = Object.keys(A.prizes);
assert.equal(wanted.length, 77); assert.equal(A.list.length, 77);
assert.deepEqual(A.list.map((a) => a.prize).sort(), wanted.slice().sort());
assert.deepEqual(Object.keys(A.prizes).sort(), wanted.slice().sort());
assert.equal(new Set(A.list.map((a) => a.id)).size, 77);
assert.deepEqual(['wear', 'room', 'place'].map((kind) => wanted.filter((id) => A.prizes[id].kind === kind).length), [35, 36, 6]);
wanted.forEach((id) => assert.equal(A.prizes[id].kind === 'place', /^place_/.test(id), id));
wanted.filter((id) => /^(hat|coat|neck|legs|boots|rod)_/.test(id)).forEach((id) => { assert.equal(A.prizes[id].kind, 'wear'); assert.equal(A.prizes[id].slot, id.split('_')[0]); });
assert(A.list.every((a) => A.groups.some((g) => g.id === a.group) && a.level >= 1 && a.level <= 5 && !/[<>]/.test(a.text)));

const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const parse = (s) => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
const plus = (s, n) => { const d = parse(s); return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
// A record: r.v('ROM.8.1-4', { days: 5, text, tier, fish }) puts a verse on that many days; r.day(key, met) marks days.
function rec(today = '2026-06-10') {
  const verses = {}, text = {}, tier = {}, lengths = {};
  const state = { translation: 'esv', versions: {}, weeks: {}, days: {}, fish: {}, wall: [] };
  const r = { state, lengths, today };
  r.v = (id, o = {}) => {
    const [book, chapter, range] = id.split('.'); const [a, b] = range.split('-').map(Number);
    verses[id] = { id, ref: id, book, chapter: +chapter, first: a, last: b || a };
    text[id] = o.text || ''; tier[id] = o.tier || 'common'; if (o.fish) state.fish[id] = o.fish;
    for (let i = 0; i < (o.days === undefined ? 5 : o.days); i++) { const k = plus('2026-05-04', i); (state.days[k] || (state.days[k] = { got: [], met: false })).got.push(id); } // Mondays on, never met, no gap
    return r;
  };
  r.met = (key, n = 1, got = []) => { for (let i = 0; i < n; i++) state.days[plus(key, i)] = { got: got.slice(), met: true }; return r; };
  const met = (k) => !!(state.days[k] && state.days[k].met);
  const daysOf = (id) => Object.values(state.days).filter((d) => d.got.includes(id)).length;
  r.ctx = { state, today: () => r.today, verse: (id) => verses[id] || null, text: (id) => text[id] || '', tier: (id) => tier[id], daysOf, landed: (id) => daysOf(id) > 0, keeper: (id) => daysOf(id) >= 5,
    streak() { let k = r.today, n = 0; if (!met(k)) k = plus(k, -1); while (met(k)) { n++; k = plus(k, -1); } return n; },
    best() { let best = 0, run = 0, last = null; Object.keys(state.days).sort().forEach((k) => { if (!met(k)) return; run = last && plus(last, 1) === k ? run + 1 : 1; last = k; best = Math.max(best, run); }); return best; },
    chapterCount: (b, c) => lengths[b + '.' + c] || 0 };
  r.at = (id) => A.check(r.ctx)[id];
  return r;
}
const tested = new Set();
// short: a record one step from it. full: the same with the last step taken.
function step(id, short, full, have, need) {
  tested.add(id);
  const s = short(rec()), f = full(rec());
  const a = s.at(id), b = f.at(id);
  assert.equal(a.done, false, id + ' must not be done one step short'); assert.equal(b.done, true, id + ' must be done');
  if (have !== undefined) assert.deepEqual([a.have, a.need], [have, need], id + ' ' + JSON.stringify(a));
  assert(b.have === b.need);
  assert(!A.settle(s.ctx, '2026-06-10').includes(id)); assert(A.settle(f.ctx, '2026-06-10').includes(id)); assert.equal(f.state.awards[id], '2026-06-10');
}
const many = (r, ids, o) => { ids.forEach((id) => r.v(id, o)); return r; };
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1));
const D1 = { days: 1 }, D4 = { days: 4 };

step('first-verse', (r) => r.v('JHN.3.16', { days: 0 }), (r) => r.v('JHN.3.16', D1), 0, 1);
step('first-learned', (r) => r.v('JHN.3.16', D4), (r) => r.v('JHN.3.16'), 0, 1);
step('caught-10', (r) => many(r, range(9, (n) => 'ROM.8.' + n), D1), (r) => many(r, range(9, (n) => 'ROM.8.' + n), D1).v('ROM.9.1', D1), 9, 10);
step('caught-10', (r) => r.v('ROM.8.1-9', D1).v('ROM.8.3', D1), (r) => r.v('ROM.8.1-10', D1), 9, 10); // a passage counts each verse, an overlap once
step('learned-25', (r) => r.v('ROM.8.1-24').v('ROM.8.30', D4), (r) => r.v('ROM.8.1-24').v('ROM.8.30'), 24, 25);
step('learned-100', (r) => r.v('PSA.119.1-99'), (r) => r.v('PSA.119.1-100'), 99, 100);
const weeks = (r, keys) => { r.v('ROM.8.1', { days: 0 }); keys.forEach((k) => { r.state.weeks[k] = ['ROM.8.1']; }); return r; }; // 2026-06-10 is a Wednesday, its week starts June 7
step('learned-10', (r) => r.v('ROM.8.1-9').v('ROM.8.30', D4), (r) => r.v('ROM.8.1-9').v('ROM.8.30'), 9, 10);
step('learned-50', (r) => r.v('PSA.119.1-49'), (r) => r.v('PSA.119.1-50'), 49, 50);
const heart = (n) => (r) => { r.state.byHeart = {}; range(n, (i) => { r.v('ROM.8.' + i, D1); r.state.byHeart['ROM.8.' + i] = '2026-06-0' + (i % 9 + 1); }); return r; };
step('by-heart', (r) => r.v('ROM.8.1'), heart(1), 0, 1);
step('by-heart-20', heart(19), heart(20), 19, 20);
{ const r = heart(1)(rec('2026-06-01')); assert.equal(r.at('by-heart').have, 0); r.today = '2026-06-02'; assert(r.at('by-heart').done); } // the day counts, for replay
step('plan-ahead', (r) => { weeks(r, ['2026-06-07', '2026-06-21']); r.v('ROM.8.2', { days: 0 }); r.state.weeks['2026-06-14'] = ['ROM.8.1', 'ROM.8.2', 'gone']; return r; }, (r) => { many(r, ['ROM.8.1', 'ROM.8.2', 'ROM.8.3'], { days: 0 }); r.state.weeks['2026-06-14'] = ['ROM.8.1', 'ROM.8.2', 'ROM.8.3']; return r; }, 2, 3);
step('small-fry', (r) => r.v('1TH.5.16', { text: 'one two three four five six' }), (r) => r.v('1TH.5.16', { text: 'one two — three four five.' }), 0, 1);
assert(!rec().v('1TH.5.16', { text: '' }).at('small-fry').done); assert(!rec().v('1TH.5.16-17', { text: 'two words' }).at('small-fry').done);
step('versions', (r) => { many(r, ['ROM.1.1', 'ROM.1.2', 'ROM.1.3'], D1); r.state.versions = { 'ROM.1.2': 'nlt' }; return r; }, (r) => { many(r, ['ROM.1.1', 'ROM.1.2', 'ROM.1.3'], D1); r.state.versions = { 'ROM.1.2': 'nlt', 'ROM.1.3': 'nasb' }; return r; }, 2, 3);

const say = (n, t) => (r) => many(r, range(n, (i) => 'ISA.40.' + i), { text: t });
for (const [id, n, yes, no] of [['word-fish', 1, ['a great fish', 'fishers of men', 'cast the net', 'two fishes', 'Fishermen came'], ['selfish', 'network', 'finish']], ['word-flower', 1, ['the flower fades', 'lilies of the field', 'a lily', 'it blossoms? no: a blossom'], ['flowered', 'deflower']], ['word-bread', 3, ['daily bread', 'five loaves', 'a loaf'], ['breadth', 'loafer']],
  ['word-rest', 3, ['I will give you rest', 'He rested', 'resting'], ['the rest-less'.replace('-', ''), 'forest', 'restore', 'arrest', 'wrest']], ['word-snow', 2, ['white as snow', 'hoarfrost', 'Ice?', 'frost'], ['voice', 'price', 'icon']], ['word-star', 3, ['the stars', 'a star'], ['start', 'starve', 'mustard']],
  ['word-peace', 3, ['Peace to you', 'the peacemakers', 'peaceable'], ['piece', 'appeased']],
  ['word-sheep', 3, ['the lambs', 'my shepherd', 'Sheep.'], ['lambent', 'sheepish']], ['word-storm', 3, ['a whirlwind', 'it rained: no, rain', 'stormy', 'the winds'], ['window', 'train', 'winding', 'brainstorm']],
  ['word-light', 5, ['light’s', 'lights', 'Light'], ['lightning', 'delight', 'slightly', 'enlighten']], ['word-water', 5, ['waters', 'water', 'watered'], ['underwater', 'waterproof']],
  ['word-joy', 5, ['Rejoice always', 'joyful', 'rejoicing', 'joy'], ['enjoy', 'joyride']], ['word-love', 10, ['Love', 'loves', 'loved', 'loveth', 'loving', 'love’s'], ['beloved', 'lovely', 'glove', 'cloven']]]) {
  yes.forEach((t) => { assert(say(n, t)(rec()).at(id).done, id + ': ' + t); step(id, say(n - 1, t), say(n, t), n - 1, n); });
  no.forEach((t) => assert.equal(say(n, t)(rec()).at(id).have, 0, id + ': ' + t));
  assert.equal(say(n, '')(rec()).at(id).have, 0);
}
{ // verses, not occurrences; a passage once; and not twice for a verse that is in both
  assert.equal(rec().v('1JN.4.7', { text: 'love love love' }).at('word-love').have, 1);
  assert.equal(rec().v('1JN.4.7-12', { text: 'love, and love again' }).at('word-love').have, 1);
  assert.equal(rec().v('1JN.4.7-12', { text: 'love' }).v('1JN.4.8', { text: 'love' }).v('1JN.4.9', { text: 'love' }).at('word-love').have, 2);
  assert.equal(rec().v('1JN.4.7', { text: 'love', days: 4 }).at('word-love').have, 0);
}
step('old-new', (r) => many(r, ['GEN.1.1', 'MAL.1.1'], D1), (r) => many(r, ['MAL.1.1', 'MAT.1.1'], D1), 1, 2);
step('jonah', (r) => r.v('JON.1.17', D4), (r) => r.v('JON.1.17'), 0, 1);
step('ends', (r) => r.v('GEN.1.1').v('REV.1.1', D4), (r) => r.v('GEN.1.1').v('REV.1.1'), 1, 2);
const each = (id, books) => step(id, (r) => many(r, books.slice(1).map((b) => b + '.1.1')).v('ACT.1.1'), (r) => many(r, books.map((b) => b + '.1.1')), books.length - 1, books.length);
each('gospels', ['MAT', 'MRK', 'LUK', 'JHN']);
each('wisdom', ['JOB', 'PSA', 'PRO', 'ECC', 'SNG']);
each('paul', ['ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM']);
each('twelve', ['HOS', 'JOL', 'AMO', 'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL']);
assert.equal(rec().v('HEB.11.1').at('paul').have, 0);
step('kinds', (r) => many(r, ['LEV.1.1', 'EST.1.1', 'PRO.1.1', 'DAN.1.1', 'LUK.1.1', 'REV.1.1']), (r) => many(r, ['LEV.1.1', 'EST.1.1', 'PRO.1.1', 'DAN.1.1', 'LUK.1.1', 'HEB.1.1']), 5, 6);
const B = window.BOOKS.map((b) => b.id + '.1.1');
step('books-25', (r) => many(r, B.slice(0, 24)), (r) => many(r, B.slice(0, 25)), 24, 25);
step('books-66', (r) => many(r, B.slice(0, 65)), (r) => many(r, B), 65, 66);

step('peter', (r) => r.v('1PE.1.1').v('2PE.1.1', D4), (r) => r.v('1PE.1.1').v('2PE.1.1'), 1, 2);
step('books-10', (r) => many(r, B.slice(0, 9)).v('GEN.2.1'), (r) => many(r, B.slice(0, 10)), 9, 10);
each('one-chapter', ['OBA', 'PHM', '2JN', '3JN', 'JUD']);
const four = (r, last) => { ['MAT', 'MRK', 'LUK'].forEach((b) => r.v(b + '.5.1-14')); return r.v('JHN.5.1-' + last); };
step('gospels-12', (r) => four(r, 11), (r) => four(r, 12), 47, 48); // more of one does not make up for another

step('runner', (r) => r.v('1CO.9.24').v('1CO.9.25', D4).v('1CO.9.26'), (r) => r.v('1CO.9.24-25'), 1, 2);
step('good-shepherd', (r) => r.v('JHN.10.10-11').v('JHN.11.25'), (r) => r.v('JHN.10.10-11').v('JHN.10.14'), 2, 3);
const known = (r, key, n) => { r.lengths[key] = n; return r; };
step('psalm-23', (r) => known(r, 'PSA.23', 6).v('PSA.23.1-5').v('PSA.24.6'), (r) => known(r, 'PSA.23', 6).v('PSA.23.1-6'), 5, 6);
assert.deepEqual(rec().v('PSA.23.1-6').at('psalm-23'), { have: 0, need: 1, done: false });
step('baptist', (r) => many(r, ['MAT.3.1', 'MRK.1.1', 'LUK.3.1', 'JHN.3.1']), (r) => many(r, ['MAT.3.1', 'MRK.1.1', 'LUK.3.1', 'JHN.1.1']), 3, 4);
step('ascents', (r) => many(r, range(7, (n) => 'PSA.' + (119 + n) + '.1')).v('PSA.121.2').v('PSA.119.1').v('PSA.135.1'), (r) => many(r, range(8, (n) => 'PSA.' + (126 + n) + '.1')), 7, 8);
step('same-book', (r) => many(r, ['ROM.1.1', '1CO.1.1'], D1), (r) => many(r, ['ROM.1.1', 'ROM.9.1'], D1), 1, 2);
step('first-passage', (r) => many(r, ['ROM.1.1', 'ROM.1.2'], D1), (r) => r.v('ROM.1.1-2', D1), 0, 1);
const psalm = (r, k) => { r.lengths['PSA.23'] = k; return r; };
step('chapter', (r) => psalm(r, 6).v('PSA.23.1-3').v('PSA.23.3-4').v('PSA.23.6').v('PSA.23.5', D4), (r) => psalm(r, 6).v('PSA.23.1-3').v('PSA.23.3-5').v('PSA.23.6'), 5, 6);
assert.deepEqual(rec().v('PSA.23.1-6').at('chapter'), { have: 0, need: 1, done: false }); // its length is not known: not proven
step('sermon', (r) => r.v('MAT.5.1-5').v('MAT.7.1-4').v('MAT.8.1'), (r) => r.v('MAT.5.1-5').v('MAT.6.1-5'), 9, 10);
step('psalms-10', (r) => many(r, range(9, (n) => 'PSA.' + n + '.1')).v('PSA.9.2').v('PRO.1.1'), (r) => many(r, range(10, (n) => 'PSA.' + n + '.1')), 9, 10);
const jude = (r) => { r.lengths['JON.1'] = 3; r.lengths['JON.2'] = 2; r.lengths['JON.3'] = 2; r.lengths['JON.4'] = 2; return r; };
step('book', (r) => jude(r).v('JON.1.1-3').v('JON.2.1-2').v('JON.3.1-2').v('JON.4.1').v('JON.4.2', D4), (r) => jude(r).v('JON.1.1-3').v('JON.2.1-2').v('JON.3.1-2').v('JON.4.1-2'), 8, 9);
{ const r = jude(rec()).v('JON.1.1-3').v('JON.2.1').v('PSA.1.1'); const asked = []; const was = r.ctx.chapterCount; r.ctx.chapterCount = (b, c) => { asked.push(b + c); return was(b, c); }; A.check(r.ctx); assert.deepEqual(asked, ['JON1']); } // it asks no more than it must
{ const r = jude(rec()).v('JON.1.1-3').v('JON.2.1-2').v('JON.3.1-2').v('JON.4.1-2'); delete r.lengths['JON.3']; assert(!r.at('book').done); }
const J = [37, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50].map((n) => 'GEN.' + n + '.1');
step('joseph', (r) => many(r, J.slice(1)).v('GEN.38.1').v('GEN.36.1'), (r) => many(r, J), 12, 13);

step('first-day', (r) => r.v('ROM.1.1', D1), (r) => r.met('2026-06-09'), 0, 1);
for (const n of [3, 7, 30, 100, 365]) { const id = 'streak-' + n; step(id, (r) => r.met(plus(r.today, 1 - n + 1), n - 1), (r) => r.met(plus(r.today, 1 - n), n), n - 1, n); assert.equal(rec().met('2025-01-01', n - 1).at(id).have, 0); assert(rec().met('2024-01-01', n).at(id).done); }
const apart = (n) => (r) => { r.v('ROM.1.1', { days: 0 }); range(n, (i) => { r.state.days[plus('2025-06-01', 2 * i)] = { got: ['ROM.1.1'], met: false }; }); r.state.days['2025-05-01'] = { got: [], met: false }; return r; };
step('days-14', apart(13), apart(14), 13, 14);
step('days-200', apart(199), apart(200), 199, 200);
step('new-year', (r) => r.met('2025-12-31', 1, ['x']).met('2026-01-02', 1, ['x']), (r) => r.met('2026-01-01', 1, ['x']), 0, 1);
step('christmas', (r) => { r.v('ROM.1.1', D1); r.state.days['2025-12-24'] = r.state.days['2025-12-26'] = { got: ['ROM.1.1'], met: true }; return r; }, (r) => { r.v('ROM.1.1', D1); r.state.days['2025-12-25'] = { got: ['ROM.1.1'], met: false }; return r; }, 0, 1);
const gap = (n) => (r) => r.met('2026-03-01', 1, ['x']).met(plus('2026-03-01', n + 1), 1, ['x']);
step('back', gap(6), gap(7), 0, 1);
step('sundays', (r) => { range(9, (n) => r.met(plus('2026-01-04', 7 * n - 7))); return r.met('2026-01-05'); }, (r) => { range(10, (n) => r.met(plus('2026-01-04', 7 * n - 7))); return r; }, 9, 10);
step('winter', (r) => r.met('2025-11-20', 11).met('2025-12-01', 10).met('2026-02-20', 9).met('2026-03-01', 5), (r) => r.met('2025-12-01', 10).met('2026-02-19', 10), 19, 20);
step('month', (r) => { r.today = '2026-04-30'; return r.met('2026-04-01', 29); }, (r) => r.met('2026-04-01', 30), 29, 30);
assert.equal((() => { const r = rec('2026-04-20').met('2026-04-01', 12).met('2026-04-14', 5); return r.at('month').have; })(), 0); // a day was missed
assert(rec().met('2024-02-01', 29).at('month').done); assert(!rec().met('2024-02-01', 28).at('month').done);
step('seasons', (r) => r.met('2026-02-28').met('2026-05-31').met('2026-08-31').met('2025-12-01'), (r) => r.met('2025-12-01').met('2026-03-01').met('2026-06-01').met('2025-09-01'), 3, 4);

// lures: g1, g2 ... are his groups; tie(r, 'ROM.1.1', 'g1') ties one on
const LURES = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'white', 'brown'];
const box = (r, n) => { r.state.lures = range(n, (i) => ({ id: 'g' + i, lure: 'lure_' + LURES[i - 1], name: 'Group ' + i })); r.state.tied = {}; return r; };
const tie = (r, id, ...g) => { r.state.tied[id] = g; return r; };
step('lure', (r) => tie(tie(box(r, 2).v('ROM.1.1', { days: 0 }).v('ROM.1.2', D1), 'ROM.1.1', 'g1'), 'ROM.1.2', 'removed'), (r) => tie(box(r, 2).v('ROM.1.1', D1), 'ROM.1.1', 'g2'), 0, 1);
step('lure-5', (r) => { box(r, 2); range(4, (n) => tie(r.v('ROM.1.' + n), 'ROM.1.' + n, 'g1')); tie(r.v('ROM.1.5'), 'ROM.1.5', 'g2'); return tie(r.v('ROM.1.6', D4), 'ROM.1.6', 'g1'); }, (r) => { box(r, 2); range(5, (n) => tie(r.v('ROM.1.' + n), 'ROM.1.' + n, 'g2', 'g1')); return r; }, 4, 5);
step('lures-6', (r) => tie(tie(box(r, 7).v('ROM.1.1').v('ROM.1.2', D4), 'ROM.1.1', 'g1', 'g2', 'g3', 'g4', 'g5', 'g5'), 'ROM.1.2', 'g6'), (r) => tie(tie(box(r, 7).v('ROM.1.1').v('ROM.1.2'), 'ROM.1.1', 'g1', 'g2', 'g3', 'g4', 'g5'), 'ROM.1.2', 'g7'), 5, 6);
step('rare', (r) => r.v('ROM.1.1', { tier: 'rare', days: 0 }).v('ROM.1.2', D1), (r) => r.v('ROM.1.1', { tier: 'rare', days: 1 }), 0, 1);
step('legend', (r) => r.v('ROM.1.1', { tier: 'rare', days: 1 }), (r) => r.v('ROM.1.1', { tier: 'legend', days: 1 }), 0, 1);
const hang = (r, ids, o) => { many(r, ids, o); r.state.wall = ids.map((id) => ({ id })); return r; };
step('wall-3', (r) => { hang(r, ['ROM.1.1', 'ROM.1.2', 'ROM.1.3']); r.state.wall.pop(); r.state.wall.push({ id: 'gone' }); return r; }, (r) => hang(r, ['ROM.1.1', 'ROM.1.2', 'ROM.1.3']), 2, 3);
step('wall-10', (r) => hang(r, range(9, (n) => 'ROM.1.' + n)), (r) => hang(r, range(10, (n) => 'ROM.1.' + n)), 9, 10);
step('special-5', (r) => many(r, range(4, (n) => 'ROM.1.' + n), { tier: 'rare', days: 1 }).v('ROM.2.1', D1), (r) => many(r, range(4, (n) => 'ROM.1.' + n), { tier: 'rare', days: 1 }).v('ROM.2.1', { tier: 'legend', days: 1 }), 4, 5);
step('grown', (r) => r.v('ROM.1.1', { days: 29 }), (r) => r.v('ROM.1.1', { days: 30 }), 29, 30);
assert.equal(FISH.length, 153);
const net = (n) => (r) => { FISH.slice(0, n).forEach((f, i) => r.v('PSA.' + (i + 1) + '.1', { days: 1, fish: f })); return r.v('GEN.1.1', { days: 1, fish: FISH[0] }); };
step('species-40', net(39), net(40), 39, 40);
step('all-fish', net(152), net(153), 152, 153);
assert.deepEqual(A.list.map((a) => a.id).filter((id) => !tested.has(id)), []);

{ // earned stays earned; settle twice is nothing new; an empty record is nothing
  const r = rec().v('JHN.3.16', D1); const first = A.settle(r.ctx);
  assert(first.includes('first-verse')); assert.equal(r.state.awards['first-verse'], '2026-06-10'); assert.deepEqual(A.settle(r.ctx), []);
  r.state.days = {}; assert(r.at('first-verse').done); assert.deepEqual(A.settle(r.ctx), []); assert.deepEqual(A.owned(r.state), { hat_straw: 'first-verse' });
  const e = rec(); assert.deepEqual(A.settle(e.ctx), []); assert.equal(e.state.awards, undefined); assert(Object.values(A.check(e.ctx)).every((x) => !x.done && x.have === 0 && x.need > 0));
}
{ // a heavy year: 366 days, 12 landings a day, 400 passages of text
  const r = rec('2026-12-31'); const ids = range(400, (n) => 'PSA.' + (n % 150 + 1) + '.' + (Math.floor(n / 150) * 10 + 1) + '-' + (Math.floor(n / 150) * 10 + 6));
  ids.forEach((id) => r.v(id, { days: 0, text: 'and the light of the water is upon the mountains in the morning '.repeat(12) }));
  for (let i = 0; i < 366; i++) r.state.days[plus('2025-12-31', i)] = { got: range(12, (n) => ids[(i + n * 7) % 400]), met: true };
  const cnt = {}; Object.values(r.state.days).forEach((d) => d.got.forEach((g) => { cnt[g] = (cnt[g] || 0) + 1; })); r.ctx.keeper = (id) => cnt[id] >= 5; const b = r.ctx.best(), s = r.ctx.streak(); r.ctx.best = () => b; r.ctx.streak = () => s;
  const t = performance.now(); for (let i = 0; i < 20; i++) A.check(r.ctx); console.log('heavy year, one check:', ((performance.now() - t) / 20).toFixed(2), 'ms');
}
const by = {}; A.list.forEach((a) => { by[a.level] = (by[a.level] || 0) + 1; }); console.log('all 77 rules proven; levels', by, 'shown', A.list.filter((a) => a.shown).length);
{ // replay: each award has the day it was earned, the same day a daily settle would have given it
  const build = () => { const r = rec('2026-06-10'); for (let i = 0; i < 40; i++) r.state.days[plus('2026-05-02', i)] = { got: ['ROM.8.1', 'GEN.1.1-2', i > 20 ? 'JON.1.1' : 'MRK.1.1'], met: i !== 9 }; ['ROM.8.1', 'GEN.1.1-2', 'JON.1.1', 'MRK.1.1'].forEach((id) => r.v(id, { days: 0, text: 'love' })); r.state.lures = [{ id: 'g1' }]; r.state.tied = { 'ROM.8.1': ['g1'] }; return r; };
  const a = build(); const t = performance.now(); A.replay(a.ctx);
  const b = build(); const all = b.state.days; b.state.days = {};
  for (const k of Object.keys(all).sort()) { b.state.days[k] = all[k]; b.today = k; b.state.lures = k === '2026-06-10' ? a.state.lures : []; A.settle(b.ctx, k); }
  assert.deepEqual(a.state.awards, b.state.awards); assert.equal(a.state.awards['first-verse'], '2026-05-02'); assert.equal(a.state.awards['first-learned'], '2026-05-06'); assert.equal(a.state.awards['streak-30'], '2026-06-10'); assert.equal(a.state.awards.lure, '2026-06-10');
  assert.equal(Object.keys(a.state.days).length, 40); assert.equal(a.state.lures.length, 1);
  console.log('replay agrees with settling day by day:', Object.keys(a.state.awards).length, 'awards');
}
