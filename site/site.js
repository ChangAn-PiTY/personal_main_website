(() => {
  "use strict";
  const { schedule, preference } = window.PortfolioMotion;
  const root = document.documentElement;
  const mast = document.querySelector(".mast");
  const hero = document.querySelector("[data-hero]");
  const navigationEntry = performance.getEntriesByType?.("navigation")?.[0];
  const restoredByHistory = navigationEntry?.type === "back_forward";
  const scrollKeys = new Set([
    "ArrowUp",
    "ArrowDown",
    "PageUp",
    "PageDown",
    "Home",
    "End",
    " ",
  ]);
  const views = [];
  const viewsByHost = new Map();
  const subscribers = new Set();

  const hashId = (hash) => {
    if (!hash || hash === "#") return "";
    try {
      return decodeURIComponent(hash.slice(1));
    } catch {
      return hash.slice(1);
    }
  };

  // One section list per page. Existing directory groups and the right-hand
  // timeline are views over this data, never independent state.
  const canonicalHost = [...document.querySelectorAll("[data-section-index]")].find((host) =>
    host.querySelector("a[href^='#']"),
  );
  const sections = [];
  if (canonicalHost) {
    const seen = new Set();
    for (const link of canonicalHost.querySelectorAll("a[href^='#']")) {
      const id = hashId(link.hash);
      const target = document.getElementById(id);
      if (!target || seen.has(id)) continue;
      seen.add(id);
      const label = (link.querySelector("b")?.textContent || link.textContent || id)
        .replace(/\s+/g, " ")
        .trim();
      sections.push(
        Object.freeze({ id, hash: "#" + id, target, label, index: sections.length }),
      );
    }
  }
  const sectionById = new Map(sections.map((section) => [section.id, section]));
  let explicitId = sectionById.has(hashId(location.hash)) ? hashId(location.hash) : null;
  let current = null;
  let currentState = { progress: 0, y: 0, max: 0 };
  let lastProgress = -1;
  let programmatic = Boolean(explicitId && location.hash) || restoredByHistory;
  let programmaticTimer = 0;
  let lastScrollY = scrollY;
  let pendingCommit = null;
  let restoreFrame = 0;
  let restoreToken = 0;
  let exploreLink = null;
  // Keep actual reading offsets per entry, even when two entries share a hash.
  // Ordinary scrolling never needs a history write.
  const readings = new Map();
  let entryKey = history.state?.__portfolioEntry;
  let entrySequence = 0;
  const newKey = () => `${performance.timeOrigin}-${++entrySequence}`;

  function headingFor(section) {
    if (!section) return null;
    return (
      (section.target.matches("h1, h2, h3") ? section.target : null) ||
      section.target.querySelector("h1, h2, h3") ||
      section.target
    );
  }

  function applyView(view) {
    const activeLink = current
      ? view.links.find((item) => item.section === current)?.link || null
      : null;
    for (const item of view.links) {
      if (item.link === activeLink) item.link.setAttribute("aria-current", "location");
      else item.link.removeAttribute("aria-current");
    }
    view.host.dataset.currentSection = current?.id || "";
  }

  function registerView(host) {
    const existing = viewsByHost.get(host);
    if (existing) {
      applyView(existing);
      return existing;
    }
    const view = { host, links: [] };
    const seen = new Set();
    for (const link of host.querySelectorAll("a[href^='#']")) {
      const section = sectionById.get(hashId(link.hash));
      if (!section || seen.has(section.id)) continue;
      seen.add(section.id);
      view.links.push({ link, section });
    }
    if (!view.links.length) return null;
    views.push(view);
    viewsByHost.set(host, view);
    applyView(view);
    return view;
  }

  for (const host of document.querySelectorAll("[data-section-index]")) registerView(host);
  for (const section of sections) {
    // A committed gesture or keyboard confirmation can hand off to this heading.
    const heading = headingFor(section);
    if (heading && !heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
  }

  function notify() {
    const state = getState();
    for (const listener of subscribers) listener(state);
  }

  function getState() {
    return {
      sections,
      current,
      progress: currentState.progress,
      y: currentState.y,
      max: currentState.max,
      programmatic,
      pending: pendingCommit?.id || null,
    };
  }

  function subscribe(listener) {
    subscribers.add(listener);
    listener(getState());
    return () => subscribers.delete(listener);
  }

  function anchorTop(target) {
    const padding = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
    return target.getBoundingClientRect().top + scrollY - padding - margin;
  }

  function maxScroll() {
    return Math.max(0, root.scrollHeight - innerHeight);
  }

  function alignHashTarget() {
    // History restoration has its own saved reading offset. Never re-align it
    // to the URL hash, including when the browser restored a clamped target.
    if (restoredByHistory || !location.hash) return;
    const target = document.getElementById(hashId(location.hash));
    if (!target) return;
    window.scrollTo({ top: Math.max(0, anchorTop(target)), behavior: "instant" });
    if (explicitId) armProgrammatic(600);
  }

  function targetVisible(section) {
    const rect = section.target.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < innerHeight;
  }

  function readingSection(y, max) {
    if (!sections.length) return null;
    if (y >= max - 2 && max > 0) return sections.at(-1);
    const marker = Math.max(148, Math.min(260, innerHeight * 0.34));
    for (let i = sections.length - 1; i >= 0; i--) {
      if (sections[i].target.getBoundingClientRect().top <= marker) return sections[i];
    }
    return sections[0];
  }

  function resolveActive(y, max) {
    // Keep the old chapter until a committed scroll has landed.
    if (programmatic && pendingCommit) return current || readingSection(y, max);
    // An explicit target may be clamped to the same scroll offset as its
    // neighbour. It still wins while its real target remains in the viewport.
    if (explicitId) {
      const section = sectionById.get(explicitId);
      if (section && targetVisible(section)) return section;
    }
    return readingSection(y, max);
  }

  function readPage() {
    const y = Math.max(0, scrollY);
    const max = maxScroll();
    const progress = max > 0 ? Math.min(1, y / max) : 0;
    const heroHeight = hero?.offsetHeight || 0;
    const next = resolveActive(y, max);

    return () => {
      const previousProgress = currentState.progress;
      currentState = {
        progress,
        y,
        max,
        programmatic,
        pending: pendingCommit?.id || null,
      };
      if (lastProgress !== progress) {
        mast?.style.setProperty("--progress", String(progress));
        root.style.setProperty("--read-progress", String(progress));
        lastProgress = progress;
      }
      if (hero) document.body.classList.toggle("on-paper", y >= heroHeight - mast.offsetHeight);

      let changed = false;
      if (next !== current) {
        current = next;
        for (const view of views) applyView(view);
        changed = true;
      }
      // Notify on progress changes as well as chapter changes so the timeline
      // thumb and top progress follow one reading position.
      if (changed || progress !== previousProgress) notify();
    };
  }

  const update = () => schedule(readPage);

  function endProgrammatic() {
    clearTimeout(programmaticTimer);
    programmaticTimer = 0;
    programmatic = false;
    pendingCommit = null;
    lastScrollY = scrollY;
    update();
  }

  function armProgrammatic(ms = 900) {
    programmatic = true;
    clearTimeout(programmaticTimer);
    programmaticTimer = setTimeout(endProgrammatic, ms);
  }

  function interruptPositioning() {
    // At a clamped page end, input need not cause movement. The scroll event
    // releases the explicit selection only when the viewport actually moves.
    if (restoreFrame) {
      cancelAnimationFrame(restoreFrame);
      restoreFrame = 0;
      restoreToken += 1;
    }
    if (programmatic) endProgrammatic();
  }

  function focusSection(section) {
    const heading = headingFor(section);
    if (!heading) return;
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  }

  // Same-document history traversals can rescroll a hash entry to its URL
  // anchor, even when the visitor left that entry at a different reading
  // offset. Keep the origin offset on the entry itself and restore it on the
  // next frame, after the browser's own traversal scroll has started.
  function entryState(key, y) {
    const state = { ...history.state, __portfolioEntry: key };
    if (y == null) delete state.__portfolioScroll;
    else state.__portfolioScroll = y;
    return state;
  }

  function saveCurrentEntryScroll() {
    entryKey ??= newKey();
    history.replaceState(entryState(entryKey, Math.max(0, scrollY)), "", location.href);
  }

  function restoreEntryScroll(saved) {
    const token = ++restoreToken;
    if (restoreFrame) cancelAnimationFrame(restoreFrame);
    restoreFrame = requestAnimationFrame(() => {
      restoreFrame = 0;
      if (token !== restoreToken) return;
      window.scrollTo({ top: Math.max(0, saved), behavior: "instant" });
    });
  }

  // The single positioning entry for every local section link, the Explore
  // button, the top navigation and the timeline. Ctrl/Meta/Shift/Alt clicks
  // and middle clicks stay native browser links.
  function commitSection(section, { focus = false } = {}) {
    if (!section) return false;
    if (pendingCommit === section) {
      if (focus) focusSection(section);
      return true;
    }

    // Retarget an unfinished trip without making its intermediate frame a
    // Back destination. A completed trip starts a fresh history entry.
    const replace = Boolean(pendingCommit) || current === section;
    interruptPositioning();
    if (replace) {
      entryKey ??= newKey();
      readings.delete(entryKey);
      history.replaceState(entryState(entryKey), "", section.hash);
    } else {
      saveCurrentEntryScroll();
      entryKey = newKey();
      history.pushState(entryState(entryKey), "", section.hash);
    }

    explicitId = section.id;
    const top = Math.min(Math.max(0, anchorTop(section.target)), maxScroll());
    const smooth = !preference.matches && Math.abs(top - scrollY) > 1;
    if (smooth) {
      pendingCommit = section;
      armProgrammatic(1600);
    }
    window.scrollTo({ top, behavior: smooth ? "smooth" : "instant" });
    if (!smooth) endProgrammatic();
    if (focus) focusSection(section);
    return true;
  }

  document.addEventListener("click", (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = event.target.closest?.("a[href^='#']");
    if (!link) return;
    const section = sectionById.get(hashId(link.hash));
    if (!section) return;
    event.preventDefault();
    if (link.classList.contains("explore")) {
      exploreLink = link;
    }
    commitSection(section, {
      focus: event.detail === 0 || link.classList.contains("explore"),
    });
  });

  function adoptHash({ restoreScroll = false } = {}) {
    const id = sectionById.has(hashId(location.hash)) ? hashId(location.hash) : null;
    entryKey = history.state?.__portfolioEntry;
    const savedValue = readings.get(entryKey) ?? history.state?.__portfolioScroll;
    const saved =
      typeof savedValue === "number" && Number.isFinite(savedValue)
        ? Math.max(0, savedValue)
        : null;
    // A visitor may have read past the URL's original chapter before leaving.
    explicitId = readings.has(entryKey) ? null : id;
    pendingCommit = null;
    if (id || saved !== null) armProgrammatic(900);
    else {
      programmatic = false;
      clearTimeout(programmaticTimer);
      programmaticTimer = 0;
    }
    if (restoreScroll) {
      if (saved !== null) restoreEntryScroll(saved);
      else {
        restoreToken += 1;
        if (restoreFrame) {
          cancelAnimationFrame(restoreFrame);
          restoreFrame = 0;
        }
      }
    }
    update();
  }

  window.addEventListener("hashchange", adoptHash);
  window.addEventListener("popstate", () => {
    if (history.state?.featureDialog || document.querySelector(".feature-viewer[open]")) return;
    adoptHash({ restoreScroll: true });
    if (!exploreLink) return;
    if (explicitId && location.hash === exploreLink.hash) {
      focusSection(sectionById.get(hashId(exploreLink.hash)));
    } else if (!location.hash && (history.state?.__portfolioScroll ?? 0) < innerHeight) {
      exploreLink.focus({ preventScroll: true });
    }
  });

  window.addEventListener("scroll", () => {
    const y = Math.max(0, scrollY);
    if (!programmatic && y !== lastScrollY) {
      explicitId = null;
      if (entryKey) readings.set(entryKey, y);
    }
    lastScrollY = y;
    update();
  }, { passive: true });
  for (const event of ["resize", "pageshow", "load"]) {
    window.addEventListener(event, update, { passive: true });
  }
  window.addEventListener("scrollend", () => {
    if (!pendingCommit) return;
    const top = Math.min(Math.max(0, anchorTop(pendingCommit.target)), maxScroll());
    if (Math.abs(scrollY - top) <= 1) {
      endProgrammatic();
    }
  }, { passive: true });
  window.addEventListener("wheel", interruptPositioning, { passive: true });
  window.addEventListener("touchmove", (event) => {
    if (event.target.closest?.("[data-timeline]")) return;
    interruptPositioning();
  }, { passive: true });
  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.target.closest?.("[data-timeline]")) return;
    if (!scrollKeys.has(event.key)) return;
    const tag = event.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || event.target.isContentEditable)
      return;
    interruptPositioning();
  });

  if (window.ResizeObserver) new ResizeObserver(update).observe(document.body);
  document.addEventListener("toggle", update, true);
  preference.addEventListener("change", update);

  syncInitialState();
  function syncInitialState() {
    if (explicitId) armProgrammatic(1000);
    else {
      programmatic = Boolean(restoredByHistory);
      if (programmatic) armProgrammatic(1000);
    }
    update();
    // Run one read immediately so the first paint already has a current
    // chapter and all registered views show exactly one location.
    const firstRead = readPage();
    firstRead();
    requestAnimationFrame(() => requestAnimationFrame(alignHashTarget));
    window.addEventListener("load", alignHashTarget, { once: true });
  }

  window.PortfolioSections = Object.freeze({
    sections,
    get current() {
      return current;
    },
    getState,
    subscribe,
    registerView,
    saveReading: saveCurrentEntryScroll,
    commit: (sectionOrId, options) => {
      const section =
        typeof sectionOrId === "string" ? sectionById.get(sectionOrId) : sectionOrId;
      return commitSection(section, options);
    },
    focus: (sectionOrId) => {
      const section =
        typeof sectionOrId === "string" ? sectionById.get(sectionOrId) : sectionOrId;
      focusSection(section);
    },
    anchorTop,
  });

  for (const details of document.querySelectorAll("details[data-peek]")) {
    details.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !details.open) return;
      details.open = false;
      details.querySelector("summary").focus();
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const open = document.querySelector("details[data-peek][open]");
    if (!open) return;
    open.open = false;
    open.querySelector("summary").focus();
  });

  for (const button of document.querySelectorAll("[data-copy-from]")) {
    const value = document.getElementById(button.dataset.copyFrom);
    const row = button.closest(".contact-direct");
    if (!value || !row) continue;
    const status = row.querySelector(".copy-status");
    const label = button.textContent;
    let timer;
    button.hidden = false;
    button.addEventListener("click", async () => {
      clearTimeout(timer);
      button.disabled = true;
      try {
        await navigator.clipboard.writeText(value.textContent.trim());
        status.textContent = "微信号已复制。";
        button.textContent = "已复制 ✓";
      } catch {
        const range = document.createRange();
        range.selectNodeContents(value);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        status.textContent = "微信号已选中，请手动复制。";
        button.textContent = label;
      } finally {
        button.disabled = false;
        timer = setTimeout(() => {
          button.textContent = label;
          status.textContent = "";
        }, 3200);
      }
    });
  }

  const sheet = document.querySelector(".art-sheet");
  if (sheet) {
    sheet.querySelector("[data-preview-controls]").hidden = false;
    const choices = sheet.querySelectorAll("[data-show]");
    for (const button of choices) {
      button.addEventListener("click", () => {
        sheet.dataset.face = button.dataset.show;
        for (const choice of choices)
          choice.setAttribute("aria-pressed", String(choice === button));
        const label = button.dataset.show === "image" ? "人物插画" : "人物侧影";
        sheet.querySelector(".caption").textContent = "灰原哀 / " + label;
        sheet
          .querySelector(".art-window")
          .setAttribute("aria-label", "打开完整海报，当前为" + label);
      });
    }
  }
})();
