// Sample numbers for the usage screen. Every number here is made up.
// window.USAGE is shaped like the answer the Pi's server will give at /api/usage, so the real thing is one fetch:
//   window.USAGE = await (await fetch('/api/usage')).json();
// versions, at the top, are the ids of every version that can be had, as in versions.js.
// Only the Pi calls the Bible services, so it can count every call. Per provider:
//   name      who serves the text
//   versions  the translations it serves to this app
//   lastCall  { time: ISO time, ok: did it succeed, code: the HTTP status }
//   meters    [{ key, label, used, limit (left out where the service names none), resets (ISO date, optional), unit (optional; calls when left out) }]
//   daily     calls per day for the last 30 days, oldest first; the last number is today
// Dates are worked out from today, so the sample stays believable on whatever day it is opened.
(function () {
  'use strict';

  const now = new Date();
  const day = (back) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const daily = (calls) => {
    const days = new Array(30).fill(0);
    Object.keys(calls).forEach((back) => { days[29 - back] = calls[back]; });
    return days;
  };
  const thisMonth = (days) => days.reduce((sum, n, i) => sum + (day(29 - i).getMonth() === now.getMonth() ? n : 0), 0);

  // A verse was added at 6:02 this morning (or, before then, a little while ago).
  const morning = day(0);
  morning.setHours(6, 2, 0, 0);
  const last = now > morning ? morning : new Date((now.getTime() + day(0).getTime()) / 2);
  const lastCall = { time: last.toISOString(), ok: true, code: 200 };

  // A verse is fetched in the version it is read in. 24 days ago every stored verse was fetched again,
  // which the 30-day rule asks for: that is the one tall day.
  const bible = daily({ 24: 102, 21: 2, 17: 6, 10: 6, 7: 2, 3: 6, 0: 2 });
  // The ESV API is only called when a verse is added.
  const esv = daily({ 24: 3, 21: 1, 17: 3, 10: 3, 7: 1, 3: 3, 0: 1 });

  // YouVersion's copies are good for an hour or a day, so they are asked for more often.
  const youversion = daily({ 9: 4, 8: 11, 7: 6, 6: 9, 5: 3, 4: 12, 3: 8, 2: 10, 1: 7, 0: 5 });

  window.USAGE = {
    versions: window.BIBLES.map((b) => b.id),
    providers: [
      {
        name: 'API.Bible',
        versions: ['NLT', 'NASB', 'KJV'],
        lastCall: lastCall,
        meters: [
          { key: 'month', label: 'this month', used: thisMonth(bible), limit: 5000, resets: ymd(new Date(now.getFullYear(), now.getMonth() + 1, 1)) },
          { key: 'age', label: 'oldest copy', used: 24, limit: 30, unit: 'days' },
          { key: 'bibles', label: 'Bibles', used: 3, limit: 3, unit: 'Bibles' },
        ],
        daily: bible,
      },
      {
        name: 'Crossway',
        versions: ['ESV'],
        lastCall: lastCall,
        meters: [
          { key: 'day', label: 'today', used: esv[29], limit: 5000 },
          { key: 'hour', label: 'this hour', used: last.getHours() === now.getHours() ? esv[29] : 0, limit: 1000 },
          { key: 'stored', label: 'stored', used: 51, limit: 500, unit: 'verses' },
        ],
        daily: esv,
      },
      {
        name: 'YouVersion',
        versions: ['NIV', 'NASB95', 'AMP', 'NIrV', 'BSB', 'WEB', 'ASV'],
        lastCall: lastCall,
        meters: [{ key: 'day', label: 'today', used: youversion[29] }],
        daily: youversion,
      },
    ],
  };
})();
