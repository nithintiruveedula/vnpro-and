/* =========================================================
   VNmessenger v31 — large-text guard
   The text size can now go up to 200% (Settings → Accessibility, or chat ⋮ → Text size).
   This file only flags very large scales on <html> (data-vn-xl) so css/vn-v31.css can keep the
   navigation, composer and music chips usable. No network, no storage, no timers.
   ========================================================= */
(() => {
  'use strict';
  if (window.VN31) return;
  const root = document.documentElement;
  const scale = () => parseFloat(root.style.getPropertyValue('--vn-font-scale')) || 1;
  const flag = () => { const s = scale(); if (s > 1.45) root.setAttribute('data-vn-xl', s > 1.8 ? '2' : '1'); else root.removeAttribute('data-vn-xl'); };
  flag();
  try { new MutationObserver(flag).observe(root, { attributes: true, attributeFilter: ['style'] }); } catch (_) {}
  window.VN31 = { scale, flag };
})();
