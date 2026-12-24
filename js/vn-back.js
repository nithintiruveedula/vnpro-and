/* =========================================================
   VNmessenger v65 — one Back-button stack (VNBack)
   Why: full-screen layers (Music, Now playing, a search or album page, a sheet…) each pushed their own browser-history entry and
   closed in their own way. Closing one by tapping a tab left an orphan entry behind (Back then "did nothing" or left the app) and
   Back on "Now playing" closed the whole Music screen.
   How: a layer calls  VNBack.push(id, close)  when it opens and  VNBack.pop(id)  when the APP closes it. Back (or the phone's back
   gesture) closes the top layer only. Entries nobody owns any more are skipped silently. Nothing else in the page is touched:
   history states from other code (chat, media viewer) are left alone.
========================================================= */
(function () {
  'use strict';
  if (window.VNBack) return;
  const stack = [];                                  // [{ id, close }] bottom → top
  let skipPops = 0;
  const mine = s => !!(s && typeof s === 'object' && s.vnb);
  function push(id, close) {
    const ex = stack.find(l => l.id === id); if (ex) { ex.close = close; return; }
    try { history.pushState({ vnb: id, d: stack.length + 1 }, ''); } catch (_) {}
    stack.push({ id, close });
  }
  /* the app closed the layer itself (tap, button): remove it and everything above it, and drop our history entries */
  function pop(id) {
    const i = stack.findIndex(l => l.id === id); if (i < 0) return;
    const n = stack.length - i; stack.splice(i, n);
    if (mine(history.state) && history.state.d >= i + 1) { skipPops++; try { history.go(-Math.min(n, history.state.d)); } catch (_) { skipPops--; } }
  }
  window.addEventListener('popstate', e => {
    if (skipPops > 0) { skipPops--; return; }
    const d = mine(e.state) ? e.state.d : 0;
    let closed = false;
    while (stack.length > d) { const l = stack.pop(); closed = true; try { l.close(true); } catch (_) {} }
    /* landed on an entry whose layer is already gone → step over it so Back is never a "dead press" */
    if (!closed && mine(e.state) && e.state.d > stack.length) { skipPops++; try { history.back(); } catch (_) { skipPops--; } }
  });
  window.VNBack = { push, pop, depth: () => stack.length, has: id => stack.some(l => l.id === id), top: () => (stack.length ? stack[stack.length - 1].id : '') };
})();
