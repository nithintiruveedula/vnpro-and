/* =========================================================
   VNmessenger v120 - chat wallpaper effects + 12 more wallpapers
   Effects sit on the wallpaper LAYER only (#chatView::before / ::after, see css/components/effects.css), never on messages:
     blur, brightness, colour, vignette, and slow motion (drift / breathe / sway). Saved on this phone (localStorage 'vn120_wpfx').
   Motion stops for Reduce motion, Power saver, Lite mode and the system setting (CSS). Nothing is sent to the server.
========================================================= */
(function () {
  'use strict';
  if (window.VN120) return;
  var K = 'vn120_wpfx', root = document.documentElement;
  var DEF = { blur: 0, br: 100, sat: 100, vig: 0, mo: 'still' };
  var MOTION = [['still', 'Still'], ['drift', 'Drift'], ['breathe', 'Breathe'], ['sway', 'Sway']];
  function load() { try { var o = JSON.parse(localStorage.getItem(K) || '{}') || {}; return { blur: num(o.blur, 0, 20, 0), br: num(o.br, 50, 130, 100), sat: num(o.sat, 0, 200, 100), vig: num(o.vig, 0, 80, 0), mo: MOTION.some(function (m) { return m[0] === o.mo; }) ? o.mo : 'still' }; } catch (e) { return Object.assign({}, DEF); } }
  function num(v, a, b, d) { v = Number(v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; }
  var S = load();
  function save() { try { localStorage.setItem(K, JSON.stringify(S)); } catch (e) {} }
  function apply() {
    var st = root.style;
    st.setProperty('--vn120-blur', S.blur + 'px'); st.setProperty('--vn120-br', String(S.br / 100)); st.setProperty('--vn120-sat', String(S.sat / 100)); st.setProperty('--vn120-vig', String(S.vig / 100));
    root.setAttribute('data-vn120-wpm', S.mo);
    root.classList.toggle('vn120-wpfx', S.blur > 0 || S.br !== 100 || S.sat !== 100 || S.vig > 0 || S.mo !== 'still');
  }
  apply();

  /* ---------- 12 more wallpapers (added to the list the picker already draws) ---------- */
  var EXTRA = [
    { name: 'Aurora', tint: '#0e1b2e', image: 'linear-gradient(160deg,#0f2027 0%,#1f6f78 45%,#7b4bd6 100%)' },
    { name: 'Neon', tint: '#12082a', image: 'linear-gradient(135deg,#1b0b3a 0%,#7a1fa2 50%,#ff2f92 100%)' },
    { name: 'Peach', tint: '#fff1ea', image: 'linear-gradient(135deg,#ffd1b8 0%,#ffb3c1 100%)' },
    { name: 'Mint', tint: '#e8fbf3', image: 'linear-gradient(135deg,#b8f3d8 0%,#8fd6ff 100%)' },
    { name: 'Dusk', tint: '#2a1b3d', image: 'linear-gradient(180deg,#2b1055 0%,#7597de 100%)' },
    { name: 'Candy', tint: '#fff0fa', image: 'linear-gradient(135deg,#ffc3e8 0%,#c3d9ff 55%,#fff0b8 100%)' },
    { name: 'Ember', tint: '#2a0f0a', image: 'linear-gradient(160deg,#3a0d0d 0%,#b4361b 60%,#ff9a3d 100%)' },
    { name: 'Slate', tint: '#1c222b', image: 'linear-gradient(135deg,#232a35 0%,#3b4657 100%)' },
    { name: 'Paper', tint: '#faf6ee', image: 'radial-gradient(circle at 15% 20%,rgba(120,90,40,.06) 1.5px,transparent 1.5px),radial-gradient(circle at 70% 60%,rgba(120,90,40,.06) 1.5px,transparent 1.5px),linear-gradient(135deg,#fbf7ef,#f3ecdc)' },
    { name: 'Rose gold', tint: '#fbe9e4', image: 'linear-gradient(135deg,#f6d1c7 0%,#e9b8a8 50%,#f9e2d6 100%)' },
    { name: 'Deep sea', tint: '#06222f', image: 'linear-gradient(180deg,#02202c 0%,#06506b 60%,#0e7c8a 100%)' },
    { name: 'Grid', tint: '#101521', image: 'linear-gradient(rgba(120,150,255,.09) 1px,transparent 1px),linear-gradient(90deg,rgba(120,150,255,.09) 1px,transparent 1px),linear-gradient(135deg,#101521,#1a2340)' }
  ];
  function addPresets() {
    try { if (typeof WALLPAPER_PRESETS === 'undefined' || !Array.isArray(WALLPAPER_PRESETS)) return false; EXTRA.forEach(function (p) { if (!WALLPAPER_PRESETS.some(function (w) { return w.name === p.name; })) WALLPAPER_PRESETS.push(p); }); return true; } catch (e) { return false; }
  }
  addPresets(); document.addEventListener('DOMContentLoaded', addPresets);

  /* ---------- controls under the wallpaper swatches ---------- */
  function slider(k, label, min, max, unit) { return '<label class="vn120-rg"><span>' + label + '</span><input type="range" data-k="' + k + '" min="' + min + '" max="' + max + '" value="' + S[k] + '"><em>' + S[k] + unit + '</em></label>'; }
  function build() {
    var host = document.getElementById('chatWallpaperSwatches'); if (!host || !host.parentNode) return;
    var box = document.getElementById('vn120Fx');
    if (!box) { box = document.createElement('div'); box.id = 'vn120Fx'; box.className = 'vn120-fx'; host.parentNode.insertBefore(box, host.nextSibling); }
    box.innerHTML = '<div class="vn120-h">Wallpaper effects <button type="button" class="vn120-reset" data-r="1">Reset</button></div>' +
      slider('blur', 'Blur', 0, 20, 'px') + slider('br', 'Brightness', 50, 130, '%') + slider('sat', 'Colour', 0, 200, '%') + slider('vig', 'Vignette', 0, 80, '%') +
      '<div class="vn120-mo" role="group" aria-label="Wallpaper motion">' + MOTION.map(function (m) { return '<button type="button" data-mo="' + m[0] + '" class="' + (S.mo === m[0] ? 'on' : '') + '" aria-pressed="' + (S.mo === m[0]) + '">' + m[1] + '</button>'; }).join('') + '</div>' +
      '<p class="vn120-note">Applies to every chat wallpaper on this phone. Motion pauses in Power saver and Reduce motion.</p>';
    box.querySelectorAll('input[data-k]').forEach(function (i) { i.oninput = function () { S[i.dataset.k] = +i.value; i.nextSibling.textContent = i.value + (i.dataset.k === 'blur' ? 'px' : '%'); apply(); }; i.onchange = save; });
    box.querySelectorAll('[data-mo]').forEach(function (b) { b.onclick = function () { S.mo = b.dataset.mo; box.querySelectorAll('[data-mo]').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); apply(); save(); }; });
    box.querySelector('[data-r]').onclick = function () { S = Object.assign({}, DEF); apply(); save(); build(); };
  }
  function hook() { if (typeof window.renderWallpaperSwatches !== 'function' || window.renderWallpaperSwatches.__vn120) return !!(window.renderWallpaperSwatches && window.renderWallpaperSwatches.__vn120); var o = window.renderWallpaperSwatches; window.renderWallpaperSwatches = function () { var r = o.apply(this, arguments); try { addPresets(); build(); } catch (e) {} return r; }; window.renderWallpaperSwatches.__vn120 = 1; return true; }
  /* function declarations in app.js are globals; if the picker opens before this file ran, build the controls the first time it becomes visible */
  var tries = 0; (function again() { if (hook() || ++tries > 40) return; setTimeout(again, 500); })();
  var modal = document.getElementById('chatWallpaperSwatches'); if (modal && window.MutationObserver) new MutationObserver(function () { if (!document.getElementById('vn120Fx')) { try { build(); } catch (e) {} } }).observe(modal, { childList: true });
  /* ---------- AI fallback: if the Supabase AI function fails, try this site's own /api/ai (needs GEMINI_API_KEY on the host) ---------- */
  var apiAi = { dead: 0 };
  function wrapAi() {
    if (typeof window.callAI !== 'function' || window.callAI.__v120) return !!(window.callAI && window.callAI.__v120);
    var o = window.callAI, w = async function (prompt, opts) {
      try { return await o.apply(this, arguments); }
      catch (e) {
        if ((e && e.apiTried) || Date.now() < apiAi.dead || navigator.onLine === false || /cancelled/i.test(String(e && e.message))) throw e;
        try {
          var r = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: String(prompt), temperature: opts && typeof opts.temperature === 'number' ? opts.temperature : undefined }) });
          if (r.status === 501 || r.status === 404) { apiAi.dead = Date.now() + 6 * 3600e3; throw e; }
          var j = await r.json(); if (j && j.ok && j.text) return j.text;
        } catch (_) {}
        throw e;
      }
    }; w.__v120 = 1; window.callAI = w; return true;
  }
  var wt = 0; (function again() { if (wrapAi() || ++wt > 60) return; setTimeout(again, 700); })();
  window.VN120 = { get: function () { return Object.assign({}, S); }, set: function (p) { Object.assign(S, p || {}); save(); S = load(); apply(); }, extraWallpapers: EXTRA.length };
})();
