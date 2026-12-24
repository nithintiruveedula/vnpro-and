/* =========================================================
   VNmessenger v127 — Reels feed: where new Shorts come from.
   Talks to the project's own Supabase Edge Function `reels-feed` (v20): the YouTube key stays on the server, the function stores nothing.
   Ops used:  yt-uploads (Shorts of channels you like/follow, ~1 quota unit per channel)  ·  yt-feed (search by #hashtag / topic, 100 units, cached 30 min on the server)
              yt-rss (no key, no quota: public channel feeds)  ·  yt-chart (trending, only with a known country)
   What it asks for (see plan()):  your strongest interests as #hashtags · channels you liked or follow · what is going on around you right now
              (festival, weather, time of day: VNContext) · your area (only when you turned location on) · a cold-start mix.
   Steering is by LANGUAGE (relevanceLanguage), not by country. Country is only sent for "trending" and only when location is on.
   Quota care: a per-day search budget on this phone, a per-query cache (nothing is asked twice within its TTL), a 6 h back-off after a
   "quota" answer, and the keyless RSS path when the key or quota is not available.
   Device-only keys (never synced, see vn-sync.js): vnreels_dev_bud · vnreels_dev_q · vnreels_dev_quota · vnreels_dev_nokey · vnreels_dev_last
========================================================= */
(function () {
  'use strict';
  if (window.VNReelsFeed) return;
  var W = window, DAY = 864e5, HOUR = 36e5;
  var YTID = /^[\w-]{11}$/, UC = /^UC[\w-]{22}$/;
  var MAX_SEARCH_PER_DAY = 14, MAX_UPLOAD_CALLS_PER_DAY = 60, MIN_GAP_MS = 2500;
  var TTL = { chan: 15 * 60e3, related: 2 * HOUR, tag: 8 * HOUR, ctx: 3 * HOUR, local: 8 * HOUR, explore: 8 * HOUR, uploads: 45 * 60e3, rss: 30 * 60e3, chart: 6 * HOUR };

  var now = function () { return Date.now(); };
  var lsGet = function (k) { try { return localStorage.getItem(k); } catch (_) { return null; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); } catch (_) {} };
  var jget = function (k, d) { try { var v = JSON.parse(lsGet(k) || 'null'); return v == null ? d : v; } catch (_) { return d; } };
  var day = function () { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  function hash(s) { var h = 5381; s = String(s); for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return Math.abs(h); }

  /* ---------------- tags: hashtags + YouTube tags, cleaned ---------------- */
  var STOP = {}; ('shorts short youtubeshorts ytshorts youtubeshort shortvideo shortvideos shortsvideo shortsfeed shortsyoutube shortsviral viral trending trend fyp foryou foryoupage explore subscribe like share comment follow video videos youtube reels reel tiktok instagram new latest hd 4k 2024 2025 2026 2027 yt ytshort short_video').split(' ').forEach(function (w) { STOP[w] = 1; });
  function cleanTag(t) {
    t = String(t || '').toLowerCase().replace(/^#+/, '').replace(/[\s_-]+/g, '').replace(/[^\p{L}\p{N}]/gu, '');
    return t.length >= 2 && t.length <= 24 && !STOP[t] && !/^\d+$/.test(t) ? t : '';
  }
  /* order matters: tags the job asked for first (they are what the feed learns from), then #hashtags in the title, then YouTube's own tags */
  function extractTags(title, ytTags, first) {
    var out = [], seen = {}, add = function (t) { t = cleanTag(t); if (t && !seen[t]) { seen[t] = 1; out.push(t); } };
    (first || []).forEach(add);
    var re = /#([\p{L}\p{N}_]{2,30})/gu, m, n = 0; while ((m = re.exec(title || '')) && n++ < 12) add(m[1]);
    (ytTags || []).slice(0, 10).forEach(add);
    return out.slice(0, 8);
  }
  /* ---------------- v149: #language hashtags ----------------
     Strict languages are found the way people tag their Shorts: by #language hashtag (#telugu, #hindireels, #tamilshorts ...).
     LH   = the hashtag words for each language (first one is the main one, used in searches)
     TAGLANG = every hashtag form that says "this Short is in <language>" (tag, tag+shorts, tag+reels, tag+song ...)
     A Short whose own hashtags / YouTube tags / title hashtags carry one of these is in that language, even when its title is written in English letters. */
  var LH = { en: ['english'], hi: ['hindi', 'bollywood'], te: ['telugu', 'tollywood'], ta: ['tamil', 'kollywood'], kn: ['kannada', 'sandalwood'], ml: ['malayalam', 'mollywood'], bn: ['bengali', 'bangla'], mr: ['marathi'], gu: ['gujarati'], pa: ['punjabi'], ur: ['urdu'],
    es: ['spanish', 'espanol'], pt: ['portuguese', 'portugues'], fr: ['french', 'francais'], ar: ['arabic'], id: ['indonesian', 'indonesia'], ja: ['japanese'], ko: ['korean'], tr: ['turkish'], ru: ['russian'] };
  var TAGLANG = (function () {
    var o = {}, suf = ['', 'shorts', 'short', 'reels', 'reel', 'video', 'videos', 'song', 'songs', 'status', 'comedy', 'trending', 'viral', 'shortvideo', 'shortsvideo', 'whatsappstatus', 'memes'];
    Object.keys(LH).forEach(function (c) { LH[c].forEach(function (n) { suf.forEach(function (s) { o[n + s] = c; }); }); });
    return o;
  })();
  function tagLang(it) {
    var list = (it && it.tags || []).slice(), t = String(it && it.title || ''), re = /#([\p{L}\p{N}_]{2,30})/gu, m, n = 0;
    while ((m = re.exec(t)) && n++ < 12) list.push(m[1]);
    for (var i = 0; i < list.length; i++) { var k = String(list[i] || '').toLowerCase().replace(/^#+/, '').replace(/[\s_-]+/g, ''); if (TAGLANG[k]) return TAGLANG[k]; }
    return '';
  }
  /* ---------------- v144: language of a Short (strict Reel languages) ----------------
     detect(item) -> { code, alt, via }   via: 'tag' (YouTube's own audio/default language) | 'hashtag' (#telugu, #hindireels ...) | 'script' (Unicode range of the title) | 'text' (Latin-script words) | '' (unknown)
     pass(item, pol) -> true when pol.strict is off, or the item's language is one of pol.langs. UNKNOWN IS NOT A MATCH in strict mode.
     Limits: Latin-script Hinglish / Tanglish / Tenglish is only caught through marker words (kya, nuvvu, romba...) or a YouTube language tag; a romanised
     title with none of them reads as English. Devanagari is Hindi/Marathi/Nepali, Arabic script is Arabic/Urdu/Persian (they match each other). */
  var LC = (function () {
    var SCR = [['te', /[ఀ-౿]/g], ['kn', /[ಀ-೿]/g], ['ta', /[஀-௿]/g], ['ml', /[ഀ-ൿ]/g], ['bn', /[ঀ-৿]/g], ['gu', /[઀-૿]/g], ['pa', /[਀-੿]/g],
      ['hi', /[ऀ-ॿ]/g], ['ar', /[؀-ۿݐ-ݿ]/g], ['ja', /[぀-ヿ]/g], ['ko', /[가-힯ᄀ-ᇿ]/g], ['ru', /[Ѐ-ӿ]/g], ['zh', /[一-鿿]/g], ['th', /[฀-๿]/g], ['el', /[Ͱ-Ͽ]/g], ['he', /[֐-׿]/g]];
    var GROUP = { hi: ['hi', 'mr', 'ne'], ar: ['ar', 'ur', 'fa'] };
    var W = function (s) { var o = {}; s.split(' ').forEach(function (w) { o[w] = 1; }); return o; };
    var STRONG = { hi: W('hindi bollywood kya nahi nahin hain yaar pyaar zindagi bahut kaise mujhe tumhe hamare bhabhi ladki ladka dekho'), te: W('telugu tollywood nuvvu nenu meeru enti ledu undi chala kosam ayindi vachindi cheppandi ammayi abbayi'),
      ta: W('tamil kollywood thalapathy vanakkam romba semma nanba machan machi enna panra ungal naan pannunga thala'), kn: W('kannada sandalwood namma yaake gottilla chennagide beku swalpa'), ml: W('malayalam mollywood enthu ninte aanu chetta chechi adipoli'),
      bn: W('bangla bengali kemon tomar amar bhalo'), mr: W('marathi aahe tumhi majha mazha kasa'), gu: W('gujarati chhe tamne'), pa: W('punjabi paaji veere kithe haanji'), ur: W('urdu') };
    var WEAK = { hi: W('hai bhai mera meri tera teri aur aaj abhi ghar wala wali kaun kyun sab kuch acha accha toh bhi hum tum dil desi mat karo ka ki ke ko se mein ye yeh woh'), te: W('ela mana anna babu oka ikkada akkada ante ani naa nee emi kani'),
      ta: W('illa iru nalla mela paaru sollu kadhal'), mr: W('kay mala tula') };
    var FOREIGN = { es: W('de la el que los las una para con por esto muy como pero del se lo un es en y mi tu'), pt: W('que nao não para com uma voce você muito isso mas os as do da em um'), fr: W('le la les des une est pas pour avec dans sur qui mais très vous nous je du au ce cette'),
      id: W('yang dan di ini itu aku kamu tidak untuk dengan dari ada saya nggak gak banget lucu lagi'), tr: W('bir ve bu çok için icin ile var yok ben sen değil') };
    var EN = W('the and is you to of in for with my this how when what that it on are was i me we your he she they not but all so if just new best funny video cute what why who can will do be at by from or an as our their its has have had');
    var NORM = { iw: 'he', 'in': 'id', jw: 'jv', mo: 'ro' };
    function norm(c) { c = String(c == null ? '' : c).toLowerCase().split(/[-_]/)[0]; c = NORM[c] || c; return /^[a-z]{2,3}$/.test(c) && c !== 'und' && c !== 'zxx' && c !== 'mis' && c !== 'mul' ? c : ''; }
    function hits(words, set) { var n = 0, seen = {}; for (var i = 0; i < words.length; i++) if (set[words[i]] === 1 && !seen[words[i]]) { seen[words[i]] = 1; n++; } return n; }
    function detect(it) {
      var title = String(it && it.title || '').replace(/&amp;/g, '&').replace(/#?\b(?:youtube)?(?:shorts?|viral|fyp|trending|reels?|foryou|ytshorts|subscribe)\b/gi, ' '), tag = norm(it && it.lang), best = '', bestN = 0, k, m;
      var counts = {}; SCR.forEach(function (s) { m = title.match(s[1]); if (m) counts[s[0]] = m.length; });
      if (counts.ja) delete counts.zh;
      for (k in counts) if (counts[k] > bestN) { best = k; bestN = counts[k]; }
      if (best) {
        if (best === 'hi') { var mr = /(आहे|नाही|मराठी|तुम्ही|माझ|काय)/.test(title), hi = /(है|हैं|नहीं|हिंदी|हिन्दी|क्या|का |की |के )/.test(title); if (mr && !hi) return { code: 'mr', alt: ['mr'], via: 'script' }; if (hi && !mr) return { code: 'hi', alt: ['hi'], via: 'script' }; }
        if (best === 'ar' && /[ٹڈڑںھہے]/.test(title)) return { code: 'ur', alt: ['ur'], via: 'script' };
        return { code: best, alt: GROUP[best] || [best], via: 'script' };
      }
      var latin = (title.match(/[A-Za-zÀ-ɏ]/g) || []).length;
      if (tag) return { code: tag, alt: [tag], via: 'tag' };
      var hl = tagLang(it); if (hl) return { code: hl, alt: GROUP[hl] || [hl], via: 'hashtag' };   /* v149: #telugu / #hindireels ... */
      if (latin < 3) return { code: '', alt: [], via: '' };
      var words = title.toLowerCase().replace(/#/g, ' ').match(/[a-zÀ-ɏ']+/g) || [], scores = {}, c;
      for (c in STRONG) { var s = hits(words, STRONG[c]), w = WEAK[c] ? hits(words, WEAK[c]) : 0; if (s >= 1 || w >= 2) scores[c] = s * 2 + w; }
      for (c in FOREIGN) { var f = hits(words, FOREIGN[c]); if (f >= 2) scores[c] = f; }
      var top = '', topN = 0; for (c in scores) if (scores[c] > topN) { top = c; topN = scores[c]; }
      var en = hits(words, EN);
      if (top && topN >= en) return { code: top, alt: [top], via: 'text' };
      if (!top && /[À-ɏ]/.test(title) && !en) return { code: '', alt: [], via: '' };
      return { code: 'en', alt: ['en'], via: 'text' };
    }
    function polLangs(pol) { return (pol && pol.langs || []).map(norm).filter(Boolean); }
    function pass(it, pol) {
      if (!pol || !pol.strict) return true;
      var want = polLangs(pol); if (!want.length) return true;   /* nothing chosen: nothing to enforce */
      var d = detect(it); if (!d.code) return false;
      for (var i = 0; i < d.alt.length; i++) if (want.indexOf(d.alt[i]) >= 0) return true;
      return false;
    }
    function filter(list, pol) { return (list || []).filter(function (x) { return pass(x, pol); }); }
    return { detect: detect, pass: pass, filter: filter, norm: norm };
  })();

  function decode(s) { return String(s == null ? '' : s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"); }
  function normalize(r, job) {
    if (!r || !YTID.test(r.vid || '')) return null;
    var tags = extractTags(r.title, r.tags, job && job.tags);
    return { id: r.vid, title: decode(r.title).slice(0, 140), creator: decode(r.channel).slice(0, 60) || 'Unknown', cid: UC.test(r.cid || '') ? r.cid : '', tags: tags.length ? tags : ['general'],
      dur: +r.dur || 0, lang: LC.norm(r.lang), pub: Date.parse(r.published || '') || 0, views: +r.views || +(r.statistics && r.statistics.viewCount) || 0, likes: +r.likes || +(r.statistics && r.statistics.likeCount) || 0,
      topic: (job && job.topic && /^[\w-]{2,24}$/.test(job.topic)) ? job.topic : '', src: (job && job.kind) || '', why: (job && job.why) || '', loc: (job && job.loc) || '', rem: 1, addedAt: now() };
  }

  /* ---------------- budget / cache / back-off (this phone only) ---------------- */
  function bud() { var b = jget('vnreels_dev_bud', null); if (!b || b.d !== day()) b = { d: day(), s: 0, u: 0 }; return b; }
  function spend(kind) { var b = bud(); if (kind === 'search') b.s++; else if (kind === 'uploads') b.u++; lsSet('vnreels_dev_bud', JSON.stringify(b)); }
  function seenAt(key) { var q = jget('vnreels_dev_q', {}); return q[key] || 0; }
  function markSeen(key) {
    var q = jget('vnreels_dev_q', {}); q[key] = now(); var ks = Object.keys(q);
    if (ks.length > 80) { ks.sort(function (a, b) { return q[a] - q[b]; }).slice(0, ks.length - 60).forEach(function (k) { delete q[k]; }); }
    lsSet('vnreels_dev_q', JSON.stringify(q));
  }
  var quotaUntil = function () { return +lsGet('vnreels_dev_quota') || 0; };
  var noKeyUntil = function () { return +lsGet('vnreels_dev_nokey') || 0; };
  var last = { code: '', detail: '', at: 0 };
  /* v144: strict Reel languages. js/vn-reels.js registers a provider () -> { strict, langs }. With none registered nothing is filtered (old behaviour). */
  var polFn = null, LANGOPS = { 'yt-feed': 1, 'yt-uploads': 1, 'yt-rss': 1, 'yt-chart': 1 };
  function pol() { try { var p = polFn && polFn(); if (p && p.strict) { var l = (p.langs || []).map(LC.norm).filter(Boolean); if (l.length) return { strict: true, langs: l }; } } catch (e) {} return { strict: false, langs: [] }; }
  function jkey(j) { var p = pol(); return p.strict ? j.key + '|L:' + p.langs.slice().sort().join('+') : j.key; }   /* a language change never hits "asked recently" */
  function clearCache() { ['vnreels_dev_q', 'vnreels_dev_last'].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} }); }

  /* v149: language hashtag searches. A search that asked for "#telugu" + relevanceLanguage=te is trusted for Shorts whose own language cannot be read
     (English-letter titles, emoji titles). A clear signal (script, YouTube language tag, a different hashtag) always wins. Shorts from creators you follow
     are never dropped for an unreadable language either. */
  function langName(c) { var n = (LH[c] || [])[0] || c; return n.charAt(0).toUpperCase() + n.slice(1); }
  function withLang(j, lang) {
    var p = pol(); if (!p.strict || !lang || lang === 'en' || !LH[lang] || !j || j.op !== 'yt-feed' || j.kind === 'music' || !j.params || !j.params.q) return j;
    var add = '#' + LH[lang][0], q = String(j.params.q);
    if (q.toLowerCase().indexOf(add) >= 0 || (q + ' ' + add).length > 150) { j.langTag = j.langTag || lang; return j; }
    j.params = Object.assign({}, j.params, { q: q + ' ' + add }); j.key += ':h'; j.langTag = lang; return j;
  }
  function trust(n, j, P) {
    var c = j.langTag || ((j.kind === 'uploads' || j.kind === 'rss') && P.langs.length ? P.langs[0] : ''); if (!c) return n;
    var d = LC.detect(n); if (!d.code || (d.via === 'text' && d.code === 'en')) n.lang = c;
    return n;
  }

  /* ---------------- the call ---------------- */
  var lastCallAt = 0;
  function endpoint() { try { return (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '') + '/functions/v1/reels-feed'; } catch (_) { return ''; } }
  function anon() { try { return typeof SUPABASE_ANON_KEY !== 'undefined' ? SUPABASE_ANON_KEY : ''; } catch (_) { return ''; } }
  function configured() { return !!endpoint() && endpoint().indexOf('http') === 0; }
  function call(op, params, timeoutMs) {
    if (!configured()) return Promise.resolve({ ok: false, code: 'config', detail: 'no backend address' });
    var ctl = typeof AbortController === 'function' ? new AbortController() : null, to = setTimeout(function () { try { ctl && ctl.abort(); } catch (_) {} }, timeoutMs || 22000), key = anon();
    return fetch(endpoint(), { method: 'POST', signal: ctl ? ctl.signal : undefined, headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + key }, body: JSON.stringify({ op: op, params: params }) })
      .then(function (r) { clearTimeout(to); if (r.status === 404) return { ok: false, code: 'missing' }; if (r.status === 401 || r.status === 403) return { ok: false, code: 'gateway', detail: 'HTTP ' + r.status }; if (!r.ok) return { ok: false, code: 'upstream', detail: 'HTTP ' + r.status }; return r.json(); })
      .then(function (j) { return j && typeof j === 'object' ? j : { ok: false, code: 'upstream' }; })
      .catch(function () { clearTimeout(to); return { ok: false, code: 'net' }; });
  }

  /* ---------------- planning: what is worth asking for right now ---------------- */
  /* v135: langs arrive most-liked first - 50% / 30% / 20% instead of an even split */
  function pickLang(langs, key) { langs = langs && langs.length ? langs : ['en']; try { if (window.VNX && VNX.get('x_reelsStrictLang') === true) return langs[0]; } catch (e) {} var n = Math.min(langs.length, 3), r = hash(key) % 10; return langs[n === 1 ? 0 : n === 2 ? (r < 6 ? 0 : 1) : (r < 5 ? 0 : r < 8 ? 1 : 2)]; }
  function hashtagQuery(tag) { return '#' + tag.replace(/\s+/g, '') + ' #shorts'; }
  function isoDaysAgo(n) { return new Date(now() - n * DAY).toISOString().replace(/\.\d+Z$/, 'Z'); }
  /* st: { interests:[[tag,score]], creators:[{cid,name,score}], ctx:[{topic,q,why,w}], local:[{topic,q,why,w,loc}], langs:[], mode, cc, cold } */
  /* v145: official labels / production houses only (exact-ish channel names; fan uploads and re-uploads never match) */
  var OFFICIAL = /^(saregama( music)?( (tamil|telugu|kannada|malayalam|bengali|marathi|punjabi|hindi|bhojpuri|gujarati|haryanvi|carvaan))?|saregama (hum bhojpuri|tamil|telugu)|t-?series( (tamil|telugu|kannada|malayalam|bhakti sagar|regional|apna punjab|haryanvi|bhojpuri|marathi|bengali))?|mango music( (telugu|tamil))?|aditya music|lahari music|zee music company|zee music (south|marathi|bangla)|sony music (india|south)|think music( india)?|speed records|tips( (music|punjabi|films))?|eros now music|times music|yrf|yash raj films|dharma productions|hombale films|geetha arts|mythri movie makers|lyca productions|sun tv|sun music|vevo|universal music india|warner music india|t-series hamar bhojpuri|jio studios|star music|think music|ar rahman|anirudh|sony music south|muzik247|junglee music|pen music|pen movies|ptc punjabi|white hill music|desi melodies|rajshri|goldmines|shemaroo( filmi gaane)?|venus|bhushan kumar|divo music|kannada (aanand audio|anand audio)|anand audio|a2 music|madhu audio|lahari|millennium audios|sri balaji video|volga video|sri venkateswara|aditya movies)( \(?official\)?)?( vevo)?$/i;
  function isOfficial(n) { n = String(n || '').trim().replace(/\s*(-|–)\s*topic$/i, '').replace(/\s*official( channel)?$/i, ''); return OFFICIAL.test(n) || /vevo$/i.test(n); }
  var LABELS = ['Saregama Music', 'T-Series', 'Mango Music', 'Aditya Music', 'Lahari Music', 'Zee Music Company', 'Sony Music South', 'Think Music', 'Speed Records', 'Tips Official', 'Hombale Films', 'Geetha Arts'];
  function plan(st) {
    st = st || {}; var jobs = [], langs = st.langs, mode = st.mode || 'for-you';
    if (mode === 'music') {   /* the Music tab's likes first, then rotating official labels */
      (st.musicQ || []).slice(0, 8).forEach(function (q, i) { var lang = pickLang(langs, q); jobs.push({ kind: 'music', op: 'yt-feed', params: { q: q + ' official song #shorts', relevanceLanguage: lang, order: 'relevance', maxResults: 25 }, key: 'mu:' + q + ':' + lang, ttl: TTL.tag, why: i < (st.musicLiked || 0) ? 'Because you liked it in Music' : 'Official label', tags: ['music'], topic: 'music', cost: 'search', prio: i, official: true }); });
      return jobs;
    }
    /* 1. channels you like or follow: cheapest, always real Shorts, newest first */
    var chans = (st.creators || []).filter(function (c) { return UC.test(c.cid || ''); }).sort(function (a, b) { return (b.score || 0) - (a.score || 0); }).slice(0, 12);
    if (chans.length && mode !== 'nearby') {
      var ids = chans.map(function (c) { return c.cid; });
      jobs.push({ kind: 'uploads', op: 'yt-uploads', params: { channels: ids.join(','), maxResults: 8 }, key: 'up:' + hash(ids.slice().sort().join()), ttl: TTL.uploads, why: 'From a creator you like', tags: [], cost: 'uploads', prio: 1 });
    }
    /* 2. around you: only when the person turned location on (VNContext hands out local phrases only then) */
    (st.local || []).slice(0, mode === 'nearby' ? 3 : 1).forEach(function (h, i) {
      var q = /shorts/i.test(h.q) ? h.q : h.q + ' shorts', loc = h.loc || '';
      jobs.push({ kind: 'local', op: 'yt-feed', params: { q: q, relevanceLanguage: pickLang(langs, q), order: 'relevance', maxResults: 20 }, key: 'lc:' + q + ':' + pickLang(langs, q), ttl: TTL.local, why: h.why, tags: ['nearby', h.topic === 'local' ? '' : h.topic].filter(Boolean), loc: loc, cost: 'search', prio: mode === 'nearby' ? 0 : 3 + i });
    });
    if (mode === 'nearby') return jobs.sort(function (a, b) { return a.prio - b.prio; });
    /* 3. what is going on right now: festival, weather, time of day (strongest hint first) */
    (st.ctx || []).filter(function (h) { return h.w >= 0.6; }).slice(0, 1).concat((st.ctx || []).filter(function (h) { return h.w < 0.6; }).slice(0, 1)).forEach(function (h, i) {
      var q = /shorts/i.test(h.q) ? h.q : h.q + ' shorts', fest = h.w >= 0.8;
      var p = { q: q, relevanceLanguage: pickLang(langs, q), order: fest ? 'date' : 'relevance', maxResults: 20 }; if (fest) p.publishedAfter = isoDaysAgo(21).slice(0, 10) + 'T00:00:00Z';
      jobs.push({ kind: 'ctx', op: 'yt-feed', params: p, key: 'cx:' + q + ':' + p.relevanceLanguage + (fest ? ':d' : ''), ttl: TTL.ctx, why: h.why, tags: [h.topic], cost: 'search', prio: h.w >= 0.6 ? 2 : 6.5 });   /* a festival / weather hint outranks taste; a plain time-of-day hint only after your top interests */
    });
    /* 4a. v129 suggestor mix (45 % exploit / 25 % related / 30 % explore, see VNReelRec.refillPlan): each entry is one search with a topic + modifier */
    if (st.mix && st.mix.length) {
      st.mix.forEach(function (m, i) {
        var lang = pickLang(langs, m.q), order = m.kind === 'related' ? 'relevance' : (Math.floor(now() / (8 * HOUR)) + i) % 2 ? 'date' : 'relevance';
        jobs.push({ kind: 'tag', op: 'yt-feed', params: { q: m.q, relevanceLanguage: lang, order: order, maxResults: 25 }, key: 'mx:' + m.q + ':' + lang + ':' + order, ttl: m.kind === 'related' ? TTL.related : TTL.tag, why: m.why, topic: m.topic, tags: [m.topic].concat((m.tags || []).filter(function (t) { return t !== m.topic; })).slice(0, 3), cost: 'search', prio: m.kind === 'exploit' ? 4 + i * 0.1 : m.kind === 'related' ? 4.5 + i * 0.1 : 7 + i * 0.1 });
      });
    }
    /* 4. your strongest interests as #hashtags (a little random, so the feed does not always ask for the same three) */
    var ints = st.mix ? [] : (st.interests || []).slice(0, 8), pool = ints.slice(), chosen = 0, seed = hash(day() + (st.salt || ''));
    while (pool.length && chosen < 6) {
      var k = Math.min(pool.length - 1, Math.floor(Math.pow((hash(seed + ':' + chosen + ':' + pool.length) % 1000) / 1000, 1.6) * pool.length)), it = pool.splice(k, 1)[0]; chosen++;
      var order = Math.floor(now() / (8 * HOUR)) % 2 ? 'date' : 'relevance', lang = pickLang(langs, it[0]);
      jobs.push({ kind: 'tag', op: 'yt-feed', params: { q: hashtagQuery(it[0]), relevanceLanguage: lang, order: order, maxResults: 25 }, key: 'tg:' + it[0] + ':' + lang + ':' + order, ttl: TTL.tag, why: 'Because you like #' + it[0], tags: [it[0]], cost: 'search', prio: 4 + chosen });
    }
    /* 5. cold start (nothing learned yet): the picked interests, else random different topics (st.coldJobs from VNReelRec.coldTopics) */
    if (st.coldJobs && st.coldJobs.length) {
      st.coldJobs.forEach(function (m, i) { var lang = pickLang(langs, m.q); jobs.push({ kind: 'explore', op: 'yt-feed', params: { q: m.q, relevanceLanguage: lang, order: 'relevance', maxResults: 25 }, key: 'ex:' + m.q + ':' + lang, ttl: TTL.explore, why: m.why, topic: m.topic, tags: [m.topic], cost: 'search', prio: 3 + i * 0.1, cold: true }); });
    } else if (!st.mix && (st.cold || !ints.length)) {
      ['funny', 'music', 'food', 'travel'].forEach(function (t, i) {
        var lang = pickLang(langs, t);
        jobs.push({ kind: 'explore', op: 'yt-feed', params: { q: t + ' #shorts', relevanceLanguage: lang, order: 'relevance', maxResults: 20 }, key: 'ex:' + t + ':' + lang, ttl: TTL.explore, why: 'Popular right now', tags: [t], cost: 'search', prio: 8 + i });
      });
    }
    /* 5b. v149: strict languages: one dedicated "#language" search per round, rotating through the picked languages (#telugu #shorts, #teluguReels ...) */
    var PL = pol();
    if (PL.strict) {
      var lgs = PL.langs.filter(function (c) { return c !== 'en' && LH[c]; });
      if (lgs.length) {
        var rot = Math.floor(now() / (2 * HOUR)), lc = lgs[(rot + hash(st.salt || '')) % lgs.length], nm = LH[lc][0], vr = Math.floor(now() / (6 * HOUR)) % 3;
        var lq = ['#' + nm + ' #shorts', '#' + nm + 'reels #shorts', '#' + nm + ' trending #shorts'][vr], lo = Math.floor(now() / (8 * HOUR)) % 2 ? 'date' : 'relevance';
        jobs.push({ kind: 'tag', op: 'yt-feed', params: { q: lq, relevanceLanguage: lc, order: lo, maxResults: 25 }, key: 'lg:' + lc + ':' + vr + ':' + lo, ttl: TTL.tag, why: 'Popular in ' + langName(lc), tags: [], topic: '', langTag: lc, cost: 'search', prio: 3.5 });
      }
    }
    /* 6. keyless fallback for channels you follow (public RSS): used when the key / quota is unavailable */
    if (chans.length) jobs.push({ kind: 'rss', op: 'yt-rss', params: { channels: chans.slice(0, 8).map(function (c) { return c.cid; }).join(',') }, key: 'rs:' + hash(chans.map(function (c) { return c.cid; }).sort().join()), ttl: TTL.rss, why: 'From a creator you like', tags: [], cost: 'rss', prio: 20 });
    jobs.forEach(function (j) { if (!j.langTag && j.params && j.params.relevanceLanguage) withLang(j, j.params.relevanceLanguage); });   /* v149: strict: every topic search also carries the #language hashtag */
    return jobs.sort(function (a, b) { return a.prio - b.prio; });
  }

  /* ---------------- running jobs ---------------- */
  function canRun(j, force) {
    var keyed = j.cost !== 'rss', b = bud();
    if (keyed && now() < quotaUntil()) return 'quota';
    if (keyed && now() < noKeyUntil()) return 'no_key';
    if (j.cost === 'search' && b.s >= MAX_SEARCH_PER_DAY) return 'budget';
    if (j.cost === 'uploads' && b.u >= MAX_UPLOAD_CALLS_PER_DAY) return 'budget';
    if (!force && now() - seenAt(jkey(j)) < j.ttl) return 'fresh';
    return '';
  }
  function runJob(j, force, noGap) {
    var P, send, why = canRun(j, force); if (why) return Promise.resolve({ skipped: why });
    var wait = noGap ? 0 : Math.max(0, MIN_GAP_MS - (now() - lastCallAt)); if (!noGap) lastCallAt = now() + wait;
    return new Promise(function (r) { setTimeout(r, wait); }).then(function () {
      if (j.cost === 'search' || j.cost === 'uploads') spend(j.cost);
      P = pol(); send = P.strict && LANGOPS[j.op] && !(+lsGet('vnreels_dev_nolang') > now());
      return call(j.op, send ? Object.assign({}, j.params, { langs: P.langs.join(','), strict: '1' }) : j.params).then(function (res) {
        /* an older reels-feed (before v21) rejects the unknown `langs` field: ask the plain way and let the client filter below do the work */
        if (send && res && !res.ok && res.code === 'bad_request') { lsSet('vnreels_dev_nolang', String(now() + 6 * HOUR)); return call(j.op, j.params); }
        return res;
      });
    }).then(function (res) {
      last = { code: res.ok ? 'ok' : (res.code || 'upstream'), detail: res.detail || '', at: now() };
      if (!res.ok) {
        if (res.code === 'quota') lsSet('vnreels_dev_quota', String(now() + 6 * HOUR));
        else if (res.code === 'no_key' || res.code === 'bad_key' || res.code === 'config') { if (j.cost !== 'rss') lsSet('vnreels_dev_nokey', String(now() + 30 * 60e3)); }
        return { code: res.code || 'upstream', items: [] };
      }
      markSeen(jkey(j));
      var raw = (res.data && res.data.items) || [], items = [], dropped = 0;
      for (var i = 0; i < raw.length; i++) { var n = normalize(raw[i], j); if (!n) continue; if (j.official && !isOfficial(n.creator)) { dropped++; continue; } if (P.strict) trust(n, j, P); if (!LC.pass(n, P)) { dropped++; continue; } items.push(n); }   /* defensive: the client enforces it even when the server did not */
      return { code: 'ok', items: items, dropped: dropped };
    });
  }
  function noteFor(codes) {
    if (codes.ok) return '';
    if (codes.missing) return 'Reels needs the reels-feed function deployed in Supabase.';
    if (codes.no_key || codes.bad_key || codes.config) return 'The online feed is not set up on the server (YouTube key missing or blocked), so only Shorts already on this phone are shown.';
    if (codes.quota) return 'YouTube’s daily limit is used up. More Shorts arrive tomorrow; creators you follow still refresh.';
    if (codes.gateway) return 'The Shorts service refused the app (deploy reels-feed with --no-verify-jwt). Showing Shorts already on this phone.';
    if (codes.bad_request) return 'The Shorts service is out of date. Redeploy reels-feed (v21).';
    if (codes.net) return 'Could not reach the Shorts service. Check your connection.';
    return '';
  }
  /* st.known: Set of ids already on the phone. Stops as soon as st.need NEW Shorts were found (default 40). */
  function fill(st) {
    st = st || {}; var need = st.need || 40, known = st.known || new Set(), jobs = plan(st), out = [], seen = new Set(), codes = {}, i = 0;   /* st.onItems(newItems) fires after every job */
    var searches = 0, maxS = st.maxSearch || 3, fresh = 0;
    function take(r, j) {
      if (r.skipped) return; if (j.cost === 'search') searches++;
      codes[r.code] = 1; var got = [];
      (r.items || []).forEach(function (x) { if (!seen.has(x.id)) { seen.add(x.id); out.push(x); got.push(x); if (!known.has(x.id)) fresh++; } });
      if (got.length && typeof st.onItems === 'function') { try { st.onItems(got); } catch (_) {} }
    }
    /* first launch: the first 4 different topics go out TOGETHER (one round trip instead of four) */
    var par = st.parallel ? jobs.filter(function (j) { return j.cold && j.cost === 'search'; }).slice(0, Math.min(4, maxS)) : [];
    if (par.length > 1) jobs = jobs.filter(function (j) { return par.indexOf(j) < 0; });
    var parP = par.length > 1 ? Promise.all(par.map(function (j) { return runJob(j, st.force, true).then(function (r) { take(r, j); }, function () { codes.upstream = 1; }); })) : Promise.resolve();
    return parP.then(function () { return new Promise(function (resolve) {
      (function next() {
        if (i >= jobs.length || fresh >= need || (st.deadline && now() > st.deadline)) return resolve({ items: out, codes: codes, note: noteFor(codes), ran: i });
        var j = jobs[i++]; if (j.cost === 'search' && searches >= maxS) return next();
        runJob(j, st.force).then(function (r) { take(r, j); next(); }, function () { codes.upstream = 1; next(); });
      })();
    }); });
  }
  /* v129: a channel you just followed or liked. NEVER a search: its uploads playlist (1 quota unit) and, when the key / quota is not available, its public RSS feed (0 units). */
  function fillChannel(cid, st) {
    if (!UC.test(cid || '')) return Promise.resolve({ items: [], codes: {}, note: '' });
    st = st || {}; var jobs = [
      { kind: 'uploads', op: 'yt-uploads', params: { channels: cid, maxResults: 12 }, key: 'ch:' + cid, ttl: st.force ? 0 : TTL.chan, why: 'From a creator you follow', tags: [], cost: 'uploads', prio: 0 },
      { kind: 'rss', op: 'yt-rss', params: { channels: cid }, key: 'cr:' + cid, ttl: st.force ? 0 : TTL.chan, why: 'From a creator you follow', tags: [], cost: 'rss', prio: 1 }
    ];
    return runJob(jobs[0], !!st.force).then(function (r) {
      if (r && r.items && r.items.length) return { items: r.items, codes: { ok: 1 }, note: '' };
      return runJob(jobs[1], !!st.force).then(function (r2) { var c = {}; c[r2.skipped ? 'ok' : r2.code] = 1; return { items: r2.items || [], codes: c, note: r2.skipped ? '' : noteFor(c) }; });
    });
  }
  /* v129: "related fetch" after a like / share / not-interested: the creator's uploads (1 unit), then ONE topic search, only while the day's search budget has room */
  function fillRelated(rel, st) {
    st = st || {}; var langs = st.langs || ['en'], chain = Promise.resolve({ items: [], codes: {} });
    if (rel && UC.test(rel.cid || '') && !st.noCreator) chain = fillChannel(rel.cid, {});
    return chain.then(function (a) {
      if (!rel || !rel.q || bud().s >= MAX_SEARCH_PER_DAY - 3) return a;
      var lang = pickLang(langs, rel.q), j = { kind: 'tag', op: 'yt-feed', params: { q: rel.q, relevanceLanguage: lang, order: 'relevance', maxResults: 20 }, key: 'rl:' + rel.q + ':' + lang, ttl: TTL.related, why: rel.why || 'Similar to what you liked', topic: rel.topic, tags: [rel.topic].concat(rel.tags || []).filter(Boolean).slice(0, 3), cost: 'search', prio: 0 };
      withLang(j, lang);
      return runJob(j, false).then(function (r) { var c = Object.assign({}, a.codes); c[r.skipped ? 'ok' : r.code] = 1; return { items: (a.items || []).concat(r.items || []), codes: c, note: r.skipped ? '' : noteFor(c) }; });
    });
  }
  /* one hashtag on demand ("More like #tag") */
  function fillTag(tag, st) {
    tag = cleanTag(tag); if (!tag) return Promise.resolve({ items: [], codes: {}, note: '' });
    var langs = (st && st.langs) || ['en'], lang = pickLang(langs, tag);
    var j = { kind: 'tag', op: 'yt-feed', params: { q: hashtagQuery(tag), relevanceLanguage: lang, order: 'relevance', maxResults: 20 }, key: 'tg:' + tag + ':' + lang + ':more', ttl: 2 * HOUR, why: 'More #' + tag, tags: [tag], cost: 'search', prio: 0 };
    withLang(j, lang);
    return runJob(j, false).then(function (r) { var c = {}; c[r.skipped ? 'ok' : r.code] = 1; return { items: r.items || [], codes: c, note: r.skipped ? '' : noteFor(c) }; });
  }
  /* v151: after you fix the server (secrets, redeploy) the app must notice at once, not after a long back-off. GET reels-feed answers { youtube: true } when a key is present. */
  function recheck() {
    if (!configured()) return Promise.resolve({ ok: false, code: 'config' });
    var key = anon(), ctl = typeof AbortController === 'function' ? new AbortController() : null, to = setTimeout(function () { try { ctl && ctl.abort(); } catch (_) {} }, 10000);
    return fetch(endpoint(), { method: 'GET', signal: ctl ? ctl.signal : undefined, headers: { apikey: key, Authorization: 'Bearer ' + key } })
      .then(function (r) { clearTimeout(to); if (r.status === 404) return { ok: false, code: 'missing' }; if (r.status === 401 || r.status === 403) return { ok: false, code: 'gateway' }; return r.json(); })
      .then(function (j) {
        if (j && j.ok && j.youtube) { try { localStorage.removeItem('vnreels_dev_nokey'); localStorage.removeItem('vnreels_dev_nolang'); } catch (e) {} }
        return j || { ok: false, code: 'upstream' };
      }).catch(function () { clearTimeout(to); return { ok: false, code: 'net' }; });
  }
  function status() {
    var b = bud(), q = quotaUntil() > now(), nk = noKeyUntil() > now();
    return { configured: configured(), searchesToday: b.s, searchLimit: MAX_SEARCH_PER_DAY, quotaBackoff: q, noKey: nk, last: last,
      text: !configured() ? 'No backend address' : q ? 'Daily YouTube limit reached — retrying later' : nk ? 'Key not set on the server — using public feeds only' : last.code === 'ok' ? 'Online feed working' : last.code === 'net' ? 'Offline' : last.code ? 'Feed answered: ' + last.code : 'Not asked yet' };
  }
  function reset() { ['vnreels_dev_bud', 'vnreels_dev_q', 'vnreels_dev_quota', 'vnreels_dev_nokey', 'vnreels_dev_last'].forEach(function (k) { try { localStorage.removeItem(k); } catch (_) {} }); }

  W.VNReelsFeed = { LH: LH, langName: langName, isOfficial: isOfficial, labels: LABELS, setLangPolicy: function (fn) { polFn = typeof fn === 'function' ? fn : null; }, langPolicy: pol, clearCache: clearCache, lang: LC, configured: configured, call: call, plan: plan, fill: fill, fillTag: fillTag, fillChannel: fillChannel, fillRelated: fillRelated, status: status, recheck: recheck, reset: reset, extractTags: extractTags, normalize: normalize,
    lastFetchAt: function () { return +lsGet('vnreels_dev_last') || 0; }, markFetched: function () { lsSet('vnreels_dev_last', String(now())); },
    _t: { cleanTag: cleanTag, hash: hash, canRun: canRun, runJob: runJob, bud: bud, TTL: TTL, MAX_SEARCH_PER_DAY: MAX_SEARCH_PER_DAY } };
  /* a back-off from an earlier problem is double-checked once per start */
  try { if (noKeyUntil() > now() || quotaUntil() > now()) setTimeout(recheck, 3000); } catch (e) {}
})();
