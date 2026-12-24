/* v145: Listening stats - kept ONLY on this device (localStorage "vn_mstats_v1"; nothing is sent to Supabase).
   Weekly / monthly graphs, top songs and artists, streak, and a Wrapped-style story. Open: VNStats.open() / VNStats.story('week'|'month'). */
(function () {
  'use strict';
  var W = window, D = document, KEY = 'vn_mstats_v1', DB = { d: {} }, dirty = false;
  try { DB = JSON.parse(localStorage.getItem(KEY) || 'null') || DB; if (!DB.d) DB.d = {}; } catch (e) { DB = { d: {} }; }
  var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
  var keyOf = function (t) { var d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function save() { if (!dirty) return; dirty = false; try { var keys = Object.keys(DB.d).sort(); while (keys.length > 400) delete DB.d[keys.shift()]; localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) {} }
  /* ---- recording ---- */
  var last = 0, curKey = '', curSec = 0, counted = false;
  function day() { var k = keyOf(Date.now()); return DB.d[k] || (DB.d[k] = { s: 0, p: 0, a: {}, t: {} }); }
  function tick() {
    var M = W.VNMusic, now = Date.now(), dt = last ? Math.min(10, (now - last) / 1000) : 0; last = now;
    try { if (!M || !M.playing() || !dt) return; var c = M.cur(); if (!c) return; var id = (c.title || '?') + '|' + (c.artist || ''), d = day(), ar = String(c.artist || 'Unknown').split(/[,&]/)[0].trim() || 'Unknown';
      if (id !== curKey) { curKey = id; curSec = 0; counted = false; }
      d.s += dt; curSec += dt; d.a[ar] = (d.a[ar] || 0) + dt; d.t[id] = d.t[id] || 0;
      if (!counted && curSec >= 30) { counted = true; d.p++; d.t[id]++; }
      dirty = true; } catch (e) {}
  }
  var n5 = 0; (function loop() { tick(); if (++n5 % 3 === 0) save(); setTimeout(loop, 5000); })(); W.addEventListener('pagehide', save); D.addEventListener('visibilitychange', function () { if (D.hidden) save(); });
  /* ---- aggregation ---- */
  function range(kind) {   /* -> { days:[{k,label,s}], title, prev } */
    var n = kind === 'month' ? 30 : 7, out = [], t = Date.now(), i, k, o, names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (i = n - 1; i >= 0; i--) { var dt = new Date(t - i * 864e5); k = keyOf(dt); o = DB.d[k] || { s: 0, p: 0, a: {}, t: {} }; out.push({ k: k, label: kind === 'month' ? String(dt.getDate()) : names[dt.getDay()], s: o.s, p: o.p, a: o.a, t: o.t, wd: dt.getDay() }); }
    var prev = 0; for (i = 2 * n - 1; i >= n; i--) { o = DB.d[keyOf(t - i * 864e5)]; if (o) prev += o.s; }
    return { days: out, prev: prev, n: n };
  }
  function sum(r) {
    var tot = 0, plays = 0, art = {}, song = {}, active = 0, best = null, wd = [0, 0, 0, 0, 0, 0, 0];
    r.days.forEach(function (d) { tot += d.s; plays += d.p; if (d.s > 60) active++; if (!best || d.s > best.s) best = d; wd[d.wd] += d.s; Object.keys(d.a).forEach(function (a) { art[a] = (art[a] || 0) + d.a[a]; }); Object.keys(d.t).forEach(function (t) { song[t] = (song[t] || 0) + d.t[t]; }); });
    var top = function (m) { return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1]; }); };
    var streak = 0; for (var i = r.days.length - 1; i >= 0; i--) { if (r.days[i].s > 60) streak++; else if (i !== r.days.length - 1) break; }
    var bw = 0; wd.forEach(function (v, i) { if (v > wd[bw]) bw = i; });
    return { tot: tot, plays: plays, active: active, best: best, art: top(art), song: top(song), streak: streak, wd: wd, bestWd: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][bw] };
  }
  var mins = function (s) { return Math.round(s / 60); };
  function human(s) { var m = mins(s); return m >= 120 ? (m / 60).toFixed(1).replace(/\.0$/, '') + ' h' : m + ' min'; }
  function songName(k) { var p = k.split('|'); return { t: p[0], a: p[1] || '' }; }
  /* ---- graph ---- */
  function bars(r, h) {
    var max = Math.max.apply(null, r.days.map(function (d) { return d.s; }).concat([60])), w = r.days.length, bw = 100 / w, today = r.days.length - 1, svg = '';
    r.days.forEach(function (d, i) { var bh = Math.max(d.s ? 3 : 1.5, d.s / max * (h - 20)); svg += '<rect class="' + (i === today ? 'now' : '') + '" x="' + (i * bw + bw * .18).toFixed(2) + '%" y="' + (h - 16 - bh).toFixed(1) + '" width="' + (bw * .64).toFixed(2) + '%" height="' + bh.toFixed(1) + '" rx="4"><title>' + esc(d.k) + ': ' + human(d.s) + '</title></rect>'; });
    var lab = r.days.map(function (d, i) { return '<span>' + ((w <= 10 || i % 5 === 4 || i === today) ? esc(d.label) : '') + '</span>'; }).join('');
    return '<svg class="vnst-bars" viewBox="0 0 100 ' + (h - 16) + '" preserveAspectRatio="none" width="100%" height="' + (h - 16) + '" role="img" aria-label="Minutes listened per day">' + svg + '</svg><div class="vnst-lab">' + lab + '</div>';
  }
  /* ---- stats panel ---- */
  var kind = 'week', box = null;
  function paint() {
    if (!box) return; var r = range(kind), s = sum(r), diff = r.prev ? Math.round((s.tot - r.prev) / r.prev * 100) : null;
    box.querySelector('.vnst-body').innerHTML =
      '<div class="vnst-seg" role="tablist"><button data-k="week" class="' + (kind === 'week' ? 'on' : '') + '">Week</button><button data-k="month" class="' + (kind === 'month' ? 'on' : '') + '">Month</button></div>' +
      '<div class="vnst-hero"><small>' + (kind === 'week' ? 'THIS WEEK' : 'LAST 30 DAYS') + '</small><b>' + mins(s.tot) + '<em> min</em></b><span>' + (diff === null ? 'Your first listening period' : (diff >= 0 ? '▲ ' : '▼ ') + Math.abs(diff) + '% vs the period before') + '</span></div>' +
      '<div class="vnst-card">' + bars(r, 150) + '</div>' +
      '<div class="vnst-tiles"><div><b>' + s.plays + '</b><small>songs played</small></div><div><b>' + s.active + '/' + r.n + '</b><small>active days</small></div><div><b>' + s.streak + '</b><small>day streak</small></div></div>' +
      '<button class="vnst-story" data-a="story">▶ Play your ' + (kind === 'week' ? 'week' : 'month') + ' story</button>' +
      '<h4>Top songs</h4>' + (s.song.slice(0, 5).filter(function (x) { return x[1] > 0; }).map(function (x, i) { var n = songName(x[0]); return '<div class="vnst-row"><i>' + (i + 1) + '</i><div><b>' + esc(n.t) + '</b><small>' + esc(n.a) + '</small></div><span>' + x[1] + '×</span></div>'; }).join('') || '<p class="vnst-none">Play a song for 30 seconds and it shows up here.</p>') +
      '<h4>Top artists</h4>' + (s.art.slice(0, 5).map(function (x, i) { return '<div class="vnst-row"><i>' + (i + 1) + '</i><div><b>' + esc(x[0]) + '</b></div><span>' + human(x[1]) + '</span></div>'; }).join('') || '<p class="vnst-none">No listening yet.</p>') +
      '<p class="vnst-note">Stored only on this device. Clearing the app data resets it.</p><button class="vnst-clear" data-a="clear">Reset my stats</button>';
  }
  function open() {
    if (box) return; save(); box = D.createElement('div'); box.id = 'vnStats'; box.className = 'vnst'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Listening stats');
    box.innerHTML = '<header><button class="vnst-x" data-a="close" aria-label="Back">‹</button><h3>Listening</h3></header><div class="vnst-body"></div>'; D.body.appendChild(box); paint();
    box.addEventListener('click', function (e) { var b = e.target.closest('[data-k],[data-a]'); if (!b) return; if (b.dataset.k) { kind = b.dataset.k; return paint(); }
      if (b.dataset.a === 'close') { box.remove(); box = null; } else if (b.dataset.a === 'story') story(kind);
      else if (b.dataset.a === 'clear') { (W.vnConfirm ? W.vnConfirm('Reset your listening stats? This only clears the numbers on this device.', { title: 'Reset stats?', confirmText: 'Reset' }) : Promise.resolve(true)).then(function (ok) { if (ok) { DB = { d: {} }; dirty = true; save(); paint(); } }); } });
    D.addEventListener('keydown', function esc1(e) { if (!box) return D.removeEventListener('keydown', esc1); if (e.key === 'Escape' && !D.getElementById('vnStory')) { box.remove(); box = null; } });
  }
  /* ---- story (tap right/left, hold to pause) ---- */
  function story(k) {
    var old = D.getElementById('vnStory'); if (old) old.remove(); var r = range(k), s = sum(r), label = k === 'week' ? 'This week' : 'This month', yr = new Date().getFullYear(), slides = [], tp = s.song.filter(function (x) { return x[1] > 0; });
    slides.push({ c: 'y', h: '<small>TOTAL LISTENING TIME</small><b class="big">' + mins(s.tot) + '</b><div class="u">MINUTES</div><p>' + (s.tot ? 'You spent ' + mins(s.tot) + ' minutes listening to music ' + label.toLowerCase() + '. That\'s ' + (s.tot / 3600).toFixed(1) + ' hours of soundtracking your everyday life.' : 'No listening yet ' + label.toLowerCase() + '. Play something and come back!') + '</p><div class="t2"><div><b>' + (s.tot / 3600).toFixed(1) + ' HOURS</b><small>Total airtime</small></div><div><b>' + s.active + ' DAYS</b><small>You pressed play</small></div></div>' });
    if (tp[0]) { var n = songName(tp[0][0]); slides.push({ c: 'k', h: '<small>YOUR TOP SONG</small><div class="u2">' + esc(n.t) + '</div><p>' + esc(n.a) + '</p><div class="t2"><div><b>' + tp[0][1] + '×</b><small>times played</small></div><div><b>' + s.plays + '</b><small>songs in total</small></div></div>' }); }
    if (s.art[0]) slides.push({ c: 'w', h: '<small>YOUR TOP ARTIST</small><div class="u2">' + esc(s.art[0][0]) + '</div><p>' + human(s.art[0][1]) + ' together' + (s.art[1] ? '. Next up: ' + esc(s.art[1][0]) + (s.art[2] ? ' and ' + esc(s.art[2][0]) : '') : '') + '.</p>' });
    slides.push({ c: 'r', h: '<small>YOUR RHYTHM</small><div class="u2">' + (s.tot ? s.bestWd + 's are yours' : 'Nothing yet') + '</div>' + '<div class="vnst-card inv">' + bars(r, 170) + '</div><p>' + (s.best && s.best.s ? 'Your biggest day was ' + s.best.k + ' with ' + human(s.best.s) + '.' : '') + '</p>' });
    slides.push({ c: 'y', h: '<small>KEEP IT GOING</small><div class="u2">' + s.streak + '-day streak</div><p>' + (s.streak > 1 ? 'You listened ' + s.streak + ' days in a row.' : 'Play a song every day to build a streak.') + '</p><div class="t2"><div><b>' + s.plays + '</b><small>songs played</small></div><div><b>' + s.active + '/' + r.n + '</b><small>active days</small></div></div>' });
    var o = D.createElement('div'); o.id = 'vnStory'; o.className = 'vnst-story-o'; var i = 0, T = 0, paused = false, t0 = 0, left = 6000, DUR = 6000;
    o.innerHTML = '<div class="vnst-prog">' + slides.map(function () { return '<i><u></u></i>'; }).join('') + '</div><header><b class="logo">♪</b><b>VN Music</b><em>' + yr + '</em><button data-a="x" aria-label="Close">✕</button></header><div class="vnst-slide"></div>';
    D.body.appendChild(o); var sl = o.querySelector('.vnst-slide'), segs = o.querySelectorAll('.vnst-prog i u');
    function go(n) { clearTimeout(T); if (n < 0) n = 0; if (n >= slides.length) return o.remove(); i = n; sl.className = 'vnst-slide ' + slides[i].c; sl.innerHTML = slides[i].h; o.className = 'vnst-story-o ' + slides[i].c; segs.forEach(function (u, j) { u.style.transition = 'none'; u.style.width = j < i ? '100%' : '0'; }); left = DUR; run(); }
    function run() { t0 = Date.now(); void o.offsetWidth; segs[i].style.transition = 'width ' + left + 'ms linear'; segs[i].style.width = '100%'; T = setTimeout(function () { go(i + 1); }, left); }
    function hold() { if (paused) return; paused = true; clearTimeout(T); left = Math.max(300, left - (Date.now() - t0)); var cs = segs[i].getBoundingClientRect().width / segs[i].parentNode.getBoundingClientRect().width; segs[i].style.transition = 'none'; segs[i].style.width = (cs * 100) + '%'; }
    function rel() { if (!paused) return; paused = false; run(); }
    var down = 0; sl.addEventListener('pointerdown', function () { down = Date.now(); hold(); }); sl.addEventListener('pointerup', function (e) { var held = Date.now() - down > 350; rel(); if (!held) { var x = e.clientX / innerWidth; go(x < .33 ? i - 1 : i + 1); } }); sl.addEventListener('pointercancel', rel);
    o.addEventListener('click', function (e) { if (e.target.closest('[data-a="x"]')) { clearTimeout(T); o.remove(); } });
    D.addEventListener('keydown', function kk(e) { if (!D.body.contains(o)) return D.removeEventListener('keydown', kk); if (e.key === 'ArrowRight') go(i + 1); else if (e.key === 'ArrowLeft') go(i - 1); else if (e.key === 'Escape') { clearTimeout(T); o.remove(); } });
    go(0);
  }
  W.VNStats = { open: open, story: story, _db: function () { return DB; }, _range: range, _sum: sum, flush: function () { dirty = true; save(); } };
  var X = W.VN135X = W.VN135X || {}; X.musicStats = open;
})();
