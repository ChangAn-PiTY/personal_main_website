// Home photography. The same prints move between the page and the dialog.
(() => {
  "use strict";
  const root = document.querySelector("#works.feature");
  if (!root) return;
  const { photos, widths } = JSON.parse(root.querySelector("#featured-photos").textContent);
  const { schedule } = window.PortfolioMotion;
  const home = root.querySelector(".feature-image");
  const track = root.querySelector(".feature-track");
  const viewer = root.querySelector(".feature-viewer");
  const screen = viewer.querySelector(".feature-screen");
  const closeButton = viewer.querySelector('[data-act="close"]');
  const series = root.querySelector(".feature-series");
  const play = root.querySelector('[data-act="play"]');
  const progress = root.querySelector(".feature-progress");
  const notice = root.querySelector(".feature-notice");
  const retry = notice.querySelector("button");
  const caption = root.querySelector(".feature-caption");
  const count = photos.length;
  const index = n => ((n % count) + count) % count;
  const number = n => String(index(n) + 1).padStart(2, "0");
  const asset = (i, size) => `assets/featured/${photos[index(i)].id}/${size}.webp`;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const time = { dwell: 5000, auto: 480, step: 320, open: 360, close: 260 };
  const ease = "cubic-bezier(.2,.82,.22,1)";
  const palette = ["#b3cecc","#9ebfb0","#e7cbab","#c8d4d7","#b8ccc4","#e7b7a3","#eed49b","#b0d1df","#c9d7e2"];

  const saved = history.state?.featured;
  let current = Math.max(0, photos.findIndex(p => p.id === saved?.id));
  let position = current;
  let glide = null;
  let gesture = null;
  let zoom = null;
  let ready = false;
  let visible = false;
  let leaving = false;
  let inDialog = false;
  let manual = Boolean(saved?.paused);
  let hovering = false;
  let keyFocus = false;
  let blockClick = false;
  let awaitingBack = false;
  let clock = 0;
  let remaining = saved?.remaining ?? time.dwell;
  let progressAnimation;
  let pending = null;
  let noteTimer = 0;
  const prints = photos.map((photo, i) => {
    const node = i ? document.createElement("span") : track.firstElementChild;
    node.className = "feature-print";
    if (i) track.append(node);
    node.hidden = i !== current;
    node.dataset.id = photo.id;
    return { node, photo, w: 0, h: 0, src: "", requested: "", failed: false };
  });

  function animate(el, frames, duration) {
    el.getAnimations().forEach(a => a.cancel());
    return el.animate(frames, {duration, easing: ease});
  }

  // Decode off the page. Only the latest request for this print may install pixels.
  function sourceFor(i, full = inDialog) {
    const w = prints[i].w;
    if (!full && w >= 786 && w * devicePixelRatio <= 1160) return asset(i, "wide");
    const nominal = widths.reduce((a,b) => Math.abs(w-b) < Math.abs(w-a) ? b : a);
    return asset(i, nominal);
  }

  function loaded(i) {
    const img = prints[i].node.firstElementChild;
    return Boolean(img?.complete && img.naturalWidth);
  }

  function setNotice(text = "", canRetry = false) {
    clearTimeout(noteTimer);
    notice.querySelector("span").textContent = text;
    notice.hidden = !text;
    retry.hidden = !canRetry;
  }

  function report() {
    const i = index(current);
    const frame = prints[i];
    setNotice();
    if (pending?.failed) {
      setNotice("目标照片加载失败", true);
    } else if (frame.failed) {
      setNotice(loaded(i) ? "清晰图加载失败" : "照片加载失败", true);
    } else if (pending || frame.requested) {
      noteTimer = setTimeout(() => setNotice("正在加载照片…"), 680);
    }
    syncClock();
  }

  function request(i, url, priority = "low") {
    const frame = prints[i];
    if (frame.src === url && loaded(i)) {
      frame.requested = "";
      frame.failed = false;
      return;
    }
    if (frame.requested === url) return;
    const image = new Image();
    image.alt = frame.photo.alt;
    image.draggable = false;
    image.fetchPriority = priority;
    image.decoding = "async";
    image.src = url;
    frame.requested = url;
    frame.failed = false;
    image.decode().then(() => {
      if (frame.requested !== url) return;
      const old = frame.node.firstElementChild;
      frame.src = url;
      frame.requested = "";
      frame.node.replaceChildren(image);
      if (old && !frame.node.hidden && !glide && !zoom && old.naturalWidth) {
        // A single composited image at every instant, even while resolving detail.
        image.animate([{filter:"blur(.7px)"},{filter:"none"}],{duration:140});
      }
      if (pending && index(pending.target) === i) {
        const {target, mode} = pending;
        go(target, mode);
      } else if (i === index(current)) {
        report();
        warm();
      }
    }).catch(() => {
      if (frame.requested !== url) return;
      frame.requested = "";
      frame.failed = true;
      if (pending && index(pending.target) === i) pending.failed = true;
      if (i === index(current) || pending?.failed) report();
    });
  }

  function warm() {
    if (!visible || document.hidden || !loaded(index(current))) return;
    for (const step of [-1,1]) {
      const i = index(current + step);
      const frame = prints[i];
      if (!frame.requested && !loaded(i) && !frame.failed) {
        request(i, asset(i, frame.w >= 710 ? "wide" : "small"));
      }
    }
  }

  function loadCurrent() {
    const i = index(current);
    const url = sourceFor(i);
    home.href = inDialog ? url : asset(i, widths.at(-1));
    request(i, url, "high");
    report();
    warm();
  }

  retry.addEventListener("click", () => {
    if (pending) {
      const {target,mode} = pending;
      go(target,mode);
    } else loadCurrent();
    (inDialog ? closeButton : home).focus({preventScroll:true});
  });

  // Dwell is a single deadline and a compositor animation, never a polling loop.
  function left() {
    return clock ? Math.max(0, time.dwell - progressAnimation.currentTime) : remaining;
  }

  function stopClock(reset = false) {
    if (clock) {
      remaining = left();
      clearTimeout(clock);
      clock = 0;
      progressAnimation.pause();
    }
    if (reset) {
      remaining = time.dwell;
      progressAnimation.cancel();
    }
  }

  function syncClock() {
    if (!progressAnimation) return;
    const run = visible && !document.hidden && !leaving && !inDialog && !viewer.open &&
      !manual && !hovering && !keyFocus && !gesture && !glide && !pending &&
      !prints[index(current)].failed && loaded(index(current));
    if (!run) return stopClock();
    if (clock) return;
    progressAnimation.currentTime = time.dwell - remaining;
    progressAnimation.play();
    clock = setTimeout(() => {
      clock = 0;
      remaining = time.dwell;
      go(current + 1, "auto");
    }, remaining);
  }

  function playback() {
    play.toggleAttribute("data-stopped", manual);
    play.title = manual ? "继续轮播" : "暂停轮播";
    play.setAttribute("aria-label", play.title);
    syncClock();
  }

  play.addEventListener("click", () => {
    manual = !manual;
    if (!manual) hovering = keyFocus = false;
    playback();
  });

  function enterGroup(event) {
    if (event.pointerType !== "mouse") return;
    if (!hovering && event.target.closest("[data-act=play]") && event.type === "pointermove" && play === document.activeElement) return;
    hovering = event.type === "pointermove";
    syncClock();
  }
  for (const el of [home,root.querySelector(".feature-footer")]) {
    el.addEventListener("pointermove", enterGroup);
    el.addEventListener("pointerleave", enterGroup);
  }
  root.addEventListener("focusin", event => {
    keyFocus = event.target.matches("a:focus-visible,button:focus-visible") && !viewer.open;
    syncClock();
  });
  root.addEventListener("focusout", () => {
    keyFocus = false;
    queueMicrotask(syncClock);
  });

  // Widths and positions are measured on layout changes only. During a swipe
  // each print follows the same continuous coordinate through the 09/01 seam.
  function layout() {
    const box = track.getBoundingClientRect();
    const side = inDialog && innerHeight <= 520 && innerWidth > innerHeight;
    const maxW = Math.max(1,box.width - (side ? 156 : 0));
    const maxH = Math.max(1,box.height - (inDialog && !side ? 156 : 0));
    for (const frame of prints) {
      frame.w = Math.min(maxW, maxH * frame.photo.ratio);
      frame.h = frame.w / frame.photo.ratio;
      frame.node.style.width = frame.w + "px";
      frame.node.style.height = frame.h + "px";
    }
    paint();
    if (ready) loadCurrent();
  }

  function stride(a,b) {
    return (prints[index(a)].w + prints[index(b)].w) / 2 + 22;
  }

  function paint() {
    const floor = Math.floor(position);
    const distance = stride(floor, floor + 1);
    for (let i = 0; i < count; i++) {
      const delta = index(i - floor + 4) - 4 - (position - floor);
      const node = prints[i].node;
      const hidden = Math.abs(delta) >= .99999;
      if (node.hidden !== hidden) node.hidden = hidden;
      if (hidden) continue;
      const offset = Math.abs(delta);
      node.style.transform = `translate3d(${delta * distance}px,0,0)`;
      node.style.opacity = String(1 - offset ** 2);
      node.setAttribute("aria-hidden", String(i !== index(current)));
    }
  }

  function describe(direction = 0, user = false) {
    const i = index(current);
    const { title, series: name, link, id } = photos[i];
    root.dataset.photo = id;
    root.style.setProperty("--tint", palette[i]);
    home.setAttribute("aria-label", "放大查看 · " + title);
    series.href = link;
    series.setAttribute("aria-label", "查看系列 · " + name);
    caption.querySelector("h3").textContent = title;
    caption.querySelector("span").textContent = name;
    const viewTitle = viewer.querySelector("strong");
    viewTitle.textContent = title;
    for (const el of root.querySelectorAll(".feature-count b")) {
      el.textContent = number(current);
      if (direction) animate(el, [
        {opacity:.15,transform:`translateY(${direction * 60}%) rotateX(55deg)`},
        {opacity:1,transform:"none"}
      ],260);
    }
    if (direction) animate(inDialog ? viewTitle : caption, [
      {opacity:.15,transform:`translateX(${direction * 16}px)`},
      {opacity:1,transform:"none"}
    ],310);
    if (user) {
      (inDialog ? viewer : root).querySelector(".feature-announce").textContent =
        `${i+1} / ${count} · ${title}，${name}`;
    }
  }

  // A cubic with a carried tangent lets a new input take over mid-flight.
  function step(now) {
    if (!glide) return;
    const {start, from, duration, slope} = glide;
    const t = clamp((now-start)/duration,0,1);
    const mix = t*t*(3-2*t);
    position = from + (current-from)*mix + slope*t*(1-t)**2;
    if (t < 1) schedule(step);
    else {
      position = current;
      glide = null;
      syncClock();
    }
    return paint;
  }

  function settle(duration, velocity = 0) {
    const gap = current - position;
    if (Math.abs(gap) < .0001) {
      glide = null;
      position = current;
      paint();
      syncClock();
      return;
    }
    const slope = Math.sign(gap) * clamp(Math.sign(gap)*velocity*duration,0,2.7*Math.abs(gap));
    glide = {from:position, start:performance.now(), duration, slope};
    syncClock();
    schedule(step);
  }

  function go(target, mode="manual", velocity=0) {
    if (viewer.open && !inDialog) return;
    if (zoom) cancelZoom();
    if (gesture) abortGesture();
    const i = index(target);
    const direction = Math.sign(target-current);
    if (!loaded(i)) {
      pending = {target, mode, failed:false};
      request(i,sourceFor(i),"high");
      settle(190);
      report();
      return;
    }
    pending = null;
    if (direction) {
      stopClock(true);
      current = target;
      describe(direction, mode !== "auto");
    }
    // Skip stale intermediate targets on repeated key presses.
    if (Math.abs(position-current)>1.15) position = current - direction;
    settle(mode === "auto" ? time.auto : time.step, velocity);
    loadCurrent();
    if (inDialog) remember();
  }

  function move(delta) {
    go(current + delta);
  }
  for (const button of root.querySelectorAll("[data-act=prev],[data-act=next]")) {
    button.addEventListener("click", () => move(button.dataset.act === "next" ? 1 : -1));
  }
  root.addEventListener("keydown", event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (event.key === "Tab" && viewer.open) {
      const buttons = [...viewer.querySelectorAll("button:not([hidden])")];
      const edge = event.shiftKey ? buttons[0] : buttons.at(-1);
      if (event.target === edge) {
        event.preventDefault();
        (event.shiftKey ? buttons.at(-1) : buttons[0]).focus({preventScroll:true});
      }
    } else if (event.key === "Escape" && gesture) {
      event.preventDefault();
      abortGesture();
    } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      move(event.key === "ArrowRight" ? 1 : -1);
    } else if (event.key === " " && event.target === home) {
      event.preventDefault();
      if (!event.repeat) home.click();
    }
  });

  function begin(event) {
    if (!event.isPrimary || gesture || event.button !== 0 || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey || (viewer.open && !inDialog)) return;
    blockClick = false;
    gesture = {
      host:event.currentTarget, id:event.pointerId, x:event.clientX, y:event.clientY,
      lastX:event.clientX, lastAt:event.timeStamp, speed:0, dx:0, axis:"", origin:position,
    };
    syncClock();
  }

  function drag(event) {
    const g = gesture;
    if (!g || g.id !== event.pointerId || g.axis === "y") return;
    const dx = event.clientX-g.x, dy = event.clientY-g.y;
    if (!g.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      blockClick = true;
      if (Math.abs(dx) < Math.abs(dy)*1.25) {
        g.axis = "y";
        return;
      }
      g.axis = "x";
      g.origin = position;
      glide = null;
      pending = null;
      report();
      if (g.host.hasPointerCapture(event.pointerId) || event.buttons) {
        try { g.host.setPointerCapture(event.pointerId); } catch { /* synthetic events */ }
      }
      root.classList.add("is-dragging");
    }
    const elapsed = Math.max(1, event.timeStamp-g.lastAt);
    g.speed = .32*g.speed + .68*(g.lastX-event.clientX)/elapsed;
    g.lastX = event.clientX;
    g.lastAt = event.timeStamp;
    g.dx = dx;
    const distance = stride(current,current-Math.sign(dx || 1));
    position = clamp(g.origin - dx / distance, current-.985, current+.985);
    schedule(drawDrag);
  }

  function drawDrag() { return paint; }

  function finish(event, cancel = false) {
    const g = gesture;
    if (!g || (event && g.id !== event.pointerId)) return;
    gesture = null;
    root.classList.remove("is-dragging");
    if (cancel) blockClick = true;
    if (g.host.hasPointerCapture(g.id)) g.host.releasePointerCapture(g.id);
    if (g.axis === "x") {
      const velocity = !cancel && event.timeStamp-g.lastAt < 90 ? g.speed : 0;
      const direction = -Math.sign(g.dx);
      const fast = Math.abs(g.dx)>=24 && direction*velocity>.55;
      const far = Math.abs(g.dx) >= prints[index(current)].w*.18;
      const reverse = direction*velocity < -.42;
      const commit = !cancel && !reverse && (far || fast);
      if (commit) go(current+direction,"swipe",velocity/stride(current,current+direction));
      else settle(260);
    } else syncClock();
  }

  function abortGesture() { finish(null,true); }
  for (const surface of [home,screen]) {
    surface.addEventListener("pointerdown", begin);
    surface.addEventListener("pointermove", drag);
    surface.addEventListener("pointercancel", e => finish(e,true));
    surface.addEventListener("lostpointercapture", e => {
      // A finger starts with implicit capture on the print. Moving capture to
      // its parent fires a bubbling loss from that child, not a cancellation.
      if (e.target === surface && !surface.hasPointerCapture(e.pointerId)) finish(e,true);
    });
    surface.addEventListener("dragstart", e => e.preventDefault());
  }
  window.addEventListener("pointerup", e => finish(e));
  window.addEventListener("pointerdown", e => {
    if (gesture && !e.isPrimary) abortGesture();
  },true);
  window.addEventListener("blur", abortGesture);

  // A single same-URL viewer entry. Its parent keeps the chapter and reading
  // offset managed by site.js. Next/previous replace only the photo snapshot.
  function remember(returnTo = "") {
    const featured = {id:photos[index(current)].id, paused:manual, remaining:left(), returnTo};
    history.replaceState({...history.state, featured}, "", location.href);
  }

  function cancelZoom() {
    if (!zoom) return;
    zoom.onfinish = null;
    zoom.cancel();
    zoom = null;
  }

  function closeDone() {
    if (inDialog) return;
    home.prepend(track);
    viewer.after(notice);
    viewer.close();
    root.classList.remove("is-viewing");
    layout();
    home.focus({preventScroll:true});
    syncClock();
  }

  function relocate(from, to) {
    if (!from.width || !to.width) return;
    const dx = from.left-to.left, dy = from.top-to.top;
    const transform = `translate(${dx}px,${dy}px) scale(${from.width/to.width})`;
    zoom = prints[index(current)].node.animate([
      {transform, transformOrigin:"0 0"}, {transform:"none",transformOrigin:"0 0"}
    ],{duration:time.open,easing:ease});
    zoom.onfinish = () => { zoom = null; };
  }

  function show() {
    if (inDialog) return;
    abortGesture();
    inDialog = true;
    hovering = keyFocus = false;
    stopClock();
    const print = prints[index(current)].node;
    const from = print.getBoundingClientRect();
    cancelZoom();
    position = current;
    glide = null;
    root.classList.add("is-viewing");
    if (!viewer.open) viewer.showModal();
    screen.append(track);
    viewer.append(notice);
    layout();
    viewer.classList.add("is-open");
    closeButton.focus({preventScroll:true});
    relocate(from, print.getBoundingClientRect());
  }

  function hide() {
    if (!inDialog) return;
    abortGesture();
    inDialog = false;
    pending = null;
    remember();
    const print = prints[index(current)].node;
    const live = print.getBoundingClientRect();
    cancelZoom();
    glide = null;
    position = current;
    paint();
    const plane = print.getBoundingClientRect();
    const origin = home.getBoundingClientRect();
    const w = Math.min(origin.width,origin.height*photos[index(current)].ratio);
    const h = w/photos[index(current)].ratio;
    const tx = origin.left+(origin.width-w)/2, ty = origin.top+(origin.height-h)/2;
    const pose = (x,y,width) => ({
      transform: `translate(${x-plane.left}px,${y-plane.top}px) scale(${width/plane.width})`,
      transformOrigin:"0 0"
    });
    viewer.classList.remove("is-open");
    zoom = print.animate([pose(live.left,live.top,live.width),pose(tx,ty,w)],
      {duration:time.close,easing:ease});
    zoom.onfinish = () => { zoom = null; closeDone(); };
  }

  function dismiss() {
    if (!inDialog || awaitingBack || !history.state?.featureDialog) return;
    awaitingBack = true;
    history.back();
  }
  home.addEventListener("click", event => {
    if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (!viewer.showModal) return;
    event.preventDefault();
    if (blockClick && event.detail) return;
    if (inDialog || viewer.open) return;
    window.PortfolioSections.saveReading();
    remember();
    history.pushState({...history.state,featureDialog:true},"",location.href);
    show();
  });
  viewer.addEventListener("cancel", event => { event.preventDefault(); dismiss(); });
  closeButton.addEventListener("click", dismiss);
  screen.addEventListener("click", event => {
    if (!blockClick && !event.target.closest(".feature-print")) dismiss();
  });
  window.addEventListener("popstate", () => {
    awaitingBack = false;
    if (history.state?.featureDialog) {
      const id = history.state.featured?.id;
      const i = photos.findIndex(p => p.id === id);
      if (i >= 0 && i !== index(current)) {
        current = position = i;
        describe();
        paint();
      }
      show();
    } else if (inDialog) hide();
  });
  series.addEventListener("click", event => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.shiftKey ||
        event.metaKey || event.altKey) return;
    window.PortfolioSections.saveReading();
    remember("series");
  });

  function resize() {
    if (gesture) abortGesture();
    const live = zoom ? prints[index(current)].node.getBoundingClientRect() : null;
    if (live) cancelZoom();
    layout();
    if (live && inDialog) relocate(live, prints[index(current)].node.getBoundingClientRect());
    if (live && !inDialog) closeDone();
  }

  function init() {
    if (ready) return;
    progressAnimation = progress.firstElementChild.animate(
      [{transform:"scaleX(0)"},{transform:"scaleX(1)"}],
      {duration:time.dwell, fill:"forwards"}
    );
    progressAnimation.cancel();
    root.classList.add("is-ready");
    root.querySelector(".feature-buttons").hidden = progress.hidden = false;
    ready = true;
    describe();
    layout();
    playback();
    new ResizeObserver(resize).observe(home);
    if (history.state?.featureDialog && viewer.showModal) show();
  }

  function checkVisibility(active) {
    visible = active;
    if (visible && !ready) init();
    if (visible && !root.classList.contains("arrived")) {
      root.classList.add("arrived");
      if (!history.state?.featured?.returnTo && !viewer.open) {
        for (const [n,selector] of [".feature-heading",".feature-stage",".feature-footer"].entries()) {
          root.querySelector(selector).animate([
            {opacity:.45,transform:"translateY(16px)"},
            {opacity:1,transform:"none"}
          ], {duration:560,delay:n*65,easing:ease,fill:"backwards"});
        }
      }
    }
    warm();
    syncClock();
  }
  if (window.IntersectionObserver) {
    const near = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      near.disconnect();
      init();
    }, {rootMargin:"180px"});
    near.observe(home);
    new IntersectionObserver(entries => {
      checkVisibility(entries.at(-1).intersectionRatio >= .5);
    },{threshold:[0,.5,1]}).observe(home);
  } else checkVisibility(true);

  window.addEventListener("resize", () => {
    if (viewer.open) resize();
  });
  window.addEventListener("pagehide", () => {
    leaving = true;
    abortGesture();
    stopClock();
  });
  window.addEventListener("pageshow", () => {
    leaving = false;
    if (history.state?.featured?.returnTo === "series") {
      init();
      series.focus({preventScroll:true});
      animate(series, [{color:"#b8652a",transform:"translateX(4px)"},{transform:"none"}],420);
    }
    syncClock();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) abortGesture();
    syncClock();
  });
})();

