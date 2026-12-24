/* =========================================================
   VNmessenger v126 — smoothness guard (lag / keyboard freeze / black screen).
   1. Marks <html> with  vn-typing  (while a text box is focused) and  vn-kbd  (keyboard open) so smooth.css can switch off the
      expensive effects (blur, infinite animations) exactly while you type.
   2. vn-lite on weak phones (<=4 GB RAM or <=4 cores, data-saver, reduced motion): blur is off everywhere.
   3. Black-screen recovery: when the page comes back (pageshow / visible / keyboard closes) the compositor is nudged to repaint.
   Opt out for testing:  localStorage.vn_smooth = '0'
========================================================= */
(function () {
  'use strict';
  var D = document, H = D.documentElement, W = window;
  try { if (localStorage.getItem('vn_smooth') === '0') return; } catch (e) {}
  var cls = function (c, on) { try { H.classList.toggle(c, !!on); } catch (e) {} };

  /* 2. weak-device detection */
  try {
    var n = navigator, weak = (n.deviceMemory && n.deviceMemory <= 4) || (n.hardwareConcurrency && n.hardwareConcurrency <= 4) ||
      (n.connection && n.connection.saveData) || (W.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    var forced = localStorage.getItem('vn_smooth');
    if (forced === 'lite') weak = true; else if (forced === 'full') weak = false;
    cls('vn-lite', weak);
  } catch (e) {}

  /* 1. typing + keyboard flags */
  var isField = function (el) { return el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|file|color)$/i.test(el.type)) || el.isContentEditable); };
  var offT = 0;
  D.addEventListener('focusin', function (e) { if (isField(e.target)) { clearTimeout(offT); cls('vn-typing', true); } }, true);
  D.addEventListener('focusout', function () { clearTimeout(offT); offT = setTimeout(function () { if (!isField(D.activeElement)) cls('vn-typing', false); }, 350); }, true);

  var vv = W.visualViewport, base = 0, kb = false, raf = 0;
  function measure() {
    raf = 0; if (!vv) return;
    var h = vv.height; if (!base || h > base) base = h;           /* tallest viewport seen = keyboard closed */
    var on = h < base * 0.8;
    if (on === kb) return; kb = on; cls('vn-kbd', on);
    if (!on) repaint();
  }
  if (vv) vv.addEventListener('resize', function () { if (!raf) raf = requestAnimationFrame(measure); }, { passive: true });
  W.addEventListener('orientationchange', function () { base = 0; });

  /* 3. black-screen recovery: a 1-frame opacity nudge makes the GPU process rebuild the layer tree without a reflow */
  var rp = 0;
  function repaint() {
    if (rp) return;
    rp = requestAnimationFrame(function () {
      H.style.opacity = '0.999';
      requestAnimationFrame(function () { H.style.opacity = ''; rp = 0; });
    });
  }
  D.addEventListener('visibilitychange', function () { if (!D.hidden) repaint(); });
  W.addEventListener('pageshow', repaint);
  W.addEventListener('focus', repaint);

})();
