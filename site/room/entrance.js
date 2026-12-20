// The threshold owns no frame loop and never adds a history entry.
// The app samples the same clock for the camera and both panels.
const root = document.documentElement;
const main = document.querySelector('main');
const threshold = document.querySelector('#threshold');
const progress = threshold.querySelector('#progress');
const percent = threshold.querySelector('#percent');
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const listeners = new AbortController();
const options = { signal: listeners.signal };
let exited = false,
  started = null,
  timeout;
const active = () => root.hasAttribute('data-arrival');
const duration = 1480;
const ease = (t) => t * t * (3 - 2 * t);
const unit = (t) => Math.min(1, Math.max(t, 0));
const part = (now, delay, span) => unit((now - delay) / span);
const left = threshold.querySelector('.left-door'),
  right = threshold.querySelector('.right-door');
const doors = threshold.querySelector('.doors');
const lintel = threshold.querySelector('.lintel');
const slit = threshold.querySelector('.slit');
const reveals = main.querySelectorAll('header,#intro,#points,#objects');
const controls = threshold.querySelector('.arrival-controls');
const report = (value) => {
  if (!active() || started !== null) return;
  clearTimeout(timeout);
  if (value < 100) timeout = setTimeout(finish, 10000);
  const n = Math.round(value);
  percent.textContent = n + '%';
  progress.setAttribute('aria-valuenow', n);
  progress.firstElementChild.style.transform = 'scaleX(' + n / 100 + ')';
};
function finish() {
  if (!active()) return;
  clearTimeout(timeout);
  listeners.abort();
  main.inert = false;
  exited = true;
  delete root.dataset.arrival;
  for (const node of reveals) {
    node.style.removeProperty('--reveal');
    node.style.removeProperty('--settle');
  }
  document.dispatchEvent(new Event('room-entered'));
}
// One initial home visit only. Slow connections can still use the static room.
if (active()) {
  main.inert = true;
  timeout = setTimeout(finish, 10000);
  threshold.querySelector('#skip').addEventListener('click', finish, options);
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      finish();
    },
    options,
  );
  preference.addEventListener('change', finish, options);
}
// A short take-up at the joint, then a continuous, damped slide into the jamb.
function slide(el, sign, t) {
  const crack = ease(part(t, 0, 240)) * 0.012;
  const travel = part(t, 170, 1090);
  const glide = 1 - (1 - travel) ** 4 * (1 + 4 * travel);
  el.style.transform = 'translate3d(' + sign * 100 * (crack + 0.997 * glide) + '%,0,0)';
}
function step(now, painted) {
  if (!active()) return 0;
  if (started === null) {
    if (!painted) return 1;
    clearTimeout(timeout);
    report(100);
    started = now;
    root.dataset.arrival = 'opening';
    slit.style.animation = 'none';
  }
  const elapsed = now - started;
  if (elapsed >= duration) {
    finish();
    return 0;
  }
  const dolly = ease(part(elapsed, 145, duration - 145));
  const reveal = ease(part(elapsed, 740, 720));
  slide(left, -1, elapsed);
  slide(right, 1, elapsed - 46);
  slit.style.opacity = 1 - ease(part(elapsed, 40, 240));
  slit.style.transform = 'scaleX(' + (1 + 18 * ease(part(elapsed, 0, 240))) + ')';
  controls.style.opacity = 1 - ease(part(elapsed, 60, 255));
  lintel.style.transform = 'translateY(' + -100 * ease(part(elapsed, 270, 985)) + '%)';
  doors.style.transform = 'scale(' + (1 + 0.105 * dolly) + ')';
  // Only the four incoming elements change, so the rest of the page keeps its computed styles.
  if (reveal > 0)
    for (const node of reveals) {
      node.style.setProperty('--reveal', 0.008 + 0.992 * reveal);
      node.style.setProperty('--settle', (1 - reveal) * 12 + 'px');
    }
  return 1 - dolly;
}
export const entrance = {
  active,
  finish,
  report,
  step,
  get exited() {
    return exited;
  },
};
