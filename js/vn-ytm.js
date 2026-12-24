/* VNmessenger v155 — YouTube Music source (client side).
   Songs come from music.youtube.com (the private InnerTube API, like Metrolist / OuterTune / InnerTune / ViMusic / Harmony / NewPipe)
   through the same-site proxy /api/ytm. This is NOT the YouTube Data API: no key, no quota.

   Track shape = the JioSaavn track shape, so search, home shelves, autoplay, queue and downloads work unchanged:
     { k:'a', src:'ytm', id:'ym:<videoId>', sid:'yt~<videoId>', url:'<same-site /api/ytm?a=play...>', title, artist, album, cover, dur, ... }
   The stream address never expires (the server resolves the real address at play time), so there is no "stale link" retry.

   Playback engine (Settings → Music → Playback engine), the same three choices as the Metrolist style dialog:
     innertube  eXtended InnerTube      InnerTube /player clients + cipher deobfuscator (+ PoToken when one is supplied)
     pipe       BravePipe (NewPipe)     NewPipe Extractor through Piped servers, Invidious as the second tier
     auto       Auto (try both)         InnerTube first, NewPipe when it fails; a retry starts on the other route
   js/vn-saavn.js asks this module first when the source is "ytm" and falls back to JioSaavn when YouTube Music cannot answer. */
(function () {
  'use strict';
  const W = window;
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }, del(k) { try { localStorage.removeItem(k); } catch (_) {} } };
  const jget = (k, d) => { try { const v = JSON.parse(ls.get(k)); return v == null ? d : v; } catch (_) { return d; } };
  /* the proxy address: the person's own (Settings > Music > Proxy address, e.g. a home server), else window.YTM_PROXY, else this site's /api/ytm */
  const baseNow = () => { try { const own = ls.get('vn_ytm_proxy'); if (own && /^https:\/\//.test(own)) return own.replace(/\/+$/, ''); if (W.YTM_PROXY === false) return ''; if (W.YTM_PROXY) return String(W.YTM_PROXY).replace(/\/+$/, ''); return typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? '/api/ytm' : ''; } catch (_) { return ''; } };
  /* the Android app (Capacitor) can talk to YouTube straight from the phone: native HTTP has no CORS and uses the phone's own connection, which YouTube does not block */
  const isNative = () => { try { return !!(W.Capacitor && W.Capacitor.isNativePlatform && W.Capacitor.isNativePlatform()); } catch (_) { return false; } };
  /* which route works is remembered, so the next songs go straight to it instead of waiting on one that is refused */
  let srvBadUntil = Number(ls.get('vn_ytm_srvbad')) || 0;
  const serverBad = () => srvBadUntil > Date.now();
  const markServerBad = () => { srvBadUntil = Date.now() + 15 * 60e3; ls.set('vn_ytm_srvbad', String(srvBadUntil)); };
  const clearServerBad = () => { srvBadUntil = 0; ls.del('vn_ytm_srvbad'); };
  const preferDevice = () => engine() === 'device' || (engine() === 'auto' && serverBad());
  function setProxy(u) { u = String(u || '').trim().replace(/\/+$/, ''); if (u && !/^https:\/\/[^\s]+$/.test(u)) return false; if (u) ls.set('vn_ytm_proxy', u); else ls.del('vn_ytm_proxy'); st.missing = 0; st.down = 0; ls.del(KMISS); clearServerBad(); return true; }
  let coreP = null;
  const loadCore = () => W.VNYTMCore ? Promise.resolve(W.VNYTMCore) : (coreP = coreP || new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'js/vn-ytm-native.js'; sc.onload = () => W.VNYTMCore ? res(W.VNYTMCore) : rej(new Error('core')); sc.onerror = () => { coreP = null; rej(new Error('core')); }; document.head.appendChild(sc); }));
  async function callLocal(q, o) {
    const C = await loadCore(), ctl = new AbortController(), to = setTimeout(() => ctl.abort(), (o && o.timeout) || 15000);
    try { const r = await C.handleYtm(new Request('https://phone.local/api/ytm?' + q, { signal: ctl.signal }), {}); const j = await r.json().catch(() => null); if (!r.ok || !j || j.ok === false) throw new Error(((j && j.error) || 'HTTP ' + r.status)); return j; } finally { clearTimeout(to); }
  }

  const KMISS = 'vn_ytm_missing', ENGINES = ['auto', 'innertube', 'pipe', 'device'], FORMATS = ['auto', 'm4a', 'webm'];
  const st = { missing: Number((jget(KMISS, {}) || {}).until) || 0, down: 0, po: '', vd: '', engineSeen: '' };

  /* ---------- preferences ---------- */
  /* stored in the app's preference store (so it is saved, exported and synced like the other settings); plain localStorage when that is not loaded yet */
  const pref = (k, lk, allowed, def) => { try { const x = W.VNX; const v = x && x.get ? x.get(k) : ls.get(lk); return allowed.includes(v) ? v : (allowed.includes(ls.get(lk)) ? ls.get(lk) : def); } catch (_) { return def; } };
  const setPref = (k, lk, v) => { ls.set(lk, v); try { W.VNX && W.VNX.set && W.VNX.set(k, v); } catch (_) {} };
  const source = () => 'mix'; /* v162: only JioSaavn audio (YouTube supplies lists and suggestions); the old stored choice is ignored. VNX.get('musicSource') */
  const setSource = v => setPref('musicSource', 'vn_music_source', v === 'saavn' ? 'saavn' : v === 'ytm' ? 'ytm' : 'mix');
  const engine = () => pref('musicEngine', 'vn_ytm_engine', ENGINES, 'auto'); /* VNX.get('musicEngine') */
  const setEngine = v => { if (ENGINES.includes(v)) setPref('musicEngine', 'vn_ytm_engine', v); };
  const dlFormat = () => pref('musicDlFmt', 'vn_ytm_dlfmt', FORMATS, 'auto'); /* VNX.get('musicDlFmt') */
  const setDlFormat = v => { if (FORMATS.includes(v)) setPref('musicDlFmt', 'vn_ytm_dlfmt', v); };
  const on = () => source() === 'ytm' && ((!!baseNow() && Date.now() >= st.missing && Date.now() >= st.down) || isNative());
  /* v161 "mix": lists, search and suggestions come from YouTube Music, the audio itself plays and downloads from JioSaavn */
  const mix = () => source() === 'mix';
  /* v167: JioSaavn is the default list source (most reliable). YouTube Music lists are used only when the person chooses them in Settings → Music. */
  const meta = () => { try { const v = localStorage.getItem('vn_music_source'); return v === 'mix' || v === 'ytm'; } catch (_) { return false; } };
  const available = () => (!!baseNow() && Date.now() >= st.missing) || isNative();
  const markMissing = () => { st.missing = Date.now() + 2 * 3600 * 1000; ls.set(KMISS, JSON.stringify({ until: st.missing })); };
  const markDown = () => { st.down = Date.now() + 20000; };
  let sFails = 0;
  /* a song whose stream could not be started on any route: two in a row pause the YouTube Music source for 10 minutes (JioSaavn answers meanwhile) */
  const streamFail = () => { sFails++; if (sFails >= 2) { st.down = Date.now() + 10 * 60e3; sFails = 0; return true; } return false; };
  const streamOk = fromServer => { sFails = 0; if (fromServer) clearServerBad(); };
  const markOk = () => { st.down = 0; if (st.missing) { st.missing = 0; ls.del(KMISS); } };
  const clearMissing = () => { st.missing = 0; st.down = 0; ls.del(KMISS); };

  /* ---------- helpers ---------- */
  const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const SCRIPTS = [[/[ఀ-౿]/, 'Telugu'], [/[஀-௿]/, 'Tamil'], [/[ಀ-೿]/, 'Kannada'], [/[ഀ-ൿ]/, 'Malayalam'], [/[਀-੿]/, 'Punjabi'], [/[ঀ-৿]/, 'Bengali'], [/[ऀ-ॿ]/, 'Hindi']];
  const LANG_WORDS = /\b(telugu|tamil|kannada|malayalam|hindi|punjabi|bengali|marathi|english)\b/i;
  const langOf = (t, hint) => { const s = String(t.title || '') + ' ' + String(t.artist || ''); for (const [re, l] of SCRIPTS) if (re.test(s)) return l; return hint || ''; };
  function toTrack(s, hint) {
    if (!s || !/^[\w-]{11}$/.test(String(s.id || ''))) return null;
    const title = String(s.title || '').trim(); if (!title) return null;
    const t = { k: 'a', src: 'ytm', id: 'ym:' + s.id, sid: 'yt~' + s.id, url: '', title, artist: String(s.artist || '').trim(), album: String(s.album || '').trim(), cover: String(s.cover || ''), dur: Number(s.dur) || 0, lang: '', year: String(s.year || '').slice(0, 4), date: String(s.year || ''), page: 'https://music.youtube.com/watch?v=' + s.id, mood: '', explicit: !!s.explicit, genre: '' };
    t.lang = langOf(t, hint); t.url = streamUrl(t); return t;
  }
  const vidOf = x => { const s = typeof x === 'string' ? x : (x && (x.sid || x.id)) || ''; const m = /^(?:yt~|ym:)?([\w-]{11})$/.exec(String(s)); return m ? m[1] : ''; };
  const isYt = x => !!x && (x.src === 'ytm' || /^yt~[\w-]{11}$/.test(String(x.sid || '')) || /^yt~[\w-]{11}$/.test(String(x || '')));

  /* the address the <audio> element (or a download) gets. `n` > 0 = a retry: the server starts on the other engine */
  function streamUrl(t, o) {
    o = o || {}; const id = o.id || vidOf(t); if (!id || !baseNow()) return '';
    let u = baseNow() + '?a=play&id=' + id + '&engine=' + (o.engine || engine()) + '&fmt=' + (o.fmt || (o.dl ? dlFormat() : 'auto'));
    if (o.n) u += '&try=' + o.n;
    if (st.po) u += '&po=' + encodeURIComponent(st.po) + (st.vd ? '&vd=' + encodeURIComponent(st.vd) : '');
    if (o.dl) { u += '&dl=1'; if (o.name) u += '&name=' + encodeURIComponent(String(o.name).slice(0, 90)); }
    return u;
  }

  /* ---------- network ---------- */
  async function call(params, o) {
    o = o || {}; if (!available()) throw new Error('unavailable');
    const q = Object.keys(params).filter(k => params[k] != null && params[k] !== '').map(k => k + '=' + encodeURIComponent(params[k])).join('&');
    /* the app on a phone: no server, or the server is refused -> the same code runs on the phone itself */
    if (isNative() && (!baseNow() || Date.now() < st.missing || Date.now() < st.down || srvBadUntil > Date.now())) return callLocal(q, o);
    if (!isNative()) return callServer(q, o); try { return await callServer(q, o); } catch (e) { if (e && e.name === 'AbortError') throw e; return callLocal(q, o); }
  }
  async function callServer(q, o) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), o.timeout || 12000), onAbort = () => ctl.abort();
    if (o.signal) { if (o.signal.aborted) ctl.abort(); else o.signal.addEventListener('abort', onAbort, { once: true }); }
    try {
      const r = await fetch(baseNow() + '?' + q, { signal: ctl.signal, headers: { accept: 'application/json' } });
      const type = (r.headers && r.headers.get && r.headers.get('content-type')) || '';
      if (r.status === 404 || (r.ok && type && !/json/i.test(type))) { markMissing(); throw new Error('no-proxy'); }   // a host without /api answers with a web page
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || j.ok === false) { markDown(); throw new Error(((j && j.error) || 'HTTP ' + r.status) + (j && j.detail && j.detail.length ? ' — ' + j.detail.join(' | ') : '')); }
      markOk(); return j;
    } finally { clearTimeout(to); if (o.signal) o.signal.removeEventListener('abort', onAbort); }
  }
  const cache = new Map();
  const cached = (k, ttl) => { const c = cache.get(k); return c && Date.now() - c.t < ttl ? c.v : null; };
  const keep = (k, v) => { cache.set(k, { t: Date.now(), v }); if (cache.size > 120) cache.delete(cache.keys().next().value); return v; };

  /* rotation pages: YouTube Music search has no page number, so a "next page" is a differently worded query (it keeps the fresh-picks logic of the home shelves working) */
  const PAGE_WORDS = ['', ' new', ' hits', ' latest', ' top', ' mix', ' best', ' songs'];
  async function search(query, o) {                           // -> { ok:true, items } | { ok:false, msg }
    o = o || {}; const q0 = String(query || '').trim().replace(/\s+/g, ' ').slice(0, 100); if (q0.length < 2) return { ok: false, msg: 'Type at least 2 letters.' };
    const page = Math.max(0, Math.min(7, Number(o.page) || 0)), q = (q0 + PAGE_WORDS[page]).slice(0, 110), key = 's|' + q + '|' + (o.limit || 20), hit = !o.fresh && cached(key, 5 * 60e3);
    if (hit) return { ok: true, items: hit.slice(), cached: true };
    try {
      const hint = (LANG_WORDS.exec(q0) || [])[1]; let raw = null;
      try { raw = (await call({ a: 'search', q, t: 'songs', limit: o.limit || 20, engine: engine() }, o)).items || []; } catch (e) { if (e && e.name === 'AbortError') throw e; }
      if (!raw || !raw.length) raw = await metaFallback('search', q, o.limit || 20);      // v162: second route
      const items = raw.map(x => toTrack(x, hint ? hint[0].toUpperCase() + hint.slice(1).toLowerCase() : '')).filter(Boolean);
      if (!items.length) return { ok: false, msg: 'No songs found.' }; keep(key, items); return { ok: true, items: items.slice() };
    } catch (e) { if (e && e.name === 'AbortError' && o.signal && o.signal.aborted) return { ok: false, aborted: true, msg: '' }; return { ok: false, msg: 'YouTube Music is unavailable right now (' + String((e && e.message) || e).slice(0, 40) + ').' }; }
  }
  async function suggest(q, o) { try { const j = await call({ a: 'suggest', q }, Object.assign({ timeout: 5000 }, o)); return j.items || []; } catch (_) { return []; } }
  async function radio(t, n, o) {                              // songs that follow this one (what Autoplay is built from)
    const id = vidOf(t); if (!id) return { ok: false, items: [] };
    const key = 'n|' + id, hit = cached(key, 5 * 60e3); if (hit) return { ok: true, items: hit.slice() };
    try {
      let raw = null; try { raw = (await call({ a: 'next', id, n: n || 25 }, o)).items || []; } catch (_) {}
      if (!raw || !raw.length) raw = await metaFallback('next', id, n || 25);                // v162: second route
      const items = raw.map(x => toTrack(x)).filter(Boolean); if (!items.length) return { ok: false, items: [] }; keep(key, items); return { ok: true, items: items.slice() };
    } catch (_) { return { ok: false, items: [] }; }
  }
  /* v162: lists and suggestions never depend on one route. 1) this site's /api/ytm (or the phone itself in the app), 2) the NewPipe-style Piped / Invidious servers asked from this browser.
     Only song information is read here (title, artist, length, cover); the audio always comes from JioSaavn. */
  const cleanArt = s => String(s || '').replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
  const isSongLen = d => !d || (d >= 60 && d <= 12 * 60);
  const asItem = (id, title, artist, dur, cover) => ({ id, title: String(title || '').trim(), artist: cleanArt(artist), album: '', cover: cover || ('https://i.ytimg.com/vi/' + id + '/hqdefault.jpg'), dur: Number(dur) || 0, year: '', explicit: false });
  const pipedId = u => { const m = /[?&]v=([\w-]{11})/.exec(String(u || '')); return m ? m[1] : ''; };
  async function metaFallback(kind, arg, limit) {                         // kind: 'search' | 'next' -> [item]
    const L = await devInstances(), bad = b => (devBad.get('m' + b) || 0) > Date.now(), mark = b => devBad.set('m' + b, Date.now() + 5 * 60e3);
    const tasks = [];
    L.piped.filter(b => !bad(b)).slice(0, 4).forEach(b => tasks.push(async () => {
      try {
        if (kind === 'search') { const j = await djget(b + '/search?q=' + encodeURIComponent(arg) + '&filter=music_songs', 6000); const out = (j.items || []).map(x => asItem(pipedId(x.url), x.title, x.uploaderName, x.duration, x.thumbnail)).filter(x => x.id && x.title && isSongLen(x.dur)); if (out.length) return out; }
        else { const j = await djget(b + '/streams/' + arg, 7000); const out = (j.relatedStreams || []).filter(x => x && x.type !== 'playlist' && x.type !== 'channel').map(x => asItem(pipedId(x.url), x.title, x.uploaderName, x.duration, x.thumbnail)).filter(x => x.id && x.title && isSongLen(x.dur)); if (out.length) return out; }
      } catch (_) {} mark(b); return null;
    }));
    L.inv.filter(b => !bad(b)).slice(0, 3).forEach(b => tasks.push(async () => {
      try {
        if (kind === 'search') { const j = await djget(b + '/api/v1/search?type=video&q=' + encodeURIComponent(arg + ' song'), 6000); const out = (Array.isArray(j) ? j : []).map(x => asItem(x.videoId, x.title, x.author, x.lengthSeconds, '')).filter(x => /^[\w-]{11}$/.test(x.id) && x.title && isSongLen(x.dur) && x.dur); if (out.length) return out; }
        else { const j = await djget(b + '/api/v1/videos/' + arg + '?fields=recommendedVideos', 7000); const out = (j.recommendedVideos || []).map(x => asItem(x.videoId, x.title, x.author, x.lengthSeconds, '')).filter(x => /^[\w-]{11}$/.test(x.id) && x.title && x.dur && isSongLen(x.dur)); if (out.length) return out; }
      } catch (_) {} mark(b); return null;
    }));
    const r = await devTry(tasks, 4); return r ? r.slice(0, limit || 25) : [];
  }
  const stripY = s => String(s || '').replace(/^[apy]:/, '').replace(/^yt~/, '');
  function toCollection(c, kind) {
    if (!c || !c.id) return null; return { kind, id: kind[0] + ':yt~' + c.id, cid: 'yt~' + c.id, title: c.title || '', sub: c.sub || c.artist || '', cover: c.cover || '', count: 0, year: String(c.year || '').slice(0, 4), lang: '', page: 'https://music.youtube.com/browse/' + c.id, explicit: false };
  }
  async function searchCollections(kind, query, o) {          // kind: 'album' | 'playlist'
    o = o || {}; const q = String(query || '').trim().replace(/\s+/g, ' ').slice(0, 100); if (q.length < 2) return { ok: false, msg: 'Type at least 2 letters.' };
    const page = Math.max(0, Math.min(7, Number(o.page) || 0)), qq = q + PAGE_WORDS[page], key = 'c|' + kind + '|' + qq, hit = !o.fresh && cached(key, 5 * 60e3); if (hit) return { ok: true, items: hit.slice(), cached: true };
    try { const j = await call({ a: 'search', q: qq, t: kind + 's', limit: o.limit || 16 }, o); const items = (j.items || []).map(c => toCollection(c, kind)).filter(Boolean); if (!items.length) return { ok: false, msg: 'Not available right now.' }; keep(key, items); return { ok: true, items: items.slice() }; }
    catch (e) { if (e && e.name === 'AbortError' && o.signal && o.signal.aborted) return { ok: false, aborted: true, msg: '' }; return { ok: false, msg: 'Not available right now.' }; }
  }
  async function getCollection(kind, cid, o) {                 // -> { ok, meta, items }
    const id = stripY(cid); if (!id) return { ok: false, msg: 'Missing id.' };
    try {
      const j = await call({ a: 'browse', id }, o), items = (j.tracks || []).map(x => toTrack(x)).filter(Boolean); if (!items.length) return { ok: false, msg: 'Not available right now.' };
      const meta = toCollection({ id, title: j.title, sub: j.sub, cover: j.cover }, kind) || {}; meta.count = items.length; meta.dur = items.reduce((a, t) => a + (t.dur || 0), 0); return { ok: true, items, meta };
    } catch (_) { return { ok: false, msg: 'Not available right now.' }; }
  }
  async function home(o) {                                     // -> { ok, shelves:[{title, songs:[track], cards:[collection]}] }
    try {
      const key = 'h', hit = !(o && o.fresh) && cached(key, 10 * 60e3); if (hit) return hit;
      const j = await call({ a: 'home' }, o);
      const shelves = (j.shelves || []).map(s => ({ title: s.title, songs: (s.songs || []).map(x => toTrack(x)).filter(Boolean), cards: (s.cards || []).map(c => toCollection(c, c.kind === 'album' ? 'album' : 'playlist')).filter(Boolean) })).filter(s => s.songs.length || s.cards.length);
      return keep(key, { ok: true, shelves });
    } catch (_) { return { ok: false, shelves: [] }; }
  }
  async function resolveTrack(tr) {                            // the stream address is stable, so this is instant
    const id = vidOf(tr); if (!id) return null;
    if (preferDevice() || (isNative() && !baseNow())) { const d = await deviceUrl(id); if (d) { const b0 = typeof tr === 'string' ? {} : tr; return { url: d.url, dev: true, track: Object.assign({}, b0, { url: d.url, src: 'ytm', sid: 'yt~' + id, id: 'ym:' + id }) }; } }
    if (!available() || (isNative() && !baseNow())) return null;
    const base = typeof tr === 'string' ? {} : tr, t = Object.assign({}, base, { url: streamUrl(base, { id }), src: 'ytm', sid: 'yt~' + id, id: 'ym:' + id }); if (typeof tr === 'string') t.url = baseNow() + '?a=play&id=' + id + '&engine=' + engine() + '&fmt=auto'; return { url: t.url, track: t };
  }

  /* ---------- on-device route (v159) ----------
     YouTube refuses hosting-provider addresses ("Sign in to confirm you're not a bot"), so the server cannot always find a stream. This phone's own
     connection is not refused: the Piped (NewPipe Extractor) and Invidious servers are asked from here, they allow browser requests, and their media
     proxy serves the audio, so the <audio> element can play it directly. Healthy servers are looked up live (cached 30 min). */
  const PIPED0 = ['https://pipedapi.kavin.rocks', 'https://api.piped.private.coffee', 'https://pipedapi.adminforge.de', 'https://pipedapi.leptons.xyz', 'https://piped-api.garudalinux.org', 'https://pipedapi.darkness.services', 'https://pipedapi.drgns.space'];
  const INV0 = ['https://inv.nadeko.net', 'https://yewtu.be', 'https://invidious.nerdvpn.de', 'https://invidious.privacyredirect.com', 'https://invidious.f5.si'];
  const devBad = new Map(); let devLive = null, devLiveAt = 0;
  async function djget(u, ms) { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(u, { signal: c.signal, headers: { accept: 'application/json' }, credentials: 'omit' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); } }
  let devLookup = false;
  async function devInstances(live) {
    if (devLive && Date.now() - devLiveAt < 30 * 60e3) return devLive;
    const o = { piped: [], inv: [] };
    try { const k = JSON.parse(localStorage.getItem('vn_dev_inst') || 'null'); if (k && Date.now() - k.t < 30 * 60e3) { devLive = k.v; devLiveAt = k.t; return devLive; } } catch (_) {}
    if (!live && !devLookup) { devLookup = true; setTimeout(() => { devInstances(true).finally(() => { devLookup = false; }); }, 0); return { piped: PIPED0.slice(0, 6), inv: INV0.slice(0, 4) }; }   // v162: never wait for the live list: start with the built-in servers, the live list is used from the next call
    await Promise.all([
      djget('https://piped-instances.kavin.rocks/', 3500).then(a => { o.piped = (Array.isArray(a) ? a : []).filter(x => x && /^https:\/\//.test(x.api_url || '') && (x.uptime_24h == null || x.uptime_24h > 70)).sort((x, y) => (y.uptime_24h || 0) - (x.uptime_24h || 0)).map(x => String(x.api_url).replace(/\/+$/, '')).slice(0, 8); }).catch(() => {}),
      djget('https://api.invidious.io/instances.json?sort_type=health', 3500).then(a => { o.inv = (Array.isArray(a) ? a : []).filter(x => x && x[1] && x[1].api === true && x[1].type === 'https' && /^https:\/\//.test(x[1].uri || '')).map(x => String(x[1].uri).replace(/\/+$/, '')).slice(0, 8); }).catch(() => {})
    ]);
    devLive = o; devLiveAt = Date.now(); try { localStorage.setItem('vn_dev_inst', JSON.stringify({ t: devLiveAt, v: o })); } catch (_) {}
    return o;
  }
  const audioPick = (list, fmt) => {                        // list: [{url, mime, bitrate}] -> best match (AAC/M4A unless WebM asked for), capped near 160 kbps
    const a = list.filter(x => x && /^https:/.test(x.url || '') && /audio/i.test(x.mime || 'audio')); if (!a.length) return null;
    const m4 = a.filter(x => /mp4|m4a|aac/i.test(x.mime || '')), wb = a.filter(x => /webm|opus/i.test(x.mime || ''));
    const pool = fmt === 'webm' ? (wb.length ? wb : a) : (m4.length ? m4 : a), cap = pool.filter(x => (x.bitrate || 0) <= 200000);
    return (cap.length ? cap : pool).sort((x, y) => (y.bitrate || 0) - (x.bitrate || 0))[0];
  };
  async function devTry(tasks, width) {
    return await new Promise(res => {
      let i = 0, active = 0, done = false; const next = () => {
        if (done) return; if (i >= tasks.length && !active) { done = true; return res(null); }
        while (active < width && i < tasks.length) { const t = tasks[i++]; active++; t().then(v => { if (!done && v) { done = true; res(v); } }).catch(() => {}).finally(() => { active--; next(); }); }
      }; next();
    });
  }
  async function deviceUrl(t, o) {                          // -> { url, mime, via } | null
    o = o || {}; const id = vidOf(t); if (!id) return null; const fmt = o.fmt || dlFormat(), key = 'dv|' + id + '|' + fmt, hit = cached(key, 20 * 60e3); if (hit) return hit;
    if (isNative()) {                                                  // the phone asks YouTube itself (InnerTube clients + cipher), no server, no proxy
      try { const C = await loadCore(), r = await C.resolveStream(id, { engine: 'innertube', fmt, tryN: 0, env: {} }); if (r && r.url) return keep(key, { url: r.url, mime: r.mime, via: 'phone · ' + (r.client || 'InnerTube'), native: true }); } catch (_) {}
    }
    const L = await devInstances(), ok = b => (devBad.get(b) || 0) <= Date.now(), bad = b => devBad.set(b, Date.now() + 120e3);
    const piped = L.piped.concat(PIPED0).filter((b, i, a) => a.indexOf(b) === i && ok(b)).slice(0, 8), inv = L.inv.concat(INV0).filter((b, i, a) => a.indexOf(b) === i && ok(b)).slice(0, 8);
    const pt = b => async () => {
      try {
        const j = await djget(b + '/streams/' + id, 7000), px = /^https:\/\//.test(j.proxyUrl || '') ? String(j.proxyUrl).replace(/\/+$/, '') : '';
        const f = audioPick((j.audioStreams || []).map(x => ({ url: x.url, mime: x.mimeType || (/opus|webm/i.test(x.format || '') ? 'audio/webm' : 'audio/mp4'), bitrate: x.bitrate })), fmt); if (!f) throw 0;
        let u = f.url; if (px) { try { const q = new URL(u); if (/googlevideo\.com$/.test(q.hostname)) { q.searchParams.set('host', q.hostname); u = px + q.pathname + q.search; } } catch (_) {} }
        return { url: u, mime: f.mime, via: b.replace(/^https:\/\//, '') };
      } catch (_) { bad(b); return null; }
    };
    const it = b => async () => {
      try {
        const j = await djget(b + '/api/v1/videos/' + id + '?local=true&fields=adaptiveFormats,lengthSeconds', 7000);
        const f = audioPick((j.adaptiveFormats || []).map(x => ({ url: /^\//.test(x.url || '') ? b + x.url : x.url, mime: String(x.type || ''), bitrate: Number(x.bitrate) || 0 })).filter(x => /^audio\//.test(x.mime)), fmt); if (!f) throw 0;
        return { url: f.url, mime: f.mime, via: b.replace(/^https:\/\//, '') };
      } catch (_) { bad(b); return null; }
    };
    const r = (await devTry(piped.map(pt), 4)) || (await devTry(inv.map(it), 4)); return r ? keep(key, r) : null;
  }
  /* what would play this song (engine, client, bitrate): used by "Test playback engines" and by the player's info line */
  async function probe(id, eng, o) {
    const t0 = Date.now();
    if (eng === 'device') { try { const d = await deviceUrl(id, { fmt: 'auto' }); return d ? { ok: true, ms: Date.now() - t0, engine: 'device', client: 'On-device', via: d.via, mime: d.mime } : { ok: false, ms: Date.now() - t0, msg: 'No Piped/Invidious server answered from this phone — ' + 'try again in a minute' }; } catch (e) { return { ok: false, ms: Date.now() - t0, msg: String(e && e.message || e).slice(0, 120) }; } }
    try { const j = await call({ a: 'resolve', id, engine: eng, fresh: 1 }, Object.assign({ timeout: 20000 }, o)); return { ok: true, ms: Date.now() - t0, engine: j.engine, client: j.client, via: j.via, bitrate: j.bitrate, mime: j.mime }; }
    catch (e) { return { ok: false, ms: Date.now() - t0, msg: String((e && e.message) || e).slice(0, 260) }; }
  }
  async function ping() { try { const r = await fetch(baseNow() + '?a=ping', { headers: { accept: 'application/json' } }); const j = await r.json(); if (j && j.ok) { markOk(); return j; } } catch (_) {} return null; }

  /* ---------- downloads (NewPipe style: choose the audio stream, the server names the file) ---------- */
  const safeName = s => String(s || 'song').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'song';
  const fileBase = t => safeName((t.title || 'song') + (t.artist ? ' - ' + String(t.artist).split(',')[0].trim() : ''));
  function downloadUrl(t, fmt) { return streamUrl(t, { dl: true, fmt: fmt || dlFormat(), name: fileBase(t) }); }
  const DL_FORMATS = [['auto', 'Best for this phone', 'AAC (.m4a) plays everywhere, including iPhone'], ['m4a', 'M4A · AAC', 'Works in every music app and on every device'], ['webm', 'WebM · Opus', 'Higher quality at a smaller size; some players cannot open it']];

  /* ---------- playback engine dialog (Settings → Music, and the player's source chip) ---------- */
  const ENGINE_INFO = [
    ['innertube', 'eXtended InnerTube', 'Talks to YouTube Music with several app clients plus a signature cipher deobfuscator. Most reliable and future proof.'],
    ['pipe', 'BravePipe (NewPipe)', 'Uses the NewPipe extractor through Piped servers, then Invidious. Lightweight, but may break with YouTube updates.'],
    ['device', 'On-device (your connection)', 'Finds the stream from this phone, not from the server, through NewPipe-style Piped / Invidious servers. Best when YouTube blocks the hosting server (bot check).'],
    ['auto', 'Auto (Try Both)', 'Tries the server’s InnerTube first, then BravePipe, and finally this device if the server is blocked.']
  ];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function dialog(title, body, foot) {
    const old = document.getElementById('vnyDlg'); if (old) old.remove();
    const o = document.createElement('div'); o.id = 'vnyDlg'; o.className = 'vny-dlg'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', title);
    o.innerHTML = '<div class="vny-card"><h2 class="vny-h">' + esc(title) + '</h2><div class="vny-body"></div>' + (foot ? '<div class="vny-foot"></div>' : '') + '</div>';
    const b = o.querySelector('.vny-body'); if (typeof body === 'string') b.innerHTML = body; else b.appendChild(body);
    const close = () => { o.classList.remove('on'); setTimeout(() => o.remove(), 300); try { document.removeEventListener('keydown', key, true); } catch (_) {} };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', key, true);
    o.addEventListener('click', e => { if (e.target === o) close(); });
    document.body.appendChild(o); requestAnimationFrame(() => { o.classList.add('on'); const f = o.querySelector('input:checked,button'); f && f.focus(); });
    return { el: o, close, body: b, foot: o.querySelector('.vny-foot') };
  }
  /* Settings > Music > Proxy address: a server the person runs (home PC, Raspberry Pi, a phone with Termux). YouTube does not block home connections. */
  function proxyDialog(onChange) {
    const d = dialog('Proxy address', '', false), now = ls.get('vn_ytm_proxy') || '';
    d.body.innerHTML = '<p class="vny-hint">Your own YouTube Music proxy (see docs/YTM_HOME_SERVER.md). Leave empty to use this site\u2019s built-in one. Must start with https://</p>' +
      '<input class="vny-input" id="vnyPx" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://music-home.example.com/api/ytm" value="' + esc(now) + '">' +
      '<div class="vny-res" id="vnyPxR" aria-live="polite"></div><button type="button" class="vny-test" id="vnyPxT">Save and test</button>';
    d.body.querySelector('#vnyPxT').addEventListener('click', async ev => {
      const b = ev.currentTarget, out = d.body.querySelector('#vnyPxR'), v = d.body.querySelector('#vnyPx').value.trim(); b.disabled = true;
      if (!setProxy(v)) { out.innerHTML = '<div class="vny-row bad"><span>Use an address that starts with https://</span></div>'; b.disabled = false; return; }
      out.innerHTML = '<span class="vny-sk"></span>'; const ok = await ping(); out.innerHTML = '<div class="vny-row ' + (ok ? 'ok' : 'bad') + '"><span>' + (v ? (ok ? 'Connected ✓ — songs will use your proxy' : 'Saved, but it did not answer. Check that it is running and reachable.') : 'Using this site\u2019s built-in proxy') + '</span></div>';
      b.disabled = false; try { onChange && onChange(v); } catch (_) {}
    });
    return d;
  }
  function engineDialog(onChange) {
    const cur = engine(), d = dialog('Playback engine', '', false);
    d.body.innerHTML = ENGINE_INFO.map(([k, n, t]) => '<label class="vny-opt"><input type="radio" name="vnyEng" value="' + k + '"' + (k === cur ? ' checked' : '') + '><span class="vny-radio" aria-hidden="true"></span><span class="vny-txt"><b>' + esc(n) + '</b><small>' + esc(t) + '</small></span></label>').join('') +
      '<button type="button" class="vny-test" id="vnyTest">Test the engines now</button><div class="vny-res" id="vnyRes" aria-live="polite"></div><p class="vny-hint vny-build">Build ' + BUILD + '</p>';
    d.body.addEventListener('change', e => { if (e.target && e.target.name === 'vnyEng') { setEngine(e.target.value); cache.clear(); try { onChange && onChange(e.target.value); } catch (_) {} setTimeout(d.close, 220); } });
    d.body.querySelector('#vnyTest').addEventListener('click', async ev => {
      const btn = ev.currentTarget, out = d.body.querySelector('#vnyRes'); btn.disabled = true; out.innerHTML = '<span class="vny-sk"></span><span class="vny-sk s2"></span>';
      if (!available()) { clearMissing(); }
      const rows = [], fails = 0; for (const [k, n] of ENGINE_INFO.slice(0, 3)) { const r = await probe('jNQXAC9IVRw', k); rows.push('<div class="vny-row ' + (r.ok ? 'ok' : 'bad') + '"><b>' + esc(n) + '</b><span>' + (r.ok ? esc((r.client || r.engine) + (r.bitrate ? ' · ' + Math.round(r.bitrate / 1000) + ' kbps' : '') + ' · ' + r.ms + ' ms') : 'Failed · ' + esc((r.msg || 'no answer').split(' — ')[0]) + ((r.msg || '').indexOf(' — ') > 0 ? '<small class="vny-why">' + esc(r.msg.split(' — ').slice(1).join(' ')) + '</small>' : '')) + '</span></div>'); if (!r.ok) fails++; out.innerHTML = rows.join(''); }
      if (fails >= 2) rows.push('<button type="button" class="vny-test vny-fixbtn" id="vnyFix">Fix playback \u2014 step by step</button>');
      out.innerHTML = rows.join(''); const fx = out.querySelector('#vnyFix'); if (fx) fx.addEventListener('click', () => helpDialog());
      btn.disabled = false;
    });
    return d;
  }
  /* Guided "Fix playback": explains why YouTube refuses, then gives the person the manual steps, each one a button. */
  const BUILD = 'v222';
  function helpDialog() {
    const d = dialog('Fix playback', '', false), nat = isNative(), proxy = ls.get('vn_ytm_proxy') || '';
    const step = (n, t, s, id, lab) => '<div class="vny-step"><span class="vny-n">' + n + '</span><div class="vny-txt"><b>' + t + '</b><small>' + s + '</small>' + (id ? '<button type="button" class="vny-test" data-fx="' + id + '">' + lab + '</button>' : '') + '</div></div>';
    d.body.innerHTML = '<p class="vny-hint">YouTube refuses requests that come from hosting servers (the \u201cbot check\u201d). It is not a bug in your account. Your own phone or home connection is not blocked, so the steps below move the work there. Try them in order.</p>' +
      step(0, 'Load the newest version', 'If this screen says a build older than ' + BUILD + ' (or the engine list has fewer than 4 engines) your phone is still using an old saved copy of the site. This clears it and reloads.', 'rf', 'Update the app now') +
      step(1, nat ? 'You are on the app \u2014 good' : 'Use the Android app', nat ? 'The app asks YouTube directly from your phone, so no server is needed.' : 'Install or update the Android app (APK) built from this version. The website cannot reach YouTube from your phone, the app can.', '', '') +
      step(2, 'Switch to On-device engine', 'Finds the stream from this phone through NewPipe-style servers.', 'dev', 'Use On-device') +
      step(3, 'Add your own proxy', proxy ? 'Saved: ' + esc(proxy) : 'Run the small home server (docs/YTM_HOME_SERVER.md) on a PC, Raspberry Pi or Termux and paste its https address.', 'px', 'Set proxy address') +
      step(4, 'Use JioSaavn for now', 'Plays and downloads full songs without YouTube while the block lasts.', 'sv', 'Switch source to JioSaavn') +
      step(5, 'Test again', 'Re-runs all engines and shows the exact reason.', 'te', 'Test engines') +
      '<p class="vny-hint vny-build">Build ' + BUILD + (nat ? ' \u00b7 app' : ' \u00b7 web') + ' \u00b7 engine ' + esc(engine()) + ' \u00b7 source ' + esc(source()) + '</p>';
    d.body.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-fx]'); if (!b) return; const k = b.dataset.fx;
      if (k === 'dev') { setEngine('device'); cache.clear(); b.textContent = 'On-device selected \u2713'; }
      else if (k === 'px') proxyDialog(() => {});
      else if (k === 'sv') { setSource('saavn'); b.textContent = 'JioSaavn selected \u2713'; }
      else if (k === 'rf') { b.textContent = 'Updating\u2026'; (async () => { try { const rg = await navigator.serviceWorker.getRegistrations(); await Promise.all(rg.map(r => r.unregister())); } catch (_) {} try { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); } catch (_) {} location.reload(); })(); }
      else if (k === 'te') engineDialog(() => {});
    });
    return d;
  }
  function downloadDialog(tr, go) {
    const d = dialog('Download', '', false);
    d.body.innerHTML = '<p class="vny-sub">' + esc(tr.title || 'Song') + (tr.artist ? ' · ' + esc(String(tr.artist).split(',')[0]) : '') + '</p>' + DL_FORMATS.map(([k, n, t]) => '<label class="vny-opt"><input type="radio" name="vnyFmt" value="' + k + '"' + (k === dlFormat() ? ' checked' : '') + '><span class="vny-radio" aria-hidden="true"></span><span class="vny-txt"><b>' + esc(n) + '</b><small>' + esc(t) + '</small></span></label>').join('');
    d.body.addEventListener('change', e => { if (e.target && e.target.name === 'vnyFmt') { setDlFormat(e.target.value); setTimeout(() => { d.close(); try { go && go(e.target.value); } catch (_) {} }, 180); } });
    return d;
  }
  const engineLabel = () => (ENGINE_INFO.find(x => x[0] === engine()) || ENGINE_INFO[3])[1];

  W.VNYTM = {
    get BASE() { return baseNow(); }, isNative, setProxy, serverBad, markServerBad, preferDevice, source, setSource, mix, meta, engine, setEngine, engineLabel, ENGINES, ENGINE_INFO, dlFormat, setDlFormat, DL_FORMATS,
    on, available, clearMissing, ping, state: () => ({ base: baseNow(), native: isNative(), on: on(), source: source(), engine: engine(), missing: st.missing > Date.now() }),
    toTrack, vidOf, isYt, deviceUrl, streamFail, streamOk, streamUrl, downloadUrl, fileBase, search, suggest, radio, searchCollections, getCollection, home, resolveTrack, probe,
    setPoToken(po, vd) { st.po = String(po || '').slice(0, 600); st.vd = String(vd || '').slice(0, 200); cache.clear(); },
    engineDialog, proxyDialog, helpDialog, downloadDialog, langOf,
    audioProxy: () => '', audioPrefersProxy: () => false, setAudioPrefersProxy() {}
  };
})();
