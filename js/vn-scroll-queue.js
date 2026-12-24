/* =========================================================
   VNmessenger v153 — VNScrollQ: the queue engine behind Scroll music.
   • Songs only: 2 to 7 minutes (120–420 s), embeddable, not live, no ad / promo / teaser titles. Lengths come from the server (yt-songs);
     an older server is covered too (yt-music search + a 1-unit yt-videos lookup).
   • "For you" is built from the same taste model as the normal music suggestions (VNReco: artists, languages, moods, genres, time of day,
     what you played last) plus the reels taste (VNTaste) and the Music-tab language setting. It never runs dry: every plan pages on.
   • Variety: the same artist is never back to back and is capped inside a batch; songs you skipped (this session) or played lately are dropped.
   • Nothing is stored on a server; only the song-length cache (vn_scq_dur) stays on the device.
   Public: VNScrollQ.session(sourceId) -> { more(n), penalize(artist), label } · sources() · MIN/MAX · _t (pure helpers, used by the tests)
========================================================= */
(function () {
  'use strict';
  if (window.VNScrollQ) return;
  const W = window, MIN = 120, MAX = 420, YTID = /^[\w-]{11}$/;
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} } };
  const jget = (k, d) => { try { const v = JSON.parse(ls.get(k)); return v == null ? d : v; } catch (_) { return d; } };
  const norm = s => String(s == null ? '' : s).trim().toLowerCase();
  const cap1 = s => String(s || '').replace(/\b\w/g, c => c.toUpperCase());
  const GENRE_Q = { gaming: 'gaming bgm songs', fitness: 'workout gym songs', anime: 'anime opening songs', travel: 'road trip songs', food: 'cafe chill songs', motivation: 'motivational songs', dance: 'dance hits', cricket: 'cricket anthem songs', movies: 'movie hit songs', comedy: 'funny songs', kids: 'kids rhymes songs', tech: 'lofi coding music', art: 'calm instrumental music', nature: 'nature relaxing music', sports: 'sports anthem songs', cars: 'driving songs', fashion: 'pop hits', pets: 'cute happy songs', science: 'ambient focus music', finance: 'focus lofi music', music: 'top songs', diy: 'chill working music', satisfying: 'asmr relaxing music', lifehacks: 'lofi study music' };
  /* sub-searches that keep a language / artist list full of different songs */
  const LANG_FLAVOURS = ['latest songs', 'hit songs', 'melody songs', 'romantic songs', 'mass songs', 'sad songs', 'dance songs', 'old classic songs', 'new release songs', 'chill songs'];
  const ARTIST_FLAVOURS = ['songs', 'hit songs', 'latest songs', 'melody songs', 'best of'];

  /* ---------- pure helpers ---------- */
  function isoSecs(d) { const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(d || '')); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; }
  const okLen = sec => sec >= MIN && sec <= MAX;
  /* ads, promos, teasers, shorts, interviews … are not songs */
  const NOT_A_SONG = /\b(advert(?:isement)?|sponsored|promo(?:tion|tional)?|trailer|teaser|reaction|shorts?|ringtone|interview|making of|behind the scenes|full movie|podcast|whatsapp status|ad-?free)\b|(^|\s)#ad\b/i;
  const okTitle = t => !NOT_A_SONG.test(String(t || ''));
  /* label / channel names are not artists ("Sony Music South", "T-Series", "Lahari Music") */
  const LABEL = /\b(music|records?|label|entertainment|audio|company|official|vevo|t-?series|saregama|lahari|aditya|zee|sony|studios?|films?|media|network|channel|tv)\b/i;
  const cleanArtist = a => String(a || '').replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
  const lead = a => cleanArtist(a).split(/,|&| feat\.?| ft\.?| x /i)[0].trim();
  const isPerson = a => { const n = lead(a); return !!n && n.length < 40 && !LABEL.test(n); };
  const decode = t => String(t == null ? '' : t).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  /* the same artist is never back to back, and at most `cap` times per batch; order otherwise stays as ranked */
  function arrange(items, last, cap) {
    cap = cap || 2; const out = [], left = items.slice(), count = {}; let prev = last ? norm(lead(last.artist)) : '', prev2 = '';
    while (left.length) {
      let i = left.findIndex(x => { const a = norm(lead(x.artist)); return a !== prev && a !== prev2 && (count[a] || 0) < cap; });
      if (i < 0) i = left.findIndex(x => norm(lead(x.artist)) !== prev && (count[norm(lead(x.artist))] || 0) < cap);
      if (i < 0) break;                                  /* what is left would break the rules: it waits for the next batch */
      const x = left.splice(i, 1)[0], a = norm(lead(x.artist)); out.push(x); count[a] = (count[a] || 0) + 1; prev2 = prev; prev = a;
    }
    return out;
  }

  /* ---------- talking to the server ---------- */
  let legacyOnly = false;                                /* set when the server does not know yt-songs yet (older deploy) */
  async function call(op, params, tries) {
    const url = (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '') + '/functions/v1/reels-feed', key = typeof SUPABASE_ANON_KEY !== 'undefined' ? SUPABASE_ANON_KEY : '';
    for (let k = 0; k < (tries || 2); k++) {
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 15000);
      try {
        const r = await fetch(url, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + key }, body: JSON.stringify({ op, params }) });
        clearTimeout(to);
        if (!r.ok) { if (r.status >= 500 && k + 1 < (tries || 2)) { await new Promise(z => setTimeout(z, 600)); continue; } return { ok: false, code: r.status === 404 ? 'missing' : 'http', http: r.status }; }
        const j = await r.json(); return j && j.ok ? { ok: true, data: j.data } : { ok: false, code: (j && j.code) || 'upstream' };
      } catch (_) { clearTimeout(to); if (k + 1 < (tries || 2)) await new Promise(z => setTimeout(z, 600)); }
    }
    return { ok: false, code: 'net' };
  }

  /* song lengths seen so far: id -> seconds (0 = not usable: removed, blocked from embedding, live) */
  const DUR_KEY = 'vn_scq_dur'; let DUR = null;
  const durMap = () => DUR || (DUR = new Map(Object.entries(jget(DUR_KEY, {}))));
  const saveDur = (() => { let t = 0; return () => { clearTimeout(t); t = setTimeout(() => { try { const e = Array.from(durMap().entries()).slice(-1500); ls.set(DUR_KEY, JSON.stringify(Object.fromEntries(e))); } catch (_) {} }, 1200); }; })();
  async function lengths(ids) {
    const m = durMap(), need = ids.filter(id => YTID.test(id) && !m.has(id));
    for (let i = 0; i < need.length; i += 50) {
      const chunk = need.slice(i, i + 50), r = await call('yt-videos', { id: chunk.join(',') });
      if (!r.ok) break;
      const got = new Set();
      ((r.data && r.data.items) || []).forEach(v => {
        const sn = v.snippet || {}, st = v.status || {}, usable = st.embeddable !== false && (!st.privacyStatus || st.privacyStatus === 'public') && (!sn.liveBroadcastContent || sn.liveBroadcastContent === 'none');
        m.set(v.id, usable ? isoSecs(v.contentDetails && v.contentDetails.duration) : 0); got.add(v.id);
      });
      chunk.forEach(id => { if (!got.has(id)) m.set(id, 0); });       /* not returned = removed or private */
      saveDur();
    }
    return m;
  }
  /* keep only real songs of 2-7 min. Items that already carry `dur` need no lookup. */
  async function onlySongs(items) {
    const list = (items || []).filter(x => x && YTID.test(x.id || '') && okTitle(x.title));
    const m = durMap(); list.forEach(x => { if (x.dur > 0 && !m.has(x.id)) m.set(x.id, x.dur); });
    if (list.some(x => !m.has(x.id))) await lengths(list.filter(x => !m.has(x.id)).map(x => x.id));
    return list.filter(x => okLen(m.get(x.id) || 0)).map(x => Object.assign({}, x, { dur: m.get(x.id) }));
  }
  const shape = x => ({ id: x.id, title: decode(x.title), artist: cleanArtist(decode(x.channel || x.artist || '')), dur: x.dur || 0 });

  /* one search (or one page of it): { ok, items, next, quota } */
  const memo = new Map();
  async function search(q, o) {
    o = o || {}; q = String(q || '').trim().replace(/\s+/g, ' ').slice(0, 100);
    const key = q + '|' + (o.lang || '') + '|' + (o.page || ''), hit = memo.get(key); if (hit && Date.now() - hit.t < 20 * 60e3) return hit.r;
    let r = null;
    /* v167: JioSaavn first (the reliable source, no YouTube quota, plays as plain audio). YouTube Music / YouTube stay as the fallback. */
    if (q && W.VNSaavn && W.VNSaavn.search) {
      try {
        const pg = Math.max(0, Number(o.page) || 0), sv = await W.VNSaavn.search(q, { limit: 25, page: pg });
        if (sv && sv.ok && sv.items && sv.items.length) {
          const items = sv.items.filter(t => t && t.sid && t.title && okTitle(t.title) && okLen(t.dur || 0)).map(t => ({ id: 'sv:' + t.sid, sid: t.sid, title: decode(t.title), artist: cleanArtist(decode(t.artist || '')), dur: t.dur || 0, cover: t.cover || '' }));
          if (items.length) { r = { ok: true, items, next: sv.items.length >= 20 ? String(pg + 1) : '' }; memo.set(key, { t: Date.now(), r }); return r; }
        }
      } catch (_) {}
    }
    /* v158: songs are found on YouTube Music (no YouTube API, no quota) and played as ad-free audio; the YouTube API stays as the fallback */
    if (q && W.VNYTM && W.VNYTM.meta && W.VNYTM.meta()) {
      try {
        const pg = Math.max(0, Number(o.page) || 0), y = await W.VNYTM.search(q, { page: pg, limit: 25 });
        if (y && y.ok && y.items && y.items.length) {
          const items = await onlySongs(y.items.map(t => ({ id: W.VNYTM.vidOf(t), title: t.title, channel: t.artist, dur: t.dur })));
          if (items.length) { r = { ok: true, items: items.map(shape), next: pg < 7 ? String(pg + 1) : '' }; memo.set(key, { t: Date.now(), r }); return r; }
        }
      } catch (_) {}
    }
    if (!legacyOnly) {
      const p = { minSec: String(MIN), maxSec: String(MAX), maxResults: '25' }; if (q) p.q = q; if (o.lang) p.relevanceLanguage = o.lang; if (o.page) p.pageToken = o.page;
      const s = await call('yt-songs', p);
      if (s.ok && s.data && Array.isArray(s.data.items)) r = { ok: true, items: await onlySongs(s.data.items.map(shape)), next: s.data.next || '' };
      else if (s.code === 'quota') r = { ok: false, quota: true, items: [], next: '' };
      else if (s.code === 'bad_request' || s.code === 'missing' || s.code === 'http') legacyOnly = true;   /* old server: use the two-step path below */
      else r = { ok: false, code: s.code, items: [], next: '' };
    }
    if (!r) {
      const M = W.VNMusic; let s = null;
      if (M && M.searchOnline && q) { try { s = await M.searchOnline(q); } catch (_) {} }
      if (s && s.ok) r = { ok: true, items: await onlySongs(s.items.map(shape)), next: '' };
      else r = { ok: false, quota: !!(s && /limit/i.test(s.msg || '')), items: [], next: '' };
    }
    if (r.ok && (r.items.length || !o.page)) memo.set(key, { t: Date.now(), r });
    return r;
  }

  /* ---------- what the person likes (same sources as the normal suggestions) ---------- */
  function histIds() { const h = jget('vn_music_hist', []); return h.filter(t => t && t.id && (t.k === 'y' || /^ym:[\w-]{11}$/.test(t.id) || /^sv:/.test(t.id))).slice(0, 60).map(t => String(t.id).replace(/^ym:/, '')); }   /* v161: songs played as ad-free audio count as heard too; v167: JioSaavn songs too */
  function histArtists() { const c = {}; jget('vn_music_hist', []).forEach(t => { const a = lead(t.artist || t.a || ''); if (a && isPerson(a)) c[a] = (c[a] || 0) + 1; }); return Object.keys(c).sort((a, b) => c[b] - c[a]); }
  function uniq(a) { const s = new Set(); return a.filter(x => { const k = norm(x); if (!k || s.has(k)) return false; s.add(k); return true; }); }
  function taste() {
    let rt = {}, langs = [], genres = [], artists = [], moods = [];
    try { if (W.VNReco && W.VNReco.taste) rt = W.VNReco.taste() || {}; } catch (_) {}
    try { langs = (W.VNTaste && W.VNTaste.langs()) || []; } catch (_) {}
    try { genres = (W.VNTaste && W.VNTaste.genres()) || []; } catch (_) {}
    let setLangs = []; try { setLangs = (W.VNSaavn && W.VNSaavn.homeLangs && W.VNSaavn.homeLangs()) || (W.VNSaavn && W.VNSaavn.getLang && [W.VNSaavn.getLang()]) || []; } catch (_) {}
    langs = uniq((rt.langs || []).concat(langs, setLangs)).filter(Boolean).slice(0, 3);
    genres = uniq((rt.genres || []).concat(genres.map(g => String(g).toLowerCase()))).slice(0, 4);
    artists = uniq((rt.artists || []).concat(histArtists())).filter(isPerson).map(lead).slice(0, 8);
    moods = uniq(rt.moods || []).slice(0, 3);
    return { langs, genres, artists, moods, recent: (rt.recent || []).slice(0, 4) };
  }
  const hourFlavour = h => h < 5 ? 'night melody songs' : h < 11 ? 'morning fresh songs' : h < 17 ? 'hit songs' : h < 22 ? 'evening feel good songs' : 'late night chill songs';

  /* sources = the chips at the top of Scroll music */
  function sources() {
    const t = taste(), L = [{ id: 'foryou', title: 'For you' }];
    if (ytLinked()) L.push({ id: 'yt', title: 'My YouTube' });
    t.langs.forEach(l => L.push({ id: 'lang:' + l, title: cap1(l) + ' hits', lang: l }));
    t.genres.slice(0, 2).forEach(g => L.push({ id: 'genre:' + g, title: cap1(g) + ' mix', genre: g }));
    t.artists.slice(0, 2).forEach(a => L.push({ id: 'artist:' + a, title: 'More like ' + a, artist: a }));
    return L.slice(0, 8);
  }
  const ytLinked = () => { try { return !!(W.VNYouTube && W.VNYouTube.state().linked && ls.get('vn_ytl_songs') !== '0'); } catch (_) { return false; } };

  /* plans = searches to run; each has a weight (how often) and pages on by itself */
  function plansFor(id) {
    const t = taste(), P = [], add = (q, w, tag, lang) => P.push({ q, w, tag, lang: lang || '', used: 0, next: '', dead: false, pages: 0 });
    const code = l => (W.VNLang && W.VNLang.code && W.VNLang.code(l)) || '';
    if (id === 'foryou') {
      t.artists.slice(0, 4).forEach((a, i) => add(a + ' songs', 3 - i * .35, 'More like ' + a));
      t.recent.slice(0, 2).forEach(r => { const a = lead(r && (r.artist || r.a) || ''); if (a && isPerson(a)) add(a + ' songs', 2.2, 'Because you played ' + (r.title || r.t || a)); });
      t.langs.forEach((l, i) => {
        add(l + ' latest songs', 2.2 - i * .3, 'Latest in ' + l, code(l));
        add(l + ' ' + hourFlavour(new Date().getHours()), 1.8 - i * .2, 'Fits this time of day', code(l));
        t.moods.slice(0, 2).forEach(m => add(l + ' ' + norm(m) + ' songs', 1.6 - i * .2, 'In your ' + norm(m) + ' mood', code(l)));
      });
      t.genres.slice(0, 2).forEach((g, i) => add((t.langs[0] || '') + ' ' + (GENRE_Q[g] || g + ' songs'), 1.4 - i * .2, 'Because you like ' + g, code(t.langs[0] || '')));
      if (P.length < 4) { const l0 = t.langs[0] || ''; ['top songs', 'latest hit songs', 'chill songs', 'party songs', 'romantic songs'].forEach((q, i) => add((l0 + ' ' + q).trim(), 1.5 - i * .15, 'Popular', code(l0))); }
    } else if (/^lang:/.test(id)) {
      const l = id.slice(5), c = code(l); LANG_FLAVOURS.forEach((f, i) => add(l + ' ' + f, 2 - i * .12, 'In ' + l, c));
    } else if (/^genre:/.test(id)) {
      const g = id.slice(6), l = t.langs[0] || ''; add((l + ' ' + (GENRE_Q[g] || g + ' songs')).trim(), 2, cap1(g), code(l)); add((l + ' ' + g + ' hit songs').trim(), 1.6, cap1(g), code(l)); add((l + ' new ' + g + ' songs').trim(), 1.4, cap1(g), code(l));
      if (t.langs[1]) add((t.langs[1] + ' ' + (GENRE_Q[g] || g + ' songs')).trim(), 1.2, cap1(g), code(t.langs[1]));
    } else if (/^artist:/.test(id)) {
      const a = id.slice(7); ARTIST_FLAVOURS.forEach((f, i) => add(f === 'best of' ? 'best of ' + a : a + ' ' + f, 2 - i * .2, 'More like ' + a));
      t.artists.filter(x => norm(x) !== norm(a)).slice(0, 2).forEach(x => add(x + ' songs', 1, 'Similar to ' + a));
    }
    return P;
  }

  /* ---------- a scroll session ---------- */
  function session(id) {
    id = id || 'foryou';
    const seen = new Set(histIds()), bad = {}, S = { id, seen, dry: false, last: null, plans: [], ytQ: null, rounds: 0 };
    const allowed = x => { try { return !(W.VNReco && W.VNReco.allowed) || W.VNReco.allowed({ id: x.id, artist: x.artist }); } catch (_) { return true; } };
    const kk = x => { try { return W.VNSaavn && VNSaavn.songKey ? VNSaavn.songKey(x) : ''; } catch (_) { return ''; } };
    const fresh = x => x && !seen.has(x.id) && !(kk(x) && seen.has(kk(x))) && (bad[norm(lead(x.artist))] || 0) < 2 && allowed(x);
    const label = (sources().find(s => s.id === id) || {}).title || 'For you';
    const startPlans = () => { S.plans = plansFor(id === 'yt' ? 'foryou' : id); };
    startPlans();
    async function fromYt() {
      if (!ytLinked() || !W.VNYouTube) return [];
      if (!S.ytQ) { let a = []; try { a = await W.VNYouTube.songs(); } catch (_) {} S.ytQ = (await onlySongs(a.map(x => ({ id: x.id, title: x.title, channel: x.artist, dur: x.dur })))).map(shape); }
      return S.ytQ.filter(fresh);
    }
    /* pick the plans to run now: lowest used/weight first; a plan with no next page is finished */
    const pick = n => S.plans.filter(p => !p.dead).sort((a, b) => (a.used / a.w) - (b.used / b.w)).slice(0, n);
    async function run(p) {
      p.used++; const r = await search(p.q, { lang: p.lang, page: p.next });
      if (r.quota) { S.quota = true; return []; }
      if (!r.ok) { p.fails = (p.fails || 0) + 1; if (p.fails >= 2) p.dead = true; return []; }
      p.next = r.next || ''; if (!p.next) p.dead = true;
      r.items.forEach(x => { x._tag = p.tag; });
      return r.items;
    }
    /* every plan finished: add fresh flavours of the person's languages (and a generic list) so the feed never ends; returns how many were added */
    function widen() {
      const t = taste(), langs = t.langs.length ? t.langs : [''], have = new Set(S.plans.map(p => norm(p.q))); let n = 0;
      langs.forEach(l => LANG_FLAVOURS.forEach(f => { const q = (l + ' ' + f).trim(); if (!have.has(norm(q))) { have.add(norm(q)); S.plans.push({ q, w: 1, tag: l ? 'In ' + l : 'Popular', lang: (W.VNLang && W.VNLang.code && W.VNLang.code(l)) || '', used: 0, next: '', dead: false }); n++; } }));
      return n;
    }
    S.carry = [];
    /* more(n): up to n new, ordered songs. [] with S.dry = true means nothing is left (offline, quota used up, nothing new anywhere) */
    S.more = async function (n) {
      n = n || 8; const out = []; let tries = 0, widened = 0;
      /* "My YouTube": the account's own songs first, then the taste plans, so the feed never ends */
      if (id === 'yt' || (id === 'foryou' && ytLinked() && S.rounds % 3 === 0)) {
        const y = (await fromYt()).slice(0, id === 'yt' ? n : Math.max(2, Math.floor(n / 3)));
        y.forEach(x => { out.push(Object.assign({}, x, { _tag: 'From your YouTube' })); seen.add(x.id); });
      }
      S.rounds++;
      while (out.length < n && tries++ < 5 && !S.quota) {
        let ps = pick(out.length ? 1 : 2);
        if (!ps.length) { if (widened++ < 2 && widen()) ps = pick(2); if (!ps.length) break; }
        const res = await Promise.all(ps.map(run)), seenNow = new Set(), pool = S.carry.concat([].concat.apply([], res)).filter(x => fresh(x) && !seenNow.has(x.id) && !(kk(x) && seenNow.has(kk(x))) && seenNow.add(x.id) && (!kk(x) || seenNow.add(kk(x))));
        const ordered = arrange(pool, out.length ? out[out.length - 1] : S.last, 2), take = ordered.slice(0, Math.max(0, n - out.length)), took = new Set(take.map(x => x.id));
        take.forEach(x => { out.push(x); seen.add(x.id); if (kk(x)) seen.add(kk(x)); });
        S.carry = pool.filter(x => !took.has(x.id)).slice(0, 24);          /* not lost: used by the next call */
      }
      if (out.length) { S.last = out[out.length - 1]; S.dry = false; } else S.dry = true;
      return out;
    };
    S.like = artist => { const a = lead(artist); if (!isPerson(a) || S.plans.some(p => norm(p.q) === norm(a + ' songs'))) return; S.plans.push({ q: a + ' songs', w: 4, tag: 'More like ' + a, lang: '', used: -4, next: '', dead: false }); };
    /* v161: "more like this" / a liked song: YouTube Music's own radio for that song goes to the front of the next batch */
    S.similar = async song => {
      try {
        /* v167: JioSaavn songs get more songs by the same artist from JioSaavn */
        const SV = W.VNSaavn;
        if (song && SV && SV.artistSongs && (song.sid || /^sv:/.test(String(song.id || ''))) && song.artist) {
          const r = await SV.artistSongs(song.artist, { limit: 30 });
          if (r && r.ok && (r.items || []).length) {
            const sid0 = song.sid || String(song.id).replace(/^sv:/, '');
            const items = r.items.filter(t => t && t.sid && t.sid !== sid0 && t.title && okTitle(t.title) && okLen(t.dur || 0)).map(t => ({ id: 'sv:' + t.sid, sid: t.sid, title: decode(t.title), artist: cleanArtist(decode(t.artist || '')), dur: t.dur || 0, cover: t.cover || '' })).filter(x => x.sid !== sid0 && fresh(x));
            if (items.length) { const have = new Set(items.map(x => x.id)); S.carry = items.concat(S.carry.filter(x => !have.has(x.id))).slice(0, 40); S.dry = false; return items.length; }
          }
        }
        const Y = W.VNYTM; if (!song || !Y || !Y.radio || !(Y.meta ? Y.meta() : Y.on())) return 0;
        const r = await Y.radio(song.id, 30); if (!r || !r.ok || !(r.items || []).length) return 0;
        const items = (await onlySongs(r.items.map(t => ({ id: Y.vidOf(t), title: t.title, channel: t.artist, dur: t.dur })))).map(shape).filter(x => x.id !== song.id && fresh(x));
        const have = new Set(items.map(x => x.id)); S.carry = items.concat(S.carry.filter(x => !have.has(x.id))).slice(0, 40); S.dry = false; return items.length;
      } catch (_) { return 0; }
    };
    S.penalize = artist => { const a = norm(lead(artist)); if (a) bad[a] = (bad[a] || 0) + 1; };
    S.label = label;
    return S;
  }

  W.VNScrollQ = { MIN, MAX, session, sources, search, lengths, onlySongs, taste, _t: { isoSecs, okLen, okTitle, arrange, cleanArtist, lead, isPerson, plansFor, shape, decode, resetLegacy: () => { legacyOnly = false; memo.clear(); }, legacy: () => legacyOnly, durMap } };
})();
