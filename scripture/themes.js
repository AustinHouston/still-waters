// themes.js — the colours of the app: window.Themes.
//
// app.css draws everything through colour tokens on :root. A theme is two other sets of values for them, a dark one and a light one, and each
// has one for each time of day, because the painted lake above them follows the clock. The painting and the fish keep their own colours in every theme.
//
// Themes.list                      [{ id, name }], in the order they are offered
// Themes.shade(chosen)             'light' or 'dark': what was chosen, and for anything else what the phone is in now
// Themes.apply(themeId, phase, shade)   puts a theme on the page: the tokens, light or dark controls, and the bar above the page. An unknown id is Lake.
// Themes.tokens(themeId, phase, shade)  { '--ground': '#0a1028', ... } for a picture of a theme that is not on the page
// Themes.phases, Themes.skies      the five times of day, and four colours from each one's painting: high, middle and low sky, then water
// Themes.phaseAt(hour)             the time of day at an hour from 0 to 24
//
// Loaded in the page's head, so that the saved theme is there before anything is drawn. Every pair of colours that meets on screen is
// measured by settings-test.html: run it after changing a value here. Lake's dark values are the ones in app.css, which still draw a page without this file.
(function () {
  'use strict';

  const KEY = 'stillwaters.state.v1';
  const PHASES = ['dawn', 'day', 'golden', 'dusk', 'night'];
  const SKIES = {
    dawn: ['#8e9bb9', '#b9b9d0', '#ccc8d2', '#979db1'],
    day: ['#9dbfc4', '#bcd5d1', '#c6dad2', '#889d94'],
    golden: ['#b79a78', '#d8b77c', '#e5c190', '#8d7367'],
    dusk: ['#4d5477', '#89738e', '#b09099', '#586576'],
    night: ['#1c2247', '#262f56', '#36426e', '#262f4e'],
  };

  // The tokens that turn with the hour, in the order they stand in each line below.
  const TURNING = ['ground', 'panel', 'line', 'fill', 'mist', 'ghost', 'rim', 'w4', 'w5'];
  // What stays put through the day in every theme, unless its own "same" says otherwise. mark-ink is the text on every bright fill: accent, foam, gold, brass, good and warn.
  const SAME = {
    dark: { text: '#f4f4f4', 'mark-ink': '#2a2236', paper: '#f2e8c9', shade: '#c9ad74', accent: '#ffcd75', 'accent-edge': '#8b5a2b', 'accent-lip': '#e39b4a', foam: '#8fd8ee', gold: '#ffd24a', brass: '#d69a4e', good: '#38b764', 'good-edge': '#1c5a33', 'good-lip': '#2a8f4d', warn: '#f2a23c', bad: '#f0707e' },
    light: { text: '#2a2236', 'mark-ink': '#fff8ea', paper: '#fffaf0', shade: '#b79c6b', accent: '#9c2a22', 'accent-edge': '#5f1613', 'accent-lip': '#741e19', foam: '#1f6480', gold: '#7d5a00', brass: '#8a4a1c', good: '#1f6b3c', 'good-edge': '#0f3d20', 'good-lip': '#154f2b', warn: '#8a4b00', bad: '#a3243c' },
  };
  const LIST = [
    { id: 'lake', name: 'Lake',
      dark: {
        same: {},
        dawn: '#1f2b56 #2b3868 #4a588f #4a588f #b9c1e6 #7a86b8 #6f7fb8 #38457c #2a3768',
        day: '#173f6e #164272 #3d7fb8 #2c6799 #b5d3ec #6794bf #4f8cc6 #25619a #1d4f85',
        golden: '#213750 #263f5c #4d6a88 #46627f #c5d0dc #778ea5 #5f82a6 #3f5668 #2f4660',
        dusk: '#191b3c #24264e #45437e #45437e #b0a8d4 #7570a7 #5d5aa0 #2d2c5c #22244c',
        night: '#0a1028 #151d42 #2e3a74 #2e3a74 #9aa5cf #5e6ba0 #4558a0 #0f183a #0c1330',
      },
      light: {
        same: { text: '#1c2740', accent: '#22508f', 'accent-edge': '#122f59', 'accent-lip': '#193d70', foam: '#13666f' },
        dawn: '#dee4f3 #ebeffb #a5adc4 #b7bed3 #454b5f #6c758f #d7dded #ccd3e7 #d5dbec',
        day: '#e0ebf9 #eff6ff #a4b4c8 #b6c5d8 #435263 #687b92 #d8e4f2 #cddbec #d6e3f2',
        golden: '#d9e4f2 #e7effa #9eaec2 #b0c0d2 #3f4e5f #63768d #d2ddeb #c6d4e5 #cfdceb',
        dusk: '#d7daea #e4e6f2 #9fa3ba #b1b4ca #424559 #696d88 #d1d3e4 #c6c9dd #ced1e3',
        night: '#d1d6e6 #dee2ee #99a0b7 #aab1c6 #3d4356 #626a85 #cbd0e0 #bfc6d9 #c9cee0',
      },
    },
    { id: 'pine', name: 'Pine',
      dark: {
        same: { text: '#f1f5ea', accent: '#c3dc6e', 'accent-edge': '#5d7434', 'accent-lip': '#98b34a', foam: '#93dcc6' },
        dawn: '#1d3121 #253d2a #476b4e #476b4e #b0c6b3 #6c8c72 #608967 #27402c #213825',
        day: '#253d2f #2c4a39 #416c53 #416c53 #bed7c7 #769b85 #629376 #2f4d3c #294434',
        golden: '#203627 #284330 #446b50 #446b50 #b6cebc #71947b #629070 #2b4633 #243d2c',
        dusk: '#062117 #0b2d21 #366652 #366652 #96b1a4 #547c6b #407761 #0e3023 #08281c',
        night: '#00140b #002014 #275642 #275642 #8aa497 #4b7260 #316750 #022216 #001b0f',
      },
      light: {
        same: { text: '#1d2a20', accent: '#3b6212', 'accent-edge': '#213a08', 'accent-lip': '#2b4a0c', foam: '#14655a' },
        dawn: '#dce8dd #e9f2ea #a1b3a4 #b3c3b6 #415144 #677c6b #d5e1d7 #c9d8cc #d2e0d4',
        day: '#e0eee5 #eef9f2 #a4b9ac #b6c9bd #43554a #688071 #d9e7de #cdded4 #d7e6dc',
        golden: '#dae7dd #e8f1ea #9fb2a4 #b2c3b6 #415145 #657b6a #d3e0d6 #c8d7cb #d1dfd4',
        dusk: '#d0dfd8 #deeae4 #94aba1 #a7bbb2 #384b43 #5b766a #c9d9d2 #bdd0c7 #c6d7cf',
        night: '#ccdbd4 #dae5e0 #91a79c #a4b7ae #35483f #587266 #c6d5cd #b9cbc2 #c3d3cb',
      },
    },
    { id: 'ember', name: 'Ember',
      dark: {
        same: { text: '#f8efe8', accent: '#ff9a62', 'accent-edge': '#8c4222', 'accent-lip': '#d86c37', foam: '#ecd3b0', gold: '#ffdc5e', brass: '#c9a16b' },
        dawn: '#32221b #402d24 #6e5245 #6e5245 #c5b3ab #92796d #906f60 #422f26 #3a2820',
        day: '#3a2b22 #48362b #6c5242 #6c5242 #d0bfb5 #9a8273 #9a7a67 #4b392e #423127',
        golden: '#36281f #443227 #6d5242 #6d5242 #cbbab0 #967e6f #957663 #47352a #3e2d23',
        dusk: '#23140e #301e17 #6c4f44 #6c4f44 #b4a19a #846a61 #7e5d51 #332019 #2a1913',
        night: '#170905 #24120c #5e4138 #5e4138 #aa9791 #7b6159 #704f44 #26140e #1e0e09',
      },
      light: {
        same: { text: '#33211a', accent: '#983006', 'accent-edge': '#611c02', 'accent-lip': '#782504', foam: '#73501c' },
        dawn: '#f6ded4 #fdebe3 #c7a595 #d6b7a8 #614437 #936c59 #f0d8cc #eacdbf #efd5c9',
        day: '#fbe5d8 #fff3ec #cbab98 #dabdab #654938 #957059 #f4ded0 #efd3c3 #f4dcce',
        golden: '#f4ded1 #fcebe1 #c5a592 #d4b7a6 #604535 #906b55 #eed7ca #e8ccbc #edd5c7',
        dusk: '#edd5cc #f5e2db #bf9c8e #ceaea1 #5c3e33 #8c6454 #e7cec5 #e1c3b8 #e7ccc2',
        night: '#e9d1c9 #f1ddd7 #bb988c #caaa9f #593b31 #896053 #e4cac2 #ddbfb4 #e3c8bf',
      },
    },
    { id: 'heather', name: 'Heather',
      dark: {
        same: { text: '#f8f0f6', accent: '#f5a8d4', 'accent-edge': '#8a3f72', 'accent-lip': '#cf76ab', foam: '#c3c0fb' },
        dawn: '#3e223c #4e2b4a #824e7d #824e7d #d5b5d0 #a4769e #a4689d #502d4d #472744',
        day: '#4a2e49 #593758 #814f7f #814f7f #e6c7e4 #b083ae #a86fa6 #5c395b #533251',
        golden: '#47263c #562f4a #874d75 #874d75 #e0bbd3 #ad799c #b06c9a #59314d #502b44',
        dusk: '#2c132d #3a1b3b #784a7b #784a7b #bea1bf #8e6590 #8c568e #3c1e3e #341735',
        night: '#1d0721 #2a0e2f #663b6d #663b6d #af95b4 #825c88 #794881 #2d1031 #240a29',
      },
      light: {
        same: { text: '#331d35', accent: '#922c79', 'accent-edge': '#571547', 'accent-lip': '#6e1f5b', foam: '#5045a0' },
        dawn: '#ece0ea #f5ecf4 #b9a7b6 #c9b9c6 #564753 #836e80 #e5d9e3 #ddcedb #e4d7e2',
        day: '#f1e5f0 #fbf2fa #bdacbc #cdbecc #594b58 #857284 #eadee9 #e2d4e1 #eadde9',
        golden: '#ecdee7 #f6ebf2 #baa6b2 #cab8c3 #574651 #836c7b #e5d7e0 #decdd8 #e5d5df',
        dusk: '#e2d7e2 #ece3ec #af9faf #bfb0bf #4f414f #7a687a #dcd0db #d3c5d3 #daceda',
        night: '#ddd3de #e7dfe8 #aa9cac #baadbc #4b3e4d #756578 #d7cdd8 #cec2d0 #d5cbd7',
      },
    },
    { id: 'paper', name: 'Paper',
      dark: {
        same: { text: '#f4ecda', accent: '#f69c85', 'accent-edge': '#81362a', 'accent-lip': '#c9634b', foam: '#a3cdd0' },
        dawn: '#2b2622 #38322c #63584f #63584f #c2b6ac #8a7e73 #847669 #3a342e #322d28',
        day: '#322f2a #3e3b34 #5e594d #5e594d #c9c4b6 #8e887a #898272 #413e37 #39362f',
        golden: '#2f2c26 #3b3730 #60594e #60594e #c6beb1 #8c8376 #877d6e #3e3a33 #36322c',
        dusk: '#1e1815 #29221e #62554e #62554e #b2a49c #7d6e67 #74635a #2c2521 #241d1a',
        night: '#110d09 #1c1712 #51493e #51493e #a59b90 #71675b #625749 #1e1914 #17130e',
      },
      light: {
        same: {},
        dawn: '#eee1da #f7ede8 #bca99e #cdbab1 #5d463e #8e6d62 #e8dad3 #e0d0c7 #e7d8d0',
        day: '#f0e9d9 #faf5e9 #bbb29b #ccc3ae #5b4e3b #88765b #e9e2d3 #e0d9c6 #e8e1d0',
        golden: '#f0e1c9 #f8eddb #bfa986 #cfbb9a #594937 #867058 #e9dac2 #e2d0b3 #e9d8be',
        dusk: '#e9d6d1 #f1e3df #b89e97 #c9afa9 #583f3d #876561 #e2d0cb #dbc5bf #e2cdc8',
        night: '#e6d4ba #eee0cd #b69d77 #c6ae8a #50402f #7d674f #dfceb4 #d8c3a4 #dfccaf',
      },
    },
    { id: 'ink', name: 'Ink',
      dark: {
        same: { text: '#ffffff', accent: '#5fdcff', 'accent-edge': '#1c6f8a', 'accent-lip': '#2fa8cc', foam: '#e6e9ee' },
        dawn: '#0c080a #191316 #4c4248 #4c4248 #bcb5b9 #6d6469 #5a4f55 #191316 #120c10',
        day: '#0b0d12 #17191f #41454e #41454e #b7bac0 #656971 #535862 #17191f #101318',
        golden: '#0f0a08 #1c1612 #4d433e #4d433e #beb7b4 #6f6661 #5e534d #1c1612 #150f0c',
        dusk: '#060509 #110f15 #423f48 #423f48 #b4b2b8 #64626a #4f4b56 #110f15 #0b090e',
        night: '#020204 #090a0f #363942 #363942 #aeafb6 #5e6169 #42454f #090a0f #040509',
      },
      light: {
        same: { text: '#101216', 'mark-ink': '#ffffff', paper: '#ffffff', shade: '#9a9fa8', accent: '#005e78', 'accent-edge': '#00384a', 'accent-lip': '#00475c', foam: '#3d444f' },
        dawn: '#edeaec #f8f6f7 #b0acae #c1bdbf #4f4b4d #797477 #e7e3e5 #ddd9db #e5e1e3',
        day: '#f0f1f3 #fcfdff #b1b2b6 #c2c4c7 #4f5054 #77797e #e9eaed #dfe0e4 #e7e9ec',
        golden: '#eceae8 #f7f5f4 #afaba9 #c1bdbb #4f4b49 #787370 #e5e3e1 #dcd9d7 #e4e1df',
        dusk: '#e2e1e4 #eeedef #a5a4a8 #b6b5b9 #474649 #6f6e72 #dcdbde #d2d1d4 #dad9dc',
        night: '#dddee0 #e9e9eb #a0a1a5 #b1b2b5 #424347 #6a6b70 #d7d7da #cccdd1 #d5d6d9',
      },
    },
  ];

  const find = (id) => LIST.find((theme) => theme.id === id) || LIST[0];
  const phaseAt = (h) => (h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 16 ? 'day' : h >= 16 && h < 18 ? 'golden' : h >= 18 && h < 20 ? 'dusk' : 'night');

  const phone = window.matchMedia('(prefers-color-scheme: light)');
  const shade = (chosen) => (chosen === 'light' || chosen === 'dark' ? chosen : phone.matches ? 'light' : 'dark');

  function tokens(id, phase, how) {
    const set = find(id)[how];
    const out = {};
    const same = Object.assign({}, SAME[how], set.same);
    Object.keys(same).forEach((name) => { out['--' + name] = same[name]; });
    set[phase].split(' ').forEach((colour, i) => { out['--' + TURNING[i]] = colour; });
    return out;
  }

  function apply(id, phase, how) {
    const root = document.documentElement;
    const all = tokens(id, phase, how);
    root.dataset.phase = phase;
    root.dataset.theme = find(id).id;
    root.dataset.shade = how;
    Object.keys(all).forEach((name) => root.style.setProperty(name, all[name]));
    root.style.colorScheme = how;
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.setAttribute('content', all['--ground']);
  }

  // The first drawing of the page, before app.js has read the save.
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* app.js deals with a save that cannot be read */ }
  apply(saved && saved.theme, saved && PHASES.includes(saved.sky) ? saved.sky : phaseAt(new Date().getHours()), shade(saved && saved.shade));

  window.Themes = { list: LIST.map((theme) => ({ id: theme.id, name: theme.name })), apply: apply, tokens: tokens, shade: shade, phases: PHASES, skies: SKIES, phaseAt: phaseAt };
})();

// A file that never arrived leaves half an app, or a blank page. It is all loaded once more, and if that does not help the page says so.
(function () {
  'use strict';
  const KEY = 'stillwaters.again';
  let missing = false;
  window.addEventListener('error', (e) => { if (e.target.tagName === 'SCRIPT' || e.target.rel === 'stylesheet') missing = true; }, true);
  window.addEventListener('load', () => {
    let again = true;
    try { again = sessionStorage.getItem(KEY) === '1'; if (missing) sessionStorage.setItem(KEY, '1'); else sessionStorage.removeItem(KEY); } catch (e) { /* storage blocked: do not go round and round */ }
    if (missing && !again) { location.reload(); return; }
    if (document.querySelector('#view').children.length) return; // what is missing can be done without
    document.body.innerHTML = '<div class="unloaded"><p>Could not load</p><button class="go frame lip">Try again</button></div>';
    document.querySelector('.unloaded button').addEventListener('click', () => location.reload());
  });
})();
