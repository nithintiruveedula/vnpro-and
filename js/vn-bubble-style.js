/* =========================================================
   VNmessenger v95 — Bubble style picker (Settings > Chats), chosen by hand like Mood.
   Adds a tile grid with live previews above the colour swatches. The choice is kept on this device (localStorage vn_bubble_style)
   and applied as html[data-vn-bubble]; "Default" removes the attribute so the app's normal look (and Settings > Appearance >
   Bubble style) is untouched. index.html applies the saved style before first paint. CSS: css/components/bubble-style.css.
========================================================= */
(function () {
  'use strict';
  if (window.VNBubbleStyle) return;
  var D = document, root = D.documentElement, KEY = 'vn_bubble_style';
  var STYLES = [['', 'Default', '💬'], ['soft', 'Soft', '☁️'], ['pill', 'Pill', '💊'], ['sharp', 'Sharp', '◼️'], ['flat', 'Flat', '▭'],
    ['outline', 'Outline', '⭕'], ['glass', 'Glass', '🫧'], ['neon', 'Neon', '✨'], ['comic', 'Comic', '💥']];
  var ok = function (k) { return STYLES.some(function (s) { return s[0] === k; }); };
  var get = function () { try { var v = localStorage.getItem(KEY) || ''; return ok(v) ? v : ''; } catch (_) { return ''; } };
  function apply(k) {
    if (k) root.setAttribute('data-vn-bubble', k); else root.removeAttribute('data-vn-bubble');
    try { D.dispatchEvent(new CustomEvent('vn:bubble-style', { detail: { style: k } })); } catch (_) {}
  }
  function set(k) {
    if (!ok(k)) return get();
    try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); } catch (_) {}
    apply(k); return k;
  }

  function ui() {
    var box = D.createElement('div'); box.className = 'vnbs';
    box.innerHTML = '<div class="vnbs-lab" id="vnbsLab">Bubble style</div><div class="vnbs-grid" role="group" aria-labelledby="vnbsLab"></div>' +
      '<p class="vnbs-note">Pick how message bubbles look. Colours below still apply.</p>';
    var grid = box.querySelector('.vnbs-grid');
    STYLES.forEach(function (s) {
      var b = D.createElement('button'); b.type = 'button'; b.className = 'vnbs-tile'; b.dataset.k = s[0];
      if (s[0]) b.dataset.s = s[0];
      b.innerHTML = '<span class="vnbs-prev" aria-hidden="true"><span class="vnbs-row theirs"><span class="bubble">Hey 👋</span></span><span class="vnbs-row mine"><span class="bubble">Hi!</span></span></span><b></b>';
      b.querySelector('b').textContent = s[1];
      b.setAttribute('aria-label', s[1] + ' bubbles');
      grid.appendChild(b);
    });
    function paint() { var cur = get(); grid.querySelectorAll('.vnbs-tile').forEach(function (t) { t.setAttribute('aria-pressed', String(t.dataset.k === cur)); }); }
    grid.addEventListener('click', function (e) { var t = e.target.closest('.vnbs-tile'); if (!t) return; set(t.dataset.k); paint(); });
    paint(); return box;
  }

  /* Settings > Chats builds its colour block with VN42.bubbleUI(); put the style grid on top of it. */
  function wrap() {
    var V = window.VN42; if (!V || !V.bubbleUI || V.bubbleUI.__vnbs) return !!(V && V.bubbleUI);
    var orig = V.bubbleUI;
    V.bubbleUI = function () { var box = orig.apply(this, arguments); try { box.insertBefore(ui(), box.firstChild); } catch (_) {} return box; };
    V.bubbleUI.__vnbs = 1; return true;
  }
  if (!wrap()) { var n = 0, i = setInterval(function () { if (wrap() || ++n > 40) clearInterval(i); }, 250); }

  apply(get());
  window.VNBubbleStyle = { get: get, set: set, refresh: function () { apply(get()); }, list: function () { return STYLES.map(function (s) { return { key: s[0], name: s[1] }; }); }, ui: ui };
})();
