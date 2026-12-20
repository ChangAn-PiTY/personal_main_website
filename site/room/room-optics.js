// Encode offsets in the red/green channels of a small lens map. Only the
// backdrop is refracted, so labels and focus outlines stay sharp at any zoom.
(() => {
  'use strict';
  const ns = 'http://www.w3.org/2000/svg';
  const enabled =
    CSS.supports('backdrop-filter', 'url("#lens")') && 'SVGFEDisplacementMapElement' in window;
  let root,
    count = 0;
  function svg(tag, attrs) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }

  // Keep the small readback off the GPU and share maps across equal-sized buttons.
  const cache = new Map();
  function capsule(width, height) {
    const key = width + 'x' + height;
    if (cache.has(key)) return cache.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const map = ctx.createImageData(width, height);
    const radius = height / 2;
    const half = Math.max(0, width / 2 - radius);
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i += 4) {
        const u = x + 0.5 - width / 2;
        const dx = u - Math.max(-half, Math.min(half, u));
        const dy = y + 0.5 - radius;
        const d = Math.hypot(dx, dy);
        const t = Math.min(1, d / radius);
        // A shallow central magnifier with a much steeper curved rim.
        const edge = 0.16 * t + 0.84 * t ** 5;
        const factor = (116 * edge) / Math.max(0.001, d);
        map.data[i] = 128 - factor * dx - (7 * u) / width;
        map.data[i + 1] = 128 - factor * dy;
        map.data[i + 3] = 255;
      }
    }
    ctx.putImageData(map, 0, 0);
    const url = canvas.toDataURL();
    if (cache.size >= 24) cache.delete(cache.keys().next().value);
    cache.set(key, url);
    return url;
  }

  window.createLiquidLens = (surface) => {
    if (!enabled) return () => {};
    if (!root) {
      root = svg('svg', { width: 0, height: 0, 'aria-hidden': 'true', focusable: 'false' });
      root.style.position = 'absolute';
      document.body.prepend(root);
    }
    const id = 'lens-' + ++count;
    const region = { x: 0, y: 0, width: '100%', height: '100%' };
    const filter = svg('filter', { id, ...region, 'color-interpolation-filters': 'sRGB' });
    const image = svg('feImage', { ...region, preserveAspectRatio: 'none', result: 'offsets' });
    const warp = svg('feDisplacementMap', {
      in: 'SourceGraphic',
      in2: 'offsets',
      xChannelSelector: 'R',
      yChannelSelector: 'G',
    });
    filter.append(image, warp);
    root.append(filter);
    let w, h;
    return (width, height) => {
      if (!width || !height || (w === width && h === height)) return;
      w = width;
      h = height;
      image.setAttribute('href', capsule(w, h));
      warp.setAttribute('scale', h * 0.61);
      surface.style.setProperty('--lens', 'url(#' + id + ')');
    };
  };
})();
