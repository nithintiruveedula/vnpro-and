/* VNmessenger v36 — small animation helpers (no network, no storage).
   · track change in the music player -> v36-swap class for ~0.6 s (title slides, artwork re-pops)
   · music paused -> the little equaliser bars in the songs list pause too
   · taps give a light haptic tick on phones that support it (only the play/pause controls) */
(() => {
  'use strict';
  if (window.VN36) return;
  const root = document.documentElement, off = () => root.dataset.vnAnim === 'off' || root.dataset.vnPerf === 'lite';
  const swap = () => {
    if (off()) return;
    document.querySelectorAll('#vnmNP, .vnm-minibar, .vnm-float').forEach(n => { n.classList.remove('v36-swap'); void n.offsetWidth; n.classList.add('v36-swap'); setTimeout(() => n.classList.remove('v36-swap'), 650); });
  };
  const wire = () => {
    const M = window.VNMusic; if (!M || wire.done) return !!wire.done; wire.done = true;
    let last = '';
    M.on('track', () => { const c = M.cur && M.cur(); const k = c ? c.k + ':' + c.id : ''; if (k !== last) { last = k; swap(); } });
    M.on('state', () => root.classList.toggle('v36-paused', !(M.playing && M.playing())));
    root.classList.toggle('v36-paused', !(M.playing && M.playing()));
    return true;
  };
  VN.when(wire, () => {}, { max: 20000 });
  document.addEventListener('pointerdown', e => { const b = e.target.closest && e.target.closest('.vnm-pp, .vnm-mb-pp, .vntg-now-pp, #vntgPP'); if (b && e.pointerType !== 'mouse') try { navigator.vibrate && navigator.vibrate(8); } catch (_) {} }, { passive: true, capture: true });
  window.VN36 = { v: 36 };
})();
