import { deskController, fileMotion } from './desk.js';
import { play } from './folio-motion.js';
import { createChapters } from './chapters.js';
import { createCorrespondence } from './correspondence.js';
import { clamp } from './stations.js';

const $ = (s) => document.querySelector(s);
const smooth = (p, from = 0, to = 1) => {
  const t = clamp((p - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
export function createPanels(journey, motion, keyboard, { deskPoint, wake, acknowledge }) {
  const desk = deskController(journey, motion),
    book = createChapters(journey, motion);
  const letters = createCorrespondence(journey, acknowledge);
  const shell = $('#sheet'),
    panel = $('#details'),
    veil = $('.veil'),
    close = $('#closeSheet');
  const reading = { lift: 0, pan: 0, bounds: null };
  let current = null,
    serial = 0,
    completion = null,
    closing = null,
    restoreFocus = false;
  const { spring, advance } = motion.createSprings();
  const pan = spring(0, 10, 0.91);
  // Reserve the space above the postcard for the physical radio, and above the menu for the tea.
  const vertical = spring(0, 10, 0.95);
  function fit() {
    if ((current === 'services' || current === 'contact') && !shell.hidden && innerWidth < innerHeight) {
      const free = panel.offsetTop;
      const target = (free + Math.min(75, free)) / 2;
      vertical.target =
        free > 140 ? clamp((current === 'services' ? 0.48 : 0.51) - target / innerHeight, 0, 0.34) : 0;
    } else vertical.target = 0;
    wake();
    if (shell.dataset.kind !== 'about' || shell.hidden) return;
    reading.bounds = {
      w: panel.offsetWidth,
      h: panel.offsetHeight,
      dy: panel.offsetTop + panel.offsetHeight / 2 - innerHeight / 2,
    };
  }
  window.addEventListener('resize', fit);
  new ResizeObserver(fit).observe(panel);
  function plate(open) {
    const onTable = shell.dataset.kind === 'services';
    const rest = onTable
      ? 'perspective(1300px) translate3d(-30%,26%,0) rotateX(53deg) rotateZ(-11deg) scale(.54)'
      : 'perspective(1200px) translate3d(-36%,4%,0) rotateY(42deg) rotateZ(-8deg) scale(.57)';
    const frames = [
      { opacity: 0, transform: rest },
      { opacity: 1, transform: 'none' },
    ];
    if (!open) {
      frames.reverse();
      frames[0] = {
        opacity: getComputedStyle(panel).opacity,
        transform: getComputedStyle(panel).transform,
      };
    }
    return play(
      panel,
      frames,
      open ? 650 : 310,
      0,
      open ? 'cubic-bezier(.19,.74,.18,1)' : 'cubic-bezier(.55,0,.66,.56)',
    );
  }
  function show(station, state) {
    const run = ++serial;
    current = station.detail;
    shell.dataset.kind = current;
    shell.hidden = false;
    shell.inert = false;
    for (const a of panel.querySelectorAll('article')) a.hidden = a.id !== current;
    $('#sheet-title').textContent = station.name;
    $('#folio').textContent =
      String(journey.index).padStart(2, '0') + '  /  ' + station.en.toUpperCase();
    panel.scrollTop = 0;
    const focus = () => {
      if (run === serial && keyboard()) close.focus({ preventScroll: true });
    };
    if (current === 'about') {
      book.show(state);
      fit();
      panel.style.opacity = '0';
      panel.inert = true;
      veil.style.opacity = '0';
      restoreFocus = true;
      wake();
      return;
    }
    pan.target = current === 'contact' ? 0.215 : current === 'services' ? 0.146 : 0;
    panel.inert = false;
    if (current === 'projects') desk.show(state);
    else letters.show(current, state);
    play(veil, [{ opacity: 0 }, { opacity: 1 }], 420);
    const a = current === 'projects' ? fileMotion(panel, deskPoint, true) : plate(true);
    fit();
    if (a) a.onfinish = focus;
    else focus();
    wake();
  }
  function hide() {
    if (closing) return closing;
    if (!current) return null;
    const run = ++serial,
      kind = current;
    shell.inert = true;
    current = null;
    pan.target = vertical.target = 0;
    if (kind === 'about') {
      book.hide();
      panel.inert = true;
      restoreFocus = false;
      closing = new Promise((resolve) => {
        completion = resolve;
      });
      wake();
      return closing;
    }
    letters.hide();
    play(veil, [{ opacity: 1 }, { opacity: 0 }], 290);
    const a = kind === 'projects' ? fileMotion(panel, deskPoint, false) : plate(false);
    const finish = () => {
      if (run === serial) shell.hidden = true;
    };
    if (a) a.finished.then(finish, finish);
    else finish();
    return null;
  }
  // All camera offsets and the book hinge share the main room clock. Only
  // the final reveal of the typeset pages is drawn in the HTML layer.
  function step(dt) {
    const moving = advance(dt);
    reading.pan = pan.value * clamp((innerWidth / innerHeight - 0.9) / 0.65, 0, 1);
    reading.up = vertical.value;
    const open = current === 'about',
      active = open || !!closing;
    if (active) {
      const duration = open ? 1.04 : 0.71;
      const useMotion = !motion.preference.matches && !document.body.classList.contains('fallback');
      reading.lift = useMotion
        ? clamp(reading.lift + ((open ? 1 : -1) * dt) / duration, 0, 1)
        : Number(open);
      if (!useMotion && open && restoreFocus) play(panel, [{ opacity: 0 }, { opacity: 1 }], 410);
    }
    function commit() {
      if (!active) return;
      const t = reading.lift;
      panel.style.opacity = smooth(t, 0.79, 0.978);
      veil.style.opacity = smooth(t, 0.67, 0.99);
      if (t === 1 && restoreFocus && current === 'about') {
        panel.inert = false;
        restoreFocus = false;
        if (keyboard()) close.focus({ preventScroll: true });
      }
      if (!t && completion) {
        shell.hidden = true;
        panel.inert = false;
        panel.style.opacity = '';
        veil.style.opacity = '';
        const done = completion;
        closing = completion = null;
        done();
      }
    }
    return { reading, commit, moving: moving || (active && reading.lift !== Number(open)) };
  }
  close.onclick = veil.onclick = journey.close;
  function key(e) {
    if (current === 'about' && !panel.inert) book.key(e);
  }
  return { show, hide, step, key };
}
