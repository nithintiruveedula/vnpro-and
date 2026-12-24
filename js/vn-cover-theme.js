/* =========================================================
   VNmessenger v153 — Cover colours: the app's accent follows the cover of the song that is playing.
   • Reads the dominant, vibrant colour of the cover (YouTube thumbnail, Saavn cover, local file art) on the device (tiny canvas, nothing is sent anywhere).
   • Drives the accent tokens the whole app already uses (--primary, --primary-hover/-soft/-light, --ios-blue, --echo-a) through ONE variable, --vn-cover-c,
     which fades from the old colour to the new one (CSS @property). The colour is adjusted so white text on it stays readable.
   • Stops (and the theme's own colours return) when nothing plays, when the song is paused for a while, or when Settings > Music > "Cover colours across the app" is off.
   • Works with every theme: inline variables win over the theme's own accent only while a song is playing.
   Public: VNCoverTheme.apply(src|null) · .colorOf(src) · ._t (pure helpers for tests)
========================================================= */
(function () {
  'use strict';
  if (window.VNCoverTheme) return;
  const W = window, D = document, R = D.documentElement, M = () => W.VNMusic;
  const TOKENS = ['--primary', '--primary-hover', '--primary-soft', '--primary-light', '--ios-blue', '--echo-a'];
  const on = () => { try { return !(W.VNX && VNX.get && VNX.get('x_coverTheme') === false); } catch (_) { return true; } };

  /* ---------- colour maths (pure) ---------- */
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  function rgb2hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, s, l]; }
  function hsl2hex(h, s, l) { const f = n => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l), v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(v * 255).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); }
  /* from raw RGBA pixels: weight by saturation and mid brightness, vote by hue bucket (so a few vivid pixels beat a big grey area), then average the winning bucket */
  function dominant(px) {
    const B = {}; let any = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 200) continue; const [h, s, l] = rgb2hsl(px[i], px[i + 1], px[i + 2]); if (s < .18 || l < .1 || l > .92) continue;
      const w = s * (1 - Math.abs(l - .5) * 1.2), k = Math.floor(h / 20) % 18, o = B[k] || (B[k] = { w: 0, r: 0, g: 0, b: 0 }); o.w += w; o.r += px[i] * w; o.g += px[i + 1] * w; o.b += px[i + 2] * w; any++;
    }
    let best = null; Object.keys(B).forEach(k => { if (!best || B[k].w > best.w) best = B[k]; });
    return best && best.w > .4 && any >= 4 ? [Math.round(best.r / best.w), Math.round(best.g / best.w), Math.round(best.b / best.w)] : null;
  }
  /* an accent that white text can sit on: lightness .40–.56, saturation at least .5 */
  function accent(rgb) { const [h, s, l] = rgb2hsl(rgb[0], rgb[1], rgb[2]); return hsl2hex(h, clamp(s, .5, .9), clamp(l, .4, .56)); }
  const hueFallback = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return hsl2hex(h, .62, .5); };

  /* ---------- reading the cover ---------- */
  const cache = new Map();
  function colorOf(src) {
    if (cache.has(src)) return Promise.resolve(cache.get(src));
    return new Promise(res => {
      const im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = () => { try { const c = D.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 24, 24); const d = dominant(x.getImageData(0, 0, 24, 24).data), o = d ? accent(d) : null; cache.set(src, o); if (cache.size > 60) cache.delete(cache.keys().next().value); res(o); } catch (_) { res(null); } };
      im.onerror = () => res(null); im.src = src;
    });
  }
  /* where is the cover of the current song? */
  function coverOf(c) {
    if (!c) return '';
    if (c.k === 'y' && c.id) return 'https://i.ytimg.com/vi/' + c.id + '/mqdefault.jpg';
    const img = D.getElementById('vnmCover'); if (img && !img.hidden && img.src) return img.src;
    return c.cover || '';
  }

  /* ---------- applying ---------- */
  let cur = '', tok = 0, offT = 0;
  function clear() { clearTimeout(offT); tok++; cur = ''; R.removeAttribute('data-vn-cover'); TOKENS.forEach(t => R.style.removeProperty(t)); R.style.removeProperty('--vn-cover-c'); }
  function paint(hex) {
    if (!hex || hex === cur) return; cur = hex;
    R.style.setProperty('--vn-cover-c', hex);
    R.style.setProperty('--primary', 'var(--vn-cover-c)');
    R.style.setProperty('--primary-hover', 'color-mix(in srgb, var(--vn-cover-c) 82%, #fff)');
    R.style.setProperty('--primary-soft', 'color-mix(in srgb, var(--vn-cover-c) 14%, transparent)');
    R.style.setProperty('--primary-light', 'color-mix(in srgb, var(--vn-cover-c) 24%, transparent)');
    R.style.setProperty('--ios-blue', 'var(--vn-cover-c)');
    R.style.setProperty('--echo-a', 'var(--vn-cover-c)');
    R.setAttribute('data-vn-cover', '1');
  }
  async function apply(src) {
    if (!on() || !src) return clear();
    const my = ++tok, c = M() && M().cur && M().cur(); let col = null;
    if (/^https?:|^blob:|^data:/.test(src)) col = await colorOf(src);
    if (my !== tok) return;
    paint(col || hueFallback(String((c && (c.title || c.id)) || 'x')));
  }
  function sync() {
    const m = M(); let c = null; try { c = m && m.cur(); } catch (_) {}
    if (!c || !on()) return clear();
    clearTimeout(offT); apply(coverOf(c));
  }
  /* long pause = the theme comes back (a paused player should not keep recolouring the app all day) */
  function onState() {
    const m = M(); if (!m) return; let p = false; try { p = m.playing(); } catch (_) {}
    clearTimeout(offT); if (!p && cur) offT = setTimeout(() => { try { if (!m.playing()) clear(); } catch (_) {} }, 10 * 60 * 1000); else if (p && !cur) sync();
  }
  function wire() {
    const m = M(); if (!m || wire.done) return !!wire.done; wire.done = true;
    m.on('track', () => { setTimeout(sync, 60); setTimeout(sync, 1400); });          /* a second look: local files get their art a moment later */
    m.on('cover', () => setTimeout(sync, 120)); m.on('state', onState); m.on('stop', clear);
    try { if (W.VNX && VNX.onChange) VNX.onChange(k => { if (k === 'x_coverTheme') sync(); }); } catch (_) {}
    sync(); return true;
  }
  if (!wire()) { let n = 0; const iv = setInterval(() => { if (wire() || ++n > 80) clearInterval(iv); }, 500); }
  W.VNCoverTheme = { apply, colorOf, clear, _t: { dominant, accent, rgb2hsl, hsl2hex, coverOf, hueFallback } };
})();
