(() => {
  "use strict";
  const { schedule, preference } = window.PortfolioMotion;
  const hero = document.querySelector(".hero");
  const field = hero.querySelector(".dot-field");
  const ctx = field.getContext("2d");
  const glass = hero.querySelector(".glass");
  const sculpture = hero.querySelector(".sculpture");
  const label = hero.querySelector(".form-count");
  const nav = document.querySelector(".nav");
  let render;
  function initMaterial() {
    try {
      render = window.PortfolioGlass?.build(glass);
    } catch (error) {
      console.warn("WebGL unavailable", error);
    }
    sculpture.disabled = !render;
  }
  initMaterial();
  glass.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    render = null;
    sculpture.disabled = true;
  });
  glass.addEventListener("webglcontextrestored", () => {
    initMaterial();
    lastPose = [];
    schedule(frame);
  });

  // Every input uses the same spring state, including a drag caught mid-flight.
  const { spring, advance } = window.PortfolioMotion.createSprings();
  const tilt = [spring(0, 11), spring(0, 11)];
  const drag = [spring(0, 17), spring(0, 17)];
  const rotation = spring(0, 8, 0.76);
  const forms = [spring(1, 8, 1), spring(0, 8, 1), spring(0, 8, 1)];
  const highlight = spring(0, 15);
  const cursor = [spring(0, 28), spring(0, 28)];
  const poses = [
    [-0.49, 0.24, 0.55],
    [0.43, -0.48, -0.65],
    [0.55, 0.33, 0.14],
  ];
  const clamp = (v, limit = 1) => Math.max(-limit, Math.min(limit, v));

  let width,
    height,
    size,
    pixelRatio,
    center,
    grid = [],
    pulses = [],
    heroVisible = true;
  function measure() {
    const bounds = hero.getBoundingClientRect();
    const lens = sculpture.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    size = Math.min(1450, Math.ceil(lens.width * Math.min(2, Math.max(1.4, devicePixelRatio))));
    center = {
      x: lens.left - bounds.left + lens.width / 2,
      y: lens.top - bounds.top + lens.height / 2,
      r: lens.width / 2,
    };
    pixelRatio = Math.min(2, devicePixelRatio);
    field.width = width * pixelRatio;
    field.height = height * pixelRatio;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    grid = [];
    const step = width < 700 ? 16 : 21;
    for (let y = (height % step) * 0.5; y < height; y += step) {
      for (let x = (width % step) * 0.5; x < width; x += step) {
        const distance = Math.hypot(x - center.x, y - center.y) / center.r;
        const focus = Math.exp(-Math.pow((distance - 1.03) * 1.88, 2));
        const accent = 0.5 + 0.5 * Math.cos((y / height) * 7 - (x / width) * 4);
        grid.push({ x, y, strength: 0.105 + 0.22 * focus + 0.06 * accent });
      }
    }
    schedule(frame);
  }

  function ripple(x, y) {
    if (preference.matches) return;
    pulses.push({ x, y, start: performance.now() });
    if (pulses.length > 3) pulses.shift();
    schedule(frame);
  }
  function drawGrid(time) {
    ctx.clearRect(0, 0, width, height);
    pulses = pulses.filter((p) => time - p.start < 1360);
    const h = highlight.value;
    const px = cursor[0].value,
      py = cursor[1].value;
    const heroBox = hero.getBoundingClientRect();
    const navBox = nav?.getBoundingClientRect();
    for (const point of grid) {
      const { x, y, strength } = point;
      // R2-MAT-02: decorative dots must not form a second current-page marker
      // around the navigation. Keep the outer dot field and the real 4px dot.
      if (
        navBox &&
        x >= navBox.left - heroBox.left - 18 &&
        x <= navBox.right - heroBox.left + 18 &&
        y >= navBox.top - heroBox.top - 18 &&
        y <= navBox.bottom - heroBox.top + 18
      )
        continue;
      const dx = px - x,
        dy = py - y;
      const pull = h * Math.max(0, 1 - (dx * dx + dy * dy) / 35000) ** 3;
      let sx = x + dx * pull * 0.38,
        sy = y + dy * pull * 0.38,
        energy = pull;
      for (const wave of pulses) {
        const t = Math.max(0, (time - wave.start) / 1360);
        const distance = Math.hypot(x - wave.x, y - wave.y);
        const delta = distance - (1 - (1 - t) ** 2) * Math.max(width * 0.85, 540);
        if (Math.abs(delta) > 130) continue;
        const e = (1 - t) ** 2 * Math.exp(-(delta * delta) / 3100);
        const impulse = (e * 19 * Math.sin(delta * 0.043)) / Math.max(1, distance);
        sx += (x - wave.x) * impulse;
        sy += (y - wave.y) * impulse;
        energy += e;
      }
      ctx.fillStyle = energy > 0.4 ? "#c66136" : "#48535d";
      ctx.globalAlpha = Math.min(0.95, strength + energy * 0.7);
      const radius = 0.86 + energy * 1.75;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  let last = 0;
  let lastPose = [];
  function frame(time) {
    if (!heroVisible) return;
    const moving = advance(Math.min(0.045, (time - last) / 1000));
    last = time;
    const weights = forms.map((state) => state.value);
    const angles = [0, 1, 2].map((k) =>
      poses.reduce((sum, pose, i) => sum + pose[k] * weights[i], 0),
    );
    angles[0] += tilt[1].value * 0.29 + drag[0].value;
    angles[1] += tilt[0].value * 0.38 + drag[1].value;
    angles[2] += rotation.value;
    const pointer = tilt.map((s) => s.value);
    return () => {
      drawGrid(time);
      // Cursor-only frames update the grid without repainting the sculpture.
      const pose = [size, ...angles, ...weights, ...pointer];
      if (!lastPose.length || pose.some((value, i) => Math.abs(value - lastPose[i]) > 0.0001)) {
        render?.({ angles, weights, pointer, size });
        lastPose = pose;
      }
      if (moving || pulses.length) schedule(frame);
    };
  }

  let active = 0;
  function change(step) {
    active = (active + step + forms.length) % forms.length;
    forms.forEach((state, i) => {
      state.target = Number(i === active);
    });
    drag.forEach((state) => (state.target = 0));
    rotation.target += Math.PI * 2 * step;
    label.textContent = "0" + (active + 1) + " / 03";
    sculpture.setAttribute("aria-label", "变换玻璃形态，当前为" + ["回环", "涟漪", "光圈"][active]);
    if (!preference.matches)
      label.animate(
        [
          { opacity: 0, translate: "0 6px" },
          { opacity: 1, translate: "0 0" },
        ],
        { duration: 380 },
      );
    ripple(center.x, center.y);
    schedule(frame);
  }
  function release() {
    highlight.target = 0;
    tilt[0].target = tilt[1].target = 0;
    schedule(frame);
  }
  function track(event) {
    if (!heroVisible || preference.matches) return;
    const x = event.clientX,
      y = event.clientY + scrollY;
    if (!highlight.target) {
      cursor[0].value = x;
      cursor[1].value = y;
    }
    cursor[0].target = x;
    cursor[1].target = y;
    if (event.target.closest("[data-liquid]")) {
      highlight.target = 0.63;
      schedule(frame);
      return;
    }
    highlight.target = 1;
    tilt[0].target = clamp((x - center.x) / center.r);
    tilt[1].target = clamp((y - center.y) / center.r);
    schedule(frame);
  }
  let hold = null,
    moved = false;
  document.addEventListener("pointermove", track, { passive: true });
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (event.target.closest("[data-liquid]")) track(event);
    },
    { passive: true },
  );
  document.documentElement.addEventListener("pointerleave", release);
  hero.addEventListener("pointerdown", (e) => {
    if (e.target.closest("a,button")) return;
    ripple(e.clientX, e.clientY + scrollY);
  });
  sculpture.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    moved = false;
    hold = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      pitch: drag[0].value,
      yaw: drag[1].value,
    };
    sculpture.setPointerCapture(event.pointerId);
  });
  sculpture.addEventListener("pointermove", (event) => {
    if (!hold || hold.id !== event.pointerId) return;
    const dx = event.clientX - hold.x,
      dy = event.clientY - hold.y;
    if (Math.hypot(dx, dy) > 5) moved = true;
    if (!moved) return;
    drag[0].target = hold.pitch + (dy / center.r) * 2.3;
    drag[1].target = hold.yaw + (dx / center.r) * 2.3;
    schedule(frame);
  });
  // A drag can suppress the next synthesized touch click. Resolve taps on release.
  sculpture.addEventListener("pointerup", (event) => {
    if (!hold || hold.id !== event.pointerId || moved) return;
    if (Math.hypot(event.clientX - hold.x, event.clientY - hold.y) <= 5) change(1);
  });
  sculpture.addEventListener("lostpointercapture", (event) => {
    if (hold?.id === event.pointerId) hold = null;
  });
  document.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "mouse") release();
  });
  document.addEventListener("pointercancel", release);
  sculpture.addEventListener("click", (event) => {
    if (!event.detail) change(1);
  });
  sculpture.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      change(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
  preference.addEventListener("change", () => {
    pulses = [];
    release();
  });
  window.addEventListener("blur", release);
  if (window.IntersectionObserver)
    new IntersectionObserver(
      ([entry]) => {
        heroVisible = entry.isIntersecting;
        if (heroVisible) {
          measure();
          schedule(frame);
        }
      },
      { threshold: 0 },
    ).observe(hero);
  new ResizeObserver(measure).observe(hero);
  window.addEventListener("resize", measure);
  measure();
})();

