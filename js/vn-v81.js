/* =========================================================
   VNmessenger v81 - speed on weak connections. Small, no timers of its own, no network except one message to the service worker.
   VN.net.state()   'offline' | 'slow' | 'weak' | 'ok'   (slow = Data Saver, 2G or very high delay; weak = 3G-like)
   VN.net.weak()    true for slow or weak: skip optional downloads (prefetch, previews, warm-ups)
   VN.net.slow()    true for slow only
   VN.saving()      true while Power saver or Low-data mode is on (read from the attributes vn-v80.js sets)
   VN.skipTick(n)   call at the top of a background poll: returns true on every second call while saving, so that poll runs half as often
   <html data-vn-net="..."> follows the state, and the event "vn:net" fires when it changes.
   Once per session, when the app is idle and the connection is good, the page asks the service worker to cache any file of this
   release that is still missing (an install that was cut short on a weak connection repairs itself).
========================================================= */
(function () {
  'use strict';
  var W = window;
  if (W.VN81) return;
  var D = document, root = D.documentElement, VN = W.VN = W.VN || {};

  function conn() { try { return navigator.connection || null; } catch (_) { return null; } }

  /* pure: c is a NetworkInformation-like object (or null), online is navigator.onLine */
  function classify(c, online) {
    if (online === false) return 'offline';
    if (!c) return 'ok';
    var t = String(c.effectiveType || '');
    if (c.saveData === true || /^(slow-2g|2g)$/.test(t) || (c.downlink > 0 && c.downlink < 0.4) || c.rtt > 1500) return 'slow';
    if (t === '3g' || c.rtt > 700) return 'weak';
    return 'ok';
  }

  var last = '';
  function state() { return classify(conn(), navigator.onLine); }
  function apply() {
    var s = state();
    if (s === last) return s;
    last = s;
    try { root.setAttribute('data-vn-net', s); } catch (_) {}
    try { D.dispatchEvent(new CustomEvent('vn:net', { detail: s })); } catch (_) {}
    return s;
  }

  VN.net = {
    classify: classify,
    state: state,
    weak: function () { var s = state(); return s === 'slow' || s === 'weak'; },
    slow: function () { return state() === 'slow'; }
  };

  VN.saving = function () {
    try { return root.getAttribute('data-vn-power-saver') === '1' || root.getAttribute('data-vn-low-data') === '1'; } catch (_) { return false; }
  };

  var ticks = {};
  VN.skipTick = function (name) {
    if (!VN.saving()) { ticks[name] = 0; return false; }
    ticks[name] = (ticks[name] || 0) + 1;
    return ticks[name] % 2 === 1;      /* 1st call skipped, 2nd runs, 3rd skipped ... */
  };

  /* ---------- live updates ---------- */
  apply();
  try { var c = conn(); if (c && c.addEventListener) c.addEventListener('change', apply); } catch (_) {}
  W.addEventListener('online', apply);
  W.addEventListener('offline', apply);

  /* ---------- Power saver: pause SVG animation inside the face picker / face host ---------- */
  function pauseFaces() {
    try {
      if (root.getAttribute('data-vn-power-saver') !== '1') return;
      D.querySelectorAll('[data-vnface-host] svg, .vnn-face-prev svg').forEach(function (s) { try { s.pauseAnimations && s.pauseAnimations(); } catch (_) {} });
    } catch (_) {}
  }
  D.addEventListener('vn:lazy-ready', pauseFaces);
  try { new MutationObserver(function () { pauseFaces(); }).observe(root, { attributes: true, attributeFilter: ['data-vn-power-saver'] }); } catch (_) {}

  /* ---------- service worker repair (once per session) ---------- */
  function repair() {
    try {
      if (sessionStorage.getItem('vn81_repair')) return;
      if (!navigator.serviceWorker || !navigator.serviceWorker.controller) return;
      if (state() !== 'ok') return;
      sessionStorage.setItem('vn81_repair', '1');
      navigator.serviceWorker.controller.postMessage({ type: 'PRECACHE_MISSING' });
    } catch (_) {}
  }
  function arm() { (W.requestIdleCallback || function (f) { setTimeout(f, 3000); })(repair, { timeout: 8000 }); }
  if (W.__vnLazyReady) arm(); else D.addEventListener('vn:lazy-ready', arm, { once: true });

  W.VN81 = { classify: classify };
})();
