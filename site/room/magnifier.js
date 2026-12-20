import { clamp } from './stations.js';
import { play } from './folio-motion.js';

const $ = (s) => document.querySelector(s);
const dialog = $('#viewer'),
  plane = $('#magnify'),
  photo = $('#magnify img');
const note = $('.largeMessage'),
  readout = $('#scale');
export function createMagnifier({ motion, src, previous, next }) {
  const { spring, advance } = motion.createSprings();
  const x = spring(0, 24, 0.94),
    y = spring(0, 24, 0.94),
    z = spring(1, 24, 0.94);
  let w = 0,
    h = 0,
    last = 0,
    drag = null,
    suppress = false,
    closing = false,
    fit = 1,
    current = 0,
    errorStage = 0;
  const fingers = new Map();
  let pinch = null;
  function pair() {
    const [a, b] = fingers.values();
    return {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
  }
  const set = (s, v) => {
    s.target = s.value = v;
    s.v = 0;
  };
  const wake = () => motion.schedule(frame);
  function frame(now) {
    if (!dialog.open) return;
    const moving = advance(clamp((now - last) / 1000, 0, 0.042));
    last = now;
    if (moving) wake();
    return () => {
      plane.style.transform =
        'translate3d(' + x.value + 'px,' + y.value + 'px,0) scale(' + z.value + ')';
      readout.textContent = Math.round(z.value * 100) + '%';
    };
  }
  function confine() {
    const limitX = Math.max(0, (w * z.target - innerWidth) / 2);
    const limitY = Math.max(0, (h * z.target - innerHeight) / 2);
    x.target = clamp(x.target, -limitX, limitX);
    y.target = clamp(y.target, -limitY, limitY);
  }
  function controls() {
    dialog.classList.toggle('zoomed', z.target > 1.001);
    $('#smaller').disabled = z.target <= 1;
    $('#bigger').disabled = z.target >= 5;
    plane.setAttribute('aria-label', z.target > 1 ? '还原照片' : '放大照片');
  }
  function layout() {
    if (!dialog.open || !photo.naturalWidth) return;
    fit = Math.min(
      (innerWidth - (innerWidth < 700 ? 20 : 100)) / photo.naturalWidth,
      (innerHeight - 139) / photo.naturalHeight,
      1,
    );
    w = Math.max(1, photo.naturalWidth * fit);
    h = Math.max(1, photo.naturalHeight * fit);
    plane.style.width = w + 'px';
    plane.style.height = h + 'px';
    confine();
    wake();
  }
  function reset() {
    fingers.clear();
    pinch = null;
    drag = null;
    suppress = false;
    plane.classList.remove('panning');
    set(x, 0);
    set(y, 0);
    set(z, 1);
    controls();
    wake();
  }
  function zoom(value, px = innerWidth / 2, py = innerHeight / 2) {
    if (closing) return;
    // Keep the world point under the cursor fixed as the lens changes scale.
    const nextZoom = clamp(value, 1, 5);
    const factor = nextZoom / z.target;
    x.target = (px - innerWidth / 2) * (1 - factor) + x.target * factor;
    y.target = (py - innerHeight / 2) * (1 - factor) + y.target * factor;
    z.target = nextZoom;
    confine();
    controls();
    wake();
  }
  function update(item, index, total, dir) {
    reset();
    current = item.id;
    errorStage = 0;
    note.textContent = '';
    plane.setAttribute('aria-busy', 'true');
    $('#photoIndex').textContent = index + '  /  ' + total;
    $('#photoName').textContent = item.title;
    photo.alt = item.alt;
    photo.onload = () => {
      layout();
      plane.removeAttribute('aria-busy');
      if (!errorStage) note.textContent = '';
      if (dir)
        play(
          photo,
          [
            { opacity: 0.18, transform: 'translateX(' + dir * 30 + 'px) scale(.985)' },
            { opacity: 1, transform: 'none' },
          ],
          360,
        );
      else {
        const a = $('#print').getBoundingClientRect();
        const dx = a.x + a.width / 2 - innerWidth / 2,
          dy = a.y + a.height / 2 - innerHeight / 2;
        play(
          photo,
          [
            {
              opacity: 0.45,
              transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + a.width / w + ')',
            },
            { opacity: 1, transform: 'none' },
          ],
          430,
        );
      }
    };
    photo.onerror = () => {
      if (!dialog.open) return;
      const fallback = ['wide', 'small'][errorStage++];
      if (fallback) {
        note.textContent = '大图暂时不可用，正在显示预览';
        photo.src = src(current, fallback);
      } else {
        plane.removeAttribute('aria-busy');
        note.textContent = '图片暂时不可用，请切换作品';
      }
    };
    photo.src = src(current, '786');
  }
  function open() {
    if (dialog.open) return;
    closing = false;
    dialog.showModal();
    $('.dialog-close button').focus({ preventScroll: true });
    play(dialog, [{ opacity: 0 }, { opacity: 1 }], 280);
  }
  function dismiss() {
    closing = false;
    if (!dialog.open) return;
    photo.onload = photo.onerror = null;
    dialog.close();
    reset();
    photo.removeAttribute('src');
  }
  function close() {
    if (closing || !dialog.open) return;
    closing = true;
    const a = $('#print').getBoundingClientRect(),
      b = photo.getBoundingClientRect();
    if (b.width > 0 && z.target === 1)
      play(
        photo,
        [
          { transform: 'none' },
          {
            transform:
              'translate(' +
              (a.x + a.width / 2 - b.x - b.width / 2) +
              'px,' +
              (a.y + a.height / 2 - b.y - b.height / 2) +
              'px) scale(' +
              a.width / b.width +
              ')',
          },
        ],
        285,
      );
    const transition = play(dialog, [{ opacity: 1 }, { opacity: 0 }], 285, 0, 'ease-in');
    const done = () => {
      if (closing) dismiss();
    };
    if (transition) transition.finished.then(done, done);
    else done();
  }
  function key(e) {
    if (!dialog.open) return false;
    if (e.key === 'Escape') close();
    else if (closing) return true;
    else if (e.key === '+' || e.key === '=') zoom(z.target * 1.33);
    else if (e.key === '-') zoom(z.target / 1.33);
    else if (e.key === '0') zoom(1);
    else return false;
    return true;
  }
  plane.onpointerdown = (e) => {
    if (e.button !== 0 || closing) return;
    if (e.pointerType === 'touch') {
      plane.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size >= 2) {
        if (fingers.size === 2) pinch = pair();
        drag = null;
        suppress = true;
        return;
      }
    }
    suppress = false;
    if (z.target <= 1 || closing) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: x.value, top: y.value };
    plane.setPointerCapture(e.pointerId);
  };
  plane.onpointermove = (e) => {
    if (fingers.has(e.pointerId)) {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && fingers.size === 2) {
        const current = pair();
        zoom((z.target * current.distance) / pinch.distance, pinch.x, pinch.y);
        x.target += current.x - pinch.x;
        y.target += current.y - pinch.y;
        confine();
        pinch = current;
        return;
      }
    }
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!suppress && Math.hypot(dx, dy) < 4) return;
    suppress = true;
    plane.classList.add('panning');
    x.target = drag.left + dx;
    y.target = drag.top + dy;
    confine();
    set(x, x.target);
    set(y, y.target);
    wake();
  };
  plane.onlostpointercapture =
    plane.onpointercancel =
    plane.onpointerup =
      (e) => {
        if (e.pointerType === 'touch' && !fingers.delete(e.pointerId)) return;
        if (pinch && fingers.size === 1) {
          pinch = null;
          const [[id, point]] = fingers;
          drag = { id, ...point, left: x.target, top: y.target };
          return;
        }
        if (!fingers.size) pinch = null;
        drag = null;
        plane.classList.remove('panning');
      };
  plane.onclick = (e) => {
    if ((e.detail && suppress) || closing) return;
    const anchor = e.detail ? [e.clientX, e.clientY] : [];
    zoom(z.target > 1 ? 1 : clamp(1 / fit, 1.8, 3.4), ...anchor);
  };
  $('.sheet').addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey || !e.deltaY) return;
      e.preventDefault();
      e.stopPropagation();
      zoom(
        z.target * Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 18 : 1) * 0.0024, -0.48, 0.48)),
        e.clientX,
        e.clientY,
      );
    },
    { passive: false },
  );
  $('.sheet').onclick = (e) => {
    if (e.target === $('.sheet')) close();
  };
  $('#largePrev').onclick = previous;
  $('#largeNext').onclick = next;
  $('#bigger').onclick = () => zoom(z.target * 1.35);
  $('#smaller').onclick = () => zoom(z.target / 1.35);
  readout.onclick = () => zoom(1);
  $('.dialog-close button').onclick = close;
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  window.addEventListener('resize', layout);
  return {
    open,
    key,
    update,
    dismiss,
    get visible() {
      return dialog.open && !closing;
    },
  };
}
