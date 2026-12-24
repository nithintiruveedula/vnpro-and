/* =========================================================
   VNmessenger v95 — Turbo: one adaptive speed + memory governor.

   Why: the app had five different "is this phone weak?" checks that disagreed, and the only response was all-or-nothing
   (vn-lite removes every blur). Turbo replaces guessing with measuring:

   1. Device tier (low / mid / high) from cores, RAM, Data Saver and the screen. Sets html[data-vn-tier].
   2. Graphics level (full / reduced / minimal) set by a frame-time + long-task governor. It only removes the costly bits
      (backdrop blur on big always-on surfaces first). Effects, animations and layout stay on at every level.
      Steps down fast when the device is struggling, steps back up slowly when it is not. Remembered per device.
   3. Scroll mode: ambient animations pause while a list is being flicked so every frame goes to scrolling.
   4. Instant taps: iOS :active fix, no 300 ms wait, press state on pointerdown.
   5. Memory manager (VNMem): soft / hard clean-ups on a timer, when the tab goes to the background, and when the JS heap gets
      full. Pauses off-screen videos, decodes images off the main thread, lazy-loads list pictures and, only under real
      memory pressure, releases old picture blobs nobody shows any more.

   Console: VNTurbo.stats(), VNTurbo.freeMemory(), VNTurbo.setGfx('full'|'reduced'|'minimal'|'auto').
   Nothing here talks to the network and nothing here changes what is stored on the server.
========================================================= */
(function () {
  'use strict';
  var W = window, D = document, root = D.documentElement;
  if (W.VNTurbo) return;

  var KEY_GFX = 'vn_turbo_gfx', KEY_PIN = 'vn_turbo_pin';
  var LEVELS = ['full', 'reduced', 'minimal'];
  var now = function () { return W.performance && performance.now ? performance.now() : Date.now(); };
  var ls = {
    get: function (k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (_) {} }
  };
  var emit = function (name, detail) { try { D.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (_) {} };
  var ric = W.requestIdleCallback || function (f) { return setTimeout(f, 60); };

  /* ---------------------------------------------------------------- 1. tier */
  function detectTier() {
    var nav = navigator, c = nav.connection || {};
    var cores = Number(nav.hardwareConcurrency) || 4, mem = Number(nav.deviceMemory) || 0;   /* 0 = unknown (Safari / Firefox) */
    var saver = c.saveData === true || /(^|-)2g$/.test(c.effectiveType || '');
    var px = Math.max(screen.width || 0, screen.height || 0) * (W.devicePixelRatio || 1);
    if (saver || (mem && mem <= 2) || cores <= 2) return 'low';
    if ((mem && mem <= 4) || cores <= 4 || (px && px < 1400)) return 'mid';
    return 'high';
  }
  var tier = detectTier();
  root.setAttribute('data-vn-tier', tier);

  /* ---------------------------------------------------------------- 2. graphics level */
  var baseGfx = tier === 'low' ? 'reduced' : 'full';           /* where this device starts */
  var pinned = ls.get(KEY_PIN);                                  /* person chose a fixed level in the console / future setting */
  if (LEVELS.indexOf(pinned) < 0) pinned = '';
  var gfx = pinned || (function () { var s = ls.get(KEY_GFX); return LEVELS.indexOf(s) >= 0 ? s : baseGfx; })();
  var lastChange = 0;
  function applyGfx(level, why) {
    if (LEVELS.indexOf(level) < 0 || level === gfx && root.getAttribute('data-vn-gfx') === level) return;
    gfx = level; lastChange = now();
    root.setAttribute('data-vn-gfx', level);
    if (!pinned) ls.set(KEY_GFX, level);
    emit('vn:gfx', { level: level, tier: tier, why: why || '' });
  }
  root.setAttribute('data-vn-gfx', gfx);

  /* Frame sampling. A short window (about 2 s) is measured only while the page is visible, after start-up has settled,
     and no more often than every 12 s - or at once when the person starts scrolling. A window is "bad" when many frames
     took longer than 25 ms (under 40 fps) or the main thread had several long tasks. */
  var SLOW_MS = 25, WINDOW_MS = 2000, MIN_FRAMES = 45;
  var badRuns = 0, goodRuns = 0, sampling = false, lastSample = 0, longTasks = 0, bootDone = false;
  try {
    if (W.PerformanceObserver && PerformanceObserver.supportedEntryTypes && PerformanceObserver.supportedEntryTypes.indexOf('longtask') >= 0) {
      new PerformanceObserver(function (l) { longTasks += l.getEntries().length; }).observe({ entryTypes: ['longtask'] });
    }
  } catch (_) {}

  function sample(reason) {
    if (sampling || D.hidden || !bootDone || pinned) return;
    if (now() - lastSample < 12000 && reason !== 'scroll') return;
    if (now() - lastSample < 4000) return;
    sampling = true; lastSample = now(); longTasks = 0;
    var t0 = now(), prev = 0, frames = 0, slow = 0, worst = 0;
    (function tick(ts) {
      if (D.hidden) { sampling = false; return; }          /* tab left: throw the window away */
      if (prev) { var dt = ts - prev; if (dt < 1000) { frames++; if (dt > SLOW_MS) slow++; if (dt > worst) worst = dt; } }
      prev = ts;
      if (ts - t0 < WINDOW_MS) { requestAnimationFrame(tick); return; }
      sampling = false;
      if (frames < MIN_FRAMES) return;                       /* not enough frames to judge (page was idle / throttled) */
      var frac = slow / frames, bad = frac >= .18 || longTasks >= 4, good = frac <= .03 && longTasks <= 1;
      if (bad) { goodRuns = 0; badRuns++; } else if (good) { badRuns = 0; goodRuns++; } else { badRuns = 0; goodRuns = Math.max(0, goodRuns - 1); }
      var i = LEVELS.indexOf(gfx);
      if (badRuns >= 2 && i < LEVELS.length - 1 && now() - lastChange > 8000) { badRuns = 0; applyGfx(LEVELS[i + 1], 'slow frames ' + Math.round(frac * 100) + '%'); }
      else if (goodRuns >= 6 && i > LEVELS.indexOf(baseGfx) && now() - lastChange > 60000) { goodRuns = 0; applyGfx(LEVELS[i - 1], 'smooth again'); }
      last = { frames: frames, slowPct: Math.round(frac * 1000) / 10, worstMs: Math.round(worst), longTasks: longTasks };
    })(0);
  }
  var last = null;

  /* ---------------------------------------------------------------- 3. scroll mode + 4. instant taps */
  var scrollT = 0, scrolling = false;
  function onScroll() {
    if (!scrolling) { scrolling = true; root.classList.add('vn-t-scroll'); sample('scroll'); }
    clearTimeout(scrollT); scrollT = setTimeout(function () { scrolling = false; root.classList.remove('vn-t-scroll'); }, 140);
  }
  D.addEventListener('scroll', onScroll, { capture: true, passive: true });
  D.addEventListener('touchstart', function () {}, { passive: true });          /* makes :active fire at once on iOS Safari */

  var PRESS = 'button,[role=button],[role=tab],[role=menuitem],a[href],summary,.list-item,.vnm-row,.nav-btn,.vngm-card';
  var pressed = null;
  function release() { if (pressed) { pressed.removeAttribute('data-vn-down'); pressed = null; } }
  D.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var t = e.target && e.target.closest ? e.target.closest(PRESS) : null;
    if (!t || t.disabled) return;
    release(); pressed = t; t.setAttribute('data-vn-down', '');
  }, { capture: true, passive: true });
  ['pointerup', 'pointercancel', 'dragstart', 'contextmenu'].forEach(function (n) { D.addEventListener(n, release, { capture: true, passive: true }); });
  W.addEventListener('blur', release);
  /* a scroll or swipe means it was not a tap: drop the pressed look straight away */
  D.addEventListener('scroll', release, { capture: true, passive: true });

  /* ---------------------------------------------------------------- 5. memory manager */
  var cfg = { blobAgeMs: 10 * 60 * 1000 };
  var hooks = [], lastRun = { soft: 0, hard: 0 }, runs = { soft: 0, hard: 0 }, freed = { blobs: 0 }, hiddenAt = 0;
  function register(name, fn, level) { hooks.push({ name: String(name), fn: fn, level: level === 'soft' ? 1 : 2 }); }
  function heap() {
    try { var m = performance.memory; if (m && m.jsHeapSizeLimit) return { used: m.usedJSHeapSize, limit: m.jsHeapSizeLimit, pct: m.usedJSHeapSize / m.jsHeapSizeLimit }; } catch (_) {}
    return null;
  }

  /* picture blobs created by this page (outgoing previews, downloaded media). Only image blobs are tracked. */
  var blobs = new Map(), nCreate = URL.createObjectURL, nRevoke = URL.revokeObjectURL;
  try {
    URL.createObjectURL = function (o) {
      var u = nCreate.apply(URL, arguments);
      try { if (o && o.type && o.type.indexOf('image/') === 0) { blobs.set(u, now()); if (blobs.size > 600) blobs.delete(blobs.keys().next().value); } } catch (_) {}
      return u;
    };
    URL.revokeObjectURL = function (u) { try { blobs.delete(u); } catch (_) {} return nRevoke.apply(URL, arguments); };
  } catch (_) {}

  function inUse() {
    var used = new Set();
    try {
      D.querySelectorAll('img[src^="blob:"],video[src^="blob:"],video[poster^="blob:"],audio[src^="blob:"],source[src^="blob:"],a[href^="blob:"],image,[style*="blob:"]').forEach(function (n) {
        ['src', 'poster', 'href', 'xlink:href'].forEach(function (a) { var v = n.getAttribute && n.getAttribute(a); if (v) used.add(v); });
        var st = n.getAttribute && n.getAttribute('style'); if (st) { var m = st.match(/blob:[^"')\s]+/g); if (m) m.forEach(function (x) { used.add(x); }); }
      });
    } catch (_) {}
    return used;
  }
  /* hard only: release picture blobs that are older than 10 minutes and not on screen anywhere */
  register('stale-picture-blobs', function () {
    if (!blobs.size) return;
    var used = inUse(), cutoff = now() - cfg.blobAgeMs, n = 0;
    blobs.forEach(function (t, u) { if (t < cutoff && !used.has(u)) { try { nRevoke.call(URL, u); } catch (_) {} blobs.delete(u); n++; } });
    freed.blobs += n;
  }, 'hard');

  function run(level, why) {
    var lv = level === 'hard' ? 2 : 1, t = now();
    lastRun[level === 'hard' ? 'hard' : 'soft'] = Date.now(); runs[level === 'hard' ? 'hard' : 'soft']++;
    hooks.forEach(function (h) { if (h.level <= lv) { try { h.fn(why || level); } catch (e) { try { console.warn('[VNMem]', h.name, e); } catch (_) {} } } });
    emit('vn:memory', { level: level, why: why || '', ms: Math.round(now() - t), heap: heap() });
  }

  /* when to run */
  function check() {
    if (D.hidden) return;
    var h = heap(), lowRam = tier === 'low';
    if (h) {
      if (h.pct > (lowRam ? .6 : .72)) { if (Date.now() - lastRun.hard > 20000) run('hard', 'heap ' + Math.round(h.pct * 100) + '%'); return; }
      if (h.pct > (lowRam ? .42 : .55)) { if (Date.now() - lastRun.soft > 30000) run('soft', 'heap ' + Math.round(h.pct * 100) + '%'); return; }
    }
    if (Date.now() - lastRun.soft > (lowRam ? 90000 : 180000)) run('soft', 'timer');
  }
  setInterval(function () { ric(check, { timeout: 4000 }); }, 45000);
  D.addEventListener('visibilitychange', function () {
    if (D.hidden) {
      hiddenAt = Date.now(); release();
      setTimeout(function () { if (D.hidden && Date.now() - hiddenAt >= 20000) run('soft', 'background'); }, 20500);
      setTimeout(function () { if (D.hidden && Date.now() - hiddenAt >= 180000) run('hard', 'background 3 min'); }, 180500);
    } else { sample('visible'); }
  });
  W.addEventListener('pagehide', function () { run('soft', 'pagehide'); });
  D.addEventListener('freeze', function () { run('hard', 'freeze'); });

  /* ---------------------------------------------------------------- images + videos */
  var LAZY_LISTS = '#chatList,#contactList,.vnm-list,.vnh-shelf,.vn-stories-grid,.vnh-grid';
  function tuneImg(img) {
    if (img.__vnT) return; img.__vnT = 1;
    try {
      if (!img.hasAttribute('decoding')) img.decoding = 'async';
      if (!img.hasAttribute('loading') && img.getAttribute('fetchpriority') !== 'high' && img.closest && img.closest(LAZY_LISTS)) img.loading = 'lazy';
    } catch (_) {}
  }
  var io = null, mediaSeen = new WeakSet();
  function watchVideo(v) {
    if (mediaSeen.has(v) || !W.IntersectionObserver) return; mediaSeen.add(v);
    if (!io) io = new IntersectionObserver(function (list) {
      list.forEach(function (en) {
        var el = en.target;
        if (el.srcObject || el.hasAttribute('data-vn-keep') || (el.closest && el.closest('#callView,.call-view,[data-vn-keep]'))) return;   /* live camera / call video is never paused */
        if (!en.isIntersecting) { if (!el.paused && !el.ended) { el.__vnAutoPaused = 1; try { el.pause(); } catch (_) {} } }
        else if (el.__vnAutoPaused) { el.__vnAutoPaused = 0; var p; try { p = el.play(); } catch (_) {} if (p && p.catch) p.catch(function () {}); }
      });
    }, { threshold: 0.01 });
    io.observe(v);
  }
  var scanQueued = false;
  function scan() {
    scanQueued = false;
    try {
      D.querySelectorAll('img:not([data-vn-t])').forEach(function (i) { i.setAttribute('data-vn-t', ''); tuneImg(i); });
      D.querySelectorAll('video').forEach(watchVideo);
    } catch (_) {}
  }
  function queueScan() { if (scanQueued) return; scanQueued = true; ric(scan, { timeout: 1500 }); }
  if (W.VN && VN.onBodyChange) VN.onBodyChange(queueScan);
  else if (W.MutationObserver) { var mo = new MutationObserver(queueScan); var go = function () { mo.observe(D.body, { childList: true, subtree: true }); }; D.body ? go() : D.addEventListener('DOMContentLoaded', go, { once: true }); }

  /* ---------------------------------------------------------------- start-up */
  function settled() { if (bootDone) return; bootDone = true; queueScan(); setTimeout(function () { sample('boot'); }, 1500); setInterval(function () { sample('timer'); }, 20000); }
  D.addEventListener('vn:lazy-ready', function () { setTimeout(settled, 2500); });
  W.addEventListener('load', function () { setTimeout(settled, 7000); });                  /* fallback if lazy-ready never fires (safe mode) */

  W.VNTurbo = {
    version: 95,
    cfg: cfg,
    tier: function () { return tier; },
    gfx: function () { return gfx; },
    setGfx: function (v) {
      if (v === 'auto') { pinned = ''; ls.del(KEY_PIN); applyGfx(baseGfx, 'auto'); return gfx; }
      if (LEVELS.indexOf(v) < 0) return gfx;
      pinned = v; ls.set(KEY_PIN, v); applyGfx(v, 'pinned'); return gfx;
    },
    register: register,
    freeMemory: function () { run('hard', 'manual'); return W.VNTurbo.stats(); },
    sampleNow: function () { lastSample = 0; sample('scroll'); },
    idle: function (fn, ms) { return ric(fn, { timeout: ms || 1200 }); },
    yieldToMain: function () {
      if (W.scheduler && scheduler.yield) return scheduler.yield();
      return new Promise(function (r) { setTimeout(r, 0); });
    },
    stats: function () {
      var h = heap();
      return {
        tier: tier, gfx: gfx, pinned: pinned || null, cores: navigator.hardwareConcurrency || null, ramGB: navigator.deviceMemory || null,
        heapMB: h ? Math.round(h.used / 1048576) : null, heapPct: h ? Math.round(h.pct * 100) : null,
        runs: { soft: runs.soft, hard: runs.hard }, trackedImageBlobs: blobs.size, releasedBlobs: freed.blobs, hooks: hooks.map(function (x) { return x.name; }),
        lastSample: last
      };
    }
  };
  W.VNMem = { register: register, run: run, stats: W.VNTurbo.stats };
})();
