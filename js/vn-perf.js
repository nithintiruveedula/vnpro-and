/* =========================================================
   VNmessenger v14 — performance helpers.  Loaded BEFORE every other
   script so the fix applies to all of them.

   Several modules watch the whole page (document.body, subtree) and
   re-run their work on every single DOM change. When the chat list
   or a message list updates, that work ran many times in a row.
   Here those "watch everything" observers are coalesced: records are
   collected and the callback runs once, ~150 ms after the changes
   settle. Observers that watch one small element are untouched.
========================================================= */
(function () {
  'use strict';
  var Native = window.MutationObserver;
  if (!Native || Native.__vnPerf) return;
  /* v95: while a list is being scrolled, whole-page scans (a11y labels, row decorators, chat-pack scans...) wait until the scroll
     settles (at most 1.5 s), so every frame goes to scrolling. window.__vnScrolling() is true within 200 ms of the last scroll event. */
  var scrollAt = 0, tnow = function () { return window.performance && performance.now ? performance.now() : Date.now(); };
  try { addEventListener('scroll', function () { scrollAt = tnow(); }, { capture: true, passive: true }); } catch (e) {}
  /* v126: typing counts as "busy" too, so whole-page scans never run between keystrokes (keyboard lag / freezes) */
  var typeAt = 0;
  try { ['input', 'keydown', 'compositionupdate'].forEach(function (ev) { addEventListener(ev, function () { typeAt = tnow(); }, { capture: true, passive: true }); }); } catch (e) {}
  window.__vnScrolling = function () { var n = tnow(); return (scrollAt > 0 && n - scrollAt < 200) || (typeAt > 0 && n - typeAt < 450); };

  function Wrapped(cb) {
    var heavy = false, pending = [], timer = 0, self;
    var native = new Native(function (records, obs) {
      if (!heavy) { return cb.call(self, records, self); }
      for (var i = 0; i < records.length; i++) pending.push(records[i]);
      if (pending.length > 400) pending = pending.slice(-400);
      if (timer) return;
      var since = tnow();
      timer = setTimeout(function fire() {
        if (window.__vnScrolling() && tnow() - since < 1500) { timer = setTimeout(fire, 160); return; }   /* v95: wait for the scroll to settle */
        timer = 0;
        var batch = pending; pending = [];
        if (document.hidden) { /* nobody is looking: run once when visible again */
          var again = function () { document.removeEventListener('visibilitychange', again); try { cb.call(self, batch, self); } catch (e) { console.error(e); } };
          document.addEventListener('visibilitychange', again);
          return;
        }
        try { cb.call(self, batch, self); } catch (e) { console.error(e); }
      }, 150);
    });
    self = {
      observe: function (target, opts) {
        if ((target === document.body || target === document.documentElement) && opts && opts.subtree && opts.childList) heavy = true;
        return native.observe(target, opts);
      },
      disconnect: function () { clearTimeout(timer); timer = 0; pending = []; return native.disconnect(); },
      takeRecords: function () { var r = pending.concat(native.takeRecords()); pending = []; return r; }
    };
    return self;
  }
  Wrapped.prototype = Native.prototype;
  Wrapped.__vnPerf = true;
  window.MutationObserver = Wrapped;
})();

/* =========================================================
   v75 pass 1B (plan75 X1, X2) — VN.safeUrl and VN.wipeLocal.
   safeUrl: every URL that came from another person (story link, attachment, avatar, media) goes through this before it reaches
   href / window.open / location. Only absolute http(s) URLs pass; anything else returns ''.
   wipeLocal: logging out (or a different person signing in on the same phone) removes the previous account's data from this device.
   Kept: theme, font, language, and the "wipe on logout" switch itself. IndexedDB: message backup + client cache.
   The local music library (IndexedDB 'vnmusic') is the person's own files, not account data, so it stays.
========================================================= */
(function () {
  'use strict';
  const W = window; const VN = W.VN = W.VN || {};
  VN.safeUrl = function (u) {
    if (typeof u !== 'string') return '';
    const s = u.trim(); if (!s || s.length > 2048) return '';
    if (/[\u0000-\u001f\u007f]/.test(s) || /^[\s\u0000-\u001f]*[a-z][a-z0-9+.-]*:/i.test(s) === false) return '';
    let x; try { x = new URL(s); } catch (_) { return ''; }
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : '';
  };
  const KEEP_SUB = ['theme', 'font', 'lang'], KEEP_KEYS = ['vn_wipe_on_logout'], KEEP_PREF_META = ['vnm_prefs_mt', 'vnm_prefs_dirty', 'vnm_prefs_sig', 'vnm_prefs_who', 'vnm_prefs_out', 'vnm_prefs_off'], DBS = ['vnm_backup', 'vnm-client-cache'];
  const delDb = n => new Promise(res => { let done = false; const fin = () => { if (!done) { done = true; res(); } }; try { const r = W.indexedDB.deleteDatabase(n); r.onsuccess = r.onerror = r.onblocked = fin; setTimeout(fin, 1500); } catch (_) { fin(); } });
  VN.wipeLocal = async function (o) {
    o = o || {}; const keepPrefix = o.keepPrefix || [];
    W.__vnWiping = true;                                   // v99: the settings sync must not read this wipe as "the person deleted every setting"
    try {
      const ls = W.localStorage, rm = [];
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i); if (k == null) continue; const lk = k.toLowerCase();
        if (KEEP_KEYS.includes(k) || KEEP_PREF_META.includes(k) || KEEP_SUB.some(x => lk.includes(x)) || keepPrefix.some(p => k.startsWith(p))) continue;
        rm.push(k);
      }
      rm.forEach(k => { try { ls.removeItem(k); } catch (_) {} });
    } catch (_) {}
    try { if (!(o.keepPrefix && o.keepPrefix.length)) W.sessionStorage.clear(); } catch (_) {}
    try { await Promise.all(DBS.map(delDb)); } catch (_) {}
    W.__vnWiping = false;
    try { W.VNSync && W.VNSync.pruneMeta && W.VNSync.pruneMeta(); } catch (_) {}
  };
  /* call once per sign-in, BEFORE the new account's own data is stored */
  VN.noteUser = async function (uid) {
    try {
      uid = String(uid || ''); if (!uid) return;
      const prev = W.localStorage.getItem('vnm_last_uid');
      if (prev && prev !== uid) await VN.wipeLocal({ keepPrefix: ['sb-'] });
      W.localStorage.setItem('vnm_last_uid', uid);
    } catch (_) {}
  };
})();

/* =========================================================
   v75 pass 3 (plan75 P3) — VN.when(pred, cb, {max, onTimeout}): ONE shared 250 ms ticker for every "wait until X exists" check,
   instead of one setInterval per file. Runs cb once when pred() is truthy (at once if it already is), gives up after max ms
   (default 60 s), and stops the ticker when nobody is waiting. Returns a cancel function.
========================================================= */
(function () {
  'use strict';
  const W = window; const VN = W.VN = W.VN || {};
  const list = []; let tick = null;
  const nowMs = () => (W.performance && W.performance.now ? W.performance.now() : Date.now());
  function run() {
    for (let i = list.length - 1; i >= 0; i--) {
      const w = list[i]; let hit = false;
      try { hit = !!w.pred(); } catch (_) { hit = false; }
      if (hit) { list.splice(i, 1); try { w.cb(); } catch (e) { try { console.warn('[VN.when]', e); } catch (_) {} } }
      else if (nowMs() - w.t0 > w.max) { list.splice(i, 1); try { w.onTimeout && w.onTimeout(); } catch (_) {} }
    }
    if (!list.length && tick) { W.clearInterval(tick); tick = null; }
  }
  VN.when = function (pred, cb, o) {
    o = o || {};
    try { if (pred()) { cb(); return function () {}; } } catch (_) {}
    const w = { pred, cb, max: o.max || 60000, onTimeout: o.onTimeout, t0: nowMs() };
    list.push(w); if (!tick) tick = W.setInterval(run, 250);
    return function () { const i = list.indexOf(w); if (i >= 0) list.splice(i, 1); };
  };
})();

/* =========================================================
   v75 pass 6 (plan75 P5) — VNPerf.observers(): counts live MutationObservers by the file that created them (stack line),
   so the busiest ones can be found from the console. Only observers created after this file loads are counted.
========================================================= */
(function () {
  'use strict';
  const W = window; if (!W.MutationObserver || W.VNPerf && W.VNPerf.observers) return;
  const Native = W.MutationObserver, live = new Map();
  function where() { try { const m = String(new Error().stack).split('\n').slice(3).join(' ').match(/([\w.-]+\.js):\d+/); return m ? m[1] : 'unknown'; } catch (_) { return 'unknown'; } }
  function Counted(cb) {
    const o = new Native(cb), src = where(), obs = o.observe.bind(o), dis = o.disconnect.bind(o);
    let on = false;
    o.observe = function () { if (!on) { on = true; live.set(o, src); } return obs.apply(null, arguments); };
    o.disconnect = function () { on = false; live.delete(o); return dis(); };
    return o;
  }
  Counted.prototype = Native.prototype;
  W.MutationObserver = Counted;
  W.VNPerf = W.VNPerf || {};
  W.VNPerf.observers = function () { const by = {}; live.forEach(s => { by[s] = (by[s] || 0) + 1; }); return { total: live.size, byFile: by }; };
})();

/* =========================================================
   v75 pass 6 (plan75 P5) — VN.onBodyChange(fn): ONE shared MutationObserver on document.body (childList + subtree) for every
   "something was added somewhere, check again" watcher that does not need the mutation records. Callbacks run together at most once
   per animation frame. Returns an unsubscribe function.
========================================================= */
(function () {
  'use strict';
  const W = window, VN = W.VN = W.VN || {}; const fns = []; let mo = null, queued = false;
  let since = 0;
  function flush() {
    if (W.__vnScrolling && W.__vnScrolling() && (W.performance.now() - since) < 1500) { W.setTimeout(flush, 160); return; }   /* v95: not while scrolling */
    queued = false; fns.slice().forEach(f => { try { f(); } catch (e) { try { console.warn('[VN.onBodyChange]', e); } catch (_) {} } });
  }
  function schedule() { if (queued) return; queued = true; since = W.performance.now(); (W.requestAnimationFrame || W.setTimeout)(flush); }
  VN.onBodyChange = function (fn) {
    fns.push(fn);
    if (!mo && W.MutationObserver && document.body) { mo = new W.MutationObserver(schedule); mo.observe(document.body, { childList: true, subtree: true }); }
    return function () { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); };
  };
})();

/* =========================================================
   plan75 F13 — VNPerf.timers(): live setInterval calls counted by the file that created them (diagnostics page).
   Only intervals created after this file loads are counted. Behaviour of setInterval is unchanged.
========================================================= */
(function () {
  'use strict';
  const W = window; if (W.VNPerf && W.VNPerf.timers) return;
  const nativeSet = W.setInterval, nativeClear = W.clearInterval, live = new Map();
  function where() { try { const m = String(new Error().stack).split('\n').slice(3).join(' ').match(/([\w.-]+\.js):\d+/); return m ? m[1] : 'unknown'; } catch (_) { return 'unknown'; } }
  W.setInterval = function (fn, ms) { const id = nativeSet.apply(W, arguments); try { live.set(id, { f: where(), ms: Number(ms) || 0 }); } catch (_) {} return id; };
  W.clearInterval = function (id) { try { live.delete(id); } catch (_) {} return nativeClear.call(W, id); };
  W.VNPerf = W.VNPerf || {};
  W.VNPerf.timers = function () { const by = {}; live.forEach(v => { by[v.f] = (by[v.f] || 0) + 1; }); return { total: live.size, byFile: by }; };
})();

/* =========================================================
   v76 (plan75 4C-16) - VNMeter: counts what THIS device used today (database requests, realtime messages, AI calls, megabytes).
   fetch and WebSocket are wrapped once, here, because supabase-js keeps the fetch it sees when app.js creates the client.
   A few integers in memory; saved to localStorage when the page is hidden (no timer); reset at local midnight.
   Bytes come from the Content-Length header only (nothing is read or cloned), so the megabyte figure is a lower bound.
========================================================= */
(function () {
  'use strict';
  if (window.VNMeter) return;
  try { new Date(0); localStorage.length; } catch (_) { return; }
  var KEY = 'vn_meter', M = { day: '', db: 0, rt: 0, ai: 0, bytes: 0, media: 0, warned: {} }, nextMid = 0, dirty = false;
  var DEF = { db: 3000, rt: 5000, mb: 100, ai: 60 };
  var now = function () { try { return window.VNMeter && VNMeter.__now ? VNMeter.__now() : Date.now(); } catch (_) { return Date.now(); } };
  function dayKey(t) { var d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function roll() {
    var t = now(); if (t < nextMid && M.day) return;
    var k = dayKey(t); var d = new Date(t); nextMid = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    if (M.day !== k) { M = { day: k, db: 0, rt: 0, ai: 0, bytes: 0, media: 0, warned: {} }; dirty = true; }
  }
  try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && typeof s === 'object' && s.day) { M = { day: String(s.day), db: +s.db || 0, rt: +s.rt || 0, ai: +s.ai || 0, bytes: +s.bytes || 0, media: +s.media || 0, warned: s.warned && typeof s.warned === 'object' ? s.warned : {} }; } } catch (_) {}
  function save() { if (!dirty) return; dirty = false; try { localStorage.setItem(KEY, JSON.stringify(M)); } catch (_) {} }
  function limits() {
    var o = Object.assign({}, DEF);
    try { var c = JSON.parse(localStorage.getItem('vncfg54') || '{}'), L = c && c.limits;
      if (L && typeof L === 'object') { [['db', 'meter_db'], ['rt', 'meter_rt'], ['mb', 'meter_mb'], ['ai', 'meter_ai']].forEach(function (p) { var v = Number(L[p[1]]); if (isFinite(v) && v > 0) o[p[0]] = v; }); } } catch (_) {}
    return o;
  }
  function pct(kind) { var L = limits(), used = kind === 'mb' ? M.bytes / 1048576 : M[kind]; return Math.round(used / L[kind] * 100); }
  function check(kind) {
    var p = pct(kind); if (p < 80 || M.warned[kind]) return;
    M.warned[kind] = 1; dirty = true;
    try { document.dispatchEvent(new CustomEvent('vn:meter-warn', { detail: { kind: kind, percent: p } })); } catch (_) {}
  }
  function count(kind, n) { roll(); n = n == null ? 1 : n; if (kind === 'bytes') { M.bytes += n; check('mb'); } else { M[kind] += n; check(kind); } dirty = true; }
  function classify(url) {
    url = String(url || '');
    if (url.indexOf('/functions/v1/') > -1) return url.indexOf('vnstudy-ai') > -1 ? 'ai' : 'db';
    if (url.indexOf('/rest/v1/') > -1 || url.indexOf('/auth/v1/') > -1 || url.indexOf('/rpc/') > -1) return 'db';
    return '';
  }
  var NF = window.fetch;
  if (typeof NF === 'function' && !NF.__vnMeter) {
    var wf = function (input, init) {
      var url = ''; try { url = typeof input === 'string' ? input : (input && input.url) || String(input); } catch (_) {}
      var kind = ''; try { kind = classify(url); if (kind) count(kind); } catch (_) {}
      var pr = NF.apply(this, arguments);
      try { pr.then(function (r) { try { var n = +(r && r.headers && r.headers.get('content-length')) || 0; if (n) { count('bytes', n); if (url.indexOf('/storage/v1/') > -1) { M.media += n; } } } catch (_) {} }, function () {}); } catch (_) {}
      return pr;
    };
    wf.__vnMeter = true; window.fetch = wf;
  }
  var NW = window.WebSocket;
  if (typeof NW === 'function' && !NW.__vnMeter) {
    var WS = function (url, protocols) {
      var ws = protocols === undefined ? new NW(url) : new NW(url, protocols);
      try { if (/\/realtime\//.test(String(url))) ws.addEventListener('message', function () { count('rt'); }); } catch (_) {}
      return ws;
    };
    WS.prototype = NW.prototype; ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(function (k) { try { WS[k] = NW[k]; } catch (_) {} }); WS.__vnMeter = true; window.WebSocket = WS;
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });
  window.addEventListener('pagehide', save);
  window.VNMeter = {
    count: count, limits: limits, save: save, classify: classify,
    snapshot: function () { roll(); var L = limits(); return { day: M.day, db: M.db, rt: M.rt, ai: M.ai, mb: Math.round(M.bytes / 104857.6) / 10, mediaMb: Math.round(M.media / 104857.6) / 10, limits: L, percent: { db: pct('db'), rt: pct('rt'), mb: pct('mb'), ai: pct('ai') } }; },
    reset: function () { M = { day: '', db: 0, rt: 0, ai: 0, bytes: 0, media: 0, warned: {} }; nextMid = 0; roll(); dirty = true; save(); }
  };
  roll();
})();
