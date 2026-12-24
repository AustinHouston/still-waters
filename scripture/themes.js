// themes.js — the colours of the app: window.Themes.
//
// app.css draws everything through colour tokens on :root. A theme is another set of values for them, one for each time of day, because
// the painted lake above them follows the clock. The painting and the fish keep their own colours in every theme.
//
// Themes.list                      [{ id, name }], in the order they are offered
// Themes.apply(themeId, phase)     puts a theme on the page: the tokens, light or dark controls, and the bar above the page. An unknown id is Lake.
// Themes.tokens(themeId, phase)    { '--ground': '#0a1028', ... } for a picture of a theme that is not on the page
// Themes.phases, Themes.skies      the five times of day, and four colours from each one's painting: high, middle and low sky, then water
// Themes.phaseAt(hour)             the time of day at an hour from 0 to 24
//
// Loaded in the page's head, so that the saved theme is there before anything is drawn. Every pair of colours that meets on screen is
// measured by settings-test.html: run it after changing a value here. Lake's values are the ones in app.css, which still draw a page without this file.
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
  // same: what stays put through the day. What a theme leaves out is as in Lake. mark-ink is the text on every bright fill: accent, foam, gold, brass, good and warn.
  const LIST = [
    { id: 'lake', name: 'Lake',
      same: { text: '#f4f4f4', 'mark-ink': '#2a2236', paper: '#f2e8c9', shade: '#c9ad74', accent: '#ffcd75', 'accent-edge': '#8b5a2b', 'accent-lip': '#e39b4a', foam: '#8fd8ee', gold: '#ffd24a', brass: '#d69a4e', good: '#38b764', 'good-edge': '#1c5a33', 'good-lip': '#2a8f4d', warn: '#f2a23c', bad: '#f0707e' },
      dawn: '#1f2b56 #2b3868 #4a588f #4a588f #b9c1e6 #7a86b8 #6f7fb8 #38457c #2a3768',
      day: '#173f6e #164272 #3d7fb8 #2c6799 #b5d3ec #6794bf #4f8cc6 #25619a #1d4f85',
      golden: '#213750 #263f5c #4d6a88 #46627f #c5d0dc #778ea5 #5f82a6 #3f5668 #2f4660',
      dusk: '#191b3c #24264e #45437e #45437e #b0a8d4 #7570a7 #5d5aa0 #2d2c5c #22244c',
      night: '#0a1028 #151d42 #2e3a74 #2e3a74 #9aa5cf #5e6ba0 #4558a0 #0f183a #0c1330',
    },
    { id: 'pine', name: 'Pine',
      same: { text: '#f1f5ea', accent: '#c3dc6e', 'accent-edge': '#5d7434', 'accent-lip': '#98b34a', foam: '#93dcc6' },
      dawn: '#1d3121 #253d2a #476b4e #476b4e #b0c6b3 #6c8c72 #608967 #27402c #213825',
      day: '#253d2f #2c4a39 #416c53 #416c53 #bed7c7 #769b85 #629376 #2f4d3c #294434',
      golden: '#203627 #284330 #446b50 #446b50 #b6cebc #71947b #629070 #2b4633 #243d2c',
      dusk: '#062117 #0b2d21 #366652 #366652 #96b1a4 #547c6b #407761 #0e3023 #08281c',
      night: '#00140b #002014 #275642 #275642 #8aa497 #4b7260 #316750 #022216 #001b0f',
    },
    { id: 'ember', name: 'Ember',
      same: { text: '#f8efe8', accent: '#ff9a62', 'accent-edge': '#8c4222', 'accent-lip': '#d86c37', foam: '#ecd3b0', gold: '#ffdc5e', brass: '#c9a16b' },
      dawn: '#32221b #402d24 #6e5245 #6e5245 #c5b3ab #92796d #906f60 #422f26 #3a2820',
      day: '#3a2b22 #48362b #6c5242 #6c5242 #d0bfb5 #9a8273 #9a7a67 #4b392e #423127',
      golden: '#36281f #443227 #6d5242 #6d5242 #cbbab0 #967e6f #957663 #47352a #3e2d23',
      dusk: '#23140e #301e17 #6c4f44 #6c4f44 #b4a19a #846a61 #7e5d51 #332019 #2a1913',
      night: '#170905 #24120c #5e4138 #5e4138 #aa9791 #7b6159 #704f44 #26140e #1e0e09',
    },
    { id: 'heather', name: 'Heather',
      same: { text: '#f8f0f6', accent: '#f5a8d4', 'accent-edge': '#8a3f72', 'accent-lip': '#cf76ab', foam: '#c3c0fb' },
      dawn: '#3e223c #4e2b4a #824e7d #824e7d #d5b5d0 #a4769e #a4689d #502d4d #472744',
      day: '#4a2e49 #593758 #814f7f #814f7f #e6c7e4 #b083ae #a86fa6 #5c395b #533251',
      golden: '#47263c #562f4a #874d75 #874d75 #e0bbd3 #ad799c #b06c9a #59314d #502b44',
      dusk: '#2c132d #3a1b3b #784a7b #784a7b #bea1bf #8e6590 #8c568e #3c1e3e #341735',
      night: '#1d0721 #2a0e2f #663b6d #663b6d #af95b4 #825c88 #794881 #2d1031 #240a29',
    },
    { id: 'paper', name: 'Paper', light: true,
      same: { text: '#2a2236', 'mark-ink': '#fff8ea', paper: '#fffaf0', shade: '#b79c6b', accent: '#9c2a22', 'accent-edge': '#5f1613', 'accent-lip': '#741e19', foam: '#1f6480', gold: '#7d5a00', brass: '#8a4a1c', good: '#1f6b3c', 'good-edge': '#0f3d20', 'good-lip': '#154f2b', warn: '#8a4b00', bad: '#a3243c' },
      dawn: '#eee1da #f7ede8 #bca99e #cdbab1 #5d463e #8e6d62 #e8dad3 #e0d0c7 #e7d8d0',
      day: '#f0e9d9 #faf5e9 #bbb29b #ccc3ae #5b4e3b #88765b #e9e2d3 #e0d9c6 #e8e1d0',
      golden: '#f0e1c9 #f8eddb #bfa986 #cfbb9a #594937 #867058 #e9dac2 #e2d0b3 #e9d8be',
      dusk: '#e9d6d1 #f1e3df #b89e97 #c9afa9 #583f3d #876561 #e2d0cb #dbc5bf #e2cdc8',
      night: '#e6d4ba #eee0cd #b69d77 #c6ae8a #50402f #7d674f #dfceb4 #d8c3a4 #dfccaf',
    },
    { id: 'ink', name: 'Ink',
      same: { text: '#ffffff', accent: '#5fdcff', 'accent-edge': '#1c6f8a', 'accent-lip': '#2fa8cc', foam: '#e6e9ee' },
      dawn: '#0c080a #191316 #4c4248 #4c4248 #bcb5b9 #6d6469 #5a4f55 #191316 #120c10',
      day: '#0b0d12 #17191f #41454e #41454e #b7bac0 #656971 #535862 #17191f #101318',
      golden: '#0f0a08 #1c1612 #4d433e #4d433e #beb7b4 #6f6661 #5e534d #1c1612 #150f0c',
      dusk: '#060509 #110f15 #423f48 #423f48 #b4b2b8 #64626a #4f4b56 #110f15 #0b090e',
      night: '#020204 #090a0f #363942 #363942 #aeafb6 #5e6169 #42454f #090a0f #040509',
    },
  ];

  const find = (id) => LIST.find((theme) => theme.id === id) || LIST[0];
  const phaseAt = (h) => (h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 16 ? 'day' : h >= 16 && h < 18 ? 'golden' : h >= 18 && h < 20 ? 'dusk' : 'night');

  function tokens(id, phase) {
    const theme = find(id);
    const out = {};
    const same = Object.assign({}, LIST[0].same, theme.same);
    Object.keys(same).forEach((name) => { out['--' + name] = same[name]; });
    theme[phase].split(' ').forEach((colour, i) => { out['--' + TURNING[i]] = colour; });
    return out;
  }

  function apply(id, phase) {
    const root = document.documentElement;
    const all = tokens(id, phase);
    root.dataset.phase = phase;
    root.dataset.theme = find(id).id;
    Object.keys(all).forEach((name) => root.style.setProperty(name, all[name]));
    root.style.colorScheme = find(id).light ? 'light' : 'dark';
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.setAttribute('content', all['--ground']);
  }

  // The first drawing of the page, before app.js has read the save.
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* app.js deals with a save that cannot be read */ }
  apply(saved && saved.theme, saved && PHASES.includes(saved.sky) ? saved.sky : phaseAt(new Date().getHours()));

  window.Themes = { list: LIST.map((theme) => ({ id: theme.id, name: theme.name })), apply: apply, tokens: tokens, phases: PHASES, skies: SKIES, phaseAt: phaseAt };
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
