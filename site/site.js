// The top of the page is the app's own lake (scripture/scene-view.js), at the visitor's time of day until another is picked.
(function () {
  'use strict';

  const FISH = [['golden_trout', 'Golden trout'], ['muskellunge', 'Muskellunge'], ['brook_trout', 'Brook trout'], ['bluegill', 'Bluegill'], ['northern_pike', 'Northern pike'], ['rainbow_trout', 'Rainbow trout'],
    ['largemouth_bass', 'Largemouth bass'], ['walleye', 'Walleye'], ['yellow_perch', 'Yellow perch'], ['sockeye_salmon', 'Sockeye salmon'], ['channel_catfish', 'Channel catfish'], ['dolly_varden', 'Dolly Varden'],
    ['arctic_grayling', 'Arctic grayling'], ['pumpkinseed', 'Pumpkinseed'], ['paddlefish', 'Paddlefish'], ['candy_darter', 'Candy darter'], ['smallmouth_bass', 'Smallmouth bass'], ['lake_sturgeon', 'Lake sturgeon']];
  const ART = 200; // columns of the picture that are always in view
  const root = document.documentElement;
  const canvas = document.querySelector('.scene canvas');
  const line = document.querySelector('.line');
  const hours = document.querySelectorAll('.hours button');
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  document.querySelector('.fish').innerHTML = FISH.map((f) => '<li><img src="site/fish/' + f[0] + '.png" alt="">' + f[1] + '</li>').join('');
  document.querySelectorAll('.fish img').forEach((img) => { img.decode().then(() => { img.style.width = img.naturalWidth * 2 + 'px'; }, () => {}); });

  function paint() {
    const phase = root.dataset.phase;
    if (!window.SceneView.loaded(phase)) { window.SceneView.want(phase); return; } // it says so with an event
    window.SceneView.draw(canvas, { phase: phase, now: Date.now(), reduced: still.matches, pose: 'idle', lit: ['golden', 'dusk', 'night'].includes(phase), fish: [], held: null });
  }
  function fit() {
    const k = Math.max(2, Math.ceil(root.clientWidth / ART));
    root.style.setProperty('--k', k);
    // The line goes on where the float sits in the picture, down to the fish at the foot of the page.
    const float = window.SCENE_DATA.place.bobber[0] + 1 - (window.SCENE_DATA.w - ART) / 2;
    const main = document.querySelector('main').getBoundingClientRect();
    const up = root.clientWidth < 1100 ? 0 : 13 * k; // it starts at the float, in the picture
    const fish = document.querySelector('.catch').getBoundingClientRect();
    root.style.setProperty('--linex', Math.round(root.clientWidth / 2 + (float - ART / 2) * k) + 'px');
    line.style.height = fish.top + 6 - main.top + up + 'px';
    // It passes behind pictures, and leaves words alone: those under the pictures, and any line of text long enough to reach it.
    const words = Array.from(document.querySelectorAll('.steps li, .places li'), (li) => [li.querySelector('img').getBoundingClientRect().bottom, li.getBoundingClientRect().bottom]);
    const x = root.clientWidth / 2 + (float - ART / 2) * k;
    document.querySelectorAll('main h2, main section > p').forEach((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      Array.from(text.getClientRects()).filter((r) => r.right > x - 8).forEach((r) => words.push([r.top, r.bottom - 8]));
    });
    words.sort((a, b) => a[0] - b[0]);
    const rows = words.filter((r, i) => !i || r[0] !== words[i - 1][0]).map((r) => r.map((y, i) => y - main.top + up + (i ? 10 : 2) + 'px'));
    line.style.setProperty('--gaps', 'linear-gradient(' + rows.map((r) => '#000 0 ' + r[0] + ', transparent 0 ' + r[1]).join(', ') + ', #000 0)');
    paint();
  }
  function choose(phase) {
    root.dataset.phase = phase;
    hours.forEach((b) => b.setAttribute('aria-pressed', b.dataset.to === phase));
    paint();
  }
  hours.forEach((b) => b.addEventListener('click', () => choose(b.dataset.to)));
  window.addEventListener('stillwaters:scene', paint);
  new ResizeObserver(fit).observe(document.body);
  choose(root.dataset.phase);
  fit();
  setInterval(() => { if (!document.hidden) paint(); }, 300);
})();
