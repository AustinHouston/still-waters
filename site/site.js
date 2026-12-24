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
    const words = document.querySelector('.steps h3').getBoundingClientRect(); // it passes behind the phones, and leaves the words under them alone
    const foot = document.querySelector('.steps ol').getBoundingClientRect();
    line.style.setProperty('--gap', words.top - 12 - main.top + up + 'px');
    line.style.setProperty('--on', foot.bottom + 12 - main.top + up + 'px');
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
