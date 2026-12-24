/* =========================================================
   VNmessenger v93 - VNFx: mood effects on one light canvas.
   hearts, rain, thunderstorm (real lightning + rumble), snow, night sky + moon, sunrise, sunset, fireflies, forest, aurora, embers, waves,
   sparks, fireworks, holi, calm dust, and the nature set: butterflies/meadow, birds, bees & flies, dragonflies/lakeside, autumn leaves, spring petals.
   Speed (v93): glow/heart/cloud sprites are drawn once and stamped (no gradient per particle per frame); gradients are cached;
   quality tiers (light / balanced / rich) pick the particle count, frame rate and pixel ratio, "auto" by the phone's RAM and cores;
   a frame-time governor steps the particle count down by itself if the phone still cannot keep up.
   Phones that used to get no effect at all (4 cores or 3 GB of RAM or less) now get the light tier. Only "reduce motion" and the
   Power saver switch turn effects off.
   Local only: nothing is stored on the server.
========================================================= */
(function () {
  'use strict';
  if (window.VNFx) return;
  var root = document.documentElement, doc = document;
  var get = function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  var rnd = function (a, b) { return a + Math.random() * (b - a); };
  var TAU = Math.PI * 2, PI = Math.PI;
  var cv = null, cx = null, W = 0, H = 0, dpr = 1, raf = 0, last = 0, acc = 0, cur = '', E = null, t0 = 0, amt = 1, paused = false;
  var Q = 1, FPS = 30, DPRCAP = 1.25, ema = 0, gN = 0, slow = 0, degrades = 0, lastTs = 0;
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function N(n) { return Math.max(2, Math.round(n * amt * Q)); }          /* particle count: intensity x quality */
  function reset() { cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  function mk(n, make) { var a = []; for (var i = 0; i < n; i++) a.push(make(i)); return a; }
  function ell(x, y, rx, ry, rot) { cx.moveTo(x + Math.cos(rot) * rx, y + Math.sin(rot) * rx); cx.ellipse(x, y, rx, ry, rot, 0, TAU); }   /* sub-path safe: no stray line between shapes */
  function layers() { var a = []; for (var i = 0; i < arguments.length; i++) if (arguments[i]) a.push(arguments[i]); return function (dt, t) { for (var i = 0; i < a.length; i++) a[i](dt, t); }; }

  /* birds, bees and leaves are drawn dark on a light screen and light on a dark one */
  var darkUi = true;
  function readTheme() { try { var m = /(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(getComputedStyle(doc.body).backgroundColor || ''); if (m) darkUi = (m[1] * .299 + m[2] * .587 + m[3] * .114) < 140; } catch (e) {} }

  /* ---------- quality tiers ---------- */
  var TIERS = { light: { q: .4, fps: 20, dpr: .8 }, balanced: { q: .65, fps: 24, dpr: 1 }, rich: { q: 1, fps: 30, dpr: 1.25 } };
  function autoTier() {
    var mem = Number(navigator.deviceMemory) || 4, cores = Number(navigator.hardwareConcurrency) || 4, c = navigator.connection || {};
    if (mem <= 2 || cores <= 2 || c.saveData === true) return 'light';
    if (mem <= 3 || cores <= 4 || root.classList.contains('vn-lite') || root.classList.contains('vnpro-lite')) return 'balanced';
    return 'rich';
  }
  function applyTier() {
    var pref = get('vn43_fx_quality', ''), name = TIERS[pref] ? pref : autoTier(), t = TIERS[name];
    Q = t.q; FPS = t.fps; DPRCAP = t.dpr; ema = 0; gN = 0; slow = 0; degrades = 0; return name;
  }

  /* ---------- sprites: drawn once, stamped many times ---------- */
  var SP = {};
  function sprite(key, size, draw) { var s = SP[key]; if (s) return s; s = doc.createElement('canvas'); s.width = s.height = size; draw(s.getContext('2d'), size); SP[key] = s; return s; }
  function glow(rgb) {
    return sprite('g' + rgb, 64, function (g, s) { var r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, 'rgba(' + rgb + ',1)'); r.addColorStop(.35, 'rgba(' + rgb + ',.42)'); r.addColorStop(1, 'rgba(' + rgb + ',0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); });
  }
  function heart(c, x, y, s) {
    c.beginPath(); c.moveTo(x, y + s * .35);
    c.bezierCurveTo(x - s * 1.1, y - s * .35, x - s * .55, y - s * 1.1, x, y - s * .5);
    c.bezierCurveTo(x + s * .55, y - s * 1.1, x + s * 1.1, y - s * .35, x, y + s * .35); c.fill();
  }
  function heartSpr(col) { return sprite('h' + col, 64, function (g) { g.fillStyle = col; heart(g, 32, 36, 22); g.globalAlpha = .5; g.fillStyle = '#fff'; heart(g, 26.5, 30.5, 5); }); }
  function cloudSpr(rgb) {
    return sprite('c' + rgb, 256, function (g, s) { for (var i = 0; i < 7; i++) { var x = s * (.14 + .72 * i / 6), y = s * (.5 - .1 * Math.sin(i * 1.3)), r = s * (.15 + .04 * (i % 3)); var rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, 'rgba(' + rgb + ',.9)'); rg.addColorStop(1, 'rgba(' + rgb + ',0)'); g.fillStyle = rg; g.fillRect(x - r, y - r, 2 * r, 2 * r); } });
  }
  function cloud(spr, x, y, w, a) { cx.globalAlpha = Math.max(0, Math.min(1, a)); cx.drawImage(spr, 0, 64, 256, 128, x, y, w, w * .5); cx.globalAlpha = 1; }

  /* lightning: a jagged main bolt with a few thinner forks. Built once per strike, drawn for about half a second. */
  function mkBolt(x0, y0, y1) {
    var segs = [];
    (function branch(x, y, ang, len, w, depth) {
      var steps = Math.ceil(len / 16), i;
      for (i = 0; i < steps; i++) {
        var nx = x + Math.sin(ang) * 16 + rnd(-9, 9), ny = y + Math.cos(ang) * 16 + rnd(-2, 4);
        segs.push([x, y, nx, ny, w]); x = nx; y = ny; ang += rnd(-.22, .22);
        if (depth < 2 && Math.random() < .09) branch(x, y, ang + (Math.random() < .5 ? -1 : 1) * rnd(.5, 1), len * .45, w * .55, depth + 1);
        if (y > y1) break;
      }
    })(x0, y0, rnd(-.12, .12), y1 - y0, 1, 0);
    return segs;
  }
  function drawBolt(segs, a) {
    var pass, i, s;
    for (pass = 0; pass < 2; pass++) {
      cx.strokeStyle = pass ? 'rgba(255,255,255,' + a + ')' : 'rgba(170,195,255,' + a * .45 + ')'; cx.lineCap = 'round'; cx.beginPath();
      for (i = 0; i < segs.length; i++) { s = segs[i]; cx.moveTo(s[0], s[1]); cx.lineTo(s[2], s[3]); }
      cx.lineWidth = pass ? 1.8 : 7; cx.stroke();
    }
  }

  /* ---------- effects: each returns draw(dt, t) ---------- */
  var FX = {
    hearts: function () {
      var cols = ['#ff4d79', '#ff7aa2', '#ff9bb8', '#e8326a', '#ffc2d4'];
      var P = mk(N(16) + 3, function () { return { x: rnd(0, W), y: rnd(0, H), s: rnd(7, 20), v: rnd(22, 55), ph: rnd(0, TAU), w: rnd(.6, 1.4), sp: heartSpr(pick(cols)), a: rnd(.35, .8) }; });
      return function (dt, t) {
        for (var i = 0; i < P.length; i++) {
          var p = P[i]; p.y -= p.v * dt; p.x += Math.sin(t * p.w + p.ph) * 14 * dt;
          if (p.y < -30) { p.x = rnd(0, W); p.y = H + 30; p.s = rnd(7, 20); p.v = rnd(22, 55); }
          var fade = Math.min(1, p.y / (H * .25) + .2), k = p.s * (1 + Math.sin(t * 3 + p.ph) * .08) * 2.9;
          cx.globalAlpha = Math.max(0, p.a * fade * amt); cx.drawImage(p.sp, p.x - k / 2, p.y - k / 2, k, k);
        } cx.globalAlpha = 1;
      };
    },
    rain: function (kind) {   /* 'rain' = soft rain, mist and far-off heat lightning; 'thunder' = heavy wind-blown rain, clouds, lightning bolts, rumble */
      var storm = kind === 'thunder', R = [], PF = [], PN = [], CL, cl = cloudSpr(storm ? '36,46,70' : '70,86,112');
      var n = N(storm ? 150 : 95) + 12, i, flash = 0, nextFlash = rnd(2, 4), bolt = null, boltT = 0, rumble = 0, rumbleIn = 0, heat = 0, nextHeat = rnd(7, 14), hx = 0, hy = 0;
      for (i = 0; i < n; i++) { var d = { x: rnd(-60, W + 60), y: rnd(0, H), l: rnd(10, 22) * (storm ? 1.3 : 1), v: rnd(520, 860) * (storm ? 1.25 : 1) }; (i % 100 < 42 ? PF : PN).push(d); }
      CL = mk(4, function () { return { x: rnd(-W * .2, W), y: rnd(-H * .05, H * .06), w: rnd(W * .8, W * 1.3), v: rnd(4, 12) }; });
      return function (dt, t) {
        var wind = storm ? .16 + .13 * Math.sin(t * .45) + .05 * Math.sin(t * 1.7) : .12, li, A, j, p, r, k;
        if (rumble > 0) { rumble -= dt; cx.translate(rnd(-1, 1) * rumble * 4, rnd(-1, 1) * rumble * 4); }
        for (j = 0; j < CL.length; j++) { var c = CL[j]; c.x += c.v * dt; if (c.x > W) c.x = -c.w; cloud(cl, c.x, c.y, c.w, (storm ? .5 : .26) * amt + flash * .45); }
        for (li = 0; li < 2; li++) {
          A = li ? PN : PF; k = li ? 1 : .72;
          cx.strokeStyle = 'rgba(170,200,255,' + ((li ? .5 : .26) * amt + .1) + ')'; cx.lineWidth = li ? 1.3 : .8; cx.beginPath();
          for (j = 0; j < A.length; j++) {
            p = A[j]; p.y += p.v * k * dt; p.x -= p.v * k * wind * dt; cx.moveTo(p.x, p.y); cx.lineTo(p.x + p.l * wind, p.y - p.l);
            if (p.y > H) { if (li && R.length < 12 && Math.random() < .22) R.push({ x: p.x, y: H - rnd(4, 40), r: 1, a: .5 }); p.y = -20; p.x = rnd(-60, W + 80); }
          }
          cx.stroke();
        }
        for (j = R.length - 1; j >= 0; j--) { r = R[j]; r.r += 38 * dt; r.a -= .9 * dt; if (r.a <= 0) { R.splice(j, 1); continue; } cx.strokeStyle = 'rgba(190,215,255,' + r.a + ')'; cx.beginPath(); cx.ellipse(r.x, r.y, r.r, r.r * .35, 0, 0, TAU); cx.stroke(); }
        if (storm) {
          nextFlash -= dt;
          if (nextFlash < 0) { bolt = mkBolt(rnd(W * .15, W * .85), -10, rnd(H * .45, H * .8)); boltT = 0; nextFlash = rnd(4, 10); rumbleIn = rnd(.35, 1.1); }
          var a = 0;
          if (bolt) { boltT += dt; k = boltT / .55; a = k < .12 ? 1 : k < .22 ? .25 : k < .34 ? .95 : k < .6 ? (1 - (k - .34) / .26) * .7 : 0; if (k >= .6) bolt = null; }
          flash = Math.max(flash - dt * 2.2, a);
          if (flash > .01) { cx.fillStyle = 'rgba(220,230,255,' + flash * .3 + ')'; cx.fillRect(0, 0, W, H); }
          if (bolt && a > 0) drawBolt(bolt, a);
          if (rumbleIn > 0) { rumbleIn -= dt; if (rumbleIn <= 0) rumble = .8; }       /* thunder arrives a moment after the flash */
        } else {
          nextHeat -= dt; if (nextHeat < 0) { heat = 1; hx = rnd(W * .2, W * .8); hy = rnd(0, H * .2); nextHeat = rnd(14, 26); }
          if (heat > .02) { cx.globalAlpha = Math.min(1, heat * .4 * amt); cx.drawImage(glow('200,215,255'), hx - W * .5, hy - H * .3, W, H * .6); cx.globalAlpha = 1; heat *= 1 - 2.4 * dt; }
        }
        if (rumble > 0 || (storm && flash > 0)) reset();
      };
    },
    snow: function () {
      var P = mk(N(70) + 12, function () { return { x: rnd(0, W), y: rnd(0, H), r: rnd(1.2, 3.6), v: rnd(22, 60), ph: rnd(0, TAU) }; });
      return function (dt, t) { cx.fillStyle = 'rgba(255,255,255,' + (.55 + .3 * amt) + ')'; cx.beginPath(); for (var i = 0; i < P.length; i++) { var p = P[i]; p.y += p.v * dt; p.x += Math.sin(t * .8 + p.ph) * 16 * dt; if (p.y > H + 6) { p.y = -8; p.x = rnd(0, W); } cx.moveTo(p.x + p.r, p.y); cx.arc(p.x, p.y, p.r, 0, TAU); } cx.fill(); };
    },
    stars: function (moon) {
      var P = mk(N(70) + 16, function () { return { x: rnd(0, W), y: rnd(0, H * .8), r: rnd(.6, 1.9), ph: rnd(0, TAU), s: rnd(.8, 2.4) }; }), sh = null, nx = rnd(3, 7), mg = glow('200,215,255');
      return function (dt, t) {
        var i, p, a;
        for (i = 0; i < P.length; i++) { p = P[i]; a = .35 + .65 * (.5 + .5 * Math.sin(t * p.s + p.ph)); cx.fillStyle = 'rgba(255,255,240,' + (a * (.5 + .5 * amt)) + ')'; cx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2); }
        if (moon) {
          var mx = W * .78, my = H * .16, mr = Math.max(16, W * .045);
          cx.globalAlpha = (.55 + .1 * Math.sin(t * .5)) * amt; cx.drawImage(mg, mx - mr * 4, my - mr * 4, mr * 8, mr * 8); cx.globalAlpha = 1;
          cx.save(); cx.beginPath(); cx.arc(mx + mr * .45, my - mr * .15, mr * .92, 0, TAU); cx.rect(0, 0, W, H); cx.clip('evenodd');
          cx.fillStyle = 'rgba(255,248,215,' + Math.min(1, .95 * amt + .1) + ')'; cx.beginPath(); cx.arc(mx, my, mr, 0, TAU); cx.fill(); cx.restore();
        }
        nx -= dt; if (nx < 0 && !sh) { sh = { x: rnd(W * .2, W), y: rnd(0, H * .3), l: 0 }; nx = rnd(6, 12); }
        if (sh) { sh.l += dt * 1.6; var k = sh.l, x = sh.x - k * 240, y = sh.y + k * 130, g = cx.createLinearGradient(x, y, x + 80, y - 43); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,' + Math.max(0, .9 - k) + ')'); cx.strokeStyle = g; cx.lineWidth = 1.8; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + 80, y - 43); cx.stroke(); if (k > 1) sh = null; }
      };
    },
    sun: function (mode) {   /* 'rise' | 'set' */
      var cloudS = cloudSpr('255,225,205'), clouds = mk(4, function () { return { x: rnd(-100, W), y: rnd(H * .1, H * .45), w: rnd(150, 300), v: rnd(5, 14), a: rnd(.14, .3) }; }), birds = mk(Math.max(2, Math.round(4 * Q)), function () { return { x: rnd(-W, 0), y: rnd(H * .15, H * .4), v: rnd(30, 55), ph: rnd(0, TAU), s: rnd(5, 9) }; });
      var rays = null, R = Math.max(W, H) * .55, skyKey = -1, skyG = null, sunKey = -1, sunG = null;
      var rise = mode === 'rise', top = rise ? [40, 64, 160] : [88, 48, 130], mid = rise ? [255, 150, 120] : [255, 110, 100], low = rise ? [255, 214, 120] : [255, 168, 60];
      var mix = function (a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k].map(Math.round).join(','); };
      rays = sprite('rays' + Math.round(R), 256, function (g, s) { g.translate(s / 2, s / 2); for (var i = 0; i < 14; i++) { g.rotate(TAU / 14); var rr = g.createLinearGradient(0, 0, 0, -s / 2); rr.addColorStop(0, 'rgba(255,236,170,.9)'); rr.addColorStop(1, 'rgba(255,236,170,0)'); g.fillStyle = rr; g.beginPath(); g.moveTo(-5, 0); g.lineTo(5, 0); g.lineTo(18 + i % 3 * 5, -s / 2); g.lineTo(-18 - i % 3 * 5, -s / 2); g.fill(); } });
      return function (dt, t) {
        var ph = (t % 90) / 90, e = rise ? Math.min(1, ph * 1.4) : 1 - Math.min(1, ph * 1.4), sy = H * (1.02 - e * .5 + (rise ? 0 : .05)), sx = W * .5, al = .5 * amt + .1, i;
        var kk = Math.round(e * 60);
        if (kk !== skyKey) { skyKey = kk; skyG = cx.createLinearGradient(0, 0, 0, H); skyG.addColorStop(0, 'rgba(' + mix(top, [20, 24, 70], 1 - e) + ',' + al * .55 + ')'); skyG.addColorStop(.6, 'rgba(' + mid.join(',') + ',' + al * .5 + ')'); skyG.addColorStop(1, 'rgba(' + low.join(',') + ',' + al * .75 + ')'); }
        cx.fillStyle = skyG; cx.fillRect(0, 0, W, H);
        var sk = Math.round(sy / 3);
        if (sk !== sunKey) { sunKey = sk; sunG = cx.createRadialGradient(sx, sy, 0, sx, sy, R); sunG.addColorStop(0, 'rgba(255,250,215,' + .9 * amt + ')'); sunG.addColorStop(.12, 'rgba(255,214,120,' + .65 * amt + ')'); sunG.addColorStop(.4, 'rgba(255,140,70,' + .2 * amt + ')'); sunG.addColorStop(1, 'rgba(255,120,60,0)'); }
        cx.fillStyle = sunG; cx.fillRect(0, 0, W, H);
        cx.save(); cx.translate(sx, sy); cx.rotate(t * .03); cx.globalAlpha = .24 * amt; cx.drawImage(rays, -R, -R, R * 2, R * 2); cx.restore();
        cx.fillStyle = 'rgba(255,246,210,' + Math.min(1, .95 * amt + .1) + ')'; cx.beginPath(); cx.arc(sx, sy, Math.max(18, W * .07), 0, TAU); cx.fill();
        for (i = 0; i < clouds.length; i++) { var c = clouds[i]; c.x += c.v * dt; if (c.x > W + 60) c.x = -c.w; cloud(cloudS, c.x, c.y, c.w, c.a * amt * 1.6); }
        cx.strokeStyle = 'rgba(40,20,40,' + .5 * amt + ')'; cx.lineWidth = 1.6; cx.beginPath();
        for (i = 0; i < birds.length; i++) { var b = birds[i]; b.x += b.v * dt; if (b.x > W + 20) { b.x = rnd(-200, -20); b.y = rnd(H * .15, H * .4); } var f = Math.sin(t * b.s + b.ph) * 4; cx.moveTo(b.x - 8, b.y + f); cx.quadraticCurveTo(b.x - 3, b.y - 3, b.x, b.y); cx.quadraticCurveTo(b.x + 3, b.y - 3, b.x + 8, b.y + f); }
        cx.stroke();
      };
    },
    fireflies: function () {
      var P = mk(N(26) + 6, function () { return { x: rnd(0, W), y: rnd(H * .3, H), a: rnd(0, TAU), s: rnd(10, 26), ph: rnd(0, TAU), r: rnd(1.6, 3.2) }; }), g = glow('230,255,150');
      return function (dt, t) { for (var i = 0; i < P.length; i++) { var p = P[i]; p.a += rnd(-1, 1) * dt * 2; p.x += Math.cos(p.a) * p.s * dt; p.y += Math.sin(p.a) * p.s * dt - 4 * dt; if (p.x < -10) p.x = W + 10; if (p.x > W + 10) p.x = -10; if (p.y < -10) p.y = H + 10; if (p.y > H + 10) p.y = -10; var k = p.r * 12; cx.globalAlpha = Math.min(1, (.25 + .75 * (.5 + .5 * Math.sin(t * 2 + p.ph))) * .95 * amt); cx.drawImage(g, p.x - k / 2, p.y - k / 2, k, k); } cx.globalAlpha = 1; };
    },
    confetti: function (custom) {
      var cols = custom || ['#ff4d79', '#ffc83d', '#3dd6a8', '#4da3ff', '#b066ff', '#ff8a3d'], P = mk(N(50) + 10, function () { return { x: rnd(0, W), y: rnd(0, H), w: rnd(5, 10), h: rnd(3, 6), v: rnd(60, 130), r: rnd(0, TAU), vr: rnd(-4, 4), ph: rnd(0, TAU), c: pick(cols) }; });
      return function (dt, t) { cx.globalAlpha = .75 * amt + .15; for (var i = 0; i < P.length; i++) { var p = P[i]; p.y += p.v * dt; p.x += Math.sin(t + p.ph) * 26 * dt; p.r += p.vr * dt; if (p.y > H + 12) { p.y = -12; p.x = rnd(0, W); } var c = Math.cos(p.r) * dpr, s = Math.sin(p.r) * dpr; cx.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr); cx.fillStyle = p.c; cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 1.3)) + 1); } reset(); cx.globalAlpha = 1; };
    },
    aurora: function () {
      var cols = [[80, 255, 190], [90, 150, 255], [170, 100, 255]], G = cols.map(function (c) { var g = cx.createLinearGradient(0, H * .05, 0, H * .55); g.addColorStop(0, 'rgba(' + c.join(',') + ',0)'); g.addColorStop(.5, 'rgba(' + c.join(',') + ',' + .22 * amt + ')'); g.addColorStop(1, 'rgba(' + c.join(',') + ',0)'); return g; }), step = Q < .7 ? 28 : 16;
      return function (dt, t) { cx.globalCompositeOperation = 'lighter'; for (var i = 0; i < 3; i++) { cx.fillStyle = G[i]; cx.beginPath(); cx.moveTo(0, H * .6); for (var x = 0; x <= W + step; x += step) cx.lineTo(x, H * (.28 + i * .06) + Math.sin(x * .012 + t * .5 + i * 2) * 36 + Math.sin(x * .004 - t * .3) * 28); cx.lineTo(W, H * .6); cx.closePath(); cx.fill(); } cx.globalCompositeOperation = 'source-over'; };
    },
    embers: function () {
      var cols = ['255,180,70', '255,140,50', '255,210,120'], P = mk(N(34) + 6, function () { return { x: rnd(0, W), y: rnd(0, H), r: rnd(1, 2.8), v: rnd(26, 70), ph: rnd(0, TAU), g: glow(pick(cols)) }; });
      return function (dt, t) { cx.globalCompositeOperation = 'lighter'; for (var i = 0; i < P.length; i++) { var p = P[i]; p.y -= p.v * dt; p.x += Math.sin(t * 1.4 + p.ph) * 14 * dt; if (p.y < -8) { p.y = H + 8; p.x = rnd(0, W); } var k = p.r * 8; cx.globalAlpha = Math.max(0, Math.min(1, p.y / (H * .3)) * (.5 + .5 * Math.sin(t * 5 + p.ph)) * amt); cx.drawImage(p.g, p.x - k / 2, p.y - k / 2, k, k); } cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; };
    },
    waves: function (gulls) {
      var G = [], i, step = Q < .7 ? 22 : 14, B = gulls ? FX.birds(true) : null;
      for (i = 0; i < 4; i++) { var y0 = H * (.72 + i * .07), a = 12 + i * 5, g = cx.createLinearGradient(0, y0 - a, 0, H); g.addColorStop(0, 'rgba(90,190,255,' + (.16 + i * .06) * amt + ')'); g.addColorStop(1, 'rgba(40,110,220,' + (.18 + i * .05) * amt + ')'); G.push([g, y0, a]); }
      return function (dt, t) { if (B) B(dt, t); for (var i = 0; i < 4; i++) { var q = G[i]; cx.fillStyle = q[0]; cx.beginPath(); cx.moveTo(0, H); for (var x = 0; x <= W + step; x += step) cx.lineTo(x, q[1] + Math.sin(x * .013 + t * (.7 + i * .25) + i) * q[2]); cx.lineTo(W, H); cx.closePath(); cx.fill(); } };
    },
    sparks: function () {
      var S = [], nx = 0;
      return function (dt, t) { nx -= dt; if (nx < 0 && S.length < 14) { nx = rnd(.15, .5) / Math.max(.4, amt * Q + .2); S.push({ x: rnd(0, W), y: rnd(0, H * .7), l: 0, ang: rnd(.5, 1.1) * (Math.random() < .5 ? 1 : -1), len: rnd(60, 140) }); } cx.globalCompositeOperation = 'lighter'; cx.lineWidth = 2; for (var i = S.length - 1; i >= 0; i--) { var s = S[i]; s.l += dt * 2.2; if (s.l > 1) { S.splice(i, 1); continue; } var a = (1 - s.l) * .8 * amt, dx = Math.sin(s.ang) * s.len * s.l, dy = Math.cos(s.ang) * s.len * s.l, g = cx.createLinearGradient(s.x, s.y, s.x + dx, s.y + dy); g.addColorStop(0, 'rgba(255,200,60,0)'); g.addColorStop(1, 'rgba(255,230,120,' + a + ')'); cx.strokeStyle = g; cx.beginPath(); cx.moveTo(s.x, s.y); cx.lineTo(s.x + dx, s.y + dy); cx.stroke(); } cx.globalCompositeOperation = 'source-over'; };
    },
    fireworks: function (holi) {
      var B = [], nx = 0, cols = holi ? ['255,70,140', '60,200,255', '255,210,60', '120,230,90', '180,100,255'] : ['255,200,80', '255,120,80', '255,240,160', '255,90,120'];
      return function (dt, t) {
        nx -= dt; if (nx < 0 && B.length < 4) { nx = rnd(.7, 1.8) / Math.max(.5, amt * Q + .25); var c = pick(cols), n = Math.max(12, Math.round((holi ? 26 : 38) * (.55 + .45 * Q))), P = [], bx = rnd(W * .15, W * .85), by = rnd(H * .15, H * .55), i; for (i = 0; i < n; i++) { var a = TAU * i / n + rnd(-.1, .1), v = rnd(60, holi ? 120 : 150); P.push(Math.cos(a) * v, Math.sin(a) * v); } B.push({ x: bx, y: by, t: 0, c: c, P: P }); }
        cx.globalCompositeOperation = 'lighter';
        for (var i = B.length - 1; i >= 0; i--) { var b = B[i]; b.t += dt; if (b.t > 1.6) { B.splice(i, 1); continue; } var al = Math.max(0, 1 - b.t / 1.6) * amt, r = holi ? 4 + b.t * 4 : 1.8; cx.fillStyle = 'rgba(' + b.c + ',' + al * .9 + ')'; cx.beginPath(); for (var j = 0; j < b.P.length; j += 2) { var x = b.x + b.P[j] * b.t, y = b.y + b.P[j + 1] * b.t + 40 * b.t * b.t; cx.moveTo(x + r, y); cx.arc(x, y, r, 0, TAU); } cx.fill(); }
        cx.globalCompositeOperation = 'source-over';
      };
    },
    motes: function (col) {
      var P = mk(N(24) + 4, function () { return { x: rnd(0, W), y: rnd(0, H), r: rnd(1, 2.6), v: rnd(4, 12), ph: rnd(0, TAU) }; });
      return function (dt, t) { cx.fillStyle = col || 'rgba(190,220,255,' + (.22 * amt + .08) + ')'; cx.beginPath(); for (var i = 0; i < P.length; i++) { var p = P[i]; p.y -= p.v * dt; p.x += Math.sin(t * .6 + p.ph) * 8 * dt; if (p.y < -4) { p.y = H + 4; p.x = rnd(0, W); } cx.moveTo(p.x + p.r, p.y); cx.arc(p.x, p.y, p.r, 0, TAU); } cx.fill(); };
    },

    /* ----- nature set ----- */
    butterflies: function () {
      var cols = ['#ff9f43', '#4da3ff', '#ff6fa8', '#ffd23d', '#b066ff', '#3dd6a8'];
      var P = mk(N(6) + 2, function () { return { x: rnd(0, W), y: rnd(H * .25, H * .85), a: rnd(0, TAU), v: rnd(26, 48), ph: rnd(0, TAU), s: rnd(9, 14), c: pick(cols), z: rnd(11, 18) }; });
      return function (dt, t) {
        for (var i = 0; i < P.length; i++) {
          var p = P[i], f = .22 + .78 * Math.abs(Math.sin(t * p.s + p.ph)), z = p.z;
          p.a += (Math.sin(t * .9 + p.ph) * 1.6 + rnd(-1, 1)) * dt; p.x += Math.cos(p.a) * p.v * dt; p.y += Math.sin(p.a) * p.v * dt * .7 - 5 * dt;
          if (p.x < -20) p.x = W + 20; if (p.x > W + 20) p.x = -20; if (p.y < -20) p.y = H * .9; if (p.y > H + 20) p.y = H * .3;
          var c = Math.cos(p.a + PI / 2) * dpr, s = Math.sin(p.a + PI / 2) * dpr; cx.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr);
          cx.globalAlpha = .88 * Math.min(1, amt + .2); cx.fillStyle = p.c;
          cx.beginPath(); for (var sg = -1; sg <= 1; sg += 2) { ell(sg * z * .55 * f, -z * .25, z * .6 * f + .4, z * .78, sg * -.35); ell(sg * z * .4 * f, z * .5, z * .42 * f + .3, z * .5, sg * .3); } cx.fill();
          cx.globalAlpha = .45; cx.fillStyle = '#fff'; cx.beginPath(); ell(-z * .55 * f, -z * .3, z * .16, z * .16, 0); ell(z * .55 * f, -z * .3, z * .16, z * .16, 0); cx.fill();
          cx.globalAlpha = .8; cx.strokeStyle = '#2a2230'; cx.lineWidth = 1.6; cx.beginPath(); cx.moveTo(0, -z * .65); cx.lineTo(0, z * .75); cx.stroke();
        }
        reset(); cx.globalAlpha = 1;
      };
    },
    meadow: function () {   /* butterflies over swaying grass and flowers, with drifting pollen */
      var n = Math.max(14, Math.round(W / (Q < .7 ? 16 : 9))), B = mk(n, function (i) { return { x: (i + rnd(0, 1)) * W / n, h: rnd(H * .035, H * .09), ph: rnd(0, TAU), fl: i % 5 === 0 ? pick(['#ff7aa2', '#ffd23d', '#fff', '#b79cff']) : '' }; }), bf = FX.butterflies(), pol = FX.motes('rgba(255,236,150,' + (.35 * amt + .1) + ')');
      return function (dt, t) {
        var i, b, sw; pol(dt, t); bf(dt, t);
        cx.lineCap = 'round'; cx.lineWidth = 2;
        for (var pass = 0; pass < 2; pass++) { cx.strokeStyle = pass ? 'rgba(70,190,110,' + .5 * amt + ')' : 'rgba(40,140,80,' + .4 * amt + ')'; cx.beginPath(); for (i = pass; i < B.length; i += 2) { b = B[i]; sw = Math.sin(t * 1.3 + b.ph + b.x * .01) * 8; cx.moveTo(b.x, H); cx.quadraticCurveTo(b.x + sw * .4, H - b.h * .6, b.x + sw, H - b.h); } cx.stroke(); }
        for (i = 0; i < B.length; i += 5) { b = B[i]; if (!b.fl) continue; sw = Math.sin(t * 1.3 + b.ph + b.x * .01) * 8; cx.fillStyle = b.fl; cx.globalAlpha = .8 * amt + .1; cx.beginPath(); cx.arc(b.x + sw, H - b.h, 3.2, 0, TAU); cx.fill(); } cx.globalAlpha = 1;
      };
    },
    birds: function (few) {   /* V-shaped flocks crossing a soft sky, with drifting clouds */
      var cl = cloudSpr('255,255,255'), CL = mk(3, function () { return { x: rnd(-100, W), y: rnd(H * .05, H * .4), w: rnd(160, 320), v: rnd(5, 12) }; }), F = [], nx = rnd(5, 9), sky = null;
      function flock(init) { var dir = Math.random() < .5 ? 1 : -1, n = few ? 3 : Math.max(3, Math.round(rnd(5, 9) * (.55 + .45 * Q))); F.push({ x: init ? rnd(W * .2, W * .7) : (dir > 0 ? -80 : W + 80), y: rnd(H * .12, H * .42), dir: dir, v: rnd(34, 58), n: n, ph: rnd(0, TAU), s: rnd(2, 3.4) * 2.6, sz: rnd(8, 12) }); }
      flock(true); if (!few) { if (Math.random() < .6) flock(true); }
      return function (dt, t) {
        var i, j, f, k, b;
        if (!few) { if (!sky) { sky = cx.createLinearGradient(0, 0, 0, H * .6); sky.addColorStop(0, 'rgba(120,180,255,' + .2 * amt + ')'); sky.addColorStop(1, 'rgba(255,214,170,0)'); } cx.fillStyle = sky; cx.fillRect(0, 0, W, H * .6); for (i = 0; i < CL.length; i++) { k = CL[i]; k.x += k.v * dt; if (k.x > W) k.x = -k.w; cloud(cl, k.x, k.y, k.w, .2 * amt + .06); } }
        nx -= dt; if (nx < 0 && F.length < (few ? 1 : 3)) { flock(false); nx = rnd(6, 12); }
        cx.strokeStyle = (few || darkUi) ? 'rgba(235,242,255,' + (.7 * Math.min(1, amt + .1)) + ')' : 'rgba(30,38,66,' + (.55 * Math.min(1, amt + .1)) + ')'; cx.lineWidth = 1.7; cx.lineCap = 'round'; cx.beginPath();
        for (i = F.length - 1; i >= 0; i--) {
          f = F[i]; f.x += f.dir * f.v * dt; f.y += Math.sin(t * .35 + f.ph) * 6 * dt;
          if ((f.dir > 0 && f.x - f.n * 14 > W + 40) || (f.dir < 0 && f.x + f.n * 14 < -40)) { F.splice(i, 1); continue; }
          for (j = 0; j < f.n; j++) {
            var row = (j + 1) >> 1, side = j % 2 ? 1 : -1; if (!j) { row = 0; side = 0; }
            var bx = f.x - f.dir * row * 17, by = f.y + side * row * 11 + Math.sin(t * 1.2 + j) * 2, fl = Math.sin(t * f.s + f.ph + j * .7) * f.sz * .75, sz = f.sz;
            cx.moveTo(bx - sz, by - fl); cx.quadraticCurveTo(bx - sz * .45, by - sz * .35 + fl * .25, bx, by); cx.quadraticCurveTo(bx + sz * .45, by - sz * .35 + fl * .25, bx + sz, by - fl);
          }
        }
        cx.stroke();
      };
    },
    bees: function () {   /* honey bees that hover over flowers, plus a few quick little flies; dotted trails */
      var P = mk(N(7) + 3, function (i) { var fly = i % 3 === 2; return { x: rnd(0, W), y: rnd(H * .2, H * .8), vx: 0, vy: 0, tx: rnd(0, W), ty: rnd(H * .2, H * .85), hold: 0, fly: fly, ph: rnd(0, TAU), tr: [], tk: 0 }; });
      return function (dt, t) {
        var i, p, d, k, sp, j;
        for (i = 0; i < P.length; i++) {
          p = P[i]; d = Math.hypot(p.tx - p.x, p.ty - p.y);
          if (p.hold > 0) { p.hold -= dt; p.vx += rnd(-120, 120) * dt; p.vy += rnd(-120, 120) * dt; if (p.hold <= 0) { p.tx = rnd(0, W); p.ty = rnd(H * .2, H * .85); } }
          else { if (d < 16) p.hold = p.fly ? rnd(.05, .25) : rnd(.6, 1.6); p.vx += ((p.tx - p.x) * 1.8 + rnd(-90, 90)) * dt; p.vy += ((p.ty - p.y) * 1.8 + rnd(-90, 90)) * dt; }
          k = 1 - 1.8 * dt; p.vx *= k; p.vy *= k; sp = Math.hypot(p.vx, p.vy); var mx = p.fly ? 190 : 110; if (sp > mx) { p.vx *= mx / sp; p.vy *= mx / sp; }
          p.x += p.vx * dt; p.y += p.vy * dt;
          p.tk += dt; if (p.tk > .05) { p.tk = 0; p.tr.push(p.x, p.y); if (p.tr.length > 16) p.tr.splice(0, 2); }
        }
        cx.fillStyle = darkUi ? 'rgba(255,225,150,' + (.35 * amt) + ')' : 'rgba(120,100,70,' + (.3 * amt) + ')'; cx.beginPath(); for (i = 0; i < P.length; i++) { p = P[i]; if (p.fly) continue; for (j = 0; j < p.tr.length; j += 2) { cx.moveTo(p.tr[j] + 1, p.tr[j + 1]); cx.arc(p.tr[j], p.tr[j + 1], 1, 0, TAU); } } cx.fill();
        for (i = 0; i < P.length; i++) {
          p = P[i]; var ang = Math.atan2(p.vy, p.vx), c = Math.cos(ang) * dpr * 1.7, s = Math.sin(ang) * dpr * 1.7, wing = .35 + .65 * Math.abs(Math.sin(t * 70 + p.ph));
          cx.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr);
          if (p.fly) { cx.fillStyle = darkUi ? 'rgba(210,215,225,.8)' : 'rgba(40,40,46,' + (.75 * Math.min(1, amt + .2)) + ')'; cx.beginPath(); cx.ellipse(0, 0, 2.6, 1.7, 0, 0, TAU); cx.fill(); cx.fillStyle = 'rgba(220,230,240,.4)'; cx.beginPath(); ell(-.5, -2, 2.4, 1.2 * wing, .4); ell(-.5, 2, 2.4, 1.2 * wing, -.4); cx.fill(); continue; }
          cx.fillStyle = 'rgba(235,245,255,.5)'; cx.beginPath(); ell(-1, -3.4, 4.6, 2.3 * wing + .4, .5); ell(-1, 3.4, 4.6, 2.3 * wing + .4, -.5); cx.fill();
          cx.fillStyle = '#f5b82e'; cx.beginPath(); cx.ellipse(0, 0, 5.4, 3.5, 0, 0, TAU); cx.fill();
          cx.fillStyle = 'rgba(40,28,12,.9)'; cx.fillRect(-2.6, -3, 1.6, 6); cx.fillRect(.4, -3.2, 1.6, 6.4); cx.beginPath(); cx.arc(4.4, 0, 2, 0, TAU); cx.fill();
        }
        reset();
      };
    },
    dragonflies: function (lake) {   /* dragonflies that hover, then dart; with rings spreading on the water */
      var P = mk(N(4) + 1, function () { return { x: rnd(0, W), y: rnd(H * .3, H * .75), a: rnd(0, TAU), v: 0, t: rnd(.3, 1.4), c: pick(['#30d5c8', '#4da3ff', '#7bed9f', '#a78bfa']), ph: rnd(0, TAU), dart: false }; }), R = [], nr = rnd(.5, 1.5);
      return function (dt, t) {
        var i, p, c, s, fl;
        if (lake) { nr -= dt; if (nr < 0 && R.length < 8) { R.push({ x: rnd(0, W), y: H * rnd(.78, .97), r: 1, a: .45 }); nr = rnd(1, 2.4); } cx.lineWidth = 1; for (i = R.length - 1; i >= 0; i--) { var r = R[i]; r.r += 22 * dt; r.a -= .32 * dt; if (r.a <= 0) { R.splice(i, 1); continue; } cx.strokeStyle = 'rgba(190,230,255,' + r.a * amt + ')'; cx.beginPath(); cx.ellipse(r.x, r.y, r.r, r.r * .3, 0, 0, TAU); cx.stroke(); } }
        for (i = 0; i < P.length; i++) {
          p = P[i]; p.t -= dt;
          if (p.t <= 0) { if (p.dart) { p.dart = false; p.v = 0; p.t = rnd(.8, 2.2); } else { p.dart = true; p.a += rnd(-1.2, 1.2); p.v = rnd(220, 300); p.t = rnd(.25, .45); } }
          if (!p.dart) { p.x += rnd(-10, 10) * dt; p.y += Math.sin(t * 3 + p.ph) * 6 * dt; } else { p.x += Math.cos(p.a) * p.v * dt; p.y += Math.sin(p.a) * p.v * dt; }
          if (p.x < -30) p.x = W + 30; if (p.x > W + 30) p.x = -30; if (p.y < H * .12) { p.y = H * .12; p.a = Math.abs(p.a); } if (p.y > H * .9) { p.y = H * .9; p.a = -Math.abs(p.a); }
          c = Math.cos(p.a) * dpr; s = Math.sin(p.a) * dpr; cx.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr);
          fl = p.dart ? .35 : .6 + .4 * Math.abs(Math.sin(t * 55 + p.ph));
          cx.fillStyle = 'rgba(235,248,255,' + (.38 * Math.min(1, amt + .2)) + ')'; cx.beginPath(); ell(3, -6, 7, 2 * fl + .5, -.25); ell(3, 6, 7, 2 * fl + .5, .25); ell(-3, -6, 7, 2 * fl + .5, .25); ell(-3, 6, 7, 2 * fl + .5, -.25); cx.fill();
          cx.strokeStyle = p.c; cx.lineWidth = 2.2; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(-14, 0); cx.lineTo(8, 0); cx.stroke(); cx.fillStyle = p.c; cx.beginPath(); cx.arc(9.5, 0, 2.4, 0, TAU); cx.fill();
        }
        reset();
      };
    },
    leaves: function (few) {   /* autumn leaves tumbling in gusts of wind */
      var cols = ['#d9531e', '#f0a028', '#b8341a', '#c98a1a', '#8c5a1a'];
      var P = mk(few ? N(7) : N(26) + 4, function () { return { x: rnd(-40, W + 40), y: rnd(-20, H), s: rnd(6, 12), v: rnd(30, 70), ph: rnd(0, TAU), r: rnd(0, TAU), vr: rnd(-2, 2), c: pick(cols), w: rnd(.6, 1.4) }; });
      return function (dt, t) {
        var wind = Math.sin(t * .3) * 22 + Math.max(0, Math.sin(t * .17)) * 38;
        for (var i = 0; i < P.length; i++) {
          var p = P[i]; p.y += p.v * dt; p.x += (wind + Math.sin(t * p.w + p.ph) * 26) * dt; p.r += p.vr * dt;
          if (p.y > H + 14 || p.x > W + 50) { p.y = -14; p.x = rnd(-40, W); } if (p.x < -50) p.x = W + 30;
          var c = Math.cos(p.r) * dpr, s = Math.sin(p.r) * dpr, fl = Math.cos(t * p.w * 1.7 + p.ph); cx.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr);
          cx.globalAlpha = .85 * Math.min(1, amt + .2); cx.fillStyle = p.c; var z = p.s, q = z * (.35 + .65 * Math.abs(fl));
          cx.beginPath(); cx.moveTo(0, -z); cx.quadraticCurveTo(q * 1.1, 0, 0, z); cx.quadraticCurveTo(-q * 1.1, 0, 0, -z); cx.fill();
          cx.globalAlpha = .35; cx.strokeStyle = 'rgba(60,30,10,1)'; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(0, -z); cx.lineTo(0, z * 1.25); cx.stroke();
        }
        reset(); cx.globalAlpha = 1;
      };
    },
    petals: function (custom) {   /* spring blossom petals fluttering down (custom colours: marigold, onam flowers) */
      var cols = custom || ['#ffb7c9', '#ffd6e0', '#fff0f4', '#ff9fbd'];
      var P = mk(N(34) + 6, function () { return { x: rnd(0, W), y: rnd(-20, H), s: rnd(3.5, 7), v: rnd(22, 48), ph: rnd(0, TAU), r: rnd(0, TAU), vr: rnd(-3, 3), c: pick(cols), w: rnd(.7, 1.6) }; });
      return function (dt, t) {
        var wind = 14 + Math.sin(t * .25) * 16;
        cx.globalAlpha = .85 * Math.min(1, amt + .15);
        for (var i = 0; i < P.length; i++) {
          var p = P[i]; p.y += p.v * dt; p.x += (wind + Math.sin(t * p.w + p.ph) * 22) * dt; p.r += p.vr * dt;
          if (p.y > H + 10 || p.x > W + 20) { p.y = -10; p.x = rnd(-20, W); }
          var c = Math.cos(p.r) * dpr, s = Math.sin(p.r) * dpr; cx.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr);
          cx.fillStyle = p.c; cx.beginPath(); cx.ellipse(0, 0, p.s, p.s * (.45 + .45 * Math.abs(Math.sin(t * p.w * 2 + p.ph))), 0, 0, TAU); cx.fill();
        }
        reset(); cx.globalAlpha = 1;
      };
    },
    /* ===== v120: 20 more moods ===== */
    cosmos: function () {   /* twinkling star field that slowly rotates, with soft nebula glows */
      var P = mk(N(70) + 12, function () { return { a: rnd(0, TAU), r: rnd(.05, 1), s: rnd(.6, 1.8), ph: rnd(0, TAU), w: rnd(.6, 2) }; });
      var g1 = glow('150,120,255'), g2 = glow('90,170,255');
      return function (dt, t) {
        var cxn = W / 2, cyn = H / 2, R = Math.hypot(W, H) / 2, rot = t * .012;
        cx.globalAlpha = .5; cx.drawImage(g1, W * .2 + Math.sin(t * .05) * 30, H * .25, W * .9, W * .9); cx.drawImage(g2, W * .35, H * .55 + Math.cos(t * .06) * 30, W * .8, W * .8); cx.globalAlpha = 1;
        cx.fillStyle = '#fff';
        for (var i = 0; i < P.length; i++) { var p = P[i], a = p.a + rot, x = cxn + Math.cos(a) * p.r * R, y = cyn + Math.sin(a) * p.r * R; cx.globalAlpha = (.35 + .65 * Math.abs(Math.sin(t * p.w + p.ph))) * Math.min(1, amt + .1); cx.fillRect(x, y, p.s, p.s); }
        cx.globalAlpha = 1;
      };
    },
    meteor: function () {   /* shooting stars crossing a faint star field */
      var stars = mk(N(40) + 8, function () { return { x: rnd(0, W), y: rnd(0, H), s: rnd(.5, 1.5), ph: rnd(0, TAU) }; }), M = [];
      return function (dt, t) {
        cx.fillStyle = '#fff'; for (var i = 0; i < stars.length; i++) { var p = stars[i]; cx.globalAlpha = .25 + .5 * Math.abs(Math.sin(t * 1.2 + p.ph)); cx.fillRect(p.x, p.y, p.s, p.s); }
        if (Math.random() < dt * (.7 * amt + .2) && M.length < 4) { var x = rnd(W * .2, W * 1.1), sp = rnd(520, 820); M.push({ x: x, y: rnd(-40, H * .4), vx: -sp * .55, vy: sp * .5, l: rnd(90, 170), life: 0 }); }
        for (var j = M.length - 1; j >= 0; j--) { var m = M[j]; m.x += m.vx * dt; m.y += m.vy * dt; m.life += dt; var a = Math.max(0, 1 - m.life / 1.4); if (a <= 0 || m.x < -200 || m.y > H + 100) { M.splice(j, 1); continue; }
          var nx = m.vx / Math.hypot(m.vx, m.vy), ny = m.vy / Math.hypot(m.vx, m.vy), g = cx.createLinearGradient(m.x, m.y, m.x - nx * m.l, m.y - ny * m.l); g.addColorStop(0, 'rgba(255,255,255,' + a + ')'); g.addColorStop(1, 'rgba(255,255,255,0)');
          cx.strokeStyle = g; cx.lineWidth = 1.8; cx.beginPath(); cx.moveTo(m.x, m.y); cx.lineTo(m.x - nx * m.l, m.y - ny * m.l); cx.stroke(); }
        cx.globalAlpha = 1;
      };
    },
    neon: function () {   /* neon light streaks sliding down a dark city, magenta and cyan */
      var cols = ['255,60,200', '60,220,255', '170,90,255'];
      var P = mk(N(16) + 4, function () { return { x: rnd(0, W), y: rnd(-H, H), l: rnd(60, 190), v: rnd(120, 340), c: pick(cols), w: rnd(1.5, 3) }; });
      return function (dt) {
        for (var i = 0; i < P.length; i++) { var p = P[i]; p.y += p.v * dt; if (p.y - p.l > H) { p.y = -20; p.x = rnd(0, W); }
          var g = cx.createLinearGradient(0, p.y - p.l, 0, p.y); g.addColorStop(0, 'rgba(' + p.c + ',0)'); g.addColorStop(1, 'rgba(' + p.c + ',.9)');
          cx.fillStyle = g; cx.globalAlpha = .75 * Math.min(1, amt + .2); cx.fillRect(p.x, p.y - p.l, p.w, p.l); cx.globalAlpha = .22; cx.fillRect(p.x - 2, p.y - p.l, p.w + 4, p.l); }
        cx.globalAlpha = 1;
      };
    },
    retro: function () {   /* synthwave: striped sun on the horizon above a scrolling perspective grid */
      return function (dt, t) {
        var hz = H * .62, r = Math.min(W, H) * .22, sx = W / 2, sy = hz - r * .35;
        var g = cx.createLinearGradient(0, sy - r, 0, sy + r); g.addColorStop(0, 'rgba(255,214,90,.9)'); g.addColorStop(1, 'rgba(255,40,160,.9)');
        cx.save(); cx.beginPath(); cx.arc(sx, sy, r, Math.PI, TAU); cx.closePath(); cx.clip(); cx.fillStyle = g; cx.globalAlpha = .55; cx.fillRect(sx - r, sy - r, r * 2, r);
        cx.globalAlpha = 1; cx.fillStyle = 'rgba(10,0,30,1)'; for (var k = 1; k < 6; k++) { var yy = sy - r + k * r / 6.5; cx.fillRect(sx - r, yy, r * 2, k * 1.1); } cx.restore();
        cx.strokeStyle = 'rgba(255,60,200,.55)'; cx.lineWidth = 1; cx.beginPath();
        for (var i = -10; i <= 10; i++) { cx.moveTo(sx + i * 8, hz); cx.lineTo(sx + i * W * .16, H); }
        var off = (t * .35) % 1; for (var j = 0; j < 10; j++) { var f = Math.pow((j + off) / 10, 2.2), y = hz + f * (H - hz); cx.moveTo(0, y); cx.lineTo(W, y); }
        cx.stroke(); cx.globalAlpha = 1;
      };
    },
    matrix: function () {   /* falling green character columns */
      var cs = 16, cols = Math.ceil(W / cs), D = mk(Math.max(6, Math.round(cols * .55 * Math.min(1, amt * Q + .25))), function () { return { x: Math.floor(rnd(0, cols)) * cs, y: rnd(-60, H), v: rnd(60, 190), len: Math.floor(rnd(6, 18)), s: '' }; });
      var chars = 'ｱｲｳｴｵｶｷｸｹｺ01ﾅﾆﾇ23456789Z';
      return function (dt) {
        cx.font = '14px monospace'; cx.textBaseline = 'top';
        for (var i = 0; i < D.length; i++) { var d = D[i]; d.y += d.v * dt; if (d.y - d.len * cs > H) { d.y = rnd(-200, 0); d.x = Math.floor(rnd(0, cols)) * cs; d.v = rnd(60, 190); }
          for (var k = 0; k < d.len; k++) { var yy = d.y - k * cs; if (yy < -cs || yy > H) continue; cx.globalAlpha = (k === 0 ? 1 : (1 - k / d.len)) * .8 * Math.min(1, amt + .2); cx.fillStyle = k === 0 ? '#eaffea' : '#2bff6a'; cx.fillText(chars.charAt((Math.floor(yy / cs) * 7 + d.x) % chars.length), d.x, yy); } }
        cx.globalAlpha = 1;
      };
    },
    bubbles: function () {   /* underwater: bubbles wobble upward, soft light rays from the surface */
      var P = mk(N(26) + 5, function () { return { x: rnd(0, W), y: rnd(0, H), r: rnd(3, 13), v: rnd(18, 60), ph: rnd(0, TAU), w: rnd(.8, 2) }; });
      return function (dt, t) {
        cx.fillStyle = 'rgba(160,220,255,.07)'; for (var k = 0; k < 4; k++) { var x0 = W * (.1 + .25 * k) + Math.sin(t * .2 + k) * 30; cx.beginPath(); cx.moveTo(x0, 0); cx.lineTo(x0 + 70, 0); cx.lineTo(x0 + 190, H); cx.lineTo(x0 + 60, H); cx.fill(); }
        cx.lineWidth = 1.2;
        for (var i = 0; i < P.length; i++) { var p = P[i]; p.y -= p.v * dt; p.x += Math.sin(t * p.w + p.ph) * 14 * dt; if (p.y < -20) { p.y = H + 20; p.x = rnd(0, W); }
          cx.globalAlpha = .55 * Math.min(1, amt + .2); cx.strokeStyle = 'rgba(200,240,255,.9)'; cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, TAU); cx.stroke();
          cx.globalAlpha = .6; cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(p.x - p.r * .35, p.y - p.r * .35, Math.max(.8, p.r * .18), 0, TAU); cx.fill(); }
        cx.globalAlpha = 1;
      };
    },
    campfire: function () {   /* big warm sparks rising from the bottom and flickering out */
      var g = glow('255,150,40'), P = mk(N(40) + 8, function () { return null; });
      function born(p) { return { x: W * .5 + rnd(-W * .32, W * .32), y: H + rnd(0, 40), vx: rnd(-14, 14), vy: rnd(70, 190), life: 0, max: rnd(2.2, 5), s: rnd(2, 5.5) }; }
      for (var i = 0; i < P.length; i++) { P[i] = born(); P[i].life = rnd(0, P[i].max); P[i].y = H - P[i].vy * P[i].life; }
      return function (dt, t) {
        cx.globalAlpha = .18 + .06 * Math.sin(t * 7); cx.drawImage(g, W * .15, H * .72, W * .7, H * .5); cx.globalAlpha = 1;
        for (var i = 0; i < P.length; i++) { var p = P[i]; p.life += dt; p.x += (p.vx + Math.sin(t * 3 + i) * 18) * dt; p.y -= p.vy * dt; if (p.life > p.max) { P[i] = born(); continue; }
          var a = 1 - p.life / p.max; cx.globalAlpha = a * .9 * Math.min(1, amt + .2); cx.drawImage(g, p.x - p.s * 3, p.y - p.s * 3, p.s * 6, p.s * 6); cx.fillStyle = '#ffe9a0'; cx.fillRect(p.x - p.s * .3, p.y - p.s * .3, p.s * .6, p.s * .6); }
        cx.globalAlpha = 1;
      };
    },
    lanterns: function () {   /* glowing sky lanterns rising slowly */
      var g = glow('255,170,60');
      var P = mk(N(14) + 4, function () { return { x: rnd(0, W), y: rnd(0, H), w: rnd(14, 28), v: rnd(14, 38), ph: rnd(0, TAU) }; });
      return function (dt, t) {
        for (var i = 0; i < P.length; i++) { var p = P[i]; p.y -= p.v * dt; p.x += Math.sin(t * .6 + p.ph) * 10 * dt; if (p.y < -50) { p.y = H + 50; p.x = rnd(0, W); }
          var fl = .8 + .2 * Math.sin(t * 5 + p.ph); cx.globalAlpha = .55 * fl * Math.min(1, amt + .2); cx.drawImage(g, p.x - p.w * 1.6, p.y - p.w * 1.6, p.w * 3.2, p.w * 3.2);
          cx.globalAlpha = .9; cx.fillStyle = 'rgba(255,190,90,1)'; cx.beginPath(); cx.moveTo(p.x - p.w * .45, p.y - p.w * .5); cx.lineTo(p.x + p.w * .45, p.y - p.w * .5); cx.lineTo(p.x + p.w * .32, p.y + p.w * .55); cx.lineTo(p.x - p.w * .32, p.y + p.w * .55); cx.closePath(); cx.fill(); }
        cx.globalAlpha = 1;
      };
    },
    desert: function () {   /* wind-blown sand streaks and a hazy sun */
      var g = glow('255,200,110'), P = mk(N(60) + 10, function () { return { x: rnd(0, W), y: rnd(0, H), v: rnd(60, 220), s: rnd(.8, 2.2), l: rnd(6, 22), ph: rnd(0, TAU) }; });
      return function (dt, t) {
        cx.globalAlpha = .35; cx.drawImage(g, W * .55, -H * .05, W * .7, W * .7); cx.fillStyle = 'rgba(230,190,120,1)';
        for (var i = 0; i < P.length; i++) { var p = P[i]; p.x += p.v * dt; p.y += Math.sin(t * 1.5 + p.ph) * 12 * dt; if (p.x > W + 30) { p.x = -30; p.y = rnd(0, H); } cx.globalAlpha = .3 + .3 * Math.min(1, amt); cx.fillRect(p.x, p.y, p.l, p.s); }
        cx.globalAlpha = 1;
      };
    },
    fog: function () {   /* slow drifting banks of mist */
      var spr = cloudSpr('230,235,245'), P = mk(N(7) + 3, function () { return { x: rnd(-200, W), y: rnd(H * .1, H * .95), w: rnd(W * .7, W * 1.4), v: rnd(6, 20), a: rnd(.12, .3) }; });
      return function (dt) { for (var i = 0; i < P.length; i++) { var p = P[i]; p.x += p.v * dt; if (p.x > W + 60) p.x = -p.w; cloud(spr, p.x, p.y, p.w, p.a * Math.min(1.3, amt + .3)); } };
    },
    bokeh: function () {   /* big soft out-of-focus lights drifting */
      var cols = ['255,170,220', '170,200,255', '255,230,170', '190,160,255'], P = mk(N(16) + 4, function () { return { x: rnd(0, W), y: rnd(0, H), r: rnd(22, 70), vx: rnd(-10, 10), vy: rnd(-14, -3), c: glow(pick(cols)), ph: rnd(0, TAU) }; });
      return function (dt, t) { for (var i = 0; i < P.length; i++) { var p = P[i]; p.x += p.vx * dt; p.y += p.vy * dt; if (p.y < -p.r * 2) { p.y = H + p.r; p.x = rnd(0, W); } if (p.x < -p.r * 2) p.x = W + p.r; if (p.x > W + p.r * 2) p.x = -p.r;
        cx.globalAlpha = (.28 + .14 * Math.sin(t * .8 + p.ph)) * Math.min(1.3, amt + .2); cx.drawImage(p.c, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2); } cx.globalAlpha = 1; };
    },
    candy: function () {   /* glossy pastel gumdrops bobbing upward */
      var cols = ['#ff8fc3', '#8fd3ff', '#ffe08f', '#b9a0ff', '#8fffc0'], P = mk(N(22) + 5, function () { return { x: rnd(0, W), y: rnd(0, H), r: rnd(5, 15), v: rnd(14, 44), c: pick(cols), ph: rnd(0, TAU), w: rnd(.8, 1.8) }; });
      return function (dt, t) { for (var i = 0; i < P.length; i++) { var p = P[i]; p.y -= p.v * dt; p.x += Math.sin(t * p.w + p.ph) * 16 * dt; if (p.y < -30) { p.y = H + 30; p.x = rnd(0, W); }
        cx.globalAlpha = .75 * Math.min(1, amt + .2); cx.fillStyle = p.c; cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, TAU); cx.fill(); cx.globalAlpha = .55; cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(p.x - p.r * .35, p.y - p.r * .35, p.r * .28, 0, TAU); cx.fill(); } cx.globalAlpha = 1; };
    },
    ripples: function () {   /* zen pond: soft concentric rings opening and fading */
      var R = [], nxt = 0;
      return function (dt, t) {
        nxt -= dt; if (nxt <= 0 && R.length < N(7) + 2) { R.push({ x: rnd(W * .1, W * .9), y: rnd(H * .15, H * .9), r: 0, v: rnd(26, 52), max: rnd(70, 160) }); nxt = rnd(.5, 1.6); }
        cx.lineWidth = 1.4;
        for (var i = R.length - 1; i >= 0; i--) { var p = R[i]; p.r += p.v * dt; var a = 1 - p.r / p.max; if (a <= 0) { R.splice(i, 1); continue; } for (var k = 0; k < 3; k++) { var rr = p.r - k * 12; if (rr <= 0) continue; cx.globalAlpha = a * (.5 - k * .13) * Math.min(1, amt + .2); cx.strokeStyle = 'rgba(170,225,235,1)'; cx.beginPath(); cx.ellipse(p.x, p.y, rr, rr * .45, 0, 0, TAU); cx.stroke(); } }
        cx.globalAlpha = 1;
      };
    },
    lava: function () {   /* lava lamp: big warm blobs rise, merge visually and sink */
      var cols = ['255,90,90', '255,150,60', '230,80,200'], P = mk(N(7) + 3, function () { return { x: rnd(W * .1, W * .9), y: rnd(0, H), r: rnd(50, 120), v: rnd(10, 26) * (Math.random() < .5 ? -1 : 1), ph: rnd(0, TAU), c: glow(pick(cols)) }; });
      return function (dt, t) { for (var i = 0; i < P.length; i++) { var p = P[i]; p.y += p.v * dt; p.x += Math.sin(t * .35 + p.ph) * 12 * dt; if (p.y < -p.r) p.v = Math.abs(p.v); if (p.y > H + p.r) p.v = -Math.abs(p.v); cx.globalAlpha = .55 * Math.min(1.2, amt + .2); cx.drawImage(p.c, p.x - p.r, p.y - p.r * (1 + .1 * Math.sin(t + p.ph)), p.r * 2, p.r * 2.2); } cx.globalAlpha = 1; };
    },
    notes: function () {   /* music notes floating up and swaying */
      var gl = ['♪', '♫', '♩', '♬'], cols = ['#ffffff', '#ffd6f2', '#d6e6ff', '#fff2b8'];
      var P = mk(N(18) + 4, function () { return { x: rnd(0, W), y: rnd(0, H), s: rnd(14, 30), v: rnd(22, 60), ph: rnd(0, TAU), g: pick(gl), c: pick(cols), w: rnd(.7, 1.6) }; });
      return function (dt, t) { cx.textBaseline = 'middle'; for (var i = 0; i < P.length; i++) { var p = P[i]; p.y -= p.v * dt; if (p.y < -30) { p.y = H + 30; p.x = rnd(0, W); } var x = p.x + Math.sin(t * p.w + p.ph) * 22;
        cx.globalAlpha = Math.min(1, (H - p.y) / 80, p.y / 80 + .2) * .7 * Math.min(1, amt + .2); cx.fillStyle = p.c; cx.font = p.s + 'px serif'; cx.save(); cx.translate(x, p.y); cx.rotate(Math.sin(t * p.w + p.ph) * .3); cx.fillText(p.g, 0, 0); cx.restore(); } cx.globalAlpha = 1; reset(); };
    },
    golden: function () {   /* golden hour: warm light shafts and drifting pollen */
      var g = glow('255,210,120'), P = mk(N(40) + 8, function () { return { x: rnd(0, W), y: rnd(0, H), s: rnd(1, 3), vx: rnd(8, 22), vy: rnd(-10, 6), ph: rnd(0, TAU) }; });
      return function (dt, t) {
        cx.fillStyle = 'rgba(255,215,140,.08)'; for (var k = 0; k < 3; k++) { var x0 = -W * .1 + k * W * .35 + Math.sin(t * .15 + k) * 20; cx.beginPath(); cx.moveTo(x0, 0); cx.lineTo(x0 + 90, 0); cx.lineTo(x0 + 420, H); cx.lineTo(x0 + 200, H); cx.fill(); }
        for (var i = 0; i < P.length; i++) { var p = P[i]; p.x += p.vx * dt; p.y += (p.vy + Math.sin(t + p.ph) * 8) * dt; if (p.x > W + 10) { p.x = -10; p.y = rnd(0, H); } if (p.y < -10) p.y = H + 10; if (p.y > H + 10) p.y = -10;
          cx.globalAlpha = (.35 + .4 * Math.abs(Math.sin(t * 1.3 + p.ph))) * Math.min(1, amt + .2); cx.drawImage(g, p.x - p.s * 4, p.y - p.s * 4, p.s * 8, p.s * 8); }
        cx.globalAlpha = 1;
      };
    },
    clouds: function () {   /* cloud nine: bright cloud banks floating by */
      var spr = cloudSpr('255,255,255'), P = mk(N(6) + 3, function () { return { x: rnd(-300, W), y: rnd(0, H * .9), w: rnd(W * .55, W * 1.1), v: rnd(8, 26), a: rnd(.25, .5) }; });
      return function (dt) { for (var i = 0; i < P.length; i++) { var p = P[i]; p.x += p.v * dt; if (p.x > W + 20) { p.x = -p.w; p.y = rnd(0, H * .9); } cloud(spr, p.x, p.y, p.w, p.a * Math.min(1.2, amt + .3)); } };
    },
    balloons: function () {   /* party balloons drifting up with strings */
      var cols = ['#ff5c8a', '#ffd23d', '#46c7ff', '#8f6bff', '#3ddc97'], P = mk(N(10) + 3, function () { return { x: rnd(0, W), y: rnd(0, H), r: rnd(14, 26), v: rnd(24, 56), c: pick(cols), ph: rnd(0, TAU), w: rnd(.6, 1.2) }; });
      return function (dt, t) { for (var i = 0; i < P.length; i++) { var p = P[i]; p.y -= p.v * dt; if (p.y < -p.r * 4) { p.y = H + p.r * 3; p.x = rnd(0, W); } var x = p.x + Math.sin(t * p.w + p.ph) * 14;
        cx.globalAlpha = .8 * Math.min(1, amt + .2); cx.strokeStyle = 'rgba(255,255,255,.7)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x, p.y + p.r * 1.2); cx.quadraticCurveTo(x + 8 * Math.sin(t + p.ph), p.y + p.r * 2.4, x, p.y + p.r * 3.4); cx.stroke();
        cx.fillStyle = p.c; cx.beginPath(); cx.ellipse(x, p.y, p.r * .85, p.r, 0, 0, TAU); cx.fill(); cx.globalAlpha = .5; cx.fillStyle = '#fff'; cx.beginPath(); cx.ellipse(x - p.r * .3, p.y - p.r * .35, p.r * .16, p.r * .28, -.5, 0, TAU); cx.fill(); } cx.globalAlpha = 1; };
    },
    glitter: function () {   /* twinkling four-point sparkles */
      var cols = ['#ffffff', '#ffe9a8', '#cfe4ff', '#ffd0ef'], P = mk(N(36) + 8, function () { return { x: rnd(0, W), y: rnd(0, H), s: rnd(3, 9), ph: rnd(0, TAU), w: rnd(1, 3.2), c: pick(cols) }; });
      return function (dt, t) { for (var i = 0; i < P.length; i++) { var p = P[i], k = Math.max(0, Math.sin(t * p.w + p.ph)); if (k < .02) { if (Math.random() < .05) { p.x = rnd(0, W); p.y = rnd(0, H); } continue; } var s = p.s * k;
        cx.globalAlpha = k * .9 * Math.min(1, amt + .2); cx.fillStyle = p.c; cx.beginPath(); cx.moveTo(p.x, p.y - s); cx.quadraticCurveTo(p.x, p.y, p.x + s, p.y); cx.quadraticCurveTo(p.x, p.y, p.x, p.y + s); cx.quadraticCurveTo(p.x, p.y, p.x - s, p.y); cx.quadraticCurveTo(p.x, p.y, p.x, p.y - s); cx.fill(); } cx.globalAlpha = 1; };
    },
    arcade: function () {   /* pixel blocks drifting like a retro game screen */
      var cols = ['#ff4d6d', '#ffd23d', '#3dd6ff', '#7cff6b', '#b07bff'], P = mk(N(22) + 5, function () { return { x: Math.floor(rnd(0, W) / 8) * 8, y: rnd(0, H), s: pick([6, 8, 12, 16]), v: rnd(20, 70), c: pick(cols), ph: rnd(0, TAU) }; });
      return function (dt, t) { for (var i = 0; i < P.length; i++) { var p = P[i]; p.y += p.v * dt; if (p.y > H + 20) { p.y = -20; p.x = Math.floor(rnd(0, W) / 8) * 8; } cx.globalAlpha = (.45 + .25 * Math.sin(t * 3 + p.ph)) * Math.min(1, amt + .2); cx.fillStyle = p.c; cx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s); cx.globalAlpha = .25; cx.fillRect(Math.round(p.x), Math.round(p.y) - p.s * 2, p.s, p.s * 2); } cx.globalAlpha = 1; };
    }
  };

  /* ===== v129: festival effects ===== */
  FX.aura = function (c1, c2) {   /* v133: two slow, soft light blooms (cheap radial gradients) so festival scenes glow instead of looking flat */
    var A = [{ x: .25, y: .3, c: c1, p: 0 }, { x: .75, y: .7, c: c2, p: 2.1 }];
    return function (dt, t) {
      for (var i = 0; i < A.length; i++) {
        var a = A[i], x = (a.x + Math.sin(t * .11 + a.p) * .12) * W, y = (a.y + Math.cos(t * .09 + a.p) * .1) * H, r = Math.max(W, H) * .55, g = cx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, a.c); g.addColorStop(1, 'rgba(0,0,0,0)');
        cx.globalAlpha = (.16 + .05 * Math.sin(t * .4 + a.p)) * amt; cx.fillStyle = g; cx.fillRect(0, 0, W, H);
      }
      cx.globalAlpha = 1;
    };
  };
  FX.glyphs = function (list, mode) {   /* v132: festival emoji drifting slowly (mode: 'fall' | 'rise' | 'twinkle'); sprites are drawn once, then only blitted */
    var spr = list.map(function (g) { var c = doc.createElement('canvas'); c.width = c.height = 48; var x = c.getContext('2d'); x.font = '36px serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(g, 24, 27); return c; });
    var P = mk(N(10) + 3, function () { return { x: rnd(0, W), y: rnd(0, H), s: rnd(16, 30), v: rnd(10, 26), ph: rnd(0, TAU), w: rnd(.3, .8), i: Math.floor(rnd(0, spr.length)), a: rnd(.5, .9) }; });
    return function (dt, t) {
      for (var i = 0; i < P.length; i++) {
        var p = P[i], a = p.a;
        if (mode === 'twinkle') { a = p.a * (.45 + .55 * Math.sin(t * p.w * 1.6 + p.ph)); }
        else { p.y += (mode === 'rise' ? -p.v : p.v) * dt; p.x += Math.sin(t * p.w + p.ph) * 12 * dt; if (p.y > H + 30) { p.y = -30; p.x = rnd(0, W); } else if (p.y < -30) { p.y = H + 30; p.x = rnd(0, W); } }
        cx.globalAlpha = Math.max(0, a) * amt; cx.drawImage(spr[p.i], p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
      }
      cx.globalAlpha = 1;
    };
  };
  FX.crescent = function () {   /* Eid / Ramadan: a glowing crescent moon over twinkling stars */
    var st = mk(N(60) + 14, function () { return { x: rnd(0, W), y: rnd(0, H * .85), r: rnd(.6, 1.8), ph: rnd(0, TAU), s: rnd(.8, 2.4) }; }), g = glow('255,225,140'), lan = FX.lanterns ? FX.lanterns() : null;
    return function (dt, t) {
      for (var i = 0; i < st.length; i++) { var p = st[i]; cx.globalAlpha = (.3 + .6 * (.5 + .5 * Math.sin(t * p.s + p.ph))) * Math.min(1, amt + .2); cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, TAU); cx.fill(); }
      var R = Math.min(W, H) * .085, mx = W * .78, my = H * .15 + Math.sin(t * .3) * 4, k = R * 5;
      cx.globalAlpha = .55 * Math.min(1, amt + .3); cx.drawImage(g, mx - k / 2, my - k / 2, k, k); cx.globalAlpha = 1;
      cx.save(); cx.beginPath(); cx.arc(mx, my, R, 0, TAU); cx.clip(); cx.fillStyle = '#ffe9a8'; cx.beginPath(); cx.rect(mx - R, my - R, 2 * R, 2 * R); cx.arc(mx + R * .5, my - R * .12, R * .86, 0, TAU); cx.fill('evenodd'); cx.restore();
      var sx = mx - R * 1.9, sy = my + R * .5, a = (.6 + .4 * Math.sin(t * 2)) * Math.min(1, amt + .3), z = R * .28; cx.globalAlpha = a; cx.fillStyle = '#ffe9a8'; cx.beginPath(); cx.moveTo(sx, sy - z); cx.quadraticCurveTo(sx, sy, sx + z, sy); cx.quadraticCurveTo(sx, sy, sx, sy + z); cx.quadraticCurveTo(sx, sy, sx - z, sy); cx.quadraticCurveTo(sx, sy, sx, sy - z); cx.fill(); cx.globalAlpha = 1;
      if (lan) lan(dt, t);
    };
  };
  FX.garba = function () {   /* Navratri: rings of colourful dandiya dots circling, with sparkles */
    var cols = ['#ff4fa3', '#ff9a1f', '#ffd23d', '#3ddc97', '#4da3ff', '#b066ff'], sp = FX.glitter ? FX.glitter() : null;
    return function (dt, t) {
      var cxx = W / 2, cyy = H * .66, base = Math.min(W, H);
      for (var i = 0; i < 3; i++) {
        var rad = base * (.2 + .15 * i), n = 10 + 5 * i, dir = i % 2 ? -1 : 1, sp0 = t * (.55 + .18 * i) * dir;
        for (var k = 0; k < n; k++) { var a = sp0 + k * TAU / n, x = cxx + Math.cos(a) * rad, y = cyy + Math.sin(a) * rad * .45, z = 3.2 + i * 1.2 + Math.sin(a) * 1.2;
          cx.globalAlpha = (.45 + .4 * Math.sin(a + t)) * Math.min(1, amt + .25); cx.fillStyle = cols[(k + i) % cols.length]; cx.beginPath(); cx.arc(x, y, Math.max(1.5, z), 0, TAU); cx.fill(); }
      }
      cx.globalAlpha = 1; if (sp) sp(dt, t);
    };
  };
  FX.kites = function () {   /* Makar Sankranti / Pongal: kites riding the wind, long wavy tails */
    var cols = ['#ff5c8a', '#ffd23d', '#46c7ff', '#7cff6b', '#ff8a3d', '#b07bff'], P = mk(N(7) + 3, function () { return { x: rnd(0, W), y: rnd(H * .1, H), s: rnd(13, 25), v: rnd(10, 28), ph: rnd(0, TAU), c: pick(cols), w: rnd(.5, 1.1) }; });
    return function (dt, t) {
      for (var i = 0; i < P.length; i++) {
        var p = P[i]; p.y -= p.v * dt; if (p.y < -p.s * 5) { p.y = H + p.s * 3; p.x = rnd(0, W); } var x = p.x + Math.sin(t * p.w + p.ph) * 26, rot = Math.sin(t * p.w * 1.3 + p.ph) * .35, c = Math.cos(rot) * dpr, sn = Math.sin(rot) * dpr;
        cx.setTransform(c, sn, -sn, c, x * dpr, p.y * dpr); cx.globalAlpha = .82 * Math.min(1, amt + .2);
        cx.fillStyle = p.c; cx.beginPath(); cx.moveTo(0, -p.s); cx.lineTo(p.s * .7, 0); cx.lineTo(0, p.s * 1.1); cx.lineTo(-p.s * .7, 0); cx.closePath(); cx.fill();
        cx.strokeStyle = 'rgba(255,255,255,.55)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(0, -p.s); cx.lineTo(0, p.s * 1.1); cx.moveTo(-p.s * .7, 0); cx.lineTo(p.s * .7, 0); cx.stroke();
        cx.beginPath(); cx.moveTo(0, p.s * 1.1); for (var k = 1; k <= 6; k++) cx.lineTo(Math.sin(t * 2 + p.ph + k) * 5, p.s * 1.1 + k * p.s * .5); cx.stroke();
        reset();
      }
      cx.globalAlpha = 1;
    };
  };
  FX.bats = function () {   /* Halloween: bats flapping across an orange moon glow */
    var g = glow('255,140,40'), P = mk(N(6) + 2, function () { return { x: rnd(0, W), y: rnd(H * .08, H * .6), v: rnd(40, 95) * (Math.random() < .5 ? 1 : -1), ph: rnd(0, TAU), s: rnd(8, 16), bob: rnd(.6, 1.6) }; });
    return function (dt, t) {
      var mx = W * .2, my = H * .18, k = Math.min(W, H) * .5; cx.globalAlpha = .45 * Math.min(1, amt + .3); cx.drawImage(g, mx - k / 2, my - k / 2, k, k);
      cx.globalAlpha = .9 * Math.min(1, amt + .2); cx.fillStyle = darkUi ? '#0b0614' : '#2a1738';
      for (var i = 0; i < P.length; i++) {
        var p = P[i]; p.x += p.v * dt; if (p.x > W + 40) p.x = -40; if (p.x < -40) p.x = W + 40; var y = p.y + Math.sin(t * p.bob + p.ph) * 18, f = Math.sin(t * 11 + p.ph), s = p.s;
        cx.beginPath(); cx.ellipse(p.x, y, s * .28, s * .45, 0, 0, TAU); cx.moveTo(p.x, y);
        cx.quadraticCurveTo(p.x - s * .7, y - s * (.9 + .5 * f), p.x - s * 1.5, y - s * .1 * f); cx.quadraticCurveTo(p.x - s * .8, y + s * .2, p.x, y + s * .35);
        cx.quadraticCurveTo(p.x + s * .8, y + s * .2, p.x + s * 1.5, y - s * .1 * f); cx.quadraticCurveTo(p.x + s * .7, y - s * (.9 + .5 * f), p.x, y); cx.fill();
      }
      cx.globalAlpha = 1;
    };
  };

  /* each mood name -> what is drawn. Several moods stack two or three layers so every one feels different. */
  var ALIAS = { romance: 'hearts', love: 'hearts', rain: 'rain', storm: 'storm', thunder: 'storm', snow: 'snow', night: 'night', stars: 'stars', sunrise: 'sunrise', sunset: 'sunset', forest: 'forest', fireflies: 'fireflies', party: 'confetti', confetti: 'confetti', aurora: 'aurora', cozy: 'embers', embers: 'embers', calm: 'waves', waves: 'waves', energy: 'sparks', sparks: 'sparks', diwali: 'diwali', holi: 'holi', focus: 'motes', motes: 'motes',
    meadow: 'meadow', butterflies: 'butterflies', birds: 'birds', morning: 'birds', bees: 'bees', flies: 'bees', summer: 'bees', lakeside: 'lakeside', dragonflies: 'dragonflies', autumn: 'leaves', leaves: 'leaves', spring: 'petals', petals: 'petals', blossom: 'petals' };
  var MUSIC = { Romantic: 'hearts', Sad: 'rain', Heartbreak: 'storm', Morning: 'sunrise', Chill: 'waves', Happy: 'meadow', Energetic: 'sparks', Party: 'confetti', Focus: 'motes', Devotional: 'embers', Workout: 'sparks', Sleep: 'night', Nostalgic: 'leaves', 'Road Trip': 'sunset', Peaceful: 'birds', Gaming: 'sparks' };
  var LIST = [['hearts', 'Hearts', '💗'], ['rain', 'Rain', '🌧️'], ['storm', 'Thunderstorm', '⛈️'], ['sunrise', 'Sunrise', '🌅'], ['sunset', 'Sunset', '🌇'], ['night', 'Night sky and moon', '🌙'], ['snow', 'Snowfall', '❄️'], ['fireflies', 'Fireflies', '✨'], ['forest', 'Forest', '🌿'], ['meadow', 'Meadow butterflies', '🦋'], ['birds', 'Birds in flight', '🐦'], ['bees', 'Bees and flies', '🐝'], ['lakeside', 'Dragonflies by the lake', '🪷'], ['leaves', 'Autumn leaves', '🍂'], ['petals', 'Spring blossom', '🌸'], ['aurora', 'Aurora', '🌌'], ['confetti', 'Confetti', '🎉'], ['embers', 'Diya glow', '🪔'], ['waves', 'Ocean waves', '🌊'], ['sparks', 'Sparks', '⚡'], ['diwali', 'Diwali fireworks', '🎆'], ['holi', 'Holi colours', '🎨'], ['motes', 'Calm dust', '☁️'], ['cosmos', 'Cosmos', '🪐'], ['meteor', 'Meteor shower', '☄️'], ['neon', 'Neon city', '🌃'], ['retro', 'Retro wave', '🕹️'], ['matrix', 'Hacker rain', '💻'], ['bubbles', 'Underwater', '🫧'], ['campfire', 'Campfire', '🔥'], ['lanterns', 'Sky lanterns', '🏮'], ['desert', 'Desert wind', '🏜️'], ['fog', 'Misty morning', '🌫️'], ['bokeh', 'Dreamy bokeh', '🌈'], ['candy', 'Candy pop', '🍭'], ['ripples', 'Zen ripples', '🎋'], ['lava', 'Lava lamp', '🫠'], ['notes', 'Melody', '🎵'], ['golden', 'Golden hour', '🌾'], ['clouds', 'Cloud nine', '☁️'], ['balloons', 'Balloons', '🎈'], ['glitter', 'Glitter', '💎'], ['arcade', 'Arcade', '🎮'], ['newyear', 'New Year fireworks', '🥂'], ['christmas', 'Christmas snow and lights', '🎄'], ['eid', 'Crescent moon (Eid)', '🌙'], ['navratri', 'Garba dots (Navratri)', '🪔'], ['ganesh', 'Marigold petals', '🌼'], ['pongal', 'Kites (Sankranti)', '🪁'], ['onam', 'Onam flowers', '🏵️'], ['independence', 'Tricolour confetti', '🇮🇳'], ['halloween', 'Bats and mist', '🎃'], ['lunar', 'Red lanterns (Lunar New Year)', '🧧'], ['hanukkah', 'Hanukkah lights', '🕎']];

  function build(name) {
    switch (name) {
      case 'hearts': return FX.hearts(); case 'rain': return FX.rain('rain'); case 'storm': return FX.rain('thunder'); case 'snow': return FX.snow();
      case 'stars': return FX.stars(false); case 'night': return FX.stars(true);
      case 'sunrise': return FX.sun('rise'); case 'sunset': return FX.sun('set');
      case 'fireflies': return FX.fireflies(); case 'forest': return layers(FX.fireflies(), FX.leaves(true), FX.birds(true));
      case 'confetti': return FX.confetti(); case 'aurora': return FX.aurora();
      case 'embers': return FX.embers(); case 'waves': return FX.waves(true); case 'sparks': return FX.sparks(); case 'diwali': return layers(FX.aura('#ffb347', '#ff5e62'), FX.fireworks(false), FX.glyphs(['🪔','✨','🎇'], 'rise')); case 'holi': return layers(FX.aura('#ff2d95', '#00c2ff'), FX.fireworks(true), FX.glyphs(['🎨','💦','🌸'], 'fall')); case 'motes': return FX.motes();
      case 'butterflies': return FX.butterflies(); case 'meadow': return FX.meadow(); case 'birds': return FX.birds(false); case 'bees': return FX.bees();
      case 'dragonflies': return FX.dragonflies(false); case 'lakeside': return layers(FX.waves(false), FX.dragonflies(true)); case 'leaves': return FX.leaves(false); case 'petals': return FX.petals();
      case 'newyear': return layers(FX.aura('#ffd76a', '#ff4d79'), FX.fireworks(false), FX.confetti(['#ffd76a', '#ffffff', '#ff8a3d', '#ff4d79']), FX.glyphs(['🥂','🎉','🍾'], 'rise'));
      case 'christmas': return layers(FX.aura('#ff5252', '#69f0ae'), FX.snow(), FX.glitter(), FX.glyphs(['🎄','⭐','🎁'], 'fall'));
      case 'eid': return layers(FX.aura('#4dd0a8', '#7c9cff'), FX.crescent(), FX.glyphs(['⭐','🌙','✨'], 'twinkle'));
      case 'navratri': return layers(FX.aura('#ff4081', '#ffab40'), FX.garba(), FX.glyphs(['🪔','🌺','✨'], 'rise'));
      case 'ganesh': return layers(FX.aura('#ffb300', '#ff7043'), FX.petals(['#ffb300', '#ff8f00', '#ffd54f', '#ff6f00']), FX.glyphs(['🌼','🪷','🔔'], 'fall'));
      case 'pongal': return layers(FX.aura('#ffd54f', '#ff9800'), FX.kites(), FX.glyphs(['🌾','☀️','🪁'], 'twinkle'));
      case 'onam': return layers(FX.aura('#ffe082', '#66bb6a'), FX.petals(['#ffffff', '#ffe082', '#f4511e', '#ffb300', '#e91e63']), FX.glyphs(['🏵️','🌼','🛶'], 'fall'));
      case 'independence': return layers(FX.aura('#ff9933', '#2ecc71'), FX.confetti(['#ff9933', '#ffffff', '#138808', '#ffffff']), FX.glyphs(['🇮🇳','🕊️'], 'rise'));
      case 'halloween': return layers(FX.aura('#ff6d00', '#9c27b0'), FX.fog(), FX.bats(), FX.glyphs(['🎃','👻','🕸️'], 'fall'));
      case 'lunar': return layers(FX.aura('#ff5252', '#ffd740'), FX.lanterns(), FX.sparks(), FX.glyphs(['🧧','🏮','🐉'], 'fall'));
      case 'hanukkah': return layers(FX.aura('#64b5f6', '#e3f2fd'), FX.stars(false), FX.glitter(), FX.glyphs(['🕎','✨','⭐'], 'twinkle'));
      default: if (FX[name] && ['cosmos','meteor','neon','retro','matrix','bubbles','campfire','lanterns','desert','fog','bokeh','candy','ripples','lava','notes','golden','clouds','balloons','glitter','arcade'].indexOf(name) >= 0) return FX[name]();
    } return null;
  }
  function size() { dpr = Math.min(window.devicePixelRatio || 1, DPRCAP); W = innerWidth; H = innerHeight; if (cv) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0); } }
  var rsz = 0;
  function ensure() { if (cv) return; cv = doc.createElement('canvas'); cv.id = 'vn43Fx'; cv.setAttribute('aria-hidden', 'true'); doc.body.appendChild(cv); cx = cv.getContext('2d', { alpha: true }); size(); addEventListener('resize', function () { clearTimeout(rsz); rsz = setTimeout(function () { size(); if (cur) E = build(cur); }, 150); }, { passive: true }); }
  /* Effects stop only when the person asked for less motion (system setting, Reduce motion, or the Power saver switch). A slow phone just gets the light tier. */
  var off = function () { return root.classList.contains('vnpro-nomotion') || root.classList.contains('vn-reduced-motion') || root.getAttribute('data-vn-power-saver') === '1' || get('vn_lite', '') === 'on' || (window.VNX && window.VNX.motionReduced && window.VNX.motionReduced()) || matchMedia('(prefers-reduced-motion: reduce)').matches; };
  /* v130: on weak phones the animation rests while the message box has focus (keyboard open): typing and Send stay instant */
  var weakDev = (Number(navigator.deviceMemory) || 4) <= 3 || (Number(navigator.hardwareConcurrency) || 4) <= 4;
  var typing = function () { return weakDev && doc.activeElement && doc.activeElement.id === 'messageInput'; };
  var shouldRun = function () { return !!E && !doc.hidden && !paused && !typing() && !root.classList.contains('vn61-bg') && !root.classList.contains('vn42-profile') && !root.classList.contains('vn42-ai') && !root.classList.contains('vn42-sheet') && !root.classList.contains('vn42-music'); };
  function degrade() { if (degrades >= 3 || Q <= .3) return; degrades++; Q = Math.max(.3, Q * .75); if (degrades >= 2) FPS = Math.max(15, FPS - 5); if (cur) E = build(cur); }
  function frame(ts) {
    raf = 0; if (!shouldRun()) { if (cv) cv.style.opacity = '0'; if (E && !doc.hidden) raf = setTimeout(function () { raf = requestAnimationFrame(frame); }, 400); return; }
    if (cv) cv.style.opacity = '1';
    var dt = Math.min(.1, (ts - last) / 1000); last = ts; acc += dt;
    if (acc >= 1 / FPS - .002) {
      var c0 = performance.now(); cx.clearRect(0, 0, W, H);
      try { E(acc, (ts - t0) / 1000); } catch (e) { E = null; }
      /* governor: if drawing is slow, or frames arrive late, use fewer particles (up to three steps) */
      var cost = performance.now() - c0, gap = ts - lastTs; lastTs = ts; ema = ema ? ema * .9 + cost * .1 : cost; if (gap > 1000 / FPS * 2) slow++;
      if (++gN >= 40) { if (ema > 1000 / FPS * .3 || slow > 12) degrade(); gN = 0; slow = 0; }
      acc = 0;
    }
    if (E) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf && E) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function intensity() { var i = get('vn12_int', 'medium'); return i === 'strong' ? 1.15 : i === 'subtle' ? .6 : .9; }
  function play(name) {
    name = ALIAS[name] || name;
    if (name && name === cur && E && !play.force) { amt = intensity(); kick(); return true; }   /* v131: same effect already running -> leave it alone (restarting it made the background flash and the symbols jump) */
    if (!name || !FX || !build.names[name]) return stop();
    try { if (!(window.VNX && VNX.get('x_decor') === true)) { stop(); return false; } } catch (_) {}   /* v166: decorative effects are off unless switched on in Settings */
    if (off()) { stop(); return false; }               /* reduce motion / Power saver: no animation (the colour tint of the mood still applies) */
    applyTier(); readTheme(); ensure(); size(); amt = intensity(); cur = name; t0 = performance.now(); lastTs = 0; E = build(name); if (cv) { cv.dataset.fx = name; } if (raf) { cancelAnimationFrame(raf); clearTimeout(raf); raf = 0; } kick(); return true;
  }
  build.names = {}; LIST.forEach(function (e) { build.names[e[0]] = 1; }); build.names.stars = 1; build.names.thunder = 1;
  function stop() { cur = ''; E = null; if (raf) { cancelAnimationFrame(raf); clearTimeout(raf); raf = 0; } if (cv) { cx.clearRect(0, 0, W, H); cv.style.opacity = '0'; } return false; }
  doc.addEventListener('visibilitychange', function () { if (!doc.hidden) kick(); });
  new MutationObserver(function () { kick(); }).observe(root, { attributes: true, attributeFilter: ['class'] });

  /* follow the song's mood (optional, default on while an effect is not chosen manually) */
  function followMusic() {
    var M = window.VNMusic; if (!M || !M.on || followMusic.done) return; followMusic.done = 1;
    var tm = 0, since = 0;   /* v132: song changes fire several events in a row (loading, buffering, playing); settle first so the background does not blink */
    var run = function () { tm = 0; if (get('vn43_fx_follow', '1') !== '1') return; if (get('vn12_mood', 'off') !== 'off' || get('vn43_fx_pick', '')) return;
      var playing = !!(M.playing && M.playing()), m = playing && M.curMood ? M.curMood() : '', fx = MUSIC[m];
      if (fx) { since = 0; if (fx !== cur) play(fx); return; }
      if (playing) { since = 0; return; }                                    /* playing a song with no mood: keep what is showing */
      if (!since) since = Date.now();
      if (Date.now() - since > 6000) { since = 0; if (cur) stop(); } else tm = setTimeout(run, 2000);   /* paused or between songs: only stop after 6 s */
    };
    var upd = function () { if (tm) clearTimeout(tm); tm = setTimeout(run, 900); };
    M.on('track', upd); M.on('state', upd);
  }
  setTimeout(followMusic, 2500); doc.addEventListener('vn:lazy-ready', function () { setTimeout(followMusic, 500); });

  window.VNFx = { play: play, stop: stop, list: LIST, current: function () { return cur; }, forMusic: function (m) { return MUSIC[m] || ''; }, alias: ALIAS,
    tier: function () { var p = get('vn43_fx_quality', ''); return TIERS[p] ? p : autoTier(); },
    setQuality: function (v) { try { if (v) localStorage.setItem('vn43_fx_quality', v); else localStorage.removeItem('vn43_fx_quality'); } catch (e) {} if (cur) { play.force = 1; try { play(cur); } finally { play.force = 0; } } },
    stats: function () { return { fx: cur, q: Q, fps: FPS, dpr: dpr, ms: Math.round(ema * 100) / 100, degrades: degrades }; } };
})();
