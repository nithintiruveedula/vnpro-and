/* =========================================================
   VNmessenger v122 — VNPRO Recommendation Engine (VNProReco)
   Layers on top of VNReco / VNCatalog; nothing leaves the device.

   1. Data processor   catalog rows -> normalised songs -> sparse feature vectors (artist, language, mood, genre, era, album, idf-weighted)
   2. Content ML       cosine similarity (inverted index) + a Naive Bayes classifier that fills in missing moods / genres
   3. Behaviour ML     every complete / skip / replay / like / playlist-add / search-play / repeat becomes a signed, time-decayed
                       vote (long-term half-life 60 days, short-term 3 days) -> taste vector, artist / language / mood / era affinity
   4. Collaborative    item-item co-occurrence from your own sessions (+ importCooccurrence() for server-side data when it exists)
   5. Transitions      Witten-Bell back-off Markov model over your listening order: song(2nd order) -> song(1st) -> artist -> cluster
   6. Hybrid ranker    content + taste + behaviour + collaborative + transition + mood/era fit + novelty - recently shown,
                       Gumbel exploration noise seeded per app-open, then MMR diversity re-rank (artist cap, mood continuity, dedupe)
   7. Shelves          Smart Queue, Daily Mix 1..n (k-means on taste), Discover Weekly, On Repeat, Rewind (recover favourites),
                       Era throwbacks, Mood Discovery, Song / Artist Radio, Perfect Next Song (Smart Autoplay)
   8. Local data       IndexedDB (events, songs, impressions) with an in-memory fallback.
   9. v123             match cache (JioSaavn ids + "no official match" memory + idle warm-up), "why this song" reasons, taste-only reset, on/off pref

   Fresh on every open: each app open gets a new salt (exploration noise) and every song shown / queued is remembered, so the
   next open down-ranks what you were just shown. The same salt gives the same shelves while you stay in the app.
========================================================= */
(function () {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  if (root.VNProReco) return;

  /* ---------- helpers ---------- */
  let clockFn = () => Date.now();
  const now = () => clockFn();
  const DAY = 864e5, HL_LONG = 60 * DAY, HL_SHORT = 3 * DAY;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const norm = x => String(x == null ? '' : x).toLowerCase().replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s-\s.*$/, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const hash = s => { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const decay = (age, hl) => Math.pow(0.5, Math.max(0, age) / hl);
  const decade = y => Math.floor(y / 10) * 10;
  const splitArtists = s => String(s || '').split(/,|&| feat\.? | ft\.? | x | and /i).map(a => norm(a)).filter(a => a.length > 1);
  const BAD = /\b(?:remix|re-?mix|cover|karaoke|tribute|instrumental|lo-?fi|slowed|reverb|sped up|8d|mashup|nightcore|ringtone|bgm|dj|jukebox|medley)\b/i;
  const keyOf = (title, artist) => norm(title) + '|' + (splitArtists(artist)[0] || '');
  const MOODS = ['workout', 'chill', 'romance', 'party', 'happy', 'sad', 'drive'];
  const TIME_MOODS = [['happy', 'chill'], ['drive', 'happy', 'workout'], ['romance', 'party', 'chill'], ['chill', 'sad', 'romance']];
  const bucketOf = h => (h >= 5 && h < 11 ? 0 : h >= 11 && h < 17 ? 1 : h >= 17 && h < 22 ? 2 : 3);
  const cap1 = s => String(s || '').replace(/\b\p{L}/gu, c => c.toUpperCase());
  const dot = (a, b) => { if (a.size > b.size) { const t = a; a = b; b = t; } let s = 0; a.forEach((w, k) => { const v = b.get(k); if (v) s += w * v; }); return s; };
  const l2 = m => { let n = 0; m.forEach(v => { n += v * v; }); n = Math.sqrt(n) || 1; m.forEach((v, k) => m.set(k, v / n)); return m; };
  const scriptLang = s => /[\u0C00-\u0C7F]/.test(s) ? 'telugu' : /[\u0B80-\u0BFF]/.test(s) ? 'tamil' : /[\u0900-\u097F]/.test(s) ? 'hindi' : /[\u0C80-\u0CFF]/.test(s) ? 'kannada' : /[\u0D00-\u0D7F]/.test(s) ? 'malayalam' : /[\uAC00-\uD7AF]/.test(s) ? 'korean' : /[\u0A00-\u0A7F]/.test(s) ? 'punjabi' : '';

  /* =========================================================
     Local listening data: IndexedDB with an in-memory fallback
  ========================================================= */
  const Store = (() => {
    const mem = { events: [], songs: new Map(), kv: new Map() };
    let db = null, seq = 1, useMem = true;
    const idb = () => (typeof indexedDB !== 'undefined' ? indexedDB : null);
    function open() {
      return new Promise(res => {
        const I = idb(); if (!I) return res(false);
        let rq; try { rq = I.open('vnpro_reco', 1); } catch (_) { return res(false); }
        rq.onupgradeneeded = () => { const d = rq.result; if (!d.objectStoreNames.contains('events')) d.createObjectStore('events', { keyPath: 'k', autoIncrement: true }); if (!d.objectStoreNames.contains('songs')) d.createObjectStore('songs', { keyPath: 'id' }); if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv', { keyPath: 'k' }); };
        rq.onsuccess = () => { db = rq.result; useMem = false; res(true); };
        rq.onerror = rq.onblocked = () => res(false);
      });
    }
    const tx = (st, mode) => db.transaction(st, mode).objectStore(st);
    const req = r => new Promise(res => { r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
    return {
      open, memOnly: () => useMem,
      async all(st) { if (useMem) return st === 'events' ? mem.events.slice() : Array.from(mem[st].values()); try { return (await req(tx(st, 'readonly').getAll())) || []; } catch (_) { return []; } },
      async putMany(st, rows) { if (!rows.length) return; if (useMem) { rows.forEach(r => { if (st === 'events') { r.k = r.k || seq++; mem.events.push(r); } else mem[st].set(r.id || r.k, r); }); return; } try { const t = db.transaction(st, 'readwrite'), o = t.objectStore(st); rows.forEach(r => o.put(r)); await new Promise(res => { t.oncomplete = t.onerror = t.onabort = () => res(); }); } catch (_) {} },
      async delMany(st, keys) { if (!keys.length) return; if (useMem) { if (st === 'events') { const s = new Set(keys); mem.events = mem.events.filter(e => !s.has(e.k)); } else keys.forEach(k => mem[st].delete(k)); return; } try { const t = db.transaction(st, 'readwrite'), o = t.objectStore(st); keys.forEach(k => o.delete(k)); await new Promise(res => { t.oncomplete = t.onerror = t.onabort = () => res(); }); } catch (_) {} },
      async clearTaste() { mem.events = []; mem.kv.delete('imp'); if (!useMem) { try { tx('events', 'readwrite').clear(); tx('kv', 'readwrite').delete('imp'); } catch (_) {} } },
      async clear() { mem.events = []; mem.songs.clear(); mem.kv.clear(); if (!useMem) { try { ['events', 'songs', 'kv'].forEach(s => tx(s, 'readwrite').clear()); } catch (_) {} } }
    };
  })();

  /* =========================================================
     1. Data processor: songs, features, vectors
  ========================================================= */
  const S = {
    songs: [], byId: new Map(), byKey: new Map(), post: new Map(), df: new Map(), idf: new Map(), langs: new Set(), artistsN: 0,
    nbMood: null, nbGenre: null, ready: false, shelfMeta: {}
  };
  const FT = { a: 1.0, l: .8, m: .9, g: .7, d: .5, b: .35 };

  function newSong(o) {
    const artists = splitArtists(o.artist);
    return { id: o.id, title: String(o.title || '').trim(), artist: String(o.artist || '').trim(), artists, lead: artists[0] || '', album: norm(o.album || ''), year: +o.year || 0,
      lang: norm(o.lang || '') || scriptLang(o.title || ''), genres: o.genres || {}, moods: o.moods || {}, cover: o.cover || '', yt: o.yt || '', sid: o.sid || '',
      pop: o.pop || 0, src: o.src || 'cat', tags: o.tags || new Set(), vec: null, moodPred: false, track: o.track || null };
  }
  /* shelf ids describe songs: mood-chill, mood-chill-global, genre-hip-hop, top-telugu, english-90s, artist-xyz, new-/classic-<lang> */
  function tagsFromShelf(id, lang) {
    const t = { moods: [], genres: [], lang: '', era: '' }; let m;
    if ((m = /^mood-([a-z]+)/.exec(id))) t.moods.push(m[1]);
    if ((m = /^genre-(.+)$/.exec(id))) t.genres.push(m[1].replace(/-/g, ' '));
    if ((m = /^(?:top|new|classic)-([a-z]+)$/.exec(id))) t.lang = m[1];
    else if (lang && lang !== 'mood' && lang !== 'artist' && lang !== 'genre') t.lang = norm(lang);
    if (/^english-90s/.test(id)) t.era = '1990'; else if (/^english-2000s/.test(id)) t.era = '2000'; else if (/^english-2010s/.test(id)) t.era = '2010';
    return t;
  }
  function addRow(row, shelfId, rank, len, shelfLang) {
    const [title, artist, year, cover] = row, yt = '', sid = '';   /* v125: CSV links ignored (training data only) */ if (!title || BAD.test(title) || BAD.test(artist || '')) return null;
    const k = keyOf(title, artist), tg = tagsFromShelf(shelfId, shelfLang);
    let s = S.byKey.get(k);
    const pop = (1 - rank / Math.max(1, len)) * (/^top-|^yt-|^english-/.test(shelfId) ? 1 : .6);
    if (!s) {
      s = newSong({ id: sid ? 'sv:' + sid : yt ? 'yt:' + yt : 'c:' + hash(k).toString(36), title, artist, year, cover, yt, sid, lang: tg.lang, pop });
      S.byKey.set(k, s); S.byId.set(s.id, s); S.songs.push(s);
    } else {
      if (sid && !s.sid) { S.byId.delete(s.id); s.sid = sid; s.id = 'sv:' + sid; S.byId.set(s.id, s); }
      if (yt && !s.yt) s.yt = yt; if (!s.cover && cover) s.cover = cover; if (!s.year && year) s.year = +year; if (!s.lang && tg.lang) s.lang = tg.lang;
      s.pop = Math.max(s.pop, pop);
    }
    tg.moods.forEach(m => { s.moods[m] = 1; }); tg.genres.forEach(g => { s.genres[g] = 1; });
    if (!s.year && tg.era) s.year = +tg.era + 5;
    s.tags.add(shelfId); return s;
  }
  function ingestCatalog(data) {
    if (!data) return 0; const before = S.songs.length;
    (data.shelves || []).concat(data.albums || []).forEach(sh => (sh.items || []).forEach((r, i) => addRow(r, sh.id || '', i, sh.items.length, sh.lang)));
    /* optional big catalog: data/songs.json rows [title, artist, year, cover, yt, sid, lang, album, genre, mood] */
    (data.songs || []).forEach(r => {
      const s = addRow([r[0], r[1], r[2], r[3], r[4], r[5]], 'songs', 1, 2, r[6]); if (!s) return;
      if (r[7] && !s.album) s.album = norm(r[7]); if (r[8]) s.genres[norm(r[8])] = 1; if (r[9]) s.moods[norm(r[9])] = 1; if (r[6] && !s.lang) s.lang = norm(r[6]);
    });
    return S.songs.length - before;
  }

  /* ---- Naive Bayes (multinomial) used for mood + genre classification ---- */
  function NB() { return { cls: new Map(), tok: new Map(), n: 0, V: new Set() }; }
  const nbTokens = s => { const f = ['a:' + s.lead, 'l:' + s.lang, 'd:' + (s.year ? decade(s.year) : '')]; if (s.album) f.push('b:' + s.album); norm(s.title).split(' ').filter(w => w.length > 2).slice(0, 4).forEach(w => f.push('t:' + w)); return f.filter(x => !/:$/.test(x)); };
  function nbTrain(m, s, label) { const c = m.cls.get(label) || { n: 0, tot: 0, w: new Map() }; c.n++; m.n++; nbTokens(s).forEach(t => { c.w.set(t, (c.w.get(t) || 0) + 1); c.tot++; m.V.add(t); }); m.cls.set(label, c); }
  function nbPredict(m, s) {
    if (!m || m.n < 20) return null; const toks = nbTokens(s), out = []; let mx = -1e9;
    m.cls.forEach((c, label) => { let lp = Math.log(c.n / m.n); toks.forEach(t => { lp += Math.log(((c.w.get(t) || 0) + .3) / (c.tot + .3 * m.V.size)); }); out.push([label, lp]); if (lp > mx) mx = lp; });
    let z = 0; out.forEach(o => { o[1] = Math.exp(o[1] - mx); z += o[1]; }); return out.map(o => [o[0], o[1] / z]).sort((a, b) => b[1] - a[1]);
  }
  function trainClassifiers() {
    S.nbMood = NB(); S.nbGenre = NB();
    S.songs.forEach(s => { if (s.moodPred) return; const ms = Object.keys(s.moods); if (ms.length) ms.forEach(m => nbTrain(S.nbMood, s, m)); const gs = Object.keys(s.genres); gs.forEach(g => nbTrain(S.nbGenre, s, g)); });
  }
  function classify(s) {                        // fill gaps with soft predictions (kept apart from known labels so they never train the model)
    if (!Object.keys(s.moods).length) { const p = nbPredict(S.nbMood, s); if (p) { s.moodPred = true; p.slice(0, 2).forEach(([m, pr], i) => { if (pr > (i ? .25 : .1)) s.moods[m] = +(pr * .6).toFixed(3); }); } }
    if (!Object.keys(s.genres).length) { const p = nbPredict(S.nbGenre, s); if (p && p[0][1] > .45) s.genres[p[0][0]] = +(p[0][1] * .7).toFixed(3); }
  }
  const classifyMood = meta => { const s = newSong(Object.assign({ id: 'tmp' }, meta)); const p = nbPredict(S.nbMood, s); return p ? p.slice(0, 3).map(x => ({ mood: x[0], p: +x[1].toFixed(3) })) : []; };

  /* ---- vectors ---- */
  function rawFeats(s) {
    const f = []; s.artists.slice(0, 3).forEach((a, i) => f.push(['a:' + a, FT.a * (i ? .5 : 1)]));
    if (s.lang) f.push(['l:' + s.lang, FT.l]); for (const m in s.moods) f.push(['m:' + m, FT.m * s.moods[m]]); for (const g in s.genres) f.push(['g:' + g, FT.g * s.genres[g]]);
    if (s.year) f.push(['d:' + decade(s.year), FT.d]); if (s.album) f.push(['b:' + s.album, FT.b]); return f;
  }
  function buildVec(s) { const v = new Map(); rawFeats(s).forEach(([k, w]) => v.set(k, (v.get(k) || 0) + w * (S.idf.get(k) || 1.5))); s.vec = l2(v); }
  function index(s, idx) { s.vec.forEach((_, k) => { let p = S.post.get(k); if (!p) S.post.set(k, p = []); p.push(idx); }); }
  /* language gaps: script of the title, then the artist's usual language, then the global-chart shelves the song came from */
  function inferLangs() {
    const al = new Map(); S.songs.forEach(s => { if (s.lang && s.lead) { let m = al.get(s.lead); if (!m) al.set(s.lead, m = new Map()); m.set(s.lang, (m.get(s.lang) || 0) + 1); } });
    S.songs.forEach(s => {
      if (s.lang) return; const sl = scriptLang(s.title); if (sl) { s.lang = sl; return; }
      for (const a of s.artists) { const m = al.get(a); if (m) { let b = '', n = 0; m.forEach((c, l) => { if (c > n) { n = c; b = l; } }); if (b) { s.lang = b; return; } } }
      const tg = Array.from(s.tags).join(' '); if (/k-pop/.test(tg)) s.lang = 'korean'; else if (/latin/.test(tg)) s.lang = 'spanish'; else if (/global|genre-(pop|hip-hop|rock|indie|r-n-b|dance|acoustic)/.test(tg)) s.lang = 'english';
    });
  }
  function finalize() {
    inferLangs(); trainClassifiers(); S.songs.forEach(classify);
    S.df.clear(); S.langs.clear(); const ar = new Set();
    S.songs.forEach(s => { rawFeats(s).forEach(([k]) => S.df.set(k, (S.df.get(k) || 0) + 1)); if (s.lang) S.langs.add(s.lang); s.artists.forEach(a => ar.add(a)); });
    const N = S.songs.length; S.idf.clear(); S.df.forEach((d, k) => S.idf.set(k, Math.log((N + 1) / (d + 1)) + 1));
    S.post.clear(); S.songs.forEach((s, i) => { buildVec(s); index(s, i); }); S.artistsN = ar.size; S.ready = true; bump();
  }
  /* songs we meet while listening (provider results not in the catalog) join the index so they have vectors, neighbours and history */
  function addPlayed(rec) {
    let s = S.byId.get(rec.id) || S.byKey.get(keyOf(rec.title, rec.artist)); if (s) { if (rec.track && !s.track) s.track = rec.track; return s; }
    s = newSong({ id: rec.id, title: rec.title, artist: rec.artist, album: rec.album, year: rec.year, lang: rec.lang, cover: rec.cover, sid: rec.sid || '', src: 'play', track: rec.track });
    const mood = norm(rec.mood || ''); if (MOODS.includes(mood)) s.moods[mood] = 1; if (rec.genre) s.genres[norm(rec.genre)] = .8;
    classify(s); buildVec(s); S.songs.push(s); S.byId.set(s.id, s); S.byKey.set(keyOf(s.title, s.artist), s); index(s, S.songs.length - 1); return s;
  }
  /* nearest songs to a query vector via the inverted index */
  function neighbors(q, k, skip) {
    const sc = new Map(); q.forEach((w, key) => { const p = S.post.get(key); if (!p) return; for (let i = 0; i < p.length; i++) { const s = S.songs[p[i]], v = s.vec.get(key); if (v) sc.set(p[i], (sc.get(p[i]) || 0) + w * v); } });
    const out = []; sc.forEach((v, i) => { const s = S.songs[i]; if (!skip || !skip.has(s.id)) out.push([s, v]); }); out.sort((a, b) => b[1] - a[1]); return out.slice(0, k);
  }
  const yearProx = (a, b) => (a && b ? Math.exp(-Math.abs(a - b) / 6) : .5);
  const simSongs = (a, b) => dot(a.vec, b.vec) * .88 + yearProx(a.year, b.year) * .12;

  /* =========================================================
     2. Listening events + behaviour model
  ========================================================= */
  const SIG = { complete: 1, play: .35, skipEarly: -1.1, skipLate: -.35, replay: 2, like: 3, unlike: -2.2, playlist: 1.5, search: 1, dislike: -5 };
  let EV = [], pendingEv = [], flushT = 0, ver = 0, SESS = '', lastEvAt = 0, SALT = '', saltN = 0;
  const bump = () => { ver++; };
  function newSession() { SALT = Math.floor(Math.random() * 1e9).toString(36) + (now() % 1e6).toString(36); saltN++; SESS = SALT; lastEvAt = now(); bump(); return SALT; }
  function flush() { clearTimeout(flushT); flushT = 0; const rows = pendingEv; pendingEv = []; Store.putMany('events', rows); }
  function pushEvent(e) {
    const t = now(); if (t - lastEvAt > 45 * 60e3) SESS = 's' + t.toString(36); lastEvAt = t; e.at = e.at || t; e.sess = e.sess || SESS; e.hr = new Date(e.at).getHours();
    EV.push(e); pendingEv.push(e); if (!flushT) flushT = setTimeout(flush, 400);
    if (EV.length > 6500) { const drop = EV.splice(0, EV.length - 5500), ks = drop.map(x => x.k).filter(Boolean); Store.delMany('events', ks); }
    bump();
  }
  const evSong = {};               // trackId -> canonical song id
  function canon(t) {
    if (!t) return null; const id = String(t.id || ''); if (evSong[id]) return S.byId.get(evSong[id]) || null;
    let s = S.byId.get(id) || S.byKey.get(keyOf(t.title, t.artist)); if (!s && (t.title || '')) { s = addPlayed({ id, title: t.title, artist: t.artist, album: t.album, year: t.year, lang: t.lang, cover: t.cover, sid: t.sid, mood: t.mood, genre: t.genre, track: slimTrack(t) }); Store.putMany('songs', [Object.assign(songRow(s), { album: t.album || '', mood: t.mood || '' })]); }
    if (s) { evSong[id] = s.id; if (!s.track && t.k === 'a') { s.track = slimTrack(t); if (t.sid && !s.sid) s.sid = t.sid; Store.putMany('songs', [songRow(s)]); } } return s;
  }
  const songRow = s => ({ id: s.id, title: s.title, artist: s.artist, album: '', year: s.year, lang: s.lang, cover: s.cover, sid: s.sid, mood: '', track: s.track });
  const slimTrack = t => ({ byName: 1, k: t.k || 'a', src: t.src || 'saavn', id: t.id, sid: t.sid || '', url: '', title: t.title, artist: t.artist, album: t.album || '', cover: t.cover || '', dur: t.dur || 0, lang: t.lang || '', year: t.year || '', date: t.date || '', page: t.page || '', mood: t.mood || '', explicit: !!t.explicit, genre: t.genre || '' });
  /* ev: complete | play | skip (extra.pos seconds) | replay | like | unlike | playlist | search | dislike */
  function record(ev, track, extra) {
    const s = canon(track); if (!s || !ev) return null; extra = extra || {}; let type = ev;
    if (ev === 'skip') type = (extra.pos != null && extra.pos < 10) ? 'skipEarly' : 'skipLate';
    if (!(type in SIG)) return null;
    if (ev === 'complete') { const prev = lastOf(s.id, ['complete']); if (prev && now() - prev.at < DAY) pushEvent({ id: s.id, ev: 'replay', ctx: extra.ctx || '' }); }
    pushEvent({ id: s.id, ev: type, pos: extra.pos || 0, ctx: extra.ctx || '' }); return s;
  }
  function lastOf(id, evs) { for (let i = EV.length - 1; i >= 0 && i > EV.length - 400; i--) if (EV[i].id === id && evs.includes(EV[i].ev)) return EV[i]; return null; }

  /* ---- profile (cached per version) ---- */
  let PC = null;
  function profile() {
    if (PC && PC.ver === ver) return PC; const t = now();
    const st = new Map(), A = new Map(), L = new Map(), M = new Map(), Y = new Map(), tasteL = new Map(), tasteS = new Map(), hourM = [{}, {}, {}, {}]; let positives = 0;
    const days = new Map();
    EV.forEach(e => {
      const s = S.byId.get(e.id); if (!s) return; const w0 = SIG[e.ev]; if (!w0) return; const age = t - e.at, dl = decay(age, HL_LONG), ds = decay(age, HL_SHORT);
      let r = st.get(e.id); if (!r) st.set(e.id, r = { plays: 0, completes: 0, skips: 0, earlySkips: 0, replays: 0, liked: false, playlist: 0, search: 0, first: e.at, last: 0, lastPos: 0, score: 0, recent: 0, days: new Set() });
      r.last = Math.max(r.last, e.at); r.first = Math.min(r.first, e.at);
      if (e.ev === 'play') r.plays++; else if (e.ev === 'complete') { r.completes++; r.days.add(Math.floor(e.at / DAY)); } else if (e.ev === 'skipEarly') { r.skips++; r.earlySkips++; } else if (e.ev === 'skipLate') r.skips++;
      else if (e.ev === 'replay') r.replays++; else if (e.ev === 'like') r.liked = true; else if (e.ev === 'unlike') r.liked = false; else if (e.ev === 'playlist') r.playlist++; else if (e.ev === 'search') r.search++;
      if (e.ev === 'play') r.days.add(Math.floor(e.at / DAY));
      const w = w0 * dl; r.score += w; r.recent += w0 * decay(age, 7 * DAY);
      if (w0 > 0) positives++;
      /* the taste vectors are signed sums of song vectors */
      s.vec.forEach((v, k) => { tasteL.set(k, (tasteL.get(k) || 0) + v * w0 * dl); tasteS.set(k, (tasteS.get(k) || 0) + v * w0 * ds); });
      const lead = s.lead; if (lead) A.set(lead, (A.get(lead) || 0) + w * 1.0);
      if (s.lang) L.set(s.lang, (L.get(s.lang) || 0) + w);
      for (const m in s.moods) M.set(m, (M.get(m) || 0) + w * s.moods[m]);
      if (s.year && w0 > 0) Y.set(s.year, (Y.get(s.year) || 0) + w);
      if (w0 > 0 && (e.ev === 'complete' || e.ev === 'play')) { const hb = hourM[bucketOf(e.hr)]; for (const m in s.moods) hb[m] = (hb[m] || 0) + s.moods[m] * dl; }
    });
    /* long-term preference: a song heard on several different days is a favourite, not a phase */
    st.forEach(r => { r.repeat = Math.min(1, Math.max(0, r.days.size - 1) / 3) + Math.min(.5, r.replays * .25); if (r.repeat > 0 && r.score > 0) r.score *= 1 + r.repeat * .5; });
    const mx = m => { let x = 1; m.forEach(v => { if (Math.abs(v) > x) x = Math.abs(v); }); return x; };
    const aMx = mx(A), lMx = mx(L), mMx = mx(M), yMx = mx(Y);
    const nrm = m => { l2(m); return m; };
    PC = { ver, st, artist: A, lang: L, mood: M, year: Y, aMx, lMx, mMx, yMx, tasteL: nrm(tasteL), tasteS: nrm(tasteS), hourM, positives, n: EV.length,
      cold: positives < 5, artistAff: a => clamp((A.get(a) || 0) / aMx, -1, 1), langAff: l => clamp((L.get(l) || 0) / lMx, -1, 1), moodAff: m => clamp((M.get(m) || 0) / mMx, -1, 1) };
    return PC;
  }
  /* cold start: nothing listened to yet -> the languages chosen in Settings act as a tiny taste */
  function prefLangs() { try { const l = (root.VNX && root.VNX.get && root.VNX.get('musicLangs')) || []; const g = root.VNSaavn && root.VNSaavn.getLang && root.VNSaavn.getLang(); return [g].concat(l).filter(Boolean).map(norm).filter((x, i, a) => a.indexOf(x) === i); } catch (_) { return []; } }
  const tasteScore = s => { const P = profile(); if (P.cold) { const pl = prefLangs(); return pl.includes(s.lang) ? .5 : 0; } return dot(P.tasteL, s.vec) * .65 + dot(P.tasteS, s.vec) * .35; };

  /* ---- era analysis ---- */
  function eraProfile() {
    const P = profile(), h = {}; let tot = 0;
    P.year.forEach((w, y) => { for (let d = -4; d <= 4; d++) { const k = y + d, g = Math.exp(-d * d / (2 * 2.2 * 2.2)) * w; h[k] = (h[k] || 0) + g; } tot += w; });
    const yrs = Object.keys(h).map(Number).sort((a, b) => a - b); if (!yrs.length || tot <= 0) return { windows: [], decades: [] };
    const cand = []; for (let y0 = yrs[0]; y0 <= yrs[yrs.length - 1] - 0; y0++) { let sum = 0; for (let y = y0; y < y0 + 6; y++) sum += h[y] || 0; cand.push({ from: y0, to: y0 + 5, w: sum }); }
    cand.sort((a, b) => b.w - a.w); const win = []; cand.forEach(c => { if (win.length < 2 && !win.some(x => Math.abs(x.from - c.from) < 7)) win.push(c); });
    const dec = {}; P.year.forEach((w, y) => { dec[decade(y)] = (dec[decade(y)] || 0) + w; });
    return { windows: win.map(w => ({ from: w.from, to: w.to, share: +(w.w / (tot * 1.0)).toFixed(3) })), decades: Object.keys(dec).map(d => ({ decade: +d, w: dec[d] })).sort((a, b) => b.w - a.w) };
  }
  const eraAff = y => { if (!y) return 0; const P = profile(); if (P.cold || !P.year.size) return 0; let s = 0, mx = 0; P.year.forEach((w, yy) => { const g = Math.exp(-Math.pow(y - yy, 2) / (2 * 2.5 * 2.5)); s += w * g; if (w > mx) mx = w; }); return clamp(s / Math.max(1, mx * 2.2), 0, 1); };

  /* =========================================================
     3. Collaborative signals (item-item co-occurrence within sessions) + transitions (Markov)
  ========================================================= */
  let TC = null; const extCooc = new Map();
  function listens() {                         // ordered "I really listened to this" list, with session ids
    const out = []; EV.forEach(e => {
      if (e.ev !== 'play' && e.ev !== 'complete') return; const last = out[out.length - 1];
      if (last && last.id === e.id && e.at - last.at < 15 * 60e3) { if (e.ev === 'complete') last.w = 1; return; }
      out.push({ id: e.id, at: e.at, sess: e.sess, w: e.ev === 'complete' ? 1 : .5 });
    }); return out;
  }
  function models() {
    if (TC && TC.ver === ver) return TC; const t = now(), L = listens(), tr = { n1: new Map(), n2: new Map(), na: new Map(), nc: new Map() }, co = new Map();
    const add = (m, ctx, nx, w) => { let c = m.get(ctx); if (!c) m.set(ctx, c = { m: new Map(), N: 0 }); c.m.set(nx, (c.m.get(nx) || 0) + w); c.N += w; };
    for (let i = 1; i < L.length; i++) {
      const a = L[i - 1], b = L[i]; if (a.sess !== b.sess || b.at - a.at > 3 * 3600e3 || a.id === b.id) continue;
      const sa = S.byId.get(a.id), sb = S.byId.get(b.id); if (!sa || !sb) continue; const w = b.w * decay(t - b.at, HL_LONG);
      add(tr.n1, a.id, b.id, w); if (sa.lead && sb.lead && sa.lead !== sb.lead) add(tr.na, sa.lead, sb.lead, w); add(tr.nc, clusterOf(sa), clusterOf(sb), w);
      if (i > 1) { const p = L[i - 2]; if (p.sess === a.sess && p.id !== a.id) add(tr.n2, p.id + '|' + a.id, b.id, w); }
    }
    /* co-occurrence: songs that were both listened to within 6 steps in one session */
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length && j <= i + 6; j++) {
      if (L[i].sess !== L[j].sess || L[i].id === L[j].id) continue; const w = Math.min(L[i].w, L[j].w) / (j - i);
      [[L[i].id, L[j].id], [L[j].id, L[i].id]].forEach(([x, y]) => { let m = co.get(x); if (!m) co.set(x, m = new Map()); m.set(y, (m.get(y) || 0) + w); });
    }
    TC = { ver, tr, co, L }; return TC;
  }
  function clusterOf(s) { let m = '-', b = 0; for (const k in s.moods) if (s.moods[k] > b) { b = s.moods[k]; m = k; } return (s.lang || '-') + '|' + m + '|' + (s.year ? decade(s.year) : '-'); }
  function coocScore(id, recentIds) {
    const M = models(); let s = 0; recentIds.forEach((r, i) => { const m = M.co.get(r); if (m && m.get(id)) s += m.get(id) / (1 + i * .5); const e = extCooc.get(r); if (e && e.get(id)) s += e.get(id) / (1 + i * .5); });
    return Math.min(1, s / 3);
  }
  function importCooccurrence(map) { Object.keys(map || {}).forEach(a => { let m = extCooc.get(a); if (!m) extCooc.set(a, m = new Map()); Object.keys(map[a]).forEach(b => m.set(b, +map[a][b] || 0)); }); bump(); }

  /* Witten-Bell back-off: P(c | ctx) = (count(ctx,c) + T(ctx) * P_lower(c)) / (N(ctx) + T(ctx)) */
  const wb = (ctx, c, base) => { if (!ctx || !ctx.N) return base; const T = ctx.m.size; return ((ctx.m.get(c) || 0) + T * base) / (ctx.N + T); };
  function transitionProbs(lastIds, pool) {
    const M = models(), tr = M.tr, z = lastIds[lastIds.length - 1], y = lastIds[lastIds.length - 2], sz = S.byId.get(z), out = new Map();
    if (!sz || !pool.length) return out;
    const clSz = clusterOf(sz), cnt = { a: new Map(), c: new Map() };
    pool.forEach(s => { cnt.a.set(s.lead, (cnt.a.get(s.lead) || 0) + 1); const c = clusterOf(s); cnt.c.set(c, (cnt.c.get(c) || 0) + 1); });
    const nCl = Math.max(4, tr.nc.size + 2), nAr = Math.max(10, S.artistsN);
    const ctxC = tr.nc.get(clSz), ctxA = tr.na.get(sz.lead), c1 = tr.n1.get(z), c2 = y ? tr.n2.get(y + '|' + z) : null, cy = y ? tr.n1.get(y) : null;
    let sum = 0; pool.forEach(s => {
      const pcl = wb(ctxC, clusterOf(s), 1 / nCl) / cnt.c.get(clusterOf(s)), pa = wb(ctxA, s.lead, 1 / nAr) / cnt.a.get(s.lead);
      const base = .6 * pa + .4 * pcl, p1 = wb(c1, s.id, base), skip = cy ? wb(cy, s.id, base) : p1;       // skip-gram: "y _ c"
      const p = wb(c2, s.id, p1 * .75 + skip * .25); out.set(s.id, p); sum += p;
    });
    if (sum > 0) out.forEach((p, id) => out.set(id, p / sum)); return out;
  }
  const hasTransData = () => models().tr.n1.size > 0;

  /* =========================================================
     4. Hybrid ranker + diversity
  ========================================================= */
  const IMP = new Map();                       // id -> { n, at }  songs already shown / queued (persisted)
  const impPenalty = id => { const e = IMP.get(id); return e ? Math.min(2.5, .9 * e.n) * decay(now() - e.at, 7 * DAY) : 0; };
  let impT = 0;
  function markShown(list) {
    const t = now(); list.forEach(s => { const e = IMP.get(s.id); IMP.set(s.id, { n: e ? Math.min(6, e.n * decay(t - e.at, 7 * DAY) + 1) : 1, at: t }); });
    if (IMP.size > 3000) Array.from(IMP.entries()).sort((a, b) => a[1].at - b[1].at).slice(0, 800).forEach(([k]) => IMP.delete(k));
    clearTimeout(impT); impT = setTimeout(() => Store.putMany('kv', [{ k: 'imp', v: Array.from(IMP.entries()) }]), 600);
  }
  const WTS = {
    next: { lang: .9, content: 1.2, taste: 1.5, artist: .5, stat: 1, collab: .9, trans: 2.2, mood: .6, era: .3, pop: .2, novel: .2, noise: .22 },
    radio: { lang: 1.7, content: 2.6, taste: 1.0, artist: .3, stat: .8, collab: .6, trans: .7, mood: .5, era: .3, pop: .25, novel: .2, noise: .35 },
    daily: { content: 1.4, taste: 1.8, artist: .7, stat: 1, collab: .6, trans: 0, mood: .5, era: .4, pop: .25, novel: .3, noise: .45 },
    discover: { content: .8, taste: 1.9, artist: -.2, stat: 1, collab: .5, trans: 0, mood: .5, era: .3, pop: .35, novel: 1.4, noise: .7 },
    mood: { content: .3, taste: 1.3, artist: .4, stat: .8, collab: .3, trans: 0, mood: 2.4, era: .2, pop: .3, novel: .5, noise: .5 },
    era: { content: .5, taste: 1.5, artist: .5, stat: 1, collab: .4, trans: 0, mood: .3, era: 1.4, pop: .3, novel: .4, noise: .45 }
  };
  const nowMoods = () => { const P = profile(), hb = bucketOf(new Date(now()).getHours()), out = {}; TIME_MOODS[hb].forEach((m, i) => { out[m] = (out[m] || 0) + (1 - i * .25); }); const h = P.hourM[hb]; let mx = 0; for (const m in h) mx = Math.max(mx, h[m]); if (mx > 0) for (const m in h) out[m] = (out[m] || 0) + 1.5 * h[m] / mx; return out; };
  /* score one song for a context. Returns { s, why, p } where p are the parts, so tests and the "why" labels can see them */
  function scoreSong(s, ctx) {
    const P = profile(), W = WTS[ctx.mode] || WTS.next, st = P.st.get(s.id), p = {};
    p.content = ctx.seedVec ? dot(s.vec, ctx.seedVec) * .88 + (ctx.seedYear ? yearProx(s.year, ctx.seedYear) * .12 : 0) : 0;
    p.lang = ctx.seedLang ? (s.lang === ctx.seedLang ? 1 : s.lang ? -.6 : 0) : 0;
    p.taste = tasteScore(s); p.artist = P.artistAff(s.lead);
    p.stat = 0; if (st) { if (st.liked) p.stat += 1; p.stat += Math.min(1, st.repeat || 0) * .7; p.stat -= Math.min(1.2, st.earlySkips * .6 + (st.skips - st.earlySkips) * .2); const ago = now() - st.last; if (!ctx.allowRecent) { if (ago < 12 * 3600e3) p.stat -= 1; else if (ago < 3 * DAY) p.stat -= .4; } }
    p.collab = ctx.recent && ctx.recent.length ? coocScore(s.id, ctx.recent) : 0;
    p.trans = ctx.trans ? (ctx.trans.get(s.id) || 0) * (ctx.transScale || 1) : 0;
    let mf = 0; if (ctx.moodTarget) mf = s.moods[ctx.moodTarget] || 0; else { const nm = ctx.nowMoods || nowMoods(); let z = 0; for (const m in nm) { mf += nm[m] * (s.moods[m] || 0); z += nm[m]; } mf = z ? mf / z : 0; }
    p.mood = mf; p.era = ctx.eraRange ? (s.year >= ctx.eraRange[0] && s.year <= ctx.eraRange[1] ? 1 : s.year ? Math.exp(-Math.min(Math.abs(s.year - ctx.eraRange[0]), Math.abs(s.year - ctx.eraRange[1])) / 4) * .6 : 0) : eraAff(s.year);
    p.pop = s.pop; p.novel = ctx.discover ? (st && (st.completes || st.plays) ? -1 : (P.artistAff(s.lead) > .35 ? .2 : 1)) : (st ? 0 : .3);
    const u = Math.min(.9999, Math.max(1e-4, rng(hash(SALT + '|' + (ctx.key || ctx.mode) + '|' + s.id))())); p.noise = -Math.log(-Math.log(u));
    let sc = 0; for (const k in p) sc += (W[k] || 0) * p[k]; sc -= impPenalty(s.id) * (ctx.imp == null ? 1 : ctx.imp);
    if (P.cold) sc += .6 * (prefLangs().includes(s.lang) ? 1 : -.4);          // cold start: honour the chosen languages
    let why = ''; const contrib = { content: W.content * p.content, trans: W.trans * p.trans, collab: W.collab * p.collab, artist: W.artist * p.artist, mood: W.mood * p.mood, era: W.era * p.era, taste: W.taste * p.taste, novel: W.novel * p.novel };
    let bk = '', bv = .25; for (const k in contrib) if (contrib[k] > bv) { bv = contrib[k]; bk = k; }
    why = { trans: 'You often play this next', collab: 'Played in the same sessions as your songs', artist: 'More from ' + cap1(s.artists[0] || ''), mood: ctx.moodTarget ? cap1(ctx.moodTarget) + ' pick' : 'Fits this time of day', era: 'From your era', novel: 'Something new for you', content: 'Similar to what you played', taste: 'Matches your taste' }[bk] || 'Picked for you';
    return { s: sc, why, p };
  }
  const moodDot = (a, b) => { let d = 0; for (const m in a.moods) if (b.moods[m]) d += a.moods[m] * b.moods[m]; return d; };
  /* greedy MMR re-rank: relevance - redundancy, an artist cap, no artist twice in a row, no hard mood clash with the previous song */
  function select(cands, n, o) {
    o = o || {}; const lam = o.lambda == null ? .78 : o.lambda, cap = o.cap || 2, out = [], used = new Map(), pool = cands.slice().sort((a, b) => b.sc - a.sc).slice(0, 260), seenKeys = new Set(o.excludeKeys || []);
    let prev = o.last || null;
    while (out.length < n && pool.length) {
      let bi = -1, bv = -1e9, fb = -1;
      for (let i = 0; i < pool.length; i++) {
        const c = pool[i], s = c.song, k = keyOf(s.title, s.artist); if (seenKeys.has(k)) continue; if ((used.get(s.lead) || 0) >= cap) continue;
        if (prev && prev.lead && prev.lead === s.lead) { if (fb < 0) fb = i; continue; }
        let red = 0; for (let j = Math.max(0, out.length - 6); j < out.length; j++) red = Math.max(red, simSongs(s, out[j].song));
        let v = lam * c.sc - (1 - lam) * red * 3; if (prev && Object.keys(prev.moods).length && Object.keys(s.moods).length && moodDot(prev, s) < .05) v -= .8;
        if (v > bv) { bv = v; bi = i; }
      }
      if (bi < 0) bi = fb; if (bi < 0) break; const c = pool.splice(bi, 1)[0]; out.push(c); used.set(c.song.lead, (used.get(c.song.lead) || 0) + 1); seenKeys.add(keyOf(c.song.title, c.song.artist)); prev = c.song;
    }
    return out;
  }
  /* candidate pool: neighbours of the seed / taste + mood / language / era picks + a random exploration sample */
  function candidates(o) {
    const P = profile(), set = new Map(), skip = o.exclude || new Set(), add = (s, from) => { if (s && !skip.has(s.id) && !set.has(s.id)) set.set(s.id, s); };
    if (o.seedVec) neighbors(o.seedVec, o.seedK || 260, skip).forEach(([s]) => add(s)); if (!P.cold) neighbors(P.tasteL, 240, skip).forEach(([s]) => add(s));
    if (o.moodTarget) S.songs.forEach(s => { if ((s.moods[o.moodTarget] || 0) > .25) add(s); });
    if (o.eraRange) S.songs.forEach(s => { if (s.year >= o.eraRange[0] - 1 && s.year <= o.eraRange[1] + 1) add(s); });
    if (P.cold || set.size < 60) { const pl = prefLangs(); S.songs.forEach(s => { if (!pl.length || pl.includes(s.lang)) add(s); }); }
    const r = rng(hash(SALT + '|explore|' + (o.key || ''))); for (let i = 0; i < 70 && S.songs.length; i++) add(S.songs[Math.floor(r() * S.songs.length)]);
    return Array.from(set.values()).filter(s => !BAD.test(s.title));
  }
  const seedVecOf = list => { const v = new Map(); list.forEach((s, i) => s.vec.forEach((w, k) => v.set(k, (v.get(k) || 0) + w * (1 / (1 + i * .6))))); return l2(v); };

  /* ---- Perfect Next Song: last songs of the session -> transition probabilities + taste profile ---- */
  function recentIds(n) { const L = models().L; return L.slice(-(n || 3)).map(x => x.id); }
  function perfectNext(o) {
    o = o || {}; const n = o.n || 12, exclude = new Set(o.exclude || []), last = (o.last && o.last.length ? o.last : recentIds(3)).filter(id => S.byId.has(id)).slice(-3);
    const lastSongs = last.map(id => S.byId.get(id)), seedVec = lastSongs.length ? seedVecOf(lastSongs.slice().reverse()) : null;
    last.forEach(id => exclude.add(id));
    const excludeKeys = lastSongs.map(s => keyOf(s.title, s.artist)); (o.excludeKeys || []).forEach(k => excludeKeys.push(k));
    const key = 'next|' + (o.key || ''), pool = candidates({ seedVec, exclude, key }), out = [], chosen = [], ctxIds = last.slice();
    const hasT = ctxIds.length && hasTransData(), nm = nowMoods(), common = { mode: 'next', seedVec, recent: last.slice().reverse(), key, nowMoods: nm, seedYear: lastSongs.length ? lastSongs[lastSongs.length - 1].year : 0, seedLang: lastSongs.length ? lastSongs[lastSongs.length - 1].lang : '', allowRecent: false };
    const base = pool.map(s => ({ song: s, r: scoreSong(s, common) }));
    let prev = lastSongs[lastSongs.length - 1] || null; const remaining = new Map(base.map(b => [b.song.id, b]));
    for (let i = 0; i < n && remaining.size; i++) {
      const arr = Array.from(remaining.values()), tp = hasT ? transitionProbs(ctxIds, arr.map(a => a.song)) : null;
      let mxT = 0; if (tp) tp.forEach(v => { if (v > mxT) mxT = v; });
      const cs = arr.map(b => { const w = WTS.next; let sc = b.r.s; if (tp && mxT > 0) sc += w.trans * (tp.get(b.song.id) || 0) / mxT; return { song: b.song, sc, why: b.r.why, tp: tp ? tp.get(b.song.id) || 0 : 0 }; });
      const pick = select(cs, 1, { last: prev, cap: o.cap || 2, excludeKeys: excludeKeys.concat(chosen.map(c => keyOf(c.song.title, c.song.artist))), lambda: .8 }); if (!pick.length) break;
      const c = pick[0]; if (out.filter(x => x.song.lead === c.song.lead).length >= (o.cap || 2)) { remaining.delete(c.song.id); i--; continue; }
      out.push(c); chosen.push(c); remaining.delete(c.song.id); prev = c.song; ctxIds.push(c.song.id); if (ctxIds.length > 3) ctxIds.shift(); common.recent = ctxIds.slice().reverse(); common.seedVec = seedVecOf(ctxIds.map(id => S.byId.get(id)).reverse()); common.seedLang = c.song.lang || common.seedLang;
    }
    return out.map(c => ({ song: c.song, score: +c.sc.toFixed(3), why: c.why, transition: +c.tp.toFixed(4) }));
  }
  /* ---- radio / artist radio ---- */
  function radio(seed, o) {
    o = o || {}; const s0 = typeof seed === 'string' ? S.byId.get(seed) : (seed && seed.vec ? seed : canon(seed)); if (!s0) return [];
    const exclude = new Set(o.exclude || []); exclude.add(s0.id); const key = 'radio|' + s0.id, ctx = { mode: 'radio', seedVec: s0.vec, seedYear: s0.year, seedLang: s0.lang, recent: [s0.id], key, allowRecent: true };
    const pool = candidates({ seedVec: s0.vec, exclude, key, seedK: 320 }), tp = hasTransData() ? transitionProbs([s0.id], pool) : null; let mx = 0; if (tp) tp.forEach(v => { if (v > mx) mx = v; });
    const cs = pool.map(s => { const r = scoreSong(s, ctx); return { song: s, sc: r.s + (tp && mx ? WTS.radio.trans * (tp.get(s.id) || 0) / mx : 0), why: r.why || 'Similar to ' + s0.title }; });
    return select(cs, o.n || 25, { last: s0, cap: o.cap || 2, excludeKeys: [keyOf(s0.title, s0.artist)].concat(o.excludeKeys || []) }).map(c => ({ song: c.song, score: +c.sc.toFixed(3), why: c.why }));
  }
  function artistRadio(name, o) {
    o = o || {}; const a = norm(name), own = S.songs.filter(s => s.artists.includes(a)); if (!own.length) return [];
    own.sort((x, y) => (y.pop + tasteScore(y)) - (x.pop + tasteScore(x))); const seed = own[0], more = radio(seed, { n: o.n || 30, cap: 3, exclude: own.slice(0, 6).map(s => s.id) });
    const first = own.slice(0, 8).map(s => ({ song: s, score: 9, why: 'By ' + cap1(a) })), have = new Set(first.map(c => c.song.id));
    const mix = []; let i = 0, j = 0; while (mix.length < (o.n || 30) && (i < first.length || j < more.length)) { if (j < more.length && (mix.length % 3 === 2 || i >= first.length)) { if (!have.has(more[j].song.id)) mix.push(more[j]); j++; } else if (i < first.length) mix.push(first[i++]); else j++; }
    return mix;
  }
  /* smart queue: perfect-next chained from the last songs (or from your taste when there is no history) */
  function smartQueue(o) {
    o = o || {}; const hist = recentIds(3); let q = perfectNext({ n: o.n || 25, exclude: o.exclude, last: o.last || hist, cap: o.cap || 2, key: o.key || 'queue' });
    if (!q.length) q = perfectNext({ n: o.n || 25, last: [], exclude: o.exclude, key: 'queue-cold' }); markShown(q.map(x => x.song)); return q;
  }

  /* =========================================================
     5. Shelves
  ========================================================= */
  const known = () => { const P = profile(), out = []; P.st.forEach((r, id) => { const s = S.byId.get(id); if (s && r.score > .3) out.push(s); }); return out; };
  function pickItems(cands, n, o) { return select(cands, n, o || {}).map(c => ({ song: c.song, score: +c.sc.toFixed(3), why: c.why })); }
  function scoreAll(pool, ctx) { return pool.map(s => { const r = scoreSong(s, ctx); return { song: s, sc: r.s, why: r.why }; }); }

  /* k-means (cosine) over the songs closest to your taste; deterministic farthest-first start */
  function kmeans(songs, k) {
    if (songs.length <= k) return songs.map(s => [s]); const cent = [songs[0].vec];
    while (cent.length < k) { let bi = -1, bv = 2; songs.forEach((s, i) => { let m = -1; cent.forEach(c => { m = Math.max(m, dot(s.vec, c)); }); if (m < bv) { bv = m; bi = i; } }); cent.push(songs[bi].vec); }
    let asg = new Array(songs.length).fill(0);
    for (let it = 0; it < 6; it++) {
      songs.forEach((s, i) => { let b = 0, bs = -1; cent.forEach((c, j) => { const d = dot(s.vec, c); if (d > bs) { bs = d; b = j; } }); asg[i] = b; });
      for (let j = 0; j < k; j++) { const m = new Map(); songs.forEach((s, i) => { if (asg[i] === j) s.vec.forEach((w, key) => m.set(key, (m.get(key) || 0) + w)); }); if (m.size) cent[j] = l2(m); }
    }
    const groups = Array.from({ length: k }, () => []); songs.forEach((s, i) => groups[asg[i]].push(s)); return groups.filter(g => g.length >= 4).map((g, i) => { g.centroid = cent[asg.indexOf(i) >= 0 ? i : 0]; return g; });
  }
  const dominant = (list, f) => { const c = new Map(); list.forEach(s => { const v = f(s); if (v) c.set(v, (c.get(v) || 0) + 1); }); let b = '', bn = 0; c.forEach((n, v) => { if (n > bn) { bn = n; b = v; } }); return b; };
  const topMoodOf = s => { let m = '', b = 0; for (const k in s.moods) if (s.moods[k] > b) { b = s.moods[k]; m = k; } return m; };
  function dailyMixes(o) {
    o = o || {}; const P = profile(), mixes = [], key = 'daily';
    let basePool;
    if (P.cold) { const pl = prefLangs(); basePool = S.songs.filter(s => !pl.length || pl.includes(s.lang)); } else { basePool = neighbors(P.tasteL, 420).map(x => x[0]).concat(known()); basePool = Array.from(new Set(basePool)); }
    basePool = basePool.filter(s => !BAD.test(s.title)).sort((a, b) => b.pop - a.pop).slice(0, 520);
    const k = clamp(Math.round(Math.sqrt(Math.max(4, P.positives)) / 1.5) + 1, 2, o.k || 5), groups = kmeans(basePool, k).sort((a, b) => b.length - a.length);
    groups.forEach((g, gi) => {
      const lang = dominant(g, s => s.lang), mood = dominant(g, topMoodOf), arts = {}; g.forEach(s => { arts[s.lead] = (arts[s.lead] || 0) + 1 + tasteScore(s); });
      const top = Object.keys(arts).sort((a, b) => arts[b] - arts[a]).slice(0, 3), ctx = { mode: 'daily', seedVec: g.centroid, key: key + gi, imp: 1 };
      const gset = new Set(g.map(x => x.id)), grown = g.concat(neighbors(g.centroid, 140).map(x => x[0]).filter(x => !gset.has(x.id) && (!lang || !x.lang || x.lang === lang)));
      const sc = scoreAll(grown, ctx), fam = new Set(known().map(s => s.id)), famC = sc.filter(c => fam.has(c.song.id)), newC = sc.filter(c => !fam.has(c.song.id));
      famC.forEach(c => { c.sc += .3; }); const nFam = Math.round((o.n || 24) * .3);
      const items = pickItems(famC, Math.min(nFam, famC.length), { cap: 2 }).concat(pickItems(newC, (o.n || 24), { cap: 2 })).filter((x, i, a) => a.findIndex(y => y.song.id === x.song.id) === i);
      const sel = select(items.map(x => ({ song: x.song, sc: x.score, why: x.why })), o.n || 24, { cap: 2 }).map(c => ({ song: c.song, score: +c.sc.toFixed(3), why: c.why }));
      if (sel.length >= 6) mixes.push({ id: 'daily-' + (gi + 1), title: 'Daily Mix ' + (mixes.length + 1), sub: top.map(cap1).join(', ') + ' and more', tag: [cap1(lang), cap1(mood)].filter(Boolean).join(' · '), kind: 'daily', items: sel });
    });
    return mixes;
  }
  function discoverWeekly(o) {
    o = o || {}; const P = profile(), exclude = new Set(); P.st.forEach((r, id) => { exclude.add(id); });
    const ctx = { mode: 'discover', discover: true, key: 'discover', imp: 1.4 }; if (!P.cold) ctx.seedVec = P.tasteL;
    const pool = candidates({ seedVec: ctx.seedVec, exclude, key: 'discover' });
    return { id: 'discover', title: 'Discover Weekly', sub: 'New songs picked from your taste', kind: 'discover', items: pickItems(scoreAll(pool, ctx), o.n || 30, { cap: 2, lambda: .72 }) };
  }
  function onRepeat(o) {
    const P = profile(), rows = []; P.st.forEach((r, id) => { const s = S.byId.get(id); if (!s) return; const v = r.recent + (r.liked ? 1 : 0); if (r.completes + r.plays >= 2 && v > .8) rows.push({ song: s, sc: v, why: 'Played ' + (r.completes + r.plays) + ' times' }); });
    rows.sort((a, b) => b.sc - a.sc); return { id: 'on-repeat', title: 'On Repeat', sub: 'Songs you keep coming back to', kind: 'repeat', items: rows.slice(0, (o && o.n) || 30).map(c => ({ song: c.song, score: +c.sc.toFixed(3), why: c.why })) };
  }
  /* recover liked / replayed songs you have not heard for a while */
  function rewind(o) {
    const P = profile(), t = now(), rows = []; P.st.forEach((r, id) => {
      const s = S.byId.get(id); if (!s) return; const strength = (r.liked ? 2 : 0) + r.replays * .8 + Math.min(2, r.completes * .4) + (r.playlist ? .8 : 0) + (r.repeat || 0); if (strength < 1.4) return;
      const away = (t - r.last) / DAY; if (away < 10) return; const sc = strength * (.5 + Math.min(1, away / 60)) - Math.min(2, r.earlySkips) * .8 - impPenalty(id);
      rows.push({ song: s, sc, why: r.liked ? 'You liked this ' + Math.round(away) + ' days ago' : 'You replayed this' });
    });
    return { id: 'rewind', title: 'Rewind', sub: 'Favourites you haven’t played lately', kind: 'rewind', items: pickItems(rows, (o && o.n) || 25, { cap: 3, lambda: .9 }) };
  }
  function eraShelves(o) {
    const E = eraProfile(), out = []; E.windows.forEach((w, i) => {
      const pool = candidates({ eraRange: [w.from, w.to], key: 'era' + i }), ctx = { mode: 'era', eraRange: [w.from, w.to], seedVec: profile().cold ? null : profile().tasteL, key: 'era' + i };
      const rec = rewind({ n: 40 }).items.filter(x => x.song.year >= w.from && x.song.year <= w.to).map(x => ({ song: x.song, sc: x.score + 2, why: x.why }));
      const sc = scoreAll(pool.filter(s => s.year >= w.from - 1 && s.year <= w.to + 1), ctx);
      const items = select(rec.concat(sc.filter(c => !rec.some(r => r.song.id === c.song.id))), (o && o.n) || 24, { cap: 2, lambda: .8 }).map(c => ({ song: c.song, score: +c.sc.toFixed(3), why: c.why }));
      if (items.length >= 6) out.push({ id: 'era-' + w.from, title: w.from + '–' + w.to + ' throwback', sub: 'The years you play the most', kind: 'era', era: w, items });
    });
    return out;
  }
  function moodShelf(mood, o) {
    mood = norm(mood); const ctx = { mode: 'mood', moodTarget: mood, key: 'mood' + mood, seedVec: profile().cold ? null : profile().tasteL }, pool = candidates({ moodTarget: mood, seedVec: ctx.seedVec, key: 'mood' + mood });
    return { id: 'mood-' + mood, title: cap1(mood) + ' for you', sub: 'Your taste, in a ' + mood + ' mood', kind: 'mood', items: pickItems(scoreAll(pool.filter(s => (s.moods[mood] || 0) > .25), ctx), (o && o.n) || 24, { cap: 2 }) };
  }
  function moodShelves(n) {
    const nm = nowMoods(), P = profile(), sc = {}; MOODS.forEach(m => { sc[m] = (nm[m] || 0) + .6 * P.moodAff(m); });
    return MOODS.slice().sort((a, b) => sc[b] - sc[a]).slice(0, n || 3).map(m => moodShelf(m)).filter(s => s.items.length >= 6);
  }
  let HOME = null;
  function homeShelves(o) {
    o = o || {}; if (HOME && !o.fresh && HOME.salt === SALT && HOME.ver === ver) return HOME.shelves; if (o.fresh) newSession();
    const q = smartQueue({ n: 20 }), shelves = [{ id: 'smart-queue', title: 'Made for you now', sub: 'A queue built from what you just played', kind: 'queue', items: q }];
    [dailyMixes(), [discoverWeekly()], [onRepeat()], [rewind()], eraShelves(), moodShelves(3)].forEach(g => g.forEach(s => { if (s.items.length >= 5) shelves.push(s); }));
    shelves.forEach(sh => { if (sh.kind !== 'queue') markShown(sh.items.map(x => x.song)); });
    HOME = { salt: SALT, ver, shelves }; return shelves;
  }

  /* =========================================================
     6. Playback wiring + integration with VNReco / VNCatalog / VNMusic
  ========================================================= */
  const MU = () => root.VNMusic, CAT = () => root.VNCatalog;
  const withTimeout = (p, ms) => Promise.race([p, new Promise(res => setTimeout(() => res(null), ms))]);
  /* v123: match cache. A catalog song without a JioSaavn id is matched by search once; the result (track + id) is kept in IndexedDB so the next
     queue starts without a search, and a search that answered "no official version" is remembered for 3 days so it is not repeated on every open. */
  const NOMATCH = new Map(), NOMATCH_TTL = 3 * DAY; let nmT = 0;
  const persistNoMatch = () => { clearTimeout(nmT); nmT = setTimeout(() => Store.putMany('kv', [{ k: 'nomatch', v: Array.from(NOMATCH.entries()).slice(-1500) }]), 800); };
  const online = () => !(root.navigator && root.navigator.onLine === false);
  const missed = s => { const t = NOMATCH.get(s.id); return !!t && now() - t < NOMATCH_TTL; };
  async function songToTrack(s) {
    if (s.track && s.track.id && s.track.byName) return Object.assign({ k: 'a', src: 'saavn', url: '' }, s.track);
    if (!s.yt && (missed(s) || !online())) return null;
    const C = CAT(); if (!C || !C.toTrack) return null;
    /* v124: songs are fetched by NAME (title + artist), never by a stored id (ids go stale). The id only helps pick the right search result. */
    const probe = { t: s.title, a: s.artist, y: s.year, c: s.cover, yt: s.yt, sid: s.sid };
    const t = await C.toTrack(probe);
    if (!t) { if (probe._nomatch) { NOMATCH.set(s.id, now()); persistNoMatch(); } return null; }
    s.track = slimTrack(t); if (t.sid && !s.sid) s.sid = t.sid; evSong[t.id] = s.id; if (NOMATCH.delete(s.id)) persistNoMatch();
    Store.putMany('songs', [songRow(s)]); return t;
  }
  /* idle warm-up: resolve the songs at the head of the shelves (few, one at a time, never on low data / hidden tab) so tapping them starts at once */
  const WARM = { tried: 0, fails: 0, running: false, salt: '' };
  const lowData = () => { try { const c = root.navigator && root.navigator.connection; if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return true; return !!(root.VNX && root.VNX.get && root.VNX.get('lowData') === 'on'); } catch (_) { return false; } };
  async function warm(songs, max) {
    if (WARM.running || !online() || lowData() || (typeof document !== 'undefined' && document.hidden)) return 0;
    WARM.running = true; let n = 0;
    try {
      for (const s of songs) {
        if (n >= (max || 8) || WARM.tried >= 20 || WARM.fails >= 3) break; if (s.track || s.yt || missed(s)) continue;
        WARM.tried++; let t = null; try { t = await withTimeout(songToTrack(s), 6000); } catch (_) {}
        if (t) { n++; WARM.fails = 0; } else if (!missed(s)) WARM.fails++;         // a clean "no match" is not a network problem
        await new Promise(r => setTimeout(r, 500));
      }
    } finally { WARM.running = false; }
    return n;
  }
  /* why this song: short reason per song, filled when a queue / shelf / radio is built */
  const WHY = new Map();
  function setWhy(list) { const t = now(); (list || []).forEach(x => { const s = x && (x.song || x.s); if (s && x.why) WHY.set(s.id, { why: x.why, at: t }); }); if (WHY.size > 600) Array.from(WHY.entries()).sort((a, b) => a[1].at - b[1].at).slice(0, 150).forEach(([k]) => WHY.delete(k)); }
  function why(t) { if (!t) return ''; const id = String(t.id || ''), s = S.byId.get(evSong[id] || id) || S.byKey.get(keyOf(t.title, t.artist)), w = s && WHY.get(s.id); return w ? w.why : ''; }
  /* resolve songs to playable tracks, fastest first (songs that already carry a JioSaavn id), 3 at a time, keeps the order of the list */
  async function toTracks(songs, n, ms) {
    const out = new Array(songs.length).fill(undefined); let next = 0, done = 0; const t0 = now();
    const order = songs.map((s, i) => i).sort((a, b) => ((songs[b].track || songs[b].yt ? 1 : 0) - (songs[a].track || songs[a].yt ? 1 : 0)) || a - b);
    const worker = async () => { while (next < order.length && done < n && now() - t0 < ms) { const i = order[next++]; let t = null; try { t = await withTimeout(songToTrack(songs[i]), 5000); } catch (_) {} out[i] = t || null; if (t) done++; } };
    await Promise.all([worker(), worker(), worker()]); return out.filter(Boolean).slice(0, n);
  }
  const seenKeysOf = tracks => (tracks || []).map(t => keyOf(t.title, t.artist));
  async function engineQueue(seed, exclude, n, o) {
    const sSong = seed ? canon(seed) : null, ex = new Set((exclude || []).map(id => evSong[id] || id)); const exSongs = []; ex.forEach(id => { exSongs.push(id); });
    const last = (sSong ? [sSong.id] : []); const hist = recentIds(3); const ctxLast = sSong ? hist.filter(x => x !== sSong.id).slice(-2).concat(sSong.id) : hist;
    const rec = perfectNext({ n: n + 6, last: ctxLast, exclude: exSongs, key: 'auto|' + (sSong ? sSong.id : ''), excludeKeys: seenKeysOf(o && o.recent) });
    markShown(rec.map(r => r.song)); setWhy(rec); return rec;
  }
  /* provider results (JioSaavn "similar") are re-ranked with the same hybrid scorer so every queue obeys the user's taste + transitions */
  function rerankTracks(tracks, seed) {
    const songs = tracks.map(t => ({ t, s: canon(t) })).filter(x => x.s); const last = seed ? canon(seed) : null, hist = last ? [last.id] : recentIds(2);
    const tp = hasTransData() && hist.length ? transitionProbs(hist, songs.map(x => x.s)) : null; let mx = 0; if (tp) tp.forEach(v => { if (v > mx) mx = v; });
    const ctx = { mode: 'next', seedVec: last ? last.vec : null, seedLang: last ? last.lang : '', recent: hist.slice().reverse(), key: 'prov', allowRecent: false };
    return songs.map(x => { const r = scoreSong(x.s, ctx); setWhy([{ song: x.s, why: r.why }]); return { t: x.t, sc: r.s + (tp && mx ? WTS.next.trans * (tp.get(x.s.id) || 0) / mx : 0) }; }).sort((a, b) => b.sc - a.sc).map(x => x.t);
  }
  function install() {
    const R = root.VNReco; if (!R || R._pro) return !!(R && R._pro);
    const origAuto = R.autoplay, origRadio = R.radio; R._orig = { autoplay: origAuto, radio: origRadio }; R._pro = true;
    R.autoplay = async function (seed, exclude, n, o) {
      n = n || 12; if (!S.ready) return origAuto.apply(R, arguments);
      let base = null; const baseP = () => base || (base = Promise.resolve(origAuto.call(R, seed, exclude, n, Object.assign({}, o, { ai: o && o.ai }))).catch(() => []));
      try {
        const rec = await engineQueue(seed, exclude, n, o), eng = await toTracks(rec.map(r => r.song), n, 8000), have = new Set((exclude || []).concat(eng.map(t => t.id)));
        const strong = eng.length >= Math.ceil(n * .7);
        const prov = strong ? await withTimeout(baseP(), 2500) : await baseP();       // when the engine filled the queue, the provider only gets a short grace period
        const extra = rerankTracks((prov || []).filter(t => t && !have.has(t.id)), seed), keys = new Set(eng.map(t => keyOf(t.title, t.artist)));
        const mix = []; let i = 0, j = 0; const wantProv = strong ? Math.round(n * .25) : n;                 // ~3 engine : 1 provider keeps fresh (non-catalog) songs flowing
        while (mix.length < n && (i < eng.length || j < extra.length)) { if (j < extra.length && j < wantProv && (mix.length % 4 === 3 || i >= eng.length)) { const t = extra[j++]; const k = keyOf(t.title, t.artist); if (!keys.has(k)) { keys.add(k); mix.push(t); } } else if (i < eng.length) mix.push(eng[i++]); else break; }
        return mix.length ? mix.slice(0, n) : await baseP();
      } catch (_) { return baseP(); }
    };
    R.radio = async function (seed, o) {
      o = o || {}; if (!S.ready || !seed) return origRadio.apply(R, arguments);
      try {
        const sg = canon(seed); if (!sg) return origRadio.apply(R, arguments); const rec = radio(sg, { n: (o.n || 25) + 8, exclude: o.exclude, excludeKeys: [] }); markShown(rec.map(r => r.song)); setWhy(rec);
        const [eng, orig] = await Promise.all([toTracks(rec.map(r => r.song), o.n || 25, 9000), withTimeout(Promise.resolve(origRadio.apply(R, arguments)).catch(() => null), 6000)]);
        const base = orig && orig.ok ? orig.items.filter(t => t.id !== seed.id) : [], seen = new Set([seed.id]), keys = new Set([keyOf(seed.title, seed.artist)]), items = [];
        const prov = rerankTracks(base, seed); let i = 0, j = 0;
        while (items.length < (o.n || 25) && (i < eng.length || j < prov.length)) { const pickProv = j < prov.length && (items.length % 3 === 2 || i >= eng.length); const t = pickProv ? prov[j++] : eng[i++]; if (!t || seen.has(t.id)) continue; const k = keyOf(t.title, t.artist); if (keys.has(k)) continue; seen.add(t.id); keys.add(k); items.push(t); }
        return items.length ? { ok: true, items: [seed].concat(items), seed } : origRadio.apply(R, arguments);
      } catch (_) { return origRadio.apply(R, arguments); }
    };
    /* likes / dislikes already flow through VNReco.record */
    const origRec = R.record; R.record = function (ev, t) { try { if (ev === 'like' || ev === 'unlike' || ev === 'dislike') record(ev, t); } catch (_) {} return origRec.apply(R, arguments); };
    return true;
  }
  let cur = null;
  let wired = false;
  function wirePlayback() {
    const M = MU(); if (!M || !M.on) return false; if (wired) return true; wired = true;
    const sync = () => { const c = M.cur && M.cur(); if (!c || !c.title) return; const k = (c.k || 'l') + ':' + (c.id || c.url || ''); if (cur && cur.key === k) return; cur = { key: k, t: c, max: 0, counted: false, done: false, at: now() }; searchCheck(c); };
    M.on('track', sync); M.on('meta', sync);
    M.on('ended', () => { if (cur && !cur.done) { cur.done = true; if (cur.max >= 8 || cur.counted) record('complete', cur.t, { pos: cur.max }); } });
    M.on('skipped', e => { const d = (e && e.detail) || {}; if (!cur || cur.done) return; const at = Math.max(cur.max, d.at || 0), dur = d.dur || cur.t.dur || 0; cur.done = true; if (at < Math.min(30, Math.max(10, dur * .25))) record('skip', cur.t, { pos: at }); else if (!cur.counted) { cur.counted = true; record('play', cur.t, { pos: at }); record('skip', cur.t, { pos: at }); } });
    const tick = () => { try { if (cur && !cur.done && M.playing && M.playing()) { const t = M.time(); if (t > cur.max) cur.max = t; const d = M.dur() || cur.t.dur || 200; if (!cur.counted && cur.max >= Math.min(30, Math.max(8, d * .3))) { cur.counted = true; record('play', cur.t, { pos: cur.max }); } } } catch (_) {} setTimeout(tick, 1000); };
    setTimeout(tick, 1000);
    if (M.pl && M.pl.add && !M.pl._pro) { const o = M.pl.add; M.pl._pro = true; M.pl.add = function (id, t) { try { if (t && t.title) record('playlist', t); } catch (_) {} return o.apply(this, arguments); }; }
    if (M.searchOnline && !M._proSearch) { const o = M.searchOnline; M._proSearch = true; M.searchOnline = function (q) { lastSearch = { q: norm(q), at: now() }; return o.apply(this, arguments); }; }
    sync(); return true;
  }
  let lastSearch = null;                       // "search and play": a song that starts within 2 minutes of a search that names it
  function searchCheck(c) {
    if (!lastSearch || now() - lastSearch.at > 120e3) return; const q = lastSearch.q.split(' ').filter(w => w.length > 2); if (!q.length) return;
    const hay = norm(c.title + ' ' + c.artist), hit = q.filter(w => hay.includes(w)).length; if (hit / q.length >= .6) { record('search', c); lastSearch = null; }
  }

  /* =========================================================
     7. UI: shelves on Music > For you (same card classes as the Official picks)
  ========================================================= */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const say = m => { try { if (typeof toast === 'function') toast(m); } catch (_) {} };
  let playTok = 0;
  async function playSongs(songs, from, whys) {
    const m = MU(); if (!m || !songs.length) return; if (whys) setWhy(whys); const tok = ++playTok, L = songs.slice(from || 0, (from || 0) + 25); say('Building your queue…');
    let started = false, next = 0; const got = new Array(L.length).fill(undefined);
    const flush = () => { while (next < L.length && got[next] !== undefined) { const t = got[next++]; if (!t) continue; if (!started) { m.setQueue([t], 0); started = true; } else if (m.addEnd) m.addEnd(t); } };
    let cursor = 0; const worker = async () => { while (cursor < L.length && tok === playTok) { const i = cursor++; let t = null; try { t = await withTimeout(songToTrack(L[i]), 6000); } catch (_) {} got[i] = t || null; flush(); } };
    await Promise.all([worker(), worker(), worker()]); if (tok === playTok && !started) say('Couldn’t find playable versions of these songs.');
    try { markShown(L); } catch (_) {}
  }
  const art = s => `<span class="vnh-art" style="background:linear-gradient(135deg,hsl(${hue(s.title)},55%,42%),hsl(${(hue(s.title) + 40) % 360},60%,28%))"><em aria-hidden="true">${esc((s.title.match(/[A-Za-z0-9\u00C0-\uFFFF]/g) || ['♪']).slice(0, 2).join('').toUpperCase())}</em>${s.cover ? `<img loading="lazy" decoding="async" alt="" referrerpolicy="no-referrer" src="${esc(s.cover)}" onerror="this.remove()">` : ''}</span>`;
  const shelfHtml = sh => `<section class="vnh-sec" data-vpr-sec="${esc(sh.id)}"><div class="vnh-sh"><div class="vnh-sh-t"><h2>${esc(sh.title)}</h2><p>${esc(sh.tag ? sh.tag + ' · ' + sh.sub : sh.sub)}</p></div><div class="vnh-acts"><button class="vnh-link" data-vpr="all" data-s="${esc(sh.id)}">Play all</button></div></div><div class="vnh-shelf">${sh.items.slice(0, 16).map((x, i) => `<button class="vnh-card" data-vpr="play" data-s="${esc(sh.id)}" data-i="${i}">${art(x.song)}<b>${esc(x.song.title)}</b><small>${esc(x.why || x.song.artist)}</small></button>`).join('')}</div></section>`;
  const UI = { shelves: null };
  const enabled = () => { try { return !(root.VNX && root.VNX.get && root.VNX.get('musicMadeForYou') === false); } catch (_) { return true; } };
  function paint() {
    if (!enabled()) return;
    const body = document.getElementById('vnmBody'); if (!body || !S.ready || body.querySelector('#vnproHome') || !body.querySelector('#vnhMixSec')) return;
    let shelves; try { shelves = UI.shelves || (UI.shelves = homeShelves()); } catch (_) { return; } if (!shelves.length) return;
    const host = document.createElement('div'); host.id = 'vnproHome';
    host.innerHTML = shelves.slice(0, 9).map(shelfHtml).join('');
    const after = body.querySelector('#vnhSgSec') || body.querySelector('#vnhMixSec'); after.after(host);
    if (WARM.salt === SALT) return; WARM.salt = SALT;            // once per app open: reopening the Music tab must not cost more searches
    /* warm-up starts 8 s after the shelves paint: it never competes with first render or the first tap */
    try { const q = shelves[0] ? shelves[0].items.slice(0, 6) : [], rest = []; shelves.slice(1, 9).forEach(sh => sh.items.slice(0, 2).forEach(x => rest.push(x))); const songs = q.concat(rest).map(x => x.song); setTimeout(() => { (root.requestIdleCallback ? f => root.requestIdleCallback(f, { timeout: 8000 }) : f => f())(() => { warm(songs, 6); }); }, 8000); } catch (_) {}
  }
  function sync() { if (typeof document === 'undefined') return; const h = document.getElementById('vnproHome'); if (!enabled()) { if (h) h.remove(); return; } kick(); }
  let raf = 0; const kick = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; try { paint(); } catch (_) {} }); };
  function watchUI() { const body = document.getElementById('vnmBody'); if (!body) return false; new MutationObserver(kick).observe(body, { childList: true }); kick(); return true; }
  function wireUI() {
    if (typeof document === 'undefined') return;
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-vpr]'); if (!b) return; e.preventDefault(); e.stopPropagation();
      const sh = (UI.shelves || []).find(x => x.id === b.dataset.s); if (!sh) return; const songs = sh.items.map(x => x.song);
      if (b.dataset.vpr === 'play') playSongs(songs, +b.dataset.i || 0, sh.items); else if (b.dataset.vpr === 'all') playSongs(songs, 0, sh.items);
    }, true);
    let tries = 0, subbed = false; const poll = () => { if (!subbed && root.VNX && root.VNX.onChange) { subbed = true; root.VNX.onChange(k => { if (k === 'musicMadeForYou') sync(); }); } if (!watchUI() && ++tries <= 60) setTimeout(poll, 1000); }; setTimeout(poll, 1200);
  }

  /* =========================================================
     8. Boot
  ========================================================= */
  let readyP = null;
  function init(catalogData) {
    if (readyP) return readyP;
    readyP = (async () => {
      newSession(); await Store.open();
      const [ev, songs, kv] = await Promise.all([Store.all('events'), Store.all('songs'), Store.all('kv')]);
      if (catalogData) ingestCatalog(catalogData);
      songs.forEach(r => { const s = S.byKey.get(keyOf(r.title, r.artist)); if (s) { if (r.track && r.track.byName && !s.track) s.track = r.track; evSong[r.id] = s.id; if (r.sid && !s.sid) s.sid = r.sid; } });
      finalize(); songs.forEach(r => { if (!S.byKey.get(keyOf(r.title, r.artist))) { const s = addPlayed(r); evSong[r.id] = s.id; } });
      const cutoff = now() - 180 * DAY; EV = ev.filter(e => e.at > cutoff).sort((a, b) => a.at - b.at); const old = ev.filter(e => e.at <= cutoff).map(e => e.k); if (old.length) Store.delMany('events', old);
      const imp = kv.find(x => x.k === 'imp'); if (imp && Array.isArray(imp.v)) imp.v.forEach(([k, v]) => IMP.set(k, v));
      const nm = kv.find(x => x.k === 'nomatch'); if (nm && Array.isArray(nm.v)) nm.v.forEach(([k, v]) => { if (now() - v < NOMATCH_TTL) NOMATCH.set(k, v); });
      pendingEv = []; bump(); return true;
    })();
    return readyP;
  }
  function boot() {
    const go = data => init(data).then(() => { install(); wirePlayback(); wireUI(); try { document.dispatchEvent(new CustomEvent('vn:proreco', { detail: { ready: true } })); } catch (_) {} });
    const load = () => (typeof fetch === 'function' ? fetch('data/catalog.json', { cache: 'force-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null));
    const big = () => (typeof fetch === 'function' ? fetch('data/songs.json', { cache: 'force-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null));
    Promise.all([load(), big()]).then(([c, b]) => { const d = c || { shelves: [] }; if (Array.isArray(b)) d.songs = b; else if (b && Array.isArray(b.songs)) d.songs = b.songs; return go(d); });
    /* VNReco / VNMusic may load after this script: keep trying to hook in */
    let tries = 0; const retry = () => { tries++; const ok = install() && !!(MU() && MU().on); if (ok) wirePlayback(); if (!ok && tries <= 60) setTimeout(retry, 1000); }; setTimeout(retry, 1000);
  }
  /* reset(): forget what this device learned about your taste (plays, skips, likes, shown-before memory). Keeps the song match cache so queues still start fast.
     reset({ all: true }) also drops the cache. */
  function reset(o) {
    clearTimeout(flushT); flushT = 0; clearTimeout(impT); EV = []; pendingEv = []; IMP.clear(); WHY.clear(); PC = null; TC = null; HOME = null; UI.shelves = null; lastSearch = null;
    if (o && o.all) { NOMATCH.clear(); Store.clear(); } else Store.clearTaste();
    bump(); newSession(); try { if (typeof document !== 'undefined') { const h = document.getElementById('vnproHome'); if (h) h.remove(); kick(); } } catch (_) {}
  }
  function stats() { const P = profile(); return { songs: S.songs.length, events: EV.length, positives: P.positives, languages: Array.from(S.langs), storage: Store.memOnly() ? 'memory' : 'IndexedDB', session: SALT, cold: P.cold }; }
  function tasteSummary() { const P = profile(), top = (m, n) => Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, n).filter(x => x[1] > 0).map(x => x[0]); return { artists: top(P.artist, 8), langs: top(P.lang, 3), moods: top(P.mood, 4), eras: eraProfile().windows }; }

  root.VNProReco = {
    init, ready: () => readyP || Promise.resolve(false), record, perfectNext, smartQueue, radio, artistRadio, dailyMixes, discoverWeekly, onRepeat, rewind, eraShelves, moodShelf, moodShelves, homeShelves,
    transitionProbs, classifyMood, eraProfile, taste: tasteSummary, stats, reset, why, warm, sync, enabled, importCooccurrence, newSession, similar: (s, n) => radio(s, { n: n || 12 }), refresh: () => { UI.shelves = null; HOME = null; newSession(); const h = document.getElementById('vnproHome'); if (h) h.remove(); kick(); },
    toTracks, songToTrack, markShown,
    _t: { S, ingestCatalog, finalize, addPlayed, neighbors, simSongs, scoreSong, profile, models, listens, setClock: f => { clockFn = f; }, flush, Store, kmeans, keyOf, norm, install, select, IMP, NOMATCH, WHY, WARM, setWhy, missed, setSalt: s => { SALT = s; bump(); }, rewindOf: rewind, boot, canon, EVs: () => EV }
  };
  if (typeof document !== 'undefined' && typeof window !== 'undefined' && !root.__VNPRO_NOBOOT) boot();
})();
