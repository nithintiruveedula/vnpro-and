/* =========================================================
   VNmessenger v65 — Music recommendations (VNReco)
   What a modern music app does, on this device, with the same song hosts the app already uses:
   · Taste model: every play, finished song, skip, like and "don't recommend" nudges artist / language / mood / genre / era
     weights. Old taste fades (half-life 3 weeks). Time of day matters a little (morning vs. late night).
   · Candidates come from several places at once (the host's own "similar songs" route when it exists, the artist, the
     song's mood / genre / era, trending and new releases) and agree-with-each-other counts for more.
   · Ranking = how well it fits the song you are on + your taste − songs you skipped or played a moment ago.
   · Queue building keeps variety: the same artist is never back to back, an artist is capped, a calm song never follows a
     party song without a reason.
   · Mixes (Daily Mix, Discover, Because you played …, Throwback …), Radio and Autoplay all use this one engine.
   Nothing leaves the device except the search words that the existing song search already sends.
========================================================= */
(function () {
  'use strict';
  if (window.VNReco) return;
  const SV = () => window.VNSaavn, MU = () => window.VNMusic;
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} }, del: k => { try { localStorage.removeItem(k); } catch (_) {} } };
  const jget = (k, d) => { try { const v = JSON.parse(ls.get(k)); return v == null ? d : v; } catch (_) { return d; } };
  const now = () => Date.now();
  const DAY = 864e5, HALF = 21 * DAY, KEY = 'vn_reco_v1', KMIX = 'vn_reco_mix';
  const NOW_Y = new Date().getFullYear();
  const norm = x => String(x == null ? '' : x).trim().toLowerCase();
  const lead = a => String(a || '').split(/,|&| feat\.?| ft\.?/i)[0].trim();
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const hash = s => { let h = 5381; s = String(s); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h >>> 0; };
  const prefOf = (k, d) => { try { const X = window.VNX, v = X && X.get && X.get(k); return v == null ? d : v; } catch (_) { return d; } };
  const KINDS = ['artist', 'lang', 'mood', 'genre', 'era', 'album'];

  /* ---------- the taste document ---------- */
  const blank = () => ({ v: 1, n: 0, f: { artist: {}, lang: {}, mood: {}, genre: {}, era: {}, album: {} }, tr: {}, hr: [{}, {}, {}, {}], bl: { artist: {}, track: {} }, rc: [], plays: [], at: 0 });
  let T = (() => {
    const d = jget(KEY, null), t = blank();
    if (d && d.v === 1 && d.f) { KINDS.forEach(k => { t.f[k] = d.f[k] || {}; }); t.n = d.n || 0; t.tr = d.tr || {}; t.hr = Array.isArray(d.hr) && d.hr.length === 4 ? d.hr : t.hr; t.bl = { artist: (d.bl && d.bl.artist) || {}, track: (d.bl && d.bl.track) || {} }; t.rc = Array.isArray(d.rc) ? d.rc : []; t.plays = Array.isArray(d.plays) ? d.plays.filter(x => x && Number.isFinite(+x.at) && x.id).slice(-120) : []; t.at = d.at || 0; return t; }
    /* first run: carry over what the older (v60/v64) profile already learnt */
    const o = jget('vn_saavn_interest', null);
    if (o && o.artists) {
      const m = { artists: 'artist', langs: 'lang', moods: 'mood', genres: 'genre', eras: 'era', albums: 'album' };
      Object.keys(m).forEach(k => Object.keys(o[k] || {}).forEach(x => { const e = o[k][x]; if (e && e.s > 0) t.f[m[k]][x] = { s: Math.min(6, e.s * 1.2), at: now(), name: e.name || x }; }));
      t.n = o.n || 0;
    }
    return t;
  })();
  let saveT = 0;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { ls.set(KEY, JSON.stringify(T)); } catch (_) {} }, 800); };
  const eff = (e, t) => (e ? e.s * Math.pow(0.5, ((t || now()) - (e.at || 0)) / HALF) : 0);
  function bump(kind, key, name, dw) {
    if (!key || !dw) return; const m = T.f[kind], t = now(), e = m[key] || (m[key] = { s: 0, at: t, name });
    e.s = clamp(eff(e, t) + dw, -8, 40); e.at = t; e.name = name || e.name;
    const ks = Object.keys(m); if (ks.length > (kind === 'artist' ? 80 : 30)) { ks.sort((a, b) => Math.abs(eff(m[a])) - Math.abs(eff(m[b]))).slice(0, ks.length - (kind === 'artist' ? 60 : 24)).forEach(k => delete m[k]); }
  }
  const maxOf = kind => { let mx = 3; const m = T.f[kind]; for (const k in m) { const v = eff(m[k]); if (v > mx) mx = v; } return mx; };
  const aff = (kind, key) => { if (!key) return 0; const e = T.f[kind][key]; return e ? clamp(eff(e) / maxOf(kind), -1, 1) : 0; };

  /* ---------- features of a song ---------- */
  function feat(t) {
    t = t || {}; let ty = {}; try { ty = (SV() && SV().typeOf(t)) || {}; } catch (_) {}
    const mood = t.mood || t._m || ty.mood || '';
    return { artist: norm(lead(t.artist)), artistName: lead(t.artist), lang: norm(t.lang || ty.lang), mood: norm(mood), moodName: mood, genre: norm(ty.genre), era: ty.era || '', album: norm(t.album) };
  }
  const bucketOf = h => (h >= 5 && h < 11 ? 0 : h >= 11 && h < 17 ? 1 : h >= 17 && h < 22 ? 2 : 3);
  const hourAff = mood => { if (!mood) return 0; const b = T.hr[bucketOf(new Date().getHours())] || {}, mx = Math.max(3, ...Object.values(b).map(Number)); return clamp((b[mood] || 0) / mx, 0, 1); };

  /* ---------- signals ---------- */
  const SIG = {
    play: { artist: .6, lang: .4, mood: .5, genre: .4, era: .2, album: .3 },
    complete: { artist: 1.6, lang: .8, mood: 1, genre: .8, era: .5, album: .6 },
    skip: { artist: -.8, lang: 0, mood: -.6, genre: -.5, era: -.2, album: -.4 },
    like: { artist: 3, lang: 1.5, mood: 2, genre: 1.5, era: 1, album: 1.2 },
    unlike: { artist: -1.5, lang: 0, mood: -1, genre: -.8, era: -.3, album: -.6 },
    dislike: { artist: -5, lang: 0, mood: -1.5, genre: -1, era: 0, album: -2 },
    replay: { artist: 1, lang: .4, mood: .8, genre: .5, era: .3, album: .4 }
  };
  const ses = { skips: [], played: [] };
  function remember(t) {
    const s = { id: t.id, sid: t.sid || '', title: t.title, artist: t.artist || '', album: t.album || '', cover: t.cover || '', dur: t.dur || 0, lang: t.lang || '', year: t.year || '', page: t.page || '' };
    T.rc = [s].concat(T.rc.filter(x => x.id !== t.id)).slice(0, 14);
  }
  function record(ev, t) {
    if (!t || !t.title || !SIG[ev]) return; const id = String(t.id || t.url || ''); if (!id) return;
    const f = feat(t), w = SIG[ev], at = now();
    bump('artist', f.artist, f.artistName, w.artist); bump('lang', f.lang, t.lang || f.lang, w.lang); bump('mood', f.mood, f.moodName, w.mood);
    bump('genre', f.genre, f.genre, w.genre); bump('era', f.era, f.era, w.era); bump('album', f.album, t.album, w.album);
    const h = T.tr[id] || (T.tr[id] = { p: 0, c: 0, s: 0, l: 0, at, t: t.title, a: t.artist || '' });
    if (ev === 'play') { h.p++; remember(t); T.n++; T.plays = (T.plays || []).concat([{ id, title: String(t.title || '').slice(0, 100), artist: String(t.artist || '').slice(0, 100), at }]).slice(-120); const b = T.hr[bucketOf(new Date().getHours())]; if (f.mood) b[f.mood] = Math.min(30, (b[f.mood] || 0) + 1); }
    if (ev === 'complete') { h.c++; const b = T.hr[bucketOf(new Date().getHours())]; if (f.mood) b[f.mood] = Math.min(30, (b[f.mood] || 0) + 1.5); if (h.c >= 2 && at - h.at < DAY) bump('artist', f.artist, f.artistName, SIG.replay.artist); }
    if (ev === 'skip') { h.s++; ses.skips.push({ id, artist: f.artist, mood: f.mood, at }); ses.skips = ses.skips.slice(-20); }
    if (ev === 'like') h.l = 1; if (ev === 'unlike') h.l = 0;
    if (ev === 'dislike') { T.bl.track[id] = 1; }
    h.at = at; T.at = at;
    const ks = Object.keys(T.tr); if (ks.length > 320) ks.sort((a, b) => T.tr[a].at - T.tr[b].at).slice(0, ks.length - 260).forEach(k => delete T.tr[k]);
    save(); try { document.dispatchEvent(new CustomEvent('vn:reco', { detail: { ev } })); } catch (_) {}
  }
  function hideArtist(name) { const k = norm(lead(name)); if (!k) return; T.bl.artist[k] = 1; bump('artist', k, lead(name), -6); save(); try { document.dispatchEvent(new CustomEvent('vn:reco', { detail: { ev: 'hide' } })); } catch (_) {} }
  function hideTrack(t) { if (!t) return; record('dislike', t); }
  const allowed = t => !!t && !T.bl.track[t.id] && !T.bl.artist[norm(lead(t.artist))];

  /* ---------- scoring ---------- */
  const clash = (a, b) => { try { const ta = norm(a.mood || a._m || feat(a).mood), tb = norm(b.mood || b._m || feat(b).mood); return !!(ta && tb && SV()._t.clashes(cap1(ta), cap1(tb))); } catch (_) { return false; } };
  const cap1 = s => s.replace(/\b\w/g, c => c.toUpperCase());
  const daySeed = () => Math.floor(now() / DAY);
  function recentSkipPenalty(f) {
    const t = now(), live = ses.skips.filter(s => t - s.at < 25 * 60 * 1000); if (!live.length) return 0;
    let p = 0; const a = live.filter(s => s.artist && s.artist === f.artist).length, m = live.filter(s => s.mood && s.mood === f.mood).length;
    if (a >= 1) p += 1.2 * a; if (m >= 2) p += 0.8 * (m - 1); return Math.min(4, p);
  }
  function score(t, ctx) {
    ctx = ctx || {}; const f = feat(t); let s = ctx.base != null ? ctx.base : (t._b || 0);
    s += 2.2 * aff('artist', f.artist) + 1.5 * aff('mood', f.mood) + 1.0 * aff('genre', f.genre) + 1.3 * aff('lang', f.lang) + 0.5 * aff('era', f.era) + 0.4 * aff('album', f.album);
    if (ctx.seed) {
      const sf = feat(ctx.seed);
      if (f.mood && sf.mood) { if (f.mood === sf.mood) s += 1.4; else if (clash(ctx.seed, t)) s -= 2.2; }
      if (f.genre && f.genre === sf.genre) s += 1; if (f.lang && f.lang === sf.lang) s += 1; if (f.artist && f.artist === sf.artist) s += .6; if (f.era && f.era === sf.era) s += .4;
      if (f.lang && sf.lang && f.lang !== sf.lang && t._src !== 'native' && !(ctx.langs || []).includes(f.lang)) s -= 2;
    }
    if (ctx.timeOfDay !== false) s += .6 * hourAff(f.moodName || f.mood);
    const h = T.tr[t.id];
    if (h && !ctx.allowRecent) { s -= Math.min(3, h.s * 1.5); if (h.l) s += 1.2; const ago = now() - h.at; if (ago < 12 * 3600e3) s -= 2.5; else if (ago < 3 * DAY) s -= 1; }
    s -= recentSkipPenalty(f);
    if (SV() && SV().hasMovie) s += SV().hasMovie(t) ? .9 : -.7;          // songs that name their movie / album come first
    if (+t.year >= NOW_Y - 1) s += ctx.fresh != null ? ctx.fresh : .4;
    if (ctx.discover) { s += aff('artist', f.artist) <= .05 ? .9 : -1.5; if (h && (h.p || h.c)) s -= 3; }
    if (t._n > 1) s += Math.min(1.2, .4 * (t._n - 1));                 // several sources suggested it
    s += ((hash(t.id + '|' + daySeed()) % 100) / 100 - .5) * (ctx.jitter != null ? ctx.jitter : .5);
    return s;
  }
  const capN = () => Math.max(1, Math.min(6, Number(prefOf('musicArtistCap', 2)) || 2));
  const pk = t => (SV() && SV().primaryOf ? SV().primaryOf(t) : norm(lead(t && t.artist)));
  /* picks the best next song again and again while keeping variety */
  function arrange(list, o) {
    o = o || {}; const n = o.n || list.length, out = [], pool = list.slice().sort((a, b) => (b._s || 0) - (a._s || 0)), counts = {}; let prev = o.last || null;
    const cap = o.cap || capN();
    const run = capLimit => {
      while (pool.length && out.length < n) {
        let bi = -1, bv = -1e9, fi = -1;
        for (let i = 0; i < pool.length && i < 40; i++) {
          const t = pool[i], ak = pk(t); if ((counts[ak] || 0) >= capLimit) continue;
          if (prev && pk(prev) === ak) { if (fi < 0) fi = i; continue; }          // never the same artist twice in a row (unless nothing else is left)
          let v = (t._s || 0) - i * 0.02; const recent = out.slice(-4);
          v -= 1.3 * recent.filter(x => pk(x) === ak).length;
          if (t.album && recent.some(x => x.album === t.album)) v -= .6;
          if (prev && clash(prev, t)) v -= 1.2;
          if (v > bv) { bv = v; bi = i; }
        }
        if (bi < 0) bi = fi;
        if (bi < 0) break;
        const t = pool.splice(bi, 1)[0], ak = pk(t); out.push(t); counts[ak] = (counts[ak] || 0) + 1; prev = t;
      }
    };
    run(cap); if (out.length < Math.min(n, 6) && pool.length) run(cap * 2);
    return out;
  }

  /* ---------- candidate sources ---------- */
  const W = { native: 4.4, artist: 1.6, mood: 2.2, genre: 1.6, era: 1, album: 1.8, trend: 1.2, latest: 1.2, taste: 1.4 };
  const dedupe = list => { const s = new Set(), k = new Set(), sk = SV() && SV().songKey; return list.filter(t => { if (!t || !t.id || s.has(t.id)) return false; const key = sk ? sk(t) : ''; if (key && k.has(key)) return false; s.add(t.id); if (key) k.add(key); return true; }); };
  async function runPlan(p) {
    const S = SV(); if (!S) return [];
    try {
      let r;
      if (p.kind === 'native') { if (!p.seed || !p.seed.sid) return []; r = await S.suggestions(p.seed.sid, { limit: 20 }); }
      else if (p.kind === 'artist') r = await S.artistSongs(p.name, { limit: 25, fresh: !!p.fresh });
      else if (p.kind === 'album') { r = await S.search(p.name, { limit: 20 }); if (r.ok) r = { ok: true, items: r.items.filter(t => norm(t.album) === norm(p.name)) }; }
      else if (p.kind === 'trend') r = await S.trending(p.lang, { fresh: !!p.fresh });
      else if (p.kind === 'latest') r = await S.latest(p.lang, { fresh: !!p.fresh });
      else if (p.kind === 'mood') r = await exploreMood(p.m || p.name, { lang: p.lang, fresh: !!p.fresh, limit: p.limit || 8 });
      else r = await S.search(p.q, { limit: p.limit || 20 });
      if (!r || !r.ok) return [];
      return (r.items || []).map((t, i) => { const c = Object.assign({}, t); c._b = (p.w || 1) - i * 0.04; c._src = p.kind === 'native' ? 'native' : p.kind; if (p.m && !c.mood) c._m = p.m; return c; });
    } catch (_) { return []; }
  }
  async function gather(plans) {
    const lists = await Promise.all(plans.map(runPlan)), by = new Map();
    lists.forEach(l => l.forEach(t => { const e = by.get(t.id); if (!e) { t._n = 1; by.set(t.id, t); } else { e._n = (e._n || 1) + 1; if (t._b > e._b) { e._b = t._b; e._src = t._src; } if (!e._m && t._m) e._m = t._m; } }));
    return Array.from(by.values());
  }
  const langsOf = () => { try { return (SV().homeLangs() || []).map(norm); } catch (_) { return []; } };
  const LQ = lang => (lang ? ' ' + norm(lang) : '');
  /* v113: the language chip on Music home drives the shelves. Mixes, variety shelves and their cache are built for that one language, so tapping
     Hindi / Tamil / English ... changes every shelf, not only "New in ...". (Autoplay still uses every language chosen in Settings.) */
  const focusOf = () => { try { const l = SV().getLang(); return l ? [l] : []; } catch (_) { return []; } };
  /* the searches that describe "songs like this one" */
  function plansFor(seed, mode, extra) {
    const f = feat(seed), lang = seed.lang || (SV() && SV().getLang()) || '', L = LQ(lang), ty = SV().typeOf(seed), plans = [];
    mode = mode || prefOf('musicAutoplay', 'smart');
    if (mode !== 'mood' && mode !== 'genre') plans.push({ kind: 'native', seed, w: W.native });
    if (seed.artist) plans.push({ kind: 'artist', name: lead(seed.artist), w: mode === 'similar' ? W.artist + 1 : W.artist });
    if (mode !== 'similar') {
      if (ty.mood) plans.push({ kind: 'mood', m: ty.mood, lang, w: mode === 'mood' ? W.mood + .6 : W.mood });
      if (ty.genre) plans.push({ kind: 'q', q: ty.genre + L + ' songs', w: mode === 'genre' ? W.genre + 1 : W.genre });
      if (ty.era && mode !== 'genre') plans.push({ kind: 'q', q: ({ classic: 'old classic', recent: 'latest' }[ty.era] || ty.era) + L + ' hits', w: W.era });
      if (!ty.mood && !ty.genre) plans.push({ kind: 'trend', lang, w: W.trend });
    }
    if (seed.album && mode !== 'genre' && mode !== 'mood') plans.push({ kind: 'album', name: seed.album, w: W.album });
    return plans.concat(extra || []);
  }
  /* one search that reflects your own taste (not the song): your strongest mood + language */
  function tastePlans(lang) {
    const out = [], m = top('mood', 2); m.forEach((x, i) => out.push({ kind: 'mood', m: x.name, lang: lang || langsOf()[0] || '', w: W.taste - i * .3 }));
    const g = top('genre', 1)[0]; if (g) out.push({ kind: 'q', q: g.name + L + ' songs', w: W.taste - .4 });
    return out;
  }
  function top(kind, n) { return Object.values(T.f[kind]).map(e => ({ name: e.name, w: eff(e) })).filter(x => x.w > 0.3).sort((a, b) => b.w - a.w).slice(0, n); }

  /* ---------- radio + autoplay ---------- */
  async function build(seed, o) {
    o = o || {}; const S = SV(); if (!S || !seed) return [];
    const exclude = new Set((o.exclude || []).concat(seed.id)), mode = o.mode || prefOf('musicAutoplay', 'smart'), langs = langsOf();
    const plans = plansFor(seed, mode, o.taste === false ? [] : tastePlans(seed.lang));
    let pool = (await gather(plans)).filter(t => !exclude.has(t.id) && t.sid !== seed.sid && allowed(t));
    pool.forEach(t => { t._s = score(t, { seed, langs, allowRecent: o.allowRecent }); });
    if (mode === 'mood') { const sm = feat(seed).mood; if (sm) { const ok = pool.filter(t => !clash(seed, t)); if (ok.length >= 4) pool = ok; } }
    if (mode === 'genre') { const g = feat(seed).genre; if (g) { const same = pool.filter(t => feat(t).genre === g); if (same.length >= 4) pool = same; } }
    return arrange(pool, { last: seed, n: o.n || 12 });
  }
  /* v94: Autoplay asks the AI for the next songs first (one cached call, ordered for flow, every pick verified against the
     provider). The provider build only starts if the AI has not answered within 3.5 s or did not return enough songs, so the
     common case costs one request path and a slow AI never delays the music. */
  async function autoplay(seed, exclude, n, o) {
    o = o || {}; n = n || 12; exclude = exclude || [];
    const plain = () => build(seed, Object.assign({}, o, { exclude, n }));
    if (o.ai === false || !aiqOn()) return plain();
    let baseP = null; const startBase = () => baseP || (baseP = build(seed, Object.assign({}, o, { exclude, n })).catch(() => []));
    const hedge = setTimeout(startBase, 3500);
    let ai = []; try { ai = await aiQueue(seed, { exclude, n, recent: o.recent }); } catch (_) { ai = []; }
    clearTimeout(hedge);
    if (ai.length >= Math.min(n, 6)) return ai.slice(0, n);
    const base = await startBase(), have = new Set(ai.map(t => t.id));
    return ai.concat(base.filter(t => !have.has(t.id))).slice(0, n);
  }
  async function radio(seed, o) {
    o = o || {};
    /* a radio is asked for on purpose, so the AI queue and the provider build run side by side and are merged */
    const [aiList, baseList] = await Promise.all([aiqOn() ? aiQueue(seed, { exclude: o.exclude, n: 14, recent: o.recent, allowRecent: true }).catch(() => []) : [], build(seed, { exclude: o.exclude, n: o.n || 25, mode: o.mode || 'smart', allowRecent: true })]);
    const items = aiList.length ? arrange(dedupe(aiList.map(t => { t._s = score(t, { seed, allowRecent: true }) + 1.2; return t; }).concat(baseList)), { last: seed, n: o.n || 25 }) : baseList;
    return items.length ? { ok: true, items: [seed].concat(items), seed } : { ok: false, msg: navigator.onLine === false ? 'You are offline.' : 'Couldn’t build a radio right now.' };
  }
  async function artistRadio(name, o) {
    o = o || {}; const S = SV(); if (!S) return { ok: false, msg: 'Not available.' }; const r = await S.artistSongs(name, { limit: 25, fresh: !!o.fresh }); if (!r.ok || !r.items.length) return { ok: false, msg: r.msg || 'No songs found.' };
    const seed = r.items[0], more = await build(seed, { n: 24, mode: 'smart', allowRecent: true });
    const own = r.items.filter(t => allowed(t)); own.forEach(t => { t._s = score(t, { allowRecent: true, base: 3 }); });
    const items = arrange(dedupe(own.concat(more)).map(t => { if (t._s == null) t._s = score(t, { seed, allowRecent: true }); return t; }), { n: 30, cap: 4 });
    return { ok: true, items, name };
  }

  /* ---------- v78: songs like a YouTube / local song, and AI mood picks ---------- */
  const cleanTitle = t => String(t || '').replace(/\(.*?\)|\[.*?\]|official|video|audio|lyrics?|full song|hd|4k|\|.*$/gi, ' ').replace(/\s+/g, ' ').trim();
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  /* v120: AI song lists were the same every time: the prompt never changed, the model ran at its low default temperature and
     nothing told it what it had already suggested. Now each request carries a fresh seed, asks for temperature .95 and lists the
     last songs it suggested (kept on this phone) so it has to pick different ones. */
  const SUGG_KEY = 'vn_music_sugg_v1';
  const suggSeen = () => { const a = jget(SUGG_KEY, []); return Array.isArray(a) ? a : []; };
  function noteSuggested(items) { try { const a = suggSeen(), have = new Set(a.map(norm)); (items || []).forEach(t => { const k = String(t.title || '').slice(0, 50); if (k && !have.has(norm(k))) { a.push(k); have.add(norm(k)); } }); ls.set(SUGG_KEY, JSON.stringify(a.slice(-80))); } catch (_) {} }
  const salt = () => Math.floor(Math.random() * 1e9).toString(36) + now().toString(36).slice(-3);
  const avoidLine = (extra) => { const a = suggSeen().slice(-30).concat(extra || []); return a.length ? 'Do NOT suggest any of these songs (already suggested): ' + a.map(x => '"' + String(x).replace(/"/g, "'") + '"').join(', ') + '. ' : ''; };
  const callVaried = (prompt, ms) => withTimeout((typeof callAI === 'function' ? callAI(prompt, { temperature: 0.95 }) : Promise.reject(new Error('noai'))), ms);
  /* a song that is not from JioSaavn has no "similar" list of its own: find the same song there, then use its neighbours */
  async function autoplayLoose(seed, exclude, n) {
    const S = SV(); if (!S || !seed || !seed.title) return [];
    const q = (cleanTitle(seed.title) + ' ' + (seed.artist ? lead(seed.artist) : '')).trim(); if (q.length < 3) return [];
    try {
      const r = await S.search(q, { limit: 5 }); if (!r || !r.ok || !r.items.length) return [];
      const hit = r.items.find(t => norm(t.title) && norm(cleanTitle(seed.title)).includes(norm(t.title).slice(0, 12))) || r.items[0];
      return await build(hit, { exclude: (exclude || []).concat(hit.id), n: n || 12 });
    } catch (_) { return []; }
  }
  const AIK = 'vn_music_aimood_v2';
  const aiCache = () => { try { return JSON.parse(ls.get(AIK) || '{}') || {}; } catch (_) { return {}; } };
  function parsePicks(raw, max) {
    const m = /\[[\s\S]*\]/.exec(String(raw || '')); if (!m) return [];
    try { return JSON.parse(m[0]).map(x => ({ t: String(x.t || x.title || x.song || '').slice(0, 80), a: String(x.a || x.artist || '').slice(0, 60) })).filter(x => x.t).slice(0, max || 14); } catch (_) { return []; }
  }
  /* Explore uses AI to curate real titles, then verifies both title and artist
     against the provider. Mood words are never sent as song-search queries. */
  const EXPK = 'vn_music_explore_batches_v1';
  const exploreBatches = () => jget(EXPK, {});
  const tokens = s => norm(s).replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(x => x.length > 1 && !/^(the|and|with|from|song|songs|official|audio|video|lyrics|full)$/.test(x));
  function titleMatch(expected, actual) {
    const a = tokens(cleanTitle(expected)), b = tokens(cleanTitle(actual));
    if (!a.length || !b.length) return 0;
    const hit = a.filter(x => b.includes(x)).length;
    return hit / a.length;
  }
  function artistMatch(expected, actual) {
    const a = tokens(lead(expected)), b = tokens(actual);
    if (!a.length || !b.length) return 0;
    const hit = a.filter(x => b.includes(x)).length;
    return hit / a.length;
  }
  async function verifyPick(x, S, fresh) {
    try {
      if (!x || !x.t || !x.a) return null;
      const r = await S.search((x.t + ' ' + lead(x.a)).trim(), { limit: 6, fresh: !!fresh });
      if (!r || !r.ok) return null;
      const ranked = (r.items || []).map(t => ({ t, title: titleMatch(x.t, t.title), artist: artistMatch(x.a, t.artist) }))
        .filter(z => z.title >= .7 && z.artist >= .8 && allowed(z.t))
        .sort((a, b) => (b.title * 2 + b.artist) - (a.title * 2 + a.artist));
      return ranked.length ? ranked[0].t : null;
    } catch (_) { return null; }
  }
  async function freshDiscovery(lang, o) {
    const S = SV(); if (!S) return { ok: false, items: [], artists: [] };
    o = o || {}; lang = lang || (S.getLang && S.getLang()) || '';
    let trend = { items: [] }, latest = { items: [] };
    const chartResults = await Promise.allSettled([S.trending(lang, { fresh: !!o.fresh }), S.latest(lang, { fresh: !!o.fresh })]);
    if (chartResults[0].status === 'fulfilled') trend = chartResults[0].value || trend;
    if (chartResults[1].status === 'fulfilled') latest = chartResults[1].value || latest;
    let pool = dedupe([].concat(trend && trend.ok ? trend.items : [], latest && latest.ok ? latest.items : [])).filter(allowed);
    const ta = taste(), seeds = (ta.artists || []).slice(0, 3);
    const radios = await Promise.all(seeds.slice(0, 2).map(n => S.artistSongs(n, { limit: 12, fresh: !!o.fresh }).catch(() => ({ ok: false, items: [] }))));
    radios.forEach((r, i) => { if (r && r.ok) r.items.forEach(t => { t._b = 2.1 - i * .2; t._src = 'artist'; }); });
    pool = dedupe(pool.concat(...radios.map(r => r && r.ok ? r.items : []))).filter(allowed);
    pool.forEach(t => { t._s = score(t, { discover: true, fresh: .9, allowRecent: false }); });
    const prior = o.fresh ? new Set((exploreBatches()['fresh|' + norm(lang)] || {}).ids || []) : new Set();
    if (prior.size) pool = pool.filter(t => !prior.has(t.id));
    const items = arrange(pool, { n: 24, cap: 2 });
    if (!items.length) return { ok: false, msg: navigator.onLine === false ? 'You are offline.' : 'No fresh songs were returned. Try again soon.', items: [], artists: [] };
    const artists = [];
    (ta.artists || []).concat(items.map(t => lead(t.artist))).forEach(name => {
      const n = String(name || '').trim(); if (n && !artists.some(x => norm(x) === norm(n))) artists.push(n);
    });
    if (o.fresh) {
      const state = exploreBatches(); state['fresh|' + norm(lang)] = { at: now(), ids: items.map(t => t.id) }; ls.set(EXPK, JSON.stringify(state));
    }
    return { ok: true, items, latestItems: latest && latest.ok ? latest.items.slice(0, 16) : [], trendingItems: trend && trend.ok ? trend.items.slice(0, 16) : [], artists: artists.slice(0, 10), lang, source: (trend.ok || latest.ok) ? 'charts' : 'artists' };
  }
  async function exploreMood(text, o) {
    o = o || {}; const S = SV(); if (!S) return { ok: false, msg: 'Not available right now.' };
    const q = String(text || '').trim().slice(0, 80); if (!q) return { ok: false, msg: 'Choose a mood first.' };
    const lang = String(o.lang || (S.getLang && S.getLang()) || ''), maxPicks = clamp(parseInt(o.limit, 10) || 14, 4, 14), key = norm(q) + '|' + norm(lang) + '|' + maxPicks, C = aiCache(), hit = C[key];
    if (!o.fresh && hit && Date.now() - hit.t < 6 * 3600e3 && Array.isArray(hit.items) && hit.items.length) return { ok: true, items: hit.items.map(fatT), q, ai: true, cached: true };
    let picks = [];
    if (typeof callAI === 'function') {
      const ta = taste(), likes = (ta.artists || []).slice(0, 5).join(', '), genres = (ta.genres || []).slice(0, 4).join(', ');
      const prompt = 'Act as an expert music programmer. Curate ' + maxPicks + ' REAL, released, playable songs for the listening mood "' + q.replace(/"/g, "'") + '". Mood must describe the sound/energy/emotion, not the words in the title. Never suggest a track just because its title contains the mood label. Return diverse songs that genuinely fit the mood, with exact song title and primary artist. ' + (lang ? 'Prioritise ' + lang + ' language, but include a few excellent cross-language tracks when relevant. ' : '') + (likes ? 'Listener favourites: ' + likes + '. ' : '') + (genres ? 'Preferred genres: ' + genres + '. ' : '') +
        'Avoid duplicates, covers, fan uploads, and non-existent songs. Reply with ONLY a JSON array of objects in this exact shape: [{"t":"exact released song title","a":"primary artist"}].';
      try { picks = parsePicks(await callVaried(prompt + ' ' + avoidLine() + (o.fresh ? 'The listener pressed refresh: give a clearly different set from before. ' : '') + 'Variation seed ' + salt() + '.', 22000)).slice(0, maxPicks); } catch (_) { picks = []; }
    }
    const verified = [];
    for (let i = 0; i < picks.length; i += 4) verified.push(...await Promise.all(picks.slice(i, i + 4).map(x => verifyPick(x, S, !!o.fresh))));
    let items = dedupe(verified.filter(Boolean)).filter(allowed);
    const previous = new Set(((exploreBatches()[key] || {}).ids) || []);
    if (o.fresh && previous.size) items = items.filter(t => !previous.has(t.id));
    let source = items.length ? 'ai' : 'charts';
    const verifiedCount = items.length;
    /* No mood-label search fallback: fill only from fresh charts and the
       listener's followed artists, then rank by learned taste and diversity. */
    if (items.length < 12) {
      const fallback = await freshDiscovery(lang, { fresh: !!o.fresh });
      if (fallback.ok) items = dedupe(items.concat(fallback.items)).filter(t => allowed(t) && (!o.fresh || !previous.has(t.id)));
      if (!verifiedCount) source = 'charts';
      else if (items.length > verifiedCount) source = 'ai+charts';
    }
    if (!items.length) return { ok: false, msg: navigator.onLine === false ? 'You are offline.' : 'AI curation is unavailable and no verified fresh songs were found. Try again soon.' };
    items.forEach(t => { t._s = score(t, { discover: true, fresh: .75, allowRecent: false }); });
    items = arrange(items, { n: 24, cap: 2 });
    const state = exploreBatches(); state[key] = { at: now(), ids: items.map(t => t.id) }; ls.set(EXPK, JSON.stringify(state));
    C[key] = { t: Date.now(), items: items.map(slimT) };
    try { const ks = Object.keys(C); if (ks.length > 12) delete C[ks.sort((a, b) => C[a].t - C[b].t)[0]]; ls.set(AIK, JSON.stringify(C)); } catch (_) {}
    if (source !== 'charts') noteSuggested(items);
    return { ok: true, items, q, ai: source === 'ai', source, fresh: !!o.fresh };
  }
  async function aiMood(text, o) { return exploreMood(text, o); }
  /* "because you played X": songs like the last few songs you listened to (not the same artist again and again) */
  async function fromHistory(hist, n) {
    const S = SV(); if (!S || !hist || !hist.length) return { ok: false, items: [] };
    const seeds = hist.slice(0, 3), ids = hist.slice(0, 30).map(t => t.id);
    const lists = await Promise.all(seeds.map((sd, i) => (sd.src === 'saavn' || sd.sid ? build(sd, { exclude: ids, n: 10 }) : autoplayLoose(sd, ids, 10)).catch(() => [])));
    const by = new Set(), out = [];
    for (let i = 0; i < 12; i++) lists.forEach(l => { const t = l[i]; if (t && !by.has(t.id) && !ids.includes(t.id)) { by.add(t.id); out.push(t); } });
    return { ok: out.length > 0, items: out.slice(0, n || 20), because: seeds[0].title };
  }

  /* =========================================================
     v94: AI-built queues and a wider "For you"
     · One AI call returns a DJ-style ordered list of real songs (title + artist). Each title/artist is checked against the
       provider before it can enter a queue, so nothing invented is ever played.
     · Efficient: results are cached per song for 3 h, verified songs are remembered for 14 days (no repeat searches),
       verification runs 6 at a time and stops as soon as enough songs are confirmed, at most one AI call per 20 s,
       identical requests share one call, and repeated AI failures pause the feature for 10 minutes.
     · Everything falls back to the provider-based queue (build) so music never waits on the AI.
  ========================================================= */
  const AIQ_KEY = 'vn_music_aiq_v1', VER_KEY = 'vn_music_verified_v1', AIQ_TTL = 3 * 3600e3, VER_TTL = 14 * DAY;
  const aiqOn = () => prefOf('musicAiQueue', true) !== false && typeof callAI === 'function' && navigator.onLine !== false && now() >= aiq.blocked;
  const aiq = { last: 0, fails: 0, blocked: 0, jobs: new Map() };
  const pickKey = (t, a) => norm(cleanTitle(t)) + '|' + norm(lead(a));
  const verCache = () => jget(VER_KEY, {});
  function putVerified(map, key, tr) {
    map[key] = { t: now(), tr: slimT(tr) };
    const ks = Object.keys(map); if (ks.length > 320) ks.sort((a, b) => map[a].t - map[b].t).slice(0, ks.length - 260).forEach(k => delete map[k]);
  }
  /* verify picks in parallel (6 at a time), keep the AI's order, stop once `need` are confirmed */
  async function verifyMany(picks, need, fresh) {
    const S = SV(); if (!S) return [];
    const vc = verCache(), res = new Array(picks.length).fill(null); let ok = 0, next = 0, dirty = false;
    const worker = async () => {
      while (ok < need) {
        const i = next++; if (i >= picks.length) return; const x = picks[i], k = pickKey(x.t, x.a), hit = vc[k];
        if (hit && now() - hit.t < VER_TTL && hit.tr) { res[i] = fatT(hit.tr); ok++; continue; }
        const t = await verifyPick(x, S, fresh); if (t) { res[i] = t; ok++; putVerified(vc, k, t); dirty = true; }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    if (dirty) { try { ls.set(VER_KEY, JSON.stringify(vc)); } catch (_) {} }
    return res.filter(Boolean).filter(allowed);
  }
  /* never the same artist back to back, while keeping the AI's flow */
  function spreadArtists(list) {
    const out = [], rest = list.slice();
    while (rest.length) { const prev = out[out.length - 1], i = rest.findIndex(t => !prev || pk(t) !== pk(prev)); out.push(rest.splice(i < 0 ? 0 : i, 1)[0]); }
    return out;
  }
  const listenerLine = () => {
    const ta = taste(), bits = [];
    if ((ta.artists || []).length) bits.push('Favourite artists: ' + ta.artists.slice(0, 5).join(', '));
    if ((ta.langs || []).length) bits.push('Languages: ' + ta.langs.join(', '));
    if ((ta.moods || []).length) bits.push('Moods: ' + ta.moods.slice(0, 3).join(', '));
    if ((ta.genres || []).length) bits.push('Genres: ' + ta.genres.slice(0, 3).join(', '));
    return bits.join('. ');
  };
  async function aiQueue(seed, o) {
    o = o || {}; const S = SV(); if (!S || !seed || !seed.title || !aiqOn()) return [];
    const n = clamp(o.n || 12, 4, 20), key = (seed.id || seed.title) + '|' + n + '|' + prefOf('musicAutoplay', 'smart'), C = jget(AIQ_KEY, {}), hit = C[key];
    const skip = new Set((o.exclude || []).concat(seed.id)), usable = list => list.map(fatT).filter(t => !skip.has(t.id) && allowed(t));
    if (hit && now() - hit.t < AIQ_TTL && Array.isArray(hit.items)) { const items = usable(hit.items); if (items.length >= Math.min(5, n)) return items.slice(0, n); }
    if (aiq.jobs.has(key)) return aiq.jobs.get(key).then(usable);
    if (now() - aiq.last < 20000) return [];                                   // quota guard: one AI call per 20 s
    aiq.last = now();
    const job = (async () => {
      const f = feat(seed), lang = seed.lang || f.lang || (S.getLang && S.getLang()) || '', recent = (o.recent || []).slice(-10).map(t => '"' + String(t.title || '').slice(0, 40) + '"').join(', ');
      const hr = new Date().getHours(), part = hr < 5 ? 'late night' : hr < 11 ? 'morning' : hr < 17 ? 'afternoon' : hr < 22 ? 'evening' : 'night';
      const prompt = 'You are a music DJ. Build the next ' + (n + 4) + ' songs to play after "' + String(seed.title).replace(/"/g, "'") + '" by ' + String(seed.artist || 'unknown').replace(/"/g, "'") + (lang ? ' (' + lang + ')' : '') + (f.moodName ? ', mood ' + f.moodName : '') + '. ' +
        'Use ONLY real, released songs with exact title and primary artist. Order them so the energy flows smoothly from the current song. Never put the same artist twice in a row and use an artist at most twice. ' +
        'Mix well-loved hits with a few lesser-known gems, mostly ' + (lang || 'the same language') + ' with one or two cross-language songs that fit. It is ' + part + '. ' + listenerLine() + '. ' +
        (recent ? 'Do not include: ' + recent + '. ' : '') + 'Reply with ONLY a JSON array: [{"t":"title","a":"artist"}].';
      const picks = parsePicks(await callVaried(prompt + ' ' + avoidLine() + 'Variation seed ' + salt() + '.', 9000), n + 6);
      if (!picks.length) throw new Error('empty');
      return spreadArtists(await verifyMany(picks, n, false));
    })();
    aiq.jobs.set(key, job);
    try {
      const items = await job; aiq.fails = 0;
      if (items.length) { C[key] = { t: now(), items: items.map(slimT) }; const ks = Object.keys(C); if (ks.length > 10) delete C[ks.sort((a, b) => C[a].t - C[b].t)[0]]; try { ls.set(AIQ_KEY, JSON.stringify(C)); } catch (_) {} }
      noteSuggested(items.slice(0, 8));
      return usable(items);
    } catch (_) {
      if (++aiq.fails >= 3) { aiq.blocked = now() + 10 * 60e3; aiq.fails = 0; }
      return [];
    } finally { aiq.jobs.delete(key); }
  }
  /* a wide, mixed list of songs for the "For you" tab: several genres, eras and languages in one AI call */
  const DISC_KEY = 'vn_music_aidisc_v1';
  async function aiDiscover(o) {
    o = o || {}; const S = SV(); if (!S || !aiqOn()) return { ok: false, items: [] };
    const lang = String(o.lang || (S.getLang && S.getLang()) || ''), n = clamp(o.n || 24, 8, 30), key = norm(lang) + '|' + n, C = jget(DISC_KEY, {}), hit = C[key];
    if (!o.fresh && hit && now() - hit.t < 40 * 60e3 && hit.items && hit.items.length) return { ok: true, items: hit.items.map(fatT).filter(allowed), cached: true };
    try {
      const salt = Math.floor(Math.random() * 1e6).toString(36);
      const prompt = 'You are a music curator. Pick ' + (n + 6) + ' REAL, released songs for one listener, with a wide spread: at least five different genres, songs from the 1990s to this year, ' + (lang ? 'mostly ' + lang + ' plus a few Hindi, Tamil, Telugu or English hits' : 'several languages') + ', and no artist more than twice. Mix popular songs with hidden gems. ' + listenerLine() + '. Variation seed ' + salt + ' (pick different songs than usual). Reply with ONLY a JSON array: [{"t":"exact title","a":"primary artist"}].';
      const picks = parsePicks(await callVaried(prompt + ' ' + avoidLine(), 14000), n + 8);
      if (!picks.length) throw new Error('empty');
      const items = spreadArtists(await verifyMany(picks, n, !!o.fresh));
      if (!items.length) throw new Error('none');
      C[key] = { t: now(), items: items.map(slimT) }; try { ls.set(DISC_KEY, JSON.stringify(C)); } catch (_) {}
      aiq.fails = 0; noteSuggested(items); return { ok: true, items };
    } catch (_) { if (++aiq.fails >= 3) { aiq.blocked = now() + 10 * 60e3; aiq.fails = 0; } return { ok: false, items: [] }; }
  }
  /* cheap variety: extra shelves built from plain provider searches (no AI). Which ones show changes every session. */
  const VARIETY = [['trending', 'Trending now', 'Everyone is playing these'], ['new releases', 'Fresh off the press', 'Just released'], ['90s hits', '90s hits', 'Golden-era favourites'], ['2000s hits', '2000s hits', 'Songs from the 2000s'], ['2010s hits', '2010s hits', 'Songs from the 2010s'],
    ['melody songs', 'Soft & melodious', 'Easy on the ears'], ['dance songs', 'Dance floor', 'Move to these'], ['love songs', 'Love songs', 'For the romantics'], ['sad songs', 'Heartbreak', 'Feel it out'], ['folk songs', 'Folk & roots', 'Earthy and local'],
    ['devotional songs', 'Devotional', 'Peaceful and uplifting'], ['rap songs', 'Rap & hip-hop', 'Bars and beats'], ['workout songs', 'Workout energy', 'Keep moving'], ['road trip songs', 'Road trip', 'Windows down'], ['party songs', 'Party starters', 'Turn it up'],
    ['wedding songs', 'Wedding playlist', 'Celebration songs'], ['rain songs', 'Rainy day', 'Cosy and wet'], ['night drive songs', 'Night drive', 'After dark'], ['motivational songs', 'Motivation', 'Get it done'], ['mass songs', 'Mass hits', 'Big-screen energy'], ['classical songs', 'Classical touch', 'Ragas and strings'], ['acoustic songs', 'Acoustic', 'Unplugged']];
  function varietyRecipes(seed, count) {
    const S = SV(); if (!S) return []; const langs = focusOf(), base = langs.length ? langs : [''];
    const idx = VARIETY.map((v, i) => ({ v, r: hash(i + '|' + seed) })).sort((a, b) => a.r - b.r).slice(0, count || 8), out = [];
    idx.forEach((x, i) => {
      const l = base[i % base.length] || '', lq = LQ(l);
      out.push(mixDef('var-' + norm(l) + '-' + norm(x.v[0]).replace(/\W+/g, '-'), x.v[1] + (l ? ' · ' + l : ''), x.v[2], [{ kind: 'q', q: norm(l) ? norm(l) + ' ' + x.v[0] : x.v[0], w: 2, limit: 25 }], { sig: 'v' }));
    });
    return out;
  }

  /* ---------- mixes (recipes are instant; the songs load lazily and are cached) ---------- */
  const hueOf = s => hash(s) % 360;
  function mixDef(id, title, sub, plans, o) { return Object.assign({ id, title, sub, plans, hue: hueOf(id), kind: 'mix' }, o || {}); }
  const TIME = [['Morning boost', 'Upbeat morning', 'Start the day right'], ['Afternoon groove', 'Feel-good afternoon', 'Keep the energy going'], ['Evening wind-down', 'Calm evening', 'Slow it down'], ['Late night', 'Quiet late night', 'Calm and quiet']];
  function clusters() {                                  // best (language, mood) pairs from taste
    const langs = focusOf(), moods = top('mood', 4); if (!langs.length) langs.push((SV() && SV().getLang()) || 'Telugu');
    const out = []; moods.forEach((m, i) => langs.forEach((l, j) => out.push({ lang: l, mood: m.name, w: m.w - j * .8 - i * .05 }))); out.sort((a, b) => b.w - a.w); return out.slice(0, 3);
  }
  function recipes() {
    const S = SV(); if (!S) return []; const out = [], langs = focusOf().length ? focusOf() : [S.getLang()], lang = langs[0], rc = T.rc;
    const warm = T.n >= 3;
    if (!warm) {                                         // new here: start from the chosen language(s)
      langs.slice(0, 2).forEach((l, i) => {
        out.push(mixDef('hits-' + l, l + ' Hits', 'Popular right now', [{ kind: 'trend', lang: l, w: 2 }, { kind: 'latest', lang: l, w: 1.4 }]));
        if (i === 0) {
          out.push(mixDef('romance-' + l, 'Romance · ' + l, 'Love songs', [{ kind: 'mood', m: 'Romantic', lang: l, w: 2 }, { kind: 'q', q: norm(l) + ' love songs', w: 1.4, m: 'Romantic' }], { m: 'Romantic' }));
          out.push(mixDef('chill-' + l, 'Chill · ' + l, 'Easy listening', [{ kind: 'mood', m: 'Chill', lang: l, w: 2 }, { kind: 'q', q: norm(l) + ' melody songs', w: 1.4, m: 'Chill' }], { m: 'Chill' }));
          out.push(mixDef('party-' + l, 'Party · ' + l, 'Turn it up', [{ kind: 'mood', m: 'Party', lang: l, w: 2 }, { kind: 'q', q: norm(l) + ' dance songs', w: 1.4, m: 'Party' }], { m: 'Party' }));
        }
      });
      return out;
    }
    clusters().forEach((c, i) => {
      const pl = [{ kind: 'mood', m: c.mood, lang: c.lang, w: 2.4 }].concat(top('artist', 3).slice(i, i + 2).map(a => ({ kind: 'artist', name: a.name, w: 1.6 })), tastePlans(c.lang).slice(0, 1));
      const names = top('artist', 4).slice(i, i + 3).map(a => a.name);
      out.push(mixDef('daily-' + (i + 1), 'Daily Mix ' + (i + 1), (names.length ? names.join(', ') + ' and more' : c.mood + ' · ' + c.lang), pl, { sig: T.n >> 3, lang: c.lang }));
    });
    const seeds = rc.slice(0, 6); const sd = seeds[hash('b' + daySeed()) % Math.max(1, Math.min(3, seeds.length))] || seeds[0];
    if (sd) out.push(mixDef('because-' + sd.id, 'Because you played ' + sd.title, sd.artist || 'Similar songs', null, { seed: Object.assign({ k: 'a', src: 'saavn', url: '' }, sd), sig: sd.id }));
    const leadMood = (top('mood', 1)[0] || { name: 'Upbeat' }).name;
    out.push(mixDef('discover', 'Discover', 'New artists in your style', [{ kind: 'mood', m: leadMood, lang, w: 2 }, { kind: 'latest', lang, w: 1.6 }, { kind: 'trend', lang, w: 1.2 }].concat(top('genre', 1).map(g => ({ kind: 'q', q: g.name + LQ(lang) + ' songs', w: 1.4 }))), { discover: true, sig: T.n >> 4 }));
    const tb = bucketOf(new Date().getHours()), tm = TIME[tb];
    out.push(mixDef('time-' + tb, tm[0], tm[2], [{ kind: 'mood', m: tm[1], lang, w: 2.2 }, { kind: 'q', q: 'melody' + LQ(lang) + ' songs', w: 1.2 }].concat(tastePlans(lang).slice(0, 1)), { sig: 'x' }));
    const era = top('era', 1)[0], ey = era && era.name !== 'recent' ? era.name : '';
    if (ey) out.push(mixDef('throwback-' + ey, ey === 'classic' ? 'Old is gold' : ey + ' throwback', 'Songs you grew up on', [{ kind: 'q', q: ({ classic: 'old classic', '2000s': '2000s', '2010s': '2010s', '2020s': '2020s' }[ey] || ey) + LQ(lang) + ' hits', w: 2.2 }, { kind: 'q', q: ({ classic: 'evergreen', '2000s': 'golden hits', '2010s': 'blockbuster hits', '2020s': 'hit songs' }[ey] || 'hits') + LQ(lang), w: 1.4 }], { sig: 'x' }));
    return out;
  }
  const mixCache = () => jget(KMIX, {});
  const cacheKey = r => r.id + '|' + norm(prefOf('musicSuggestBy', 'type')) + '|' + (r.sig == null ? '' : r.sig) + '|' + focusOf().join(',').toLowerCase();
  const slimT = t => ({ id: t.id, sid: t.sid, title: t.title, artist: t.artist, album: t.album, cover: t.cover, dur: t.dur, lang: t.lang, year: t.year, page: t.page, date: t.date, explicit: !!t.explicit, mood: t.mood || '' });
  const fatT = s => Object.assign({ k: 'a', src: 'saavn', url: '', mood: '' }, s);
  const TTL_MIX = 5 * 3600e3;
  function cachedMix(r) { const c = mixCache()[r.id]; return c && c.key === cacheKey(r) && Array.isArray(c.items) ? { items: c.items.map(fatT), fresh: now() - c.t < TTL_MIX, t: c.t } : null; }
  function putMix(r, items) { const m = mixCache(); m[r.id] = { t: now(), key: cacheKey(r), items: items.map(slimT) }; const ks = Object.keys(m); if (ks.length > 30) ks.sort((a, b) => m[a].t - m[b].t).slice(0, ks.length - 30).forEach(k => delete m[k]); try { ls.set(KMIX, JSON.stringify(m)); } catch (_) {} }
  const inflight = new Map();
  async function loadMix(r, o) {                         // -> { ok, items, cached }   (stale-while-revalidate)
    o = o || {}; const c = cachedMix(r);
    if (c && c.items.length && !o.fresh && (o.maxAge ? now() - c.t < o.maxAge : c.fresh)) return { ok: true, items: c.items, cached: true };   // o.maxAge (ms) lets the home screen accept a younger cache than the 5 h default
    if (inflight.has(r.id)) return inflight.get(r.id);
    const job = (async () => {
      try {
        let items;
        if (r.seed) items = await build(r.seed, { n: 25, allowRecent: false, exclude: [] });
        else {
          let pool = (await gather(r.plans)).filter(allowed);
          if (r.discover) { const known = new Set(Object.keys(T.tr)); pool = pool.filter(t => !known.has(t.id)); }
          pool.forEach(t => { t._s = score(t, { discover: r.discover, langs: focusOf().map(norm), allowRecent: false }); });
          items = arrange(pool, { n: 25, cap: capN() + (r.m ? 1 : 0) });
        }
        if (items && items.length >= 3) { putMix(r, items); return { ok: true, items }; }
        if (c && c.items.length) return { ok: true, items: c.items, cached: true };
        return { ok: false, msg: navigator.onLine === false ? 'You are offline.' : 'Not available right now.' };
      } catch (_) { return c && c.items.length ? { ok: true, items: c.items, cached: true } : { ok: false, msg: 'Not available right now.' }; }
      finally { inflight.delete(r.id); }
    })();
    inflight.set(r.id, job); return c && c.items.length && !o.fresh ? { ok: true, items: c.items, cached: true, revalidating: job } : job;
  }

  /* ---------- watch playback (VNMusic events) ---------- */
  let cur = null;
  const keyOf = c => (c.k || 'l') + ':' + (c.id || c.url || '');
  function sync() { const M = MU(); if (!M) return; const c = M.cur(); if (!c || !c.title) return; const k = keyOf(c); if (cur && cur.key === k) return; cur = { key: k, t: c, max: 0, counted: false, done: false }; }
  function wire() {
    const M = MU(); if (!M || !M.on) return false;
    M.on('track', sync); M.on('meta', sync);
    M.on('ended', () => { if (cur && !cur.done) { cur.done = true; if (cur.max >= 8 || cur.counted) record('complete', cur.t); } });
    M.on('skipped', e => {
      const d = (e && e.detail) || {}; if (!cur || cur.done) return; const dur = d.dur || cur.t.dur || 0, at = Math.max(cur.max, d.at || 0); cur.done = true;
      if (at < Math.min(30, Math.max(10, dur * .25))) record('skip', cur.t);
      else if (!cur.counted && at >= 10) { cur.counted = true; record('play', cur.t); }
    });
    setInterval(() => {
      if (document.hidden && !(MU() && MU().playing())) return; const M2 = MU(); if (!M2 || !cur || cur.done || !M2.playing()) return;
      const t = M2.time(); if (t > cur.max) cur.max = t; const d = M2.dur() || cur.t.dur || 200;
      if (!cur.counted && cur.max >= Math.min(25, Math.max(8, d * .3))) { cur.counted = true; record('play', cur.t); }
    }, 1000);
    sync(); return true;
  }
  if (!wire()) VN.when(wire, () => {}, { max: 30000 });

  function weekSummary() { const since = now() - 7 * DAY, plays = (T.plays || []).filter(x => Number(x.at) >= since); return { plays: plays.length, songs: new Set(plays.map(x => x.id)).size, lastPlayedAt: plays.length ? plays[plays.length - 1].at : 0 }; }
  function taste() { return { n: T.n, artists: top('artist', 8).map(x => x.name), langs: top('lang', 3).map(x => x.name), moods: top('mood', 4).map(x => x.name), genres: top('genre', 3).map(x => x.name), eras: top('era', 2).map(x => x.name), recent: T.rc.slice(0, 8), hidden: Object.keys(T.bl.artist) }; }
  function reset() { T = blank(); ls.del(KEY); ls.del(KMIX); ses.skips = []; try { document.dispatchEvent(new CustomEvent('vn:reco', { detail: { ev: 'reset' } })); } catch (_) {} }
  function unhide() { T.bl = { artist: {}, track: {} }; save(); }


  /* =========================================================
     v120: suggest() - one blended "what next" engine
     Signals (all on this phone): the order you play songs in (A -> B transitions between artists and songs, so "after Arijit you
     usually play ..." is learnt), your hour-of-day moods, your top artists / languages, your likes, skips and hidden artists.
     Candidates come from the provider (similar songs of your last plays, artists you usually move to, the mood of this hour, a few
     artists you have never played, trending) and are scored with the same taste model as everything else, then re-ranked for variety
     (artist cap, no repeats, mood clashes) with ~25 % exploration so the list never gets stuck on the same ten songs.
     Each song carries a short "why", shown as the card subtitle. Result cached 20 min per hour+language; o.fresh skips the cache.
  ========================================================= */
  const SG_KEY = 'vn_music_suggest_v1', SG_TTL = 20 * 60e3;
  function transitions() {                                  // artist -> { nextArtist: count } and song -> { nextSongId: count } from the ordered play log
    const pl = (T.plays || []).slice(-120), art = {}, sng = {};
    for (let i = 1; i < pl.length; i++) {
      const a = pl[i - 1], b = pl[i]; if (b.at - a.at > 3 * 3600e3) continue;          // a gap of hours is a new session, not a "next"
      const ka = norm(lead(a.artist)), kb = norm(lead(b.artist));
      if (ka && kb && ka !== kb) { (art[ka] || (art[ka] = {}))[kb] = (art[ka][kb] || 0) + 1; }
      if (a.id !== b.id) { (sng[a.id] || (sng[a.id] = {}))[b.id] = (sng[a.id][b.id] || 0) + 1; }
    }
    return { art, sng, pl };
  }
  function nextArtists(tr, k) {                              // artists you tend to play after the artists of your last 3 plays
    const sc = {}, last = tr.pl.slice(-3).reverse();
    last.forEach((p, i) => { const m = tr.art[norm(lead(p.artist))]; if (!m) return; for (const a in m) sc[a] = (sc[a] || 0) + m[a] / (1 + i); });
    const names = {}; tr.pl.forEach(p => { names[norm(lead(p.artist))] = lead(p.artist); });
    return Object.keys(sc).sort((a, b) => sc[b] - sc[a]).slice(0, k).map(a => ({ name: names[a] || a, w: sc[a] }));
  }
  async function suggest(o) {
    o = o || {}; const S = SV(); if (!S) return { ok: false, items: [], msg: 'Not available right now.' };
    const lang = String(o.lang || (S.getLang && S.getLang()) || ''), n = clamp(o.n || 20, 6, 30), hb = bucketOf(new Date().getHours());
    const ck = hb + '|' + norm(lang) + '|' + n, C = jget(SG_KEY, {}), hit = C[ck];
    if (!o.fresh && hit && now() - hit.t < SG_TTL && Array.isArray(hit.items) && hit.items.length >= 6) return { ok: true, items: hit.items.map(fatT).filter(allowed), why: hit.why || {}, cached: true };
    const tr = transitions(), last = tr.pl.slice(-3).reverse(), plans = [], why = {};
    const seed = T.rc[0] ? Object.assign({ k: 'a', src: 'saavn', url: '' }, T.rc[0]) : null;
    if (seed && seed.sid) plans.push({ kind: 'native', seed, w: 3.2, tag: 'Because you played ' + String(seed.title || '').slice(0, 28) });
    nextArtists(tr, 2).forEach(a => plans.push({ kind: 'artist', name: a.name, w: 2.4 + Math.min(1, a.w * .3), tag: 'You often play ' + a.name + ' next' }));
    const mood = (Object.keys(T.hr[hb] || {}).sort((a, b) => T.hr[hb][b] - T.hr[hb][a])[0]) || (top('mood', 1)[0] || {}).name || '';
    if (mood) plans.push({ kind: 'mood', m: cap1(String(mood)), lang, w: 2, limit: 8, tag: 'Fits this time of day' });
    top('artist', 6).filter(a => !last.some(p => norm(lead(p.artist)) === norm(a.name))).sort(() => Math.random() - .5).slice(0, 2).forEach(a => plans.push({ kind: 'artist', name: a.name, w: 1.8, tag: 'From your favourite ' + a.name }));
    plans.push({ kind: 'trend', lang, w: 1, fresh: !!o.fresh, tag: 'Trending in ' + (lang || 'your language') }, { kind: 'latest', lang, w: 1.1, fresh: !!o.fresh, tag: 'New release' });
    const pools = await Promise.all(plans.map(async pl => (await runPlan(pl)).map(t => { t._why = pl.tag; return t; })));
    const by = new Map(); pools.forEach(l => l.forEach(t => { const e = by.get(t.id); if (!e) { t._n = 1; by.set(t.id, t); } else { e._n = (e._n || 1) + 1; if (t._b > e._b) { e._b = t._b; e._why = t._why; } } }));
    let pool = Array.from(by.values()).filter(allowed);
    const lastIds = new Set(last.map(p => p.id)), seen = new Set(tr.pl.slice(-30).map(p => p.id));
    const nextSong = {}; last.forEach(p => { const m = tr.sng[p.id]; if (m) for (const id in m) nextSong[id] = (nextSong[id] || 0) + m[id]; });
    const known = new Set(Object.keys(T.tr)), explore = o.explore != null ? o.explore : .25;
    pool = pool.filter(t => !lastIds.has(t.id));
    pool.forEach(t => {
      let sc = score(t, { seed: seed || undefined, langs: langsOf(), allowRecent: false, jitter: 1.1 });
      if (nextSong[t.id]) { sc += 1.6 + Math.min(1.5, nextSong[t.id] * .5); t._why = 'You play this after ' + (last[0] ? String(last[0].title).slice(0, 24) : 'this'); }
      if (seen.has(t.id)) sc -= 1.5;
      const isNew = !known.has(t.id) && aff('artist', feat(t).artist) <= .05;
      if (isNew && Math.random() < explore) { sc += 1.2; t._why = t._why && /^(Trending|New)/.test(t._why) ? t._why : 'Something new for you'; }
      t._s = sc;
    });
    let items = arrange(pool, { n, cap: Math.max(1, capN() - 0), last: seed || undefined });
    if (items.length < 6) return { ok: false, items: [], msg: navigator.onLine === false ? 'You are offline.' : 'Not enough songs yet. Play a few and check back.' };
    items.forEach(t => { why[t.id] = t._why || ''; });
    C[ck] = { t: now(), items: items.map(slimT), why }; const ks = Object.keys(C); if (ks.length > 8) delete C[ks.sort((a, b) => C[a].t - C[b].t)[0]];
    try { ls.set(SG_KEY, JSON.stringify(C)); } catch (_) {}
    noteSuggested(items.slice(0, 6));
    return { ok: true, items, why };
  }

  window.VNReco = { suggest, transitions, aiQueue, aiDiscover, varietyRecipes, autoplayLoose, aiMood, exploreMood, exploreFresh: freshDiscovery, fromHistory, record, hideArtist, hideTrack, unhide, taste, weekSummary, recipes, loadMix, cachedMix, radio, artistRadio, autoplay, score, arrange, reset, allowed,
    _t: { feat, aff, eff, bump, build, gather, plansFor, tastePlans, clusters, top, state: () => T, session: ses, setState: o => { T = o; } } };
})();
