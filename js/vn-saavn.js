/* =========================================================
   VNmessenger v59 — JioSaavn-compatible song source for the Music tab
   · search(): Saavn songs (listed ABOVE YouTube in Music search)
   · latest(): newest songs for a language (Music → Suggested)
   · resolve(): fresh stream URL when a saved/queued one has expired
   Streaming source. v64 adds trending, albums, playlists and type-based (mood / genre / language / era) suggestions.
   There is deliberately NO bulk "download a whole album or playlist" feature: those are other people's copyrighted
   recordings, so albums and playlists can be played, queued and saved as a list of streamable songs, and the UI offers
   "Open on JioSaavn" for anything beyond that.
   v119: on Vercel and Cloudflare Pages every request goes through the site's own /api/saavn proxy first (no CORS, no browser
   blocking, several hosts raced server-side); the public hosts are only the fallback when the proxy is missing or fails.
   /api/dl streams a song file through the site so downloads work and playback has a fallback when the CDN refuses the browser.
   v124: the browser's own host list now matches the server's (saavn.dev first), same-site redirect proxies (/sv/a, /sv/b, ...: Netlify _redirects,
   vercel.json rewrites) work even where no function runs, identical requests made at the same moment share one network call, a stored song id
   that no longer works falls back to a search by title + artist (resolveTrack), playlist routes have extra variants.
   The API is an unofficial public one: hosts are tried in order, each with a timeout, and the last
   one that worked is remembered. Point it at your own deployment with window.SAAVN_API_BASE
   (set before this file loads). No keys or credentials are used or stored.
========================================================= */
(function () {
  'use strict';
  if (window.VNSaavn) return;
  const HOSTS = [window.SAAVN_API_BASE, 'https://saavn.dev', 'https://jiosaavn-api-privatecvc2.vercel.app', 'https://jio.shnwaz.dev', 'https://saavnapi-nine.vercel.app', 'https://api-jio-saavan.vercel.app']
    .filter(Boolean).map(x => String(x).replace(/\/+$/, '')).filter((x, i, a) => a.indexOf(x) === i);
  const LANGS = ['Telugu', 'Hindi', 'Tamil', 'Kannada', 'Malayalam', 'English', 'Punjabi', 'Bengali', 'Marathi'];
  const TIMEOUT = 8000, TTL_SEARCH = 30 * 60 * 1000, TTL_LATEST = 3 * 3600 * 1000;
  const ls = {
    get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} }
  };
  const jget = (k, d) => { try { const v = JSON.parse(ls.get(k)); return v == null ? d : v; } catch (_) { return d; } };

  /* ---------- v119: same-site proxy (api/_lib/songproxy.js) ----------
     PX_TOKEN stands in front of a path wherever a host base is expected: '@px' + '/api/search/songs?query=x' becomes
     GET /api/saavn?p=%2Fapi%2Fsearch%2Fsongs%3Fquery%3Dx. A missing proxy (404 or an HTML page: GitHub Pages, Netlify, file://) is remembered
     for 2 h; a failing one (502, timeout) only for 25 s, so the direct hosts take over without doubling every wait. */
  const PX_TOKEN = '@px', KPX = 'vn_saavn_px';
  /* window.SAAVN_PROXY / SAAVN_DL_PROXY (set before this file loads) can point at another address, or SAAVN_PROXY = false switches the proxy off */
  const PX = (() => { try { if (window.SAAVN_PROXY === false) return ''; if (window.SAAVN_PROXY) return String(window.SAAVN_PROXY); return typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? '/api/saavn' : ''; } catch (_) { return ''; } })();
  const PXD = (() => { try { return String(window.SAAVN_DL_PROXY || '/api/dl'); } catch (_) { return '/api/dl'; } })();
  const px = { down: 0, missing: 0, ok: 0 };
  (() => { const v = jget(KPX, null); if (v && v.until > Date.now()) px.missing = v.until; })();
  const pxOn = () => !!PX && Date.now() >= px.missing && Date.now() >= px.down;
  const pxMissing = () => { px.missing = Date.now() + 2 * 3600 * 1000; ls.set(KPX, JSON.stringify({ until: px.missing })); };
  const pxFailed = () => { px.down = Date.now() + 25000; };
  const pxWorked = () => { px.down = 0; px.ok = Date.now(); if (px.missing) { px.missing = 0; try { localStorage.removeItem(KPX); } catch (_) {} } };
  const PX_TIMEOUT = 11000;
  /* v124: same-site redirect proxies. Netlify (_redirects) and Vercel (vercel.json) forward /sv/a/* -> a song host with NO function involved, so a
     plain drag-and-drop static deploy still gets same-origin (CORS-free) song requests. A site without the rules answers 404/HTML: remembered 2 h. */
  const RW_TOKEN = '/sv/', KRW = 'vn_saavn_rw', RW_BASES = ['/sv/a', '/sv/b', '/sv/c'];
  const rw = { missing: 0, down: 0 };
  (() => { const v = jget(KRW, null); if (v && v.until > Date.now()) rw.missing = v.until; })();
  const rwOk = () => { try { return window.SAAVN_PROXY !== false && /^https?:$/.test(location.protocol); } catch (_) { return false; } };
  const rwOn = () => rwOk() && Date.now() >= rw.missing && Date.now() >= rw.down;
  const rwMissing = () => { rw.missing = Date.now() + 2 * 3600 * 1000; ls.set(KRW, JSON.stringify({ until: rw.missing })); };
  const rwWorked = () => { rw.down = 0; if (rw.missing) { rw.missing = 0; try { localStorage.removeItem(KRW); } catch (_) {} } };

  /* ---------- text helpers ---------- */
  let dec = null;
  const decode = s => {
    s = String(s == null ? '' : s); if (s.indexOf('&') < 0) return s;
    try { dec = dec || document.createElement('textarea'); dec.innerHTML = s; return dec.value; } catch (_) { return s; }
  };
  const clean = s => decode(String(s == null ? '' : s).replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

  /* ---------- response shapes (different hosts nest results differently) ---------- */
  function arr(o) {
    if (Array.isArray(o)) return o;
    const c = [o && o.data && o.data.results, o && o.data && o.data.songs && o.data.songs.results, o && o.data && o.data.songs, o && o.results,
      o && o.songs && o.songs.results, o && o.songs, o && o.data && o.data.data && o.data.data.results, o && o.response && o.response.songs, o && o.result, o && Array.isArray(o.data) ? o.data : null];
    return c.find(Array.isArray) || [];
  }
  const qnum = x => Number(String((x && x.quality) || '').replace(/[^\d]/g, '')) || 0;
  function pickUrl(v, want) {                              // want: preferred kbps (160 on mobile data, 320 on a good connection)
    if (typeof v === 'string') return v;
    if (!Array.isArray(v)) return (v && (v.url || v.link)) || '';
    const ok = v.filter(x => x && (x.url || x.link)); if (!ok.length) return '';
    const order = want >= 320 ? [320, 160, 96, 48, 12] : want <= 96 ? [96, 48, 160, 12, 320] : [160, 96, 320, 48, 12];
    for (const q of order) { const m = ok.find(x => qnum(x) === q); if (m) return m.url || m.link; }
    const s = ok.slice().sort((a, b) => qnum(b) - qnum(a))[0]; return s.url || s.link;
  }
  function pickImage(v) {
    if (typeof v === 'string') return v.replace(/\d{2,3}x\d{2,3}/, '500x500');
    if (!Array.isArray(v)) return (v && (v.url || v.link)) || '';
    const s = v.filter(x => x && (x.url || x.link)).sort((a, b) => qnum(b) - qnum(a))[0]; return s ? (s.url || s.link) : '';
  }
  let hqNow = 0;                                           // v161: downloads always ask for the highest bitrate (320 kbps)
  const hq = async fn => { hqNow++; try { return await fn(); } finally { hqNow--; } };
  const streamWant = () => {
    if (hqNow) return 320;                               // musicStreamQ: auto = by connection, else the chosen kbps
    let q = 'auto'; try { const X = window.VNX; q = String((X && X.get && X.get('musicStreamQ')) || 'auto'); } catch (_) {}
    const n = Number(q); if (n === 96 || n === 160 || n === 320) return n; try { if (window.VN80 && VN80.lowData()) return 96; } catch (_) {} return goodNet() ? 320 : 160;
  };
  const goodNet = () => { try { const c = navigator.connection; return !(c && (c.saveData || /^(slow-2g|2g|3g)$/.test(c.effectiveType || ''))); } catch (_) { return true; } };

  function toTrack(raw) {
    raw = raw || {};
    const id = String(raw.id || raw.songid || raw.songId || '').trim(); if (!id) return null;
    const title = clean(raw.name || raw.song || raw.title || raw.songName || ''); if (!title) return null;
    const artists = (raw.artists && raw.artists.primary && raw.artists.primary.map ? raw.artists.primary.map(x => x && x.name).filter(Boolean).join(', ') : '') ||
      raw.primaryArtists || raw.primary_artists || raw.artist || raw.singers || raw.music || raw.artistName || '';
    const album = clean((raw.album && raw.album.name) || (typeof raw.album === 'string' ? raw.album : '') || raw.albumName || '');
    const url = pickUrl(raw.downloadUrl || raw.download_url || raw.media_url || raw.mediaUrl || raw.audio || raw.stream || raw.streamUrl || raw.audio_url, streamWant());
    const t = {
      k: 'a', src: 'saavn', id: 'sv:' + id, sid: id, url: /^https?:\/\//i.test(url) ? url.replace(/^http:\/\//i, 'https://') : '',
      title, artist: clean(artists), album, cover: (pickImage(raw.image || raw.images || raw.artwork || raw.thumbnail || (raw.album && raw.album.image)) || '').replace(/^http:\/\//i, 'https://'),
      dur: Number(raw.duration || 0) || 0, lang: clean(raw.language || ''), year: String(raw.year || '').slice(0, 4),
      date: String(raw.releaseDate || raw.release_date || raw.year || ''), page: String(raw.url || raw.perma_url || ''), mood: '',
      explicit: raw.explicitContent === 1 || raw.explicitContent === true || raw.explicit_content === '1' || raw.explicit_content === 1 || raw.explicit === true,
      genre: clean(raw.genre || raw.label || '')
    };
    return t;
  }
  /* same song under different ids (single / album / "From <movie>" / remaster) shares one key: title + lead artist */
  const songKey = t => { if (!t) return ''; const ti = String(t.title || '').toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s[-–]\s.*$/, '').replace(/[^a-z0-9\u0900-\u0dff]+/g, ''); const ar = String(t.artist || '').toLowerCase().split(/[,&;]|\bfeat\.?|\bft\.?|\bx\b/)[0].replace(/[^a-z0-9\u0900-\u0dff]+/g, ''); return ti ? ti + '|' + ar : ''; };
  const GENERIC_ALBUM = /^(single|singles|unknown|various|youtube|saavn|jiosaavn|original motion picture soundtrack)$/i;
  const hasMovie = t => { const a = String((t && t.album) || '').trim(); return a.length > 1 && !GENERIC_ALBUM.test(a) && a.toLowerCase() !== String((t && t.title) || '').trim().toLowerCase(); };
  const dedupe = list => { const seen = new Set(), keys = new Set(), out = []; list.forEach(t => { if (!t || seen.has(t.sid)) return; const k = songKey(t); if (k && keys.has(k)) return; seen.add(t.sid); if (k) keys.add(k); out.push(t); }); return out; };

  /* ---------- network ---------- */
  async function getJson(url, outer) {
    const viaPx = url.indexOf(PX_TOKEN) === 0, viaRw = !viaPx && url.indexOf(RW_TOKEN) === 0;
    if (viaRw && !rwOn()) throw new Error('rewrite-off');
    if (viaPx) { if (!pxOn()) throw new Error('proxy-off'); url = PX + '?p=' + encodeURIComponent(url.slice(PX_TOKEN.length)); }
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), viaPx || viaRw ? PX_TIMEOUT : TIMEOUT);
    const onAbort = () => ctl.abort(); if (outer) { if (outer.aborted) ctl.abort(); else outer.addEventListener('abort', onAbort, { once: true }); }
    try {
      let r;
      try { r = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' }, mode: 'cors', cache: 'no-store', signal: ctl.signal }); }
      catch (e) { if (viaPx && !(outer && outer.aborted)) pxFailed(); throw e; }
      const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (_) {}
      if (viaRw) {
        if (j === null && (r.ok || r.status === 404 || r.status === 405)) { rwMissing(); throw new Error('rewrite-missing'); }   // HTML / 404: this site has no /sv rules
        if (r.status >= 500 || r.status === 429 || r.status === 403) rw.down = Date.now() + 20000; else if (r.ok && j !== null) rwWorked();
      }
      if (viaPx) {
        if (j === null && (r.ok || r.status === 404 || r.status === 405 || r.status === 501)) { pxMissing(); throw new Error('proxy-missing'); }   // an HTML page or a 404: no /api here
        if (r.status === 404 && j && !j.error && !j.success) { pxMissing(); throw new Error('proxy-missing'); }
        if (r.status >= 500 || r.status === 429) pxFailed(); else if (r.ok && j !== null) pxWorked();
      }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      if (j === null) throw new Error('not-json');
      return j;
    } finally { clearTimeout(to); if (outer) outer.removeEventListener('abort', onAbort); }
  }
  const rememberHost = b => { if (b && b !== PX_TOKEN && b.indexOf(RW_TOKEN) !== 0) ls.set('vn_saavn_host', b); };
  const bases = () => { const last = ls.get('vn_saavn_host'), hs = last && HOSTS.includes(last) ? [last].concat(HOSTS.filter(h => h !== last)) : HOSTS.slice(); const via = (pxOn() ? [PX_TOKEN] : []).concat(rwOn() ? RW_BASES : []); return via.concat(hs); };
  async function searchOn(base, q, limit, signal, page) {
    const pg = Math.max(0, Math.min(10, Number(page) || 0));
    const urls = [base + '/api/search/songs?query=' + encodeURIComponent(q) + '&page=' + pg + '&limit=' + limit, base + '/result/?query=' + encodeURIComponent(q)];
    let err;
    for (const u of urls) {
      try {
        const p = await getJson(u, signal), items = dedupe(arr(p).map(toTrack));
        if (items.length || p.success === true || (p.data && p.data.results)) return items;
        err = new Error('empty');
      } catch (e) { if (e && e.name === 'AbortError' && signal && signal.aborted) throw e; err = e; }
    }
    throw err || new Error('no endpoint');
  }
  const ck = (kind, q) => 'vn_saavn_' + kind + '_' + q.toLowerCase();
  const cget = (key, ttl) => { try { const c = JSON.parse(sessionStorage.getItem(key) || localStorage.getItem(key) || 'null'); if (c && Date.now() - c.t < ttl && Array.isArray(c.items)) return c.items; } catch (_) {} return null; };
  const cput = (key, items, persist) => { const v = JSON.stringify({ t: Date.now(), items }); try { sessionStorage.setItem(key, v); } catch (_) {} if (persist) ls.set(key, v); };

  /* v124: the same search asked twice at the same moment (shelves, queue builder and warm-up often do) shares ONE network call.
     Calls that carry an AbortSignal never share, so one caller cancelling cannot cancel another. */
  const flying = new Map();
  function search(query, o) {
    o = o || {}; if (o.signal) return search0(query, o);
    const q = String(query || '').trim().replace(/\s+/g, ' ').slice(0, 100), key = q.toLowerCase() + '|' + (Number(o.page) || 0) + '|' + (o.limit || 20) + '|' + (o.fresh ? 1 : 0);
    if (flying.has(key)) return flying.get(key);
    const p = search0(query, o).finally(() => flying.delete(key)); flying.set(key, p); return p;
  }
  async function search0(query, o) {                        // -> { ok:true, items } | { ok:false, msg }
    o = o || {}; const q = String(query || '').trim().replace(/\s+/g, ' ').slice(0, 100);
    if (q.length < 2) return { ok: false, msg: 'Type at least 2 letters.' };
    /* v155: YouTube Music first (js/vn-ytm.js); JioSaavn answers when it cannot */
    { const YT = window.VNYTM; if (YT && (YT.meta ? YT.meta() : YT.on())) { const y = await YT.search(q, o); if (y.ok) return { ok: true, items: visible(y.items), cached: y.cached }; if (y.aborted) return y; } }
    const page = Math.max(0, Math.min(10, Number(o.page) || 0));
    const key = ck('s', q + '|page:' + page), hit = !o.fresh && cget(key, TTL_SEARCH); if (hit) return { ok: true, items: visible(hit), cached: true };
    let last = null;
    for (const base of bases()) {
      try {
        const items = await searchOn(base, q, o.limit || 20, o.signal, page);
        rememberHost(base); if (items.length) cput(key, items, false);
        return { ok: true, items: visible(items) };
      } catch (e) { if (e && e.name === 'AbortError' && o.signal && o.signal.aborted) return { ok: false, aborted: true, msg: '' }; last = e; }
    }
    return { ok: false, msg: navigator.onLine === false ? 'You are offline.' : 'JioSaavn songs are unavailable right now' + (last && last.message ? ' (' + last.message + ')' : '') + '.' };
  }

  /* ---------- latest songs per language ---------- */
  const getLang = () => { const l = ls.get('vn_music_lang'); return LANGS.includes(l) ? l : 'Telugu'; };
  const setLang = l => { if (LANGS.includes(l)) ls.set('vn_music_lang', l); };
  const stamp = t => { const d = Date.parse(t.date || ''); return isNaN(d) ? (Number(t.year) || 0) * 1e10 / 1e7 : d; };
  const LATEST_ROTATION_KEY = 'vn_saavn_latest_rotation_v1';
  async function latest(lang, o) {                          // newest first; fresh page rotation persists across PWA restarts
    o = o || {}; lang = LANGS.includes(lang) ? lang : getLang();
    const key = ck('l', lang), hit = !o.fresh && cget(key, TTL_LATEST); if (hit) return { ok: true, items: hit, lang, cached: true };
    const yr = new Date().getFullYear();
    const qs = [`latest ${lang} songs ${yr}`, `new ${lang} songs`, `${lang} songs ${yr - 1}`];
    const rotations = jget(LATEST_ROTATION_KEY, {}), saved = rotations[lang] || {};
    const firstPage = o.fresh ? ((Number(saved.page) + 1 || 1) % 8) : (Number(saved.page) || 0);
    const previous = new Set((o.fresh ? (saved.ids || []).concat((latest.lastItems || []).map(t => t.id)) : []).filter(Boolean));
    let all = [], usedPage = firstPage, aborted = false;
    // If page one contains very few unseen tracks, add one more provider page rather than recycling old songs.
    const pages = o.fresh ? [firstPage, (firstPage + 1) % 8] : [firstPage];
    for (const pg of pages) {
      usedPage = pg;
      const rs = await Promise.all(qs.map(q => search(q, { limit: 20, signal: o.signal, fresh: !!o.fresh, page: pg })));
      if (rs.every(r => r.aborted)) { aborted = true; break; }
      const batch = dedupe([].concat(...rs.map(r => (r.ok ? r.items : []))));
      all = dedupe(all.concat(batch.filter(t => !o.fresh || !previous.has(t.id))));
      if (!o.fresh || all.length >= 8) break;
    }
    if (aborted) return { ok: false, aborted: true, msg: '' };
    if (!all.length) {
      if (!o.fresh) { const stale = (() => { try { const c = JSON.parse(localStorage.getItem(key) || 'null'); return c && c.items; } catch (_) { return null; } })(); if (stale && stale.length) return { ok: true, items: stale, lang, cached: true }; }
      return { ok: false, msg: o.fresh ? 'No new releases were returned. Try again later.' : (qs.length ? 'No songs found.' : 'Could not load new songs.') };
    }
    const inLang = all.filter(t => !t.lang || t.lang.toLowerCase() === lang.toLowerCase());
    const pool = inLang.length >= 6 ? inLang : all;
    pool.sort((a, b) => stamp(b) - stamp(a));
    const items = pool.slice(0, 24); latest.lastItems = items; cput(key, items, true);
    if (o.fresh) { rotations[lang] = { page: usedPage, ids: items.map(t => t.id), at: Date.now() }; ls.set(LATEST_ROTATION_KEY, JSON.stringify(rotations)); }
    return { ok: true, items, lang };
  }

  /* ---------- stream URL (search results sometimes omit it; saved ones expire) ---------- */
  async function resolve(sid, signal) {                      // -> { url, track } | null
    sid = String(sid || ''); if (!sid) return null;
    if (/^yt~/.test(sid) && window.VNYTM && VNYTM.meta && VNYTM.meta()) return window.VNYTM.resolveTrack(sid);
    for (const base of bases()) {
      for (const u of [base + '/api/songs/' + encodeURIComponent(sid), base + '/api/songs?ids=' + encodeURIComponent(sid)]) {
        try {
          const p = await getJson(u, signal), raw = arr(p)[0] || (p && p.data && p.data[0]) || (p && p.data) || p, t = toTrack(raw);
          if (t && t.url) { rememberHost(base); return { url: t.url, track: t }; }
        } catch (e) { if (e && e.name === 'AbortError' && signal && signal.aborted) return null; }
      }
    }
    return null;
  }
  /* ---------- v124: find a song by NAME (title + artist). Used when a stored id no longer works. ---------- */
  const NT = x => String(x || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s-\s.*$/, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const VERSION = /\b(remix|cover|karaoke|lo-?fi|slowed|reverb|sped up|8d|instrumental|mashup|nightcore|tribute|rendition)\b/i;
  function pickByName(items, title, artist) {
    const want = NT(title), wantV = VERSION.test(String(title || '')), arts = String(artist || '').toLowerCase().split(/,|&| feat\.? | x /i).map(x => x.trim()).filter(x => x.length > 2);
    let best = null, bs = 0;
    (items || []).forEach(t => {
      if (!t || !t.sid) return; const ct = NT(t.title); if (!ct) return;
      if (ct !== want && !(want.length > 3 && (ct.startsWith(want + ' ') || want.startsWith(ct + ' ')))) return;
      if (!wantV && (VERSION.test(t.title || '') || VERSION.test(t.album || ''))) return;
      const ca = String(t.artist || '').toLowerCase(), hit = !arts.length || arts.some(a => ca.includes(a) || a.split(' ').some(w => w.length > 3 && ca.split(/[^\p{L}\p{N}]+/u).includes(w)));
      if (!hit) return;
      const sc = 10 + (ct === want ? 5 : 0) + (t.url ? 1 : 0); if (sc > bs) { bs = sc; best = t; }
    });
    return best;
  }
  async function byName(title, artist, o) {                  // -> track | null
    o = o || {}; const clean0 = String(title || '').replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s-\s.*$/, ' ').replace(/\s+/g, ' ').trim(); if (clean0.length < 2) return null;
    const first = String(artist || '').split(/,|&| feat\.? | x /i)[0].trim();
    for (const q of [clean0 + (first ? ' ' + first : ''), clean0]) {
      if (o.signal && o.signal.aborted) return null;
      const r = await search(q, { limit: 15, signal: o.signal }); if (r && r.ok) { const t = pickByName(r.items, title, artist); if (t) return t; }
    }
    return null;
  }
  async function resolveTrack(tr, signal) {                  // stream URL by id first, then by name; -> { url, track } | null
    tr = tr || {}; if (window.VNYTM && window.VNYTM.meta && VNYTM.meta() && window.VNYTM.isYt(tr)) return window.VNYTM.resolveTrack(tr);
    const sid = String(tr.sid || String(tr.id || '').replace(/^sv:/, '') || '');
    let r = sid ? await resolve(sid, signal) : null; if (r) return r;
    if (signal && signal.aborted) return null;
    const t = await byName(tr.title, tr.artist, { signal });
    return t && t.url ? { url: t.url, track: t } : (t ? await resolve(t.sid, signal) : null);
  }

  /* ---------- v64: filters (admin blocklist, hide explicit) ---------- */
  const X = () => window.VNX, MP = () => (window.VNMusic && window.VNMusic.policy) || {};
  const prefOf = (k, d) => { try { const v = X() && X().get(k); return v == null ? d : v; } catch (_) { return d; } };
  function visible(list) {
    const hide = MP().hide_explicit === true || prefOf('musicHideExplicit', false) === true;
    const bl = Array.isArray(MP().blocklist) ? MP().blocklist : [];
    if (!hide && !bl.length) return list;
    return list.filter(t => {
      if (!t) return false;
      if (hide && t.explicit) return false;
      if (bl.length) { const hay = (t.title + ' ' + t.artist + ' ' + t.album + ' ' + (t.name || '') + ' ' + (t.sub || '')).toLowerCase(); if (bl.some(w => hay.indexOf(w) >= 0)) return false; }
      return true;
    });
  }

  /* ---------- v64: song "type" (mood, genre, language, era). Never the artist. ---------- */
  const GENRES = [[/lo-?fi/i, 'lofi'], [/\bremix|dj\b|club mix/i, 'remix'], [/\brap\b|hip.?hop|\bdrill\b/i, 'rap'], [/folk|janapada|lavani|baul/i, 'folk'],
    [/classical|carnatic|hindustani|raag|raga|thyagaraja/i, 'classical'], [/ghazal/i, 'ghazal'], [/qawwali|sufi/i, 'sufi'], [/devotional|bhajan|bhakti|stotram|aarti|ayyappa|ganesh|hanuman|krishna|shiva|\bram\b/i, 'devotional'],
    [/item song|mass|dhamaka|blockbuster/i, 'mass'], [/dance|dj|party|club|dhol|bhangra|disco/i, 'dance'], [/melody|melodious|slow|unplugged|acoustic/i, 'melody'], [/rock|metal|punk/i, 'rock'], [/romantic|love|premam|ishq|pyar|kadhal/i, 'romantic']];
  const NOW = new Date().getFullYear();
  const eraOf = y => { y = Number(y) || 0; if (!y) return ''; if (y >= NOW - 1) return 'recent'; if (y < 2000) return 'classic'; if (y < 2010) return '2000s'; if (y < 2020) return '2010s'; return '2020s'; };
  const ERA_WORD = { classic: 'old classic', '2000s': '2000s', '2010s': '2010s', '2020s': '2020s', recent: 'latest' };
  function typeOf(t) {
    t = t || {}; const text = [t.title, t.album, t.genre].filter(Boolean).join(' ');
    let mood = t.mood || ''; try { if (!mood && window.VNMusic && VNMusic.moodFromText) mood = VNMusic.moodFromText(text) || ''; } catch (_) {}
    let genre = ''; for (const [re, g] of GENRES) if (re.test(text)) { genre = g; break; }
    if (!mood && genre === 'devotional') mood = 'Devotional';
    if (!mood && genre === 'romantic') mood = 'Romantic';
    if (!mood && (genre === 'dance' || genre === 'remix' || genre === 'mass')) mood = 'Party';
    return { mood, genre: genre === 'romantic' && mood === 'Romantic' ? '' : genre, lang: t.lang || ((window.VNLang && VNLang.name(VNLang.detect([t.title, t.album, t.artist].filter(Boolean).join(' ')))) || ''), era: eraOf(t.year) };
  }
  const HI = new Set(['Party', 'Energetic', 'Workout', 'Happy']), LO = new Set(['Sad', 'Chill', 'Sleep', 'Peaceful', 'Focus', 'Romantic']);
  const clashes = (a, b) => !!a && !!b && a !== b && ((HI.has(a) && LO.has(b)) || (LO.has(a) && HI.has(b)));

  /* ---------- v60/v64: what you like -> what is suggested ----------
     Every song you pick nudges a small on-device profile: mood, genre, language and era (and artists, albums, used only when you
     choose "Mood, genre and artists"). Older taste fades a little with each pick. Mood suggestions are curated by VNReco AI
     and verified as title + artist pairs; provider searches here remain for genre, era, artist and chart fallback only. */
  const KI = 'vn_saavn_interest';
  const lead = a => String(a || '').split(/,|&| feat\.?| ft\.?/i)[0].trim();
  const norm = x => String(x || '').trim().toLowerCase();
  const I = (() => { const d = jget(KI, null); const o = d && d.artists ? d : { artists: {}, langs: {}, albums: {}, recent: [], n: 0, v: 0 }; ['moods', 'genres', 'eras'].forEach(k => { o[k] = o[k] || {}; }); return o; })();
  const trim = (o, n) => { const k = Object.keys(o).sort((a, b) => o[b].s - o[a].s); k.slice(n).forEach(x => delete o[x]); };
  const bump = (o, key, name, w) => { if (!key) return; const e = o[key] || (o[key] = { s: 0, name }); e.s += w; e.name = name; };
  function record(t) {
    if (!t || !t.title) return; const id = String(t.id || t.url || ''); if (!id) return;
    if (I.recent[0] && I.recent[0].id === id) return;               // the same song reported twice
    ['artists', 'langs', 'albums', 'moods', 'genres', 'eras'].forEach(k => Object.keys(I[k]).forEach(x => { I[k][x].s *= 0.96; if (I[k][x].s < 0.15) delete I[k][x]; }));
    const names = String(t.artist || '').split(/,|&/).map(x => x.trim()).filter(Boolean).slice(0, 3);
    names.forEach((nm, i) => bump(I.artists, norm(nm), nm, i === 0 ? 2 : 0.8));
    if (t.lang) bump(I.langs, norm(t.lang), t.lang, 1);
    if (t.album) bump(I.albums, norm(t.album), t.album, 0.7);
    const ty = typeOf(t);
    if (ty.mood) bump(I.moods, norm(ty.mood), ty.mood, 1.2);
    if (ty.genre) bump(I.genres, norm(ty.genre), ty.genre, 1);
    if (ty.era) bump(I.eras, ty.era, ty.era, 0.6);
    I.recent = [{ id, sid: t.sid || '', artist: lead(t.artist), album: t.album || '', lang: t.lang || '', title: t.title, mood: ty.mood, genre: ty.genre, era: ty.era }].concat(I.recent).slice(0, 12);
    I.n++; I.v++; trim(I.artists, 30); trim(I.langs, 8); trim(I.albums, 20); trim(I.moods, 8); trim(I.genres, 8); trim(I.eras, 5);
    ls.set(KI, JSON.stringify(I));
    try { document.dispatchEvent(new CustomEvent('vn:interest')); } catch (_) {}
  }
  const top = (o, n) => Object.keys(o).sort((a, b) => o[b].s - o[a].s).slice(0, n).map(k => o[k].name);
  function profile() { return { n: I.n, v: I.v, artists: top(I.artists, 6), langs: top(I.langs, 3), albums: top(I.albums, 3), moods: top(I.moods, 3), genres: top(I.genres, 3), eras: top(I.eras, 2), last: I.recent[0] || null }; }
  const homeLangs = () => { const l = (prefOf('musicLangs', []) || []).filter(x => LANGS.includes(x)); return l.length ? l : [getLang()]; };
  const typeMode = () => (MP().type_suggest === false ? 'artist' : prefOf('musicSuggestBy', 'type'));   // type | typeArtist | search | artist(legacy)
  const cap = () => Math.max(1, Math.min(6, Number(prefOf('musicArtistCap', 2)) || 2));

  function queriesArtist() {                                // legacy behaviour (admin can switch type suggestions off)
    const P = profile(), q = [];
    if (P.last && P.last.artist) q.push({ q: P.last.artist, why: P.last.artist, w: 3 });
    if (P.last && P.last.album) q.push({ q: P.last.album, why: P.last.artist || P.last.album, w: 2 });
    P.artists.filter(a => !P.last || norm(a) !== norm(P.last.artist)).slice(0, 3).forEach((a, i) => q.push({ q: a, why: a, w: 2 - i * 0.4 }));
    const lg = (P.last && P.last.lang) || P.langs[0] || getLang(); if (lg) q.push({ q: 'latest ' + lg + ' songs', why: lg, w: 1 });
    const seen = new Set(); return q.filter(x => { const k = norm(x.q); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 5);
  }
  function queriesFor() {                                   // non-mood provider queries; mood lists are built by VNReco AI
    const mode = typeMode(); if (mode === 'artist') return queriesArtist(); if (mode === 'search') return [];
    const P = profile(), q = [], lg = (P.last && P.last.lang) || P.langs[0] || getLang();
    const L = lg ? ' ' + lg.toLowerCase() : '';
    const g1 = (P.last && P.last.genre) || P.genres[0], e1 = (P.last && P.last.era) || P.eras[0];
    if (g1) q.push({ q: g1 + L + ' songs', why: g1 + (lg ? ' ' + lg : '') + ' songs', w: 2.4 });
    if (e1) q.push({ q: (ERA_WORD[e1] || e1) + L + ' hits', why: (ERA_WORD[e1] || e1) + (lg ? ' ' + lg : '') + ' hits', w: 1.6 });
    if (mode === 'typeArtist') P.artists.slice(0, 2).forEach((a, i) => q.push({ q: a, why: a, w: 1.5 - i * 0.3 }));
    if (!q.length && lg) q.push({ q: 'trending' + L + ' songs', why: lg + ' songs', w: 1 });
    const seen = new Set(); return q.filter(x => { const k = norm(x.q); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 5);
  }
  const FY_ROTATION_KEY = 'vn_saavn_fy_rotation_v1';
  async function forYou(o) {
    o = o || {}; const P = profile(), sig = P.v + '|' + homeLangs().join(',') + '|' + typeMode() + '|' + cap();
    if (!P.n) return { ok: true, items: [], empty: true };
    if (!o.fresh && forYou.c && forYou.c.sig === sig && Date.now() - forYou.c.at < 20 * 60 * 1000) return forYou.c.res;
    const persisted = jget(FY_ROTATION_KEY, {}), sameProfile = persisted && persisted.sig === sig;
    const page = o.fresh ? ((Number(sameProfile ? persisted.page : 0) + 1) % 8) : Number(sameProfile ? persisted.page : 0);
    const previous = o.fresh && sameProfile && Array.isArray(persisted.ids) ? persisted.ids : [];
    const skip = new Set(I.recent.map(x => 'sv:' + x.sid).concat(I.recent.map(x => x.id)).concat(o.exclude || []));
    const mode = typeMode(), qs = queriesFor(); if (!qs.length && mode === 'search') return { ok: true, items: [], empty: true };
    const moodName = mode === 'artist' || mode === 'search' ? '' : ((P.last && P.last.mood) || P.moods[0] || '');
    const lg = (P.last && P.last.lang) || P.langs[0] || getLang();
    const moodJob = moodName && window.VNReco && typeof window.VNReco.exploreMood === 'function'
      ? window.VNReco.exploreMood(moodName, { lang: lg, fresh: !!o.fresh, limit: 8, timeout: 12000 }).catch(() => null)
      : Promise.resolve(null);
    const queryPlans = (o.fresh ? qs.slice(0, 3) : qs).flatMap(x => (o.fresh ? [page, (page + 1) % 8] : [page]).map(pg => ({ x, pg })));
    const [rs, moodRes] = await Promise.all([
      Promise.all(queryPlans.map(plan => search(plan.x.q, { limit: 16, fresh: !!o.fresh, page: plan.pg }).then(r => ({ x: plan.x, r }), () => ({ x: plan.x, r: { ok: false } })))), moodJob
    ]);
    const have = rs.filter(z => z.r && z.r.ok); if (!have.length && !(moodRes && moodRes.ok && moodRes.items && moodRes.items.length)) return { ok: false, msg: rs.some(z => z.r && z.r.aborted) ? '' : 'Suggestions are unavailable right now.' };
    const legacy = mode === 'artist';
    const liked = new Set(P.artists.map(norm)), langs = new Set(P.langs.map(norm)), moods = new Set(P.moods.map(norm)), genres = new Set(P.genres.map(norm)), eras = new Set(P.eras), score = new Map(), by = new Map();
    have.forEach(({ x, r }) => r.items.forEach((t, i) => {
      if (!t || skip.has(t.id)) return;
      let sc = x.w * 10 - i * 0.4;
      if (legacy || mode === 'typeArtist') { if (liked.has(norm(lead(t.artist)))) sc += legacy ? 4 : 1.5; }
      if (!legacy) { const ty = typeOf(t); if (ty.mood && moods.has(norm(ty.mood))) sc += 4; if (ty.genre && genres.has(norm(ty.genre))) sc += 3; if (ty.era && eras.has(ty.era)) sc += 1; }
      if (t.lang && langs.has(norm(t.lang))) sc += 1.5;
      if (t.year && +t.year >= NOW - 1) sc += 1;
      if (!score.has(t.id) || score.get(t.id) < sc) { score.set(t.id, sc); by.set(t.id, t); }
    }));
    if (moodRes && moodRes.ok) (moodRes.items || []).forEach((t, i) => {
      if (!t || skip.has(t.id)) return;
      let sc = (moodRes.source === 'ai' ? 28 : moodRes.source === 'ai+charts' ? 23 : 17) - i * 0.35;
      if (t.lang && langs.has(norm(t.lang))) sc += 1.5;
      if (t.year && +t.year >= NOW - 1) sc += 1;
      if (!score.has(t.id) || score.get(t.id) < sc) { score.set(t.id, sc); by.set(t.id, t); }
    });
    let ranked = visible(Array.from(by.values())).sort((a, b) => score.get(b.id) - score.get(a.id));
    const cnt = {}, cp = legacy ? 4 : cap(); ranked = ranked.filter(t => { const k = norm(lead(t.artist)); cnt[k] = (cnt[k] || 0) + 1; return cnt[k] <= cp; });
    if (o.fresh && ranked.length) {
      const old = new Set(previous), unseen = ranked.filter(t => !old.has(t.id));
      // Prefer songs that were not in the previous home session. If the API repeats a small chart, rotate its order rather than show the identical first row.
      if (unseen.length >= Math.min(6, ranked.length)) ranked = unseen;
      else if (ranked.length > 1) { const offset = (page * Math.max(1, Math.ceil(ranked.length / 3))) % ranked.length; ranked = ranked.slice(offset).concat(ranked.slice(0, offset)); }
    }
    ranked = ranked.slice(0, 24);
    if (o.fresh && !ranked.length) return { ok: false, msg: 'No fresh picks were returned. Try again later.' };
    const why = qs[0] && qs[0].why;
    const res = { ok: true, items: ranked, because: legacy ? ((P.last && P.last.artist) || P.artists[0] || '') : (why || (moodName ? moodName + ' mood' : '')), source: moodRes && moodRes.ok ? (moodRes.source || 'ai') : 'taste', type: !legacy, artists: legacy ? P.artists.slice(0, 3) : [] };
    if (o.fresh) ls.set(FY_ROTATION_KEY, JSON.stringify({ sig, page, ids: ranked.map(t => t.id).slice(0, 24), at: Date.now() }));
    forYou.c = { sig, at: Date.now(), res }; return res;
  }
  async function similarArtist(track, exclude) {            // legacy autoplay: the song's artist first, then what you like, then the same language
    const skip = new Set(exclude || []), ld = lead(track && track.artist);
    const out = [], add = l => l.forEach(t => { if (t && !skip.has(t.id) && !out.some(y => y.id === t.id)) out.push(t); });
    const q = ld || ((track && track.lang) ? 'latest ' + track.lang + ' songs' : '');
    if (q) { const r = await search(q, { limit: 20 }); if (r.ok) add(r.items.slice(0, 6)); }
    try { const f = await forYou({ exclude: Array.from(skip) }); if (f.ok) add(f.items.slice(0, 10)); } catch (_) {}
    if (out.length < 5 && q) { const r = await search(q, { limit: 20 }); if (r.ok) add(r.items); }
    return out.slice(0, 12);
  }
  /* queue generation by type. mode: 'mood' (same mood) | 'genre' (same genre) | 'similar' (old behaviour). */
  function arrange(list, last, capN) {                      // artist cap, and never the same artist twice in a row
    const cnt = {}, kept = []; list.forEach(t => { const k = norm(lead(t.artist)); cnt[k] = (cnt[k] || 0) + 1; if (cnt[k] <= capN) kept.push(t); });
    const out = [], rest = kept.slice(); let prev = norm(lead(last && last.artist));
    while (rest.length) { let i = rest.findIndex(t => norm(lead(t.artist)) !== prev); if (i < 0) i = -1; if (i < 0) break; const t = rest.splice(i, 1)[0]; out.push(t); prev = norm(lead(t.artist)); }
    return out;
  }
  async function similar(track, exclude, mode) {
    mode = mode || prefOf('musicAutoplay', 'mood');
    if (window.VNYTM && window.VNYTM.meta && VNYTM.meta() && window.VNYTM.isYt(track)) {   // v167: YouTube radio only when YouTube lists are chosen in Settings
      const r = await window.VNYTM.radio(track, 40), sk = new Set(exclude || []), pool = visible((r.items || []).filter(t => t && !sk.has(t.id) && t.sid !== track.sid)), out = arrange(pool, track, cap());
      if (out.length >= 3) return out.slice(0, 12);
    }
    if (mode === 'similar' || typeMode() === 'artist') return similarArtist(track, exclude);
    const skip = new Set(exclude || []), ty = typeOf(track), lg = (track && track.lang) || getLang(), L = lg ? ' ' + lg.toLowerCase() : '';
    const qs = [];
    if (mode === 'genre' && ty.genre) qs.push(ty.genre + L + ' songs');
    if (ty.genre && mode !== 'genre') qs.push(ty.genre + L + ' songs');
    if (ty.era) qs.push((ERA_WORD[ty.era] || ty.era) + L + ' hits');
    if (!qs.length) qs.push('trending' + L + ' songs');
    const moodJob = mode !== 'genre' && ty.mood && window.VNReco && typeof window.VNReco.exploreMood === 'function'
      ? window.VNReco.exploreMood(ty.mood, { lang: lg, limit: 8, timeout: 12000 }).catch(() => null)
      : Promise.resolve(null);
    const [rs, moodRes] = await Promise.all([Promise.all(qs.slice(0, 3).map(q => search(q, { limit: 20 }))), moodJob]);
    const moodItems = moodRes && moodRes.ok ? (moodRes.items || []).map(t => Object.assign({}, t, { _m: ty.mood })) : [];
    let pool = dedupe([].concat(...rs.map(r => (r.ok ? r.items : [])), moodItems)).filter(t => t && !skip.has(t.id) && t.sid !== (track && track.sid));
    pool = visible(pool);
    if (mode === 'mood' && ty.mood) pool = pool.filter(t => !clashes(ty.mood, typeOf(t).mood));
    if (mode === 'genre' && ty.genre) { const same = pool.filter(t => typeOf(t).genre === ty.genre); if (same.length >= 4) pool = same; }
    pool.sort((a, b) => (typeOf(b).mood === ty.mood ? 1 : 0) - (typeOf(a).mood === ty.mood ? 1 : 0));
    let out = arrange(pool, track, cap());
    if (out.length < 5) { const more = await similarArtist(track, Array.from(skip).concat(out.map(t => t.id))); out = out.concat(more.filter(t => !out.some(y => y.id === t.id))); }
    return out.slice(0, 12);
  }

  /* ---------- v64: trending, albums, playlists ---------- */
  const TTL_SHELF = 3 * 3600 * 1000;
  const cleanImg = v => (pickImage(v) || '').replace(/^http:\/\//i, 'https://');
  const names = raw => (raw.artists && raw.artists.primary && raw.artists.primary.map ? raw.artists.primary.map(x => x && x.name).filter(Boolean).join(', ') : '') || raw.primaryArtists || raw.primary_artists || raw.artist || raw.music || '';
  function toCollection(raw, kind) {
    raw = raw || {}; const id = String(raw.id || raw.albumid || raw.listid || raw.playlistid || '').trim(); if (!id) return null;
    const title = clean(raw.name || raw.title || raw.album || raw.listname || ''); if (!title) return null;
    return { kind, id: kind[0] + ':' + id, cid: id, title, sub: clean(kind === 'album' ? (names(raw) || (raw.year ? String(raw.year) : '')) : (raw.description || raw.subtitle || raw.firstname || '')),
      cover: cleanImg(raw.image || raw.images || raw.artwork || raw.thumbnail), count: Number(raw.songCount || raw.song_count || raw.count || (raw.songs && raw.songs.length) || 0) || 0,
      year: String(raw.year || '').slice(0, 4), lang: clean(raw.language || ''), page: String(raw.url || raw.perma_url || ''), explicit: raw.explicitContent === 1 || raw.explicitContent === true };
  }
  const colArr = (o, kind) => {
    const c = [o && o.data && o.data.results, o && o.data && o.data[kind + 's'] && o.data[kind + 's'].results, o && o.data && o.data[kind + 's'], o && o.results, o && o[kind + 's'] && o[kind + 's'].results, o && o[kind + 's'], o && Array.isArray(o.data) ? o.data : null, o];
    return c.find(Array.isArray) || [];
  };
  async function tryHosts(pathsFor, parse, signal) {
    let last = null;
    for (const base of bases()) {
      for (const u of pathsFor(base)) {
        try { const p = await getJson(u, signal), out = parse(p); if (out && (Array.isArray(out) ? out.length : true)) { rememberHost(base); return { ok: true, out }; } last = new Error('empty'); }
        catch (e) { if (e && e.name === 'AbortError' && signal && signal.aborted) return { ok: false, aborted: true, msg: '' }; last = e; }
      }
    }
    return { ok: false, msg: navigator.onLine === false ? 'You are offline.' : 'Not available right now' + (last && last.message ? ' (' + last.message + ')' : '') + '.' };
  }
  async function searchKind(kind, query, o) {                // 'album' | 'playlist'
    o = o || {}; const q = String(query || '').trim().replace(/\s+/g, ' ').slice(0, 100); if (q.length < 2) return { ok: false, msg: 'Type at least 2 letters.' };
    { const YT = window.VNYTM; if (YT && (YT.meta ? YT.meta() : YT.on())) { const y = await YT.searchCollections(kind, q, o); if (y.ok) return { ok: true, items: visible(y.items) }; if (y.aborted) return y; } }
    const page = Math.max(0, Math.min(10, Number(o.page) || 0));
    const key = ck(kind[0], q + '|page:' + page), hit = !o.fresh && cget(key, TTL_SEARCH); if (hit) return { ok: true, items: visible(hit), cached: true };
    const e = encodeURIComponent(q), lim = o.limit || 16;
    const r = await tryHosts(b => [b + '/api/search/' + kind + 's?query=' + e + '&page=' + page + '&limit=' + lim, b + '/' + kind + '/?query=' + e, b + '/api/search?query=' + e], p => dedupeBy(colArr(p, kind).map(x => toCollection(x, kind)).filter(Boolean)), o.signal);
    if (!r.ok) return r; cput(key, r.out, false); return { ok: true, items: visible(r.out) };
  }
  const dedupeBy = list => { const seen = new Set(); return list.filter(x => x && !seen.has(x.id) && seen.add(x.id)); };
  const searchAlbums = (q, o) => searchKind('album', q, o), searchPlaylists = (q, o) => searchKind('playlist', q, o);
  async function getCollection(kind, cid, o) {               // -> { ok, meta, items } with playable tracks
    o = o || {}; cid = String(cid || '').replace(/^[ap]:/, ''); if (!cid) return { ok: false, msg: 'Missing id.' };
    if (/^yt~/.test(cid) && window.VNYTM && VNYTM.meta && VNYTM.meta()) { const y = await window.VNYTM.getCollection(kind, cid, o); return y.ok ? { ok: true, items: visible(y.items), meta: y.meta } : y; }
    const key = ck('c' + kind[0], cid), hit = cget(key, TTL_SEARCH);
    if (hit && hit.length) { return { ok: true, items: visible(hit.filter(t => t.sid)), meta: (hit.find(x => x.__meta) || {}).__meta || {}, cached: true }; }
    const e = encodeURIComponent(cid);
    const r = await tryHosts(b => kind === 'album' ? [b + '/api/albums?id=' + e, b + '/album/?id=' + e] : [b + '/api/playlists?id=' + e + '&limit=100', b + '/api/playlists?id=' + e, b + '/playlist/?id=' + e, b + '/playlist/?id=' + e + '&lyrics=false'],
      p => { const d = (p && p.data) || p || {}, songs = dedupe(arr(d.songs ? { data: { results: d.songs } } : p).map(toTrack)); if (!songs.length) return null; return { songs, meta: toCollection(d.name || d.title ? d : Object.assign({ id: cid }, d), kind) || { title: clean(d.name || d.title || ''), cover: cleanImg(d.image), kind } }; }, o.signal);
    if (!r.ok) return r; const items = r.out.songs; const m = r.out.meta; m.count = m.count || items.length; m.dur = items.reduce((a, t) => a + (t.dur || 0), 0);
    const store = items.slice(); store.push({ __meta: m }); cput(key, store, false); return { ok: true, items: visible(items), meta: m };
  }
  const getAlbum = (id, o) => getCollection('album', id, o), getPlaylist = (id, o) => getCollection('playlist', id, o);

  const TREND_ROTATION_KEY = 'vn_saavn_trend_rotation_v1';
  async function trending(lang, o) {                         // fresh chart pages and previous IDs persist across PWA restarts
    o = o || {}; lang = LANGS.includes(lang) ? lang : getLang();
    const key = ck('t', lang), hit = !o.fresh && cget(key, TTL_SHELF); if (hit) return { ok: true, items: visible(hit), lang, cached: true };
    const yr = NOW, qs = [`trending ${lang} songs`, `top ${lang} songs ${yr}`, `${lang} chartbusters`];
    const rotations = jget(TREND_ROTATION_KEY, {}), saved = rotations[lang] || {};
    const firstPage = o.fresh ? ((Number(saved.page) + 1 || 1) % 8) : (Number(saved.page) || 0);
    const previous = new Set((o.fresh ? (saved.ids || []).concat((trending.lastItems || []).map(t => t.id)) : []).filter(Boolean));
    const pages = o.fresh ? [firstPage, (firstPage + 1) % 8] : [firstPage];
    const sc = new Map(), by = new Map(); let usedPage = firstPage, aborted = false;
    for (const page of pages) {
      usedPage = page;
      const rs = await Promise.all(qs.map(q => search(q, { limit: 20, signal: o.signal, fresh: !!o.fresh, page })));
      if (rs.every(r => r.aborted)) { aborted = true; break; }
      rs.forEach((r, qi) => (r.ok ? r.items : []).forEach((t, i) => {
        if (o.fresh && previous.has(t.id)) return;
        const v = (30 - i) + (qi === 0 ? 6 : 0) + (+t.year >= yr - 1 ? 8 : 0);
        sc.set(t.id, (sc.get(t.id) || 0) + v); by.set(t.id, t);
      }));
      if (by.size >= 8 || !o.fresh) break;
    }
    if (aborted) return { ok: false, aborted: true, msg: '' };
    let all = Array.from(by.values());
    if (!all.length) { const stale = !o.fresh ? (() => { try { const c = JSON.parse(localStorage.getItem(key) || 'null'); return c && c.items; } catch (_) { return null; } })() : null; if (stale && stale.length) return { ok: true, items: visible(stale), lang, cached: true }; return { ok: false, msg: o.fresh ? 'No new trending songs were returned. Try again later.' : 'Trending is unavailable right now.' }; }
    const inLang = all.filter(t => !t.lang || norm(t.lang) === norm(lang)); if (inLang.length >= 8) all = inLang;
    all.sort((a, b) => sc.get(b.id) - sc.get(a.id)); const items = all.slice(0, 20);
    if (!items.length) return { ok: false, msg: o.fresh ? 'No new trending songs were returned. Try again later.' : 'Trending is unavailable right now.' };
    trending.lastItems = items; cput(key, items, true);
    if (o.fresh) { rotations[lang] = { page: usedPage, ids: items.map(t => t.id), at: Date.now() }; ls.set(TREND_ROTATION_KEY, JSON.stringify(rotations)); }
    return { ok: true, items: visible(items), lang };
  }
  async function shelfOf(kind, lang, qs, o) {
    o = o || {}; lang = LANGS.includes(lang) ? lang : getLang();
    const key = ck('f' + kind[0], lang), hit = !o.fresh && cget(key, TTL_SHELF); if (hit) return { ok: true, items: visible(hit), lang, cached: true };
    const page = o.fresh ? ((shelfOf.page = ((shelfOf.page || 0) + 1) % 4)) : (shelfOf.page || 0);
    const rs = await Promise.all(qs(lang).map(q => searchKind(kind, q, { limit: 12, signal: o.signal, fresh: !!o.fresh, page })));
    if (rs.every(r => r.aborted)) return { ok: false, aborted: true, msg: '' };
    let items = dedupeBy([].concat(...rs.map(r => (r.ok ? r.items : []))));
    const prior = shelfOf.last && shelfOf.last[kind + '|' + lang];
    if (o.fresh && prior) { const old = new Set(prior.map(x => x.id)); items = items.filter(x => !old.has(x.id)); }
    items = items.slice(0, 16);
    if (!items.length) return { ok: false, msg: o.fresh ? 'No new items were returned. Try again later.' : 'Not available right now.' };
    shelfOf.last = shelfOf.last || {}; shelfOf.last[kind + '|' + lang] = items; cput(key, items, true); return { ok: true, items: visible(items), lang };
  }
  const featuredPlaylists = (lang, o) => shelfOf('playlist', lang, l => [`top ${l}`, `${l} hits`, `best of ${NOW - 1}`], o);
  const popularAlbums = (lang, o) => shelfOf('album', lang, l => [`new ${l} albums`, `${l} hit albums`], o);
  async function byVibe(mood, lang, o) {                     // fresh page rotation for repeat visits to a mood
    o = o || {}; lang = LANGS.includes(lang) ? lang : getLang();
    const label = String(mood || '').trim().slice(0, 48);
    if (!label) return { ok: false, msg: 'Choose a mood first.' };
    const q = label.toLowerCase() + ' ' + lang.toLowerCase() + ' songs';
    const key = q.toLowerCase(), previous = byVibe.last[key] || [];
    const old = new Set(previous.map(t => t.id));
    let picked = [], lastErr = null;
    /* Some Saavn hosts ignore page numbers. Try up to three rotated pages,
       but never silently refill a fresh mood with the previous batch. */
    const tries = o.fresh ? 3 : 1;
    for (let i = 0; i < tries && !picked.length; i++) {
      const page = o.fresh ? ((byVibe.pages[key] = ((byVibe.pages[key] || 0) + 1) % 8)) : 0;
      const r = await search(q, { limit: 30, signal: o.signal, fresh: !!o.fresh, page });
      if (!r.ok) { lastErr = r; if (r.aborted) return r; continue; }
      let items = visible(r.items || []);
      if (o.fresh) items = items.filter(t => !old.has(t.id));
      picked = arrange(items, null, cap() + 1);
    }
    if (!picked.length) return { ok: false, msg: o.fresh ? 'No new songs for this mood were returned. Try again later.' : (lastErr && lastErr.msg) || 'No songs found for this mood.' };
    byVibe.last[key] = picked.slice(0, 30);
    return { ok: true, items: picked, q, fresh: !!o.fresh };
  }
  byVibe.last = Object.create(null);
  byVibe.pages = Object.create(null);

  /* ---------- v65: the host's own "similar songs" route + songs by one artist (used by VNReco) ----------
     Hosts differ: some serve /api/songs/{id}/suggestions, some do not. A host that answers 404 for it is remembered
     for 12 hours so the next request does not waste a round trip there. */
  const KSUG = 'vn_saavn_sug', SUG_TTL = 12 * 3600 * 1000;
  const sugMemo = () => jget(KSUG, {});
  const sugDown = h => { const m = sugMemo(), e = m[h]; return !!(e && e.no && Date.now() - e.at < SUG_TTL); };
  const sugMark = (h, no) => { const m = sugMemo(); m[h] = { no: !!no, at: Date.now() }; ls.set(KSUG, JSON.stringify(m)); };
  async function suggestions(sid, o) {                       // -> { ok, items } (never throws)
    o = o || {}; sid = String(sid || '').replace(/^sv:/, ''); if (!sid) return { ok: false, msg: 'Missing id.' };
    if (/^yt~/.test(sid) && window.VNYTM && VNYTM.meta && VNYTM.meta()) { const y = await window.VNYTM.radio(sid, o.limit || 25, o); const items = visible(y.items || []).filter(t => t.sid !== sid); return items.length ? { ok: true, items } : { ok: false, msg: 'No similar songs right now.' }; }
    const key = ck('g', sid), hit = cget(key, TTL_SEARCH); if (hit) return { ok: true, items: visible(hit), cached: true };
    const lim = o.limit || 20; let last = null;
    for (const base of bases()) {
      if (sugDown(base)) continue;
      for (const u of [base + '/api/songs/' + encodeURIComponent(sid) + '/suggestions?limit=' + lim, base + '/songs/' + encodeURIComponent(sid) + '/suggestions?limit=' + lim]) {
        try {
          const p = await getJson(u, o.signal), list = arr(p), items = dedupe((list.length ? list : (p && p.data && Array.isArray(p.data) ? p.data : [])).map(toTrack)).filter(t => t && t.sid !== sid);
          if (items.length) { sugMark(base, false); rememberHost(base); cput(key, items, false); return { ok: true, items: visible(items) }; }
          last = new Error('empty');
        } catch (e) {
          if (e && e.name === 'AbortError' && o.signal && o.signal.aborted) return { ok: false, aborted: true, msg: '' };
          if (e && /HTTP (404|405|501)/.test(e.message || '')) { sugMark(base, true); break; }
          last = e;
        }
      }
    }
    return { ok: false, msg: navigator.onLine === false ? 'You are offline.' : 'No similar songs from the hosts' + (last && last.message ? ' (' + last.message + ')' : '') + '.' };
  }
  const primaryOf = t => norm(lead(t && t.artist));
  async function artistSongs(name, o) {                      // songs whose lead artist is this one (a plain search, filtered)
    o = o || {}; name = String(name || '').trim(); if (name.length < 2) return { ok: false, msg: 'Missing artist.' };
    const r = await search(name, { limit: o.limit || 25, signal: o.signal, fresh: !!o.fresh, page: o.page }); if (!r.ok) return r;
    const want = norm(name), own = r.items.filter(t => norm(t.artist).split(/,|&/).map(x => x.trim()).includes(want) || norm(t.artist).indexOf(want) >= 0);
    return { ok: true, items: own.length >= 3 ? own : r.items };
  }

  /* ---------- v119: song FILES through the same site (/api/dl) ----------
     audioProxy(url): the same-site address that streams one JioSaavn CDN file (Range works, so seeking works). '' when it cannot apply:
     not a JioSaavn CDN link, or this site has no /api (then the direct link is all there is).
     Playback tries the direct CDN link first (no server traffic) and flips to the proxy when the browser is refused; once the proxy has saved a
     song the next ones start there for 2 h (audioPrefersProxy), so a CDN that blocks this site does not cost a failed try on every song. */
  const CDN = /^https:\/\/([a-z0-9-]+\.)*(saavncdn\.com|jiosaavn\.com|saavn\.com)\//i, KAP = 'vn_saavn_apx';
  const dlOn = () => !!PX && Date.now() >= px.missing;
  function audioProxy(url, o) {
    url = String(url || '').replace(/^http:\/\//i, 'https://'); if (!dlOn() || !CDN.test(url)) return '';
    o = o || {}; return PXD + '?u=' + encodeURIComponent(url) + (o.name ? '&name=' + encodeURIComponent(String(o.name).slice(0, 90)) : '') + (o.dl ? '&dl=1' : '');
  }
  const audioPrefersProxy = () => { if (!dlOn()) return false; const v = jget(KAP, null); return !!(v && v.until > Date.now()); };
  function setAudioPrefersProxy(on) { if (on) ls.set(KAP, JSON.stringify({ until: Date.now() + 2 * 3600 * 1000 })); else { try { localStorage.removeItem(KAP); } catch (_) {} } }

  window.VNSaavn = { songKey, hasMovie, hq, LANGS, HOSTS, byName, resolveTrack, audioProxy, audioPrefersProxy, setAudioPrefersProxy, proxyState: () => ({ on: pxOn(), dl: dlOn(), path: PX, rewrite: rwOn() }), search, suggestions, artistSongs, primaryOf, latest, resolve, similar, getLang, setLang, toTrack, forYou, interest: { record, profile, queries: queriesFor }, typeOf, trending, featuredPlaylists, popularAlbums, searchAlbums, searchPlaylists, getAlbum, getPlaylist, byVibe, homeLangs, visible, _t: { pickByName, arr, pickUrl, pickImage, clean, arrange, clashes, toCollection } };
})();
