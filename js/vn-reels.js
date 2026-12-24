/* =========================================================
   VNmessenger v127 — Reels (YouTube Shorts feed)
   Local-first: watch history, interests and settings live in this phone's IndexedDB / localStorage (one namespace per account).
   No server table, no analytics. Videos come from the project's reels-feed function (js/vn-reels-feed.js: YouTube by #hashtag, creators you like,
   what is happening around you), data/reels.json and links you add in the app. Ranking v2: hashtags with rarity weighting, neighbour tags,
   context (festival / weather / time of day via VNContext), area (only when location is on), duration fit, exploration bonus.
   Parts: Store (IndexedDB) · Engine (ranking + fresh sessions) · Player (one reused YouTube iframe) · Gestures · Share · Together bridge.
   Opens from the VNHub "Reels" tile or VNReels.open().
========================================================= */
(function () {
  'use strict';
  if (window.VNReels) return;
  var W = window, D = document;
  var $ = function (id) { return D.getElementById(id); };
  var DAY = 864e5, SESSION_KEEP = 20 * 60e3, HISTORY_DAYS = 30, SCHEMA = 1;
  function me() { try { return typeof currentProfile !== 'undefined' ? currentProfile : null; } catch (_) { return null; } }
  function uid() { var p = me(); return (p && p.id) || 'guest'; }
  function toast(m, t) { try { if (typeof showToast === 'function') showToast(m, t); } catch (_) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function el(tag, cls, html) { var e = D.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  var now = function () { return Date.now(); };
  var R = W.VNReelRec;   /* v129: the suggestion engine (js/vn-reel-rec.js) */
  var QUEUE_AHEAD = 5, RELATED_GAP = 15e3, lastRelated = 0, lastLiked = null;

  /* ---------------- Settings (localStorage, per account) ---------------- */
  var SET_DEF = { autoplay: true, sound: true, dataSaver: false, quality: 'auto', online: true, langs: [] };
  function loadSettings() { try { return Object.assign({}, SET_DEF, JSON.parse(localStorage.getItem('vnreels_set_' + uid()) || '{}')); } catch (_) { return Object.assign({}, SET_DEF); } }
  function saveSettings() { try { localStorage.setItem('vnreels_set_' + uid(), JSON.stringify(cfg)); } catch (_) {} }
  var cfg = Object.assign({}, SET_DEF);

  /* ---------------- Store: IndexedDB with in-memory fallback ---------------- */
  var STORES = ['catalog', 'history', 'kv', 'saved', 'hidden'];
  var Store = (function () {
    var db = null, mem = {}, usingMem = false, name = '';
    STORES.forEach(function (s) { mem[s] = new Map(); });
    function open() {
      name = 'vnreels_' + uid();
      return new Promise(function (res) {
        if (!W.indexedDB) { usingMem = true; return res(); }
        var rq; try { rq = indexedDB.open(name, SCHEMA); } catch (_) { usingMem = true; return res(); }
        rq.onupgradeneeded = function () { var d = rq.result; STORES.forEach(function (s) { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); }); };
        rq.onsuccess = function () { db = rq.result; db.onversionchange = function () { db.close(); db = null; }; res(); };
        rq.onerror = rq.onblocked = function () { usingMem = true; res(); };
      });
    }
    function tx(store, mode, fn) {
      return new Promise(function (res) {
        if (!db) return res(fn(null));
        try { var t = db.transaction(store, mode), s = t.objectStore(store), out = fn(s); t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); }; t.onerror = t.onabort = function () { res(undefined); }; }
        catch (_) { res(undefined); }
      });
    }
    return {
      open: open,
      close: function () { try { if (db) db.close(); } catch (_) {} db = null; },
      get: function (s, k) { if (!db) return Promise.resolve(mem[s].get(k)); return new Promise(function (res) { try { var r = db.transaction(s).objectStore(s).get(k); r.onsuccess = function () { res(r.result); }; r.onerror = function () { res(undefined); }; } catch (_) { res(undefined); } }); },
      all: function (s) { if (!db) return Promise.resolve(Array.from(mem[s].values())); return new Promise(function (res) { try { var r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = function () { res(r.result || []); }; r.onerror = function () { res([]); }; } catch (_) { res([]); } }); },
      put: function (s, k, v) { mem[s].set(k, v); if (!db) return Promise.resolve(); return tx(s, 'readwrite', function (st) { return st && st.put(v, k); }); },
      putMany: function (s, ents) { ents.forEach(function (e) { mem[s].set(e[0], e[1]); }); if (!db || !ents.length) return Promise.resolve(); return new Promise(function (res) { try { var t = db.transaction(s, 'readwrite'), st = t.objectStore(s); ents.forEach(function (e) { st.put(e[1], e[0]); }); t.oncomplete = t.onerror = t.onabort = function () { res(); }; } catch (_) { res(); } }); },
      del: function (s, k) { mem[s].delete(k); if (!db) return Promise.resolve(); return tx(s, 'readwrite', function (st) { return st && st.delete(k); }); },
      clear: function (s) { mem[s].clear(); if (!db) return Promise.resolve(); return tx(s, 'readwrite', function (st) { return st && st.clear(); }); }
    };
  })();

  /* ---------------- Catalogue ---------------- */
  var YTID = /^[\w-]{11}$/;
  function parseLink(u) {
    try {
      var x = new URL(String(u).trim()), h = x.hostname.replace(/^www\.|^m\./, ''), id = null, m;
      if (h === 'youtu.be') id = x.pathname.slice(1, 12);
      else if (/(^|\.)youtube\.com$/.test(h)) { if ((m = /^\/(shorts|embed|live|v)\/([\w-]{11})/.exec(x.pathname))) id = m[2]; else id = x.searchParams.get('v'); }
      return id && YTID.test(id) ? id : null;
    } catch (_) { return null; }
  }
  var catalog = new Map();
  function norm(t) { return String(t || '').toLowerCase().replace(/^#/, '').trim().slice(0, 24); }
  function addCatalogItem(it) {
    if (!it || !YTID.test(it.id || '')) return false;
    var tags = (it.tags || []).map(norm).filter(Boolean).slice(0, 8);
    catalog.set(it.id, { id: it.id, title: String(it.title || 'Short').slice(0, 140), creator: String(it.creator || 'Unknown').slice(0, 60), cid: /^UC[\w-]{22}$/.test(it.cid || '') ? it.cid : '', tags: tags.length ? tags : ['general'],
      addedAt: it.addedAt || 0, pub: +it.pub || 0, dur: +it.dur || 0, src: String(it.src || '').slice(0, 12), why: String(it.why || '').slice(0, 60), loc: String(it.loc || '').slice(0, 24), rem: it.rem ? 1 : 0, lang: LCn(it.lang), topic: String(it.topic || '').slice(0, 24), views: +it.views || 0, likes: +it.likes || 0 });
    dfDirty = relDirty = true; return true;
  }
  async function loadCatalog() {
    catalog.clear(); dfDirty = relDirty = true;
    try { var r = await fetch('data/reels.json', { cache: 'no-cache' }); if (r.ok) { var a = await r.json(); (Array.isArray(a) ? a : a.items || []).forEach(addCatalogItem); } } catch (_) {}
    var cut = now() - 21 * DAY;   /* Shorts fetched online expire after 3 weeks unless liked or saved; ones you added yourself stay */
    (await Store.all('catalog')).forEach(function (it) {
      if (it && it.rem && it.addedAt && it.addedAt < cut && !saved.has(it.id) && !((history.get(it.id) || {}).liked)) { Store.del('catalog', it.id); return; }
      addCatalogItem(it);
    });
  }
  async function oembed(id) {
    try {
      var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 4500);
      var r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/shorts/' + id), { signal: ctl.signal }); clearTimeout(t);
      if (!r.ok) return null; var j = await r.json(); return { title: j.title, creator: j.author_name };
    } catch (_) { return null; }
  }
  async function addLinks(text, tagText) {
    var tags = String(tagText || '').split(/[,\s]+/).map(norm).filter(Boolean);
    var ids = Array.from(new Set(String(text || '').split(/\s+/).map(parseLink).filter(Boolean)));
    var added = 0, skipped = 0;
    for (var i = 0; i < ids.length; i++) {
      if (catalog.has(ids[i])) { skipped++; continue; }
      var meta = (await oembed(ids[i])) || {};
      var it = { id: ids[i], title: meta.title, creator: meta.creator, tags: tags, addedAt: now() };
      if (addCatalogItem(it)) { await Store.put('catalog', ids[i], it); added++; }
    }
    return { added: added, skipped: skipped, bad: String(text || '').split(/\s+/).filter(Boolean).length - ids.length - 0 };
  }

  /* ---------------- Engine ---------------- */
  function freshProfile() { return Object.assign({ v: SCHEMA, interests: {}, creators: {}, negTags: {}, negCreators: {}, imp: {}, dur: {}, updated: 0, onb: 0 }, R.emptyProfile()); }
  function fixProfile(p) { p.imp = p.imp || {}; p.dur = p.dur || {}; p.interests = p.interests || {}; p.creators = p.creators || {}; p.negTags = p.negTags || {}; p.negCreators = p.negCreators || {}; return R.fix(p); }
  var profile = freshProfile();
  var history = new Map();      /* id -> {id, lastShown, shown, watchMs, completed, replays, liked, shared, skips} */
  var hidden = new Set(), saved = new Set(), follows = new Set(), followCid = {}, followFetchAt = 0;
  function rng(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function newSeed() { try { return crypto.getRandomValues(new Uint32Array(1))[0]; } catch (_) { return (Math.random() * 4294967296) >>> 0; } }
  function shuffle(a, r) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function decayProfile() {
    try { R.decay(profile, now()); } catch (_) {}
    var dt = (now() - (profile.updated || now())) / DAY; if (dt <= 0) return; var k = Math.pow(0.5, dt / 21);
    ['interests', 'creators', 'negTags', 'negCreators', 'imp', 'dur'].forEach(function (m) { Object.keys(profile[m] || {}).forEach(function (key) { profile[m][key] *= k; if (Math.abs(profile[m][key]) < 0.02) delete profile[m][key]; }); });
  }
  function bump(map, key, d) { map[key] = Math.max(-1, Math.min(3, (map[key] || 0) + d)); }
  function durBucket(s) { return !s ? -1 : s <= 15 ? 0 : s <= 30 ? 1 : s <= 45 ? 2 : s <= 60 ? 3 : 4; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  /* v129: every signal goes through VNReelRec (like +1, share +3, not-interested -3, fast skip -0.5, watch fraction, replay +0.5) */
  function sig(v, kind, x) {
    if (!v) return; R.signal(profile, v, kind, x); try { if (W.VNTaste) VNTaste.reel(v, kind, x); } catch (_) {}
    var b = durBucket(v.dur); if (b >= 0 && (kind === 'like' || kind === 'share' || kind === 'watch')) bump(profile.dur, b, kind === 'watch' ? 0.1 * (x || 0) : 0.3);
    profile.updated = now(); relDirty = true; saveProfileSoon();
  }
  var saveT = 0;
  function saveProfileSoon() { clearTimeout(saveT); saveT = setTimeout(function () { Store.put('kv', 'profile', profile); }, 400); }
  function topTagsNow(n) { return Object.keys(profile.tag).filter(function (t) { return profile.tag[t] > 0.2 && t !== 'general'; }).sort(function (a, b) { return profile.tag[b] - profile.tag[a]; }).slice(0, n || 8); }

  /* ---- ranking v2 ---- */
  var df = {}, nDocs = 1, rel = {}, relDirty = true, dfDirty = true, ctxMap = {}, curLoc = '';
  function buildRel() {   /* neighbour tags: a tag that appears next to a liked tag gets a little of its credit (hashtag co-occurrence) */
    rel = {}; var pos = {}, any = false;
    Object.keys(profile.interests).forEach(function (t) { if (profile.interests[t] > 0.3) { pos[t] = profile.interests[t]; any = true; } });
    if (!any) return;
    catalog.forEach(function (v) {
      var hit = 0, i, t; for (i = 0; i < v.tags.length; i++) { t = v.tags[i]; if (pos[t] > hit) hit = pos[t]; }
      if (!hit) return;
      for (i = 0; i < v.tags.length; i++) { t = v.tags[i]; if (!pos[t]) rel[t] = Math.min(0.5, (rel[t] || 0) + 0.1 * hit); }
    });
  }
  function prepare() {
    if (dfDirty) { df = {}; nDocs = 0; catalog.forEach(function (v) { nDocs++; for (var i = 0; i < v.tags.length; i++) df[v.tags[i]] = (df[v.tags[i]] || 0) + 1; }); dfDirty = false; }
    if (relDirty) { buildRel(); relDirty = false; }
  }
  function idf(t) { return Math.log(2 + nDocs / (1 + (df[t] || 0))); }   /* a rare hashtag says more about taste than #funny */
  function readContext() {
    ctxMap = {}; curLoc = '';
    return;   /* v135: date / festival / weather / location based Reels were removed - the feed follows taste and language only */
    try {
      var C = W.VNContext; if (!C) return;
      C.hints().forEach(function (h) { var t = norm(h.topic); if (t) ctxMap[t] = Math.max(ctxMap[t] || 0, Math.min(1, h.w + 0.2)); });
      var pl = C.locationOn() ? C.place() : null; if (pl && pl.city) curLoc = norm(pl.city); else if (pl && pl.state) curLoc = norm(pl.state);
    } catch (_) {}
  }
  function interestOf(v) {
    var s = 0, w = 0; for (var i = 0; i < v.tags.length; i++) { var t = v.tags[i], k = idf(t); s += ((profile.interests[t] || 0) - (profile.negTags[t] || 0) + (rel[t] || 0)) * k; w += k; }
    return w ? s / w : 0;
  }
  function ctxScore(v) {
    var s = 0; for (var i = 0; i < v.tags.length; i++) { var w = ctxMap[v.tags[i]]; if (w > s) s = w; }
    if (curLoc && v.loc && v.loc === curLoc && s < 0.9) s = 0.9; return s;
  }
  function score(v, r) {
    var h = history.get(v.id) || {}, interest = clamp(interestOf(v), -1, 1.5), cr = clamp((profile.creators[v.creator] || 0) - (profile.negCreators[v.creator] || 0), -1, 1.5);
    var fresh = h.lastShown ? Math.min(1, (now() - h.lastShown) / (HISTORY_DAYS * DAY)) : 1;
    var comp = h.shown ? Math.min(1, (h.watchMs || 0) / Math.max(1, h.shown) / 25000) : 0.4;
    var born = v.pub || v.addedAt, recent = born ? Math.max(0, 1 - (now() - born) / ((v.pub ? 14 : 7) * DAY)) : 0;
    var b = durBucket(v.dur), dur = b >= 0 ? clamp(profile.dur[b] || 0, -0.5, 1) : 0, ex = 0, i;
    for (i = 0; i < v.tags.length; i++) ex += 1 / Math.sqrt(1 + (profile.imp[v.tags[i]] || 0)); ex /= v.tags.length;   /* tags we have shown little of get a small exploration bonus */
    return 0.38 * interest + 0.12 * cr + 0.14 * ctxScore(v) + 0.05 * dur + 0.08 * recent + 0.06 * ex + 0.06 * fresh + 0.2 * comp * (interest > 0 ? 1 : 0.4) + 0.22 * r();
  }
  function canonicalTag(v) { return v.tags[0]; }
  function diversify(list) {
    var out = [], rest = list.slice(), guard = 0;
    while (rest.length && guard++ < 5000) {
      var picked = -1;
      for (var i = 0; i < rest.length; i++) {
        var v = rest[i], last = out[out.length - 1], win = out.slice(-9);
        if (last && last.creator === v.creator) continue;
        if (win.filter(function (x) { return x.creator === v.creator; }).length >= 2) continue;
        var t3 = out.slice(-3); if (t3.length === 3 && t3.every(function (x) { return canonicalTag(x) === canonicalTag(v); })) continue;
        picked = i; break;
      }
      if (picked < 0) picked = 0;         /* tiny catalogue: relax the rules instead of stalling */
      out.push(rest.splice(picked, 1)[0]);
    }
    return out;
  }
  function buildFeed(seed, mode, opts) {
    if (mode === 'nearby') mode = 'for-you';
    prepare(); readContext();
    var r = rng(seed), all = [];
    catalog.forEach(function (v) { if (!hidden.has(v.id) && !profile.blocked[v.creator] && (mode === 'saved' || langOK(v))) all.push(v); });
    if (mode === 'following') return followingFeed(all);
    if (mode === 'saved') all = all.filter(function (v) { return saved.has(v.id); });
    if (mode === 'music') { var of = W.VNReelsFeed && VNReelsFeed.isOfficial; all = all.filter(function (v) { return v.src === 'music' && of && of(v.creator); }); }
    if (mode !== 'for-you') return diversify(shuffle(all, r));
    var cut = now() - HISTORY_DAYS * DAY, pool = [], inPool = {};
    all.forEach(function (v) { var h = history.get(v.id); if (!(h && h.lastShown > cut)) { pool.push(v); inPool[v.id] = 1; } });
    if (pool.length < Math.min(15, all.length)) {                 /* not enough unseen: bring back the least recently shown first */
      var rest = all.filter(function (v) { return !inPool[v.id]; }).sort(function (a, b) { return ((history.get(a.id) || {}).lastShown || 0) - ((history.get(b.id) || {}).lastShown || 0); });
      pool = pool.concat(rest.slice(0, Math.max(0, Math.min(15, all.length) - pool.length)));
      if (pool.length < all.length && pool.length < 15) pool = pool.concat(rest);
    }
    /* v129: ranking = VNReelRec (personal .50 + popularity .15 + freshness .10 + Thompson(topic) .20 + random .05, then MMR against the last 5 and the queue) */
    var recent = []; for (var q = Math.max(0, sess.idx - 4); q <= sess.idx && q < sess.queue.length; q++) { var rv = catalog.get(sess.queue[q]); if (rv) recent.push(rv); }
    var ahead = []; for (q = sess.idx + 1; q < Math.min(sess.queue.length, sess.idx + 1 + QUEUE_AHEAD); q++) { var av = catalog.get(sess.queue[q]); if (av) ahead.push(av); }
    var picked = R.rank(pool, profile, { rng: r, n: 60, now: now(), recent: recent, queue: opts && opts.noQueue ? [] : ahead, follows: follows, exclude: opts && opts.exclude, cold: profile.n < 3 && !follows.size,
      boost: function (v) { return 0.08 * ctxScore(v); } });
    picked = injectFollowed(picked, pool, r);
    return picked;
  }

  /* ---------------- v134: Following tab = the newest Shorts of every channel you follow ----------------
     follows (names) + followCid (name -> channel id) are saved together. The tab asks each followed channel for its own Shorts
     (uploads playlist, 1 quota unit, or public RSS, 0 units; both cached 15 min), then shows them newest first, one channel at a time
     in turn so a busy channel cannot bury the others. Unseen first, seen ones after. Never a search. */
  function followCidSet() { var o = {}; Object.keys(followCid).forEach(function (n) { if (follows.has(n) && followCid[n]) o[followCid[n]] = 1; }); return o; }
  function learnFollowCids() {
    var need = false; follows.forEach(function (n) { if (!followCid[n]) need = true; }); if (!need) return;
    catalog.forEach(function (v) { if (v.cid && follows.has(v.creator) && !followCid[v.creator]) followCid[v.creator] = v.cid; });
  }
  function ytLinked() { try { return !!(W.VNYouTube && VNYouTube.state().linked && localStorage.getItem('vn_ytl_reels') !== '0'); } catch (_) { return false; } }
  function isFollowedV(v, cs) { return v.src === 'yt' || follows.has(v.creator) || !!(v.cid && (cs || followCidSet())[v.cid]); }
  function saveFollows() { Store.put('kv', 'follows', Array.from(follows)); Store.put('kv', 'followCids', followCid); }
  function followingFeed(all) {
    learnFollowCids(); var cs = followCidSet(), unseen = [], seen = [];
    all.forEach(function (v) { if (!isFollowedV(v, cs)) return; ((history.get(v.id) || {}).lastShown ? seen : unseen).push(v); });
    var byNew = function (a, b) { return (b.pub || 0) - (a.pub || 0) || (b.addedAt || 0) - (a.addedAt || 0); };
    var by = {}; unseen.forEach(function (v) { (by[v.creator] = by[v.creator] || []).push(v); });
    var keys = Object.keys(by); keys.forEach(function (k) { by[k].sort(byNew); });
    keys.sort(function (a, b) { return byNew(by[a][0], by[b][0]); });
    var out = []; for (var round = 0; out.length < unseen.length && round < 200; round++) keys.forEach(function (k) { if (by[k][round]) out.push(by[k][round]); });
    return out.concat(seen.sort(byNew));
  }
  /* returns a promise of how many NEW Shorts were added; at most one pass per 5 minutes unless forced */
  function prepareFollowing(force) {
    learnFollowCids(); var list = []; follows.forEach(function (n) { if (followCid[n]) list.push({ name: n, cid: followCid[n] }); });
    /* v151: channels you subscribe to on your linked YouTube account count as Following too */
    var ytP = Promise.resolve(0); if (ytLinked() && (force || now() - followFetchAt >= 5 * 60e3)) { followFetchAt = now(); try { ytP = Promise.resolve(VNYouTube.feed(true)).then(function (n) { return +n || 0; }, function () { return 0; }); } catch (_) {} }
    if (!list.length || !cfg.online || !W.VNReelsFeed || !VNReelsFeed.configured()) return ytP;
    if (!force && now() - followFetchAt < 5 * 60e3) return ytP;
    followFetchAt = now(); list = list.slice(0, 30); var total = 0, i = 0;
    function worker() { var j = list[i++]; if (!j) return Promise.resolve(); return VNReelsFeed.fillChannel(j.cid, { force: !!force }).then(function (r) { total += ingest(r && r.items); }, function () {}).then(worker); }
    return Promise.all([worker(), worker(), worker(), ytP]).then(function (r) { return total + (r[3] || 0); });
  }
  function followUnseenCount() { var n = 0; try { n = followingFeed(Array.from(catalog.values()).filter(function (v) { return !hidden.has(v.id); })).filter(function (v) { return !(history.get(v.id) || {}).lastShown; }).length; } catch (_) {} return n; }
  function paintFollowDot() { var t = D.querySelector('.vr-tab[data-m="following"]'); if (!t) return; var n = sess.mode === 'following' ? 0 : followUnseenCount(); t.classList.toggle('dot', n > 0); if (n > 0) t.setAttribute('data-n', n > 9 ? '9+' : String(n)); else t.removeAttribute('data-n'); }
  /* new Shorts arrived while the Following tab is open: add them after what is playing (keeps your place) */
  function appendFollowing() {
    if (sess.mode !== 'following') return;
    var have = {}; sess.queue.forEach(function (x) { have[x] = 1; });
    var more = buildFeed(newSeed(), 'following').map(function (v) { return v.id; }).filter(function (x) { return !have[x]; });
    if (!more.length) return; var wasEmpty = !sess.queue.length; sess.queue = sess.queue.concat(more); persistSession();
    if (wasEmpty) { $('vr').classList.remove('empty'); show(0); } else preload(sess.idx);
  }
  function manageFollowing() {
    learnFollowCids(); var names = Array.from(follows).sort();
    var ov = sheet('<div class="vr-grab"></div><h3>Channels you follow</h3>' + (names.length ? '<div class="vr-list">' + names.map(function (n) { return '<button data-a="unf" data-n="' + esc(n) + '"><span>✓</span>@' + esc(n.replace(/\s+/g, '')) + '<em style="margin-left:auto;opacity:.6;font-style:normal">Unfollow</em></button>'; }).join('') + '</div>' : '<p class="vr-p">You are not following anyone yet. Tap Follow on a Short to add its channel here.</p>'), function (a, b) {
      if (a !== 'unf') return; var n = b.dataset.n; follows.delete(n); delete followCid[n]; saveFollows(); b.remove(); toast('Unfollowed @' + n.replace(/\s+/g, '')); if (sess.mode === 'following') { sess.queue = sess.queue.filter(function (id) { var x = catalog.get(id); return x && follows.has(x.creator); }); persistSession(); }
    });
    return ov;
  }
  /* a creator you follow shows up at least once in every 5 Shorts (when they have an unseen one), spread out rather than in a block */
  function injectFollowed(list, pool, r) {
    if (!follows.size || list.length < 5) return list;
    var have = {}; list.forEach(function (v) { have[v.id] = 1; });
    var extra = shuffle(pool.filter(function (v) { return follows.has(v.creator) && !have[v.id]; }), r), out = list.slice();
    var win = 0; for (var k = 0; k < out.length && extra.length; k++) { if (follows.has(out[k].creator)) win = 0; else win++; if (win >= 5) { out.splice(k + 1, 0, extra.shift()); win = 0; } }
    return out;
  }

  /* ---------------- Session ---------------- */
  var sess = { id: '', mode: 'for-you', queue: [], idx: 0, at: 0, seed: 0 };
  async function startSession(mode, force) {
    var saved0 = await Store.get('kv', 'session:' + mode);
    var valid = saved0 && !force && saved0.ls === langSig() && now() - saved0.at < SESSION_KEEP && saved0.queue && saved0.queue.length && saved0.queue.every(function (id) { return catalog.has(id) && (mode === 'saved' || langOK(catalog.get(id))); });
    if (valid) { sess = saved0; sess.mode = mode; return; }
    var seed = newSeed(), q = buildFeed(seed, mode).map(function (v) { return v.id; });
    sess = { id: 's' + now().toString(36), mode: mode, queue: q, idx: 0, at: now(), seed: seed, ls: langSig() };
    persistSession();
  }
  function persistSession() { sess.at = now(); sess.ls = langSig(); Store.put('kv', 'session:' + sess.mode, sess); }

  /* ---------------- Player (one reused iframe) ---------------- */
  var ytReady = null, player = null, curId = '', playing = false, userPaused = false, holdPaused = false, startedAt = 0, playMs = 0, lastTick = 0, tickT = 0, replayed = 0;
  function loadYT() {
    if (ytReady) return ytReady;
    ytReady = new Promise(function (res, rej) {
      if (W.YT && W.YT.Player) return res();
      var prev = W.onYouTubeIframeAPIReady; W.onYouTubeIframeAPIReady = function () { try { prev && prev(); } catch (_) {} res(); };
      if (!D.querySelector('script[src*="youtube.com/iframe_api"]')) { var s = D.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true; s.onerror = rej; D.head.appendChild(s); }
      setTimeout(function () { if (!(W.YT && W.YT.Player)) rej(new Error('yt')); }, 12000);
    });
    ytReady.catch(function () { ytReady = null; });
    return ytReady;
  }
  function makePlayer(id) {
    return loadYT().then(function () {
      return new Promise(function (res) {
        var host = $('vrYt'); host.innerHTML = '<div id="vrYtMount"></div>';
        player = new YT.Player('vrYtMount', {
          videoId: id, width: '100%', height: '100%',
          playerVars: { autoplay: 1, controls: 0, playsinline: 1, rel: 0, modestbranding: 1, fs: 0, disablekb: 1, iv_load_policy: 3, loop: 0, mute: cfg.sound ? 0 : 1, origin: location.origin },
          events: { onReady: function () { res(); }, onStateChange: onState, onError: onErr }
        });
      });
    });
  }
  function onState(e) {
    var s = e.data;
    if (s === 1) { playing = true; lastTick = now(); $('vr').classList.add('is-playing'); $('vr').classList.remove('is-buffering'); tick(true); if (cfg.quality !== 'auto' || cfg.dataSaver) try { player.setPlaybackQuality(cfg.dataSaver ? 'small' : cfg.quality); } catch (_) {} }
    else if (s === 2) { accrue(); playing = false; $('vr').classList.remove('is-playing'); }
    else if (s === 3) $('vr').classList.add('is-buffering');
    else if (s === 0) { accrue(); replayed++; try { player.seekTo(0); player.playVideo(); } catch (_) {} }
  }
  var errCount = 0;
  function onErr() { if (++errCount > 3) { toast('Some Shorts can’t play here — skipping.', 'warning'); errCount = 0; } var v = catalog.get(curId); if (v) { var h = hist(v.id); h.broken = (h.broken || 0) + 1; Store.put('history', v.id, h); if (h.broken >= 2) { hidden.add(v.id); Store.put('hidden', v.id, v.id); } } setTimeout(function () { go(1); }, 350); }
  function accrue() { if (playing && lastTick) { playMs += now() - lastTick; } lastTick = now(); }
  function tick(on) {
    clearTimeout(tickT); if (!on) return;
    tickT = setTimeout(function () {
      if (player && player.getCurrentTime) {
        accrue();
        var d = player.getDuration ? player.getDuration() : 0, t = player.getCurrentTime();
        if (d > 0) $('vrBar').style.transform = 'scaleX(' + Math.min(1, t / d) + ')';
      }
      if (playing) tick(true);
    }, 250);
  }
  function setSound(on) {
    cfg.sound = !!on; saveSettings();
    try { if (player) { on ? player.unMute() : player.mute(); } } catch (_) {}
    var b = $('vrSnd'); if (b) b.classList.toggle('off', !on);
  }
  function hist(id) { var h = history.get(id); if (!h) { h = { id: id, lastShown: 0, shown: 0, watchMs: 0, completed: 0, replays: 0, liked: false, shared: 0, skips: 0 }; history.set(id, h); } return h; }
  /* when we leave a video, turn what happened into a (gentle) learning signal. Merely being shown is NOT a preference. */
  function finishCurrent() {
    var v = catalog.get(curId); if (!v) return; accrue();
    var h = hist(v.id), dur = 0; try { dur = player.getDuration() * 1000; } catch (_) {}
    h.watchMs += playMs; h.replays += replayed;
    var frac = dur > 0 ? Math.min(1.5, playMs / dur) : (playMs < 1800 ? 0 : 0.5);
    if (frac < 0.15) { h.skips++; sig(v, 'skip'); }           /* fast skip (< 15 % watched) */
    else { if (frac >= 0.9) h.completed++; sig(v, 'watch', Math.min(1, frac)); if (replayed) sig(v, 'replay', replayed); }
    Store.put('history', v.id, h);
    playMs = 0; replayed = 0;
  }
  function poster(id) { return 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg'; }
  var preloaded = {};
  function preload(i) {
    if (cfg.dataSaver) return;
    for (var k = 1; k <= 2; k++) { var id = sess.queue[i + k]; if (id && !preloaded[id]) { preloaded[id] = 1; var im = new Image(); im.decoding = 'async'; im.src = poster(id); } }
    var ks = Object.keys(preloaded); if (ks.length > 40) delete preloaded[ks[0]];
  }

  /* ---------------- Supply: new Shorts from the online feed (js/vn-reels-feed.js) ---------------- */
  var supply = { busy: null, last: 0, note: '' }, CAP = 1500;
  var delay = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  /* v129: languages the person picked for Reels (up to 4). Empty = follow the phone's languages. */
  var LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['te', 'తెలుగు'], ['ta', 'தமிழ்'], ['kn', 'ಕನ್ನಡ'], ['ml', 'മലയാളം'], ['bn', 'বাংলা'], ['mr', 'मराठी'], ['gu', 'ગુજરાતી'], ['pa', 'ਪੰਜਾਬੀ'], ['ur', 'اردو'],
    ['es', 'Español'], ['pt', 'Português'], ['fr', 'Français'], ['ar', 'العربية'], ['id', 'Indonesia'], ['ja', '日本語'], ['ko', '한국어'], ['tr', 'Türkçe'], ['ru', 'Русский']];
  function chosenLangs() { try { var l = (typeof cfg === 'object' && cfg && cfg.langs) || []; return l.filter(function (c) { return /^[a-z]{2,3}$/.test(c); }).slice(0, 4); } catch (_) { return []; } }
  /* ---- v144: STRICT Reel languages. Settings: cfg.langs (the picked languages; empty = derived from the app / phone language) + VNX x_reelsLangStrict (default ON).
     Strict = the feed shows ONLY Shorts whose language (YouTube tag, else the title's script / words, see VNReelsFeed.lang) is one of them. Unknown language is not a match.
     Enforced at the query (relevanceLanguage + the server's `langs`), when Shorts arrive (ingest), when the feed is built, on restored sessions, on topUp and in show().
     Exempt: Shorts you added yourself from a link, the Saved tab, and a reel opened from a shared link. */
  function LCx() { return W.VNReelsFeed && VNReelsFeed.lang; }
  function LCn(c) { var l = LCx(); return l ? l.norm(c) : ''; }
  function strictOn() { try { return !(W.VNX && VNX.get('x_reelsLangStrict') === false); } catch (_) { return true; } }
  function derivedLangs() {
    var o = []; try { if (W.VNContext) o = VNContext.langs().slice(); } catch (_) {}
    if (!o.length) { try { (navigator.languages || [navigator.language]).forEach(function (l) { l = String(l || '').toLowerCase().split('-')[0]; if (/^[a-z]{2,3}$/.test(l) && o.indexOf(l) < 0) o.push(l); }); } catch (_) {} }
    return o.length ? o.slice(0, 4) : ['en'];
  }
  function strictLangs() { var m = chosenLangs(); return m.length ? m : derivedLangs(); }
  function policy() { var on = strictOn(); return { strict: on, langs: on ? strictLangs() : [] }; }
  function langSig() { var p = policy(); return p.strict ? p.langs.slice().sort().join('+') : '*'; }
  var lmemo = { sig: '', m: {} }, allowId = '';
  function langOK(v) {
    if (!v) return false; if (!v.rem || v.id === allowId || v.src === 'yt') return true;   /* v151: Shorts from YOUR YouTube subscriptions are never language-filtered */   /* added by the person, or opened from a link */
    var sg = langSig(); if (sg === '*') return true;
    if (lmemo.sig !== sg) lmemo = { sig: sg, m: {} };
    var k = v.id; if (lmemo.m[k] === undefined) { var l = LCx(); lmemo.m[k] = l ? l.pass(v, policy()) : true; }
    return lmemo.m[k];
  }
  var langEndAt = 0;
  /* the end of the road in strict mode: say so, never mix other languages in */
  function langEnd() {
    if (!strictOn() || now() - langEndAt < 20e3) return; langEndAt = now();
    var names = strictLangs().map(function (c) { for (var i = 0; i < LANGS.length; i++) if (LANGS[i][0] === c) return LANGS[i][1]; return c; }).join(', ');
    sheet('<div class="vr-grab"></div><h3>No more reels in your languages</h3><p class="vr-p">You have seen all the Shorts we found in ' + esc(names) + '. Other languages stay hidden because Strict language is on.</p>'
      + '<button class="vr-primary" data-a="add">Add a language</button><button class="vr-ghost" data-a="loose">Turn off Strict language</button><button class="vr-ghost" data-a="ok">OK</button>', function (a) { closeSheet(); if (a === 'add') setTimeout(function () { openLangs(); }, 230); else if (a === 'loose') relaxStrict(); });
  }
  function relaxStrict() { try { if (W.VNX) VNX.set('x_reelsLangStrict', false); } catch (_) {} toast('Strict language is off. Reels from every language can show.'); langsChanged(); }
  /* languages or the Strict switch changed: forget every feed that was built or fetched under the old choice, then rebuild */
  async function langsChanged() {
    lmemo = { sig: '', m: {} }; langEndAt = 0;
    try { if (W.VNReelsFeed) VNReelsFeed.clearCache(); } catch (_) {}
    try { await Promise.all(['for-you', 'following', 'saved'].map(function (m) { return Store.del('kv', 'session:' + m); })); } catch (_) {}
    sess.queue = []; sess.idx = 0; curId = '';
    try { await switchMode(sess.mode, true); refill('langs', true); } catch (_) {}
  }
  /* v135: the language you like most comes first. Likes are counted per language (detected from the title's script) and the feed is asked for that language more often. */
  var SCRIPTS = [['te', /[\u0C00-\u0C7F]/], ['ta', /[\u0B80-\u0BFF]/], ['kn', /[\u0C80-\u0CFF]/], ['ml', /[\u0D00-\u0D7F]/], ['bn', /[\u0980-\u09FF]/], ['gu', /[\u0A80-\u0AFF]/], ['pa', /[\u0A00-\u0A7F]/],
    ['hi', /[\u0900-\u097F]/], ['ar', /[\u0600-\u06FF]/], ['ja', /[\u3040-\u30FF]/], ['ko', /[\uAC00-\uD7AF]/], ['ru', /[\u0400-\u04FF]/]];
  function detectLang(t) { t = String(t || ''); for (var i = 0; i < SCRIPTS.length; i++) if (SCRIPTS[i][1].test(t)) return SCRIPTS[i][0]; return /[a-z]{3}/i.test(t) ? 'en' : ''; }
  function langLikes() { try { return JSON.parse(localStorage.getItem('vnreels_ll_' + uid()) || '{}') || {}; } catch (_) { return {}; } }
  function bumpLang(v, d) { var l = detectLang(v && v.title); if (!l) return; var m = langLikes(); m[l] = Math.max(0, (m[l] || 0) + d); try { localStorage.setItem('vnreels_ll_' + uid(), JSON.stringify(m)); } catch (_) {} }
  function byLiked(list) { var m = langLikes(); return list.map(function (c, i) { return [c, i]; }).sort(function (a, b) { return (m[b[0]] || 0) - (m[a[0]] || 0) || a[1] - b[1]; }).map(function (x) { return x[0]; }); }
  function byLikedPairs(pairs) { var m = langLikes(); return pairs.map(function (p, i) { return [p, i]; }).sort(function (a, b) { return (m[b[0][0]] || 0) - (m[a[0][0]] || 0) || a[1] - b[1]; }).map(function (x) { return x[0]; }); }
  function langsNow() { return byLiked(langsBase()); }
  function langsBase() {
    var mine = chosenLangs(); if (mine.length) return mine;
    if (strictOn()) return strictLangs();   /* strict: ask only for the languages that will be allowed */
    try { var lc = W.VNTaste && VNTaste.codes(); if (lc && lc.length >= 1) { var base = (W.VNContext ? VNContext.langs() : []).filter(function (c) { return lc.indexOf(c) < 0; }); return lc.concat(base).slice(0, 3); } } catch (_) {}
    try { if (W.VNContext) return VNContext.langs(); } catch (_) {}
    var o = []; try { (navigator.languages || [navigator.language]).forEach(function (l) { l = String(l || '').toLowerCase().split('-')[0]; if (/^[a-z]{2,3}$/.test(l) && o.indexOf(l) < 0) o.push(l); }); } catch (_) {}
    if (o.indexOf('en') < 0) o.push('en'); return o.slice(0, 3);
  }
  function locOn() { try { return !!(W.VNContext && VNContext.locationOn()); } catch (_) { return false; } }
  function planState(mode, extra) {
    readContext();
    var ints = topTagsNow(8).map(function (t) { return [t, profile.tag[t]]; });
    var cidOf = {}, known = new Set(); catalog.forEach(function (v, id) { known.add(id); if (v.cid && !cidOf[v.creator]) cidOf[v.creator] = v.cid; });
    var cr = []; Object.keys(profile.creators).forEach(function (n) { var sc = (profile.chan[n] || 0) + (follows.has(n) ? 1 : 0); if (sc > 0.5 && cidOf[n] && !profile.blocked[n] && !(profile.chan[n] < -1)) cr.push({ cid: cidOf[n], name: n, score: sc }); });
    follows.forEach(function (n) { if (cidOf[n] && !cr.some(function (c) { return c.name === n; })) cr.push({ cid: cidOf[n], name: n, score: 1 }); });
    var musicQ = [], musicLiked = 0;
    if (mode === 'music') {
      try { var fv = JSON.parse(localStorage.getItem('vn_music_fav') || '[]'); shuffle(fv, rng(newSeed())).slice(0, 5).forEach(function (t) { var q = [t && t.title, t && (t.artist || t.by || t.channel)].filter(Boolean).join(' ').replace(/\(.*?\)|\[.*?\]/g, '').trim(); if (q) { musicQ.push(q); musicLiked++; } }); } catch (e) {}
      var LB = (W.VNReelsFeed && VNReelsFeed.labels) || [], o = Math.floor(now() / 3600e3) % Math.max(1, LB.length); for (var li = 0; li < 3 && LB.length; li++) musicQ.push(LB[(o + li * 4) % LB.length] + ' new songs');
    }
    var hints = [], local = [];   /* v135: no date/location hints */
    var rg = rng(newSeed()), cold = profile.n < 3 && ints.length < 2;
    return Object.assign({ mode: mode, interests: ints, creators: cr, ctx: hints, local: local, langs: langsNow(), cold: cold, known: known, need: 40, salt: String(supply.last),
      mix: cold ? null : R.refillPlan(profile, rg, 6), musicQ: musicQ, musicLiked: musicLiked, coldJobs: cold ? R.coldTopics(rg, 4, Object.keys(profile.topic).filter(function (t) { return profile.topic[t] > 0.3; })) : null, parallel: cold }, extra || {});
  }
  function evict() {
    if (catalog.size <= CAP) return;
    var keep = new Set(); saved.forEach(function (id) { keep.add(id); }); history.forEach(function (h, id) { if (h.liked) keep.add(id); }); sess.queue.forEach(function (id) { keep.add(id); });
    var cand = []; catalog.forEach(function (v) { if (v.rem && !keep.has(v.id)) cand.push(v); });
    cand.sort(function (a, b) { return (history.has(b.id) ? 1 : 0) - (history.has(a.id) ? 1 : 0) || a.addedAt - b.addedAt; });   /* already-seen first, then oldest */
    cand.slice(0, catalog.size - CAP + 100).forEach(function (v) { catalog.delete(v.id); Store.del('catalog', v.id); }); dfDirty = relDirty = true;
  }
  function ingest(items) {
    var ents = [];
    (items || []).forEach(function (it) {
      if (!it || catalog.has(it.id) || hidden.has(it.id) || profile.blocked[it.creator]) return;
      try { if (window.VNMuteCheck && window.VNMuteCheck(it)) return; } catch (e) {}
      if (strictOn() && it.rem && it.src !== 'yt' && !langOK({ id: it.id, rem: 1, title: it.title, lang: LCn(it.lang), tags: it.tags })) return;   /* v144: a Short in another language never enters the feed */
      if (addCatalogItem(it)) ents.push([it.id, catalog.get(it.id)]);
    });
    if (ents.length) { Store.putMany('catalog', ents); evict(); }
    return ents.length;
  }
  /* returns a promise of how many NEW Shorts were added. One fetch at a time, at most one per minute unless forced. */
  function refill(reason, force, extra) {
    if (supply.busy) return supply.busy;
    if (!cfg.online || !W.VNReelsFeed || !VNReelsFeed.configured()) return Promise.resolve(0);
    if (!force && now() - supply.last < 60e3) return Promise.resolve(0);
    supply.last = now(); var mode = (extra && extra.mode) || sess.mode, total = 0;
    var st = planState(mode === 'saved' || mode === 'following' ? 'for-you' : mode, Object.assign({ force: !!force, onItems: function (items) { total += ingest(items); if (total && extra && extra.onFirst) { var f = extra.onFirst; extra.onFirst = null; f(); } } }, extra || {}));
    supply.busy = VNReelsFeed.fill(st).then(function (res) { supply.note = (res && res.note) || ''; VNReelsFeed.markFetched(); return total; }, function () { return total; })
      .then(function (n) { supply.busy = null; if (n && opened() && sess.queue.length - sess.idx < 40) topUp(); return n; });
    return supply.busy;
  }
  function opened() { var r = $('vr'); return !!(r && r.classList.contains('open')); }
  /* tap a #hashtag: boost it, fetch a few more of it, and slot them right after the current Short */
  async function moreLike(tag) {
    tag = norm(tag); if (!tag) return;
    var tb = (profile.tag[tag] || 0) + 0.6; profile.tag[tag] = Math.max(-4, Math.min(4, tb)); profile.updated = now(); relDirty = true; Store.put('kv', 'profile', profile);
    toast('More #' + tag + ' coming');
    if (W.VNReelsFeed && cfg.online) { try { var res = await VNReelsFeed.fillTag(tag, { langs: langsNow() }); if (res.note) supply.note = res.note; ingest(res.items); } catch (_) {} }
    var ids = []; catalog.forEach(function (v) { if (v.tags.indexOf(tag) >= 0 && v.id !== curId && !hidden.has(v.id) && langOK(v) && !(history.get(v.id) || {}).lastShown) ids.push(v.id); });
    var ins = shuffle(ids, rng(newSeed())).slice(0, 6); if (!ins.length) return;
    sess.queue = sess.queue.filter(function (x, k) { return k <= sess.idx || ins.indexOf(x) < 0; });
    sess.queue.splice.apply(sess.queue, [sess.idx + 1, 0].concat(ins)); persistSession(); preload(sess.idx);
  }
  async function enableLoc() {
    if (!W.VNContext) return toast('Location is not available here.', 'error');
    try { await VNContext.enableLocation(); var p = VNContext.place(); if (!(p && p.src === 'gps')) { toast('Location was not allowed.', 'warning'); try { await VNContext.disableLocation(); } catch (_) {} return; } }
    catch (_) { toast('Could not get your location.', 'error'); return; }
    toast('Location on — finding Shorts near you'); await switchMode('nearby', true);
  }
  async function prepareNearby(force) {
    if (!locOn()) return; readContext();
    var have = 0; catalog.forEach(function (v) { if (v.loc && v.loc === curLoc) have++; });
    if (have < 8 || force) { $('vr').classList.add('is-buffering'); try { await Promise.race([refill('nearby', true, { mode: 'nearby', need: 24, maxSearch: 3 }), delay(9000)]); } catch (_) {} }
  }

  /* ---------------- Feed navigation ---------------- */
  var busy = false;
  function paintLayer(layer, id) {
    var v = id && catalog.get(id);
    layer.style.backgroundImage = v ? 'url("' + poster(id) + '")' : '';
    layer.dataset.id = id || '';
  }
  function paintInfo(v) {
    $('vrCreator').textContent = '@' + v.creator.replace(/\s+/g, '');
    $('vrCaption').textContent = v.title;
    $('vrAudio').textContent = '♪ ' + v.creator + ' · original audio';
    $('vrTags').innerHTML = v.tags.filter(function (t) { return t !== 'general' && t !== 'nearby'; }).slice(0, 3).map(function (t) { return '<button type="button" class="vr-tag" data-t="' + esc(t) + '">#' + esc(t) + '</button>'; }).join('');
    var wy = $('vrWhy'), wtxt = ''; try { wtxt = R.why(profile, v, { follows: follows }); } catch (_) { wtxt = v.why || ''; } wy.textContent = wtxt; wy.hidden = !wtxt;
    var h = history.get(v.id) || {};
    $('vrLike').classList.toggle('on', !!h.liked); $('vrSave').classList.toggle('on', saved.has(v.id));
    var fol = isFollowedV(v); $('vrFollow').textContent = fol ? 'Following' : 'Follow'; $('vrFollow').classList.toggle('on', fol); $('vrFollow').setAttribute('aria-pressed', fol ? 'true' : 'false');
    var fr = $('vrFollowRail'); if (fr) { fr.classList.toggle('on', fol); fr.setAttribute('aria-pressed', fol ? 'true' : 'false'); fr.setAttribute('aria-label', fol ? 'Following ' + v.creator : 'Follow ' + v.creator); fr.querySelector('em').textContent = fol ? '✓' : '+'; fr.querySelector('b').textContent = fol ? 'Following' : 'Follow'; var av = fr.querySelector('.vr-av'); if (av) av.textContent = (v.creator || '?').replace(/^@/, '').trim().charAt(0).toUpperCase() || '?'; }
    $('vrBar').style.transform = 'scaleX(0)';
  }
  async function show(i, instant) {
    if (!sess.queue.length) return empty();
    i = Math.max(0, Math.min(sess.queue.length - 1, i)); var id = sess.queue[i], v = catalog.get(id); if (!v) return;
    if (sess.mode !== 'saved' && !langOK(v)) {   /* v144: last line of defence (a queue from before a language change, a stale preload) */
      sess.queue.splice(i, 1); if (sess.idx >= i && sess.idx > 0) sess.idx--; persistSession();
      if (!sess.queue.length) { if (cfg.online && W.VNReelsFeed) refill('lang-empty', true); langEnd(); return empty(); }
      return show(Math.min(i, sess.queue.length - 1), instant);
    }
    if (curId && curId !== id) finishCurrent();
    sess.idx = i; persistSession(); curId = id;
    paintLayer($('vrCur'), id); paintLayer($('vrPrev'), sess.queue[i - 1]); paintLayer($('vrNext'), sess.queue[i + 1]);
    paintInfo(v); $('vr').classList.remove('is-playing', 'empty'); $('vr').classList.add('is-buffering');
    var h = hist(id); h.shown++; h.lastShown = now(); Store.put('history', id, h);
    v.tags.forEach(function (t) { profile.imp[t] = (profile.imp[t] || 0) + 1; });
    userPaused = false; playMs = 0; replayed = 0; lastTick = now();
    try {
      if (!player) await makePlayer(id);
      else { player.loadVideoById(id); if (cfg.sound) player.unMute(); else player.mute(); }
    } catch (_) { toast('Could not load the video player. Check your connection.', 'error'); $('vr').classList.remove('is-buffering'); }
    preload(i); togetherPush(v);
    if (i >= sess.queue.length - 5) topUp();
  }
  function topUp() {   /* never run dry: append a fresh ranking (relaxing history when needed) without touching what's playing */
    var have = {}; sess.queue.forEach(function (x) { have[x] = 1; });
    var more = buildFeed(newSeed(), sess.mode).map(function (v) { return v.id; }).filter(function (x) { return !have[x]; });
    if (!more.length && catalog.size > 1 && sess.mode === 'for-you') more = shuffle(Array.from(catalog.keys()).filter(function (x) { return !hidden.has(x) && x !== curId && langOK(catalog.get(x)); }), rng(newSeed()));
    sess.queue = sess.queue.concat(more.slice(0, 60)); persistSession();
    if (sess.mode === 'following') prepareFollowing(false).then(function (n) { if (n) appendFollowing(); });
    else if (more.length < 25 && sess.mode !== 'saved') refill('queue');   /* running low: ask the online feed in the background */
  }
  function go(d) {
    if (busy) return; var n = sess.idx + d;
    if (n < 0) return bounce(1);
    if (n >= sess.queue.length) { topUp(); if (n >= sess.queue.length) { langEnd(); return bounce(-1); } }
    busy = true; var st = $('vrStage'); st.classList.add('anim'); st.style.transform = 'translate3d(0,' + (d > 0 ? -100 : 100) + '%,0)';
    var done = function () { st.removeEventListener('transitionend', done); st.classList.remove('anim'); st.style.transform = ''; busy = false; show(n); };
    var t = setTimeout(done, 380); st.addEventListener('transitionend', function f() { clearTimeout(t); st.removeEventListener('transitionend', f); done(); }, { once: true });
  }
  function bounce(dir) { var st = $('vrStage'); st.classList.add('anim'); st.style.transform = 'translate3d(0,' + (dir * 7) + '%,0)'; setTimeout(function () { st.style.transform = ''; setTimeout(function () { st.classList.remove('anim'); }, 260); }, 140); }
  function empty() {
    $('vr').classList.add('empty'); $('vr').classList.remove('is-buffering', 'is-playing');
    var m, btn = 'Add Shorts links', act = openAdd;
    if (sess.mode === 'following') {
      if (!follows.size && !ytLinked()) { m = 'Follow a creator from For You, or connect YouTube in Settings > Account, and their newest Shorts will show up here.'; btn = 'Back to For You'; act = function () { switchMode('for-you'); }; }
      else if (!cfg.online) { m = 'Turn on “Find new Shorts online” in Playback & data to load Shorts from channels you follow.'; btn = 'Playback & data'; act = openSettings; }
      else { m = 'No Shorts from the channels you follow yet. They may not have posted Shorts recently.'; btn = 'Check again'; act = function () { switchMode('following', true); }; }
    }
    else if (sess.mode === 'saved') m = 'Nothing saved yet.';
    else if (sess.mode === 'nearby') { var on = locOn(); m = on ? 'No Shorts found for your area yet. Try again in a bit.' : 'Turn on location to see Shorts from around you. It stays on this phone and only words the search.'; btn = on ? 'Try again' : 'Use my location'; act = on ? function () { switchMode('nearby', true); } : enableLoc; }
    else if (strictOn() && catalog.size) { m = 'No reels found yet in your languages (' + strictLangs().join(', ') + '). Looking for #' + strictLangs().map(function (c) { return ((W.VNReelsFeed && VNReelsFeed.LH && VNReelsFeed.LH[c]) || [c])[0]; }).join(' #') + ' reels. Tap to search again, or add a language.'; btn = 'Search again'; act = function () { $('vr').classList.add('is-buffering'); refill('lang-retry', true).then(function () { return switchMode(sess.mode, true); }).then(function () { if (!sess.queue.length) openLangs(); }); }; }
    else m = supply.note || 'No Reels yet. Paste YouTube Shorts links to start your feed.';
    $('vrEmptyMsg').textContent = m; $('vrEmptyAdd').textContent = btn; $('vrEmptyAdd').onclick = act; try { player && player.pauseVideo(); } catch (_) {}
  }

  /* ---------------- Gestures ---------------- */
  function wireGestures() {
    var t = $('vrTouch'), sy = 0, sx = 0, dy = 0, st0 = 0, dragging = false, moved = false, lpT = 0, lastTap = 0, tapT = 0, vel = 0, ly = 0, lt = 0;
    t.addEventListener('pointerdown', function (e) {
      if (busy) return; t.setPointerCapture && t.setPointerCapture(e.pointerId);
      sy = ly = e.clientY; sx = e.clientX; dy = 0; moved = false; dragging = true; st0 = now(); lt = st0; vel = 0;
      clearTimeout(lpT); lpT = setTimeout(function () { if (!moved && dragging) { holdPaused = true; try { player.pauseVideo(); } catch (_) {} $('vr').classList.add('held'); } }, 420);
    });
    t.addEventListener('pointermove', function (e) {
      if (!dragging) return; dy = e.clientY - sy;
      if (!moved && Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(e.clientX - sx)) { moved = true; clearTimeout(lpT); $('vrStage').classList.remove('anim'); }
      if (moved) { var n = now(); vel = (e.clientY - ly) / Math.max(1, n - lt); ly = e.clientY; lt = n; $('vrStage').style.transform = 'translate3d(0,' + dy + 'px,0)'; }
    });
    function end(e) {
      if (!dragging) return; dragging = false; clearTimeout(lpT);
      if (holdPaused) { holdPaused = false; $('vr').classList.remove('held'); if (!userPaused) try { player.playVideo(); } catch (_) {} return; }
      if (moved) {
        var H = $('vr').clientHeight, fast = Math.abs(vel) > 0.55;
        if ((dy < -H * 0.18 || (fast && vel < 0)) && dy < 0) { $('vrStage').style.transform = 'translate3d(0,' + dy + 'px,0)'; return go(1); }
        if ((dy > H * 0.18 || (fast && vel > 0)) && dy > 0) { $('vrStage').style.transform = 'translate3d(0,' + dy + 'px,0)'; return go(-1); }
        var s = $('vrStage'); s.classList.add('anim'); s.style.transform = ''; return;
      }
      var n = now();
      if (n - lastTap < 280) { clearTimeout(tapT); lastTap = 0; return likeCurrent(true, e.clientX, e.clientY); }
      lastTap = n; tapT = setTimeout(function () { lastTap = 0; togglePlay(); }, 285);
    }
    t.addEventListener('pointerup', end); t.addEventListener('pointercancel', end);
    t.addEventListener('wheel', function (e) { if (Math.abs(e.deltaY) > 20) { e.preventDefault(); go(e.deltaY > 0 ? 1 : -1); } }, { passive: false });
    D.addEventListener('keydown', onKey);
  }
  function onKey(e) { if (!$('vr') || !$('vr').classList.contains('open') || /INPUT|TEXTAREA/.test((e.target || {}).tagName || '')) return; var sh = $('vrSheet'), onBtn = /BUTTON|SELECT|A/.test((e.target || {}).tagName || '');
    if (e.key === 'Escape') { if (sh && sh.classList.contains('show')) closeSheet(); else close(); return; }
    if (sh) return;   /* a sheet is open: arrows and Space belong to it */
    if (e.key === 'ArrowDown') { e.preventDefault(); go(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); go(-1); } else if (e.key === ' ' && !onBtn) { e.preventDefault(); togglePlay(); } else if ((e.key === 'm' || e.key === 'M') && !onBtn) setSound(!cfg.sound); else if ((e.key === 'l' || e.key === 'L') && !onBtn) likeCurrent(false); }
  function togglePlay() { if (!player) return; try { if (playing) { userPaused = true; player.pauseVideo(); $('vr').classList.add('paused'); } else { userPaused = false; player.playVideo(); $('vr').classList.remove('paused'); } } catch (_) {} }

  /* ---------------- Actions ---------------- */
  function heart(x, y) { var h = el('div', 'vr-heart', '❤'); h.style.left = x + 'px'; h.style.top = y + 'px'; $('vr').appendChild(h); setTimeout(function () { h.remove(); }, 800); }
  function likeCurrent(fromDouble, x, y) {
    var v = catalog.get(curId); if (!v) return; var h = hist(v.id);
    var was = h.liked;
    if (fromDouble) { if (!h.liked) { h.liked = true; sig(v, 'like'); } if (x != null) heart(x, y); } else { h.liked = !h.liked; sig(v, h.liked ? 'like' : 'unlike'); }
    $('vrLike').classList.toggle('on', h.liked); Store.put('history', v.id, h);
    if (h.liked && !was) { bumpLang(v, 1); feedback(v, 'like'); } else if (!h.liked && was) bumpLang(v, -1);
    try { navigator.vibrate && navigator.vibrate(8); } catch (_) {}
  }
  function saveCurrent() {
    var v = catalog.get(curId); if (!v) return;
    if (saved.has(v.id)) { saved.delete(v.id); Store.del('saved', v.id); toast('Removed from saved'); } else { saved.add(v.id); Store.put('saved', v.id, v.id); sig(v, 'watch', 0.8); toast('Saved'); }
    $('vrSave').classList.toggle('on', saved.has(v.id));
  }
  function followCurrent() { var v = catalog.get(curId); if (!v) return; var was = isFollowedV(v); if (was) { follows.delete(v.creator); delete followCid[v.creator]; if (v.cid) { Object.keys(followCid).forEach(function (n) { if (followCid[n] === v.cid) { follows.delete(n); delete followCid[n]; } }); } } else { follows.add(v.creator); if (v.cid) followCid[v.creator] = v.cid; sig(v, 'watch', 0.6); followBoost(v); } saveFollows(); paintInfo(v); paintFollowDot(); toast(was ? 'Unfollowed @' + v.creator.replace(/\s+/g, '') : 'Following @' + v.creator.replace(/\s+/g, '')); }
  function notInterested() {
    var v = catalog.get(curId); if (!v) return;
    sig(v, 'ni');                                   /* -3 on tags / channel / topic; 2nd strike blocks the channel */
    hidden.add(v.id); Store.put('hidden', v.id, v.id); sess.queue.splice(sess.idx, 1); sess.idx = Math.max(0, sess.idx - 1);
    var blocked = profile.blocked[v.creator]; if (blocked) { purgeCreator(v.creator); sess.idx = Math.min(sess.idx, Math.max(0, sess.queue.length - 1)); }
    toast(blocked ? 'We’ll stop showing @' + v.creator.replace(/\s+/g, '') : 'We’ll show fewer like this'); curId = '';
    feedback(v, 'ni', true); go(1);
  }
  function purgeCreator(c) { sess.queue = sess.queue.filter(function (id) { var x = catalog.get(id); return x && x.creator !== c; }); }
  function hideCreator() {
    var v = catalog.get(curId); if (!v) return; var c = v.creator;
    catalog.forEach(function (x) { if (x.creator === c) { hidden.add(x.id); Store.put('hidden', x.id, x.id); } });
    sess.queue = sess.queue.filter(function (id) { var x = catalog.get(id); return x && x.creator !== c; }); sess.idx = Math.max(0, sess.idx - 1); toast('Creator hidden'); curId = ''; persistSession(); go(1);
  }
  /* ---------------- Feedback loop (like / share / not interested) ----------------
     1. the profile was already updated by sig()   2. rebuild the upcoming queue NOW so the next swipe reflects it
     3. background "related fetch" (at most once per 15 s; the creator's uploads, then one topic search inside the day's budget), then re-rank again */
  function rebuildUpcoming() {
    if (sess.mode !== 'for-you' || !sess.queue.length) return;
    var keep = sess.queue.slice(0, sess.idx + 1), exclude = new Set(keep);
    var fresh = buildFeed(newSeed(), 'for-you', { exclude: exclude, noQueue: true }).map(function (v) { return v.id; }).filter(function (id) { return !exclude.has(id); });
    if (!fresh.length) return;
    sess.queue = keep.concat(fresh.slice(0, 40)); persistSession(); preload(sess.idx);
  }
  function feedback(v, kind, silent) {
    relDirty = true; Store.put('kv', 'profile', profile); rebuildUpcoming();
    if (kind === 'like' || kind === 'share') lastLiked = v;
    if (!cfg.online || !W.VNReelsFeed || !VNReelsFeed.configured()) return;
    if (now() - lastRelated < RELATED_GAP) return; lastRelated = now();
    var rel = kind === 'ni' ? (function () { var t = topTagsNow(2); return t.length ? { q: t.join(' ') + ' #shorts', topic: R.topicOf({ title: t[0], tags: t }), tags: t, why: 'Because you like ' + t[0], noCreator: true } : null; })()
      : { q: R.topTags(profile, v, 2).join(' ') + ' #shorts', topic: R.topicOf(v), tags: R.topTags(profile, v, 2), cid: v.cid, why: 'Similar to something you ' + (kind === 'share' ? 'shared' : 'liked') };
    if (!rel) return;
    VNReelsFeed.fillRelated(rel, { langs: langsNow(), noCreator: !!rel.noCreator }).then(function (res) { if (res && res.note) supply.note = res.note; if (ingest(res && res.items)) rebuildUpcoming(); }, function () {});
  }
  /* Follow: this creator's own Shorts, from the uploads playlist (1 quota unit) or the public RSS feed (0 units). Never a search. */
  function followBoost(v) {
    if (!v.cid || !cfg.online || !W.VNReelsFeed || !VNReelsFeed.configured()) { toast('Following @' + v.creator.replace(/\s+/g, '')); return; }
    toast('Following — loading their Shorts');
    VNReelsFeed.fillChannel(v.cid, { force: false }).then(function (res) {
      var added = ingest(res && res.items), mine = [];
      catalog.forEach(function (x) { if (x.creator === v.creator && x.id !== curId && !hidden.has(x.id) && !(history.get(x.id) || {}).lastShown) mine.push(x.id); });
      var ins = shuffle(mine, rng(newSeed())).slice(0, 5); if (!ins.length) return;
      sess.queue = sess.queue.filter(function (x, k) { return k <= sess.idx || ins.indexOf(x) < 0; });
      var at = sess.idx + 1, spread = []; ins.forEach(function (id, i) { spread.push(at + i * 2); });   /* every other slot, not a block */
      ins.forEach(function (id, i) { sess.queue.splice(Math.min(sess.queue.length, spread[i]), 0, id); }); persistSession(); preload(sess.idx);
      if (added) toast(added + ' Shorts from @' + v.creator.replace(/\s+/g, ''));
    }, function () {});
  }
  var reelLink = function (id) { return 'https://www.youtube.com/shorts/' + id; };
  function deepLink(id) { return location.origin + location.pathname.replace(/[^/]*$/, '') + '#reel=' + id; }

  /* ---------------- Share sheet ---------------- */
  function sheet(html, onClick) {
    var old = $('vrSheet'); if (old) old.remove();
    var ov = el('div', 'vr-sheet-ov'); ov.id = 'vrSheet'; ov.innerHTML = '<div class="vr-sheet" role="dialog">' + html + '</div>'; $('vr').appendChild(ov);
    requestAnimationFrame(function () { ov.classList.add('show'); });
    ov.addEventListener('click', function (e) { if (e.target === ov) return closeSheet(); var b = e.target.closest('[data-a]'); if (b && onClick) onClick(b.dataset.a, b, e); });
    return ov;
  }
  function closeSheet() { var s = $('vrSheet'); if (s) { s.classList.remove('show'); setTimeout(function () { s.remove(); }, 200); } }
  function openShare() {
    var v = catalog.get(curId); if (!v) return;
    sheet('<div class="vr-grab"></div><h3>Share Reel</h3><div class="vr-list">'
      + '<button data-a="chat"><span>💬</span>Send in VNPRO chat</button>'
      + '<button data-a="native"><span>📤</span>Share to other apps</button>'
      + '<button data-a="copy"><span>🔗</span>Copy link</button>'
      + '<button data-a="caption"><span>📝</span>Copy caption</button>'
      + '<button data-a="together"><span>👥</span>Watch together</button></div>', function (a) {
      closeSheet();
      if (a === 'chat') shareToChat(v);
      else if (a === 'native') nativeShare(v);
      else if (a === 'copy') copyText(reelLink(v.id), 'Link copied');
      else if (a === 'caption') copyText(v.title + '\n— ' + v.creator, 'Caption copied');
      else if (a === 'together') togetherStart(v);
    });
  }
  function copyText(t, ok) { (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast(ok); }, function () { try { var ta = el('textarea'); ta.value = t; D.body.appendChild(ta); ta.select(); var good = D.execCommand('copy'); ta.remove(); toast(good ? ok : 'Copy failed — long-press the link instead', good ? undefined : 'error'); } catch (_) { toast('Copy failed', 'error'); } }); }
  function nativeShare(v) {
    if (!navigator.share) return copyText(reelLink(v.id), 'Sharing isn’t available here — link copied');
    navigator.share({ title: v.title, text: v.title + ' — ' + v.creator, url: reelLink(v.id) }).then(function () { var h = hist(v.id); h.shared++; sig(v, 'share'); Store.put('history', v.id, h); feedback(v, 'share'); }, function () {});
  }
  /* sending uses VNPRO's own forward picker, so chat format, groups, multi-select and delivery state stay exactly as in chat */
  function shareToChat(v) {
    var msg = { id: 'reel-' + v.id, content: v.title + '\n' + reelLink(v.id), message_type: 'text', sender_id: uid() };
    if (W.VNUpgrade && VNUpgrade.openForwardUI) { var h = hist(v.id); h.shared++; sig(v, 'share'); Store.put('history', v.id, h); feedback(v, 'share'); try { VNUpgrade.openForwardUI([msg]); var m = $('forwardModal'); if (m) m.style.zIndex = '2400'; } catch (_) {} }
    else toast('Chat sharing isn’t ready yet.', 'error');
  }

  /* ---------------- Together bridge (existing VNHub Together session) ---------------- */
  function togetherActive() { try { return !!(W.VNTogether && VNTogether.active()); } catch (_) { return false; } }
  function togetherStart(v) {
    if (!W.VNTogether) return toast('Together isn’t available.', 'error');
    if (togetherActive()) return togetherPush(v, true);
    copyText(reelLink(v.id), 'Link copied — paste it when asked');
    try { VNTogether.start('watch'); } catch (_) { toast('Could not open Together.', 'error'); }
  }
  /* when you host a Together session, each Short you scroll to becomes the one everyone watches */
  function togetherPush(v, verbose) {
    if (!v || !togetherActive()) return;
    try {
      if (!VNTogether.canControl()) { if (verbose) toast('Only the host can change the Reel.'); return; }
      VNTogether.addUrl(reelLink(v.id), { now: true }).then(function (r) { if (verbose) toast(r && r.ok ? 'Sent to your Together room' : 'Couldn’t send to the room'); });
      try { player && player.mute(); } catch (_) {}
    } catch (_) {}
  }

  /* ---------------- Menus ---------------- */
  function openMore() {
    sheet('<div class="vr-grab"></div><h3>More</h3><div class="vr-list">'
      + '<button data-a="ni"><span>🚫</span>Not interested</button>'
      + '<button data-a="hide"><span>🙈</span>Hide this creator</button>'
      + '<button data-a="refresh"><span>🔄</span>Refresh feed</button>'
      + '<button data-a="fetch"><span>⬇️</span>Find more Shorts now</button>'
      + '<button data-a="add"><span>➕</span>Add Shorts links</button>'
      + '<button data-a="saved"><span>🔖</span>Saved Reels</button>'
      + '<button data-a="follows"><span>👥</span>Channels you follow</button>'
      + '<button data-a="settings"><span>⚙️</span>Playback &amp; data</button>'
      + '<button data-a="langs"><span>🌐</span>Reel languages</button>'
      + '<button data-a="addint"><span>✨</span>Add interests</button>'
      + '<button data-a="interests"><span>🎯</span>Manage interests</button></div>', function (a) {
      closeSheet();
      ({ ni: notInterested, hide: hideCreator, refresh: function () { switchMode(sess.mode, true); refill('refresh'); toast('Fresh feed ready'); }, fetch: findMore, add: openAdd, saved: function () { switchMode('saved'); }, follows: function () { setTimeout(manageFollowing, 230); }, settings: openSettings, interests: openInterests, langs: function () { openLangs(); }, addint: addInterests })[a]();
    });
  }
  async function findMore() {
    if (!cfg.online) return toast('Turn on “Find new Shorts online” in Playback & data first.');
    toast('Looking for new Shorts…'); var n = await refill('manual', true, { need: 40, maxSearch: 3 });
    toast(n ? n + ' new Shorts added' : (supply.note || 'Nothing new right now — try again later.'));
  }
  function openAdd() {
    var ov = sheet('<div class="vr-grab"></div><h3>Add YouTube Shorts</h3><p class="vr-p">Paste one or many links (any youtube.com/shorts, youtu.be or watch link). Add topics so the feed can learn what you like.</p>'
      + '<textarea id="vrLinks" rows="5" placeholder="https://youtube.com/shorts/…"></textarea><input id="vrTags" type="text" placeholder="Topics, e.g. comedy cricket (optional)" autocomplete="off">'
      + '<button class="vr-primary" data-a="go">Add to my Reels</button><div class="vr-note" id="vrAddNote"></div>', async function (a, b) {
      if (a !== 'go') return; b.disabled = true; $('vrAddNote').textContent = 'Adding…';
      var r = await addLinks($('vrLinks').value, $('vrTags').value);
      b.disabled = false; $('vrAddNote').textContent = r.added + ' added' + (r.skipped ? ', ' + r.skipped + ' already there' : '') + (r.bad > 0 ? ', ' + r.bad + ' not Shorts links' : '') + '.';
      if (r.added) { await switchMode('for-you', true); setTimeout(closeSheet, 700); }
    });
    return ov;
  }
  function feedStatus() { try { var s = VNReelsFeed.status(); return 'Online feed: ' + s.text + ' · searches today ' + s.searchesToday + '/' + s.searchLimit + ' · languages ' + langsNow().join(', '); } catch (_) { return 'Online feed not loaded'; } }
  function openSettings() {
    function row(k, label, type, opts) { return '<label class="vr-row"><span>' + label + '</span>' + (type === 'sw' ? '<input type="checkbox" data-k="' + k + '"' + (cfg[k] ? ' checked' : '') + '>' : '<select data-k="' + k + '">' + opts.map(function (o) { return '<option value="' + o + '"' + (cfg[k] === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select>') + '</label>'; }
    var ov = sheet('<div class="vr-grab"></div><h3>Playback &amp; data</h3>' + row('autoplay', 'Autoplay', 'sw') + row('sound', 'Sound on', 'sw') + row('online', 'Find new Shorts online', 'sw') + row('dataSaver', 'Data saver (smaller video, less preloading)', 'sw') + row('quality', 'Quality', 'sel', ['auto', 'small', 'medium', 'large', 'hd720'])
      + '<div class="vr-list"><button data-a="langs"><span>🌐</span>Reel languages: ' + langsNow().join(', ') + '</button><button data-a="hist"><span>🕘</span>Clear watch history</button><button data-a="reset"><span>♻️</span>Reset recommendations</button></div><p class="vr-note">' + esc(feedStatus()) + '</p><p class="vr-note">Quality is a request — YouTube decides the final rendition.</p>', async function (a) {
      if (a === 'langs') { closeSheet(); openLangs(); return; }
            if (a === 'hist') { history.clear(); await Store.clear('history'); toast('Watch history cleared'); }
      if (a === 'reset') { profile = freshProfile(); await Store.put('kv', 'profile', profile); await Store.clear('hidden'); hidden.clear(); await switchMode('for-you', true); toast('Recommendations reset'); }
    });
    ov.addEventListener('change', function (e) { var k = e.target.dataset.k; if (!k) return; cfg[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; saveSettings(); if (k === 'sound') setSound(cfg.sound); if (k === 'dataSaver' || k === 'quality') try { player.setPlaybackQuality(cfg.dataSaver ? 'small' : cfg.quality === 'auto' ? 'default' : cfg.quality); } catch (_) {} });
  }
  async function addInterests() {
    var picks = await pickInterests({ more: true });
    if (picks.length) { R.seed(profile, picks, 0.8); relDirty = true; await Store.put('kv', 'profile', profile); try { await switchMode(sess.mode, true); refill('refresh'); } catch (_) {} toast('Interests added'); }
  }
  function openInterests() {
    var rows = topTagsNow(14);
    sheet('<div class="vr-grab"></div><h3>Your interests</h3>' + (rows.length ? '<div class="vr-chips">' + rows.map(function (k) { return '<button data-a="drop" data-k="' + esc(k) + '">' + esc(k) + ' ✕</button>'; }).join('') + '</div><p class="vr-note">Tap to stop seeing more of a topic. Interests fade on their own over weeks.</p>' : '<p class="vr-p">Nothing learned yet — watch, like and save Reels and your interests appear here.</p>'), async function (a, b) {
      if (a === 'drop') { var k = b.dataset.k; profile.tag[k] = -1; if (profile.topic[k] > 0) profile.topic[k] = 0; relDirty = true; rebuildUpcoming(); await Store.put('kv', 'profile', profile); b.remove(); }
    });
  }

  /* ---------------- First launch: interest chips or "Surprise me" ---------------- */
  var CHIPS = ['food', 'gaming', 'music', 'sports', 'cricket', 'science', 'pets', 'diy', 'travel', 'tech', 'art', 'comedy', 'fitness', 'dance', 'cars', 'fashion', 'movies', 'anime', 'motivation', 'nature', 'kids', 'finance', 'satisfying', 'lifehacks',
    'devotional', 'poetry', 'education', 'news', 'business', 'history', 'space', 'bikes', 'yoga', 'beauty', 'photography', 'animals', 'coding', 'health', 'festivals', 'streetfood'];
  function chipRow(list, label, on, attr) { return list.map(function (c) { var k = Array.isArray(c) ? c[0] : c, t = Array.isArray(c) ? c[1] : c; return '<button type="button" data-a="' + attr + '" data-k="' + esc(k) + '"' + (on[k] ? ' class="on"' : '') + '>' + esc(t) + '</button>'; }).join(''); }
  /* languages: any number up to 4; saved in this phone's Reels settings */
  function openLangs(after) {
    var on = {}; (chosenLangs().length ? chosenLangs() : strictLangs().slice(0, 4)).forEach(function (l) { on[l] = 1; });
    var ov = sheet('<div class="vr-grab"></div><h3>Reel languages</h3><p class="vr-p">Pick up to 4. With Strict language on, Reels show <b>only</b> these languages.</p>'
      + '<div class="vr-chips" id="vrLangs">' + chipRow(byLikedPairs(LANGS), '', on, 'lang') + '</div>'
      + '<label class="vr-row"><span>Strict language (never show other languages)</span><input type="checkbox" id="vrStrict"' + (strictOn() ? ' checked' : '') + '></label>'
      + '<button class="vr-primary" data-a="save">Save languages</button><button class="vr-ghost" data-a="auto">Use my phone’s language</button>', async function (a, b) {
      if (a === 'lang') { var k = b.dataset.k; if (on[k]) { if (Object.keys(on).length > 1) { delete on[k]; b.classList.remove('on'); } else toast('Keep at least one language'); } else if (Object.keys(on).length < 4) { on[k] = 1; b.classList.add('on'); } else toast('Up to 4 languages'); return; }
      if (a !== 'save' && a !== 'auto') return;
      var before = langSig(), st = $('vrStrict'); cfg.langs = a === 'auto' ? [] : Object.keys(on); saveSettings();
      if (st) { try { if (W.VNX) VNX.set('x_reelsLangStrict', !!st.checked); } catch (_) {} }
      closeSheet();
      toast(a === 'auto' ? 'Using your phone’s language' : 'Languages: ' + cfg.langs.join(', '));
      if (langSig() !== before) { await langsChanged(); if (after) after(); } else if (after) after();
    });
    return ov;
  }
  /* First launch / "Add interests": languages AND several interests in one sheet. Resolves with the interest list. */
  function pickInterests(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var chosen = {}, langOn = {}, done = false;
      (chosenLangs().length ? chosenLangs() : langsNow().slice(0, 2)).forEach(function (l) { langOn[l] = 1; });
      var finish = function (list) { if (done) return; done = true; var b0 = langSig(); cfg.langs = Object.keys(langOn).slice(0, 4); saveSettings(); lmemo = { sig: '', m: {} }; if (langSig() !== b0) { try { VNReelsFeed.clearCache(); } catch (_) {} } closeSheet(); resolve(list); };
      var ov = sheet('<div class="vr-grab"></div><h3>' + (opts.more ? 'Add interests' : 'What do you like?') + '</h3><p class="vr-p">Pick <b>3 or more</b> interests. Reels learn from what you watch, like and skip — all on this phone.</p>'
        + '<div class="vr-sec">Languages <small>(up to 4)</small></div><div class="vr-chips" id="vrOnbL">' + chipRow(LANGS.slice(0, 12), '', langOn, 'lang') + '<button type="button" data-a="morelangs">More…</button></div>'
        + '<div class="vr-sec">Interests <small id="vrCount">none picked yet</small></div><div class="vr-chips" id="vrOnb">' + chipRow(CHIPS, '', chosen, 'chip') + '</div>'
        + '<button class="vr-primary" data-a="go">Start</button><button class="vr-ghost" data-a="surprise">Surprise me</button>', function (a, b) {
        var count = function () { var n = Object.keys(chosen).length; $('vrCount').textContent = n ? n + ' picked' + (n < 3 ? ' — pick ' + (3 - n) + ' more for a better feed' : '') : 'none picked yet'; var g = ov.querySelector('[data-a="go"]'); if (g) g.textContent = n ? 'Start with ' + n + ' interest' + (n > 1 ? 's' : '') : 'Start'; };
        if (a === 'chip') { var k = b.dataset.k; if (chosen[k]) { delete chosen[k]; b.classList.remove('on'); } else { chosen[k] = 1; b.classList.add('on'); } count(); }
        else if (a === 'lang') { var l = b.dataset.k; if (langOn[l]) { if (Object.keys(langOn).length > 1) { delete langOn[l]; b.classList.remove('on'); } } else if (Object.keys(langOn).length < 4) { langOn[l] = 1; b.classList.add('on'); } else toast('Up to 4 languages'); }
        else if (a === 'morelangs') { var box = $('vrOnbL'); b.remove(); box.insertAdjacentHTML('beforeend', chipRow(LANGS.slice(12), '', langOn, 'lang')); }
        else if (a === 'go') finish(Object.keys(chosen)); else if (a === 'surprise') finish([]);
      });
      ov.addEventListener('click', function (e) { if (e.target === ov) finish([]); });
    });
  }

  /* ---------------- Mode switch / open / close ---------------- */
  async function switchMode(mode, force) {
    if (curId) { finishCurrent(); curId = ''; }
    try { $('vr').classList.toggle('vr-flow', mode === 'music'); } catch (e) {}
    D.querySelectorAll('.vr-tab').forEach(function (t) { t.classList.toggle('on', t.dataset.m === (mode === 'saved' ? 'for-you' : mode)); });
    if (mode === 'nearby') mode = 'for-you';
    if (mode === 'following') {
      /* newest first, so it is rebuilt every time you open the tab; channel Shorts load in the background and are slotted in as they arrive */
      var have = false; learnFollowCids(); var cs0 = followCidSet(); catalog.forEach(function (v) { if (!have && isFollowedV(v, cs0)) have = true; });
      var pf = prepareFollowing(!!force); pf.then(function (n) { if (n) appendFollowing(); paintFollowDot(); });
      if (!have && (follows.size || ytLinked())) { $('vr').classList.add('is-buffering'); await Promise.race([pf, delay(7000)]); }
      await startSession(mode, true); await show(sess.idx || 0); paintFollowDot(); return;
    }
    if (mode === 'music') {   /* official-label songs: fetched on first use, then kept */
      await startSession(mode, !!force);
      if (!sess.queue.length) { $('vr').classList.add('is-buffering'); try { await Promise.race([refill('music', true, { mode: 'music' }), delay(9000)]); } catch (e) {} await startSession(mode, true); }
      await show(sess.idx || 0); paintFollowDot(); refill('music', false, { mode: 'music' }); return;
    }
    await startSession(mode, !!force); await show(sess.idx || 0); paintFollowDot();
  }
  function build() {
    if ($('vr')) return;
    var r = el('div', 'vr');
    r.id = 'vr'; r.setAttribute('role', 'dialog'); r.setAttribute('aria-label', 'Reels');
    r.innerHTML = '<div class="vr-stage" id="vrStage"><div class="vr-layer vr-prev" id="vrPrev"></div><div class="vr-layer vr-cur" id="vrCur"><div class="vr-yt" id="vrYt"></div></div><div class="vr-layer vr-next" id="vrNext"></div></div>'
      + '<div class="vr-touch" id="vrTouch"></div><div class="vr-spin" aria-hidden="true"></div><div class="vr-pause" aria-hidden="true">▶</div>'
      + '<div class="vr-shade"></div>'
      + '<div class="vr-top"><button class="vr-ib" id="vrClose" aria-label="Back"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><div class="vr-tabs"><button class="vr-tab on" data-m="for-you">For You</button><button class="vr-tab" data-m="following">Following</button></div><button class="vr-ib" id="vrSnd" aria-label="Sound"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h4l5 4v-13l-5 4z" fill="currentColor"/><path class="w1" d="M16.5 9a4 4 0 010 6"/><path class="w2" d="M19 6.5a7.5 7.5 0 010 11"/><path class="mu" d="M16 9l5 6M21 9l-5 6"/></svg></button></div>'
      + '<div class="vr-side"><button class="vr-act vr-act-follow" id="vrFollowRail" aria-label="Follow" aria-pressed="false"><span class="vr-av" aria-hidden="true">?</span><em aria-hidden="true">+</em><b>Follow</b></button><button class="vr-act" id="vrLike" aria-label="Like"><i><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9-9.4C2 8 4 5 7 5c2 0 3.5 1.2 5 3 1.5-1.8 3-3 5-3 3 0 5 3 4 6.1-1.5 4.8-9 9.4-9 9.4z"/></svg></i><b>Like</b></button><button class="vr-act" id="vrSave" aria-label="Save"><i><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 4h12v17l-6-4.5L6 21z"/></svg></i><b>Save</b></button><button class="vr-act" id="vrShare" aria-label="Share"><i><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 4L10 14M21 4l-6.5 17-3.5-7.5L3.5 10z"/></svg></i><b>Share</b></button><button class="vr-act" id="vrTog" aria-label="Watch together"><i><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c.5-3.6 3-5.5 6-5.5s5.5 1.9 6 5.5"/><path d="M16 5.2a3 3 0 010 5.6M18.5 14.8c1.6.8 2.7 2.5 3 5.2"/></svg></i><b>Together</b></button><button class="vr-act" id="vrMore" aria-label="More"><i><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/></svg></i><b>More</b></button></div>'
      + '<div class="vr-info"><div class="vr-who"><b id="vrCreator"></b><button id="vrFollow" class="vr-follow">Follow</button></div><div class="vr-cap" id="vrCaption"></div><div class="vr-tags" id="vrTags"></div><div class="vr-why" id="vrWhy" hidden></div><div class="vr-aud" id="vrAudio"></div></div>'
      + '<div class="vr-prog"><i id="vrBar"></i></div>'
      + '<div class="vr-empty"><div>🎬</div><p id="vrEmptyMsg"></p><button class="vr-primary" id="vrEmptyAdd">Add Shorts links</button></div>';
    D.body.appendChild(r);
    $('vrClose').onclick = close; $('vrSnd').onclick = function () { setSound(!cfg.sound); }; $('vrLike').onclick = function () { likeCurrent(false); };
    $('vrSave').onclick = saveCurrent; $('vrShare').onclick = openShare; $('vrMore').onclick = openMore; $('vrFollow').onclick = followCurrent; $('vrFollowRail').onclick = followCurrent;
    $('vrTog').onclick = function () { togetherStart(catalog.get(curId)); }; $('vrEmptyAdd').onclick = openAdd;
    $('vrTags').addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-t]'); if (b) moreLike(b.dataset.t); });
    (function () { var tb = r.querySelector('.vr-tabs'); if (tb && !tb.querySelector('[data-m="music"]')) { var mb = el('button', 'vr-tab'); mb.dataset.m = 'music'; mb.textContent = 'Music'; tb.appendChild(mb); } })();
    r.querySelectorAll('.vr-tab').forEach(function (t) { t.onclick = function () { switchMode(t.dataset.m); }; });
    wireGestures();
  }
  var opening = 0, openGen = 0;   /* a token, not a flag: closing during start-up cancels that start-up, and the next open() is never ignored */
  async function open(opts) {
    if (opening) return; var my = opening = ++openGen, gone = function () { return my !== openGen; };
    try {
      if (!me()) { toast('Sign in first.', 'error'); return; }
      build(); cfg = loadSettings(); await Store.open();
      var p = await Store.get('kv', 'profile');
      profile = (p && p.v === SCHEMA) ? fixProfile(p) : freshProfile();   /* never carry another account's profile over */
      decayProfile(); preloaded = {};
      history = new Map((await Store.all('history')).map(function (h) { return [h.id, h]; }));
      hidden = new Set(await Store.all('hidden'));
      saved = new Set(await Store.all('saved')); follows = new Set((await Store.get('kv', 'follows')) || []); followCid = (await Store.get('kv', 'followCids')) || {};
      await loadCatalog(); trimHistory(); if (gone()) return;
      $('vr').classList.add('open'); D.documentElement.classList.add('vr-open'); $('vrSnd').classList.toggle('off', !cfg.sound);
      try { if (W.VNFx) VNFx.stop(); } catch (_) {}   /* the mood canvas sleeps while Reels play (it comes back on close) */
      if (!profile.onb && profile.n < 3 && !Object.keys(profile.topic).length) {
        var picks = await pickInterests(); profile.onb = 1; if (picks.length) R.seed(profile, picks, 0.8); Store.put('kv', 'profile', profile);
      } else if (!profile.onb) profile.onb = 1;
      if (cfg.online && W.VNReelsFeed) {
        if (catalog.size < 12) {   /* empty / tiny: get the first Shorts BEFORE the first frame, but never wait more than 8 s */
          $('vr').classList.add('is-buffering'); var first, got = new Promise(function (res) { first = res; }), pr = refill('open', true, { need: 30, onFirst: first });
          await Promise.race([got, pr, delay(8000)]); if (gone()) return;
        } else if (now() - VNReelsFeed.lastFetchAt() > 20 * 60e3) setTimeout(function () { refill('open'); }, 1500);   /* has plenty: top up quietly in the background */
      }
      var want = opts && opts.id && catalog.has(opts.id) ? opts.id : null; allowId = want || '';
      await startSession('for-you', !!(opts && opts.fresh)); if (gone()) return;
      if (want) { var at = sess.queue.indexOf(want); if (at < 0) { sess.queue.unshift(want); at = 0; } sess.idx = at; }
      D.querySelectorAll('.vr-tab').forEach(function (t) { t.classList.toggle('on', t.dataset.m === 'for-you'); });
      await show(sess.idx || 0); if (gone()) return;
      if (follows.size) setTimeout(function () { prepareFollowing(false).then(function (n) { if (n) paintFollowDot(); }); paintFollowDot(); }, 2500);
    } finally { if (opening === my) opening = 0; }
  }
  function trimHistory() {   /* keep local data small: drop records older than 90 days */
    var cut = now() - 90 * DAY; history.forEach(function (h, id) { if (h.lastShown && h.lastShown < cut && !h.liked) { history.delete(id); Store.del('history', id); } });
  }
  function close() {
    openGen++; opening = 0;
    if (curId) { finishCurrent(); } curId = '';
    try { player && player.destroy(); } catch (_) {} player = null; playing = false; clearTimeout(tickT);
    var r = $('vr'); if (r) { r.classList.remove('open', 'is-playing', 'is-buffering', 'paused', 'held'); var y = $('vrYt'); if (y) y.innerHTML = ''; }
    D.documentElement.classList.remove('vr-open'); closeSheet(); Store.put('kv', 'profile', profile); Store.close();
    try { if (W.VN12 && VN12.applyMood) VN12.applyMood(); } catch (_) {}
  }
  D.addEventListener('visibilitychange', function () {
    if (!$('vr') || !$('vr').classList.contains('open') || !player) return;
    try { if (D.hidden) { accrue(); player.pauseVideo(); } else if (!userPaused) player.playVideo(); } catch (_) {}
  });
  /* opening a shared reel link:  …/#reel=<id> */
  function checkHash() { var m = /[#&]reel=([\w-]{11})/.exec(location.hash || ''); if (m && me()) { try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {} open({ id: m[1] }); } }
  W.addEventListener('hashchange', checkHash); setTimeout(checkHash, 2500);

  try { if (W.VNReelsFeed) VNReelsFeed.setLangPolicy(policy); } catch (_) {}
  W.VN135X = W.VN135X || {}; W.VN135X.reelLangs = async function () { await open(); openLangs(); };   /* Settings > "Reel languages" */
  W.VNReels = { langPolicy: policy, langOK: langOK, openLangs: function () { openLangs(); }, langsChanged: langsChanged, open: open, close: close, addLinks: addLinks, _state: function () { return { sess: sess, profile: profile, catalog: catalog.size }; }, _engine: { feedback: feedback, followBoost: followBoost, rebuildUpcoming: rebuildUpcoming, sig: sig, buildFeed: buildFeed, parseLink: parseLink, diversify: diversify, score: score, interestOf: interestOf, ingest: ingest, planState: planState, refill: refill, prepare: prepare, readContext: readContext, moreLike: moreLike, catalog: catalog, history: history, profile: function () { return profile; }, setProfile: function (p) { profile = fixProfile(p); relDirty = true; } } };
})();
