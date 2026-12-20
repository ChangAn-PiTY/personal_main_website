import { clamp, stations } from './stations.js';

// One spring per destination. When interrupted, every spring keeps its velocity.
// The camera uses the normalised weights instead of restarting a tween.
export function createControls(motion, wake, step, save) {
  const springs = motion.createSprings();
  const { spring } = springs;
  const weights = stations.map((_, i) => spring(i === 0 ? 1 : 0, 8.1, 0.81));
  const pointerX = spring(0, 8, 0.86),
    pointerY = spring(0, 8, 0.86);
  const yaw = spring(0, 16, 0.83),
    pitch = spring(0, 16, 0.83);
  const light = spring(0, 15, 0.77);
  let current = 0,
    drag = null,
    offsetX = 0,
    offsetY = 0,
    illuminated = 0,
    hovered = 0;
  let impulse = 0,
    last = 0,
    latch = 0,
    release = 0;
  const zero = (s) => {
    s.v = 0;
    s.value = s.target;
  };
  const limits = () => (current ? [9, 6] : [innerWidth < innerHeight ? 31 : 17, 10]);
  let panStart = null;
  function beginPan() {
    panStart = yaw.target;
    aim(0);
    track(0, 0);
  }
  function pan(distance) {
    if (panStart === null) return;
    angles(panStart + (distance / innerWidth) * 62, pitch.target);
    wake();
  }
  function endPan(cancelled) {
    if (panStart === null) return;
    panStart = null;
    angles(yaw.target + (cancelled ? 0 : yaw.v * 0.045), pitch.target);
    save({ angles: [yaw.target, pitch.target] });
    wake();
  }
  function preview(distance) {
    cancelWheel();
    const next = current + Math.sign(distance);
    if (distance && stations[next]) {
      const amount = Math.min(0.16, Math.abs(distance) / 570);
      weights[current].target = 1 - amount;
      weights[next].target = amount;
    }
    wake();
  }
  function angles(horizontal, vertical) {
    const [a, b] = limits();
    yaw.target = clamp(horizontal, -a, a);
    pitch.target = clamp(vertical, -b, b);
  }
  function aim(i) {
    hovered = i;
    if (i) illuminated = i;
    light.target = i ? 1 : 0;
    wake();
  }
  function reset() {
    drag = null;
    pointerX.target = pointerY.target = offsetX = offsetY = 0;
    angles(0, 0);
    aim(0);
    wake();
  }
  function recenter() {
    reset();
    yaw.v = pitch.v = 0;
    save({ angles: [0, 0] });
  }
  function setWeights() {
    weights.forEach((s, i) => {
      s.target = i === current ? 1 : 0;
    });
  }
  function cancelWheel() {
    clearTimeout(release);
    impulse = 0;
    setWeights();
  }
  function fly(index, restore, instant = false) {
    current = index;
    cancelWheel();
    reset();
    if (restore) angles(...restore);
    if (instant) [...weights, yaw, pitch, pointerX, pointerY, light].forEach(zero);
    wake();
  }
  function wheel(e, travelling) {
    if (e.ctrlKey || e.metaKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    if (drag) return;
    const now = performance.now(),
      elapsed = now - last,
      dir = Math.sign(e.deltaY);
    last = now;
    if (elapsed > 195 || dir !== latch) latch = 0;
    if (latch) return;
    const to = current + dir;
    if (!stations[to]) {
      cancelWheel();
      wake();
      return;
    }
    if (elapsed > 195 || Math.sign(impulse) !== dir) impulse = 0;
    impulse += e.deltaY * (e.deltaMode === 1 ? 19 : e.deltaMode === 2 ? innerHeight : 1);
    clearTimeout(release);
    if (Math.abs(impulse) >= 68) {
      latch = dir;
      step(dir);
      return;
    }
    // A partial gesture borrows at most 9 percent from the next stop.
    if (!travelling) {
      setWeights();
      weights[to].target = Math.abs(impulse) / 750;
      weights[current].target = 1 - weights[to].target;
    }
    release = setTimeout(() => {
      cancelWheel();
      wake();
    }, 160);
    wake();
  }
  function down(e) {
    if (e.button !== 0 || !e.isPrimary || e.pointerType === 'touch') return;
    drag = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      yaw: yaw.target,
      pitch: pitch.target,
      moved: false,
    };
  }
  function move(e) {
    if (drag && !(e.buttons & 1)) drag = null;
    if (drag && drag.id === e.pointerId) {
      const dx = e.clientX - drag.startX,
        dy = e.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return false;
      if (!drag.moved) {
        drag.moved = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        aim(0);
      }
      angles(drag.yaw + (dx / innerWidth) * 59, drag.pitch - (dy / innerHeight) * 33);
      offsetX = offsetY = 0;
      wake();
      return true;
    }
    return false;
  }
  function up(e, cancelled = false) {
    if (!drag || drag.id !== e.pointerId) return false;
    const dragged = drag.moved;
    drag = null;
    if (dragged) {
      const k = cancelled ? 0 : 0.038;
      angles(yaw.target + yaw.v * k, pitch.target + pitch.v * k);
      save({ angles: [yaw.target, pitch.target] });
      wake();
    }
    return dragged;
  }
  function track(x, y) {
    offsetX = x;
    offsetY = y;
    wake();
  }
  function advance(dt, locked) {
    const enabled = !locked && !motion.preference.matches && !drag?.moved;
    pointerX.target = enabled ? offsetX : 0;
    pointerY.target = enabled ? offsetY : 0;
    const moving = springs.advance(dt);
    const settled = weights.every(
      (s, i) => Math.abs(s.value - (current === i ? 1 : 0)) < 0.004 && Math.abs(s.v) < 0.046,
    );
    return {
      moving,
      settled,
      pose: {
        weights: weights.map((s) => s.value),
        x: pointerX.value,
        y: pointerY.value,
        yaw: clamp(yaw.value, -32, 32),
        pitch: clamp(pitch.value, -11, 11),
        hover: light.value,
        aim: illuminated,
      },
    };
  }
  return {
    fly,
    beginPan,
    pan,
    endPan,
    preview,
    advance,
    aim,
    wheel,
    down,
    move,
    up,
    track,
    recenter,
    get hovered() {
      return hovered;
    },
    get dragging() {
      return panStart !== null || !!drag?.moved;
    },
    cancelDrag() {
      drag = null;
      aim(0);
      track(0, 0);
    },
    get offAxis() {
      return Math.abs(yaw.value) + Math.abs(pitch.value) > 2.6;
    },
  };
}
