import { asTouch } from './touch.js';
import { createMagnifier } from './magnifier.js';
import { play, enter, unfold } from './folio-motion.js';

const $ = (s) => document.querySelector(s);
const two = (i) => String(i).padStart(2, '0');

export async function createGallery({ motion, exit, byKeyboard, remember }) {
  const response = await fetch('room/assets/photos.json', { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw Error('作品索引未能加载');
  const photos = await response.json();
  const gallery = $('#gallery'),
    film = $('#film'),
    art = $('#art'),
    photo = $('#print'),
    info = $('#printInfo');
  const src = (id, size) => 'assets/featured/' + id + '/' + size + '.webp';
  let index = 0,
    revision = 0,
    opened = false,
    hiding = null,
    pending = null,
    warmed = null;
  const total = two(photos.length);
  $('#total').textContent = total;
  const previous = () => select(index - 1, -1),
    next = () => select(index + 1, 1);
  const viewer = createMagnifier({ motion, src, previous, next });
  const thumbs = photos.map((item, i) => {
    const b = document.createElement('button'),
      img = new Image();
    b.setAttribute('aria-label', two(i + 1) + ' · ' + item.title);
    img.alt = '';
    img.draggable = false;
    b.append(img);
    film.append(b);
    b.onclick = () => {
      if (i !== index) select(i, i > index ? 1 : -1);
    };
    return b;
  });
  // Prepare text while the room loads. The camera approach primes the first photograph.
  function caption(item) {
    $('#number').textContent = two(index + 1);
    $('#title').textContent = item.title;
    $('#series').textContent = item.series;
    $('#observation').textContent = item.note;
    $('#printCode').textContent = item.id;
    $('#printSize').textContent = item.size;
    $('#collectionLink').href = item.link;
    art.setAttribute('aria-label', '查看大图 · ' + item.title);
  }
  caption(photos[index]);
  function details(open) {
    opened = open;
    $('#detailsToggle').setAttribute('aria-expanded', String(opened));
    info.inert = !open;
    if (open) enter(info.querySelector('dl'), 0, 6, 90);
    remember({ photoInfo: open });
  }
  function large(dir) {
    viewer.update(photos[index], two(index + 1), total, dir);
  }
  function prime(n = index) {
    const item = photos[n];
    if (!item || warmed?.id === item.id) return;
    const image = new Image();
    image.src = src(item.id, 'wide');
    image.decode().catch(() => {});
    warmed = { id: item.id, image };
  }
  async function select(nextIndex, dir = 0) {
    const generation = ++revision;
    index = (nextIndex + photos.length) % photos.length;
    const item = photos[index],
      message = $('#gallery .message');
    remember({ photo: index });
    thumbs.forEach((btn, i) => {
      if (!btn.firstChild.hasAttribute('src')) btn.firstChild.src = src(photos[i].id, 'small');
      if (i === index) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
    });
    caption(item);
    message.textContent = '';
    if (viewer.visible) large(dir);
    if (!viewer.visible) {
      enter($('#photoText'), dir * 14, dir ? 3 : 19, dir ? 5 : 195);
      play(
        $('#number'),
        [
          { opacity: 0.2, transform: 'translateY(' + dir * 8 + 'px)' },
          { opacity: 1, transform: 'none' },
        ],
        280,
      );
    }
    art.setAttribute('aria-busy', 'true');
    if (pending) pending.removeAttribute('src');
    const image = (pending = warmed?.id === item.id ? warmed.image : new Image());
    warmed = null;
    for (const size of ['wide', 'small']) {
      if (image.getAttribute('src') !== src(item.id, size)) image.src = src(item.id, size);
      try {
        if (!image.complete || !image.naturalWidth) await image.decode();
        break;
      } catch {
        if (generation !== revision) return;
        if (size === 'small') {
          photo.removeAttribute('src');
          photo.alt = item.title;
          message.textContent = '图片暂时不可用，请切换作品';
          art.removeAttribute('aria-busy');
          return;
        }
        message.textContent = '正在显示缩略图';
      }
    }
    if (generation !== revision) return;
    pending = null;
    art.removeAttribute('aria-busy');
    const old = art.querySelector('.lastPrint');
    old?.remove();
    if (dir && !motion.preference.matches && !viewer.visible && photo.naturalWidth) {
      const prior = photo.cloneNode();
      prior.removeAttribute('id');
      prior.className = 'lastPrint';
      prior.alt = '';
      prior.style.width = photo.offsetWidth + 'px';
      prior.style.height = photo.offsetHeight + 'px';
      art.prepend(prior);
      const out = play(
        prior,
        [
          { opacity: 0.95, transform: 'none' },
          { opacity: 0, transform: 'translateX(' + -dir * 55 + 'px) rotate(' + -dir * 3.5 + 'deg)' },
        ],
        345,
      );
      out?.finished.finally(() => prior.remove()).catch(() => {});
    }
    photo.alt = item.alt;
    photo.src = image.src;
    art.style.setProperty('--ratio', item.ratio);
    if (!viewer.visible)
      play(
        photo,
        [
          {
            opacity: 0,
            transform: 'translate3d(' + dir * 42 + 'px,16px,0) rotate(' + dir * 2.3 + 'deg) scale(.967)',
          },
          { opacity: 1, offset: 0.47 },
          { opacity: 1, transform: 'none' },
        ],
        510,
        dir ? 18 : 0,
      );
  }
  function show(corners, state) {
    hiding = null;
    gallery.hidden = false;
    gallery.inert = false;
    details(state.photoInfo ?? opened);
    select(state.photo ?? index);
    unfold(gallery, corners, true);
    thumbs.forEach((b, i) => enter(b, 0, 14, 240 + i * 24));
    enter($('.collect'), 10, 0, 250);
    if (byKeyboard()) $('#exit').focus({ preventScroll: true });
  }
  function hide(corners, instant) {
    if (hiding) return hiding;
    revision++;
    gallery.inert = true;
    viewer.dismiss();
    const a = !instant && unfold(gallery, corners, false);
    const finish = () => {
      gallery.hidden = true;
      hiding = null;
    };
    if (!a) {
      finish();
      return null;
    }
    hiding = a.finished.then(finish, finish);
    return hiding;
  }
  function key(e) {
    if (viewer.key(e)) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape') {
      if (opened) details(false);
      else exit();
    } else if (e.key === 'ArrowLeft') previous();
    else if (e.key === 'ArrowRight') next();
    else return;
    e.preventDefault();
  }
  $('#detailsToggle').onclick = () => details(!opened);
  $('#prev').onclick = previous;
  $('#next').onclick = next;
  let swipe = null,
    moved = false;
  const mount = $('#mount');
  mount.addEventListener('pointerdown', (e) => {
    if (!asTouch(e) || !e.isPrimary) return;
    moved = false;
    swipe = { x: e.clientX, y: e.clientY };
  });
  mount.addEventListener('pointerup', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x,
      dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > Math.max(34, Math.abs(dy) * 1.3)) {
      moved = true;
      dx < 0 ? next() : previous();
    }
  });
  mount.addEventListener('pointercancel', () => {
    swipe = null;
  });
  art.onclick = (event) => {
    if (moved && event.detail) {
      moved = false;
      return;
    }
    viewer.open();
    large(0);
  };
  return { show, hide, key, prime };
}
