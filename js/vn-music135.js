/* =========================================================
   VNmessenger v137 / v153 — Music tab, Echo-style.
   • four main tabs (Home · Explore · Scroll · Library); the old eleven tabs stay in the DOM, hidden, so the existing renderers keep working
   • Home (v153): ONLY the Saavn shelves. The YouTube mixes / "YouTube lists" hero was removed.
   • Scroll music: a vertical, swipe-to-next song feed from YouTube (like Reels, but songs). Songs of 2-7 minutes only; the queue comes from
     VNScrollQ (js/vn-scroll-queue.js). Works with touch, mouse wheel, arrow keys and on-screen arrows (PC).
========================================================= */
(function boot135(n) {
  'use strict';
  if (window.VNMusic135) return;
  if (!window.VNMusic) { if ((n || 0) < 80) setTimeout(() => boot135((n || 0) + 1), 400); return; }
  const M = window.VNMusic, D = document, R = D.documentElement;
  const $ = id => D.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pref = (k, d) => { try { const v = window.VNX && VNX.get(k); return v === undefined ? d : v; } catch (_) { return d; } };
  const toast = (m, t) => { try { if (typeof showToast === 'function') showToast(m, t); } catch (_) {} };
  const thumb = (id, q) => 'https://i.ytimg.com/vi/' + id + '/' + (q || 'hqdefault') + '.jpg';
  const LIB = ['songs', 'art', 'alb', 'mov', 'fol', 'lists', 'moods', 'favs', 'hist'];
  const SUBNAME = { songs: 'Songs', art: 'Artists', alb: 'Albums', mov: 'Movies', fol: 'Folders', lists: 'Playlists', moods: 'Moods', favs: 'Favorites', hist: 'Recent' };
  const ICO = {
    share: '<path d="M12 15V3M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7"/>', radio: '<circle cx="12" cy="12" r="2.2"/><path d="M7.8 7.8a6 6 0 000 8.4M16.2 7.8a6 6 0 010 8.4M4.9 4.9a10 10 0 000 14.2M19.1 4.9a10 10 0 010 14.2"/>',
    home: '<path d="M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/>', explore: '<circle cx="12" cy="12" r="9"/><path d="M15.8 8.2l-2 5.6-5.6 2 2-5.6z"/>',
    scroll: '<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M12 8v5M9.7 10.8L12 13l2.3-2.2"/>', lib: '<path d="M4 4v16M9 4v16"/><path d="M14 5l5 1.4-3 14-5-1.4z"/>',
    play: '<path d="M7 4.5v15l13-7.5z" fill="currentColor"/>', up: '<path d="M6 14l6-6 6 6"/>', down: '<path d="M6 10l6 6 6-6"/>', shuffle: '<path d="M3 7h3.5c4 0 5 10 9 10H21M3 17h3.5c1.4 0 2.4-1.2 3.3-2.8M21 7h-5.5c-1.2 0-2.1.8-2.8 2M18 4l3 3-3 3M18 14l3 3-3 3"/>',
    back: '<path d="M15 5l-7 7 7 7"/>', heart: '<path d="M12 20.5s-7.5-4.6-9-9.4C2 8 4 5 7 5c2 0 3.5 1.2 5 3 1.5-1.8 3-3 5-3 3 0 5 3 4 6.1-1.5 4.8-9 9.4-9 9.4z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', next: '<path d="M6 5l9 7-9 7zM18 5v14"/>', more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
    yt: '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10.2 9.2v5.6l4.8-2.8z" fill="currentColor"/>', spark: '<path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9z"/>'
  };
  const svg = (n, s) => '<svg viewBox="0 0 24 24" width="' + (s || 22) + '" height="' + (s || 22) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICO[n] + '</svg>';

  /* ---------- 1. Echo-style navigation ---------- */
  let app = null, nav = null, sub = null;
  function curTab() { const b = app && app.querySelector('#vnmTabs button.on'); return b ? b.dataset.t : ''; }
  function legacy(t) { return app && app.querySelector('#vnmTabs [data-t="' + t + '"]'); }
  function go(t) { if (t === 'scroll') return openScroll(); const b = legacy(t); if (b) b.click(); }
  function buildNav() {
    nav = D.createElement('nav'); nav.id = 'vnm135Nav'; nav.className = 'vnm135-nav'; nav.setAttribute('aria-label', 'Music');
    const tabs = [['sug', 'Home', 'home'], ['explore', 'Explore', 'explore']];
    if (pref('x_scrollMusic', true)) tabs.push(['scroll', 'Scroll', 'scroll']);
    tabs.push(['lib', 'Library', 'lib']);
    nav.innerHTML = tabs.map(([k, n, i]) => '<button type="button" data-k="' + k + '">' + svg(i, 20) + '<span>' + n + '</span></button>').join('');
    sub = D.createElement('div'); sub.id = 'vnm135Sub'; sub.className = 'vnm135-sub'; sub.hidden = true;
    sub.innerHTML = LIB.map(t => '<button type="button" data-t="' + t + '">' + SUBNAME[t] + '</button>').join('');
    const tabsOld = $('vnmTabs'); tabsOld.parentNode.insertBefore(nav, tabsOld); tabsOld.parentNode.insertBefore(sub, tabsOld);
    nav.addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (!b) return; go(b.dataset.k === 'lib' ? (LIB.includes(curTab()) ? curTab() : (lastLib || 'songs')) : b.dataset.k); haptic(); });
    sub.addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (!b) return; lastLib = b.dataset.t; const o = legacy(b.dataset.t); if (o) o.click(); });
    new MutationObserver(syncNav).observe(tabsOld, { attributes: true, subtree: true, attributeFilter: ['class'] });
    syncNav();
  }
  let lastLib = 'songs';
  const haptic = () => { try { if (pref('x_hapticTabs', true)) navigator.vibrate && navigator.vibrate(6); } catch (_) {} };
  function syncNav() {
    if (!nav) return; const t = curTab(), inLib = LIB.includes(t); if (inLib) lastLib = t;
    nav.querySelectorAll('button').forEach(b => { const k = b.dataset.k; b.classList.toggle('on', k === 'lib' ? inLib : k === t); });
    sub.hidden = !inLib;
    sub.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    const on = sub.querySelector('button.on'); if (on && !sub.hidden) { try { on.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (_) {} }
    app.classList.toggle('vnm135-home', t === 'sug');
    const old = $('vnm135Hero'); if (old) old.remove();      /* v153: the YouTube hero is gone; only the Saavn shelves are listed */
  }


  /* ---------- 4. Scroll music (v153 rewrite) ---------- */
  /* One source of truth: the PLAYER. The feed follows what VNMusic plays (a song that ends, fails and is skipped, or is chosen elsewhere moves the feed),
     and scrolling the feed jumps the player to that song by its id. Touch uses native snap scrolling; a mouse wheel, arrow keys and on-screen arrows work on PC. */
  let sc = null;
  const mmss = s => { s = Math.round(+s || 0); return s > 0 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : ''; };
  const UI = () => window.VNMusicUI;
  const isFav = tr => { try { return !!(UI() && UI().isFav && UI().isFav(tr)); } catch (_) { return false; } };
  async function openScroll() {
    if (sc) return;
    if (!window.VNScrollQ) { toast('Scroll music is still loading. Try again in a moment.', 'warning'); return; }
    sc = D.createElement('section'); sc.id = 'vnm135Scroll'; sc.className = 'vnm135-scroll'; sc.setAttribute('role', 'dialog'); sc.setAttribute('aria-label', 'Scroll music');
    sc.innerHTML = '<header class="vnm135-sth"><button type="button" class="vnm135-ib" data-a="close" aria-label="Back">' + svg('back') + '</button><b>Scroll music</b><button type="button" class="vnm135-ib" data-a="info" aria-label="Show song info" aria-pressed="false">' + svg('more', 20) + '</button><div class="vnm135-chips" id="vnm135Src"></div></header><div class="vnm135-feed" id="vnm135Feed" tabindex="0"></div><div class="vnm135-pager" aria-label="Previous and next song"><button type="button" data-a="prev" aria-label="Previous song">' + svg('up', 24) + '</button><button type="button" data-a="step" aria-label="Next song">' + svg('down', 24) + '</button></div><div class="vnm135-hint">Swipe up for the next song</div>';
    D.body.appendChild(sc); sc.classList.toggle('hide-info', pref('x_scrollInfo', false) !== true); if (pref('x_scrollVideo', true)) R.classList.add('vnm135-vid'); try { if (window.VNBack) VNBack.push('music-scroll', closeScroll); } catch (_) {}
    const SQ = window.VNScrollQ, feed = $('vnm135Feed'), chips = $('vnm135Src'), sources = SQ.sources();
    let warm = null, Q = SQ.session(sources[0].id), srcId = sources[0].id, all = [], active = -1, loading = false, gen = 0, started = false, progTo = 0, lastWheel = 0, lastStep = 0, wheelUsed = false, tailMode = '';
    const prevRep = M.P && M.P.rep;
    chips.innerHTML = sources.map((l, i) => '<button type="button" data-s="' + esc(l.id) + '" class="' + (i ? '' : 'on') + '">' + esc(l.title) + '</button>').join('');

    /* --- cards: created empty, filled only near the one you are on (keeps long sessions light) --- */
    const tk = x => x.sid ? { k: 'a', src: 'saavn', id: x.id || ('sv:' + x.sid), sid: x.sid, url: '', title: x.title || '', artist: x.artist || '', cover: x.cover || '', dur: x.dur || 0, mood: '' } : M.ytTrack(x.id, x.title, x.artist);   /* v167: JioSaavn cards play as plain audio */
    const cardHtml = (x, i) => { const cov = (x.cover || thumb(x.id)).replace(/["'()\\ ]/g, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')); return '<div class="vnm135-sbg" style="background-image:url(' + cov + ')"></div><div class="vnm135-sc"><img alt="" src="' + cov + '" loading="' + (i < 3 ? 'eager' : 'lazy') + '"><i class="vnm135-eq"><u></u><u></u><u></u><u></u></i></div><div class="vnm135-st"><b>' + esc(x.title) + '</b><small>' + esc(x.artist) + (x.dur ? ' · ' + mmss(x.dur) : '') + '</small></div><div class="vnm135-rail"><button type="button" data-a="fav" class="' + (isFav(tk(x)) ? 'on' : '') + '" aria-label="Favourite">' + svg('heart', 26) + '<span>Like</span></button><button type="button" data-a="more" aria-label="More like this">' + svg('radio', 26) + '<span>More</span></button><button type="button" data-a="share" aria-label="Share">' + svg('share', 26) + '<span>Share</span></button><button type="button" data-a="q" aria-label="Add to queue">' + svg('plus', 26) + '<span>Queue</span></button><button type="button" data-a="next" aria-label="Next song">' + svg('next', 26) + '<span>Next</span></button></div><div class="vnm135-bar"><i></i></div>'; };
    const cardEl = i => feed.querySelector('.vnm135-song[data-i="' + i + '"]');
    function fillAround(i) {
      for (let k = 0; k < all.length; k++) {
        const el = cardEl(k); if (!el) continue; const near = Math.abs(k - i) <= 4;
        if (near && !el.dataset.f) { el.innerHTML = cardHtml(all[k], k); el.dataset.f = '1'; }
        else if (!near && el.dataset.f && Math.abs(k - i) > 8) { el.innerHTML = ''; delete el.dataset.f; }
      }
    }
    const mark = i => { feed.querySelectorAll('.vnm135-song').forEach(n => n.classList.toggle('on', +n.dataset.i === i)); const f = sc && sc.querySelector('.vnm135-hint'); if (f && i > 0) f.remove(); };

    /* --- the player's queue: every song in the feed is also in the queue, so playback goes on with the screen off --- */
    const yid = t => (t && (t._ytId || (t.k === 'y' ? t.id : (t.src === 'saavn' && t.id ? t.id : '')))) || '';          /* v161: a song swapped to ad-free audio keeps its YouTube id in _ytId; v167: JioSaavn songs match by their sv: id */
    const qIndex = id => { try { return M.E.q.findIndex(t => yid(t) === id); } catch (_) { return -1; } };
    function trimQueue() {
      try { const curQ = M.E.ord[M.E.pos]; for (let k = 0; k < Math.max(0, active - 6); k++) { const qi = qIndex(all[k].id); if (qi >= 0 && qi !== curQ) { M.removeQ(qi); break; } } } catch (_) {}   /* drops one song already played */
    }
    function queueAdd(items) {
      try { items.forEach(x => { if (qIndex(x.id) >= 0) return; if (M.E.q.length >= (M.maxQueue || 120) - 2) { trimQueue(); if (M.E.q.length >= (M.maxQueue || 120) - 2) return; } if (!M.E.q.length) M.setQueue([tk(x)], 0); else M.addEnd(tk(x)); }); } catch (_) {}
    }
    function playId(x) {
      try { const c = M.cur(); if (c && yid(c) === x.id) { if (!(M.playing && M.playing())) M.play(); return; } let qi = qIndex(x.id); if (qi < 0) { queueAdd([x]); qi = qIndex(x.id); } if (qi >= 0) M.jump(qi); } catch (_) {}
    }

    /* --- loading more songs --- */
    function tailEl() { return feed.querySelector('.vnm135-tail'); }
    function paintTail(mode) {
      tailMode = mode; let t = tailEl();
      if (!mode) { if (t) t.remove(); return; }
      if (!t) { t = D.createElement('article'); t.className = 'vnm135-song vnm135-tail'; feed.appendChild(t); }
      const msg = mode === 'loading' ? 'Finding more songs…' : mode === 'empty' ? 'Couldn’t load songs. Check your connection, then try again.' : 'No more new songs found right now.';
      t.innerHTML = '<div class="vnm135-tailin">' + (mode === 'loading' ? '<i class="vnm135-spin"></i>' : '') + '<p>' + esc(msg) + '</p>' + (mode === 'loading' ? '' : '<button type="button" class="vnm-btn" data-a="retry">Try again</button>') + '</div>';
    }
    function addSongs(items) {
      const have = new Set(all.map(x => x.id)); items = items.filter(x => !have.has(x.id)); if (!items.length) return 0;
      const t = tailEl(); const from = all.length; all = all.concat(items);
      const html = items.map((x, j) => '<article class="vnm135-song" data-i="' + (from + j) + '"></article>').join('');
      if (t) t.insertAdjacentHTML('beforebegin', html); else feed.insertAdjacentHTML('beforeend', html);
      fillAround(Math.max(active, 0)); queueAdd(items); return items.length;
    }
    async function load(replace, pre) {
      if (!sc || (!replace && loading)) return;
      const my = replace ? ++gen : gen, q = Q; loading = true; paintTail('loading');
      let items = []; try { items = await (pre || q.more(replace ? 8 : 6)); } catch (_) { items = []; }
      if (!sc || my !== gen) return;                      /* a newer load (another chip) owns the screen now */
      loading = false;
      if (replace) { all = []; active = -1; feed.innerHTML = ''; tailMode = ''; }
      if (items.length) {
        if (replace) { try { M.setQueue(items.map(tk), 0); } catch (_) {} }
        addSongs(items); paintTail('');
        if (replace) { feed.scrollTop = 0; setActive(0, true); }
        else if (active >= all.length - 3 && !q.dry) load(false);
      } else paintTail(all.length ? 'end' : 'empty');
    }
    const ahead = () => { if (!loading && !Q.dry && all.length - active <= 4 && active >= 0) load(false); };

    /* --- which song is on screen --- */
    function setActive(i, fromPlayer) {
      if (i < 0 || i >= all.length || i === active) return;
      const prev = all[active]; let listened = 99; try { listened = M.time(); } catch (_) {}
      if (!fromPlayer && prev && prev.id !== all[i].id && listened < 8) Q.penalize(prev.artist);     /* skipped within 8 s: fewer songs by that artist */
      active = i; mark(i); fillAround(i); ahead();
      if (!fromPlayer) playId(all[i]);
    }
    function goTo(i, smooth) {
      if (i < 0) return; if (i >= all.length) { if (!loading) load(false); return; }
      const top = i * feed.clientHeight; progTo = Date.now() + 700;
      try { feed.scrollTo({ top, behavior: smooth && Math.abs(i - active) === 1 ? 'smooth' : 'instant' }); } catch (_) { feed.scrollTop = top; }
      setActive(i, false);
    }
    const step = d => goTo(Math.max(0, active + d), true);
    /* the feed follows the player (song ended, failed and was skipped, picked in the mini player …) */
    function onTrack() {
      if (!sc || !started) return; const c = M.cur(); if (!c || !yid(c)) return;
      const i = all.findIndex(x => x.id === yid(c)); if (i < 0 || i === active) return;
      const top = i * feed.clientHeight; progTo = Date.now() + 700;
      try { feed.scrollTo({ top, behavior: Math.abs(i - active) === 1 ? 'smooth' : 'instant' }); } catch (_) { feed.scrollTop = top; }
      setActive(i, true);
    }
    try { M.on('track', onTrack); } catch (_) {}
    /* a manual scroll (touch snap, scrollbar) settles on a card: that card becomes the song */
    let settleT = 0;
    const settle = () => { if (!sc || !all.length || Date.now() < progTo) return; const i = Math.round(feed.scrollTop / Math.max(1, feed.clientHeight)); if (i >= all.length) { if (!loading && tailMode !== 'end') load(false); return; } if (i !== active) setActive(i, false); };
    feed.addEventListener('scroll', () => { clearTimeout(settleT); settleT = setTimeout(settle, 110); }, { passive: true });
    feed.addEventListener('scrollend', () => { clearTimeout(settleT); settle(); });
    /* PC: one wheel gesture = one song (the browser's own snap jumps several songs on a fast wheel) */
    feed.addEventListener('wheel', e => {
      if (Math.abs(e.deltaY) < 4 || e.ctrlKey) return; e.preventDefault();
      const t = performance.now(), gap = t - lastWheel; lastWheel = t; if (gap > 130) wheelUsed = false;
      if (wheelUsed || t - lastStep < 420) return; wheelUsed = true; lastStep = t; step(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });
    const onKey = e => {
      if (!sc || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return; const tg = e.target; if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return;
      const k = e.key;
      if (k === 'ArrowDown' || k === 'PageDown' || k === 'j') { e.preventDefault(); step(1); }
      else if (k === 'ArrowUp' || k === 'PageUp' || k === 'k') { e.preventDefault(); step(-1); }
      else if (k === ' ' || k === 'Spacebar') { if (tg && tg.tagName === 'BUTTON') return; e.preventDefault(); try { M.toggle(); } catch (_) {} }
      else if (k === 'Escape') { e.preventDefault(); closeScroll(); }
    };
    D.addEventListener('keydown', onKey);

    /* --- progress bar (a few times a second, not every frame; skipped while the page is hidden) --- */
    const tick = () => { if (!sc) return; if (!D.hidden) { const on = feed.querySelector('.vnm135-song.on .vnm135-bar i'); if (on) { try { const d = M.dur(), t = M.time(); on.style.transform = 'scaleX(' + (d ? Math.min(1, t / d) : 0) + ')'; } catch (_) {} } sc.classList.toggle('playing', !!(M.playing && M.playing())); { const cc = M.cur(); const yv = !!(cc && cc.k === 'y'); sc.classList.toggle('yv', yv); R.classList.toggle('vnm135-yv', yv); }   /* v162: the cover only gives way to the video when a YouTube video is really playing (audio songs showed a black screen) */ } sc._tick = setTimeout(tick, 250); };
    sc._tick = setTimeout(tick, 250);
    /* "Auto next" off = repeat this song instead of moving on */
    try { if (M.P && pref('x_scrollAutoNext', true) === false) M.P.rep = 'one'; } catch (_) {}

    sc.addEventListener('click', e => {
      const a = e.target.closest('[data-a]'), s = e.target.closest('.vnm135-song'), c = e.target.closest('#vnm135Src button');
      if (c) {
        if (c.dataset.s === srcId) return; chips.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === c)); srcId = c.dataset.s; Q = SQ.session(srcId); try { c.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (_) {} if (started) load(true); else warm = Q.more(8).catch(() => []); return;
      }
      if (a && a.dataset.a === 'close') return closeScroll();
      if (a && a.dataset.a === 'info') { const hide = !sc.classList.contains('hide-info'); sc.classList.toggle('hide-info', hide); a.setAttribute('aria-pressed', String(!hide)); try { VNX.set('x_scrollInfo', !hide); } catch (_) {} return; }
      if (a && a.dataset.a === 'start') { const st = sc.querySelector('.vnm135-start'); if (st) st.remove(); started = true; load(true, warm); return; }
      if (a && a.dataset.a === 'retry') { Q.dry = false; Q.quota = false; if (all.length) load(false); else load(true); return; }
      if (a && a.dataset.a === 'step') return step(1);
      if (a && a.dataset.a === 'prev') return step(-1);
      if (!s || s.classList.contains('vnm135-tail')) return; const i = +s.dataset.i, x = all[i]; if (!x) return;
      if (a && a.dataset.a === 'fav') { try { const on = UI().toggleFav(tk(x)); a.classList.toggle('on', !!on); if (on) { Q.like(x.artist); Q.similar && Q.similar(x); } toast(on ? 'Added to Favorites' : 'Removed from Favorites'); } catch (_) {} return; }
      if (a && a.dataset.a === 'share') { try { UI().shareSong(tk(x)); } catch (_) { toast('Sharing isn’t ready yet', 'warning'); } return; }
      if (a && a.dataset.a === 'more') { Q.like(x.artist); toast('Finding more like this…'); (Q.similar ? Q.similar(x) : Promise.resolve(0)).then(n => { toast(n ? n + ' similar songs lined up' : 'More songs by this artist are coming', n ? '' : undefined); if (n && all.length) { tailMode = tailMode === 'end' ? '' : tailMode; } }); return; }
      if (a && a.dataset.a === 'q') { try { const had = qIndex(x.id) >= 0; if (had) toast('Already in your queue'); else { M.addEnd(tk(x)); toast('Added to queue'); } } catch (_) {} return; }
      if (a && a.dataset.a === 'next') return step(1);
      /* tap the card = play / pause */
      try { if (i === active && M.cur()) M.toggle(); else goTo(i, true); } catch (_) {}
    });
    sc._stop = () => {
      clearTimeout(sc._tick); clearTimeout(settleT); D.removeEventListener('keydown', onKey); try { M.off('track', onTrack); } catch (_) {}
      try { if (M.P && prevRep !== undefined) M.P.rep = prevRep; } catch (_) {}
    };
    /* a scroll SESSION starts when you press Start (that tap also lets the browser play sound). The first songs are fetched while this card is shown. */
    warm = Q.more(8).catch(() => []);
    const st = D.createElement('div'); st.className = 'vnm135-start';
    st.innerHTML = '<div class="vnm135-startc"><i class="vnm135-ic">' + svg('scroll', 30) + '</i><h2>Scroll music</h2><p>Songs of 2 to 7 minutes, picked for you from your languages, artists and listening.</p><button type="button" class="vnm-btn" data-a="start">Start scroll session</button><small>Swipe up, scroll the wheel or press the arrow keys for the next song. Song info is hidden; tap the dots at the top to show it.</small></div>';
    sc.appendChild(st);
  }
  function closeScroll() { if (!sc) return; try { sc._stop(); } catch (_) {} sc.remove(); sc = null; R.classList.remove('vnm135-vid', 'vnm135-yv'); try { if (window.VNBack) VNBack.pop('music-scroll'); } catch (_) {} syncNav(); }

  /* ---------- 5. own mood for the music tab (separate from the app mood) ---------- */
  function paintMusicMood() { R.setAttribute('data-x-music-mood', String(pref('x_musicMoodSource', 'song'))); }
  function watchOpen() { const a = $('vnmApp'); if (!a) return; const f = () => { if (a.hidden) R.removeAttribute('data-vnm-open'); else R.setAttribute('data-vnm-open', '1'); }; new MutationObserver(f).observe(a, { attributes: true, attributeFilter: ['hidden'] }); f(); }

  /* ---------- boot: the music app is built the first time it opens ---------- */
  function init() {
    app = $('vnmApp'); if (!app || app.dataset.v135) return false; app.dataset.v135 = '1';
    buildNav(); watchOpen(); paintMusicMood(); R.setAttribute('data-vnm135', '1');
    try { if (window.VNX && VNX.onChange) VNX.onChange(k => { if (/^x_(musicMoodSource)$/.test(k)) paintMusicMood(); if (/^x_(scrollMusic)$/.test(k)) { nav && nav.remove(); sub && sub.remove(); buildNav(); } }); } catch (_) {}
    return true;
  }
  if (!init()) { const mo = new MutationObserver(() => { if (init()) mo.disconnect(); }); mo.observe(D.body, { childList: true }); }
  window.VNMusic135 = { openScroll, closeScroll, version: 153 };
})(0);
