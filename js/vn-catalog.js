/* VNmessenger v121 — Official picks (VNCatalog)
   Shelves and playlists built from the song datasets (data/catalog.json, made by tools/build-catalog.py): popularity-ranked, original
   releases only (no remix / cover / karaoke / lofi / slowed / DJ / BGM). Shown on Music > For you and Explore.
   Playing (v124): EVERY entry is fetched by NAME (title + artist search on JioSaavn), never by a stored id: stored ids go stale and a wrong id
   plays the wrong song or nothing. Only an exact, non-remix, same-artist match is played (no match = nothing plays, never a lookalike).
   A stored id is used only as a tie-breaker (a result with the same id is a certain match). YouTube entries are the artists' own channel videos. */
(() => {
  'use strict';
  if (window.VNCatalog) return;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = m => { try { if (typeof toast === 'function') toast(m); } catch (_) {} };
  const M = () => window.VNMusic, S = () => window.VNSaavn;
  const BAD = /\b(?:remix|re-?mix|cover|karaoke|tribute|instrumental|lo-?fi|slowed|reverb|sped|speed up|8d|mashup|mash-up|originally performed|made famous|in the style of|bootleg|nightcore|piano version|orchestral|lullaby|rendition|jukebox|medley|ringtone|bgm|theme music|dj|flip|vip|unplugged|recreated|female version|male version|rap version|mix)\b/i;
  const BAD_ART = /karaoke|tribute|lullab|cover|vox freaks|made famous|piano|orchestra|ringtone|bgm|\bdj\b|8d|nightcore|workout|sleep|meditat|relax/i;
  const norm = t => String(t || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s-\s.*$/, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const initials = s => (String(s).match(/[A-Za-z0-9\u00C0-\uFFFF]/g) || ['♪']).slice(0, 2).join('').toUpperCase();
  /* v125: the CSV is TRAINING data only: its YouTube ids / JioSaavn ids (columns 4-5) are never read, so nothing is played from a stored link. Songs are found by name. */
  const entry = a => ({ t: a[0], a: a[1], y: a[2] || 0, c: a[3] || '', yt: '', sid: '' });

  let DATA = null, loading = null;
  function load() {
    if (DATA) return Promise.resolve(DATA);
    return loading || (loading = fetch('data/catalog.json', { cache: 'force-cache' }).then(r => r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))
      .then(j => { DATA = j && Array.isArray(j.shelves) ? j : null; return DATA; }).catch(() => { loading = null; return null; }));
  }
  const shelfById = id => DATA && (DATA.shelves.find(s => s.id === id) || (DATA.albums || []).find(s => s.id === id));

  /* ---------- official-only matching ---------- */
  const artistsOf = a => String(a || '').split(/,|&| feat\.? | x /i).map(x => x.trim().toLowerCase()).filter(x => x.length > 2);
  function pickOfficial(items, e) {
    const want = norm(e.t), arts = artistsOf(e.a); let best = null, bs = 0;
    (items || []).forEach(c => {
      if (!c || !c.sid) return;
      if (BAD.test(c.title || '') || BAD.test(c.album || '') || BAD_ART.test(c.artist || '')) return;
      const ct = norm(c.title); if (!ct || (ct !== want && !(want.length > 3 && (ct.startsWith(want + ' ') || want.startsWith(ct + ' '))))) return;
      const ca = String(c.artist || '').toLowerCase(), hit = arts.some(a => ca.includes(a) || a.includes(ca.split(',')[0].trim()) || a.split(' ').some(w => w.length > 3 && ca.split(/[^a-z0-9]+/).includes(w)));
      if (arts.length && !hit) return;
      let sc = 10 + (ct === want ? 5 : 0) + (hit ? 5 : 0) + (e.sid && c.sid === e.sid ? 20 : 0);
      if (e.y && c.year && Math.abs(Number(c.year) - e.y) <= 1) sc += 3;
      if (/\bfrom\b/i.test(c.album || '') === /\bfrom\b/i.test(e.t)) sc += 1;
      if (sc > bs) { bs = sc; best = c; }
    });
    return best;
  }
  const cacheKey = e => 'vn_cat_m_' + norm(e.t) + '|' + (artistsOf(e.a)[0] || '');
  /* search text without "(From ...)", "- Remix ..." tails and quotes: "Kesariya (From "Brahmastra")" -> "Kesariya" */
  const qClean = s => String(s || '').replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s-\s.*$/, ' ').replace(/["\u201c\u201d]/g, '').replace(/\s+/g, ' ').trim();
  const queriesOf = e => {
    const t = qClean(e.t) || String(e.t || '').trim(), parts = String(e.a || '').split(/,|&| feat\.? | x /i).map(x => x.trim()).filter(Boolean);
    const q = [t + (parts[0] ? ' ' + parts[0] : ''), parts[1] ? t + ' ' + parts[1] : '', t, String(e.t || '').trim() + (parts[0] ? ' ' + parts[0] : '')];
    return q.filter((x, i) => x && x.length >= 2 && q.indexOf(x) === i).slice(0, 4);
  };
  const slim = t => ({ k: t.k, src: t.src, id: t.id, sid: t.sid, url: '', title: t.title, artist: t.artist, album: t.album, cover: t.cover, dur: t.dur, lang: t.lang, year: t.year, date: t.date, page: t.page, mood: '', explicit: t.explicit, genre: t.genre });
  const inflight = new Map();
  async function toTrack(e) {
    if (!S() || !S().search) return null;
    const ck = cacheKey(e); let hit = null; try { hit = JSON.parse(localStorage.getItem(ck) || 'null'); } catch (_) {}
    if (hit && hit.t && hit.t.sid) return hit.t;
    if (inflight.has(ck)) { const p = await inflight.get(ck); if (p && p._nomatch) e._nomatch = true; return p && p.t; }   // the same song asked twice at once = one search
    const job = (async () => {
      let t = null, answered = false;
      for (const q of queriesOf(e)) {
        const r = await S().search(q, { limit: 15 }); if (r && r.ok) { answered = true; t = pickOfficial(r.items, e); } if (t) break;
      }
      if (t && !t.cover) t.cover = e.c;
      if (t) { try { localStorage.setItem(ck, JSON.stringify({ t: slim(t) })); } catch (_) {} }
      return { t, _nomatch: !t && answered };
    })();
    inflight.set(ck, job);
    try { const r = await job; if (r._nomatch) e._nomatch = true; return r.t; } finally { inflight.delete(ck); }
  }

  /* ---------- playing ---------- */
  const autoOn = () => { const m = M(); return !!m && m.P && m.P.auto !== false && !(m.policy && m.policy.autoplay === false) && m.P.rep === 'off'; };
  let playTok = 0;
  async function playOne(list, i) {
    const m = M(); if (!m) return; const tok = ++playTok; say('Finding the official version…');
    const t = await toTrack(list[i]); if (tok !== playTok) return;
    if (!t) { say('No official version of “' + list[i].t + '” was found.'); return; }
    m.setQueue([t], 0);                         // Autoplay (VNReco) keeps the queue going, like every other shelf
  }
  async function playAll(list, shuffle) {
    const m = M(); if (!m) return; const tok = ++playTok; let L = list.slice(0, 25);
    if (shuffle) for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; }
    say('Building your queue…'); let started = false, next = 0; const got = new Array(L.length).fill(undefined);
    const flush = () => { while (next < L.length && got[next] !== undefined) { const t = got[next++]; if (!t) continue; if (!started) { m.setQueue([t], 0); started = true; } else if (m.addEnd) m.addEnd(t); } };
    let cur = 0;
    const worker = async () => { while (cur < L.length && tok === playTok) { const i = cur++; let t = null; try { t = await toTrack(L[i]); } catch (_) {} got[i] = t || null; flush(); } };
    await Promise.all([worker(), worker(), worker()]);
    if (tok === playTok && !started) say('No official versions were found for this playlist.');
  }

  /* ---------- UI ---------- */
  const art = (e, cls) => `<span class="vnh-art${cls ? ' ' + cls : ''}" style="background:linear-gradient(135deg,hsl(${hue(e.t)},55%,42%),hsl(${(hue(e.t) + 40) % 360},60%,28%))"><em aria-hidden="true">${esc(initials(e.t))}</em>${e.c ? `<img loading="lazy" decoding="async" alt="" referrerpolicy="no-referrer" src="${esc(e.c)}" onerror="this.remove()">` : ''}</span>`;
  const card = (e, sid, i) => `<button class="vnh-card" data-vnc="play" data-s="${esc(sid)}" data-i="${i}">${art(e)}<b>${esc(e.t)}</b><small>${esc(e.a)}</small></button>`;
  const head = (title, sub, sid) => `<div class="vnh-sh"><div class="vnh-sh-t"><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>${sid ? `<div class="vnh-acts"><button class="vnh-link" data-vnc="open" data-s="${esc(sid)}">See all</button></div>` : ''}</div>`;
  const secOf = s => `<section class="vnh-sec" data-vnc-sec="${esc(s.id)}">${head(s.title, s.sub, s.id)}<div class="vnh-shelf">${s.items.slice(0, 14).map((a, i) => card(entry(a), s.id, i)).join('')}</div></section>`;
  const plCard = s => { const cov = s.items.map(a => a[3]).filter((c, i, arr) => c && arr.indexOf(c) === i).slice(0, 4);
    return `<button class="vnh-card vnc-pl" data-vnc="open" data-s="${esc(s.id)}"><span class="vnh-art vnc-collage" style="grid-template-columns:${cov.length > 1 ? '1fr 1fr' : '1fr'};background:linear-gradient(135deg,hsl(${hue(s.id)},55%,40%),hsl(${(hue(s.id) + 50) % 360},60%,26%))">${cov.map(c => `<img loading="lazy" decoding="async" alt="" referrerpolicy="no-referrer" src="${esc(c)}" onerror="this.remove()">`).join('')}<strong>${esc(s.title)}</strong></span><b>${esc(s.title)}</b><small>${esc(s.sub && s.kind === 'album' ? s.sub : s.items.length + ' songs')}</small></button>`; };

  function langs() {
    let l = []; try { l = (window.VNX && VNX.get('musicLangs')) || []; } catch (_) {}
    try { if (S() && S().getLang) l = [S().getLang()].concat(l); } catch (_) {}
    return l.filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 2);
  }
  function forYouIds() {
    const ids = []; langs().forEach(l => { const k = String(l).toLowerCase(); ids.push('top-' + k, 'new-' + k); });
    const h = new Date().getHours(), mood = h < 6 ? 'mood-chill' : h < 11 ? 'mood-happy' : h < 17 ? 'mood-drive' : h < 22 ? 'mood-romance' : 'mood-chill';
    ids.push('yt-2025', mood, 'top-english');
    return ids.filter((x, i) => ids.indexOf(x) === i && shelfById(x)).slice(0, 6);
  }
  function paint() {
    const body = $('vnmBody'); if (!body || !DATA || body.querySelector('#vnhCat')) return;
    if (body.querySelector('#vnhMixSec')) {                                   // For you (online music on)
      const ids = forYouIds(); if (!ids.length) return;
      const host = document.createElement('div'); host.id = 'vnhCat';
      const alb = (DATA.albums || []).filter(a => !langs().length || langs().some(l => String(l).toLowerCase() === String(a.lang).toLowerCase())).slice(0, 12);
      host.innerHTML = `<div class="vnc-tag">Official picks <small>original releases only</small></div>` + ids.map(id => secOf(shelfById(id))).join('') +
        (alb.length ? `<section class="vnh-sec">${head('Film albums', 'Full soundtrack albums, newest first')}<div class="vnh-shelf">${alb.map(plCard).join('')}</div></section>` : '');
      const after = body.querySelector('#vnhSgSec') || body.querySelector('#vnhMixSec'); after.after(host);
    } else if (body.querySelector('#vnmTrend')) {                             // Explore
      const host = document.createElement('section'); host.id = 'vnhCat'; host.className = 'vnh-sec';
      host.innerHTML = head('Official playlists', 'Popular original releases, built from chart data') + `<div class="vnh-shelf">${DATA.shelves.concat(DATA.albums || []).map(plCard).join('')}</div>`;
      const anchor = body.querySelector('#vnhMoods'); (anchor ? anchor.closest('.vnh-sec') : body.firstElementChild).after(host);
    }
  }
  let raf = 0; const kick = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; try { paint(); } catch (_) {} }); };
  function watch() {
    const body = $('vnmBody'); if (!body) return false;
    new MutationObserver(kick).observe(body, { childList: true }); load().then(kick); return true;
  }
  let tries = 0; const poll = () => { if (!watch() && ++tries <= 60) setTimeout(poll, 1000); }; setTimeout(poll, 1000);

  /* ---------- playlist sheet ---------- */
  let sheet = null, backOn = false;
  function close(fromPop) { if (!sheet) return; const s = sheet; sheet = null; s.classList.remove('on'); setTimeout(() => s.remove(), 180); if (backOn && !fromPop) { try { VNBack.pop('catalog'); } catch (_) {} } backOn = false; }
  function open(id) {
    const s = shelfById(id); if (!s) return; close(true);
    const list = s.items.map(entry);
    sheet = document.createElement('div'); sheet.className = 'vnc-sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true');
    sheet.innerHTML = `<div class="vnc-bar"><button class="vnc-x" data-vnc="close" aria-label="Close">✕</button><div><h2>${esc(s.title)}</h2><p>${esc(s.sub || '')} · ${list.length} songs · official releases</p></div></div>` +
      `<div class="vnc-acts"><button class="vnc-btn pri" data-vnc="all" data-s="${esc(id)}" data-sh="0">Play all</button><button class="vnc-btn" data-vnc="all" data-s="${esc(id)}" data-sh="1">Shuffle</button></div>` +
      `<div class="vnc-list">${list.map((e, i) => `<button class="vnc-row" data-vnc="play" data-s="${esc(id)}" data-i="${i}">${art(e)}<span><b>${esc(e.t)}</b><small>${esc(e.a)}${e.y ? ' · ' + e.y : ''}</small></span></button>`).join('')}</div>`;
    document.body.appendChild(sheet); requestAnimationFrame(() => sheet && sheet.classList.add('on'));
    try { VNBack.push('catalog', () => close(true)); backOn = true; } catch (_) { backOn = false; }
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) close(); });
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-vnc]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const a = b.dataset.vnc, s = shelfById(b.dataset.s);
    if (a === 'close') close();
    else if (a === 'open') open(b.dataset.s);
    else if (a === 'play' && s) playOne(s.items.map(entry), +b.dataset.i);
    else if (a === 'all' && s) playAll(s.items.map(entry), b.dataset.sh === '1');
  }, true);

  window.VNCatalog = { load, shelves: () => (DATA ? DATA.shelves : []), open, playAll, playOne, toTrack, _t: { queriesOf, qClean, pickOfficial, norm, artistsOf, BAD, BAD_ART, forYouIds, paint, entry } };
})();
