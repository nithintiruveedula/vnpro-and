/* VNmessenger v100 - popup touch handling. Two classic phone bugs, fixed once for every sheet / dialog / menu:
   1. "ghost tap": the finger that opened a popup also fires a click on the backdrop a moment later, closing it again.
      A backdrop click in the first 220 ms after a popup appears is ignored.
   2. "tap-through": a tap on a popup button closes the popup and the same tap then lands on whatever is underneath.
      A click that follows a pointer-down made INSIDE a popup, but lands outside every popup within 600 ms, is ignored.
   Plus: a tap on the dimmed area never scrolls the page behind (CSS in overlays.css). No timers while idle. */
(function () {
  'use strict';
  if (window.VNPopupTouch) return;
  var D = document;
  var POP = '.vn40-sheet,.vns-meter-sheet,.vnap-sheet,.vn15-sheet,.vn-sheet,.vntg-sheet,.vn-popover,.vn-cm,.modal,.vnm-sheet,[role="dialog"][aria-modal="true"]';
  var BD = '.vn40-sheet-bd,.vnap-bd,.vn-sheet-bd,.modal-backdrop,[data-x="1"]';
  var opened = new WeakMap(), downAt = 0, downPop = null;
  function mark(n) { if (n.nodeType === 1 && n.matches && n.matches(POP) && !opened.has(n)) opened.set(n, performance.now()); }
  function scan(n) { if (n.nodeType !== 1) return; mark(n); if (n.querySelectorAll) n.querySelectorAll(POP).forEach(mark); }
  var mo = new MutationObserver(function (list) { for (var i = 0; i < list.length; i++) for (var j = 0; j < list[i].addedNodes.length; j++) scan(list[i].addedNodes[j]); });
  function start() { try { mo.observe(D.body, { childList: true, subtree: true }); } catch (_) {} }
  if (D.body) start(); else D.addEventListener('DOMContentLoaded', start, { once: true });

  /* a popup becomes "open" the moment it is added; .show-style popups that already exist are marked when their class flips */
  var cm = new MutationObserver(function (list) { for (var i = 0; i < list.length; i++) { var t = list[i].target; if (t.matches && t.matches(POP) && /\b(show|on|open)\b/.test(t.className || '')) opened.set(t, performance.now()); } });
  function startClass() { try { cm.observe(D.body, { attributes: true, attributeFilter: ['class'], subtree: true }); } catch (_) {} }
  if (D.body) startClass(); else D.addEventListener('DOMContentLoaded', startClass, { once: true });

  D.addEventListener('pointerdown', function (e) {
    var p = e.target.closest && e.target.closest(POP);
    downPop = p || null; downAt = p ? performance.now() : 0;
  }, { capture: true, passive: true });

  D.addEventListener('click', function (e) {
    if (!e.isTrusted) return;   /* only real finger / mouse taps; script clicks (row.click()) pass untouched */
    var t = e.target, now = performance.now(), pop = t.closest && t.closest(POP);
    /* 1. ghost tap on a backdrop just after opening */
    var bd = t.closest && t.closest(BD), host = bd && bd.closest && bd.closest(POP);
    if (host && opened.has(host) && now - opened.get(host) < 220) { e.stopPropagation(); e.preventDefault(); return; }
    if (t.matches && t.matches(POP) && opened.has(t) && now - opened.get(t) < 220) { e.stopPropagation(); e.preventDefault(); return; }
    /* 2. tap-through after a popup button closed its popup */
    if (!pop && downPop && now - downAt < 600 && !D.contains(downPop)) { downPop = null; e.stopPropagation(); e.preventDefault(); }
  }, true);

  window.VNPopupTouch = { version: 100 };
})();
