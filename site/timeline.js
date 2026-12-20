// R3 right-hand reading timeline. One section list lives in site.js; this file
// only renders its current target and owns the candidate gesture state.
(() => {
  "use strict";
  const API = window.PortfolioSections;
  const motion = window.PortfolioMotion;
  if (!API || !motion || !API.sections.length) return;
  const root = document.documentElement;
  const setScrollbarWidth = () => {
    root.style.setProperty(
      "--scrollbar-width",
      `${Math.max(0, window.innerWidth - root.clientWidth)}px`,
    );
  };
  setScrollbarWidth();
  window.addEventListener("resize", setScrollbarWidth);
  const { preference, schedule, createSprings } = motion;
  const CONFIG = Object.freeze({
    holdMs: 180,
    startDistance: 7,
    cancelX: 30,
    cancelY: 28,
    snapDistance: 13,
    hysteresis: 7,
    maxStretch: 0.26,
    stretchSpeed: 2400,
    springFrequency: 25,
    springDamping: 0.82,
    expandFrequency: 30,
    expandDamping: 0.78,
  });

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const hashId = (hash) => {
    if (!hash || hash === "#") return "";
    try {
      return decodeURIComponent(hash.slice(1));
    } catch {
      return hash.slice(1);
    }
  };

  for (const host of document.querySelectorAll("[data-timeline]")) {
    if (!host.dataset.timelineReady) init(host);
  }

  function init(host) {
    const anchors = [...host.querySelectorAll("a[href^='#']")];
    const nodes = [];
    for (const section of API.sections) {
      let node = anchors.find((candidate) => hashId(candidate.hash) === section.id);
      if (!node) {
        node = document.createElement("a");
        node.href = section.hash;
        node.className = "timeline-node";
        const label = document.createElement("b");
        label.textContent = section.label;
        const dot = document.createElement("span");
        dot.className = "timeline-dot";
        node.append(label, dot);
        host.append(node);
      }
      node.classList.add("timeline-node");
      let label = node.querySelector("b");
      if (!label) {
        label = document.createElement("b");
        label.textContent = section.label;
        node.prepend(label);
      }
      let dot = node.querySelector(".timeline-dot") || node.querySelector("span");
      if (!dot) {
        dot = document.createElement("span");
        dot.className = "timeline-dot";
        node.append(dot);
      }
      dot.classList.add("timeline-dot");
      dot.setAttribute("aria-hidden", "true");
      dot.textContent = "";
      nodes.push(node);
    }
    if (!nodes.length) return;

    let track = host.querySelector(":scope > .timeline-track");
    if (!track) {
      track = document.createElement("span");
      track.className = "timeline-track";
      track.setAttribute("aria-hidden", "true");
      const progress = document.createElement("span");
      progress.className = "timeline-progress";
      track.append(progress);
      host.prepend(track);
    }
    let glass = host.querySelector(":scope > .timeline-glass");
    if (!glass) {
      glass = document.createElement("span");
      glass.className = "timeline-glass";
      glass.setAttribute("aria-hidden", "true");
      host.prepend(glass);
    }
    host.dataset.timelineReady = "true";
    host.classList.add("timeline");
    API.registerView(host);

    const { spring, advance } = createSprings();
    const position = spring(0, CONFIG.springFrequency, CONFIG.springDamping);
    const expand = spring(0, CONFIG.expandFrequency, CONFIG.expandDamping);
    const lens = window.createLiquidLens?.(glass) || null;

    let latest = API.getState();
    let nodeCenters = [];
    let trackTop = 0;
    let trackHeight = 0;
    let glassHeight = 24;
    let candidate = null;
    let previewing = false;
    let previewKind = null;
    let press = null;
    let bounds = null;
    let suppressClick = false;
    let retractTarget = null;
    let retractTimer = 0;
    let last = 0;
    let keyboardOrigin = null;
    let labelled = null;

    const idleY = () => trackTop + trackHeight * clamp(latest.progress || 0, 0, 1);
    const nodeIndex = (node) => nodes.indexOf(node);
    const sectionAt = (index) => (index == null ? null : API.sections[index]);

    // A preview can be released outside the rail's box (within its cancel
    // tolerance), so the generated click must be stopped at the window, not
    // only at the timeline. A new pointerdown starts a new gesture.
    window.addEventListener(
      "click",
      (event) => {
        if (!suppressClick || event.detail === 0) return;
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      true,
    );
    document.addEventListener(
      "pointerdown",
      () => {
        suppressClick = false;
      },
      true,
    );

    // A single owner for the name. Pointer hover must not compete with a
    // keyboard preview, and touch does not have a persistent hover state.
    function showLabel(node) {
      if (labelled === node) return;
      labelled?.classList.remove("is-labelled");
      labelled = node;
      labelled?.classList.add("is-labelled");
    }

    function hoverNode(event) {
      if (press || previewing || event.buttons || event.pointerType !== "mouse") return;
      showLabel(event.target.closest(".timeline-node"));
    }

    host.addEventListener("pointerover", hoverNode);
    host.addEventListener("pointermove", hoverNode);
    host.addEventListener("pointerleave", () => {
      if (!previewing) showLabel(null);
    });
    host.addEventListener("focusin", (event) => {
      if (!press && !previewing && event.target.matches(":focus-visible")) {
        showLabel(event.target.closest(".timeline-node"));
      }
    });
    host.addEventListener("focusout", () => {
      if (!previewing) showLabel(null);
    });

    function setCandidate(index) {
      if (candidate === index) return;
      candidate = index;
      showLabel(nodes[index] ?? null);
      nodes.forEach((node, i) => node.classList.toggle("is-candidate", i === index));
      host.dataset.candidate = index == null ? "" : sectionAt(index)?.id || "";
    }

    function stopPreviewVisuals() {
      setCandidate(null);
      delete host.dataset.preview;
      expand.target = 0;
      if (preference.matches) {
        expand.value = 0;
        expand.v = 0;
      }
      schedule(tick);
    }

    function measure() {
      if (!nodes.length) return;
      const hostRect = host.getBoundingClientRect();
      const rects = nodes.map((node) => node.getBoundingClientRect());
      nodeCenters = rects.map((rect) => rect.top + rect.height / 2 - hostRect.top);
      trackTop = nodeCenters[0];
      trackHeight = Math.max(0, nodeCenters.at(-1) - nodeCenters[0]);
      track.style.top = trackTop + "px";
      track.style.height = trackHeight + "px";
      glassHeight = glass.offsetHeight || 24;
      lens?.(glass.offsetWidth, glassHeight);
      if (!previewing && !retractTarget) {
        position.target = idleY();
        if (preference.matches) {
          position.value = position.target;
          position.v = 0;
        }
      }
      schedule(tick);
    }

    function nearestIndex(y) {
      let nearest = 0;
      let best = Infinity;
      for (let i = 0; i < nodeCenters.length; i++) {
        const distance = Math.abs(y - nodeCenters[i]);
        if (distance < best) {
          best = distance;
          nearest = i;
        }
      }
      return nearest;
    }

    function candidateFor(y) {
      const nearest = nearestIndex(y);
      if (candidate == null || nearest === candidate) return nearest;
      const currentY = nodeCenters[candidate];
      const nextY = nodeCenters[nearest];
      const boundary = (currentY + nextY) / 2;
      // Small hysteresis around the boundary prevents target chatter.
      return Math.abs(y - boundary) > CONFIG.hysteresis ? nearest : candidate;
    }

    function withinBounds(clientX, clientY) {
      if (!bounds) return false;
      return (
        clientX >= bounds.left - CONFIG.cancelX &&
        clientX <= bounds.right + CONFIG.cancelX &&
        clientY >= bounds.top - CONFIG.cancelY &&
        clientY <= bounds.bottom + CONFIG.cancelY
      );
    }

    function movePreviewTo(y, clientX, clientY) {
      const clampedY = clamp(y, nodeCenters[0], nodeCenters.at(-1));
      const index = candidateFor(clampedY);
      setCandidate(index);
      const center = nodeCenters[index];
      position.target =
        Math.abs(clampedY - center) <= CONFIG.snapDistance ? center : clampedY;
      expand.target = 1;
      if (preference.matches) {
        position.value = position.target;
        position.v = 0;
        expand.value = 1;
        expand.v = 0;
      }
      schedule(tick);
      void clientX;
      void clientY;
    }

    function updatePointer(clientX, clientY) {
      if (!withinBounds(clientX, clientY)) {
        abortGesture();
        return;
      }
      const y = clientY - (bounds?.top || 0);
      movePreviewTo(y, clientX, clientY);
    }

    function clearRetract() {
      clearTimeout(retractTimer);
      retractTimer = 0;
      retractTarget = null;
    }

    function restorePressFocus() {
      const previous = press.focusBefore;
      if (!host.contains(document.activeElement)) return;
      if (previous === document.body) document.activeElement.blur();
      else if (previous?.isConnected) previous.focus({ preventScroll: true });
    }

    function beginPreview(reason) {
      if (previewing) return;
      if (press) {
        clearTimeout(press.timer);
        press.timer = 0;
      }
      clearRetract();
      previewing = true;
      previewKind = reason;
      host.dataset.preview = "true";
      bounds = host.getBoundingClientRect();
      expand.target = 1;
      if (reason === "pointer" && press) {
        // Pressing a link would normally move focus from the reading context
        // into the rail. A drag is a preview only, so put focus back where it
        // was before exposing candidate information.
        restorePressFocus();
        press.preview = true;
        try {
          host.setPointerCapture(press.id);
          press.capture = true;
        } catch {}
        updatePointer(press.lastX, press.lastY);
      }
      schedule(tick);
    }

    function endKeyboardPreview({ restore = false } = {}) {
      if (!previewing || previewKind !== "keyboard") return;
      if (restore) nodes[keyboardOrigin]?.focus({ preventScroll: true });
      previewing = false;
      previewKind = null;
      keyboardOrigin = null;
      stopPreviewVisuals();
      position.target = idleY();
      if (preference.matches) {
        position.value = position.target;
        position.v = 0;
      }
      schedule(tick);
    }

    function releasePointerCapture() {
      if (!press?.capture) return;
      try {
        host.releasePointerCapture(press.id);
      } catch {}
      press.capture = false;
    }

    function detachWindow() {
      window.removeEventListener("pointermove", onWindowPointerMove);
      window.removeEventListener("pointerup", onWindowPointerUp);
      window.removeEventListener("pointercancel", onWindowPointerCancel);
    }

    function abortGesture() {
      if (press) {
        if (!press.preview) restorePressFocus();
        clearTimeout(press.timer);
        press.timer = 0;
        if (press.node) press.node.classList.remove("is-pressed");
        releasePointerCapture();
      }
      const hadPointer = Boolean(press);
      detachWindow();
      press = null;
      if (hadPointer) suppressClick = true;
      showLabel(null);
      if (previewing) {
        previewing = false;
        previewKind = null;
        stopPreviewVisuals();
      }
      // A cancelled gesture returns to the actual reading position.
      clearRetract();
      position.target = idleY();
      if (preference.matches) {
        position.value = position.target;
        position.v = 0;
      }
      schedule(tick);
    }

    function onWindowPointerMove(event) {
      if (!press || event.pointerId !== press.id) return;
      press.lastX = event.clientX;
      press.lastY = event.clientY;
      if (!press.preview) {
        const dx = event.clientX - press.startX;
        const dy = event.clientY - press.startY;
        if (Math.hypot(dx, dy) < CONFIG.startDistance) return;
        beginPreview("pointer");
        if (!press) return;
        if (previewKind === "pointer") updatePointer(event.clientX, event.clientY);
        return;
      }
      if (previewing && previewKind === "pointer") {
        updatePointer(event.clientX, event.clientY);
      }
    }

    function finishPreviewCommit() {
      if (!press || candidate == null) {
        abortGesture();
        return false;
      }
      const target = sectionAt(candidate);
      const targetY = nodeCenters[candidate];
      if (!target) {
        abortGesture();
        return false;
      }
      suppressClick = true;
      clearRetract();
      press.node.classList.remove("is-pressed");
      releasePointerCapture();
      press = null;
      detachWindow();
      previewing = false;
      previewKind = null;
      stopPreviewVisuals();
      retractTarget = targetY;
      position.target = targetY;
      if (preference.matches) {
        position.value = position.target;
        position.v = 0;
      }
      clearTimeout(retractTimer);
      retractTimer = setTimeout(() => {
        retractTarget = null;
        retractTimer = 0;
        position.target = idleY();
        schedule(tick);
      }, 260);
      schedule(tick);
      API.commit(target.id, { focus: true });
      return true;
    }

    function onWindowPointerUp(event) {
      if (!press || event.pointerId !== press.id) return;
      press.lastX = event.clientX;
      press.lastY = event.clientY;
      if (previewing && previewKind === "pointer") {
        if (!withinBounds(event.clientX, event.clientY)) {
          abortGesture();
          return;
        }
        finishPreviewCommit();
        return;
      }
      // A quick tap keeps native link activation. The pointerup only cleans up.
      const node = press.node;
      clearTimeout(press.timer);
      press.timer = 0;
      releasePointerCapture();
      press = null;
      detachWindow();
      if (node) node.classList.remove("is-pressed");
    }

    function onWindowPointerCancel(event) {
      if (!press || event.pointerId !== press.id) return;
      abortGesture();
    }

    function onPointerDown(event) {
      suppressClick = false;
      if (
        !event.isPrimary ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        document.querySelector("dialog[open]")
      )
        return;
      if (press) return;
      const node = event.target.closest?.(".timeline-node");
      if (!node || !nodes.includes(node)) return;
      if (previewing) {
        if (previewKind === "keyboard") endKeyboardPreview();
        else return;
      }
      clearRetract();
      if (event.pointerType !== "mouse") showLabel(null);
      press = {
        id: event.pointerId,
        pointerType: event.pointerType,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        focusBefore: document.activeElement,
        node,
        timer: 0,
        preview: false,
        capture: false,
      };
      node.classList.add("is-pressed");
      press.timer = setTimeout(() => {
        if (press && !previewing) beginPreview("pointer");
      }, CONFIG.holdMs);
      window.addEventListener("pointermove", onWindowPointerMove, { passive: true });
      window.addEventListener("pointerup", onWindowPointerUp, { passive: true });
      window.addEventListener("pointercancel", onWindowPointerCancel, { passive: true });
    }

    host.addEventListener("pointerdown", onPointerDown);
    host.addEventListener(
      "contextmenu",
      (event) => {
        if (press) event.preventDefault();
      },
      { passive: false },
    );
    host.addEventListener("click", () => {
      if (previewKind === "keyboard") endKeyboardPreview();
    });
    host.addEventListener("lostpointercapture", (event) => {
      if (press && press.capture && press.id === event.pointerId) abortGesture();
    });

    let keyboardPreview = null;
    function beginKeyboardPreview(index, origin) {
      if (index == null || index < 0 || index >= nodes.length) return;
      if (previewKind === "pointer") return;
      clearRetract();
      if (!previewing) {
        previewing = true;
        previewKind = "keyboard";
        keyboardOrigin = origin;
        host.dataset.preview = "true";
      }
      position.target = nodeCenters[index];
      expand.target = 1;
      if (preference.matches) {
        position.value = position.target;
        position.v = 0;
        expand.value = 1;
        expand.v = 0;
      }
      setCandidate(index);
      keyboardPreview = index;
      schedule(tick);
    }

    host.addEventListener("keydown", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const active = document.activeElement?.closest?.(".timeline-node");
      const activeIndex = active ? nodeIndex(active) : -1;
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        if (activeIndex < 0) return;
        event.preventDefault();
        const direction = event.key === "ArrowDown" ? 1 : -1;
        const next = clamp(activeIndex + direction, 0, nodes.length - 1);
        if (next === activeIndex) {
          if (previewKind === "keyboard") beginKeyboardPreview(next, activeIndex);
          return;
        }
        if (!previewing || previewKind === "keyboard") {
          if (previewKind === "pointer") return;
          beginKeyboardPreview(next, activeIndex);
          nodes[next].focus({ preventScroll: true });
        }
        return;
      }
      if (event.key === "Tab" && previewKind === "keyboard") {
        endKeyboardPreview();
      }
    });

    host.addEventListener("focusout", (event) => {
      if (previewKind !== "keyboard") return;
      if (event.relatedTarget && host.contains(event.relatedTarget)) return;
      endKeyboardPreview();
    });

    // Escape also cancels the hold timer before a preview is visible. Capture
    // first so a cancelled gesture cannot close an unrelated open disclosure.
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || (!press && !previewing)) return;
      event.preventDefault();
      event.stopPropagation();
      if (press) abortGesture();
      else endKeyboardPreview({ restore: true });
    }, true);

    function cancelAll() {
      if (press) abortGesture();
      else if (previewing) endKeyboardPreview();
      showLabel(null);
    }
    window.addEventListener("popstate", cancelAll);
    window.addEventListener("blur", cancelAll);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) cancelAll();
    });
    window.addEventListener("pagehide", cancelAll);
    document.addEventListener(
      "toggle",
      (event) => {
        if (event.target?.tagName === "DIALOG" && event.target.open) cancelAll();
      },
      true,
    );

    API.subscribe((state) => {
      latest = state;
      host.dataset.current = state.current?.id || "";
      if (!previewing && !retractTarget) {
        position.target = idleY();
        if (preference.matches) {
          position.value = position.target;
          position.v = 0;
        }
        schedule(tick);
      }
    });

    function writeGlass() {
      const y = position.value;
      const speed = clamp(position.v / CONFIG.stretchSpeed, -1, 1);
      const stretch = Math.min(CONFIG.maxStretch, Math.abs(speed) * CONFIG.maxStretch);
      const e = expand.value;
      const scaleY = 1 + 0.58 * e + stretch;
      const scaleX = 1 + 0.14 * e - stretch * 0.12;
      glass.style.transform = `translate3d(-50%, ${y - glassHeight / 2}px, 0) scale(${scaleX}, ${scaleY})`;
      glass.style.setProperty("--timeline-speed", String(Math.abs(speed)));
    }

    function tick(time) {
      const dt = last ? clamp((time - last) / 1000, 0, 0.04) : 0.016;
      last = time;
      const moving = advance(dt);
      return () => {
        writeGlass();
        if (moving) schedule(tick);
      };
    }

    const resize = new ResizeObserver(measure);
    resize.observe(host);
    window.addEventListener("resize", measure);
    measure();
    // Draw once immediately so there is no first-frame jump.
    writeGlass();
  }
})();
