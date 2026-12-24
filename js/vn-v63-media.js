/* VNmessenger v63 (Stage 5): private media. When app_config.features.privateMedia is true, any <img>, <video>, <audio> or <source>
   that points at the old public storage URL is switched to a short-lived signed link from the media-url Edge Function.
   While the flag is off (or the bucket is still public) nothing changes. Signed links are cached and requested in batches. */
(function () {
  'use strict';
  if (window.VNMedia) return;
  var W = window, D = document;
  var RE = /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/vnmessenger\/([^?#]+)/i;
  var cache = new Map(), queue = new Map(), timer = 0, on = false, started = false, lastRetry = new WeakMap();

  function pathOf(u) { var m = RE.exec(u || ''); if (!m) return null; try { return decodeURIComponent(m[1]); } catch (_) { return m[1]; } }
  var base = function () { return typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : ''; };
  var key = function () { return typeof SUPABASE_ANON_KEY !== 'undefined' ? SUPABASE_ANON_KEY : ''; };

  async function flagOn() {
    try {
      var c = JSON.parse(sessionStorage.getItem('vn63_pm') || 'null');
      if (c && Date.now() - c.t < 300000) return !!c.v;
    } catch (_) {}
    var v = false;
    try {
      var r = await fetch(base() + '/rest/v1/app_config?key=eq.features&select=value', { headers: { apikey: key(), Authorization: 'Bearer ' + key() } });
      if (r.ok) { var rows = await r.json(); v = !!(rows && rows[0] && rows[0].value && rows[0].value.privateMedia === true); }
    } catch (_) {}
    try { sessionStorage.setItem('vn63_pm', JSON.stringify({ v: v, t: Date.now() })); } catch (_) {}
    return v;
  }

  async function token() {
    try { var s = await supabaseClient.auth.getSession(); return s && s.data && s.data.session ? s.data.session.access_token : null; } catch (_) { return null; }
  }

  async function flush() {
    timer = 0;
    var batch = Array.from(queue.keys()).slice(0, 60), waiters = {};
    batch.forEach(function (p) { waiters[p] = queue.get(p); queue.delete(p); });
    if (queue.size) timer = setTimeout(flush, 40);
    var out = {};
    try {
      var t = await token();
      if (t) {
        var r = await fetch(base() + '/functions/v1/media-url', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key(), Authorization: 'Bearer ' + t }, body: JSON.stringify({ paths: batch }) });
        if (r.ok) out = (await r.json()).urls || {};
      }
    } catch (_) {}
    batch.forEach(function (p) {
      var u = out[p] || null; if (u) cache.set(p, { url: u, exp: Date.now() + 480000 });
      waiters[p].forEach(function (res) { res(u); });
    });
  }

  function signed(path, force) {
    var hit = cache.get(path);
    if (!force && hit && hit.exp > Date.now()) return Promise.resolve(hit.url);
    return new Promise(function (res) {
      if (queue.has(path)) queue.get(path).push(res); else queue.set(path, [res]);
      if (!timer) timer = setTimeout(flush, 40);
    });
  }

  function fix(el) {
    if (!on || !el || !el.getAttribute) return;
    var src = el.getAttribute('src'), p = pathOf(src); if (!p) return;
    el.setAttribute('data-vn-pm', p);
    signed(p).then(function (u) { if (u && el.getAttribute('src') === src) el.setAttribute('src', u); });
  }
  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    if (/^(IMG|VIDEO|AUDIO|SOURCE)$/.test(root.tagName || '')) fix(root);
    root.querySelectorAll('img[src],video[src],audio[src],source[src]').forEach(fix);
  }

  /* An expired signed link: fetch a fresh one once per 20 s per element and keep the playback position. */
  D.addEventListener('error', function (e) {
    var el = e.target; if (!on || !el || !el.getAttribute) return;
    var p = el.getAttribute('data-vn-pm'); if (!p) return;
    var now = Date.now(); if (now - (lastRetry.get(el) || 0) < 20000) return; lastRetry.set(el, now);
    var pos = el.currentTime || 0;
    signed(p, true).then(function (u) { if (!u) return; el.setAttribute('src', u); if (pos && el.load) { el.addEventListener('loadedmetadata', function once() { try { el.currentTime = pos; } catch (_) {} el.removeEventListener('loadedmetadata', once); }); } });
  }, true);

  async function start() {
    if (started) return; started = true;
    on = await flagOn(); if (!on) return;
    scan(D.body || D.documentElement);
    new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        if (m.type === 'attributes') fix(m.target);
        else m.addedNodes.forEach(function (n) { if (n.nodeType === 1) scan(n); });
      });
    }).observe(D.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();

  /* For code that needs a link itself (downloads, share): resolves to a signed link, or the original while media is public. */
  async function url(u) {
    var p = pathOf(u); if (!p) return u;
    if (!started) await start(); if (!on) return u;
    return (await signed(p)) || u;
  }
  /* v64: code that reads media itself (downloads, audio analysis) and CSS backgrounds go through signed links while Private media is on. */
  async function fetchBlob(u, init) {
    var r = await fetch(await url(u), init || {});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.blob();
  }
  async function bg(el, u) {
    if (!el || !u) return;
    var v = await url(u);
    el.style.backgroundImage = 'url(' + JSON.stringify(String(v)) + ')';
  }
  W.VNMedia = { url: url, pathOf: pathOf, enabled: function () { return on; }, fetchBlob: fetchBlob, bg: bg };
})();
