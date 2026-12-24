// pixel.js — draws the sprites in window.SPRITES as crisp pixel art.
//
// window.SPRITES = { palette: { "k": "#1a1c2c", ... }, sprites: { "lamp_1": ["..kk..", ...], ... } }
// Each sprite is an array of equal-length strings. One character is one pixel.
// "." is transparent; every other character is looked up in the palette.
//
// Use in HTML:   <img class="px" data-sprite="lamp_1" data-scale="4" alt="">
//                then call PX.hydrate() once the DOM is ready (and again after adding nodes).
// Use on canvas: PX.draw(ctx, "tomato", x, y, scale)
(function () {
  'use strict';

  const canvases = new Map();
  const urls = new Map();

  // Fish art lives in its own files, loaded before this one: window.FISH = [{ id, name, rows }].
  // Each fish becomes the sprite "fish_<id>" and is drawn with window.FISH_PALETTE instead of the main palette.
  (window.FISH || []).forEach((f) => { window.SPRITES.sprites['fish_' + f.id] = f.rows; });

  (window.FISH_HD || []).forEach((f) => { window.SPRITES.sprites['fishhd_' + f.id] = f.rows; });
  function art(name, scale) { const fine = name.replace(/^fish_/, 'fishhd_'); return scale >= 2 && window.SPRITES.sprites[fine] ? fine : name; }

  function paletteFor(name) {
    if (name.indexOf('fishhd_') === 0) return window.FISH_HD_PALETTE;
    return name.indexOf('fish_') === 0 && window.FISH_PALETTE ? window.FISH_PALETTE : window.SPRITES.palette;
  }

  function rows(name) {
    const sprite = window.SPRITES.sprites[name];
    if (!sprite) throw new Error('Unknown sprite: ' + name);
    return sprite;
  }

  // { w, h } in sprite pixels.
  function size(name) {
    const r = rows(name);
    return { w: r[0].length, h: r.length };
  }

  // A 1x canvas for the sprite, built once and cached.
  function canvas(name) {
    if (canvases.has(name)) return canvases.get(name);
    const r = rows(name);
    const c = document.createElement('canvas');
    c.width = r[0].length;
    c.height = r.length;
    const ctx = c.getContext('2d');
    const palette = paletteFor(name);
    for (let y = 0; y < r.length; y++) {
      for (let x = 0; x < r[y].length; x++) {
        const ch = r[y][x];
        if (ch === '.') continue;
        ctx.fillStyle = palette[ch] || '#ff00ff';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    canvases.set(name, c);
    return c;
  }

  // Draw a sprite on a 2D context with its top-left at (x, y).
  // scale may be fractional; smoothing is off so pixels stay hard-edged.
  function draw(ctx, name, x, y, scale) {
    const s = scale || 1;
    const c = canvas(art(name, s % 2 ? 1 : s));
    const z = size(name);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(c, x, y, z.w * s, z.h * s);
  }

  // A PNG data URL for the sprite at 1x (scale it with CSS width/height).
  function url(name) {
    if (!urls.has(name)) urls.set(name, canvas(name).toDataURL('image/png'));
    return urls.get(name);
  }

  // A new <img> for the sprite, sized to scale x its pixel size.
  function img(name, scale) {
    const el = document.createElement('img');
    el.className = 'px';
    el.alt = '';
    el.dataset.sprite = name;
    el.dataset.scale = String(scale || 1);
    set(el);
    return el;
  }

  // Point an <img data-sprite> at its sprite and size it from data-scale.
  function set(el) {
    const name = el.dataset.sprite;
    const scale = Number(el.dataset.scale || 1);
    const s = size(name);
    el.src = url(art(name, scale));
    el.width = s.w * scale;
    el.height = s.h * scale;
    el.style.imageRendering = 'pixelated';
    el.draggable = false;
  }

  // Fill in every <img data-sprite> under root.
  function hydrate(root) {
    (root || document).querySelectorAll('img[data-sprite]').forEach(set);
  }

  window.PX = { art, size, canvas, draw, url, img, set, hydrate, palette: paletteFor };
})();
