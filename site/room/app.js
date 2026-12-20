import { bindTouch, bindTilt, asTouch } from './touch.js';
import { entrance } from './entrance.js';
import { createAtmosphere } from './atmosphere.js';
import { createGallery } from './photo-viewer.js';
import { createJourney } from './journey.js';
import { createPanels } from './panels.js';
import { createControls } from './controls.js';
import { stations, stops, clamp } from './stations.js';

const $ = (s) => document.querySelector(s);
const motion = window.PortfolioMotion,
  body = document.body,
  canvas = $('#scene');
const stage = $('#stage'),
  intro = $('#intro'),
  station = $('.station'),
  toolbar = $('.tools');
const tabs = [...document.querySelectorAll('nav button')];
const enter = $('#enter'),
  prior = $('#prior'),
  after = $('#after');
const wake = () => motion.schedule(frame);
const keyboard = () => byKeyboard;
let graphics,
  gallery,
  byKeyboard = false,
  last = 0,
  clock = 0,
  hoverPoint = null;
let staticAccess = entrance.exited,
  catalogSettled = false,
  ignoreClick = false;
const journey = createJourney(begin);
const controls = createControls(motion, wake, journey.step, journey.remember);
const panels = createPanels(journey, motion, keyboard, {
  deskPoint: () => graphics?.deskPoint(),
  wake,
  acknowledge: () => atmosphere.acknowledge(),
});
const atmosphere = createAtmosphere(motion, wake, () => graphics.prepareNight());
const overview = [
  [0.15, 0.714],
  [0.469, 0.63],
  [0.381, 0.428],
  [0.543, 0.766],
  [0.617, 0.608],
];
const posterSpots = [
  [146, 260],
  [289, 232],
  [239, 181],
  [330, 271],
  [351, 239],
];
function posterPoint(i) {
  const scale = Math.max(innerWidth / 620, innerHeight / 407);
  const [x, y] = posterSpots[i];
  if (innerWidth / innerHeight < 1.4)
    return [innerWidth / 2 + (x - 310) * scale, innerHeight / 2 + (y - 203.5) * scale];
  return [overview[i][0] * innerWidth, overview[i][1] * innerHeight];
}
const quad = () =>
  graphics?.corners() ||
  [
    [0.05, 0.65],
    [0.21, 0.64],
    [0.21, 0.8],
    [0.05, 0.8],
  ].map(([x, y]) => [x * innerWidth, y * innerHeight]);

const pins = stops.map((stop, i) => {
  const pin = document.createElement('button');
  pin.className = 'pin';
  pin.id = i === 0 ? 'hotspot' : stop.id + 'Pin';
  pin.style.setProperty('--delay', -i * 0.62 + 's');
  pin.setAttribute('aria-label', stop.object + ' · ' + stop.name);
  pin.innerHTML =
    '<span class="pulse"></span><span class="tip">' + stop.name + ' <svg><use href="#right"/></svg></span>';
  pin.onclick = () => journey.visit(stop.id);
  pin.onfocus = () => {
    if (pin.matches(':focus-visible')) aim(i + 1);
  };
  pin.onblur = () => aim(0);
  pin.onpointerenter = () => aim(i + 1);
  pin.onpointerleave = () => aim(0);
  $('#points').append(pin);
  return pin;
});
function fit() {
  const ratio = innerWidth / innerHeight;
  const width = clamp(ratio * 0.454, Math.tan((37.4 * Math.PI) / 180), Math.tan((42 * Math.PI) / 180));
  const compact = document.documentElement.hasAttribute('data-compact');
  $('#scrollHint span:last-child').textContent = compact ? '上滑探索' : '滚动探索';
  $('.dragHint').lastChild.textContent = compact ? '横滑环顾' : '拖动环顾';
  stage.style.backgroundSize =
    ratio < 1.4 ? 'cover' : (Math.tan((47 * Math.PI) / 180) / width) * 100 + '% auto';
  wake();
}
function aim(index) {
  if (controls.hovered === index) return;
  controls.aim(index);
  pins.forEach((pin, i) => pin.classList.toggle('aiming', index === i + 1));
  body.classList.toggle('aim', !!index);
}
function markers(positions, amount) {
  $('#points').style.opacity = amount;
  const compact = document.documentElement.hasAttribute('data-compact');
  pins.forEach((pin, i) => {
    const [x, y] = positions ? positions[i] : posterPoint(i);
    pin.hidden =
      x < 20 || x > innerWidth - 20 || y < (compact ? 62 : 20) || y > innerHeight - (compact ? 74 : 20);
    pin.classList.toggle('to-left', x > innerWidth - 203);
    pin.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) translate(-50%,-50%)';
  });
}
function phase(value) {
  body.dataset.phase = value;
  body.dataset.place = value === 'moving' ? 'moving' : journey.key;
  const near = value === 'near',
    home = value === 'home',
    reading = value === 'reading';
  stage.inert = reading;
  station.inert = $('.return').inert = !near;
  $('#guide').inert = $('#points').inert = !home;
  toolbar.inert = reading && journey.index === 1;
  $('#centerView').disabled = reading || value === 'moving';
  document.title = '秋予长安 · ' + journey.station.name;
}
let crossing = false,
  routeSerial = 0;
function begin({ index, instant, state }) {
  cancelTouch();
  if (index) entrance.finish();
  const ticket = ++routeSerial;
  if (index === 1) {
    if (journey.inside && !gallery && catalogSettled) loadCatalog();
    gallery?.prime(state.photo);
  }
  const folding = (!$('#gallery').hidden && gallery?.hide(quad(), instant)) || panels.hide();
  hoverPoint = null;
  aim(0);
  body.classList.remove('dragging');
  tabs.forEach((tab, i) => {
    if (i === index) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  phase('moving');
  const fly = () => {
    if (ticket !== routeSerial) return;
    crossing = false;
    controls.fly(index, state.angles, instant);
  };
  crossing = Boolean(folding);
  if (folding) folding.then(fly);
  else fly();
}
function arrive() {
  journey.arrived();
  const i = journey.index,
    stop = journey.station;
  if (journey.inside) {
    phase('reading');
    if (i === 1) {
      if (gallery) gallery.show(quad(), journey.state);
      else journey.close();
    } else panels.show(stop, journey.state);
  } else if (i) {
    $('.station .latin').textContent = stop.en;
    $('.station .latin').dataset.number = '0' + i + ' / 05';
    $('.station h2').textContent = stop.name;
    $('#enter span').textContent = i === 1 && catalogSettled && !gallery ? '重新加载影集' : stop.action;
    prior.title = '上一站 · ' + stations[i - 1].name;
    prior.setAttribute('aria-label', prior.title);
    after.title = stations[i + 1] ? '下一站 · ' + stations[i + 1].name : '回到全景';
    after.setAttribute('aria-label', after.title);
    phase('near');
    if (keyboard()) enter.focus({ preventScroll: true });
  } else {
    phase('home');
    if (keyboard()) tabs[0].focus({ preventScroll: true });
  }
}
function frame(now) {
  if (document.hidden) return;
  const dt = last ? clamp((now - last) * 0.001, 0, 0.052) : 0.016;
  last = now;
  if (!motion.preference.matches) clock += dt;
  if (hoverPoint && graphics && !journey.inside && !journey.moving) {
    aim(graphics.hit(...hoverPoint, journey.index));
    hoverPoint = null;
  }
  const locked = journey.moving || journey.inside;
  const { moving, settled, pose } = controls.advance(dt, locked);
  const { state, changing } = atmosphere.step(dt, clock, journey.index, controls.hovered);
  const surface = panels.step(dt);
  const approach = entrance.step(now, graphics?.presented || body.classList.contains('fallback'));
  const positions = graphics?.pose({
    ...pose,
    time: clock,
    life: state,
    reading: surface.reading,
    approach,
  });
  const ready =
    !entrance.active() && (graphics || staticAccess) && (journey.key !== 'gallery' || catalogSettled);
  if (journey.moving && settled && ready && !crossing) arrive();
  const fade = clamp((1 - pose.weights[0]) * 3, 0, 1);
  if (
    (entrance.active() && (graphics || staticAccess)) ||
    changing ||
    surface.moving ||
    moving ||
    (journey.moving && ready) ||
    (graphics && !journey.inside && !motion.preference.matches)
  )
    wake();
  return () => {
    surface.commit();
    atmosphere.position(
      positions,
      journey.index,
      !!graphics && !journey.moving && !journey.inside && !controls.dragging,
    );
    if (fade < 1) markers(positions?.nav, 1 - fade);
    else $('#points').style.opacity = '0';
    intro.style.setProperty('--intro', 1 - fade);
    intro.style.setProperty('--rise', -fade * 27 + 'px');
    body.classList.toggle('off-axis', controls.offAxis);
  };
}

// Pointer capture starts after the threshold, so a click and a look-around are exclusive.
const canExplore = () => graphics && !journey.inside && !journey.moving;
const cancelTouch = bindTouch(stage, journey, controls, () => !!graphics);
const tilt = bindTilt($('#tilt'), controls, motion.preference, atmosphere.feedback, canExplore);
function resetPointer() {
  hoverPoint = null;
  aim(0);
  controls.track(0, 0);
}
canvas.addEventListener('pointerdown', (e) => {
  ignoreClick = false;
  if (canExplore() && !asTouch(e)) controls.down(e);
});
canvas.addEventListener('pointermove', (e) => {
  if (!canExplore() || asTouch(e)) return;
  if (!e.buttons && controls.dragging) lift(e);
  if (controls.move(e)) {
    pins.forEach((pin) => pin.classList.remove('aiming'));
    ignoreClick = true;
    hoverPoint = null;
    body.classList.add('dragging');
    body.classList.remove('aim');
    return;
  }
  controls.track(
    clamp((2 * e.clientX) / innerWidth - 1, -1, 1),
    clamp(1 - (2 * e.clientY) / innerHeight, -1, 1),
  );
  hoverPoint = [e.clientX, e.clientY];
  wake();
});
canvas.addEventListener('pointerleave', (e) => {
  hoverPoint = null;
  if (e.pointerType === 'touch') return;
  if (e.relatedTarget?.closest?.('.object,#channel')) aim(0);
  else if (!controls.dragging && !e.relatedTarget?.closest?.('.pin')) resetPointer();
});
function lift(e) {
  if (controls.up(e, e.type !== 'pointerup')) ignoreClick = true;
  body.classList.remove('dragging');
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, lift);
canvas.onclick = (e) => {
  if (ignoreClick || !canExplore()) return;
  const index = graphics.hit(e.clientX, e.clientY, journey.index);
  if (!index) return;
  if (index === journey.index) journey.open();
  else journey.visit(stations[index].id);
};
window.addEventListener('blur', () => {
  controls.cancelDrag();
  resetPointer();
  body.classList.remove('dragging');
});
document.addEventListener(
  'pointerdown',
  () => {
    byKeyboard = false;
  },
  true,
);
window.addEventListener(
  'wheel',
  (e) => {
    if (entrance.active() || (journey.inside && !journey.moving)) return;
    byKeyboard = false;
    controls.wheel(e, journey.moving);
  },
  { passive: false },
);
function resetView() {
  tilt.reset();
  resetPointer();
  controls.recenter();
  if (!motion.preference.matches)
    $('#centerView svg').animate(
      [{ transform: 'rotate(-90deg) scale(.68)' }, { transform: 'rotate(0) scale(1)' }],
      { duration: 440, easing: 'cubic-bezier(.2,.76,.27,1)' },
    );
}
$('#centerView').onclick = resetView;
$('#scrollHint').onclick = () => journey.step(1);
$('#enter').onclick = journey.open;
prior.onclick = () => journey.step(-1);
after.onclick = () => (journey.index === stops.length ? journey.home() : journey.step(1));
$('#back').onclick = $('#exit').onclick = journey.home;
$('#fold').onclick = journey.close;
$('.logo').onclick = (e) => {
  e.preventDefault();
  journey.home();
};
tabs.forEach((button) => (button.onclick = () => journey.visit(button.dataset.go)));
document.addEventListener('keydown', (e) => {
  if (entrance.active() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  byKeyboard = true;
  if (journey.inside && !journey.moving) {
    if (journey.key === 'gallery') gallery.key(e);
    else if (e.key === 'Escape') {
      e.preventDefault();
      journey.close();
    } else panels.key(e);
    return;
  }
  if (e.repeat) return;
  if (e.key === 'Escape' || e.key === 'Home') journey.home();
  else if (e.key === 'ArrowUp' || e.key === 'PageUp') journey.step(-1);
  else if (e.key === 'ArrowDown' || e.key === 'PageDown') journey.step(1);
  else if (e.key.toLowerCase() === 'r' && !journey.moving) resetView();
  else if (e.key === 'Enter' && e.target === body && !journey.moving) journey.open();
  else return;
  e.preventDefault();
});

$('#full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    atmosphere.feedback('浏览器未允许全屏');
  }
};
document.addEventListener('fullscreenchange', () => {
  const full = !!document.fullscreenElement;
  const el = $('#full');
  el.setAttribute('aria-label', (el.title = full ? '退出全屏' : '进入全屏'));
  el.querySelector('use').setAttribute('href', full ? '#contract' : '#expand');
});
function fallback(error) {
  console.warn('切换至静态视图', error);
  graphics?.dispose();
  graphics = null;
  staticAccess = true;
  body.classList.remove('ready', 'rendered');
  body.classList.add('fallback');
  tilt.suspend();
  atmosphere.staticView();
  showStatus();
  wake();
}
window.addEventListener('resize', fit);
window.addEventListener('pageshow', wake);
window.addEventListener('pagehide', (e) => {
  if (!e.persisted) graphics?.dispose();
});
motion.preference.addEventListener('change', wake);
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  fallback('WebGL 上下文失效');
});
function showStatus() {
  const note = $('#status');
  const pending = staticAccess && !graphics && !body.classList.contains('fallback');
  const failed = catalogSettled && !gallery;
  note.classList.toggle('preparing', pending && !failed);
  note.textContent = failed
    ? '影集暂未加载，点击摄影重试'
    : pending
      ? '正在加载三维房间，可先浏览栏目'
      : body.classList.contains('fallback')
        ? '静态视图 · 仍可浏览全部栏目'
        : '';
}
function enableRoom() {
  staticAccess = true;
  if (graphics) {
    body.classList.add('ready');
    body.classList.remove('rendered');
  }
  showStatus();
  wake();
}
document.addEventListener('room-entered', enableRoom, { once: true });
const allowStatic = entrance.active() ? null : setTimeout(enableRoom, 10000);
fit();
markers(null, 1);
journey.start();
async function loadCatalog() {
  catalogSettled = false;
  showStatus();
  try {
    gallery = await createGallery({
      motion,
      exit: journey.home,
      byKeyboard: keyboard,
      remember: journey.remember,
    });
    if (journey.index === 1) gallery.prime(journey.state.photo);
  } catch (error) {
    console.warn('影集加载失败', error);
  } finally {
    catalogSettled = true;
    showStatus();
    if (journey.key === 'easel' && !gallery) $('#enter span').textContent = '重新加载影集';
    wake();
  }
}
loadCatalog();
entrance.report(3);
// Let the compositor present the doors before a cold graphics driver starts.
const firstPaint = entrance.active()
  ? new Promise((resolve) =>
      motion.schedule(() => {
        motion.schedule(() => {
          resolve();
        });
      }),
    )
  : null;
Promise.all([import('./room.js'), firstPaint])
  .then(([module]) => module.openRoom(canvas, entrance.report))
  .then((room) => {
    if (body.classList.contains('fallback')) {
      room.dispose();
      return;
    }
    graphics = room;
    entrance.report(93);
    if (entrance.active()) body.classList.add('rendered');
    else enableRoom();
    wake();
  })
  .catch(fallback)
  .finally(() => clearTimeout(allowStatic));
