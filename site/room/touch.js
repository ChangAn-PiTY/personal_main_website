import { clamp } from './stations.js';

// The local phone review frame also accepts a mouse for desktop inspection.
const simulation = window !== window.top && new URLSearchParams(location.search).has('previewTouch');
export const asTouch = (e) => e.pointerType === 'touch' || (simulation && e.pointerType === 'mouse');

// Claim exactly one axis after tap slop. A preview never changes browser history.
export function bindTouch(stage, journey, controls, live) {
  let gesture = null,
    blockTap = false;
  function reset() {
    if (gesture?.axis === 'y') controls.preview(0);
    if (gesture?.axis === 'x') controls.endPan(true);
    gesture = null;
    document.body.classList.remove('dragging');
  }
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (!asTouch(e) || e.button !== 0) return;
      if (!e.isPrimary) {
        reset();
        blockTap = true;
        return;
      }
      blockTap = false;
      if (journey.inside || e.target.closest('.station,.return,#guide,a')) return;
      gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null, t: e.timeStamp };
    },
    true,
  );
  stage.addEventListener(
    'pointermove',
    (e) => {
      if (!gesture || gesture.id !== e.pointerId) return;
      const dx = e.clientX - gesture.x,
        dy = e.clientY - gesture.y;
      if (!gesture.axis) {
        if (Math.hypot(dx, dy) < 9) return;
        blockTap = true;
        gesture.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        stage.setPointerCapture(e.pointerId);
        if (gesture.axis === 'x') {
          if (!live() || journey.moving) {
            reset();
            return;
          }
          controls.beginPan();
          document.body.classList.add('dragging');
        }
      }
      if (gesture.axis === 'x') controls.pan(dx);
      else if (!journey.moving) controls.preview(-dy);
    },
    true,
  );
  stage.addEventListener(
    'pointerup',
    (e) => {
      if (!gesture || gesture.id !== e.pointerId) return;
      const dy = gesture.y - e.clientY;
      const threshold = clamp(innerHeight * 0.085, 44, 78);
      const swipe =
        gesture.axis === 'y' &&
        (Math.abs(dy) >= threshold ||
          (Math.abs(dy) > 29 && Math.abs(dy) / (e.timeStamp - gesture.t + 1) > 0.48));
      if (gesture.axis === 'x') controls.endPan(false);
      gesture = null;
      document.body.classList.remove('dragging');
      if (swipe) journey.step(Math.sign(dy));
      controls.preview(0);
    },
    true,
  );
  stage.addEventListener('pointercancel', reset, true);
  stage.addEventListener('lostpointercapture', (e) => {
    if (e.target === stage && gesture?.id === e.pointerId) reset();
  });
  stage.addEventListener(
    'click',
    (e) => {
      if (blockTap && e.detail) {
        e.stopImmediatePropagation();
        e.preventDefault();
        blockTap = false;
      }
    },
    true,
  );
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (!asTouch(e)) blockTap = false;
    },
    true,
  );
  window.addEventListener('blur', reset);
  window.addEventListener('resize', reset);
  return reset;
}

// No sensor listeners, permission prompts or saved authorization on initial load.
export function bindTilt(button, controls, preference, feedback, live) {
  let active = false,
    waiting = false,
    baseline = null,
    timer,
    epoch = 0;
  const event = 'deviceorientation';
  function label() {
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-busy', String(waiting));
    button.setAttribute(
      'aria-label',
      (button.title = active ? '关闭重力感应' : waiting ? '取消重力感应' : '开启重力感应'),
    );
  }
  function reset() {
    baseline = null;
    controls.track(0, 0);
  }
  function stop(text) {
    epoch++;
    clearTimeout(timer);
    removeEventListener(event, orient);
    active = waiting = false;
    reset();
    label();
    if (text) feedback(text);
  }
  function orient(e) {
    if (!Number.isFinite(e.beta) || !Number.isFinite(e.gamma) || document.hidden) return;
    if (!active) {
      clearTimeout(timer);
      active = true;
      waiting = false;
      label();
      feedback('感应已开启，轻倾手机环顾');
    }
    if (!live() || controls.dragging) {
      baseline = null;
      return;
    }
    const rotation = ((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI) / 180;
    const beta = (e.beta * Math.PI) / 180,
      gamma = (e.gamma * Math.PI) / 180;
    // Project the gravity vector into the screen axes, avoiding roll wrap at ±90°.
    const sx = Math.sin(gamma) * Math.cos(beta),
      sy = Math.sin(beta),
      depth = Math.cos(gamma) * Math.cos(beta);
    const x = sx * Math.cos(rotation) + sy * Math.sin(rotation);
    const y = sy * Math.cos(rotation) - sx * Math.sin(rotation);
    const pitch = Math.atan2(y, depth);
    baseline ??= { x, pitch };
    const delta = pitch - baseline.pitch;
    controls.track(
      clamp((x - baseline.x) * 5, -1, 1),
      clamp(-Math.atan2(Math.sin(delta), Math.cos(delta)) * 4, -1, 1),
    );
  }
  button.onclick = async () => {
    if (active || waiting) return stop('已关闭感应，仍可滑动环顾');
    if (preference.matches) return feedback('系统已开启减少动态效果，请滑动环顾');
    const api = window.DeviceOrientationEvent;
    if (!window.isSecureContext || !api) return feedback('当前环境不支持感应，可左右滑动环顾');
    const id = ++epoch;
    waiting = true;
    label();
    try {
      const access = api.requestPermission ? await api.requestPermission() : 'granted';
      if (id !== epoch) return;
      if (access !== 'granted') return stop('未授权感应，仍可滑动环顾');
      addEventListener(event, orient);
      timer = setTimeout(() => stop('未收到感应数据，可左右滑动环顾'), 3200);
    } catch {
      if (id === epoch) stop('未能启用感应，可左右滑动环顾');
    }
  };
  function suspend() {
    if (active || waiting) stop();
  }
  preference.addEventListener('change', suspend);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) suspend();
  });
  addEventListener('pagehide', suspend);
  addEventListener('resize', () => {
    if (!document.documentElement.hasAttribute('data-compact')) suspend();
    else reset();
  });
  return { reset, suspend };
}
