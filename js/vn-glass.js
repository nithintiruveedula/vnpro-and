/* VNmessenger v38 — Glass mode helpers. The mode itself lives in app.js (Light / Dark / Glass / System); this wires "Dark glass / Light glass" and the Frost strength,
   and pauses the glass colour drift while you scroll or the app is in the background (less work = smoother). */
(() => {
  'use strict';
  if (window.VNGlass) return;
  const R = document.documentElement, BASE = 'vnm-glass-base', FROST = 'vnm-glass-frost', THEME = 'vnm-theme';
  const frost = () => { const f = localStorage.getItem(FROST); return f === 'soft' || f === 'strong' ? f : 'medium'; };
  const paintFrost = () => {
    if (R.hasAttribute('data-glass')) R.setAttribute('data-glass-frost', frost()); else R.removeAttribute('data-glass-frost');
    document.querySelectorAll('[data-glass-frost]').forEach(b => { if (b !== R) b.classList.toggle('active', b.dataset.glassFrost === frost()); });
  };
  /* v127: setBase() is for a TAP on "Dark glass / Light glass" and switches to Glass. Settings that arrive from another device
     must NOT do that (it used to flip Light/Dark users into Glass and save "glass" back to the account) -> they call repaint(). */
  const setBase = (base, opts) => {
    try { if (localStorage.getItem(BASE) !== (base === 'light' ? 'light' : 'dark')) localStorage.setItem(BASE, base === 'light' ? 'light' : 'dark'); } catch (_) {}
    if (!(opts && opts.keepTheme) && typeof setThemePreference === 'function') setThemePreference('glass');
    setTimeout(paintFrost, 0);
  };
  const repaint = () => { try { if (typeof applyTheme === 'function') applyTheme(localStorage.getItem(THEME) || 'dark'); } catch (_) {} paintFrost(); };
  const setFrost = f => { try { localStorage.setItem(FROST, f); } catch (_) {} paintFrost(); };
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-glass-base], [data-glass-frost], [data-theme-option]');
    if (!b || b === R) return;
    if (b.dataset.glassBase) setBase(b.dataset.glassBase);
    else if (b.dataset.glassFrost) setFrost(b.dataset.glassFrost);
    else setTimeout(paintFrost, 0);
  });
  const sync = repaint;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync, { once: true }); else sync();
  setTimeout(paintFrost, 1500);                              // the new Settings screen builds its pages a moment after start

  /* pause the slow colour drift while scrolling / hidden */
  let st = 0;
  addEventListener('scroll', () => { if (!R.classList.contains('vn-scrolling')) R.classList.add('vn-scrolling'); clearTimeout(st); st = setTimeout(() => R.classList.remove('vn-scrolling'), 180); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => R.classList.toggle('vn-hidden', document.hidden));
  /* v134: glass quality. Auto picks from the device (memory / cores), then LOWERS itself if scrolling is measured to stutter; it never raises on its own,
     so a slow phone settles on a level that is smooth. Rich / Balanced / Light force a level. */
  const QK = 'vnm-glass-q', AK = 'vnm-glass-auto', LV = ['rich', 'balanced', 'lite'];
  const qpref = () => { const q = localStorage.getItem(QK); return LV.indexOf(q) >= 0 ? q : 'auto'; };
  const level = () => {
    const q = qpref(); if (q !== 'auto') return q;
    const a = localStorage.getItem(AK); if (LV.indexOf(a) >= 0) return a;
    const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
    if (R.dataset.vnPerf === 'lite' || mem <= 3 || cores <= 4) return 'lite';
    return mem <= 6 || cores <= 6 ? 'balanced' : 'rich';
  };
  const paintQ = () => { if (R.hasAttribute('data-glass')) R.setAttribute('data-glass-q', level()); else R.removeAttribute('data-glass-q'); };
  const setQuality = q => { try { localStorage.setItem(QK, LV.indexOf(q) >= 0 ? q : 'auto'); if (q === 'auto') localStorage.removeItem(AK); } catch (_) {} paintQ(); };
  let jank = 0, sampling = false;
  const sample = () => {
    if (sampling || qpref() !== 'auto' || !R.hasAttribute('data-glass') || level() === 'lite') return; sampling = true;
    let last = performance.now(), n = 0, over = 0;
    const step = now => {
      const dt = now - last; last = now; n++; if (dt > 26 && dt < 400) over++;
      if (n < 40 && R.classList.contains('vn-scrolling')) return requestAnimationFrame(step);
      sampling = false;
      if (n >= 24) { jank = over / n > .35 ? jank + 1 : Math.max(0, jank - 1); if (jank >= 2) { jank = 0; const next = LV[Math.min(2, LV.indexOf(level()) + 1)]; try { localStorage.setItem(AK, next); } catch (_) {} paintQ(); } }
    };
    requestAnimationFrame(step);
  };
  addEventListener('scroll', () => { if (!sampling) sample(); }, { capture: true, passive: true });
  new MutationObserver(paintQ).observe(R, { attributes: true, attributeFilter: ['data-glass', 'data-vn-perf'] });
  paintQ(); setTimeout(paintQ, 1500);
  window.VNGlass = { on: () => R.hasAttribute('data-glass'), setBase, setFrost, repaint, quality: () => qpref(), level, setQuality };
})();
