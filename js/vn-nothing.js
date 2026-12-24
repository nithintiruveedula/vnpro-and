/* v134 - UI look manager: Nothing skin, Icon studio, Home widgets, Echo-style music colours, glass quality entry points.
   All choices are saved on this device only (localStorage "vn_ui134"). The look itself lives in css/components/{nothing,echo,glass-fast}.css. */
(function () {
  'use strict';
  var W = window, D = document, R = D.documentElement, KEY = 'vn_ui134';
  var DEF = { skin: 'default', pack: 'line', stroke: 2, color: 'text', custom: '#D71921', scale: 1.4, emoji: {}, widgets: false, music: 'echo' };
  var P = Object.assign({}, DEF);
  try { P = Object.assign(P, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (_) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(t) { try { (W.VNX && VNX.toast ? VNX.toast : W.toast || function () {})(t); } catch (_) {} }

  /* ---------- fonts: dot-matrix display type, loaded only when something uses it ---------- */
  var fontOn = false;
  function needFont() { if (fontOn || !(P.skin === 'nothing' || P.widgets)) return; fontOn = true; var l = D.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Doto:wght@400;600;800&display=swap'; D.head.appendChild(l); }

  /* ---------- apply everything to the page ---------- */
  var NAV = { chatsPage: 'Chats', peoplePage: 'People', aiPage: 'AI', profilePage: 'Settings' };
  function applyEmoji() {
    D.querySelectorAll('.nav-item[data-tab]').forEach(function (b) {
      var ic = b.querySelector('.nav-icon'); if (!ic) return; var e = P.emoji && P.emoji[b.dataset.tab];
      if (e) { if (!ic.dataset.vnSvg) ic.dataset.vnSvg = ic.innerHTML; ic.innerHTML = '<span class="vn-ico-emoji">' + esc(e) + '</span>'; }
      else if (ic.dataset.vnSvg) { ic.innerHTML = ic.dataset.vnSvg; delete ic.dataset.vnSvg; }
    });
  }
  function apply() {
    if (P.skin === 'nothing') R.setAttribute('data-vn-skin', 'nothing'); else R.removeAttribute('data-vn-skin');
    var custom = P.pack !== 'line' || +P.stroke !== 2 || P.color !== 'text' || +P.scale !== 1.4;
    if (custom) {
      R.setAttribute('data-vn-icons', ''); R.setAttribute('data-vn-icons-pack', P.pack); R.setAttribute('data-vn-icons-color', P.color);
      R.style.setProperty('--vn-ico-sw', String(P.stroke)); R.style.setProperty('--vn-ico-scale', String(P.scale)); R.style.setProperty('--vn-ico-custom', P.custom);
    } else { ['data-vn-icons', 'data-vn-icons-pack', 'data-vn-icons-color'].forEach(function (a) { R.removeAttribute(a); }); ['--vn-ico-sw', '--vn-ico-scale', '--vn-ico-custom'].forEach(function (v) { R.style.removeProperty(v); }); }
    R.setAttribute('data-vn-music', P.music === 'classic' ? 'classic' : 'echo');
    applyEmoji(); needFont(); widgets();
  }
  function set(k, v) { P[k] = v; save(); apply(); }

  /* ---------- Echo: colour from the cover, mini-player progress ---------- */
  var colCache = {};
  function hueOf(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return 'hsl(' + h + ',62%,62%)'; }
  function colorFrom(src) {
    return new Promise(function (res) {
      if (colCache[src]) return res(colCache[src]);
      var im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = function () {
        try {
          var c = D.createElement('canvas'); c.width = c.height = 12; var x = c.getContext('2d'); x.drawImage(im, 0, 0, 12, 12); var d = x.getImageData(0, 0, 12, 12).data, best = null, bs = -1;
          for (var i = 0; i < d.length; i += 4) { var r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0, lum = (r + g + b) / 3, sc = sat * (1 - Math.abs(lum - 135) / 200); if (sc > bs) { bs = sc; best = [r, g, b]; } }
          var o = best && bs > .12 ? 'rgb(' + best.join(',') + ')' : null; colCache[src] = o; res(o);
        } catch (_) { res(null); }
      };
      im.onerror = function () { res(null); }; im.src = src;
    });
  }
  function echoColor() {
    var M = W.VNMusic; if (!M || P.music === 'classic') return; var c = null; try { c = M.cur(); } catch (_) {} if (!c) return;
    var img = D.getElementById('vnmCover'), src = img && !img.hidden && img.src ? img.src : (c.cover || '');
    var set1 = function (col) { R.style.setProperty('--echo-a', col || hueOf(String(c.title || c.id || 'x'))); };
    if (src && /^https?:|^blob:/.test(src)) colorFrom(src).then(set1); else set1(null);
  }
  var progT = 0;
  function prog() {
    var M = W.VNMusic; if (!M || P.music === 'classic') return; var d = 0, t = 0; try { d = M.dur(); t = M.time(); } catch (_) {}
    var pct = d > 0 ? Math.max(0, Math.min(100, t / d * 100)).toFixed(1) + '%' : '0%';
    ['vnmMini', 'vnmFloat'].forEach(function (id) { var e = D.getElementById(id); if (e && !e.hidden) e.style.setProperty('--echo-prog', pct); });
  }
  function wireMusic() {
    var M = W.VNMusic; if (!M || wireMusic.done) return !!wireMusic.done; wireMusic.done = true;
    M.on('track', function () { setTimeout(echoColor, 250); setTimeout(echoColor, 1500); }); M.on('cover', function () { setTimeout(echoColor, 150); });
    (function loop() { if (!D.hidden) prog(); progT = setTimeout(loop, 700); })(); echoColor(); return true;
  }

  /* ---------- Home widgets (Chats tab) ---------- */
  var strip = null, clockT = 0;
  function two(n) { return n < 10 ? '0' + n : '' + n; }
  function clockHtml() {
    var d = new Date(), days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'], mo = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], w = null;
    try { w = W.VNContext && VNContext.summary(); } catch (_) {}
    return '<div class="vnw-dotgrid"></div><small>' + days[d.getDay()] + ' ' + d.getDate() + ' ' + mo[d.getMonth()] + '</small><div class="vnw-clock"><b>' + two(d.getHours()) + ':' + two(d.getMinutes()) + '</b></div>' +
      '<div class="vnw-row"><span class="vnw-temp">' + (w ? esc(w.temp) : '--') + '</span><small>' + (w ? esc(w.word) + (w.place ? ' · ' + esc(w.place.split(',')[0]) : '') : 'Weather off') + '</small></div>';
  }
  function playHtml() {
    var M = W.VNMusic, c = null, pl = false; try { c = M && M.cur(); pl = M && M.playing(); } catch (_) {}
    if (!c) return '<small>Music</small><div class="vnw-play"><div class="t"><b>Nothing playing</b><i>Tap to open your music</i></div></div><div class="vnw-ctl"><span class="pp">▶</span></div>';
    var cover = c.cover || (c.k === 'y' ? 'https://i.ytimg.com/vi/' + c.id + '/default.jpg' : '');
    return '<small>' + (pl ? 'Now playing' : 'Paused') + '</small><div class="vnw-play"><div class="art" style="' + (cover ? 'background-image:url(' + esc(cover) + ')' : '') + '"></div><div class="t"><b>' + esc(c.title) + '</b><i>' + esc(c.artist || '') + '</i></div></div>' +
      '<div class="vnw-ctl"><span data-w="prev">⏮</span><span class="pp" data-w="pp">' + (pl ? '⏸' : '▶') + '</span><span data-w="next">⏭</span></div>';
  }
  function quickHtml() { return '<small>Quick</small><div class="vnw-quick"><span data-w="q-music"><i>♫</i>Music</span><span data-w="q-reels"><i>▶</i>Reels</span><span data-w="q-ai"><i>✨</i>AI</span><span data-w="q-set"><i>⚙</i>Settings</span></div>'; }
  function paintWidgets() {
    if (!strip || strip.hidden) return; var a = strip.querySelector('[data-k="clock"]'), b = strip.querySelector('[data-k="play"]');
    if (a) a.innerHTML = clockHtml(); if (b) b.innerHTML = playHtml();
  }
  function widgets() {
    var page = D.getElementById('chatsPage'), list = D.getElementById('chatList'); if (!page || !list) return;
    if (!P.widgets) { if (strip) strip.hidden = true; clearTimeout(clockT); return; }
    if (!strip) {
      strip = D.createElement('div'); strip.className = 'vnw-strip'; strip.id = 'vnwStrip'; strip.setAttribute('aria-label', 'Home widgets');
      strip.innerHTML = '<button class="vnw" data-k="clock" type="button" aria-label="Clock and weather"></button><div class="vnw" data-k="play" role="button" tabindex="0"></div><div class="vnw" data-k="quick"></div>';
      strip.querySelector('[data-k="quick"]').innerHTML = quickHtml();
      list.parentNode.insertBefore(strip, list);
      strip.addEventListener('click', function (e) {
        var t = e.target.closest('[data-w]'), M = W.VNMusic;
        if (t) { var a = t.dataset.w; try {
          if (a === 'pp') M.toggle(); else if (a === 'next') M.next(false); else if (a === 'prev') M.prev();
          else if (a === 'q-music') openMusic(); else if (a === 'q-reels') { W.VNReels ? VNReels.open() : toast('Reels are still loading'); }
          else if (a === 'q-ai') navTo('aiPage'); else if (a === 'q-set') navTo('profilePage'); } catch (_) {} e.stopPropagation(); return; }
        if (e.target.closest('[data-k="play"]')) openMusic();
        if (e.target.closest('[data-k="clock"]')) { try { W.VNContext && VNContext.refresh(true).then(paintWidgets); } catch (_) {} toast('Refreshing weather'); }
      });
    }
    strip.hidden = false; paintWidgets(); clearTimeout(clockT); (function tickc() { if (!D.hidden) paintWidgets(); clockT = setTimeout(tickc, 30000); })();
    try { if (W.VNContext) VNContext.refresh(false).then(paintWidgets, function () {}); } catch (_) {}
    var M = W.VNMusic; if (M && !widgets.m) { widgets.m = 1; M.on('state', paintWidgets); M.on('track', paintWidgets); }
  }
  function navTo(id) { var b = D.querySelector('.nav-item[data-tab="' + id + '"]'); if (b) b.click(); }
  function openMusic() { if (W.VNMusicUI) VNMusicUI.open(); else toast('Music is still loading'); }

  /* ---------- Icon studio ---------- */
  var SAMPLE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H8l-4 4z"/></svg>';
  function studio() {
    var ov = D.createElement('div'); ov.className = 'vnis-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Icon studio');
    var packs = [['line', 'Line'], ['dots', 'Dots'], ['duo', 'Duo'], ['bold', 'Bold']];
    ov.innerHTML = '<div class="vnis-card"><div class="vnis-h"><b>Icon studio</b><button type="button" class="vnis-x" aria-label="Close">✕</button></div>' +
      '<div class="vnis-pv" id="vnisPv">' + [1, 2, 3, 4].map(function () { return SAMPLE; }).join('') + '</div>' +
      '<div class="vnis-packs">' + packs.map(function (p) { return '<button type="button" class="vnis-pack" data-p="' + p[0] + '">' + SAMPLE + p[1] + '</button>'; }).join('') + '</div>' +
      '<div class="vnis-row"><span>Line weight</span><input id="vnisSw" type="range" min="1" max="3.2" step=".2"></div>' +
      '<div class="vnis-row"><span>Size</span><input id="vnisSc" type="range" min="1.1" max="1.8" step=".05"></div>' +
      '<div class="vnis-row"><span>Colour</span><select id="vnisCol"><option value="text">Match text</option><option value="accent">Accent</option><option value="custom">Custom</option></select><input id="vnisCu" type="color"></div>' +
      '<div class="vnis-h2">Bottom bar emoji (leave empty for the normal icon)</div><div class="vnis-emoji">' + Object.keys(NAV).map(function (k) { return '<label>' + NAV[k] + '<input data-e="' + k + '" maxlength="4" value="' + esc((P.emoji || {})[k] || '') + '"></label>'; }).join('') + '</div>' +
      '<div class="vnis-row"><button type="button" class="vn12-btn ghost" id="vnisReset">Reset</button><button type="button" class="vn12-btn" id="vnisDone">Done</button></div></div>';
    D.body.appendChild(ov);
    var sync = function () {
      ov.querySelectorAll('.vnis-pack').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.p === P.pack)); });
      ov.querySelector('#vnisSw').value = P.stroke; ov.querySelector('#vnisSc').value = P.scale; ov.querySelector('#vnisCol').value = P.color; ov.querySelector('#vnisCu').value = P.custom;
      ov.querySelector('#vnisCu').hidden = P.color !== 'custom';
    };
    var close = function () { ov.remove(); };
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('.vnis-x,#vnisDone')) close(); var p = e.target.closest('.vnis-pack'); if (p) { var v = p.dataset.p; if (v === 'bold') { P.pack = 'line'; P.stroke = 2.8; } else { P.pack = v; if (v === 'dots') P.stroke = Math.max(P.stroke, 2); } save(); apply(); sync(); }
      if (e.target.id === 'vnisReset') { P.pack = 'line'; P.stroke = 2; P.color = 'text'; P.scale = 1.4; P.emoji = {}; save(); apply(); sync(); ov.querySelectorAll('[data-e]').forEach(function (i) { i.value = ''; }); } });
    ov.addEventListener('input', function (e) { var t = e.target;
      if (t.id === 'vnisSw') set('stroke', +t.value); else if (t.id === 'vnisSc') set('scale', +t.value); else if (t.id === 'vnisCol') { set('color', t.value); sync(); } else if (t.id === 'vnisCu') set('custom', t.value);
      else if (t.dataset && t.dataset.e) { var em = (P.emoji = P.emoji || {}); var v = t.value.trim(); if (v) em[t.dataset.e] = v; else delete em[t.dataset.e]; save(); applyEmoji(); } });
    sync();
  }

  W.VNUI134 = { get: function (k) { return P[k]; }, set: set, studio: studio, apply: apply, repaintWidgets: paintWidgets, echoColor: echoColor, prefs: P };
  function boot() {
    apply(); var n = 0; (function wm() { if (!wireMusic() && ++n <= 120) setTimeout(wm, 1000); })();
    if (P.widgets) { var m = 0; (function ww() { widgets(); if (!D.getElementById('vnwStrip') && ++m <= 30) setTimeout(ww, 700); })(); }
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
})();
