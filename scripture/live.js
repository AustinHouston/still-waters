// live.js — what depends on where the page is served from: the offline copy, and real usage numbers, when the page is served by server/app.py (on the Mac now, on the Pi later).
// Anywhere else there is no /api, the request fails, and the sample numbers from usage.js stay as they are.
// Verse text is store.js's job, and it makes the request, since it wants the same answer. The numbers are read at load and again each time the usage screen is opened.
(function () {
  'use strict';

  function usage() {
    window.VerseStore.usage().then((data) => {
      window.USAGE = data;
      window.USAGE_LIVE = true;
      window.dispatchEvent(new Event('stillwaters:live'));
    }).catch(() => {}); // no server: stay a mockup
  }

  usage();
  window.addEventListener('hashchange', () => { if (['#settings', '#usage', '#friends'].includes(location.hash)) usage(); });

  // The two typefaces are the app's own files (fonts/, named in app.css) and do not hold up the first drawing, so they may land after
  // the app has measured its text. It measures again on a resize.
  if (document.fonts) {
    document.fonts.addEventListener('loadingdone', () => window.dispatchEvent(new Event('resize')));
    document.fonts.load('1em "Gentium Book Plus"').catch(() => {}); // the verse face is first needed in practice: fetched now, it is there by then, offline too
  }

  // The offline copy (sw.js). Browsers allow it only on https and on this machine; inside someone else's frame it has no business.
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if ('serviceWorker' in navigator && window.top === window && (location.protocol === 'https:' || local)) {
    let served = !!navigator.serviceWorker.controller; // whether this page came from a version kept here: the first one ever to take over changes nothing
    const busy = () => window.Persist.isBusy();
    let changed = false;
    const reload = () => { if (changed && !busy()) location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', () => { changed = served; served = true; reload(); });
    navigator.serviceWorker.register('sw.js').then((r) => {
      const change = () => { if (r.waiting && r.active && !busy()) r.waiting.postMessage('go'); }; // the page is loaded again once it has taken over
      r.addEventListener('updatefound', () => r.installing.addEventListener('statechange', change));
      change();
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        reload();
        change();
        r.update().catch(() => {}); // an iPhone keeps the app in memory for days: look for a newer one each time it comes to the front
      });
    }).catch(() => {}); // no offline copy, nothing lost
  }
})();
