// Paper and viewer transitions share timing and honour the site's motion setting.
// Cancel only the animation owned by this component, leaving the glass surface alone.
const playing = new WeakMap();
export function play(el, frames, duration = 440, delay = 0, easing = 'cubic-bezier(.19,.77,.22,1)') {
  playing.get(el)?.cancel();
  if (window.PortfolioMotion.preference.matches) return null;
  const a = el.animate(frames, { duration, delay, easing, fill: 'backwards' });
  playing.set(el, a);
  return a;
}
export function enter(el, dx, dy, delay = 0) {
  return play(
    el,
    [
      { opacity: 0, transform: 'translate3d(' + dx + 'px,' + dy + 'px,0)' },
      { opacity: 1, transform: 'none' },
    ],
    470,
    delay,
  );
}

// Map the corners of the HTML sheet to the actual projected easel with a
// homography. Re-sample the quadrilateral while lifting it off the board.
function plane(points, width, height) {
  const [[a, b], [c, d], [e, f], [g, h]] = points;
  const dx = c - e,
    dy = d - f,
    sx = g - e,
    sy = h - f;
  const determinant = dx * sy - sx * dy;
  if (Math.abs(determinant) < 0.01) return 'none';
  const u = a - c + e - g,
    v = b - d + f - h;
  const m = (u * sy - v * sx) / determinant,
    n = (v * dx - u * dy) / determinant;
  const values = [
    (c * (1 + m) - a) / width,
    (d * (1 + m) - b) / width,
    0,
    m / width,
    (g * (1 + n) - a) / height,
    (h * (1 + n) - b) / height,
    0,
    n / height,
    0,
    0,
    1,
    0,
    a,
    b,
    0,
    1,
  ];
  return 'matrix3d(' + values.join(',') + ')';
}
// Preserve the in-flight transform when a visitor exits mid-lift.
export function reverseLift(el) {
  const lift = playing.get(el);
  if (
    window.PortfolioMotion.preference.matches ||
    lift?.playState !== 'running' ||
    lift.playbackRate <= 0
  )
    return null;
  lift.updatePlaybackRate(-1.6);
  return lift;
}
export function unfold(el, board, opening) {
  if (!opening) {
    const back = reverseLift(el);
    if (back) return back;
  }
  const w = innerWidth,
    h = innerHeight;
  const full = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  const frames = Array.from({ length: 17 }, (_, step) => {
    const t = step / 16;
    const points = board.map(([x, y], i) => [
      x + (full[i][0] - x) * t,
      y + (full[i][1] - y) * t - Math.sin(t * Math.PI) * h * 0.048,
    ]);
    return { transform: plane(points, w, h), opacity: Math.min(1, 0.1 + t * 3) };
  });
  if (!opening) {
    frames.reverse();
    frames[0] = { transform: getComputedStyle(el).transform, opacity: getComputedStyle(el).opacity };
  }
  return play(
    el,
    frames,
    opening ? 720 : 420,
    0,
    opening ? 'cubic-bezier(.21,.68,.24,1)' : 'cubic-bezier(.45,0,.26,1)',
  );
}
