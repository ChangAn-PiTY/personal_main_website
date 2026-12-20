(() => {
  "use strict";
  const format = (n) => String(n).padStart(2, "0");
  const wrap = (n, length) => ((n % length) + length) % length;
  const plain = (event) =>
    !event.defaultPrevented &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey &&
    event.button === 0;

  // Shared by the cover, both galleries and the viewer. Vertical swipes remain native.
  function bindPaging(region, move) {
    region.querySelector("[data-prev]")?.addEventListener("click", () => move(-1));
    region.querySelector("[data-next]")?.addEventListener("click", () => move(1));
    region.addEventListener("keydown", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      move(event.key === "ArrowRight" ? 1 : -1);
    });
    let start;
    region.addEventListener(
      "touchstart",
      (event) => {
        start = event.touches.length === 1 ? event.touches[0] : null;
      },
      { passive: true },
    );
    region.addEventListener(
      "touchend",
      (event) => {
        if (!start) return;
        const dx = event.changedTouches[0].clientX - start.clientX;
        const dy = event.changedTouches[0].clientY - start.clientY;
        start = null;
        if (Math.abs(dx) < Math.max(40, 1.4 * Math.abs(dy))) return;
        if (event.cancelable) event.preventDefault();
        move(dx < 0 ? 1 : -1);
      },
      { passive: false },
    );
  }
  window.PortfolioGallery = Object.freeze({ bindPaging });

  for (const list of document.querySelectorAll(".series-tabs")) {
    const tabs = [...list.querySelectorAll("[role=tab]")];
    function select(tab) {
      for (const item of tabs) {
        const active = item === tab;
        item.tabIndex = active ? 0 : -1;
        item.setAttribute("aria-selected", String(active));
        document.getElementById(item.getAttribute("aria-controls")).hidden = !active;
      }
    }
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => select(tab));
      tab.addEventListener("keydown", (event) => {
        const index = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 }[
          event.key
        ];
        if (index === undefined) return;
        event.preventDefault();
        const next = tabs[wrap(index, tabs.length)];
        select(next);
        next.focus({ preventScroll: true });
      });
    });
    // Apply deep links before site.js aligns the section, including a cold load.
    const series = new URLSearchParams(location.search).get("series");
    select(tabs.find(tab => tab.dataset.seriesTab === series) || tabs[0]);
  }

  const fine = matchMedia("(hover:hover) and (pointer:fine)");
  for (const surface of document.querySelectorAll(".sample-photo")) {
    let pointer;
    function track() {
      if (!pointer) return;
      const bounds = surface.getBoundingClientRect();
      const x = pointer.clientX - bounds.left;
      const y = pointer.clientY - bounds.top;
      return () => {
        surface.classList.add("tracking");
        surface.style.setProperty("--aim-x", x + "px");
        surface.style.setProperty("--aim-y", y + "px");
      };
    }
    function clear() {
      pointer = null;
      surface.classList.remove("tracking");
    }
    surface.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerType !== "mouse" || !fine.matches || PortfolioMotion.preference.matches)
          return;
        pointer = event;
        PortfolioMotion.schedule(track);
      },
      { passive: true },
    );
    surface.addEventListener("pointerleave", clear);
    surface.addEventListener("pointercancel", clear);
    PortfolioMotion.preference.addEventListener("change", clear);
  }

  const rings = new WeakMap();
  for (const ring of document.querySelectorAll("[data-work-ring]")) {
    const cards = [...ring.querySelectorAll(".work-ring-card")];
    const status = ring.querySelector("[data-ring-status]");
    let active = 0;
    function select(index) {
      const focused = cards.includes(document.activeElement);
      active = wrap(index, cards.length);
      cards.forEach((card, i) => {
        // Shortest cyclic distance keeps the last-to-first step to one picture.
        const half = Math.floor(cards.length / 2);
        const offset = wrap(i - active + half, cards.length) - half;
        card.style.setProperty("--offset", offset);
        card.style.setProperty("--depth", Math.abs(offset));
        card.classList.toggle("is-active", i === active);
        card.tabIndex = i === active ? 0 : -1;
        if (i === active) card.setAttribute("aria-current", "true");
        else card.removeAttribute("aria-current");
        card.toggleAttribute("data-far", Math.abs(offset) > 2);
      });
      status.textContent = format(active + 1) + " / " + format(cards.length);
      if (focused) cards[active].focus({ preventScroll: true });
    }
    rings.set(ring, select);
    ring.dataset.ready = "";
    select(0);
    bindPaging(ring, (step) => select(active + step));
    ring.addEventListener("click", (event) => {
      const card = event.target.closest(".work-ring-card");
      if (!card || !plain(event) || card === cards[active]) return;
      event.preventDefault();
      select(cards.indexOf(card));
    });
  }

  function dismissible(dialog, closeButton) {
    dialog.querySelector(closeButton).addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    window.addEventListener("pagehide", () => dialog.close());
  }

  function initViewer(viewer) {
    const photo = viewer.querySelector("img");
    const caption = viewer.querySelector(".lightbox-caption");
    let group = [],
      index = 0,
      ring;
    function display(i) {
      index = wrap(i, group.length);
      const link = group[index];
      const title = link.dataset.caption || "";
      caption.textContent = title;
      photo.alt = link.querySelector("img")?.alt || title;
      photo.src = link.href;
      photo.onerror = () => {
        caption.textContent = "图片加载失败，请稍后重试。";
      };
      if (!PortfolioMotion.preference.matches) {
        for (const animation of photo.getAnimations()) animation.cancel();
        photo.animate(
          [
            { opacity: 0.4, transform: "scale(.985)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 280, easing: "ease-out" },
        );
      }
    }
    document.addEventListener("click", (event) => {
      const link = event.target.closest("[data-lightbox]");
      if (!link || !plain(event) || viewer.open) return;
      event.preventDefault();
      ring = link.closest("[data-work-ring]");
      const container = ring || link.closest(".sample-canvas");
      group = container ? [...container.querySelectorAll("[data-lightbox]")] : [link];
      for (const arrow of viewer.querySelectorAll(".round")) arrow.hidden = group.length < 2;
      display(group.indexOf(link));
      viewer.showModal();
    });
    bindPaging(viewer, (step) => {
      if (group.length > 1) display(index + step);
    });
    dismissible(viewer, ".lightbox-close");
    viewer.addEventListener("close", () => {
      if (viewer.open) return;
      photo.removeAttribute("src");
      if (ring) rings.get(ring)(index);
    });
  }

  function initPlayer() {
    const dialog = document.createElement("dialog");
    dialog.className = "player";
    dialog.setAttribute("aria-label", "站内播放器");
    dialog.innerHTML =
      '<div class="player-panel"><div class="player-heading"><span></span>' +
      '<button class="round" aria-label="关闭播放器">×</button></div>' +
      '<iframe allow="autoplay; fullscreen; picture-in-picture; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>';
    const iframe = dialog.querySelector("iframe");
    document.body.append(dialog);
    dismissible(dialog, "button");
    for (const trigger of document.querySelectorAll("[data-bili-play]")) {
      trigger.addEventListener("click", () => {
        iframe.title = trigger.dataset.label;
        dialog.querySelector("span").textContent = iframe.title;
        iframe.src =
          "https://player.bilibili.com/player.html?bvid=" +
          encodeURIComponent(trigger.dataset.bvid) +
          "&page=1&high_quality=1&danmaku=0&autoplay=1";
        dialog.showModal();
      });
    }
    dialog.addEventListener("close", () => {
      if (!dialog.open) iframe.removeAttribute("src");
    });
  }

  const viewer = document.querySelector("[data-media-viewer]");
  if (viewer?.showModal) initViewer(viewer);
  if (document.querySelector("[data-bili-play]")) initPlayer();
})();
