import { clamp } from './stations.js';
import { createSound } from './sound.js';
import { trackTitle, artist } from './radio-track.js';

// Positions are expressed in Three.js metres. Use the same camera projection for
// hover, keyboard focus, direct activation and the optional exploration markers.
export const interactions = [
  { id: 'lamp', name: '台灯', point: [0.977, 1.454, -5.64], diameter: 0.35, near: [2, 3] },
  { id: 'fan', name: '风扇', point: [0.651, 0.864, -4.978], diameter: 0.54, near: [2, 4] },
  { id: 'cat', name: '小猫', point: [-0.072, 0.979, -4.45], diameter: 0.5, near: [2, 3, 4] },
  { id: 'bell', name: '风铃', point: [4.63, 2.998, -1.781], diameter: 0.51, near: [] },
  {
    id: 'tuner',
    name: '收音机',
    point: [3.704, 0.828, -6.359],
    diameter: 0.102,
    near: [5],
    onlyNear: true,
  },
  {
    id: 'speaker',
    name: '播放音乐',
    point: [3.518, 0.828, -6.374],
    diameter: 0.11,
    near: [5],
    onlyNear: true,
  },
  { id: 'tv', name: '老电视', point: [4.165, 1.319, 0.302], diameter: 0.49, near: [] },
];
const $ = (s) => document.querySelector(s);
const label = (el, text) => el.setAttribute('aria-label', text);
const pressed = (el, on) => el.setAttribute('aria-pressed', String(on));
const ease = (t) => t * t * (3 - 2 * t);
const speeds = [0, 2.55, 6.8, 12.4],
  gears = ['已停转', '微风', '和风', '强风'];

export function createAtmosphere(motion, wake, prepareNight) {
  const keys = Array.from(document.querySelectorAll('.music-key'));
  let musicStatus = 'idle';
  const sound = createSound(musicChanged, (fraction) => {
    for (const b of keys) b.style.setProperty('--remaining', 1 - fraction);
  });
  const state = {
    night: 0,
    bulb: 0,
    gust: 0,
    catAge: 30,
    bellAge: 30,
    swing: 0,
    angle: 0,
    speed: speeds[1],
    screen: 0,
    interference: 0,
    led: 0,
    needle: 0.21,
    press: 0,
  };
  const layer = $('#objects'),
    guide = $('#discover'),
    mode = $('#mode'),
    audio = $('#sound'),
    card = $('#channel');
  const buttons = {};
  let power = false,
    night = false,
    ready = false,
    loading = false,
    show = false,
    grain = 0,
    gear = 1,
    lit = 0;
  let frequency = 0;
  const dialStops = [0.765, 0.382, 0.622, 0.295];
  let radioFocus = false,
    radioAge = 8,
    radioStart = 0.21,
    radioTarget = 0.21,
    notifying;
  const tooltip = (id) =>
    ({
      speaker: musicAction() + ' · ' + trackTitle,
      tuner: '转动调频旋钮',
      lamp: night ? '回到黄昏' : '点亮台灯',
      fan: '风扇 · ' + gears[gear] + '  ›',
      cat: '摸摸小猫',
      bell: '轻拨风铃',
      tv: power ? '关闭电视' : '打开电视',
    })[id];
  function feedback(text) {
    const note = $('#notice');
    note.textContent = text;
    note.classList.add('show');
    clearTimeout(notifying);
    notifying = setTimeout(() => note.classList.remove('show'), 1720);
  }
  function musicAction() {
    return {
      idle: '播放音乐',
      loading: '取消加载',
      playing: '暂停音乐',
      paused: '继续播放',
      error: '重试播放',
    }[musicStatus];
  }
  function musicChanged(status) {
    musicStatus = status;
    const title = tooltip('speaker');
    for (const b of [...keys, buttons.speaker]) {
      pressed(b, status === 'playing');
      b.setAttribute('aria-busy', String(status === 'loading'));
      label(b, title);
    }
    for (const key of keys) key.title = title + ' · ' + artist;
    refresh('speaker');
    if (status === 'playing') feedback(trackTitle + ' · ' + artist);
    if (status === 'paused') feedback('音乐已暂停');
    if (status === 'error') feedback('音乐暂时无法播放，点按音符重试');
    wake();
  }
  function toggleMusic() {
    try {
      sound.toggleMusic(state.night);
    } catch {
      musicChanged('error');
    }
  }
  function refresh(id) {
    const b = buttons[id];
    const title = tooltip(id);
    label(b, title);
    b.querySelector('.callout').textContent = title;
    if (id === 'lamp') {
      pressed(b, night);
      pressed(mode, night);
      mode.setAttribute('aria-busy', String(loading && night));
      label(mode, (mode.title = night ? '切换至黄昏' : '切换至夜晚'));
    }
    if (id === 'tv') pressed(b, power);
    if (id === 'fan') b.dataset.speed = gear;
  }
  async function light() {
    night = !night;
    document.body.dataset.time = night ? 'night' : 'sunset';
    sound.strike('switch');
    wake();
    if (!night || ready || loading) {
      refresh('lamp');
      return;
    }
    loading = true;
    refresh('lamp');
    try {
      await prepareNight();
      ready = true;
    } catch {
      night = false;
      document.body.dataset.time = 'sunset';
      feedback('夜景暂未加载，请再点一次台灯');
    } finally {
      loading = false;
      refresh('lamp');
      wake();
    }
  }
  function tune(active) {
    radioFocus = active;
    radioAge = 0;
    radioStart = state.needle;
    radioTarget = active ? dialStops[frequency] : 0.21;
    if (active) sound.strike('radio');
  }
  function action(id) {
    if (id === 'speaker') return toggleMusic();
    if (id === 'lamp') {
      light();
      return;
    }
    if (id === 'tuner') {
      frequency = (frequency + 1) % dialStops.length;
      tune(true);
    } else if (id === 'fan') {
      gear = (gear + 1) % speeds.length;
      feedback('风扇 · ' + gears[gear]);
      sound.strike('switch');
    } else if (id === 'cat') {
      state.catAge = 0;
      sound.strike('cat');
      if (!motion.preference.matches) {
        const heart = buttons.cat.querySelector('svg');
        heart.getAnimations().forEach((a) => a.cancel());
        heart.animate(
          [
            { opacity: 0, transform: 'translateY(0) scale(.36)' },
            { opacity: 1, transform: 'translateY(-14px) scale(1.16)', offset: 0.26 },
            { opacity: 0, transform: 'translateY(-42px) scale(.76)' },
          ],
          { duration: 1280, easing: 'ease-out' },
        );
      }
    } else if (id === 'bell') {
      state.bellAge = 0;
      sound.strike('bell');
    } else if (id === 'tv') {
      power = !power;
      grain = 0;
      sound.strike('tv');
      card.inert = !power;
    }
    refresh(id);
    wake();
  }
  for (const { id } of interactions) {
    const b = document.createElement('button');
    b.className = 'object';
    b.id = id + 'Object';
    b.innerHTML = '<span class="gem" aria-hidden="true"></span><span class="callout"></span>';
    buttons[id] = b;
    b.onclick = () => action(id);
    if (id === 'speaker') {
      b.querySelector('.gem').outerHTML =
        '<span class="speaker-key"><svg aria-hidden="true" viewBox="0 0 24 24"><path class="play-mark" d="M7 4.8 19 12 7 19.2Z"/><path class="pause-mark" d="M9 6v12M15 6v12"/></svg></span>';
    }
    if (id === 'cat')
      b.insertAdjacentHTML(
        'beforeend',
        '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 21C-9 9 6 -1 12 7C18 -1 33 9 12 21Z"/></svg>',
      );
    if (id === 'lamp') b.addEventListener('pointerenter', () => prepareNight().catch(() => {}));
    layer.append(b);
    refresh(id);
  }
  keys.forEach((b) => (b.onclick = toggleMusic));
  musicChanged('idle');
  guide.onclick = () => {
    show = !show;
    pressed(guide, show);
    layer.classList.toggle('discovering', show);
    guide.querySelector('span').textContent = show ? '收起提示' : '发现互动';
  };
  mode.onclick = light;
  mode.onpointerenter = () => prepareNight()?.catch(() => {});
  audio.onclick = async () => {
    try {
      const on = await sound.toggle();
      pressed(audio, on);
      label(audio, (audio.title = on ? '关闭环境音' : '开启环境音'));
      feedback(on ? '已开启环境音' : '已关闭环境音');
      wake();
    } catch {
      feedback('浏览器未能启动声音，请再试一次');
    }
  };
  function step(dt, time, index, hover) {
    const reduce = motion.preference.matches,
      s = state;
    const approach = (v, target, k) => (reduce ? target : target + (v - target) * Math.exp(-k * dt));
    lit = clamp(lit + (ready && night ? 1 : -1) * (reduce ? 1 : dt / 3), 0, 1);
    s.night = ease(lit);
    s.bulb = approach(s.bulb, night ? 1 : 0, night ? 9 : 3.1);
    s.speed = approach(s.speed, speeds[gear], gear ? 3.7 : 2.8);
    if (!reduce) s.angle = (s.angle + dt * s.speed) % (Math.PI * 2);
    s.catAge += dt;
    s.bellAge += dt;
    grain += dt;
    s.gust = 0.53 * Math.sin(time * 0.72) + 0.29 * Math.sin(time * 1.13) + 0.17 * Math.sin(time * 0.257);
    s.swing = reduce ? 0 : Math.exp(-s.bellAge * 1.1);
    s.screen = approach(s.screen, power ? 1 : 0, power ? 5.5 : 9);
    s.interference = reduce ? 0 : power ? Math.exp(-grain * 2.55) : 1 - s.screen;
    const active = index === 5;
    if (active !== radioFocus) tune(active);
    radioAge += dt;
    const seek = reduce ? 1 : clamp(radioAge / 1.43, 0, 1);
    const playing = musicStatus === 'playing';
    const level = playing && !reduce ? sound.level() : 0;
    const glow = playing ? (active ? 0.78 : 0.53) + 0.46 * level : active ? 1 : hover === 5 ? 0.79 : 0.09;
    s.led = approach(s.led, glow, playing ? 14 : 7);
    s.needle =
      radioStart + (radioTarget - radioStart) * ease(seek) + Math.sin(15 * seek) * seek * (1 - seek) * 0.25;
    s.press = reduce ? 0 : Math.exp(-radioAge * 6) * Math.sin(radioAge * 15);
    if (reduce) {
      s.catAge = 30;
      s.bellAge = 30;
    }
    sound.update(s);
    document.body.classList.toggle('moonlit', s.night > 0.51);
    const changing =
      (!reduce && radioFocus && radioAge < 1.47) ||
      lit !== (night && ready ? 1 : 0) ||
      Math.abs(s.screen - Number(power)) > 0.004 ||
      Math.abs(s.bulb - Number(night)) > 0.005;
    return { state: s, changing };
  }
  function position(projection, index, enabled) {
    const points = projection?.items;
    sound.spatialize(projection?.radio, state.night);
    layer.inert = !enabled;
    if (!points || !enabled) {
      card.classList.remove('on');
      return;
    }
    interactions.forEach(({ id, near, diameter, onlyNear }, i) => {
      const [x, y, unit] = points[i],
        b = buttons[id];
      b.hidden =
        (onlyNear && index === 0) ||
        (index !== 0 && !near.includes(index)) ||
        unit <= 0 ||
        x < 8 ||
        x > innerWidth - 8 ||
        y < 72 ||
        y > innerHeight - 18;
      if (b.hidden) return;
      const width = Math.round(clamp(diameter * unit, 38, index === 0 ? 124 : 161));
      b.style.width = width + 'px';
      b.style.height = Math.round(width * (id === 'cat' ? 0.63 : 1)) + 'px';
      b.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) translate(-50%,-50%)';
      b.classList.toggle('under', y < 143);
    });
    card.classList.toggle('on', power && index === 0 && state.screen > 0.48);
    card.inert = !(power && index === 0 && state.screen > 0.48);
    if (power) {
      const tv = points.at(-1);
      card.style.top = clamp(tv[1] + 92, 120, innerHeight - 98) + 'px';
      card.style.left = clamp(tv[0] - 167, 28, innerWidth - 255) + 'px';
    }
  }
  return {
    step,
    position,
    feedback,
    staticView() {
      night = power = false;
      lit = state.night = 0;
      document.body.dataset.time = 'sunset';
      refresh('lamp');
      refresh('tv');
    },
    acknowledge: () => {
      if (radioFocus) action('tuner');
    },
  };
}
