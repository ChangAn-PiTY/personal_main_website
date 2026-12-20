// Shared lifecycle for all pages. Frame tasks read first and return a write callback.
(() => {
  "use strict";
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const pending = new Set();
  let frameId = 0;

  function flush(time) {
    frameId = 0;
    const tasks = [...pending];
    pending.clear();
    const changes = tasks.map((read) => read(time));
    for (const write of changes) write?.();
  }

  function schedule(read) {
    if (read) pending.add(read);
    if (!frameId && !document.hidden) frameId = requestAnimationFrame(flush);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cancelAnimationFrame(frameId);
      frameId = 0;
    } else if (pending.size) schedule();
  });

  // Independent spring groups use the same integration and motion preference.
  function createSprings() {
    const springs = [];
    function spring(value, frequency = 15, damping = 0.83) {
      const state = { value, target: value, v: 0, frequency, damping };
      springs.push(state);
      return state;
    }
    function advance(dt) {
      let dirty = false;
      for (const state of springs) {
        const { target, frequency: w, damping: k } = state;
        if (state.value === target && !state.v) continue;
        for (let t = dt; t > 0; t -= 0.008) {
          const step = Math.min(t, 0.008);
          state.v += ((target - state.value) * w * w - 2 * k * w * state.v) * step;
          state.value += state.v * step;
        }
        if (
          preference.matches ||
          (Math.abs(target - state.value) < 0.0004 && Math.abs(state.v) < 0.002)
        ) {
          state.value = target;
          state.v = 0;
        } else dirty = true;
      }
      return dirty;
    }

    return { spring, advance };
  }

  // A single observer and a single animation per target. CSS stays readable before JS.
  const selector = [
    "[data-reveal]",
    ".section-head",
    ".reel-heading",
    ".home-about",
    ".service-item",
    ".contact-direct",
    ".subhead",
    ".about-hero",
    ".about-section",
    ".art-page > .art-text",
    ".art-detail",
    ".page-cta",
    ".library-section-head",
    ".sample-photo",
    ".bili-feature",
    ".bili-row",
    ".empty-feature",
  ].join(",");
  const observed = new Set();
  const entering = new Set();

  // Transforms affect intersection geometry. Ignore temporary exits until the
  // element has landed, then sample its untransformed position once.
  function onLanding(event) {
    const target = event.target;
    if (event.animationName !== "rise" || !entering.delete(target)) return;
    if (!observed.has(target) || !observer) return;
    observer.unobserve(target);
    observer.observe(target);
  }
  document.addEventListener("animationend", onLanding);
  document.addEventListener("animationcancel", onLanding);
  let observer;
  const inViewTransition = () =>
    Boolean(document.activeViewTransition) ||
    (() => {
      try {
        return document.documentElement.matches(":active-view-transition");
      } catch {
        return false;
      }
    })();

  function refresh() {
    if (preference.matches || !window.IntersectionObserver) return;
    if (!observer) {
      observer = new IntersectionObserver((entries, source) => {
        if (source !== observer) return;
        const arriving = inViewTransition();
        for (const { target, isIntersecting } of entries) {
          if (!observed.has(target) || entering.has(target)) continue;
          if (isIntersecting && !target.classList.contains("entered")) {
            // A cross-document view transition snapshots the new page while
            // its reveal animation is still at opacity 0. Keep that first
            // viewport complete and visible; later scroll reveals still run.
            if (arriving) target.classList.add("instant");
            else entering.add(target);
          }
          target.classList.toggle("entered", isIntersecting);
        }
      });
    }
    for (const target of observed) {
      if (target.isConnected) continue;
      observer.unobserve(target);
      observed.delete(target);
      entering.delete(target);
      target.classList.remove("entered");
    }
    for (const target of document.querySelectorAll(selector)) {
      if (observed.has(target) || target.parentElement.closest(selector)) continue;
      observed.add(target);
      observer.observe(target);
    }
  }

  function resetReveals() {
    if (preference.matches) {
      for (const animation of document.getAnimations()) animation.cancel();
    }
    observer?.disconnect();
    observer = null;
    for (const target of observed) target.classList.remove("entered");
    observed.clear();
    entering.clear();
    refresh();
  }

  preference.addEventListener("change", resetReveals);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) resetReveals();
  });
  window.PortfolioMotion = Object.freeze({
    preference,
    schedule,
    createSprings,
    refresh,
    get started() {
      return Boolean(observer);
    },
  });
  refresh();
})();
