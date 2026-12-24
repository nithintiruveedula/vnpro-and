/* v144 - call screen behaviour: in a connected video call the controls hide after a few seconds; a tap on the picture brings them back. */
(function () {
  'use strict';
  var D = document, v = D.getElementById('callView'); if (!v || v.__vncw) return; v.__vncw = true;
  var IDLE = 4000, T = 0;
  function remote() { return D.getElementById('remoteVideo'); }
  function isVideo() { var r = remote(); return v.classList.contains('show') && !!r && !r.classList.contains('hidden-video'); }
  function connected() { try { return typeof callState !== 'undefined' && callState.status === 'active'; } catch (e) { return false; } }
  function busy() { return !!D.querySelector('#callView .vnpro-mini, .modal.show, .vn139-back'); }
  /* classList.remove() on an absent class still rewrites the attribute and would re-trigger the observer forever: only touch the class when it changes */
  function setOff(on) { var has = v.classList.contains('vncw-off'); if (on && !has) v.classList.add('vncw-off'); else if (!on && has) v.classList.remove('vncw-off'); }
  function arm() {
    clearTimeout(T); T = 0;
    if (!isVideo()) { setOff(false); return; }
    T = setTimeout(function () {
      if (!isVideo()) { setOff(false); return; }
      if (connected() && !busy()) setOff(true); else arm();
    }, IDLE);
  }
  function show() { setOff(false); arm(); }
  v.addEventListener('click', function (e) {
    if (!isVideo()) return;
    if (e.target.closest && e.target.closest('button,a,input,.vnpro-minibar')) { arm(); return; }   /* a control was used: keep the bar up a little longer */
    if (v.classList.contains('vncw-off')) show(); else { setOff(true); clearTimeout(T); }
  });
  if ('MutationObserver' in window) new MutationObserver(function () { if (!isVideo()) { clearTimeout(T); T = 0; setOff(false); } else if (!v.classList.contains('vncw-off') && !T) arm(); })
    .observe(v, { subtree: true, attributes: true, attributeFilter: ['class'] });
  arm();
})();
