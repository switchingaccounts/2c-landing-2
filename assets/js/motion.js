// Animations: the lit board in the hero (lamp, drag, phone tilt) that flies into the header
// on scroll, and the sentence in the services section that turns into the list of devices.
// The page works without this file. With reduced motion turned on, nothing here runs.
(() => {
  const root = document.documentElement;
  const bar = document.querySelector('.bar');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduceMotion.matches) {
    bar.classList.add('is-docked');
    return;
  }
  root.classList.add('motion');

  const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const DEG = Math.PI / 180;

  // only touch the style when the value is different from the last one
  function setStyle(el, prop, value) {
    el._last = el._last || {};
    if (el._last[prop] === value) return;
    el._last[prop] = value;
    el.style.setProperty(prop, value);
  }

  function clearStyle(el, props) {
    props.forEach(prop => {
      el.style.removeProperty(prop);
      if (el._last) el._last[prop] = undefined;
    });
  }

  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  // browsers with scroll-driven animations get the board flight in CSS (see writeDockKeyframes)
  const cssScroll = CSS.supports('animation-timeline: scroll()');
  let vw = 0, vh = 0, barH = 64, scrolled = 0, lastScrollAt = 0;

  // a value that moves toward its target, faster with a bigger lambda (1/s)
  class Damped {
    constructor(lambda, value) {
      this.lambda = lambda;
      this.value = value;
      this.target = value;
    }

    step(dt) {
      const d = this.target - this.value;
      if (Math.abs(d) < 0.0004) {
        this.value = this.target;
        return false;
      }
      this.value = this.target - d * Math.exp(-this.lambda * dt);
      return true;
    }

    snap() {
      this.value = this.target;
    }
  }

  // brings the board back after a drag, about 0.7 s with a small overshoot
  class Spring {
    constructor() {
      this.x = 0;
      this.v = 0;
      this.held = false;
    }

    step(dt) {
      if (this.held) return false;
      if (Math.abs(this.x) < 0.0005 && Math.abs(this.v) < 0.002) {
        this.x = 0;
        this.v = 0;
        return false;
      }
      // small steps so it stays stable when a frame is long
      const n = Math.ceil(dt / 0.008);
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        this.v += (-60 * this.x - 11 * this.v) * h;
        this.x += this.v * h;
      }
      return true;
    }
  }

  const LAMP_HOME = [-1.1, 1.3, 1.9];
  const lampX = new Damped(9, LAMP_HOME[0]);
  const lampY = new Damped(9, LAMP_HOME[1]);
  const lampZ = new Damped(9, LAMP_HOME[2]);
  const faceYaw = new Damped(5, 0);
  const facePitch = new Damped(5, 0);
  const tiltYaw = new Damped(6, 0);
  const tiltPitch = new Damped(6, 0);
  const dockProgress = new Damped(12, 0);
  const servicesProgress = new Damped(14, 0);
  const spinY = new Spring();
  const spinX = new Spring();
  const damped = [lampX, lampY, lampZ, faceYaw, facePitch, tiltYaw, tiltPitch, dockProgress, servicesProgress];

  // one animation loop, it stops by itself when nothing moves
  let frame = 0, lastTime = 0, stopped = false;

  function wake() {
    if (!frame && !stopped) frame = requestAnimationFrame(tick);
  }

  function tick(time) {
    frame = 0;
    const dt = lastTime ? clamp((time - lastTime) / 1000, 0.001, 0.05) : 1 / 60;
    lastTime = time;
    let moving = spinY.held || spinX.held;
    damped.forEach(d => {
      if (d.step(dt)) moving = true;
    });
    if (spinY.step(dt)) moving = true;
    if (spinX.step(dt)) moving = true;
    render();
    if (moving) wake();
    else lastTime = 0;
  }

  function render() {
    renderDock();
    renderBoard();
    if (servicesOn) renderServices(servicesProgress.value);
  }

  // Board flying into the header

  const tile = document.getElementById('tile');
  const fly = tile.querySelector('.tile__fly');
  const shadow = tile.querySelector('.tile__shadow');
  const brandTile = document.querySelector('.brand__tile');
  const dock = { on: false, start: null, dx: 0, dy: 0, scale: 1, ride: 0, len: 1, style: null };
  const rect = { x: 0, y: 0, w: 1 }; // where the board is on screen now
  let board = null;

  // board position at a scroll offset; on phones it first scrolls up with the page (ride)
  function dockAt(y) {
    const p = clamp(y / dock.len, 0, 1);
    const q = dock.len > dock.ride ? clamp((y - dock.ride) / (dock.len - dock.ride), 0, 1) : p;
    const e = easeInOut(q);
    return {
      p,
      q,
      x: dock.dx * e,
      y: -Math.min(y, dock.ride) + (dock.dy + dock.ride) * e,
      s: lerp(1, dock.scale, e),
    };
  }

  function measureDock() {
    tile.classList.remove('is-flying');
    clearStyle(fly, ['transform', 'visibility']);
    if (dock.style) dock.style.textContent = '';

    const y = window.scrollY;
    const r = tile.getBoundingClientRect();
    const b = brandTile.getBoundingClientRect();
    dock.start = { x: r.left, y: r.top + y, w: r.width };
    dock.dx = b.left - r.left;
    dock.dy = b.top - (r.top + y);
    dock.scale = b.width / r.width;
    if (vw < 760) {
      // scroll with the text until the board gets to the header, then shrink into the logo
      dock.ride = Math.max(0, dock.start.y - barH - 8);
      dock.len = dock.ride + clamp(vh * 0.2, 140, 190);
    } else {
      dock.ride = 0;
      dock.len = Math.max(320, vh * 0.5);
    }

    fly.style.left = dock.start.x + 'px';
    fly.style.top = dock.start.y + 'px';
    fly.style.width = fly.style.height = dock.start.w + 'px';
    tile.classList.add('is-flying');
    dock.on = true;
    if (cssScroll) writeDockKeyframes();
  }

  // the same flight as a CSS animation tied to the page scroll, so it doesn't lag behind it
  function writeDockKeyframes() {
    if (!dock.style) {
      dock.style = document.createElement('style');
      document.head.append(dock.style);
    }
    const ease = 'cubic-bezier(.65,0,.35,1)';
    let frames = `0%{transform:translate3d(0,0,0) scale(1);animation-timing-function:${dock.ride ? 'linear' : ease}}`;
    if (dock.ride) {
      const at = (dock.ride / dock.len * 100).toFixed(3);
      frames += `${at}%{transform:translate3d(0,${(-dock.ride).toFixed(1)}px,0) scale(1);animation-timing-function:${ease}}`;
    }
    frames += `100%{transform:translate3d(${dock.dx.toFixed(1)}px,${dock.dy.toFixed(1)}px,0) scale(${dock.scale.toFixed(4)})}`;
    dock.style.textContent = `@keyframes board-dock{${frames}}` +
      `.motion .tile.is-flying .tile__fly{animation:board-dock 1ms linear both;animation-timeline:scroll(root);animation-range:0px ${dock.len.toFixed(1)}px}`;
  }

  function renderDock() {
    if (!dock.on) return;
    const d = dockAt(cssScroll ? scrolled : dockProgress.value * dock.len);
    if (!cssScroll) {
      setStyle(fly, 'transform', `translate3d(${d.x.toFixed(1)}px,${d.y.toFixed(1)}px,0) scale(${d.s.toFixed(4)})`);
    }
    const landed = d.p > 0.999;
    setStyle(fly, 'visibility', landed ? 'hidden' : '');
    bar.classList.toggle('is-docked', landed);
    setStyle(shadow, 'opacity', (1 - smoothstep(0, 0.35, d.q)).toFixed(3));
    // the board is position: fixed, so this is also its place in the viewport
    rect.x = dock.start.x + d.x;
    rect.y = dock.start.y + d.y;
    rect.w = dock.start.w * d.s;
  }

  // Board: lamp, pose, drag

  function renderBoard() {
    if (!board || !dock.on) return;
    const d = dockAt(cssScroll ? scrolled : dockProgress.value * dock.len);
    if (d.p > 0.999) return;
    // in flight the board tilts back to show its edge and the lamp goes back home
    const flight = d.q;
    const home = smoothstep(0.6, 1, flight);
    const lx = lerp(lampX.value, LAMP_HOME[0], home);
    const ly = lerp(lampY.value, LAMP_HOME[1], home);
    const lz = lerp(lampZ.value, LAMP_HOME[2], home);
    const yaw = (faceYaw.value + tiltYaw.value) * DEG + spinY.x;
    const pitch = (facePitch.value + tiltPitch.value) * DEG + spinX.x - 18 * DEG * Math.sin(Math.PI * flight);
    const calm = 1 - smoothstep(0.75, 1, flight);
    board.draw({ light: [lx, ly, lz], yaw: yaw * calm, pitch: pitch * calm });

    // the shadow moves a little away from the lamp
    const len = Math.hypot(lx, ly, lz) || 1;
    setStyle(shadow, 'transform', `translate(${(-lx / len * 6).toFixed(1)}px,0) scaleX(${(1 - Math.abs(Math.sin(yaw)) * 0.15).toFixed(3)})`);
  }

  function tileCenter() {
    return { x: rect.x + rect.w / 2, y: rect.y + rect.w / 2, half: rect.w / 2 || 1 };
  }

  function lampAt(px, py) {
    const c = tileCenter();
    let x = (px - c.x) / c.half;
    let y = -(py - c.y) / c.half;
    const dist = Math.hypot(x, y);
    const reach = 3.2;
    // when the cursor is far away the lamp stays close, so the light still slides over the board
    if (dist > reach) {
      x *= reach / dist;
      y *= reach / dist;
    }
    lampX.target = x;
    lampY.target = y;
    lampZ.target = 1.2 + 0.12 * Math.min(dist, reach);
  }

  // the board turns to the cursor only when the cursor is near it
  function faceAt(px, py) {
    const c = tileCenter();
    const w = rect.w;
    const dx = px - c.x;
    const dy = py - c.y;
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / 32) * (1 - smoothstep(0.6 * w, 2 * w, d));
    faceYaw.target = 14 * (dx / d) * k;
    facePitch.target = 10 * (dy / d) * k;
  }

  function resetPose() {
    lampX.target = LAMP_HOME[0];
    lampY.target = LAMP_HOME[1];
    lampZ.target = LAMP_HOME[2];
    faceYaw.target = 0;
    facePitch.target = 0;
    wake();
  }

  // phones have no cursor, there the light moves across the board while the page scrolls
  function scrollLamp() {
    const t = smoothstep(0, Math.max(1, dock.len), scrolled);
    lampX.target = lerp(LAMP_HOME[0], 1.4, t);
    lampY.target = lerp(LAMP_HOME[1], -0.3, t);
    lampZ.target = lerp(LAMP_HOME[2], 1.4, t);
  }

  let drag = null;

  function initInput() {
    if (finePointer) {
      window.addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse' || dockProgress.target >= 1 || drag) return;
        lampAt(e.clientX, e.clientY);
        faceAt(e.clientX, e.clientY);
        wake();
      }, { passive: true });
      root.addEventListener('mouseleave', resetPose);
      window.addEventListener('blur', resetPose);
      // keyboard focus on the hero buttons brings the lamp to them
      document.querySelector('.hero__actions').addEventListener('focusin', e => {
        if (dockProgress.target >= 1) return;
        const r = e.target.getBoundingClientRect();
        lampAt(r.left + r.width / 2, r.top + r.height / 2);
        wake();
      });
    }

    // the board can be turned by dragging, it springs back when released
    function startDrag(e) {
      drag.started = true;
      spinY.held = spinX.held = true;
      fly.setPointerCapture(e.pointerId);
      fly.classList.add('is-grabbing');
      wake();
    }

    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const touch = drag.touch;
      drag = null;
      spinY.held = spinX.held = false;
      fly.classList.remove('is-grabbing');
      spinY.v = clamp(spinY.v, -12, 12);
      spinX.v = clamp(spinX.v, -12, 12);
      if (touch) scrollLamp();
      wake();
    }

    fly.addEventListener('pointerdown', e => {
      if (e.button !== 0 || dockAt(scrolled).p > 0.2) return;
      const mouse = e.pointerType === 'mouse';
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, time: e.timeStamp, started: false, touch: !mouse };
      if (mouse) startDrag(e);
    });

    fly.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.started) {
        // with a finger, moving up or down scrolls the page and only a sideways move turns the board
        const ax = Math.abs(e.clientX - drag.startX);
        const ay = Math.abs(e.clientY - drag.startY);
        if (ay > 8 && ay > ax) {
          drag = null;
          return;
        }
        if (ax > 8 && ax > ay) startDrag(e);
        else return;
      }
      const dt = Math.max(1, e.timeStamp - drag.time) / 1000;
      const limit = 35 * DEG;
      const newY = clamp(spinY.x + (e.clientX - drag.x) * 0.012, -limit, limit);
      const newX = clamp(spinX.x - (e.clientY - drag.y) * 0.008, -limit, limit);
      spinY.v = (newY - spinY.x) / dt;
      spinX.v = (newX - spinX.x) / dt;
      spinY.x = newY;
      spinX.x = newX;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.time = e.timeStamp;
      lampAt(e.clientX, e.clientY);
      wake();
    });

    fly.addEventListener('pointerup', endDrag);
    fly.addEventListener('pointercancel', endDrag);
    fly.addEventListener('lostpointercapture', endDrag);
    fly.addEventListener('dragstart', e => e.preventDefault());

    if (!finePointer) initTilt();
  }

  // phones: tilting the phone turns the board and moves the light.
  // Android just sends the events, iOS asks for permission on the first tap on the board.
  function initTilt() {
    if (!('DeviceOrientationEvent' in window)) return;
    let neutral = null;
    let heroVisible = true;

    const onTilt = e => {
      if (e.gamma == null || e.beta == null || !heroVisible || drag) return;
      if (performance.now() - lastScrollAt < 200) return; // the phone moves because of scrolling
      if (neutral == null) neutral = e.beta;
      // slowly get used to the angle the phone is held at
      neutral += (e.beta - neutral) * 0.002;
      tiltYaw.target = clamp(e.gamma * 0.5, -15, 15);
      tiltPitch.target = clamp((e.beta - neutral) * -0.5, -15, 15);
      lampX.target = clamp(e.gamma / 20, -2.4, 2.4);
      lampY.target = clamp((neutral - e.beta) / 20 + 0.6, -2.4, 2.4);
      wake();
    };

    new IntersectionObserver(entries => {
      heroVisible = entries[0].isIntersecting;
      if (!heroVisible) {
        tiltYaw.target = 0;
        tiltPitch.target = 0;
        wake();
      }
    }).observe(document.querySelector('.hero'));

    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      fly.addEventListener('click', () => {
        DeviceOrientationEvent.requestPermission()
          .then(state => {
            if (state === 'granted') window.addEventListener('deviceorientation', onTilt);
          })
          .catch(() => {});
      }, { once: true });
    } else {
      window.addEventListener('deviceorientation', onTilt);
    }
  }

  function initBoard() {
    TileBoard.create(fly.querySelector('.tile__body')).then(b => {
      if (!b || stopped) return;
      board = b;
      tile.classList.add('is-lit');
      renderBoard();
    }).catch(() => {
      // something failed in WebGL, the svg logo just stays
    });
  }

  // Services: the sentence turns into the list

  const track = document.querySelector('.services__track');
  const stage = document.querySelector('.services__stage');
  const listBox = document.querySelector('.board');
  const sentence = listBox.querySelector('.board__sentence');
  const caption = listBox.querySelector('.board__caption');
  const index = listBox.querySelector('.index');
  const extraGroup = index.querySelector('.index__group--more');
  // commas and linking words of the sentence, they fade out first
  const glue = [...sentence.querySelectorAll('.s')];
  const headings = [...index.querySelectorAll('.index__group:not(.index__group--more) h3')];
  const fading = [...glue, ...headings, extraGroup, caption];
  const items = [];
  let servicesOn = false, servicesTop = 0, servicesLen = 1;

  index.querySelectorAll('.index__group:not(.index__group--more)').forEach((group, col) => {
    group.querySelectorAll('.it[data-k]').forEach((link, row) => {
      items.push({
        text: link.querySelector('.it__t'),
        word: sentence.querySelector(`.w[data-k="${link.dataset.k}"]`),
        lower: link.querySelector('.it__lc'),
        upper: link.querySelector('.it__uc'),
        rest: link.querySelector('.it__rest'),
        col,
        row,
        start: 0, dx: 0, dy: 0, scale: 1, gap: 0, line: 0,
      });
    });
  });

  function resetServices() {
    root.classList.remove('pinned-services', 'services-static');
    listBox.classList.remove('board--stack');
    track.style.height = '';
    stage.style.removeProperty('--stage-top');
    items.forEach(o => {
      clearStyle(o.text, ['transform']);
      clearStyle(o.lower, ['opacity']);
      clearStyle(o.upper, ['opacity']);
      clearStyle(o.rest, ['transform']);
    });
    fading.forEach(el => clearStyle(el, ['opacity']));
    clearStyle(index, ['--rx']);
  }

  function measureServices() {
    resetServices();
    sentence.hidden = false;
    listBox.classList.add('board--stack');
    const stageH = stage.getBoundingClientRect().height;
    const room = vh - barH;
    servicesOn = stageH <= room - 16;
    if (!servicesOn) {
      // the screen is too short for the scene, show the normal list
      listBox.classList.remove('board--stack');
      sentence.hidden = true;
      root.classList.add('services-static');
      return;
    }

    // the scene sticks in the middle of the screen while the track scrolls past
    const stickTop = barH + Math.max(0, Math.round((room - stageH) / 2));
    stage.style.setProperty('--stage-top', stickTop + 'px');
    servicesLen = Math.max(360, vh * 0.6);
    track.style.height = (stageH + servicesLen) + 'px';
    root.classList.add('pinned-services');

    items.forEach(o => {
      const a = o.word.getBoundingClientRect();
      const b = o.text.getBoundingClientRect();
      o.dx = a.left - b.left;
      o.dy = a.top - b.top;
      o.line = Math.round(a.top);
      o.scale = parseFloat(getComputedStyle(o.word).fontSize) / parseFloat(getComputedStyle(o.text).fontSize);
      // the capital letter is wider than the small one, the rest of the word has to move by the difference
      o.gap = o.upper.getBoundingClientRect().width - o.lower.getBoundingClientRect().width;
    });

    // words from the last line of the sentence go first, and in each column the bottom row first,
    // so a moving word never crosses one that is waiting or already in place
    const order = items.slice().sort((p, q) => (q.line - p.line) || (q.row - p.row) || (p.col - q.col));
    const step = 0.46 / order.length;
    order.forEach((o, i) => { o.start = 0.12 + i * step; });
    servicesTop = track.getBoundingClientRect().top + window.scrollY - stickTop;
  }

  function renderServices(q) {
    const glueOpacity = (1 - clamp(q / 0.12, 0, 1)).toFixed(3);
    glue.forEach(el => setStyle(el, 'opacity', glueOpacity));

    items.forEach(o => {
      const t = clamp((q - o.start) / 0.26, 0, 1);
      const e = easeInOut(t);
      const k = 1 - e;
      let transform = '';
      if (k > 0.0005) {
        transform = `translate3d(${(o.dx * k).toFixed(1)}px,${(o.dy * k).toFixed(1)}px,0)`;
        if (Math.abs(o.scale - 1) > 0.001) transform += ` scale(${lerp(o.scale, 1, e).toFixed(4)})`;
      }
      setStyle(o.text, 'transform', transform);
      // the first letter becomes a capital at the very end of the move
      const c = smoothstep(0.8, 1, t);
      setStyle(o.lower, 'opacity', (1 - c).toFixed(3));
      setStyle(o.upper, 'opacity', c.toFixed(3));
      setStyle(o.rest, 'transform', o.gap && c < 1 ? `translateX(${(-o.gap * (1 - c)).toFixed(2)}px)` : '');
    });

    // then the headings, the lines under the rows, the extra services and the caption
    const headingOpacity = smoothstep(0.7, 0.85, q).toFixed(3);
    headings.forEach(h => setStyle(h, 'opacity', headingOpacity));
    setStyle(index, '--rx', smoothstep(0.72, 0.95, q).toFixed(3));
    setStyle(extraGroup, 'opacity', smoothstep(0.78, 0.92, q).toFixed(3));
    setStyle(caption, 'opacity', smoothstep(0.85, 0.97, q).toFixed(3));
  }

  // Scroll, resize, reduced motion

  function onScroll() {
    scrolled = window.scrollY;
    lastScrollAt = performance.now();
    if (dock.on) dockProgress.target = clamp(scrolled / dock.len, 0, 1);
    if (servicesOn) servicesProgress.target = clamp((scrolled - servicesTop) / servicesLen, 0, 1);
    if (!finePointer && !drag) scrollLamp();
    wake();
  }

  function measureAll() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    barH = bar.getBoundingClientRect().height;
    measureDock();
    measureServices();
    if (board) board.resize();
    onScroll();
    // after a resize or a reload in the middle of the page jump straight to the right state
    damped.forEach(d => d.snap());
    render();
  }

  // reduced motion turned on while the page is open
  function stop() {
    stopped = true;
    cancelAnimationFrame(frame);
    root.classList.remove('motion');
    if (dock.style) dock.style.remove();
    tile.classList.remove('is-flying', 'is-lit');
    clearStyle(fly, ['transform', 'visibility', 'left', 'top', 'width', 'height']);
    clearStyle(shadow, ['transform', 'opacity']);
    const canvas = fly.querySelector('canvas');
    if (canvas) canvas.remove();
    resetServices();
    sentence.hidden = true;
    bar.classList.add('is-docked');
  }

  let resizeTimer = 0;
  let lastWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    // phones resize the window when the address bar hides, only the width matters
    if (!finePointer && Math.abs(window.innerWidth - lastWidth) < 2) return;
    lastWidth = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!stopped) measureAll();
    }, 120);
  });
  window.addEventListener('scroll', onScroll, { passive: true });
  reduceMotion.addEventListener('change', e => {
    if (e.matches) stop();
  });

  // measure after the fonts are loaded, before that the text has other sizes
  document.fonts.ready.then(() => {
    if (stopped) return;
    measureAll();
    initInput();
    initBoard();
    // the page height can change later (lazy images, the map), measure again then
    let lastHeight = document.body.offsetHeight;
    new ResizeObserver(() => {
      const h = document.body.offsetHeight;
      if (Math.abs(h - lastHeight) < 2 || stopped) return;
      lastHeight = h;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(measureAll, 150);
    }).observe(document.body);
  });
})();
