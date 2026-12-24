/* VNmessenger v35 — reliable taps in the music player + faster start.
   Touch: the song list is rebuilt now and then (library refresh, sorting). A finger that went down on a row before the rebuild used to lose its tap.
   This turns a short, still touch into a click on whatever [data-row] / [data-a] is under the finger when it lifts, if it is the same item that was pressed.
   The browser's own click that follows is swallowed so nothing fires twice. Scrolling (movement > 10 px, or the browser cancelling the touch) never taps. */
(() => {
  'use strict';
  if (window.VN35) return;
  const SEL = '[data-row], [data-a]', ROOT = '.vnm-app, .vnm-float';
  let down = null, swallowUntil = 0, swallowKey = '';
  const keyOf = el => el ? (el.dataset.row != null ? 'r' + el.dataset.row + '|' + (el.dataset.src || '') + '|' + (el.dataset.oi || '') + (el.dataset.qi || '') : 'a' + el.dataset.a + '|' + (el.dataset.i || el.dataset.m || el.dataset.q || '')) : '';
  const pick = t => { const el = t && t.closest ? t.closest(SEL) : null; return el && el.closest(ROOT) ? el : null; };
  const rowOrBtn = t => { const b = t && t.closest ? t.closest('[data-a]') : null; return (b && b.closest(ROOT)) ? b : pick(t); };
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    const el = rowOrBtn(e.target); if (!el || el.closest('input, textarea, select, [type="range"]')) { down = null; return; }
    down = { x: e.clientX, y: e.clientY, t: performance.now(), k: keyOf(el), id: e.pointerId };
  }, { capture: true, passive: true });
  document.addEventListener('pointermove', e => { if (down && e.pointerId === down.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) down = null; }, { capture: true, passive: true });
  document.addEventListener('pointercancel', () => { down = null; }, { capture: true, passive: true });
  document.addEventListener('pointerup', e => {
    const d = down; down = null; if (!d || e.pointerId !== d.id) return;
    if (performance.now() - d.t > 600 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) return;
    const under = document.elementFromPoint(e.clientX, e.clientY), el = rowOrBtn(under);
    if (!el || keyOf(el) !== d.k) return;
    const live = e.target && e.target.isConnected ? e.target.closest(SEL) : null;
    if (live && live.isConnected && live === el) return;                 // the page is intact: let the normal click happen
    swallowUntil = performance.now() + 500; swallowKey = d.k;                                // the page was rebuilt under the finger: tap the new element ourselves
    try { el.click(); } catch (_) {}
  }, { capture: true, passive: true });
  /* plan75 N7: swallow only the ONE trusted click that belongs to the replayed tap (same key), never a genuine second tap on another row */
  document.addEventListener('click', e => {
    if (!swallowUntil || performance.now() >= swallowUntil || !e.isTrusted) return;
    const el = pick(e.target); if (!el || keyOf(el) !== swallowKey) return;
    swallowUntil = 0; swallowKey = ''; window.VN35.swallowed = (window.VN35.swallowed || 0) + 1;
    e.stopImmediatePropagation(); e.preventDefault();
  }, true);

  /* faster start: while the phone is idle, quietly warm the files the music and reels tabs need */
  const warm = () => { try { ['/js/vn-music-core.js', '/js/vn-music-reco.js', '/js/vn-music-ui.js'].forEach(u => fetch(u, { priority: 'low' }).catch(() => {})); } catch (_) {} };
  if (!(navigator.connection && navigator.connection.saveData) && !(window.VN && VN.net && VN.net.weak())) (window.requestIdleCallback || (f => setTimeout(f, 4000)))(warm, { timeout: 6000 });
  window.VN35 = Object.assign(window.VN35 || {}, { v: 35 });
})();
