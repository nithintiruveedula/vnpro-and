/* =========================================================
   VNmessenger v29 — Music UI
   One search bar (text = search, link = play) · Songs / Playlists / Moods · Now playing with mood ambience
   · draggable mini player. Light on purpose: delegated events, chunked lists, 30 fps ambience that stops when hidden.
========================================================= */
(function () {
  'use strict';
  if (window.VNMusicUI || !window.VNMusic) return;
  const M = window.VNMusic, $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, t) => { try { typeof showToast === 'function' && showToast(m, t); } catch (_) {} };
  const dlgConfirm = (title, message, confirmText, danger) => (window.VNUI && VNUI.confirm) ? VNUI.confirm({ title, message, confirmText, danger }) : Promise.resolve(false);
  const dlgPrompt = (title, value, confirmText) => (window.VNUI && VNUI.prompt) ? VNUI.prompt({ title, value, confirmText, placeholder: 'Name' }) : Promise.resolve(null);
  const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const ICON = {
    film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    sort: '<path d="M3 6h18M6 12h12M10 18h4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', play: '<path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.4-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6z" fill="currentColor" stroke="none"/>', pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.3" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1.3" fill="currentColor" stroke="none"/>',
    next: '<path d="M6 6.6v10.8a.8.8 0 0 0 1.25.66l7.9-5.4a.8.8 0 0 0 0-1.32l-7.9-5.4A.8.8 0 0 0 6 6.6z" fill="currentColor" stroke="none"/><rect x="16.6" y="5.6" width="2.4" height="12.8" rx="1.1" fill="currentColor" stroke="none"/>', prev: '<path d="M18 6.6v10.8a.8.8 0 0 1-1.25.66l-7.9-5.4a.8.8 0 0 1 0-1.32l7.9-5.4A.8.8 0 0 1 18 6.6z" fill="currentColor" stroke="none"/><rect x="5" y="5.6" width="2.4" height="12.8" rx="1.1" fill="currentColor" stroke="none"/>',
    shuffle: '<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.8-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/><path d="m18 14 4 4-4 4"/>', repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
    down: '<path d="M6 9l6 6 6-6"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', queue: '<path d="M21 15V6"/><circle cx="18.5" cy="17.5" r="2.5"/><path d="M12 12H3M16 6H3M12 18H3"/>', folder: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
    refresh: '<path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7"/>', music: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>', moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>', heart: '<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/>', download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/>'
  };
  ICON.palette = '<circle cx="13.5" cy="6.5" r=".6"/><circle cx="17.5" cy="10.5" r=".6"/><circle cx="8.5" cy="7.5" r=".6"/><circle cx="6.5" cy="12.5" r=".6"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.5-.7 1.5-1.5 0-.4-.15-.77-.4-1.04-.23-.28-.37-.64-.37-1.03 0-.83.67-1.5 1.5-1.5H16c3.3 0 6-2.7 6-6 0-5-4.5-9-10-9z"/>';
  const ic = n => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

  /* ---------- mood scenes ---------- */
  const SC = {
    Chill: { e: '🌊', bg: ['#0b1b2e', '#134e5e'], c: ['#7dd3fc', '#5eead4', '#a5b4fc'], n: 14, sp: .12, shape: 'glow', wave: true },
    Happy: { e: '☀️', bg: ['#3b1d0e', '#8a3a4d'], c: ['#fde047', '#fb923c', '#f472b6'], n: 28, sp: .45, shape: 'spark', rays: true },
    Energetic: { e: '⚡', bg: ['#1c0707', '#7f1d1d'], c: ['#f97316', '#ef4444', '#facc15'], n: 26, sp: .9, shape: 'ring', flash: true },
    Party: { e: '🎉', bg: ['#12012b', '#4a044e'], c: ['#e879f9', '#22d3ee', '#a3e635'], n: 30, sp: .8, shape: 'confetti', rings: true, flash: true },
    Sad: { e: '🌧️', bg: ['#0a1020', '#1e293b'], c: ['#94a3b8', '#60a5fa', '#64748b'], n: 55, sp: .8, shape: 'rain' },
    Romantic: { e: '💗', bg: ['#2a0a1a', '#7f1d4d'], c: ['#fb7185', '#f9a8d4', '#fecdd3'], n: 20, sp: .3, shape: 'heart' },
    Focus: { e: '🎯', bg: ['#06140f', '#0f3d33'], c: ['#34d399', '#6ee7b7', '#a7f3d0'], n: 5, sp: .1, shape: 'ripple' },
    Devotional: { e: '🪔', bg: ['#2b1503', '#78350f'], c: ['#fbbf24', '#f59e0b', '#fde68a'], n: 28, sp: .22, shape: 'ember' },
    Workout: { e: '💪', bg: ['#1a0a02', '#7c2d12'], c: ['#fb923c', '#f97316', '#fde047'], n: 30, sp: 1, shape: 'ring', flash: true },
    Sleep: { e: '😴', bg: ['#050816', '#1e1b4b'], c: ['#a5b4fc', '#c4b5fd', '#e0e7ff'], n: 30, sp: .05, shape: 'star' },
    Nostalgic: { e: '📻', bg: ['#2a1a08', '#6b4423'], c: ['#fcd34d', '#d6a96b', '#fde68a'], n: 14, sp: .15, shape: 'note' },
    'Road Trip': { e: '🚗', bg: ['#0b1a2a', '#9a3412'], c: ['#38bdf8', '#fb923c', '#fde047'], n: 18, sp: .6, shape: 'road' },
    Morning: { e: '🌅', bg: ['#3a1c0a', '#b45309'], c: ['#fde68a', '#fdba74', '#fecaca'], n: 16, sp: .2, shape: 'glow', rays: true },
    Heartbreak: { e: '💔', bg: ['#1c0a14', '#4c1d3a'], c: ['#f472b6', '#c084fc', '#94a3b8'], n: 40, sp: .5, shape: 'rain' },
    Peaceful: { e: '🌿', bg: ['#07150d', '#14532d'], c: ['#86efac', '#6ee7b7', '#d9f99d'], n: 14, sp: .08, shape: 'leaf', wave: true },
    Gaming: { e: '🎮', bg: ['#0a0620', '#312e81'], c: ['#22d3ee', '#a78bfa', '#f472b6'], n: 28, sp: .85, shape: 'pixel', rings: true, flash: true },
    Dreamy: { e: '💫', bg: ['#15112d', '#433875'], c: ['#c4b5fd', '#f0abfc', '#93c5fd'], n: 18, sp: .12, shape: 'glow', wave: true },
    'Rainy Day': { e: '🌦️', bg: ['#101a2b', '#334155'], c: ['#93c5fd', '#cbd5e1', '#7dd3fc'], n: 46, sp: .35, shape: 'rain' },
    Confidence: { e: '🔥', bg: ['#260c08', '#7c2d12'], c: ['#fb923c', '#facc15', '#fda4af'], n: 24, sp: .72, shape: 'ring', flash: true },
    Dance: { e: '🪩', bg: ['#170b33', '#5b216f'], c: ['#e879f9', '#22d3ee', '#fde047'], n: 28, sp: .82, shape: 'confetti', rings: true },
    Meditation: { e: '🧘', bg: ['#071c20', '#155e63'], c: ['#99f6e4', '#a7f3d0', '#c4b5fd'], n: 10, sp: .06, shape: 'ripple', wave: true },
    Jazz: { e: '🎷', bg: ['#1c1208', '#654321'], c: ['#fbbf24', '#fcd34d', '#fda4af'], n: 12, sp: .16, shape: 'note' },
    Classical: { e: '🎻', bg: ['#101a32', '#37305f'], c: ['#c4b5fd', '#fde68a', '#bfdbfe'], n: 12, sp: .09, shape: 'glow' },
    Indie: { e: '🎸', bg: ['#10241e', '#31594a'], c: ['#86efac', '#fda4af', '#fde68a'], n: 18, sp: .24, shape: 'spark' },
    Acoustic: { e: '🪕', bg: ['#24170d', '#795333'], c: ['#fcd34d', '#fdba74', '#d9f99d'], n: 13, sp: .13, shape: 'note' },
    Festival: { e: '🎊', bg: ['#2a0b3d', '#7c2d70'], c: ['#f0abfc', '#fde047', '#67e8f9'], n: 32, sp: .7, shape: 'confetti', rings: true },
    Nature: { e: '🌳', bg: ['#061b12', '#166534'], c: ['#86efac', '#bef264', '#a7f3d0'], n: 16, sp: .08, shape: 'leaf', wave: true },
    Folk: { e: '🪘', bg: ['#2a1607', '#854d0e'], c: ['#fbbf24', '#fb923c', '#fda4af'], n: 18, sp: .25, shape: 'ember' }
  };
  const scene = m => SC[m] || SC.Chill;

  /* ---------- state ---------- */
  const lsj = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } };
  const lss = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const tkey = t => (t.k || 'l') + ':' + (t.id || t.url || '');
  const isY = t => !!t && (t.src === 'ytm' || /^yt~[\w-]{11}$/.test(String(t.sid || '')));       // v155: YouTube Music song (js/vn-ytm.js)
  const isOnline = t => !!t && (t.src === 'saavn' || isY(t));
  const slim = t => isY(t) ? { k: 'a', src: 'ytm', id: t.id, sid: t.sid, title: t.title || '', artist: t.artist || '', album: t.album || '', cover: t.cover || '', dur: t.dur, page: t.page || '', lang: t.lang || '', mood: '' } : t.src === 'saavn' ? { k: 'a', src: 'saavn', id: t.id, sid: t.sid, title: t.title || '', artist: t.artist || '', album: t.album || '', cover: t.cover || '', dur: t.dur, page: t.page || '', lang: t.lang || '', mood: '' } : ({ k: t.k, id: t.id, url: t.url, title: t.title || '', artist: t.artist || '', mood: t.mood || '', dur: t.dur });
  /* live tracks for local songs (so moods stay current); songs removed from the library drop out */
  const revive = L => L.map(t => (t.k === 'l' ? (M.libGet(t.id) ? M.trackOfRec(M.libGet(t.id)) : null) : t)).filter(Boolean);
  const favs = () => revive(lsj('vn_music_fav', []));
  const hist = () => revive(lsj('vn_music_hist', []));
  const isFav = t => !!t && lsj('vn_music_fav', []).some(x => tkey(x) === tkey(t));
  function toggleFav(t) {
    if (!t) return false; let L = lsj('vn_music_fav', []); const k = tkey(t), had = L.some(x => tkey(x) === k);
    L = had ? L.filter(x => tkey(x) !== k) : [slim(t)].concat(L).slice(0, 500); lss('vn_music_fav', L); try { window.VNReco && VNReco.record(had ? 'unlike' : 'like', t); } catch (_) {} return !had;
  }
  function recordHist() {
    const c = M.cur(); if (!c || !c.title) return; let h = lsj('vn_music_hist', []);
    if (h[0] && tkey(h[0]) === tkey(c) && h[0].title === c.title) return;
    h = [slim(c)].concat(h.filter(x => tkey(x) !== tkey(c))).slice(0, 60); lss('vn_music_hist', h);
  }
  const SORTS = [['default', 'Folder order'], ['az', 'Title A–Z'], ['artist', 'Artist A–Z'], ['new', 'Newest first'], ['long', 'Longest first'], ['short', 'Shortest first']];
  const V = { plQ: '', plRes: null, plTok: 0, sort: lsj('vn_music_sort', 'default'), tab: 'sug', exploreFresh: false, saavn: null, sTok: 0, aiTok: 0, mixTok: 0, nrTok: 0, seed: 1, home: null, moodsAll: false, ai: null, plId: null, mood: 'All', q: '', online: null, limit: 80, open: false, np: false, floatOff: false, navBeforeMusic: null, exfresh: null, exTok: 0 };
  let app, body, qInp, mini, np, flt, ytSlotRaf = 0;

  /* ---------- build ---------- */
  function build() {
    if (app) return;
    app = document.createElement('div'); app.id = 'vnmApp'; app.className = 'vnm-app'; app.hidden = true; app.setAttribute('role', 'dialog'); app.setAttribute('aria-label', 'Music player');
    app.innerHTML = `
      <header class="vnm-top"><button class="vnm-ic" data-a="close" aria-label="Minimise player">${ic('down')}</button>
        <form class="vnm-sf" id="vnmSF" autocomplete="off"><span class="vnm-sf-i">${ic('search')}</span><input id="vnmQ" type="search" enterkeyhint="search" inputmode="search" placeholder="Search songs" aria-label="Search songs or paste a link" maxlength="300"><button class="vnm-go" id="vnmGo" type="submit">Go</button></form><button class="vnm-ic" data-a="menu" aria-label="Music options" aria-haspopup="menu">${ic('more')}</button></header>
      <nav class="vnm-tabs" id="vnmTabs" role="tablist" aria-label="Music sections"><button data-t="sug">For you</button><button data-t="explore">Explore</button><button data-t="songs" class="on">Songs</button><button data-t="art">Artists</button><button data-t="alb">Albums</button><button data-t="mov">Movies</button><button data-t="fol">Folders</button><button data-t="lists">Playlists</button><button data-t="moods">Moods</button><button data-t="favs">Favorites</button><button data-t="hist">Recent</button></nav>
      <main class="vnm-body" id="vnmBody"></main>
      <button class="vnm-minibar" id="vnmMini" data-a="np" hidden aria-label="Open now playing"><span class="vnm-mb-art"></span><span class="vnm-mb-eq"><u></u><u></u><u></u></span><span class="vnm-mb-t"><b></b><small></small></span><span class="vnm-ic vnm-mb-pv" data-a="prev" role="button" aria-label="Previous song">${ic('prev')}</span><span class="vnm-ic vnm-mb-pp" data-a="pp" role="button" aria-label="Play or pause"></span><span class="vnm-ic vnm-mb-nx" data-a="next" role="button" aria-label="Next song">${ic('next')}</span></button>
      <input type="file" id="vnmFile" accept="audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac" multiple hidden>
      <section class="vnm-np" id="vnmNP" hidden>
        <div class="vnm-cbg" id="vnmCbg" aria-hidden="true"></div><div class="vnm-bg" id="vnmBgA"></div><div class="vnm-bg" id="vnmBgB"></div><canvas id="vnmCv" aria-hidden="true"></canvas>
        <header class="vnm-np-top"><button class="vnm-ic" data-a="npclose" aria-label="Back">${ic('down')}</button><div class="vnm-np-h"><small>Now playing</small><span class="vnm-np-src" id="vnmSrc"></span></div><button class="vnm-ic" data-a="theme" id="vnmThemeBtn" aria-label="Change player theme" aria-haspopup="dialog">${ic('palette')}</button><button class="vnm-ic" data-a="npmore" aria-label="More options" aria-haspopup="menu">${ic('more')}</button></header>
        <div class="vnm-art" id="vnmArt"><img id="vnmCover" alt="" hidden><div class="vnm-art-fb" id="vnmArtFb"></div><button class="vnm-slot" id="vnmSlot" data-a="pp" aria-label="Tap to start playing" hidden></button></div>
        <div class="vnm-tt"><b id="vnmT"></b><small id="vnmA"></small></div>
        <div class="vnm-seek"><span id="vnmC">0:00</span><input type="range" id="vnmS" min="0" max="1000" value="0" aria-label="Seek"><span id="vnmD">0:00</span></div>
        <div class="vnm-ctl"><button class="vnm-ic" data-a="shuf" id="vnmShuf" aria-label="Shuffle">${ic('shuffle')}</button><button class="vnm-ic big" data-a="prev" aria-label="Previous">${ic('prev')}</button><button class="vnm-pp" data-a="pp" id="vnmPP" aria-label="Play or pause"></button><button class="vnm-ic big" data-a="next" aria-label="Next">${ic('next')}</button><button class="vnm-ic" data-a="rep" id="vnmRep" aria-label="Repeat"></button></div>
        <div class="vnm-acts"><button class="vnm-ic" data-a="fav" id="vnmFav" aria-label="Favorite"></button><button class="vnm-ic" data-a="queue" aria-label="Queue">${ic('queue')}</button><button class="vnm-ic" data-a="popts" aria-label="Play options: repeat, shuffle, refetch">${ic('more')}</button><button class="vnm-ic" data-a="save" id="vnmSave" aria-label="Download" hidden>${ic('download')}</button></div>
        <div class="vnm-opt" id="vnmMore" hidden><button data-a="rate" id="vnmRate"></button><button data-a="bass" id="vnmBass"></button><button data-a="spatial" id="vnmSpatial"></button><button data-a="sleep" id="vnmSleep"></button><button data-a="auto" id="vnmAuto"></button><button data-a="once" id="vnmOnce"></button><button data-a="look" id="vnmLook"></button><button data-a="pmode" id="vnmPmode"></button><button data-a="mood" id="vnmMoodChip"></button>
          <label class="vnm-vol"><span id="vnmVolL"></span><input type="range" id="vnmVol" min="0" max="300" step="5" aria-label="Volume"></label></div>
        <p class="vnm-hint" id="vnmHint"></p>
      </section>`;
    document.body.appendChild(app);
    body = $('vnmBody'); qInp = $('vnmQ'); mini = $('vnmMini'); np = $('vnmNP');
    flt = document.createElement('div'); flt.id = 'vnmFloat'; flt.className = 'vnm-float'; flt.hidden = true;
    flt.innerHTML = `<div class="vnm-fl-art" data-a="open"><span class="vnm-fl-e"></span></div><div class="vnm-fl-t" data-a="open"><b></b><small></small></div><button class="vnm-ic vnm-fl-pv" data-a="prev" aria-label="Previous song">${ic('prev')}</button><button class="vnm-ic vnm-fl-pp" data-a="pp" aria-label="Play or pause"></button><button class="vnm-ic vnm-fl-nx" data-a="next" aria-label="Next song">${ic('next')}</button><button class="vnm-ic sm" data-a="fclose" aria-label="Stop and hide">${ic('close')}</button><i class="vnm-fl-bar"></i>`;
    document.body.appendChild(flt);
    wire(); initDrag(); applyVol(); applyPlayerMode(); watchChat(); if (window.VN34) VN34.on(applyPlayerMode);
  }

  /* ---------- events ---------- */
  function wire() {
    app.addEventListener('click', onClick); flt.addEventListener('click', onClick);
    body.addEventListener('input', e => { if (e.target.id === 'vnmPlQ') onPlType(e.target.value); });
    $('vnmSF').addEventListener('submit', e => { e.preventDefault(); go(); });
    qInp.addEventListener('input', onType);
    body.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'vnmAiIn') { e.preventDefault(); aiGo(); } });
    qInp.addEventListener('focus', () => { try { M.warmSearch(); } catch (_) {} }, { once: true });   // v38: wakes the search server while you are still typing
    ['library', 'meta'].forEach(n => M.on(n, () => { fTick++; }));        // must be registered before the render listeners below
    try { iconTabs(); } catch (_) {}
    $('vnmTabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; V.grpKey = null; V.tab = b.dataset.t; try { b.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (_) {} V.plId = null; V.q = ''; qInp.value = ''; V.online = null; setTabs(); render(); });
    $('vnmFile').addEventListener('change', async e => { const f = [...e.target.files]; e.target.value = ''; if (!f.length) return; busy('Adding songs…'); const r = await M.addFiles(f); busy(''); toast((r.added ? 'Added ' + r.added + ' song' + (r.added > 1 ? 's' : '') : 'Nothing new to add') + (r.dupes ? ' · ' + r.dupes + ' duplicate' + (r.dupes > 1 ? 's' : '') + ' skipped' : '')); });
    const sk = $('vnmS'); let drag = false;
    sk.addEventListener('pointerdown', () => { drag = true; }); sk.addEventListener('input', () => { $('vnmC').textContent = fmt(sk.value / 1000 * M.dur()); });
    sk.addEventListener('change', () => { drag = false; M.seek(sk.value / 1000 * M.dur()); }); sk.addEventListener('pointerup', () => { drag = false; });
    V.seeking = () => drag;
    $('vnmVol').addEventListener('input', e => M.setVol(+e.target.value));
    /* v149: songs list paging. One rAF-throttled check per scroll burst, the next page is loaded 600px BEFORE the end (no stop at the bottom), and a list that is
       shorter than the screen (big PC window, few rows) keeps loading pages until it fills - before, it never scrolled at all and "Scroll for more…" stayed forever. */
    let moreRaf = 0;
    const nearEnd = () => body.scrollTop + body.clientHeight > body.scrollHeight - 600;
    V.loadMore = () => { moreRaf = 0; if (V.tab !== 'songs' || V.q || !V.open) return; if (V.limit >= songsFiltered().length) return; V.limit += 60; renderSongsList(true); };
    body.addEventListener('scroll', () => { if (moreRaf || V.tab !== 'songs' || V.q) return; if (nearEnd()) moreRaf = requestAnimationFrame(V.loadMore); }, { passive: true });
    window.addEventListener('resize', () => { if (V.np && V.open) { size(); if (Amb.sc) setScene(M.curMood()); } });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopAmb(); else if (V.np && V.open) startAmb(); });
    window.addEventListener('resize', () => { clampFloat(); placeYt(); });
    ['state', 'track', 'queue', 'meta', 'cover'].forEach(n => M.on(n, refreshNow));
    M.on('track', noteInterest);
    ['track', 'meta'].forEach(n => M.on(n, () => { recordHist(); if (V.open && V.tab === 'hist' && !V.q) render(); }));
    M.on('tap', () => { const c = M.cur(); if (c && c.k === 'y' && M.E.needTap && V.open && !V.np) showNP(); refreshNow(); });   // autoplay was blocked: open Now playing so one tap on ▶ starts it
    np.addEventListener('scroll', placeYt, { passive: true });
    M.on('library', () => { if (V.open && (V.tab === 'songs' || V.tab === 'moods') && !V.q) render(); });
    M.on('playlists', () => { if (V.open && V.tab === 'lists') render(); });
    M.on('classify', () => { if (V.open && V.tab === 'songs') paintStatus(); });
    /* coming back after 30+ minutes away starts a new home session (new seed, songs shown lately pushed down) */
    document.addEventListener('visibilitychange', () => { if (document.hidden) { V.hiddenAt = Date.now(); return; } if (V.open && V.tab === 'sug' && !V.q && !V.col && V.hiddenAt && Date.now() - V.hiddenAt > 30 * 60e3) { V.home = null; render(); } });
  }
  function onType() {
    const t = qInp.value; V.q = t.trim(); V.online = null; V.saavn = null; V.sAlb = null; V.sPl = null; V.sTok++; clearTimeout(V.st); clearTimeout(V.yt); $('vnmGo').textContent = M.looksLikeLink(t) ? 'Play' : 'Go';
    if (V.q && !M.looksLikeLink(t)) { clearTimeout(V.dt); V.dt = setTimeout(render, 120); if (V.q.length >= 2) V.st = setTimeout(() => saavnSearch(V.q), 450);
      /* v137: YouTube results appear as you type (cached 6 h, so the quota only pays for new words) - Settings > Music > Search YouTube automatically */
      let yta = true; try { yta = !window.VNX || VNX.get('x_ytSearchAuto') !== false; } catch (_) {}
      if (yta && V.q.length >= 3) V.yt = setTimeout(async () => { const q = V.q; if (!q) return; V.online = { loading: true }; render(); const r = await M.searchOnline(q); if (V.q === q) { V.online = r; render(); } }, 1100); } else { clearTimeout(V.dt); render(); }
  }
  /* v59: JioSaavn songs come first (no quota, so they search while you type); YouTube follows when you press Go */
  async function saavnSearch(q) {
    if (!window.VNSaavn || !q || q.length < 2) return; const tok = ++V.sTok; V.saavn = { loading: true }; V.sAlb = { loading: true }; V.sPl = { loading: true }; if (V.q === q) render();
    const fin = (key, r) => { if (tok !== V.sTok || V.q !== q) return; V[key] = r.aborted ? null : r.ok ? { ok: true, items: r.items } : { ok: false, msg: r.msg }; render(); };
    VNSaavn.searchAlbums(q, { limit: 12 }).then(r => fin('sAlb', r), () => fin('sAlb', { ok: false, msg: 'Not available right now.' }));
    VNSaavn.searchPlaylists(q, { limit: 12 }).then(r => fin('sPl', r), () => fin('sPl', { ok: false, msg: 'Not available right now.' }));
    const r = await VNSaavn.search(q, { limit: 20 }); fin('saavn', r);
  }
  async function go() {
    const t = qInp.value.trim(); if (!t) return; qInp.blur();
    if (M.looksLikeLink(t)) {
      busy('Reading link…'); const r = await M.resolveLink(t); busy('');
      if (r.err) return toast(r.err, 'warning');
      M.setQueue(r.tracks, 0); qInp.value = ''; V.q = ''; $('vnmGo').textContent = 'Go'; render(); toast(r.tracks.length > 1 ? 'Playing ' + r.tracks.length + ' songs' : 'Playing'); openVideo(); return;
    }
    V.online = { loading: true }; if (!V.saavn || !V.saavn.ok) saavnSearch(t); else render();
    const r = await M.searchOnline(t); if (qInp.value.trim() !== t) return; V.online = r; render();
  }
  function busy(msg) { let b = $('vnmBusy'); if (!msg) { b && b.remove(); return; } if (!b) { b = document.createElement('div'); b.id = 'vnmBusy'; b.className = 'vnm-busy'; app.appendChild(b); } b.textContent = msg; }

  /* v78: a tap plays ONE song; Autoplay (VNReco) fills the rest of the queue. With Autoplay off the whole list is queued as before. */
  function playOne(L, i) {
    const t = L && L[i]; if (!t) return;
    const auto = M.P.auto !== false && !(M.policy && M.policy.autoplay === false) && M.P.rep === 'off';
    if (auto) M.setQueue([t], 0); else M.setQueue(L, i);
  }
  function onClick(e) {
    const go = e.target.closest('[data-t-go]'); if (go) { V.tab = go.dataset.tGo; V.grpKey = null; V.q = ''; try { qInp.value = ''; } catch (_) {} render(); return; }
    const a = e.target.closest('[data-a]');
    if (!a) { const row = e.target.closest('[data-row],[data-oi],[data-si],[data-ci]'); if (row) rowTap(row); return; }
    const act = a.dataset.a;
    if (colAction(act, a, e)) return;
    switch (act) {
      case 'close': hideApp(); break;
      case 'open': showApp(); if (M.cur()) showNP(); break;
      case 'np': if (M.cur()) showNP(); break;
      case 'npclose': hideNP(); break;
      case 'pp': e.stopPropagation(); M.toggle(); break;
      case 'prev': M.prev(); break; case 'next': M.next(false); break;
      case 'shuf': M.setShuffle(); break; case 'rep': M.cycleRepeat(); break;
      case 'spatial': spatialSheet(); break;
      case 'rate': { const r = [1, 1.25, 1.5, 1.75, 2, .5, .75]; M.setRate(r[(r.indexOf(M.P.rate) + 1) % r.length]); break; }
      case 'auto': { const on = M.setAutoplay(); toast(on ? 'Autoplay on — similar songs keep playing when the queue ends' : 'Autoplay off — music stops when the queue ends'); break; }
      case 'once': { const on = M.toggleStopAfter(); toast(on ? 'Will stop after this song' : 'Will keep playing'); break; }
      case 'bass': M.setBass(M.P.bass >= 12 ? 0 : M.P.bass + 4); break;
      case 'eq': { const labels = { flat: 'Flat', bass: 'Bass', vocal: 'Vocal', treble: 'Treble', acoustic: 'Acoustic' }; sheet('Equaliser', [['Flat', 'flat'], ['Bass', 'bass'], ['Vocal', 'vocal'], ['Treble', 'treble'], ['Acoustic', 'acoustic']].map(x => [x[0] + (M.P.eq === x[1] ? ' ✓' : ''), () => { M.setEq(x[1]); toast(labels[x[1]] + ' equaliser selected. It applies to local audio files.'); }])); break; }
      case 'sleep': { const o = [0, 5, 10, 15, 30, 45, 60, 90]; const left = M.E.sleepAt ? Math.round((M.E.sleepAt - Date.now()) / 60000) : 0; const cur = left ? (o.find(x => x >= left) || 90) : 0; M.setSleep(o[(o.indexOf(cur) + 1) % o.length]); break; }
      case 'fclose': M.stop(); flt.hidden = true; dockInChat(); break;
      case 'mood': moodSheet(M.cur()); break;
      case 'queue': queueSheet(); break;
      case 'popts': playOptions(); break;
      case 'npmore': npMenu(); break;
      case 'refresh': doRefresh(); break; case 'folder': doFolder(); break; case 'add': $('vnmFile').click(); break;
      case 'classify': M.cls().run ? M.stopClassify() : M.classifyAll(false, true); break;
      case 'aisort': M.classifyAll(true, true); break;
      case 'aioff': M.aiRevoke(); toast('AI sorting is off. Moods will be estimated on this device.'); paintStatus(); break;
      case 'save': saveCurrent(); break;
      case 'look': case 'theme': themeSheet(); break;
      case 'pmode': { const ds = (window.VN34 && VN34.get('dockStyle')) || 'bar'; sheet('Music bar style', [['Movable — drag it anywhere' + (isStatic() ? '' : ' ✓'), () => { window.VN34 && VN34.set('player', 'move'); toast('Music bar is movable'); }], ['Static — docked above the menu' + (isStatic() ? ' ✓' : ''), () => { window.VN34 && VN34.set('player', 'static'); toast('Music bar is docked'); }]
      ].concat([['bar', 'Bar'], ['compact', 'Compact line'], ['pill', 'Pill'], ['cover', 'Cover art'], ['aurora', 'Aurora glow'], ['neon', 'Neon'], ['sunset', 'Sunset'], ['vinyl', 'Vinyl record'], ['glass', 'Frosted glass']].map(([k, n]) => ['Look: ' + n + (ds === k ? ' ✓' : ''), () => { window.VN34 && VN34.set('dockStyle', k); toast('Dock style: ' + n); }]))); break; }
      case 'fav': { const c = M.cur(); if (c) { const on = toggleFav(c); toast(on ? 'Added to Favorites' : 'Removed from Favorites'); paintNP(); if (V.open && V.tab === 'favs') render(); } break; }
      case 'menu': {
        const run = x => { const b = document.createElement('button'); b.dataset.a = x; b.hidden = true; app.appendChild(b); b.click(); b.remove(); };
        const items = [['Listening stats & story', () => window.VNStats && VNStats.open()], ['Sort songs', () => run('sort')], ['Music bar style', () => run('pmode')], ['Refresh library', () => run('refresh')]];
        { const cur = M.cur(); if (cur && songOnline(cur)) items.unshift(['Share current song in chat…', () => shareSheet(cur, 'chat')], ['Mention current song to a person…', () => shareSheet(cur, 'mention')]); }
        if (M.caps.folder) items.push(['Choose folder', () => run('folder')]);
        items.push(['Add songs', () => run('add')], [M.cls().run ? 'Stop sorting by mood' : 'Sort by mood', () => run('classify')]);
        if (M.ai && M.ai().on) items.push(['Turn off AI mood sorting', () => run('aioff')]); else items.push(['Sort by mood with AI', () => run('aisort')]);
        sheet('Music options', items); break;
      }
      case 'sort': sheet('Sort songs', SORTS.map(s => [s[1] + (V.sort === s[0] ? ' ✓' : ''), () => { V.sort = s[0]; lss('vn_music_sort', V.sort); V.limit = 80; render(); }])); break;
      case 'playall': { const L = songsFiltered().map(M.trackOfRec); if (L.length) { M.setQueue(L, 0, { shuffle: false }); openVideo(); } break; }
      case 'shufall': { const L = songsFiltered().map(M.trackOfRec); if (L.length) { M.setQueue(L, 0, { shuffle: true }); openVideo(); } break; }
      case 'playlist': { const L = a.dataset.s === 'favs' ? favs() : hist(); if (L.length) { M.setQueue(L, 0, { shuffle: a.dataset.sh === '1' }); openVideo(); } break; }
      case 'clrhist': dlgConfirm('Clear recently played?', 'This only clears the list.', 'Clear').then(ok => { if (ok) { lss('vn_music_hist', []); render(); } }); break;
      case 'mnow': playMood(a.dataset.m); break;
      case 'msurprise': { const have = M.MOODS.filter(m => songsAll().some(r => r.mood === m)); if (have.length) playMood(have[Math.floor(Math.random() * have.length)]); else toast('Add songs and sort them by mood first', 'warning'); break; }
      case 'mixplay': { const mm = a.dataset.m, L = songsAll().filter(r => r.mood === mm).map(M.trackOfRec); if (L.length) { M.setQueue(L, 0, { shuffle: true }); openVideo(); try { if (window.VNFx && localStorage.getItem('vn43_fx_follow') !== '0' && !localStorage.getItem('vn43_fx_pick')) VNFx.play(VNFx.forMusic(mm)); } catch (_) {} } break; }
      case 'mchip': V.mood = a.dataset.m; V.limit = 80; render(); break;
      case 'mplay': playMood(a.dataset.m); break;
      case 'newpl': dlgPrompt('New playlist', '', 'Create').then(n => { if (n) { const p = M.pl.create(n); V.plId = p.id; V.tab = 'lists'; render(); } }); break;
      case 'plopen': V.plId = a.dataset.id; V.plQ = ''; V.plRes = null; V.plTok++; render(); break;
      case 'plback': V.plId = null; V.plQ = ''; V.plRes = null; V.plTok++; render(); break;
      case 'pladdone': { const t = V.plRes && V.plRes.items && V.plRes.items[+a.dataset.i]; if (t && V.plId) { const r = M.pl.add(V.plId, t); toast(r === 'dup' ? 'Already in this playlist' : 'Added “' + (t.title || 'song') + '”', r === 'dup' ? 'warning' : 'success'); } break; }
      case 'grpopen': V.grpKey = a.dataset.k; render(); body.scrollTop = 0; break;
      case 'grpback': V.grpKey = null; render(); break;
      case 'grpplay': if ((V.grpList || []).length) { M.setQueue(V.grpList, 0, { shuffle: a.dataset.sh === '1' }); openVideo(); } break;
      case 'sugart': V.tab = 'art'; V.grpKind = 'art'; V.grpKey = a.dataset.k || a.dataset.name; render(); break;
      case 'sugplay': { const L = a.dataset.src === 'h' ? V.sugH : V.sugN; if (L && L.length) { playOne(L, +a.dataset.i); openVideo(); } break; }
      case 'plplay': { const t = M.pl.tracks(a.dataset.id); if (t.length) M.setQueue(t, 0, { shuffle: false }); else toast('This playlist is empty'); break; }
      case 'plshuf': { const t = M.pl.tracks(a.dataset.id); if (t.length) M.setQueue(t, 0, { shuffle: true }); else toast('This playlist is empty'); break; }
      case 'plren': { const p = M.pl.get(a.dataset.id); if (p) dlgPrompt('Rename playlist', p.name, 'Rename').then(n => { if (n) M.pl.rename(p.id, n); }); break; }
      case 'pldel': dlgConfirm('Delete this playlist?', 'Your songs stay in your library.', 'Delete', true).then(ok => { if (ok) { M.pl.remove(a.dataset.id); V.plId = null; render(); } }); break;
      case 'more': e.stopPropagation(); rowMenu(a.closest('[data-row]')); break;
      case 'oplay': { const L = V.online.items; playOne(L.map(x => M.ytTrack(x.id, x.title, x.channel)), +a.dataset.i); openVideo(); break; }
      case 'oadd': { const x = V.online.items[+a.dataset.i]; M.addEnd(M.ytTrack(x.id, x.title, x.channel)); toast('Added to queue'); break; }
      case 'rchip': qInp.value = a.dataset.q; onType(); go(); break;
      case 'splay': { const L = (V.saavn && V.saavn.items) || []; if (L.length) playOne(L, +a.dataset.i); break; }
      case 'sadd': { const t = V.saavn && V.saavn.items && V.saavn.items[+a.dataset.i]; if (t) { M.addEnd(t); toast('Added to queue'); } break; }
      case 'sdl': { const t = V.saavn && V.saavn.items && V.saavn.items[+a.dataset.i]; if (t) { e.stopPropagation(); a.classList.add('busy'); dl(t).finally(() => a.classList.remove('busy')); } break; }
      case 'smore': { const t = V.saavn && V.saavn.items && V.saavn.items[+a.dataset.i]; if (t) e.stopPropagation(), saavnMenu(t); break; }
      case 'sretry': saavnSearch(V.q); break;
      case 'ytgo': go(); break;
      case 'slang': VNSaavn.setLang(a.dataset.l); try { localStorage.setItem('vn_music_lang_pick', '1'); } catch (_) {} V.home = null; V.mixTok++; V.varL = null; V.exfresh = null; V.hm = {}; render(); break;
      case 'homerefresh': refreshMusicHome(); break;
      case 'exrefresh': refreshExplore(); break;
    }
  }

  /* ---------- lists ---------- */
  const moodColor = m => scene(m).c[0];
  const songsAll = () => M.lib();
  let FC = null, fTick = 0, lastCurKey = null;         // v38: sorted/filtered list is computed once per change, not on every scroll step
  const curKey = () => { const c = M.cur(); return c ? c.k + '|' + (c.id || c.url) : ''; };
  function songsFiltered() {
    const k = V.sort + '|' + V.mood + '|' + fTick; if (FC && FC.k === k) return FC.v;
    const v = computeFiltered(); FC = { k, v }; return v;
  }
  function computeFiltered() {
    let L = songsAll(); if (V.mood !== 'All') L = L.filter(r => r.mood === V.mood);
    const nm = r => (r.title || r.name || '').toLowerCase(), ar = r => (r.artist || '').toLowerCase();
    if (V.sort === 'az') L = L.slice().sort((a, b) => nm(a).localeCompare(nm(b)));
    else if (V.sort === 'artist') L = L.slice().sort((a, b) => ar(a).localeCompare(ar(b)) || nm(a).localeCompare(nm(b)));
    else if (V.sort === 'new') L = L.slice().sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
    else if (V.sort === 'long') L = L.slice().sort((a, b) => (b.dur || 0) - (a.dur || 0));
    else if (V.sort === 'short') L = L.slice().sort((a, b) => (a.dur || 0) - (b.dur || 0));
    return L;
  }
  function rowHtml(tr, idx, extra) {
    const m = tr.mood || '', sc = m ? scene(m) : null;
    return `<div class="vnm-row${isCur(tr) ? ' cur' : ''}" data-row="${idx}" data-src="${extra || ''}"><div class="vnm-cov${!sc && tr.k !== 'y' ? ' gc' : ''}" style="--c:${sc ? sc.c[0] : '#64748b'};${tint(tr.title || tr.artist || '')}">${tr.k === 'y' ? `<img loading="lazy" decoding="async" alt="" src="https://i.ytimg.com/vi/${esc(tr.id)}/default.jpg">` : tr.cover ? `<img loading="lazy" decoding="async" alt="" src="${esc(tr.cover)}" onerror="this.style.visibility='hidden'">` : sc ? sc.e : esc(initials(tr.title || '♪'))}</div><div class="vnm-rt"><b>${esc(tr.title || (tr.k === 'y' ? 'Loading title…' : 'Song'))}</b><small>${esc([tr.artist, m, tr.dur ? fmt(tr.dur) : ''].filter(Boolean).join(' · '))}</small></div><span class="vnm-pl" aria-hidden="true">${ic('play')}</span><button class="vnm-ic sm" data-a="more" aria-label="More">${ic('more')}</button></div>`;
  }
  const isCur = tr => { const c = M.cur(); return c && c.k === tr.k && (c.id || c.url) === (tr.id || tr.url); };
  function setTabs() { $('vnmTabs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === V.tab && !V.q)); }
  /* plan75 N2: a playlist/group/album page and an active search are Back steps of their own; Back closes them before Music itself */
  function syncLayers() {
    try {
      if (!VNBack.has('music')) return;   // Music is closed: no layers
      const page = !!(V.plId || V.grpKey != null || V.col), search = !!(V.q && V.q.length);
      if (search && !VNBack.has('music-search')) VNBack.push('music-search', () => { V.q = ''; V.saavn = null; V.sAlb = null; V.sPl = null; try { $('vnmQ').value = ''; } catch (_) {} try { $('vnmGo').textContent = 'Go'; } catch (_) {} render(); });
      if (!search && VNBack.has('music-search')) VNBack.pop('music-search');
      if (page && !VNBack.has('music-page')) VNBack.push('music-page', () => { V.plId = null; V.grpKey = null; V.col = null; render(); });
      if (!page && VNBack.has('music-page')) VNBack.pop('music-page');
    } catch (_) {}
  }
  function render() { try { return render0(); } finally { syncLayers(); } }
  function render0() {
    if (!body) return; setTabs();
    if (V.col && V.colTab !== V.tab) V.col = null;
    if (V.col) return renderCol();
    if (V.q) return renderSearch();
    if (V.tab === 'songs') renderSongs(); else if (V.tab === 'sug') renderSuggested(); else if (V.tab === 'explore') { renderExplore(!!V.exploreFresh); V.exploreFresh = false; } else if (V.tab === 'art' || V.tab === 'alb' || V.tab === 'mov' || V.tab === 'fol') renderGroups(V.tab); else if (V.tab === 'lists') renderLists(); else if (V.tab === 'favs') renderSaved('favs'); else if (V.tab === 'hist') renderSaved('hist'); else renderMoods();
    renderChips();
  }

  /* ---------- v42: Suggested / Artists / Albums / Folders ---------- */
  const hue = str => { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360; return h; };
  const tint = str => `--h:${hue(str)}`;
  const initials = str => (str.replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || '♪').toUpperCase();
  const dirOf = r => { const p = r.path || ''; const i = p.lastIndexOf('/'); return i > 0 ? p.slice(0, i).split('/').pop() : 'Added songs'; };
  const movieOf = r => {
    const explicit = (r.movie || '').trim(); if (explicit) return explicit;
    /* Only infer from an album when its tags clearly identify a soundtrack / film score. */
    const album = (r.album || '').trim();
    if (album && /\b(?:soundtrack|original motion picture|motion picture soundtrack|film score|movie score|ost)\b/i.test(album)) return album;
    /* Folder names often hold the movie title when tags are incomplete. */
    const folder = dirOf(r).trim(); return folder && folder !== 'Added songs' && !/^(music|songs|audio|downloads?)$/i.test(folder) ? folder : '';
  };
  const KEYF = { art: r => (r.artist || '').trim() || 'Unknown artist', alb: r => (r.album || '').trim() || 'Unknown album', mov: movieOf, fol: r => dirOf(r) };
  function groupsOf(kind) {
    const m = new Map(); songsAll().forEach(r => { const k = KEYF[kind](r); if (kind === 'mov' && !k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, rows]) => ({ k, rows, dur: rows.reduce((t, r) => t + (r.dur || 0), 0), sub: kind === 'alb' ? (rows[0].artist || '') : kind === 'mov' ? (rows[0].album || '') : '' }));
  }
  const gcover = (kind, g) => kind === 'fol' ? `<div class="vnm-gc fol">${ic('folder')}</div>` : `<div class="vnm-gc ${kind}" style="${tint(g.k)}"><span>${esc(initials(g.k))}</span></div>`;
  function renderGroups(kind) {
    const all = songsAll(), G = groupsOf(kind), title = { art: 'artists', alb: 'albums', mov: 'movies', fol: 'folders' }[kind];
    if (!all.length) { body.innerHTML = `<div class="vnm-empty"><div class="vnm-big">${ic('music')}</div><h3>No songs yet</h3><p>Add songs from the Songs tab to see your ${title} here.</p></div>`; return; }
    if (kind === 'mov' && !G.length) { body.innerHTML = `<div class="vnm-empty"><div class="vnm-big">${ic('film')}</div><h3>No movie names found</h3><p>Movies are grouped from soundtrack album tags, a Movie tag, or the containing folder name. Add tags or organize soundtrack files by movie to classify them here.</p></div>`; return; }
    if (V.grpKey != null && V.grpKind === kind) {
      const g = G.find(x => x.k === V.grpKey); if (!g) { V.grpKey = null; return renderGroups(kind); }
      V.grpList = g.rows.slice().sort((a, b) => (a.title || a.name || '').localeCompare(b.title || b.name || '')).map(M.trackOfRec);
      body.innerHTML = `<div class="vnm-gh"><button class="vnm-ic" data-a="grpback" aria-label="Back">${ic('down')}</button></div>
        <div class="vnm-gd">${gcover(kind, g).replace('vnm-gc', 'vnm-gc big')}<b>${esc(g.k)}</b><small>${g.rows.length} song${g.rows.length === 1 ? '' : 's'}${g.dur ? ' · ' + fmt(g.dur) + ' mins' : ''}</small>
        <div class="vnm-btnrow"><button class="vnm-btn" data-a="grpplay" data-sh="1">${ic('shuffle')} Shuffle</button><button class="vnm-btn ghost" data-a="grpplay" data-sh="0">${ic('play')} Play</button></div></div>
        <div class="vnm-sec">Songs</div><div class="vnm-list">${V.grpList.map((t, i) => rowHtml(t, i, 'grp')).join('')}</div>`;
      return;
    }
    V.grpKey = null; V.grpKind = kind;
    const head = `<div class="vnm-lh"><b>${G.length} ${title}</b></div>`;
    if (kind === 'alb' || kind === 'mov') body.innerHTML = head + `<div class="vnm-grid">${G.map(g => `<button class="vnm-card" data-a="grpopen" data-k="${esc(g.k)}">${gcover(kind, g)}<b>${esc(g.k)}</b><small>${esc(g.sub || '')}${g.sub ? ' · ' : ''}${g.rows.length} song${g.rows.length === 1 ? '' : 's'}</small></button>`).join('')}</div>`;
    else body.innerHTML = head + `<div class="vnm-list">${G.map(g => `<div class="vnm-row" role="button" tabindex="0" data-a="grpopen" data-k="${esc(g.k)}">${gcover(kind, g)}<div class="vnm-rt"><b>${esc(g.k)}</b><small>${g.rows.length} song${g.rows.length === 1 ? '' : 's'}${g.dur ? ' · ' + fmt(g.dur) + ' mins' : ''}</small></div><span class="vnm-chev">${ic('next')}</span></div>`).join('')}</div>`;
  }
  /* =========================================================
     v89: Music home. "For you" is personal, "Explore" is discovery; both are built from the same
     shelf components (vnh-*) so the two tabs look and behave like one app.
     · Taste     = VNReco: plays, finished songs, skips, likes, time of day, 3-week half-life. Stays on this device.
     · Mixes     = VNReco.recipes() / loadMix(): Daily Mix 1-3, Discover, time of day, Because you played…, Throwback.
     · Freshness = every time Music opens (or Refresh is tapped) a new session starts. Songs shown during the last
                   days are pushed down and a random seed re-orders near-equal songs, so reopening shows different
                   songs without extra network calls. Mixes are only re-fetched when their cache is older than 2 h.
  ========================================================= */
  const SEEN_KEY = 'vn_mh_seen_v1', MIX_MAXAGE = 2 * 3600e3;
  const seenMap = (() => { const m = lsj(SEEN_KEY, {}); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; })();
  function markSeen(list) {
    const t = Date.now(); (list || []).forEach(x => { if (x && x.id) { seenMap[x.id] = t; const k = skey(x); if (k) seenMap['k:' + k] = t; } });
    const ks = Object.keys(seenMap); if (ks.length > 600) ks.sort((a, b) => seenMap[a] - seenMap[b]).slice(0, ks.length - 480).forEach(k => delete seenMap[k]);
    lss(SEEN_KEY, seenMap);
  }
  const skey = x => { try { return window.VNSaavn && VNSaavn.songKey ? VNSaavn.songKey(x) : ''; } catch (_) { return ''; } };
  const novelty = (id, t) => { const at = seenMap[id] || (t && skey(t) ? seenMap['k:' + skey(t)] : 0); if (!at) return .8; const h = (Date.now() - at) / 36e5; return h < 6 ? -8 : h < 24 ? -5 : h < 72 ? -2 : 0; };
  const jitter = id => { let h = (V.seed | 0) || 1; const s = String(id); for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return ((h >>> 0) % 1000) / 1000 - .5; };
  /* taste fit (VNReco.score) + "not shown lately" + this session's seed, then one-artist-at-a-time variety (VNReco.arrange) */
  function rankFeed(list, n, o) {
    o = o || {}; const R = window.VNReco, seen = new Set(); let pool = [];
    (list || []).forEach(t => { if (!t || !t.id || seen.has(t.id)) return; const sk = skey(t); if (sk && seen.has(sk)) return; seen.add(t.id); if (sk) seen.add(sk); if (R && R.allowed && !R.allowed(t)) return; pool.push(t); });
    try { if (window.VNSaavn && VNSaavn.visible) pool = VNSaavn.visible(pool); } catch (_) {}
    pool.forEach(t => {
      let s = 0; try { s = R && R.score ? R.score(t, { jitter: 0, discover: !!o.discover, fresh: .8 }) : 0; } catch (_) {}
      t._s = s + novelty(t.id, t) * (o.noveltyW == null ? 1 : o.noveltyW) + jitter(t.id) * 3;
    });
    let out = []; try { out = R && R.arrange ? R.arrange(pool, { n, cap: o.cap || 2 }) : []; } catch (_) {}
    if (!out.length) out = pool.slice().sort((a, b) => b._s - a._s).slice(0, n);
    return out;
  }
  function homeSession(renew) {
    if (!V.home || renew) { V.seed = 1 + Math.floor(Math.random() * 2147483646); V.home = { at: Date.now(), mixes: null, pick: null, nr: null, force: !!renew }; V.mixTok++; V.nrTok++; }
    return V.home;
  }
  const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 21 ? 'Good evening' : 'Good night'; };
  function tasteLine() {
    let t = null; try { t = window.VNReco && VNReco.taste ? VNReco.taste() : null; } catch (_) {}
    if (!t || !(t.n >= 3)) return 'Play a few songs and your mixes will tune to your taste.';
    const bits = [].concat((t.langs || []).slice(0, 1), (t.moods || []).slice(0, 1), (t.artists || []).slice(0, 2)).filter(Boolean);
    return bits.length ? 'Tuned to ' + bits.join(' · ') : 'Tuned to what you play';
  }
  function artistNames() {
    let names = []; try { names = ((window.VNReco && VNReco.taste && VNReco.taste().artists) || []).slice(0, 12); } catch (_) {}
    if (names.length < 6) groupsOf('art').filter(g => g.k !== 'Unknown artist').sort((a, b) => b.rows.length - a.rows.length).slice(0, 12).forEach(g => { if (!names.some(n => n.toLowerCase() === g.k.toLowerCase())) names.push(g.k); });
    return names.slice(0, 12);
  }

  /* ---------- shared shelf components ---------- */
  const SH = (title, sub, act, id) => `<div class="vnh-sh"><div class="vnh-sh-t"><h2${id ? ` id="${id}"` : ''}>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>${act || ''}</div>`;
  const shLink = (label, attr) => `<button class="vnh-link" ${attr}>${label}</button>`;
  const shActs = l => `<div class="vnh-acts"><button class="vnh-ibtn" data-a="lall" data-l="${l}" data-sh="1" aria-label="Shuffle">${ic('shuffle')}</button><button class="vnh-ibtn pri" data-a="lall" data-l="${l}" data-sh="0" aria-label="Play all">${ic('play')}</button></div>`;
  const pageTitle = (title, sub, act, label) => `<header class="vnh-title"><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div><button class="vnh-ibtn" data-a="${act}" aria-label="${esc(label)}">${ic('refresh')}</button></header>`;
  const artHtml = (src, name, cls) => `<span class="vnh-art${cls ? ' ' + cls : ''}" style="${tint(name || '')}"><em aria-hidden="true">${esc(initials(name || '♪'))}</em>${src ? `<img loading="lazy" decoding="async" alt="" src="${esc(src)}" onerror="this.remove()">` : ''}</span>`;
  const trackCard = (t, l, i, o) => { o = o || {}; return `<button class="vnh-card" data-a="${o.act || 'lplay'}" data-l="${l}" data-i="${i}"${o.src ? ` data-src="${o.src}"` : ''}>${artHtml(t.cover, t.title)}${o.rank ? `<i class="vnh-rank">${o.rank}</i>` : ''}<b>${esc(t.title || 'Song')}</b><small>${esc(t.artist || '')}${t.album && window.VNSaavn && VNSaavn.hasMovie && VNSaavn.hasMovie(t) ? ' · ' + esc(t.album) : ''}</small></button>`; };
  const collCard = (c, src, i) => `<button class="vnh-card" data-a="colopen" data-src="${src}" data-i="${i}">${artHtml(c.cover, c.title)}<b>${esc(c.title)}</b><small>${esc(c.sub || (c.count ? c.count + ' songs' : ''))}</small></button>`;
  const artistCard = (n, act) => `<button class="vnh-card vnh-artist" data-a="${act}" data-name="${esc(n)}">${artHtml('', n, 'round')}<b>${esc(n)}</b><small>${act === 'exartist' ? 'Artist radio' : 'Artist'}</small></button>`;
  const shelf = (html, cls) => `<div class="vnh-shelf${cls ? ' ' + cls : ''}">${html}</div>`;
  const skelShelf = (n, round) => `<div class="vnh-shelf vnh-skel" aria-hidden="true">${`<div class="vnh-card${round ? ' vnh-artist' : ''}"><span class="vnh-art${round ? ' round' : ''}"></span><b>&nbsp;</b><small>&nbsp;</small></div>`.repeat(n)}</div>`;
  const skelMixes = n => `<div class="vnh-shelf vnh-skel" aria-hidden="true">${'<div class="vnh-mix"><span class="vnh-mix-art"></span><small>&nbsp;</small></div>'.repeat(n)}</div>`;
  const note = (msg, act) => `<p class="vnh-note">${esc(msg)} <button class="vnh-link" data-a="${act}">Try again</button></p>`;
  const quickTile = (t, i, src) => `<button class="vnh-quick" data-a="sugplay" data-src="${src}" data-i="${i}">${artHtml(t.cover, t.title)}<span class="vnh-quick-t"><b>${esc(t.title || 'Song')}</b><small>${esc(t.artist || '')}</small></span></button>`;
  /* v113: the languages chosen in Settings come first; the rest follow */
  function langOrder() {
    let ml = []; try { ml = ((window.VNX && VNX.get('musicLangs')) || []).filter(x => VNSaavn.LANGS.includes(x)); } catch (_) {}
    let tl = []; try { tl = (window.VNTaste && VNTaste.langs() || []).filter(x => VNSaavn.LANGS.includes(x) && ml.indexOf(x) < 0); } catch (_) {}
    const first = ml.concat(tl);
    return first.concat(VNSaavn.LANGS.filter(l => first.indexOf(l) < 0));
  }
  function langChips() {
    if (!window.VNSaavn) return '';
    const lang = VNSaavn.getLang();
    return `<div class="vnm-langs" role="group" aria-label="Song language">${langOrder().map(l => `<button data-a="slang" data-l="${l}" class="${l === lang ? 'on' : ''}" aria-pressed="${l === lang}">${l}</button>`).join('')}</div>`;
  }
  const listOf = k => ({ pick: V.sugP, nr: V.sugR, bec: V.sugB, trend: V.sugT, hist: V.sugH, new: V.sugN, fresh: V.exfresh && V.exfresh.items, ai: V.ai && V.ai.items, aip: V.aipL, sg: V.sugG, hero: V.heroL })[k] || (V.varL && V.varL[k]) || [];

  /* ---------- mix cards ("Made for you") ---------- */
  function mixArt(m) {
    const covers = (m.items || []).filter(t => t.cover).map(t => t.cover); if (!covers.length) return '';
    const off = V.seed % covers.length, four = []; for (let i = 0; i < Math.min(4, covers.length); i++) four.push(covers[(off + i) % covers.length]);
    return `<span class="vnh-collage c${four.length}">${four.map(s => `<img loading="lazy" decoding="async" alt="" src="${esc(s)}" onerror="this.remove()">`).join('')}</span>`;
  }
  function mixCard(m, i) {
    const r = m.r, ready = m.items && m.items.length;
    return `<div class="vnh-mix${ready ? '' : ' is-wait'}" style="--h:${r.hue != null ? r.hue : hue(r.id)}" data-mix="${i}"><button class="vnh-mix-open" data-a="mixopen" data-i="${i}" aria-label="Open ${esc(r.title)}"><span class="vnh-mix-art">${mixArt(m)}<span class="vnh-mix-tint"></span><strong>${esc(r.title)}</strong></span><small>${esc(r.sub || '')}</small></button>${ready ? `<button class="vnh-mix-play" data-a="mixplay" data-i="${i}" aria-label="Play ${esc(r.title)}">${ic('play')}</button>` : ''}</div>`;
  }
  const mixFull = m => m.full || (m.full = rankFeed(m.items || [], (m.items || []).length || 1, { cap: 3, noveltyW: .6 }));
  function paintMixes() {
    const host = $('vnhMixes'), S = V.home, sec = $('vnhMixSec'); if (!host || !S || !S.mixes) return;
    const cards = S.mixes.map((m, i) => ({ m, i })).filter(x => !/^because-/.test(x.m.r.id) && (x.m.state !== 'err' || (x.m.items && x.m.items.length)));
    if (sec) sec.hidden = !cards.length;
    host.innerHTML = cards.length ? shelf(cards.map(x => mixCard(x.m, x.i)).join(''), 'vnh-mixes') : '';
  }
  function paintMixCard(m) {                                       // swap one card in place, so the shelf never jumps while it is being scrolled
    const S = V.home, host = $('vnhMixes'); if (!S || !host) return;
    const i = S.mixes.indexOf(m), el = host.querySelector('[data-mix="' + i + '"]');
    if (!el) { if (m.state !== 'err' && !/^because-/.test(m.r.id)) paintMixes(); return; }
    if (m.state === 'err' && !(m.items && m.items.length)) { el.remove(); return; }
    const t = document.createElement('div'); t.innerHTML = mixCard(m, i); el.replaceWith(t.firstElementChild);
  }
  function composePick(S) {
    const pool = []; (S.mixes || []).forEach(m => { if (m.items && !/^because-/.test(m.r.id)) pool.push(...m.items); });
    if (S.nr && S.nr.items) pool.push(...S.nr.items);
    const out = rankFeed(pool, 24, { cap: 2 }); markSeen(out); return out;
  }
  function paintPick() {
    const host = $('vnhPick'), S = V.home; if (!host || !S) return;
    const ms = S.mixes || [], loaded = ms.filter(m => m.items && m.items.length).length, settled = ms.length > 0 && ms.every(m => m.state === 'ok' || m.state === 'err');
    if (!S.pick) {
      if (loaded >= Math.min(3, ms.length) && loaded > 0 || (settled && loaded)) S.pick = composePick(S);
      else if (S.mixes && settled && !loaded) { host.innerHTML = `<p class="vnh-note">Fresh picks are taking a break. Check your connection. <button class="vnh-link" data-a="homerefresh">Try again</button></p>`; return; }
      else { host.innerHTML = skelShelf(5); return; }
    }
    V.sugP = S.pick; host.innerHTML = shelf(S.pick.map((t, i) => trackCard(t, 'pick', i)).join('')); paintHero(S.pick);
  }
  /* v131: hero carousel + STATION rows (tall snap cards, then a rounded list with a ⋮ menu) */
  function paintHero(pick) {
    const sec = $('vnhHeroSec'); if (!sec) return;
    const L = (pick || []).filter(t => t && t.title); if (L.length < 4) { sec.hidden = true; return; }
    V.heroL = L.slice(0, 20);
    const hero = V.heroL.slice(0, 6), rows = V.heroL.slice(6, 16).length >= 3 ? V.heroL.slice(6, 16) : V.heroL.slice(0, 8);
    const idx = t => V.heroL.indexOf(t);
    const quick = V.heroL.slice(0, 6);
    sec.hidden = false;
    sec.innerHTML = `<div class="vnh-qk">${quick.map((t, i) => `<button class="vnh-qt" data-a="lplay" data-l="hero" data-i="${i}">${artHtml(t.cover, t.title)}<b>${esc(t.title)}</b></button>`).join('')}</div><div class="vnh-hero" role="list">${hero.map((t, i) => `<button class="vnh-hc" role="listitem" data-a="lplay" data-l="hero" data-i="${i}">${artHtml(t.cover, t.title)}<span class="vnh-hc-t"><b>${esc(t.title)}</b><small>${esc(t.artist || '')}</small></span></button>`).join('')}</div>` +
      `<div class="vnh-station"><span class="vnh-st-th">${artHtml((rows[0] || {}).cover, 'Station')}</span><div class="vnh-st-t"><small>STATION</small><b>${esc(tasteTitle())}</b></div><button class="vnh-pill" data-a="lall" data-l="hero">Play all</button></div>` +
      `<div class="vnh-rows">${rows.map(t => `<div class="vnh-row"><button class="vnh-row-m" data-a="lplay" data-l="hero" data-i="${idx(t)}">${artHtml(t.cover, t.title)}<span><b>${esc(t.title)}</b><small>${esc(t.artist || '')}</small></span></button><button class="vnh-row-more" data-a="lmore" data-i="${idx(t)}" aria-label="More">⋮</button></div>`).join('')}</div>`;
    const seen = new Set(), pool = [].concat(pick || [], V.sugG || [], V.sugB || [], V.sugT || [], V.sugR || []).filter(t => t && t.title && !seen.has(t.id || t.title) && seen.add(t.id || t.title));
    try { paintStations(pool); } catch (_) {}
  }
  /* v132: one STATION shelf per favourite artist (cards under a header with Play all and an arrow) */
  function paintStations(pool) {
    const host = $('vnhHeroSec'); if (!host || host.hidden) return;
    let names = []; try { names = (VNReco.taste().artists || []).slice(0, 3); } catch (_) {}
    host.querySelectorAll('.vnh-stsec').forEach(n => n.remove());
    V.varL = V.varL || {}; let html = '';
    names.forEach((nm, k) => {
      const key = String(nm).toLowerCase().split(/[,&]/)[0].trim(); if (!key) return;
      const L = pool.filter(t => String(t.artist || '').toLowerCase().includes(key)); if (L.length < 3) return;
      V.varL['st' + k] = L.slice(0, 12);
      html += `<div class="vnh-stsec"><div class="vnh-station"><span class="vnh-st-th">${artHtml(L[0].cover, nm, 'round')}</span><div class="vnh-st-t"><small>STATION</small><b>${esc(nm)}</b></div><button class="vnh-pill" data-a="lall" data-l="st${k}">Play all</button></div>${shelf(L.slice(0, 12).map((t, i) => trackCard(t, 'st' + k, i)).join(''))}</div>`;
    });
    if (html) host.insertAdjacentHTML('beforeend', html);
  }
  function tasteTitle() { try { const l = window.VNTaste && VNTaste.topLang(); const g = window.VNTaste && VNTaste.topGenre(); return [l, g].filter(Boolean).join(' · ') + (l || g ? ' mix' : 'Your mix'); } catch (_) { return 'Your mix'; } }
  function paintBecause() {
    const sec = $('vnhBecSec'), host = $('vnhBec'), S = V.home; if (!sec || !host || !S || !S.mixes) return;
    const m = S.mixes.find(x => /^because-/.test(x.r.id));
    if (!m || (m.state === 'err' && !(m.items && m.items.length))) { sec.hidden = true; return; }
    sec.hidden = false; const t = $('vnhBecT'); if (t) t.textContent = 'Because you played ' + ((m.r.seed && m.r.seed.title) || 'a song');
    if (!m.items || !m.items.length) { host.innerHTML = skelShelf(5); return; }
    if (!m.shelf) { m.shelf = rankFeed(m.items.filter(x => !(m.r.seed && x.id === m.r.seed.id)), 14, { cap: 2 }); markSeen(m.shelf); }
    V.sugB = m.shelf; host.innerHTML = shelf(m.shelf.map((x, i) => trackCard(x, 'bec', i)).join(''));
  }
  function paintNew() {
    const host = $('vnhNew'), S = V.home; if (!host || !S) return; const N = S.nr;
    if (!N || N.loading) { host.innerHTML = skelShelf(5); return; }
    if (!N.ok) { host.innerHTML = note(N.msg || 'Couldn’t load new songs.', 'nrretry'); return; }
    if (!N.view) { N.view = rankFeed(N.items, 18, { cap: 2 }); markSeen(N.view); }
    V.sugR = N.view; host.innerHTML = shelf(N.view.map((t, i) => trackCard(t, 'nr', i)).join(''));
  }
  async function loadNew(S, fresh) {
    if (!homeOn() || !S) return; const lang = VNSaavn.getLang(), tok = ++V.nrTok;
    if (S.nr && S.nr.ok && S.nr.lang === lang && !fresh) { paintNew(); return; }
    S.nr = { loading: true, lang }; paintNew();
    let r; try { r = await VNSaavn.latest(lang, { fresh: !!fresh }); } catch (_) { r = null; }
    if (tok !== V.nrTok || V.home !== S) return;
    S.nr = r && r.ok && r.items && r.items.length ? { ok: true, lang, items: r.items, view: null } : { ok: false, lang, msg: (r && r.msg) || 'Couldn’t load new songs.' };
    paintNew(); if (!S.pick) paintPick();
  }
  /* two mixes load at a time; cached ones appear at once (stale-while-revalidate) and anything under 2 h old is not fetched again */
  async function loadMixes(S) {
    if (!S) return;
    if (!window.VNReco || !VNReco.recipes || !VNReco.loadMix) { S.mixes = S.mixes || []; paintMixes(); paintPick(); return; }
    if (!S.mixes) {
      let rs = []; try { rs = VNReco.recipes() || []; } catch (_) {}
      S.mixes = rs.slice(0, 9).map(r => { let c = null; try { c = VNReco.cachedMix(r); } catch (_) {} const has = !!(c && c.items && c.items.length); return { r, items: has ? c.items : null, state: has ? 'ok' : 'idle', tried: false }; });
    }
    paintMixes(); paintBecause(); paintPick();
    const tok = V.mixTok, queue = S.mixes.filter(m => !m.tried);
    const worker = async () => {
      while (queue.length) {
        const m = queue.shift(), idx = S.mixes.indexOf(m); m.tried = true; if (!m.items) { m.state = 'loading'; }
        let r = null;
        try { r = await VNReco.loadMix(m.r, { fresh: !!S.force && idx < 4, maxAge: MIX_MAXAGE }); if (r && r.revalidating) { try { const j = await r.revalidating; if (j && j.ok) r = j; } catch (_) {} } } catch (_) { r = null; }
        if (tok !== V.mixTok || V.home !== S) return;
        if (r && r.ok && r.items && r.items.length) { const sig = r.items.map(x => x.id).join('|'); if (!m.items || sig !== m.sig) { m.items = r.items; m.sig = sig; m.full = m.shelf = null; } m.state = 'ok'; } else m.state = m.items ? 'ok' : 'err';
        paintMixCard(m); paintBecause(); paintPick();
      }
    };
    await Promise.all([worker(), worker()]);
    if (tok !== V.mixTok || V.home !== S) return;
    paintPick();
    /* the pool is nearly used up (most songs were shown in the last day): fetch two mixes from the provider once, then re-pick */
    const pool = new Set(); S.mixes.forEach(m => { if (m.items && !/^because-/.test(m.r.id)) m.items.forEach(t => pool.add(t.id)); });
    const unseen = [...pool].filter(id => !seenMap[id] || Date.now() - seenMap[id] > 24 * 36e5).length;
    if (S.pick && unseen < 20 && !S.toppedUp && !S.force) {
      S.toppedUp = true;
      await Promise.all(S.mixes.filter(m => !/^because-/.test(m.r.id)).slice(0, 2).map(async m => { try { const r = await VNReco.loadMix(m.r, { fresh: true }); if (r && r.ok && r.items && r.items.length) { m.items = r.items; m.sig = r.items.map(x => x.id).join('|'); m.full = m.shelf = null; m.state = 'ok'; } } catch (_) {} }));
      if (tok === V.mixTok && V.home === S) { S.pick = composePick(S); S.mixes.forEach(paintMixCard); paintPick(); }
    }
  }

  /* ---------- v120: Smart suggestions shelf (VNReco.suggest: play order, time of day, favourites, a little new) ---------- */
  const whyCard = (t, i) => `<button class="vnh-card" data-a="lplay" data-l="sg" data-i="${i}">${artHtml(t.cover, t.title)}<b>${esc(t.title || 'Song')}</b><small>${esc(t.artist || '')}</small>${t._why ? `<small class="vnh-why">${esc(t._why)}</small>` : ''}</button>`;
  function paintSmart(S) {
    const host = $('vnhSg'), sec = $('vnhSgSec'); if (!host || !S) return; const G = S.sg;
    if (!G || G.loading) { host.innerHTML = skelShelf(5); return; }
    if (!G.ok || !G.items.length) { if (sec) sec.hidden = true; return; }
    if (sec) sec.hidden = false;
    G.items.forEach(t => { if (G.why && G.why[t.id]) t._why = G.why[t.id]; });
    V.sugG = G.items; markSeen(G.items.slice(0, 8)); host.innerHTML = shelf(G.items.map(whyCard).join(''));
  }
  async function loadSmart(S, fresh) {
    if (!S || V.home !== S) return;
    if (!homeOn() || !window.VNReco || !VNReco.suggest) { const sec = $('vnhSgSec'); if (sec) sec.hidden = true; return; }
    if (S.sg && S.sg.ok && !fresh) { paintSmart(S); return; }
    S.sg = { loading: true }; paintSmart(S);
    let r = null; try { r = await VNReco.suggest({ lang: VNSaavn.getLang(), fresh: !!fresh, n: 20 }); } catch (_) { r = null; }
    if (V.home !== S) return;
    S.sg = r && r.ok && r.items.length ? { ok: true, items: r.items, why: r.why || {} } : { ok: false, items: [] };
    paintSmart(S);
  }
  /* ---------- v94: AI picks + extra variety shelves on For you ---------- */
  function paintAiPicks(S) {
    const host = $('vnhAi'), sec = $('vnhAiSec'); if (!host || !S) return; const A = S.aip;
    if (!A || A.loading) { host.innerHTML = skelShelf(5); return; }
    if (!A.ok || !A.items.length) { if (sec) sec.hidden = true; return; }
    if (sec) sec.hidden = false;
    if (!A.view) { A.view = rankFeed(A.items, 24, { cap: 2, noveltyW: .7 }); markSeen(A.view); }
    V.aipL = A.view; host.innerHTML = shelf(A.view.map((t, i) => trackCard(t, 'aip', i)).join(''));
  }
  async function loadAiPicks(S, fresh) {
    if (!S || V.home !== S) return;
    if (!homeOn() || !window.VNReco || !VNReco.aiDiscover) { const sec = $('vnhAiSec'); if (sec) sec.hidden = true; return; }
    if (S.aip && S.aip.ok && !fresh) { paintAiPicks(S); return; }
    S.aip = { loading: true }; paintAiPicks(S);
    let r = null; try { r = await VNReco.aiDiscover({ lang: VNSaavn.getLang(), fresh: !!fresh }); } catch (_) { r = null; }
    if (V.home !== S) return;
    S.aip = r && r.ok && r.items.length ? { ok: true, items: r.items, view: null } : { ok: false, items: [] };
    paintAiPicks(S);
  }
  /* extra shelves (genres, eras, moods, languages): the set changes every session, each loads only when it nears the screen,
     and each costs one cached search. */
  function setupMore(S) {
    const host = $('vnhMore'); if (!host || !window.VNReco || !VNReco.varietyRecipes) return;
    if (V.moreIO) { try { V.moreIO.disconnect(); } catch (_) {} V.moreIO = null; }
    if (!S.more) { let rs = []; try { rs = VNReco.varietyRecipes(V.seed, 8) || []; } catch (_) {} S.more = rs.map((r, i) => ({ r, state: 'idle', key: 'vm' + i, view: null })); }
    host.innerHTML = S.more.map((m, i) => `<section class="vnh-sec" id="vnhMore${i}" data-more="${i}">${SH(m.r.title, m.r.sub, m.view ? shActs(m.key) : '')}<div class="vnh-more-body">${m.view ? shelf(m.view.map((t, j) => trackCard(t, m.key, j)).join('')) : skelShelf(5)}</div></section>`).join('');
    const go = el => loadMore(S, +el.dataset.more);
    if (!('IntersectionObserver' in window)) { host.querySelectorAll('[data-more]').forEach(go); return; }
    const io = V.moreIO = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { io.unobserve(en.target); go(en.target); } }), { root: body, rootMargin: '500px' });
    host.querySelectorAll('[data-more]').forEach(el => io.observe(el));
  }
  async function loadMore(S, i) {
    const m = S.more && S.more[i]; if (!m || m.state === 'loading' || m.state === 'ok' || V.home !== S) return; m.state = 'loading';
    let r = null; try { r = await VNReco.loadMix(m.r, { maxAge: MIX_MAXAGE }); if (r && r.revalidating) { try { const j = await r.revalidating; if (j && j.ok) r = j; } catch (_) {} } } catch (_) { r = null; }
    if (V.home !== S) return; const sec = $('vnhMore' + i); if (!sec) return;
    if (r && r.ok && r.items && r.items.length >= 3) {
      m.view = rankFeed(r.items, 16, { cap: 2, noveltyW: .6 }); markSeen(m.view); m.state = 'ok'; (V.varL = V.varL || {})[m.key] = m.view;
      sec.innerHTML = SH(m.r.title, m.r.sub, shActs(m.key)) + `<div class="vnh-more-body">${shelf(m.view.map((t, j) => trackCard(t, m.key, j)).join(''))}</div>`;
    } else { m.state = 'err'; sec.remove(); }
  }

  /* ---------- For you ---------- */
  function renderSuggested(renew) {
    const S = homeSession(!!renew), prov = homeOn(), all = songsAll(), H = hist().slice(0, 12);
    const recent = all.slice().sort((a, b) => (b.mtime || 0) - (a.mtime || 0)).slice(0, 12).map(M.trackOfRec);
    V.sugH = H; V.sugN = recent;
    const names = artistNames(), lang = prov ? VNSaavn.getLang() : '';
    let h = pageTitle(greeting(), tasteLine(), 'homerefresh', 'Refresh your music');
    if (prov) h += langChips() + `<section class="vnh-sec vnh-herosec" id="vnhHeroSec" hidden></section>`;
    if (H.length) h += `<section class="vnh-sec">${SH('Jump back in', '', shLink('History', 'data-t-go="hist"'))}<div class="vnh-quickgrid">${H.slice(0, 6).map((t, i) => quickTile(t, i, 'h')).join('')}</div></section>`;
    if (prov) {
      h += `<section class="vnh-sec" id="vnhMixSec">${SH('Made for you', 'Mixes tuned to your taste and the time of day')}<div id="vnhMixes">${skelMixes(4)}</div></section>` +
        `<section class="vnh-sec" id="vnhSgSec" hidden>${SH('Smart suggestions', 'What you tend to play next, this hour’s mood, plus a little new', shActs('sg'))}<div id="vnhSg">${skelShelf(5)}</div></section>` +
        `<section class="vnh-sec">${SH('Picked for you', 'Songs you haven’t heard in a while', shActs('pick'))}<div id="vnhPick">${skelShelf(5)}</div></section>` +
        `<section class="vnh-sec" id="vnhBecSec" hidden>${SH('Because you played', '', shActs('bec'), 'vnhBecT')}<div id="vnhBec"></div></section>` +
        `<section class="vnh-sec">${SH('New in ' + lang, 'Fresh releases', shActs('nr'))}<div id="vnhNew">${skelShelf(5)}</div></section>` +
        `<section class="vnh-sec" id="vnhAiSec">${SH('AI picks', 'A wide mix chosen by AI, every song checked as playable', shActs('aip'))}<div id="vnhAi">${skelShelf(5)}</div></section>` +
        '<div id="vnhMore"></div>';
    }
    if (names.length) h += `<section class="vnh-sec">${SH('Your artists', prov ? 'Tap one to start artist radio' : '', shLink('See all', 'data-t-go="art"'))}${shelf(names.map(n => artistCard(n, prov ? 'exartist' : 'sugart')).join(''))}</section>`;
    if (recent.length) h += `<section class="vnh-sec">${SH('On this device', 'Recently added', shLink('See all', 'data-t-go="songs"'))}${shelf(recent.map((t, i) => trackCard(t, 'new', i, { act: 'sugplay', src: 'n' })).join(''))}</section>`;
    if (!prov && !all.length && !H.length) h += `<div class="vnm-empty"><div class="vnm-big">${ic('music')}</div><h3>Your music home is ready</h3><p>Add music from this device, or turn on online music to get recommendations that learn from what you play.</p><div class="vnm-btnrow"><button class="vnm-btn" data-a="add">${ic('plus')} Add songs</button></div></div>`;
    body.innerHTML = h;
    if (prov) { paintMixes(); paintPick(); paintBecause(); paintNew(); loadMixes(S); loadNew(S, S.force); paintAiPicks(S); setTimeout(() => loadSmart(S, S.force), 400); setTimeout(() => loadAiPicks(S, S.force), 900); setupMore(S); }
  }

  /* ---------- Explore ---------- */
  const moodGrid = () => `<div class="vnh-moods">${(V.moodsAll ? VIBES : VIBES.slice(0, 8)).map(v => `<button class="vnh-mood" style="${tint(v[0])}" data-a="vibe" data-m="${esc(v[0])}"><span aria-hidden="true">${v[1]}</span><b>${esc(v[0])}</b></button>`).join('')}</div>`;
  function renderExplore(renew) {
    const prov = homeOn();
    if (renew) { V.exfresh = null; V.hm = {}; }
    let h = pageTitle('Explore', 'New music, moods and charts beyond your usual rotation.', 'exrefresh', 'Refresh discoveries');
    if (prov) h += langChips();
    h += `<section class="vnh-sec">${SH('Browse by mood', 'Each mix is picked by AI and checked against playable songs', shLink(V.moodsAll ? 'Show less' : 'Show all', 'data-a="moodsall"'))}<div id="vnhMoods">${moodGrid()}</div></section>`;
    if (!prov) { body.innerHTML = h + `<div class="vnm-empty"><div class="vnm-big">${ic('music')}</div><h3>Music discovery is unavailable</h3><p>Online discovery is turned off or the provider is unavailable. Your library, playlists and saved music are still here.</p><button class="vnm-btn" data-a="exrefresh">Try again</button></div>`; return; }
    h += aiMoodHtml() +
      `<section class="vnh-sec">${SH('Fresh tunes', 'Songs outside what you usually play', shActs('fresh'))}<div id="vnhFresh">${skelShelf(5)}</div></section>` +
      `<section class="vnh-sec">${SH('Artists to explore', 'Based on what you play and what is new')}<div id="vnhExArtists">${skelShelf(4, true)}</div></section>` +
      `<section class="vnh-sec">${SH('Trending in ' + VNSaavn.getLang(), 'Chart picks right now', shActs('trend'))}<div id="vnmTrend" data-lazy="trend"></div></section>` +
      `<section class="vnh-sec">${SH('Playlists to match your day')}<div id="vnmFpl" data-lazy="pl"></div></section>` +
      `<section class="vnh-sec">${SH('Albums worth a listen')}<div id="vnmPal" data-lazy="al"></div></section>`;
    body.innerHTML = h; paintAi(); loadExploreFresh(!!renew); loadHome(!!renew);
  }
  function paintExploreFresh() {
    const D = V.exfresh, tunes = $('vnhFresh'), artists = $('vnhExArtists'); if (!D) return;
    if (tunes) {
      if (D.loading) tunes.innerHTML = skelShelf(5);
      else if (!D.ok) tunes.innerHTML = note(D.msg || 'Couldn’t find fresh songs.', 'exrefresh');
      else tunes.innerHTML = shelf(D.items.slice(0, 18).map((t, i) => trackCard(t, 'fresh', i)).join(''));
    }
    if (artists) {
      if (D.loading) artists.innerHTML = skelShelf(4, true);
      else if (D.ok && (D.artists || []).length) artists.innerHTML = shelf(D.artists.slice(0, 10).map(n => artistCard(n, 'exartist')).join(''));
      else artists.innerHTML = '';
    }
  }
  async function loadExploreFresh(fresh) {
    if (!homeOn() || !window.VNReco || !VNReco.exploreFresh) return;
    if (!fresh && V.exfresh && !V.exfresh.loading) { paintExploreFresh(); return; }
    const token = V.exTok = (V.exTok || 0) + 1, lang = VNSaavn.getLang();
    V.exfresh = { loading: true }; paintExploreFresh();
    let r; try { r = await VNReco.exploreFresh({ lang, fresh: !!fresh }); } catch (_) { r = { ok: false, msg: 'Fresh recommendations are unavailable right now.' }; }
    if (token !== V.exTok || V.tab !== 'explore') return;
    V.exfresh = r && r.ok ? r : { ok: false, msg: r && r.msg || 'Couldn’t load fresh music.' }; paintExploreFresh();
  }
  function refreshExplore() {
    if (!V.open || V.tab !== 'explore' || V.q) { toast('Open Explore to refresh discoveries.'); return; }
    V.hm = {}; V.exfresh = null; renderExplore(true);
    toast('Finding fresh music…');
  }
  function renderChips() {
    let c = $('vnmRecent'); const r = M.recent();
    if (!V.q && V.tab === 'songs' && r.length) {
      if (!c) { c = document.createElement('div'); c.id = 'vnmRecent'; c.className = 'vnm-recent'; $('vnmTabs').after(c); }
      c.innerHTML = r.slice(0, 20).map(x => `<button data-a="rchip" data-q="${esc(x)}">${esc(x)}</button>`).join('');
    } else if (c) c.remove();
  }
  function renderSongs() {
    const L = songsAll();
    if (!L.length) {
      body.innerHTML = `<div class="vnm-empty"><div class="vnm-big">${ic('music')}</div><h3>Add your songs</h3><p>${M.caps.folder ? 'Choose a music folder — Refresh will rescan it for new and removed songs.' : 'Pick audio files from your phone. They stay on this device.'}</p><div class="vnm-btnrow">${M.caps.folder ? `<button class="vnm-btn" data-a="folder">${ic('folder')} Choose folder</button>` : ''}<button class="vnm-btn${M.caps.folder ? ' ghost' : ''}" data-a="add">${ic('plus')} Add songs</button></div><p class="vnm-note">Or type a song name / paste a YouTube link above.</p></div>`; return;
    }
    const counts = {}; L.forEach(r => { if (r.mood) counts[r.mood] = (counts[r.mood] || 0) + 1; });
    body.innerHTML = `<div class="vnm-lh"><b id="vnmCount"></b></div>
      <div class="vnm-btnrow pad"><button class="vnm-btn" data-a="playall">${ic('play')} Play all</button><button class="vnm-btn ghost" data-a="shufall">${ic('shuffle')} Shuffle</button></div>
      <div class="vnm-status" id="vnmStatus"></div>
      <div class="vnm-mchips"><button data-a="mchip" data-m="All" class="${V.mood === 'All' ? 'on' : ''}">All ${L.length}</button>${M.MOODS.filter(m => counts[m]).map(m => `<button data-a="mchip" data-m="${m}" class="${V.mood === m ? 'on' : ''}" style="--c:${moodColor(m)}">${scene(m).e} ${m} ${counts[m]}</button>`).join('')}</div>
      <div class="vnm-list" id="vnmList"></div>`;
    renderSongsList(); paintStatus();
  }
  const MORE = '<div class="vnm-more">Scroll for more…</div>';
  function renderSongsList(append) {
    const f = songsFiltered(), list = $('vnmList'); if (!list) return; $('vnmCount').textContent = f.length + ' song' + (f.length === 1 ? '' : 's');
    if (append && list.dataset.n) {                      // v38: scrolling down only ADDS the next rows - the rows already on screen are never rebuilt (a rebuild cancels the finger's touch and makes scrolling stutter)
      const from = +list.dataset.n, to = Math.min(f.length, V.limit), more = list.querySelector('.vnm-more'); if (more) more.remove();
      if (to > from) list.insertAdjacentHTML('beforeend', f.slice(from, to).map((r, i) => rowHtml(M.trackOfRec(r), from + i, 'lib')).join(''));
      list.dataset.n = to; if (f.length > V.limit) { list.insertAdjacentHTML('beforeend', MORE); fillMore(); } return;
    }
    list.dataset.n = Math.min(f.length, V.limit);
    list.innerHTML = f.slice(0, V.limit).map((r, i) => rowHtml(M.trackOfRec(r), i, 'lib')).join('') + (f.length > V.limit ? MORE : '');
    lastCurKey = curKey(); if (f.length > V.limit) fillMore();
  }
  function fillMore() { requestAnimationFrame(() => { try { if (V.tab === 'songs' && !V.q && V.open && body.clientHeight > 0 && body.scrollHeight <= body.clientHeight + 600 && V.loadMore) V.loadMore(); } catch (_) {} }); }
  function paintStatus() {
    const s = $('vnmStatus'); if (!s) return; const c = M.cls(), A = M.ai(), un = M.pending(), tot = songsAll().length;
    if (c.run) {
      const t = `${c.mode === 'ai' ? (c.wait ? '✨ AI is busy — waiting a few seconds' : '✨ AI is sorting by mood') : 'Sorting by mood'}… ${Math.min(c.done, c.total)}/${c.total}`;
      const n = s.querySelector('#vnmStatN');
      if (n && s.dataset.run === '1') { if (n.textContent !== t) n.textContent = t; }       /* v35: update the text only - rebuilding the Stop button on every tick made taps on it get lost */
      else { s.dataset.run = '1'; s.innerHTML = `<span id="vnmStatN">${t}</span> <button data-a="classify">Stop</button>`; }
      return;
    }
    s.dataset.run = '';
    if (un) s.innerHTML = `${un} song${un > 1 ? 's' : ''} not sorted yet <button data-a="classify">Sort now</button>${A.on ? '' : ' <button data-a="aisort">✨ Sort with AI</button>'}`;
    else if (A.on) s.innerHTML = `<span class="ok">✨ ${A.n} of ${tot} sorted by AI${A.n < tot ? ', the rest estimated on this device' : ''}. Tap a mood to fix one.</span> <button data-a="aisort">Re-sort</button> <button data-a="aioff">AI off</button>`;
    else s.innerHTML = `<span class="ok">Moods are estimated on this device from tempo, loudness and title words. Tap a mood to fix one.</span> <button data-a="aisort">✨ Sort with AI</button>`;
  }
  const fmtDur = n => (n > 0 ? fmt(n) : '');
  function saavnRows(items) {
    return `<div class="vnm-list">${items.map((t, i) => `<div class="vnm-row" data-si="${i}"><div class="vnm-cov vnm-img"><img loading="lazy" decoding="async" alt="" src="${esc(t.cover || '')}" onerror="this.style.visibility='hidden'"></div><div class="vnm-rt"><b>${esc(t.title)}</b><small>${esc([t.artist, t.album, fmtDur(t.dur)].filter(Boolean).join(' · '))}</small></div><span class="vnm-badge sv sm" aria-label="JioSaavn">SAAVN</span><button class="vnm-ic sm vnm-dlb" data-a="sdl" data-i="${i}" aria-label="Download">${ic('download')}</button><button class="vnm-ic sm" data-a="smore" data-i="${i}" aria-label="More">${ic('more')}</button><button class="vnm-ic" data-a="splay" data-i="${i}" aria-label="Play">${ic('play')}</button></div>`).join('')}</div>`;
  }
  function renderSearch() {
    const q = V.q.toLowerCase(), L = songsAll().filter(r => ((r.title || '') + ' ' + (r.artist || '') + ' ' + r.name).toLowerCase().includes(q)).slice(0, 40);
    let h = '';
    if (M.looksLikeLink(V.q)) h = `<div class="vnm-empty"><p>Search a song name to play it.</p></div>`;
    else {
      /* 1 — JioSaavn (listed first): Top | Songs | Albums | Playlists */
      const tab = V.sTab || 'top'; h += searchPills();
      if (tab === 'top' || tab === 'songs') {
        const sv = V.saavn; h += `<div class="vnm-sec vnm-srch"><span class="vnm-badge sv">JioSaavn</span><span>Songs</span></div>`;
        if (!window.VNSaavn) h += `<p class="vnm-note">JioSaavn search isn’t loaded.</p>`;
        else if (!sv || sv.loading) h += `<p class="vnm-note">Searching JioSaavn…</p>`;
        else if (!sv.ok) h += `<p class="vnm-note">${esc(sv.msg)} <button class="vnm-lnk" data-a="sretry">Try again</button></p>`;
        else if (!sv.items.length) h += `<p class="vnm-note">No JioSaavn songs found. Try other words.</p>`;
        else h += saavnRows(tab === 'top' ? sv.items.slice(0, 5) : sv.items) + (tab === 'top' && sv.items.length > 5 ? `<p class="vnm-note"><button class="vnm-lnk" data-a="stab" data-t="songs">See all ${sv.items.length} songs</button></p>` : '');
      }
      if (tab === 'top' || tab === 'albums') h += colSearchBlock('Albums', V.sAlb, 'sa', tab === 'top' ? 3 : 30);
      if (tab === 'top' || tab === 'playlists') h += colSearchBlock('Playlists', V.sPl, 'sp', tab === 'top' ? 3 : 30);
      if (tab !== 'top') { body.innerHTML = h; const c0 = $('vnmRecent'); if (c0) c0.remove(); return; }
      /* 2 — YouTube */
      h += `<div class="vnm-sec vnm-srch"><span class="vnm-badge yt">YouTube</span><span>Videos</span></div>`;
      const o = V.online;
      if (!o) h += `<p class="vnm-note">Press <b>Go</b> to also search YouTube (it uses a little of the daily search quota, so it only runs when you press it). <button class="vnm-lnk" data-a="ytgo">Search YouTube</button></p>`;
      else if (o.loading) h += `<p class="vnm-note">Searching YouTube…</p>`;
      else if (!o.ok) h += `<p class="vnm-note">${esc(o.msg)}</p>`;
      else if (!o.items.length) h += `<p class="vnm-note">No YouTube songs found. Try other words.</p>`;
      else h += `<div class="vnm-list">${o.items.map((x, i) => `<div class="vnm-row" data-oi="${i}"><div class="vnm-cov"><img loading="lazy" decoding="async" alt="" src="https://i.ytimg.com/vi/${esc(x.id)}/default.jpg"></div><div class="vnm-rt"><b>${esc(x.title)}</b><small>${esc(x.channel)}</small></div><span class="vnm-badge yt sm" aria-label="YouTube">YT</span><button class="vnm-ic sm" data-a="oadd" data-i="${i}" aria-label="Add to queue">${ic('plus')}</button><button class="vnm-ic" data-a="oplay" data-i="${i}" aria-label="Play">${ic('play')}</button></div>`).join('')}</div>`;
      /* 3 — your own songs */
      if (L.length) h += `<div class="vnm-sec vnm-srch"><span class="vnm-badge me">On this phone</span></div><div class="vnm-list">${L.map((r, i) => rowHtml(M.trackOfRec(r), i, 'srch')).join('')}</div>`;
    }
    body.innerHTML = h; const c = $('vnmRecent'); if (c) c.remove();
  }
  /* v78b: Start radio / Don't recommend (Spotify-style). Radio = this song, then songs like it. */
  async function startRadio(tr) {
    const R = window.VNReco; if (!R) return toast('Radio is not available right now', 'warning');
    toast('Starting radio…');
    try {
      let r = (tr.src === 'saavn' || tr.sid) && R.radio ? await R.radio(tr) : null;
      if (!r || !r.ok) { const l = await R.autoplayLoose(tr, [], 25); r = l.length ? { ok: true, items: [tr].concat(l) } : { ok: false }; }
      if (r.ok && r.items.length > 1) { M.setQueue(r.items, 0); openVideo(); toast('Radio: songs like “' + String(tr.title || 'this song').slice(0, 28) + '”'); } else toast('Couldn’t build a radio right now', 'warning');
    } catch (_) { toast('Couldn’t build a radio right now', 'warning'); }
  }
  function noRecMenu(tr) {
    const R = window.VNReco, a = String(tr.artist || '').split(/,|&/)[0].trim(), it = [['This song', () => { try { R.hideTrack(tr); } catch (_) {} toast('Won’t recommend this song'); }]];
    if (a) it.push([a, () => { try { R.hideArtist(a); } catch (_) {} toast('Won’t recommend ' + a); }]);
    sheet('Don’t recommend…', it);
  }
  const radioItems = tr => window.VNReco ? [['Start radio', () => startRadio(tr)], ['Don’t recommend…', () => noRecMenu(tr)]] : [];
  function saavnMenu(tr) {
    const items = [['Play next', () => { M.addNext(tr); toast('Playing next'); }], ['Add to queue', () => { M.addEnd(tr); toast('Added to queue'); }], ['Add to playlist…', () => plSheet(tr)],
      [isFav(tr) ? 'Remove from Favorites' : 'Add to Favorites', () => { const on = toggleFav(tr); toast(on ? 'Added to Favorites' : 'Removed from Favorites'); }]];
    items.push(...shareItems(tr));
    if (M.policy.allow_downloads !== false) items.push(['Download song', () => dl(tr)], ['Save to my library (offline)', () => saveLib(tr)]);
    items.push(['Open on JioSaavn', () => openSaavn(tr)]);
    items.splice(2, 0, ...radioItems(tr));
    sheet(tr.title || 'Song', items);
  }
  const openSaavn = tr => {
    let u = null; try { u = new URL(tr.page || ''); } catch (_) {}
    if (u && u.protocol === 'https:' && /(^|\.)jiosaavn\.com$/i.test(u.hostname)) { try { window.open(u.href, '_blank', 'noopener'); } catch (_) {} }
    else { try { window.open('https://www.jiosaavn.com/search/' + encodeURIComponent((tr.title || '') + ' ' + (tr.artist || '')), '_blank', 'noopener'); } catch (_) {} }
    toast('Opened on JioSaavn — download there with your JioSaavn account.');
  };
  /* every song you play updates the on-device interest profile (VNReco learns separately from plays, skips and likes) */
  function noteInterest() { const c = M.cur(); if (!c || !window.VNSaavn) return; VNSaavn.interest.record(c); }

  /* =========================================================
     v64: Suggested home shelves, search tabs, album / playlist / vibe pages
     Songs are streamed. Albums and playlists can be played, queued, or saved as a list of streamable songs.
     There is no "download everything" button on purpose (these are other people's recordings).
  ========================================================= */
  const VIBES = [['Chill', '🌊'], ['Happy', '☀️'], ['Energetic', '⚡'], ['Party', '🎉'], ['Sad', '🌧️'], ['Romantic', '💗'], ['Focus', '🎯'], ['Devotional', '🪔'], ['Workout', '💪'], ['Sleep', '🌙'], ['Nostalgic', '📻'], ['Road Trip', '🚗'], ['Morning', '🌅'], ['Heartbreak', '💔'], ['Peaceful', '🌿'], ['Gaming', '🎮'], ['Dreamy', '💫'], ['Rainy Day', '🌦️'], ['Confidence', '🔥'], ['Dance', '🪩'], ['Meditation', '🧘'], ['Jazz', '🎷'], ['Classical', '🎻'], ['Indie', '🎸'], ['Acoustic', '🪕'], ['Festival', '🎊'], ['Nature', '🌳'], ['Folk', '🪘']];
  const homeOn = () => !!window.VNSaavn && M.policy.home !== false;
  const skel = n => skelShelf(n);
  V.hm = {}; V.hl = {}; V.col = null; V.sTab = 'top'; V.sAlb = null; V.sPl = null;
  /* ---------- v89: Explore shelves (AI mood box, charts, playlists, albums) ---------- */
  const AI_CHIPS = ['Rainy evening', 'Gym motivation', 'Long drive', 'Deep focus', 'Heartbreak', 'Party night', 'Dreamy', 'Jazz café', 'Indie discoveries', 'Classical calm', 'Meditation', 'Festival energy', 'Acoustic evening', 'Monsoon mood'];
  function aiMoodHtml() {
    if (!window.VNReco || !VNReco.aiMood || !homeOn()) return '';
    return `<section class="vnh-sec">${SH('Describe a mood', 'Tell me a moment and I’ll find songs that fit')}<div class="vnm-aibox"><div class="vnm-aiin"><input id="vnmAiIn" type="text" maxlength="80" enterkeyhint="go" autocomplete="off" placeholder="e.g. rainy evening, gym, missing home" aria-label="Describe a mood or moment" value="${esc((V.ai && V.ai.q) || '')}"><button class="vnm-btn" data-a="aigo">Find songs</button></div><div class="vnm-recent">${AI_CHIPS.map(c => `<button data-a="aichip" data-q="${esc(c)}">${esc(c)}</button>`).join('')}</div><div id="vnmAiOut"></div></div></section>`;
  }
  async function aiGo() {
    const inp = $('vnmAiIn'), q = inp ? inp.value.trim() : ''; if (!q) { toast('Tell me a mood or a moment', 'warning'); return; }
    const tok = ++V.aiTok; V.ai = { q, loading: true }; paintAi();
    let r; try { r = await VNReco.aiMood(q); } catch (_) { r = { ok: false, msg: 'Not available right now.' }; }
    if (tok !== V.aiTok) return;
    V.ai = r.ok ? { q, items: r.items } : { q, msg: r.msg }; paintAi();
  }
  function paintAi() {
    const out = $('vnmAiOut'), A = V.ai; if (!out || !A) return;
    if (A.loading) { out.innerHTML = skel(5); return; }
    if (!A.items) { out.innerHTML = `<p class="vnh-note">${esc(A.msg || 'Couldn’t find songs for that right now.')}</p>`; return; }
    out.innerHTML = `<div class="vnh-sh vnh-sh-in"><div class="vnh-sh-t"><p>${A.items.length} songs for “${esc(A.q)}”</p></div>${shActs('ai')}</div>` + shelf(A.items.map((t, i) => trackCard(t, 'ai', i)).join(''));
  }
  function paintHome() {
    const lang = VNSaavn.getLang(), T = V.hm['t' + lang], P = V.hm['p' + lang], A = V.hm['a' + lang];
    const set = (id, h) => { const el = $(id); if (el) el.innerHTML = h; };
    if (T) { set('vnmTrend', T.loading ? skelShelf(5) : T.ok ? shelf(T.items.slice(0, 20).map((t, i) => trackCard(t, 'trend', i, { rank: i + 1 })).join('')) : note(T.msg || 'Couldn’t load trending songs.', 'htrefresh')); if (T.ok) V.sugT = T.items.slice(0, 20); }
    if (P) { V.hl.hp = P.items || []; set('vnmFpl', P.loading ? skelShelf(4) : P.ok ? shelf(P.items.map((c, i) => collCard(c, 'hp', i)).join('')) : note(P.msg || 'Not available right now.', 'htrefresh')); }
    if (A) { V.hl.ha = A.items || []; set('vnmPal', A.loading ? skelShelf(4) : A.ok ? shelf(A.items.map((c, i) => collCard(c, 'ha', i)).join('')) : note(A.msg || 'Not available right now.', 'htrefresh')); }
  }
  const HOME_KIND = { trend: ['t', 'trending'], pl: ['p', 'featuredPlaylists'], al: ['a', 'popularAlbums'] };
  const shelfTokens = {};
  async function loadShelf(kind, fresh) {                    // each shelf loads on its own; one failing never blocks the others
    const lang = VNSaavn.getLang(), [pre, fn] = HOME_KIND[kind], key = pre + lang, cur = V.hm[key];
    if (!fresh && cur && (cur.ok || cur.loading)) return;
    const tok = shelfTokens[key] = (shelfTokens[key] || 0) + 1;
    V.hm[key] = { loading: true }; paintHome();
    let r; try { r = await VNSaavn[fn](lang, { fresh }); } catch (_) { r = { ok: false, msg: 'Not available right now.' }; }
    if (shelfTokens[key] !== tok) return;
    V.hm[key] = r.ok ? { ok: true, items: r.items } : { ok: false, msg: r.msg }; if (VNSaavn.getLang() === lang) paintHome();
  }
  function loadHome(fresh) {
    if (!homeOn()) return;
    try { const ml = (window.VNX && VNX.get('musicLangs')) || []; let picked = ''; try { picked = localStorage.getItem('vn_music_lang_pick') || ''; } catch (_) {} if (!picked && ml.length && !ml.includes(VNSaavn.getLang())) VNSaavn.setLang(ml[0]); } catch (_) {}
    paintHome();
    const hosts = body.querySelectorAll('[data-lazy]');
    const go = el => { if (el.dataset.done && !fresh) return; el.dataset.done = '1'; loadShelf(el.dataset.lazy, fresh); };
    if (!('IntersectionObserver' in window)) { hosts.forEach(go); return; }
    const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { io.unobserve(en.target); go(en.target); } }), { root: body, rootMargin: '300px' });
    hosts.forEach(h => io.observe(h));
  }
  /* Refresh on For you: a new session (new seed, nothing shown lately), and the first four mixes plus new releases are re-fetched from the provider */
  function refreshMusicHome() {
    if (!V.open || V.tab !== 'sug' || V.q) { toast('Open For you to refresh your music.'); return; }
    V.home = null; V.ai = null; renderSuggested(true); body.scrollTop = 0;
    toast('Finding fresh picks…');
  }
  const colList = src => src === 'sa' ? (V.sAlb && V.sAlb.items) : src === 'sp' ? (V.sPl && V.sPl.items) : V.hl[src];
  const fmtMins = n => n >= 60 ? Math.round(n / 60) + ' min' : '';
  async function openCol(c, fresh) {
    if (!V.col) V.scrollBack = body.scrollTop;
    V.colTab = V.tab; V.col = { c, loading: true }; render(); body.scrollTop = 0;
    let r; try {
      if (c.kind === 'vibe') r = await VNReco.exploreMood(c.mood, { lang: VNSaavn.getLang(), fresh: fresh !== false });
      else if (c.kind === 'artist') r = await VNReco.artistRadio(c.artist, { fresh: fresh !== false });
      else if (c.kind === 'mix') { r = await VNReco.loadMix(c.recipe, { fresh: fresh === true }); if (r && r.ok) { r = { ok: true, items: rankFeed(r.items, r.items.length || 1, { cap: 3, noveltyW: .6 }) }; markSeen(r.items.slice(0, 12)); } }
      else if (c.kind === 'album') r = await VNSaavn.getAlbum(c.cid);
      else r = await VNSaavn.getPlaylist(c.cid);
    } catch (_) { r = { ok: false, msg: 'Couldn’t load this collection. Check your connection and try again.' }; }
    if (!V.col || V.col.c !== c) return;
    const meta = Object.assign({}, c, r.meta || {}, { kind: c.kind }); if (c.cover && !meta.cover) meta.cover = c.cover;
    V.col = r.ok ? { c: meta, items: r.items, source: r.source || (r.ai ? 'ai' : '') } : { c, err: r.msg || 'Couldn’t open this.' }; render();
  }
  function colRows(items) {
    return `<div class="vnm-list">${items.map((t, i) => `<div class="vnm-row" data-ci="${i}"><div class="vnm-cov vnm-img"><img loading="lazy" decoding="async" alt="" src="${esc(t.cover || '')}" onerror="this.style.visibility='hidden'"></div><div class="vnm-rt"><b>${esc(t.title)}</b><small>${esc([t.artist, fmtDur(t.dur)].filter(Boolean).join(' · '))}</small></div><button class="vnm-ic sm" data-a="cmore" data-i="${i}" aria-label="More">${ic('more')}</button><button class="vnm-ic" data-a="cplay" data-i="${i}" aria-label="Play">${ic('play')}</button></div>`).join('')}</div>`;
  }
  function renderCol() {
    const C = V.col, c = C.c;
    const back = `<div class="vnm-lh"><button class="vnm-ic" data-a="colback" aria-label="Back">${ic('down')}</button><b>${esc(c.title)}</b></div>`;
    if (C.loading) { body.innerHTML = back + skel(1) + `<p class="vnm-note">Loading…</p>`; return; }
    if (C.err) { body.innerHTML = back + `<p class="vnm-note">${esc(C.err)} <button class="vnm-lnk" data-a="colretry">Try again</button></p>`; return; }
    const n = C.items.length, dur = C.items.reduce((a, t) => a + (t.dur || 0), 0);
    const curated = c.kind === 'vibe' || c.kind === 'artist' || c.kind === 'mix';
    const kindLabel = c.kind === 'album' ? 'Album' : c.kind === 'playlist' ? 'Playlist' : c.kind === 'artist' ? 'Artist radio' : c.kind === 'mix' ? 'Made for you' : 'AI mood mix';
    const sub = [kindLabel, c.sub && !curated ? c.sub : '', n + ' song' + (n === 1 ? '' : 's'), fmtMins(dur)].filter(Boolean).join(' · ');
    body.innerHTML = back + `<div class="vnm-colhead"><div class="vnm-gc vnm-img" style="${tint(c.title || '')}"><img alt="" decoding="async" src="${esc(c.cover || (C.items[0] && C.items[0].cover) || '')}" onerror="this.style.visibility='hidden'"></div><div><b>${esc(c.title)}</b><small>${esc(sub)}</small></div></div>` +
      (n ? `<div class="vnm-btnrow pad"><button class="vnm-btn" data-a="colplay" data-sh="0">${ic('play')} Play</button><button class="vnm-btn ghost" data-a="colplay" data-sh="1">${ic('shuffle')} Shuffle</button><button class="vnm-btn ghost" data-a="colq">${ic('queue')} Add to queue</button><button class="vnm-btn ghost" data-a="colsave">${ic('plus')} Save as my playlist</button>${curated ? `<button class="vnm-btn ghost" data-a="colrefresh">${ic('refresh')} More fresh songs</button>` : `<button class="vnm-btn ghost" data-a="colweb">Open on JioSaavn</button>`}</div>` + colRows(C.items) + (c.kind === 'vibe' ? `<p class="vnm-note">${C.source === 'ai' ? 'AI-curated mood picks. Every title and artist was checked against playable provider results.' : C.source === 'ai+charts' ? 'AI mood picks combined with fresh chart tracks. Every track was checked against playable provider results.' : 'Curated from fresh, verified charts and your listening taste while AI curation is unavailable.'}</p>` : '') : `<p class="vnm-note">No songs found here.</p>`);
  }
  function searchPills() {
    const T = [['top', 'Top'], ['songs', 'Songs'], ['albums', 'Albums'], ['playlists', 'Playlists']];
    return `<div class="vnm-pills" role="tablist" aria-label="Search results">${T.map(t => `<button role="tab" data-a="stab" data-t="${t[0]}" class="${V.sTab === t[0] ? 'on' : ''}" aria-selected="${V.sTab === t[0]}">${t[1]}</button>`).join('')}</div>`;
  }
  function colSearchBlock(label, st, src, limit) {
    let h = `<div class="vnm-sec vnm-srch"><span class="vnm-badge sv">JioSaavn</span><span>${label}</span></div>`;
    if (!window.VNSaavn) return '';
    if (!st || st.loading) return h + `<p class="vnm-note">Searching…</p>`;
    if (!st.ok) return h + `<p class="vnm-note">${esc(st.msg || 'Not available right now.')}</p>`;
    if (!st.items.length) return h + `<p class="vnm-note">No ${label.toLowerCase()} found.</p>`;
    return h + `<div class="vnm-list">${st.items.slice(0, limit).map((c, i) => `<div class="vnm-row" role="button" tabindex="0" data-a="colopen" data-src="${src}" data-i="${i}"><div class="vnm-cov vnm-img"><img loading="lazy" decoding="async" alt="" src="${esc(c.cover || '')}" onerror="this.style.visibility='hidden'"></div><div class="vnm-rt"><b>${esc(c.title)}</b><small>${esc([c.sub, c.count ? c.count + ' songs' : '', c.year].filter(Boolean).join(' · '))}</small></div><span class="vnm-chev">${ic('next')}</span></div>`).join('')}</div>`;
  }
  function colAction(act, a, e) {
    const C = V.col, items = (C && C.items) || [];
    switch (act) {
      case 'colopen': { const c = (colList(a.dataset.src) || [])[+a.dataset.i]; if (c) openCol(c); return true; }
      case 'vibe': openCol({ kind: 'vibe', mood: a.dataset.m, title: a.dataset.m + ' mix' }); return true;
      case 'exartist': { const name = a.dataset.name; if (name) openCol({ kind: 'artist', artist: name, title: name + ' Radio' }); return true; }
      case 'colback': V.col = null; render(); body.scrollTop = V.scrollBack || 0; return true;
      case 'colretry': if (C) openCol(C.c); return true;
      case 'colrefresh': if (C && ['vibe', 'artist', 'mix'].includes(C.c.kind)) openCol(C.c, true); return true;
      case 'colplay': if (items.length) { M.setQueue(items, 0, { shuffle: a.dataset.sh === '1' }); } return true;
      case 'cplay': if (items.length) M.setQueue(items, +a.dataset.i); return true;
      case 'cmore': { const t = items[+a.dataset.i]; if (t) { e.stopPropagation(); saavnMenu(t); } return true; }
      case 'colq': items.forEach(t => M.addEnd(t)); toast('Added ' + items.length + ' songs to the queue'); return true;
      case 'colsave': { if (!items.length) return true; const p = M.pl.create(C.c.title); items.forEach(t => M.pl.add(p.id, t)); toast('Saved as “' + p.name + '” in your playlists', 'success'); return true; }
      case 'colweb': openSaavn({ page: C.c.page, title: C.c.title, artist: '' }); return true;
      case 'stab': V.sTab = a.dataset.t; render(); return true;
      case 'aigo': aiGo(); return true;
      case 'aichip': { const i = $('vnmAiIn'); if (i) i.value = a.dataset.q; aiGo(); return true; }
      case 'htrefresh': ['trend', 'pl', 'al'].forEach(k => loadShelf(k, true)); return true;
      case 'nrretry': if (V.home) loadNew(V.home, true); return true;
      case 'moodsall': { V.moodsAll = !V.moodsAll; const g = $('vnhMoods'); if (g) g.innerHTML = moodGrid(); a.textContent = V.moodsAll ? 'Show less' : 'Show all'; return true; }
      case 'mixopen': { const m = V.home && V.home.mixes && V.home.mixes[+a.dataset.i]; if (m) openCol({ kind: 'mix', recipe: m.r, title: m.r.title, sub: m.r.sub, cover: ((m.items || []).find(t => t.cover) || {}).cover || '' }); return true; }
      case 'mixplay': { const m = V.home && V.home.mixes && V.home.mixes[+a.dataset.i]; if (m && m.items && m.items.length) { const L = mixFull(m); markSeen(L.slice(0, 12)); M.setQueue(L, 0, { shuffle: false }); } return true; }
      case 'lmore': { const t = (V.heroL || [])[+a.dataset.i]; if (t) saavnMenu(t); return true; }
      case 'lplay': { const L = listOf(a.dataset.l); if (L.length) playOne(L, +a.dataset.i); return true; }               // one song; Autoplay keeps going
      case 'lall': { const L = listOf(a.dataset.l); if (!L.length) { toast('Still loading. Try again in a moment.'); return true; } M.setQueue(L, 0, { shuffle: a.dataset.sh === '1' }); return true; }
    }
    return false;
  }
  /* v124: search songs BY NAME inside a playlist page and add them with one tap (JioSaavn; results are fetched by title/artist text, not ids) */
  function plResHtml(p) {
    const R = V.plRes, q = (V.plQ || '').trim(); if (q.length < 2) return '<p class="vnm-note">Type a song name (2+ letters) to find songs to add.</p>';
    if (!R || R.loading) return '<p class="vnm-note">Searching…</p>';
    if (!R.ok) return `<p class="vnm-note">${esc(R.msg || 'Search is not available right now.')}</p>`;
    if (!R.items.length) return '<p class="vnm-note">No songs found. Try the title and the singer, e.g. “Kesariya Arijit”.</p>';
    const have = new Set(M.pl.tracks(p.id).map(t => t.id));
    return R.items.slice(0, 20).map((t, i) => `<div class="vnm-row vnm-pladd-row"><div class="vnm-cov vnm-img"><img loading="lazy" decoding="async" alt="" src="${esc(t.cover || '')}" onerror="this.style.visibility='hidden'"></div><div class="vnm-rt"><b>${esc(t.title)}</b><small>${esc([t.artist, t.album].filter(Boolean).join(' · '))}</small></div><button class="vnm-ic sm" data-a="pladdone" data-i="${i}" aria-label="${have.has(t.id) ? 'Already added' : 'Add to playlist'}">${have.has(t.id) ? '✓' : ic('plus')}</button></div>`).join('');
  }
  function paintPlRes() { const el = $('vnmPlRes'), p = V.plId && M.pl.get(V.plId); if (el && p) el.innerHTML = plResHtml(p); }
  function onPlType(v) {
    V.plQ = String(v || ''); const q = V.plQ.trim().replace(/\s+/g, ' '); const tok = ++V.plTok; clearTimeout(V.plT);
    if (q.length < 2 || !window.VNSaavn) { V.plRes = null; paintPlRes(); return; }
    V.plRes = { loading: true }; paintPlRes();
    V.plT = setTimeout(async () => {
      let r; try { r = await VNSaavn.search(q, { limit: 20 }); } catch (_) { r = { ok: false, msg: 'Search failed. Check your connection.' }; }
      if (tok !== V.plTok || !V.plId) return; V.plRes = r.ok ? { ok: true, items: r.items } : { ok: false, msg: r.msg }; paintPlRes();
    }, 350);
  }
  function renderLists() {
    if (V.plId) {
      const p = M.pl.get(V.plId); if (!p) { V.plId = null; return renderLists(); }
      const tr = M.pl.tracks(p.id);
      body.innerHTML = `<div class="vnm-lh"><button class="vnm-ic" data-a="plback" aria-label="Back">${ic('down')}</button><b>${esc(p.name)}</b><div class="vnm-lhb"><button data-a="plren" data-id="${p.id}"><span>Rename</span></button><button data-a="pldel" data-id="${p.id}"><span>Delete</span></button></div></div>
        <div class="vnm-btnrow pad"><button class="vnm-btn" data-a="plplay" data-id="${p.id}">${ic('play')} Play</button><button class="vnm-btn ghost" data-a="plshuf" data-id="${p.id}">${ic('shuffle')} Shuffle</button></div>
        <div class="vnm-pladd"><span class="vnm-sf-i">${ic('search')}</span><input id="vnmPlQ" type="search" enterkeyhint="search" autocomplete="off" maxlength="100" placeholder="Search songs by name to add here" aria-label="Search songs by name to add to this playlist" value="${esc(V.plQ || '')}"></div><div id="vnmPlRes" class="vnm-list vnm-plres">${plResHtml(p)}</div>
        <div class="vnm-list">${tr.length ? tr.map((t, i) => rowHtml(t, i, 'pl')).join('') : '<p class="vnm-note">Empty. Search a song name above, or use ⋯ on any song → Add to playlist.</p>'}</div>`;
      return;
    }
    const L = M.pl.list();
    body.innerHTML = `<div class="vnm-lh"><b>${L.length} playlist${L.length === 1 ? '' : 's'}</b><div class="vnm-lhb"><button data-a="newpl">${ic('plus')}<span>New</span></button></div></div><div class="vnm-list">${L.map(p => `<div class="vnm-row" data-a="plopen" data-id="${p.id}"><div class="vnm-cov" style="--c:#5865F2">${ic('music')}</div><div class="vnm-rt"><b>${esc(p.name)}</b><small>${p.items.length} song${p.items.length === 1 ? '' : 's'}</small></div><button class="vnm-ic" data-a="plplay" data-id="${p.id}" aria-label="Play">${ic('play')}</button></div>`).join('') || '<p class="vnm-note">No playlists yet. Tap New, then add songs with ⋯ → Add to playlist.</p>'}</div>`;
  }
  function renderSaved(which) {
    const L = which === 'favs' ? favs() : hist(), title = which === 'favs' ? 'Favorites' : 'Recently played';
    body.innerHTML = `<div class="vnm-lh"><b>${L.length} ${which === 'favs' ? 'favorite' : 'recent'} song${L.length === 1 ? '' : 's'}</b>${which === 'hist' && L.length ? `<div class="vnm-lhb"><button data-a="clrhist"><span>Clear</span></button></div>` : ''}</div>
      ${L.length ? `<div class="vnm-btnrow pad"><button class="vnm-btn" data-a="playlist" data-s="${which}" data-sh="0">${ic('play')} Play</button><button class="vnm-btn ghost" data-a="playlist" data-s="${which}" data-sh="1">${ic('shuffle')} Shuffle</button></div>` : ''}
      <div class="vnm-list">${L.length ? L.map((t, i) => rowHtml(t, i, which === 'favs' ? 'fav' : 'hist')).join('') : `<p class="vnm-note">${which === 'favs' ? 'No favorites yet. Tap ♡ Favorite in Now playing, or ⋯ on any song → Add to favorites.' : 'Songs you play will show up here (kept on this device).'}</p>`}</div>`;
  }
  /* mood that suits the time of day */
  function nowMood() { const h = new Date().getHours(); return h < 5 ? 'Sleep' : h < 9 ? 'Morning' : h < 12 ? 'Focus' : h < 16 ? 'Happy' : h < 19 ? 'Road Trip' : h < 22 ? 'Chill' : 'Sleep'; }
  function renderMoods() {
    const L = songsAll(), counts = {}; L.forEach(r => { if (r.mood) counts[r.mood] = (counts[r.mood] || 0) + 1; });
    const nm = nowMood(), nmN = counts[nm] || 0;
    body.innerHTML = `<div class="vnm-lh"><b>Mood mixes</b></div>
      <div class="vnm-btnrow pad"><button class="vnm-btn" data-a="mnow" data-m="${nm}">${scene(nm).e} For right now · ${nm}${nmN ? ' (' + nmN + ')' : ''}</button><button class="vnm-btn ghost" data-a="msurprise">🎲 Surprise me</button></div><div class="vnm-moods">${M.MOODS.map(m => `<button class="vnm-mc" data-a="mplay" data-m="${m}" style="--c1:${scene(m).bg[1]};--c2:${scene(m).c[0]}"><span>${scene(m).e}</span><b>${m}</b><small>${counts[m] || 0} song${counts[m] === 1 ? '' : 's'}</small></button>`).join('')}</div><p class="vnm-note">Tap a mood to shuffle those songs. Moods come from your own songs. ${L.length ? '' : 'Add songs first.'}</p>`;
  }
  function playMood(m) {
    const L = songsAll().filter(r => r.mood === m).map(M.trackOfRec);
    if (!L.length) return toast('No ' + m + ' songs yet' + (songsAll().length ? ' — tap Sort by mood in Songs' : ''), 'warning');
    M.setQueue(L, 0, { shuffle: true });
  }
  function trackFromRow(row) {
    const src = row.dataset.src, i = +row.dataset.row;
    if (src === 'lib') return { list: songsFiltered().map(M.trackOfRec), i };
    if (src === 'srch') { const q = V.q.toLowerCase(), L = songsAll().filter(r => ((r.title || '') + ' ' + (r.artist || '') + ' ' + r.name).toLowerCase().includes(q)).slice(0, 40).map(M.trackOfRec); return { list: L, i }; }
    if (src === 'pl') { const t = M.pl.tracks(V.plId); return { list: t, i }; }
    if (src === 'grp') return { list: V.grpList || [], i };
    if (src === 'fav') return { list: favs(), i };
    if (src === 'hist') return { list: hist(), i };
    if (src === 'q') { return { q: true, i }; }
    return null;
  }
  function rowTap(row) {
    if (row.dataset.ci != null) { const L = (V.col && V.col.items) || []; if (L.length) M.setQueue(L, +row.dataset.ci); return; }
    if (row.dataset.si != null) { const L = (V.saavn && V.saavn.items) || []; if (L.length) { playOne(L, +row.dataset.si); } return; }
    if (row.dataset.oi != null) { const L = V.online.items; playOne(L.map(x => M.ytTrack(x.id, x.title, x.channel)), +row.dataset.oi); openVideo(); return; }
    const t = trackFromRow(row); if (!t) return;
    if (t.q) { M.jump(+row.dataset.qi); return; }
    const tr = t.list && t.list[t.i]; if (!tr) return;
    /* v58: touch = play. The tapped row lights up at once; tapping the song that is already current toggles pause/play. */
    if (isCur(tr)) { M.toggle(); refreshNow(); return; }
    const host = row.parentNode; if (host) host.querySelectorAll('.vnm-row.cur').forEach(r => r.classList.remove('cur'));
    row.classList.add('cur'); try { navigator.vibrate && navigator.vibrate(6); } catch (_) {}
    if (row.dataset.src === 'lib' || row.dataset.src === 'srch') playOne(t.list, t.i); else M.setQueue(t.list, t.i);
    openVideo();
  }

  /* =========================================================
     v90: share a song — in a chat, mentioned to a person, as a story, as a listen-together request, or as a copied link.
     A chat message carries the marker + a small JSON card (title, artist, cover, id, link, note). The card plays inside the app.
  ========================================================= */
  const SONG_MARK = '[vn-song]';
  const songOnline = tr => !!tr && ((tr.k === 'y' && /^[\w-]{11}$/.test(tr.id || '')) || (tr.k === 'a' && (!!tr.sid || /^https:\/\//i.test(tr.url || ''))));
  function songLink(tr) {
    if (!tr) return '';
    if (tr.k === 'y') return 'https://youtu.be/' + encodeURIComponent(tr.id);
    if (tr.src === 'saavn' || tr.sid) {
      try { const u = new URL(tr.page || ''); if (u.protocol === 'https:' && /(^|\.)jiosaavn\.com$/i.test(u.hostname)) return u.href; } catch (_) {}
      return 'https://www.jiosaavn.com/search/' + encodeURIComponent(((tr.title || '') + ' ' + (tr.artist || '')).trim());
    }
    return /^https:\/\//i.test(tr.url || '') ? tr.url : '';
  }
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (_) {}
    try { const a = document.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; document.body.appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove(); return !!ok; } catch (_) { return false; }
  }
  async function copySongLink(tr) {
    const l = songLink(tr); if (!l) return toast('This song has no link to copy.', 'warning');
    toast((await copyText(l)) ? 'Song link copied' : 'Couldn’t copy automatically. Open the song on JioSaavn and copy from there.', 'warning');
  }
  const shareItems = tr => {
    if (!songOnline(tr)) return [];
    const it = [['Share in chat…', () => shareSheet(tr, 'chat')], ['Mention to a person…', () => shareSheet(tr, 'mention')]];
    if (window.VNTogether && VNTogether.requestSong) it.push(['Request listen together…', () => VNTogether.requestSong(tr)]);
    if (window.VNStories && VNStories.composeSong) it.push(['Add to story', () => VNStories.composeSong(tr)]);
    it.push(['Copy song link', () => copySongLink(tr)]);
    return it;
  };
  /* v161: share sheet for any song (scroll music rail, player): this phone's own share menu, a chat, a person, a story, or the link */
  function shareSong(tr) {
    if (!songOnline(tr)) return toast('Only online songs can be shared.', 'warning');
    const l = songLink(tr), items = [];
    if (navigator.share && l) items.push(['Share with another app…', () => { try { navigator.share({ title: tr.title || 'Song', text: (tr.title || 'Song') + (tr.artist ? ' — ' + String(tr.artist).split(',')[0] : ''), url: l }).catch(() => {}); } catch (_) {} }]);
    items.push(...shareItems(tr)); sheet('Share “' + (tr.title || 'song') + '”', items);
  }
  /* v163: spatial audio picker */
  /* static stage diagrams: head in the middle, the sound placed around it (no animation) */
  const SP_ART = {
    off: '<circle cx="40" cy="30" r="5" class="h"/><circle cx="14" cy="30" r="4"/><circle cx="66" cy="30" r="4"/>',
    auto: '<circle cx="40" cy="30" r="5" class="h"/><path d="M12 30a28 20 0 0 1 56 0" class="l"/><path d="M22 30a18 12 0 0 1 36 0" class="l"/><circle cx="40" cy="10" r="3"/>',
    wide: '<circle cx="40" cy="34" r="5" class="h"/><circle cx="8" cy="22" r="4"/><circle cx="72" cy="22" r="4"/><path d="M12 22h16M52 22h16" class="l"/>',
    surround: '<circle cx="40" cy="40" r="5" class="h"/><circle cx="20" cy="14" r="4"/><circle cx="60" cy="14" r="4"/><path d="M24 17l12 19M56 17L44 36" class="l"/>',
    '8d': '<circle cx="40" cy="30" r="5" class="h"/><ellipse cx="40" cy="30" rx="26" ry="18" class="l"/><circle cx="66" cy="30" r="4"/><circle cx="14" cy="30" r="2.5"/><circle cx="40" cy="12" r="2.5"/>',
    hall: '<rect x="8" y="6" width="64" height="48" rx="6" class="l"/><rect x="20" y="16" width="40" height="28" rx="4" class="l"/><circle cx="40" cy="30" r="5" class="h"/>'
  };
  function spatialSheet() {
    const S = M.spatial; if (!S) return;
    const old = $('vnmSpSheet'); if (old) old.remove();
    const cur = S.mode(), el = document.createElement('div'); el.id = 'vnmSpSheet'; el.className = 'vnm-spsheet';
    el.innerHTML = '<div class="vnm-spbox" role="dialog" aria-label="Spatial audio"><h3>Spatial audio</h3><p>Headphones give the full effect.</p><div class="vnm-spgrid">' +
      S.modes.map(([k, n, t]) => `<button data-k="${k}" class="${cur === k ? 'on' : ''}" aria-pressed="${cur === k}"><svg viewBox="0 0 80 60" aria-hidden="true">${SP_ART[k] || ''}</svg><b>${esc(n)}</b><small>${esc(t)}</small></button>`).join('') + '</div><button class="vnm-spx" data-k="">Done</button></div>';
    document.body.appendChild(el);
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) { if (e.target === el) el.remove(); return; }
      const k = b.dataset.k; if (!k) { el.remove(); return; }
      M.setSpatial(k); document.documentElement.dataset.vnmSpatial = k;
      el.querySelectorAll('.vnm-spgrid button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
      const c = M.cur(), n = (S.modes.find(x => x[0] === k) || [0, k])[1];
      if (k !== 'off' && c && c.k === 'a' && c.src !== 'local' && !S.online() && !(window.VNSaavn && VNSaavn.proxyState && VNSaavn.proxyState().dl)) toast('Spatial audio for online songs needs this site’s /api/dl route, which isn’t available here. Local songs still work.', 'warn');
      else toast(k === 'off' ? 'Spatial audio off' : n + ' on' + (k === 'auto' ? ' — follows each song’s mood' : ''));
    });
  }
  function chatChoices() {
    const items = (typeof lastLoadedConversationItems !== 'undefined' ? lastLoadedConversationItems : []) || [];
    return items.map(i => {
      const c = i.conversation || {}, o = i.other || {}, group = !!(c.type && c.type !== 'direct');
      return { id: c.id, group, title: group ? (c.name || 'Group') : (o.display_name || o.username || c.name || 'Chat'), username: group ? '' : String(o.username || ''), avatar: group ? c.avatar_url : o.avatar_url, t: i.lastMessage ? new Date(i.lastMessage.created_at).getTime() : 0 };
    }).filter(c => c.id).sort((a, b) => b.t - a.t);
  }
  /* ---------- v97/v101: song clips (any 5-60 s part of a song) ---------- */
  const fmtClip = t => { t = Math.max(0, Math.round(+t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const clipOk = (s, e) => Number.isFinite(s) && Number.isFinite(e) && s >= 0 && e > s && e - s <= 60 && e < 36000;
  async function streamOf(tr) {
    if (tr && (tr.sid || tr.title) && isOnline(tr) && window.VNSaavn) { try { const r = await VNSaavn.resolveTrack(tr); if (r && r.url) return r.url; } catch (_) {} }
    return tr && /^https:\/\//i.test(tr.url || '') ? tr.url : '';
  }
  /* resolves { s, e } for a clip, null for the whole song, false when cancelled.
     v101: the clip can start ANYWHERE in the song (slider over the whole length, typed m:ss, or "use where it is playing now"), 5-60 s long. */
  function clipPicker(tr, cur) {
    return new Promise(resolve => {
      const old = $('vnClip'); if (old) old.remove();
      const yt = tr.k === 'y', playing = (() => { try { const c = M.cur && M.cur(); return c && (c.id === tr.id || (c.sid && c.sid === tr.sid)) ? c : null; } catch (_) { return null; } })();
      const has = cur && clipOk(cur.s, cur.e);
      let dur = +tr.dur > 0 ? +tr.dur : 0; if (!dur && playing) { try { dur = +M.dur() || +playing.dur || 0; } catch (_) {} }
      const guess = () => dur || 600;                                        /* length unknown (YouTube): allow the first 10 min until the player tells us */
      let len = has ? Math.round(cur.e - cur.s) : 15, start = has ? Math.round(cur.s) : (dur ? Math.round(dur * 0.3) : 0), done = false;
      const o = document.createElement('div'); o.id = 'vnClip'; o.className = 'vnm-sheet vnclip-ov';
      o.innerHTML = `<div class="vnm-sheet-b vnclip" role="dialog" aria-label="Pick a clip"><div class="vnclip-grip" aria-hidden="true"></div>
        <div class="vnclip-top"><span class="vnsg-cv">${tr.cover ? `<img alt="" referrerpolicy="no-referrer" src="${esc(tr.cover)}">` : '♪'}</span><span class="vnsg-tx"><b>${esc(tr.title || 'Song')}</b><small>${esc(tr.artist || '')}</small></span><b id="vnClipRange" class="vnclip-chip"></b></div>
        <div class="vnclip-wave" id="vnClipWave" aria-hidden="true"><canvas class="vnclip-cv" id="vnClipCv"></canvas><div class="vnclip-win" id="vnClipWin"><i class="vnclip-h l"></i><i class="vnclip-h r"></i></div><i class="vnclip-head" id="vnClipHead" hidden></i></div>
        <div class="vnclip-times"><span id="vnClipFrom">0:00</span><span class="vnclip-hint">Drag the waveform to choose the part</span><span id="vnClipTotal"></span></div>
        <input id="vnClipStart" class="vnclip-sr" type="range" min="0" max="180" step="1" value="0" aria-label="Where the clip starts">
        <input id="vnClipLen" class="vnclip-sr" type="range" min="5" max="60" step="1" value="15" aria-label="Clip length in seconds">
        <div class="vnclip-len" role="group" aria-label="Clip length">${[10, 15, 30, 60].map(n => `<button type="button" data-len="${n}">${n} s</button>`).join('')}</div>
        <div class="vnclip-at"><label for="vnClipAt">Start at</label><button type="button" class="vnclip-nd" data-nudge="-1" aria-label="Start one second earlier">−1 s</button><input id="vnClipAt" class="vnclip-in" type="text" inputmode="numeric" autocomplete="off" placeholder="m:ss" maxlength="7" aria-label="Start time, minutes and seconds"><button type="button" class="vnclip-nd" data-nudge="1" aria-label="Start one second later">+1 s</button><button type="button" id="vnClipNow"${playing ? '' : ' hidden'}>Use playing position</button></div>
        <div class="vnclip-bt"><button type="button" id="vnClipPv" class="vnclip-play"${yt ? ' disabled' : ''} aria-label="Preview the clip">▶ Preview</button><button type="button" id="vnClipFull">Whole song</button><button type="button" id="vnClipUse" class="go">Done</button></div>
        ${yt ? '<p class="vnclip-note">Preview isn’t available for YouTube songs. The clip still plays only that part.</p>' : '<p class="vnclip-note">The clip loops while you choose, so you hear exactly what you will send.</p>'}</div>`;
      const q = x => o.querySelector(x), range = q('#vnClipStart'), lenR = q('#vnClipLen'), at = q('#vnClipAt'), wave = q('#vnClipWave'), win = q('#vnClipWin'), head = q('#vnClipHead'), cv = q('#vnClipCv'), cx = cv.getContext ? cv.getContext('2d') : null;
      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
      /* v115: Instagram style. The waveform scrolls under a FIXED window, so the window always shows exactly the clip.
         It is zoomed to the clip length (about 3-24 px per second) so one second is always at least 3 px: dragging is precise.
         The wave is a stable pseudo-waveform per song (the real audio is never decoded, which would cost the whole file in data). */
      const seed = String(tr.id || tr.sid || tr.title || 'x'); let hs = 7; for (let i = 0; i < seed.length; i++) hs = (hs * 31 + seed.charCodeAt(i)) | 0;
      const ampAt = k => { const e = 0.5 + 0.5 * Math.sin(k * 0.021 + hs * 0.0013) * Math.sin(k * 0.0057 + hs * 0.0007), n = Math.abs(Math.sin(k * 12.9898 + hs) * 43758.5453) % 1, b = Math.sin(k * 0.52) * 0.5 + 0.5; return 0.18 + 0.82 * Math.min(1, e * 0.55 + n * 0.3 + b * 0.25); };
      const dpr = Math.min(2, window.devicePixelRatio || 1); let geo = { W: 320, pps: 8, winL: 0 }, sf = start, accent = '#6d5ef7';
      const measure = () => { const W = Math.max(200, wave.clientWidth || 320), pps = clamp(W * 0.62 / len, 3, 24); geo = { W, pps, winL: (W - len * pps) / 2 }; };
      const maxStart = () => Math.max(0, Math.floor(guess() - len));
      const parseAt = v => { v = String(v || '').trim(); if (!v) return NaN; const m = v.split(':'); if (m.length > 2 || m.some(x => !/^\d{1,5}$/.test(x))) return NaN; return m.length === 2 ? (+m[0]) * 60 + (+m[1]) : +m[0]; };
      const draw = () => {
        if (!cx) return; const H = wave.clientHeight || 104, W = geo.W, G = guess(), pps = geo.pps, winL = geo.winL, end = winL + len * pps;
        if (cv.__w !== W || cv.__h !== H) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; cv.__w = W; cv.__h = H; try { accent = getComputedStyle(o).getPropertyValue('--vn-accent').trim() || accent; } catch (_) {} }
        cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
        const mid = (H - 26) / 2 + 4, maxH = H - 38;
        for (let x = 1; x < W; x += 3) {
          const t = sf + (x - winL) / pps; if (t < 0 || t > G) continue;
          const h = Math.max(4, ampAt(Math.floor(t * 4)) * maxH);
          cx.fillStyle = x >= winL && x <= end ? accent : 'rgba(127,127,127,.45)'; cx.fillRect(x, mid - h / 2, 2, h);
        }
        /* ruler: a tick for every second (every 5 s when zoomed out) with times, so the exact second can be read off */
        const step = pps >= 7 ? 1 : 5, lab = pps >= 12 ? 5 : pps >= 6 ? 10 : 30, t0 = Math.max(0, Math.ceil(sf - winL / pps)), t1 = Math.min(Math.floor(G), Math.floor(sf + (W - winL) / pps));
        cx.fillStyle = 'rgba(127,127,127,.7)'; cx.font = '10px system-ui,sans-serif'; cx.textAlign = 'center';
        for (let t = t0 - (t0 % step); t <= t1; t += step) {
          if (t < 0) continue; const x = Math.round(winL + (t - sf) * pps), big = t % lab === 0;
          cx.fillRect(x, H - (big ? 17 : 12), 1, big ? 6 : 3); if (big && x > 14 && x < W - 14) cx.fillText(fmtClip(t), x, H - 3);
        }
      };
      const paint = (skipAt, keepF) => {
        const maxLen = Math.max(5, Math.min(60, Math.floor(guess())));
        len = clamp(Math.round(len), 5, maxLen); start = clamp(Math.round(start), 0, maxStart()); if (!keepF) sf = start;
        measure();
        range.max = String(maxStart()); range.value = String(start); lenR.value = String(len);
        q('#vnClipFrom').textContent = fmtClip(start); q('#vnClipRange').textContent = fmtClip(start) + ' – ' + fmtClip(start + len); q('#vnClipTotal').textContent = dur ? fmtClip(dur) : '';
        if (!skipAt) at.value = fmtClip(start);
        win.style.left = geo.winL + 'px'; win.style.width = (len * geo.pps) + 'px';
        draw();
        o.querySelectorAll('[data-len]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.len === len)));
      };
      /* ---- preview: loops the chosen part, jumps with the window ---- */
      let pa = null, raf = 0, pvOn = !yt, wasPlaying = false, drag = null, rs = 0, resumeAfter = false;
      const setPvBtn = () => { const b = q('#vnClipPv'); if (b) b.textContent = pa && !pa.paused ? '■ Stop' : '▶ Preview'; };
      const tick = () => {
        raf = 0; if (!pa || pa.paused || done) { head.hidden = true; return; }
        const e = start + len; if (pa.currentTime >= e - 0.04 || pa.currentTime < start - 0.5) { try { pa.currentTime = start; } catch (_) {} }
        const x = geo.winL + (clamp(pa.currentTime, start, e) - start) * geo.pps; head.hidden = false; head.style.transform = 'translateX(' + x + 'px)'; raf = requestAnimationFrame(tick);
      };
      const stopPv = () => { cancelAnimationFrame(raf); raf = 0; clearTimeout(rs); if (pa) { try { pa.pause(); } catch (_) {} } head.hidden = true; setPvBtn(); };
      const seekPv = () => { if (pa && !pa.paused) { try { pa.currentTime = start; } catch (_) {} } };
      const playPv = async (quiet) => {
        if (yt || done) return false;
        if (!pa) {
          const url = await streamOf(tr); if (done) return false;
          if (!url) { if (!quiet) toast('This song can’t be previewed right now.', 'warning'); return false; }
          if (!pa) {
            pa = new Audio(); pa.preload = 'auto'; pa.src = url;
            pa.addEventListener('loadedmetadata', () => { if (!dur && pa.duration > 0 && isFinite(pa.duration)) { dur = pa.duration; if (!has) start = Math.round(dur * 0.3); paint(); seekPv(); } });
            pa.addEventListener('ended', () => { try { pa.currentTime = start; pa.play(); } catch (_) {} });
          }
        }
        try { if (M.playing && M.playing()) { M.pause(); wasPlaying = true; } } catch (_) {}          /* never two songs at once */
        try { pa.currentTime = start; } catch (_) {}
        try { await pa.play(); } catch (_) { setPvBtn(); if (!quiet) toast('Tap Preview again to play.', 'warning'); return false; }
        setPvBtn(); if (!raf) raf = requestAnimationFrame(tick); return true;
      };
      /* drag the waveform under the fixed window; the preview pauses while dragging and restarts at the new spot */
      wave.addEventListener('pointerdown', e => {
        if (e.button > 0) return; drag = { x: e.clientX, f: sf };
        try { wave.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); wave.classList.add('drag');
        resumeAfter = !!(pa && !pa.paused); if (resumeAfter) stopPv();
      });
      wave.addEventListener('pointermove', e => {
        if (!drag) return; sf = clamp(drag.f - (e.clientX - drag.x) / geo.pps, 0, maxStart()); start = Math.round(sf); paint(false, true);
      });
      const endDrag = () => { if (!drag) return; drag = null; wave.classList.remove('drag'); sf = start; paint(); if (resumeAfter || pvOn) { resumeAfter = false; playPv(true); } };
      wave.addEventListener('pointerup', endDrag); wave.addEventListener('pointercancel', endDrag);
      wave.addEventListener('wheel', e => { e.preventDefault(); const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (!d) return; start += d > 0 ? 1 : -1; paint(); seekPv(); }, { passive: false });
      const onResize = () => paint(true); window.addEventListener('resize', onResize);
      const finish = v => { if (done) return; done = true; stopPv(); window.removeEventListener('resize', onResize); if (pa) { try { pa.removeAttribute('src'); pa.load(); } catch (_) {} pa = null; } o.remove(); try { VNBack.pop('music-clip'); } catch (_) {} if (wasPlaying) { try { M.play(); } catch (_) {} } resolve(v); };
      range.addEventListener('input', () => { start = +range.value; paint(); seekPv(); });
      lenR.addEventListener('input', () => { len = +lenR.value; paint(); seekPv(); });
      at.addEventListener('input', () => { const v = parseAt(at.value); if (Number.isFinite(v)) { start = v; paint(true); seekPv(); } });
      at.addEventListener('blur', () => paint());
      o.addEventListener('click', async e => {
        if (e.target === o) return finish(false);
        const lb = e.target.closest('[data-len]'); if (lb) { len = +lb.dataset.len; paint(); seekPv(); return; }
        const nd = e.target.closest('[data-nudge]'); if (nd) { start += +nd.dataset.nudge; paint(); seekPv(); return; }
        if (e.target.closest('#vnClipNow')) { try { start = Math.floor(M.time() || 0); } catch (_) {} paint(); seekPv(); return; }
        if (e.target.closest('#vnClipFull')) return finish(null);
        if (e.target.closest('#vnClipUse')) { const s = Math.round(start); return finish({ s: s, e: s + Math.round(len) }); }
        if (e.target.closest('#vnClipPv')) {
          if (pa && !pa.paused) { pvOn = false; stopPv(); return; }
          pvOn = true; await playPv(false);
        }
      });
      document.body.appendChild(o); paint();
      try { VNBack.push('music-clip', () => finish(false)); } catch (_) {}
      /* start listening at once (the real length of the song arrives with the audio, so the window cannot run past its end) */
      if (!yt) playPv(true);
    });
  }
  /* one clip watcher: plays only the chosen part through the normal player, then pauses */
  let clipWatch = 0;
  function playClip(tr, s, e) {
    clearInterval(clipWatch); M.setQueue([tr], 0);
    let n = 0, sought = false; const id = M.cur && M.cur() ? M.cur().id : null;
    clipWatch = setInterval(() => {
      const c = M.cur && M.cur(); n++;
      if (n > 400 || !c || (id && c.id !== id)) { clearInterval(clipWatch); return; }
      if (!M.playing()) return;
      if (!sought) { sought = true; try { if (M.time() < s - 1 || M.time() > e) M.seek(s); } catch (_) {} return; }
      if (M.time() >= e) { clearInterval(clipWatch); try { M.pause(); } catch (_) {} }
    }, 250);
  }
  async function sendSong(conv, tr, note, clip) {
    const sbc = typeof supabaseClient !== 'undefined' ? supabaseClient : null, me = typeof currentProfile !== 'undefined' ? currentProfile : null;
    if (!sbc || !me) { toast('Sign in first.', 'warning'); return false; }
    const j = { t: String(tr.title || 'Song').slice(0, 90), a: String(tr.artist || '').slice(0, 70) };
    if (/^https:\/\//i.test(tr.cover || '') && tr.cover.length < 300) j.c = tr.cover;
    if (tr.k === 'y') j.y = tr.id; else if (tr.sid) j.s = String(tr.sid).slice(0, 40);
    const l = songLink(tr); if (l && l.length < 400) j.p = l;
    if (note) j.n = note.slice(0, 160);
    if (clip && clipOk(clip.s, clip.e)) { j.cs = Math.round(clip.s); j.ce = Math.round(clip.e); }
    const { error } = await sbc.from('messages').insert({ conversation_id: conv.id, sender_id: me.id, content: SONG_MARK + JSON.stringify(j), message_type: 'text' });
    if (error) { console.error(error); toast('Couldn’t send the song. Check your connection and try again.', 'warning'); return false; }
    return true;
  }
  function shareSheet(tr, mode, only) {
    if (!songOnline(tr)) return toast('Only online songs (JioSaavn or YouTube) can be shared.', 'warning');
    const old = $('vnmShare'); if (old) old.remove();
    const mention = mode === 'mention';
    const o = document.createElement('div'); o.id = 'vnmShare'; o.className = 'vnm-sheet vnsg-ov';
    const shut = () => { o.remove(); try { VNBack.pop('music-share'); } catch (_) {} };
    o.innerHTML = `<div class="vnm-sheet-b vnsg" role="dialog" aria-label="${mention ? 'Mention song to a person' : 'Share song in chat'}"><div class="vnm-sheet-h">${mention ? 'Mention to a person' : 'Share in chat'}</div>
      <div class="vnsg-song"><span class="vnsg-cv">${tr.cover ? `<img alt="" referrerpolicy="no-referrer" src="${esc(tr.cover)}">` : '♪'}</span><span class="vnsg-tx"><b>${esc(tr.title || 'Song')}</b><small>${esc(tr.artist || '')}</small></span></div>
      <button type="button" id="vnsgClip" class="vnsg-clip">✂ Clip: whole song</button>
      <input id="vnsgNote" class="vnsg-in" type="text" maxlength="140" autocomplete="off" placeholder="${mention ? 'Say something about it (optional)' : 'Add a note (optional)'}" aria-label="Note">
      <input id="vnsgQ" class="vnsg-in" type="search" autocomplete="off" placeholder="${mention ? 'Search people' : 'Search chats'}" aria-label="Search">
      <div class="vnsg-list" id="vnsgList"></div></div>`;
    const list = o.querySelector('#vnsgList'), qIn = o.querySelector('#vnsgQ'), noteIn = o.querySelector('#vnsgNote');
    let clip = null; const clipBtn = o.querySelector('#vnsgClip');
    clipBtn.addEventListener('click', async () => { const r = await clipPicker(tr, clip); if (r === false) return; clip = r; clipBtn.textContent = clip ? '✂ Clip: ' + fmtClip(clip.s) + ' – ' + fmtClip(clip.e) : '✂ Clip: whole song'; clipBtn.classList.toggle('on', !!clip); });
    let rows = chatChoices().filter(c => mention ? !c.group : true);
    if (only && only.id) { rows = rows.filter(c => c.id === only.id); if (!rows.length) rows = [{ id: only.id, group: false, title: (document.getElementById('chatTitle') && document.getElementById('chatTitle').textContent.trim()) || 'This chat', username: '', avatar: '' }]; qIn.hidden = true; }   /* v101: sent from inside a chat */
    const draw = () => {
      const q = qIn.value.trim().toLowerCase(), f = rows.filter(c => !q || c.title.toLowerCase().includes(q) || c.username.toLowerCase().includes(q));
      list.innerHTML = f.length ? f.map(c => `<button type="button" class="vnsg-row" data-id="${esc(c.id)}"><span class="vnsg-av">${c.avatar ? `<img alt="" src="${esc(c.avatar)}">` : esc(c.title.slice(0, 1).toUpperCase())}</span><span class="vnsg-n">${esc(c.title)}</span><small>${c.group ? 'Group' : (mention && c.username ? '@' + esc(c.username) : '')}</small><span class="vnsg-send">Send</span></button>`).join('') : `<p class="vnm-note">${mention ? 'No people found. Start a chat from People first.' : 'No chats found.'}</p>`;
    };
    qIn.addEventListener('input', draw); draw();
    o.addEventListener('click', async e => {
      if (e.target === o) return shut();
      const b = e.target.closest('.vnsg-row'); if (!b || b.disabled) return;
      const c = rows.find(x => x.id === b.dataset.id); if (!c) return;
      let note = noteIn.value.trim();
      if (mention && c.username) note = ('@' + c.username + ' ' + note).trim();
      b.disabled = true; b.classList.add('busy');
      const ok = await sendSong(c, tr, note, clip);
      b.disabled = false; b.classList.remove('busy');
      if (ok) { shut(); toast((mention ? 'Mentioned to ' : 'Sent to ') + c.title); }
    });
    document.body.appendChild(o);
    try { VNBack.push('music-share', () => o.remove()); } catch (_) {}
  }
  /* ---------- v101: share a song clip from inside a chat ---------- */
  /* suggestions follow the music languages chosen in Settings (VNSaavn.homeLangs); trending + newest per language, mixed so every language shows */
  const SUGG_TTL = 15 * 60 * 1000, suggCache = {};
  async function suggestionsFor(langs) {
    const key = langs.join('|'), hit = suggCache[key]; if (hit && Date.now() - hit.t < SUGG_TTL) return hit.items;
    const per = await Promise.all(langs.map(async l => {
      const rs = await Promise.all([VNSaavn.trending(l).catch(() => null), VNSaavn.latest(l).catch(() => null)]);
      const out = []; const a = rs[0] && rs[0].ok ? rs[0].items : [], b = rs[1] && rs[1].ok ? rs[1].items : [];
      for (let i = 0; i < Math.max(a.length, b.length) && out.length < 14; i++) { if (a[i]) out.push(a[i]); if (b[i]) out.push(b[i]); }
      return out.filter(t => t && (t.lang ? t.lang.toLowerCase() === l.toLowerCase() : true)).map(t => Object.assign({}, t, { _l: l }));
    }));
    const seen = new Set(), mixed = [];
    for (let i = 0; i < 14; i++) per.forEach(list => { const t = list[i]; if (t && !seen.has(t.id)) { seen.add(t.id); mixed.push(t); } });
    if (mixed.length) suggCache[key] = { t: Date.now(), items: mixed };
    return mixed;
  }
  function pickSong(conv, cb) {                /* v103: cb(track|null) = just choose a song (used by vn-apologies); no cb = share it in a chat */
    if (!window.VNSaavn) return toast('Music is still loading. Try again in a moment.', 'warning');
    const old = $('vnmPick'); if (old) old.remove();
    const langs = (VNSaavn.homeLangs && VNSaavn.homeLangs()) || [VNSaavn.getLang()];
    const o = document.createElement('div'); o.id = 'vnmPick'; o.className = 'vnm-sheet vnsg-ov';
    let chosen = false; const cancel = () => { if (cb && !chosen) { chosen = true; cb(null); } };
    const shut = () => { o.remove(); try { VNBack.pop('music-pick'); } catch (_) {} cancel(); };
    o.innerHTML = `<div class="vnm-sheet-b vnsg" role="dialog" aria-label="${cb ? 'Pick a song' : 'Share a song clip'}"><div class="vnm-sheet-h">${cb ? 'Pick a song' : 'Share a song clip'}</div>
      <input id="vnpQ" class="vnsg-in" type="search" autocomplete="off" placeholder="Search any song" aria-label="Search songs">
      <div class="vnpick-chips" id="vnpChips" role="group" aria-label="Suggestion language"></div>
      <div class="vnsg-list" id="vnpList" aria-live="polite"></div></div>`;
    const list = o.querySelector('#vnpList'), chips = o.querySelector('#vnpChips'), qIn = o.querySelector('#vnpQ');
    let sugg = [], lang = '', tok = 0, timer = 0;
    const row = t => `<button type="button" class="vnsg-row vnpick-row" data-id="${esc(t.id)}"><span class="vnsg-av">${t.cover ? `<img alt="" referrerpolicy="no-referrer" loading="lazy" src="${esc(t.cover)}">` : '♪'}</span><span class="vnsg-n">${esc(t.title)}</span><small>${esc(t.artist || '')}${t.lang ? ' · ' + esc(t.lang) : ''}</small><span class="vnsg-send">Clip</span></button>`;
    let shown = [];
    const paint = (items, empty) => { shown = items; list.innerHTML = items.length ? items.map(row).join('') : `<p class="vnm-note">${esc(empty || 'Nothing to show.')}</p>`; };
    const showSugg = () => { const f = lang ? sugg.filter(t => t._l === lang) : sugg; paint(f, 'Loading suggestions…'); };
    chips.innerHTML = (langs.length > 1 ? ['All'].concat(langs) : []).map((l, i) => `<button type="button" class="vnpick-chip" data-l="${i ? esc(l) : ''}" aria-pressed="${i === 0}">${esc(l)}</button>`).join('');
    chips.hidden = langs.length < 2;
    const loadSugg = async () => {
      const my = ++tok; paint([], 'Loading ' + langs.join(', ') + ' suggestions…');
      let items = []; try { items = await suggestionsFor(langs); } catch (_) {}
      if (my !== tok || qIn.value.trim().length >= 2) return;
      sugg = items; items.length ? showSugg() : paint([], navigator.onLine === false ? 'You are offline.' : 'Suggestions are unavailable right now. Search for a song instead.');
    };
    const search = async () => {
      const v = qIn.value.trim(), my = ++tok;
      if (v.length < 2) { chips.hidden = langs.length < 2; return sugg.length ? showSugg() : loadSugg(); }
      chips.hidden = true; paint([], 'Searching…');
      let r = null; try { r = await VNSaavn.search(v, { limit: 20 }); } catch (_) {}
      if (my !== tok) return;
      paint(r && r.ok ? r.items.filter(songOnline) : [], r && r.ok ? 'No songs found.' : ((r && r.msg) || 'Search is unavailable right now.'));
    };
    qIn.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 300); });
    o.addEventListener('click', e => {
      if (e.target === o) return shut();
      const c = e.target.closest('.vnpick-chip'); if (c) { lang = c.dataset.l; chips.querySelectorAll('.vnpick-chip').forEach(b => b.setAttribute('aria-pressed', String(b === c))); showSugg(); return; }
      const b = e.target.closest('.vnpick-row'); if (!b) return;
      const t = shown.find(x => x.id === b.dataset.id); if (!t) return;
      if (cb) { chosen = true; o.remove(); try { VNBack.pop('music-pick'); } catch (_) {} cb(t); return; }
      shut(); shareSheet(t, 'chat', conv || null);
    });
    document.body.appendChild(o);
    try { VNBack.push('music-pick', () => { o.remove(); cancel(); }); } catch (_) {}
    loadSugg();
  }
  /* chat menu (⋮) -> "Share a song clip" */
  function addChatMenu() {
    const dd = document.getElementById('chatDropdown'); if (!dd || document.getElementById('vnSongClipItem')) return !!document.getElementById('vnSongClipItem');
    const b = document.createElement('button'); b.type = 'button'; b.id = 'vnSongClipItem';
    b.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg> Share a song clip';
    b.addEventListener('click', () => { dd.classList.remove('show'); pickSong(typeof currentConversation !== 'undefined' ? currentConversation : null); });
    dd.insertBefore(b, dd.firstChild); return true;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addChatMenu, { once: true }); else addChatMenu();

  /* the card inside the chat */
  const parseSong = text => { if (typeof text !== 'string' || !text.startsWith(SONG_MARK)) return null; try { const j = JSON.parse(text.slice(SONG_MARK.length)); return j && typeof j === 'object' && (j.s || j.y) ? j : null; } catch (_) { return null; } };
  const trackOfCard = j => j.y ? { k: 'y', id: String(j.y), title: j.t || '', artist: j.a || '', cover: j.c || '', dur: 0 }
    : { k: 'a', src: 'saavn', id: 'sv:' + j.s, sid: String(j.s), url: '', title: j.t || '', artist: j.a || '', album: '', cover: j.c || '', dur: 0, lang: '', year: '', date: '', page: j.p || '', mood: '' };
  function decorateSong(row, message, j) {
    const text = row.querySelector('.message-text'); if (!text) return;
    const card = document.createElement('div'); card.className = 'vnsong-card';
    const cover = /^https:\/\//i.test(j.c || '') ? j.c : '';
    if (cover) card.style.setProperty('--cv', 'url("' + cover.replace(/["\\\n()]/g, '') + '")');
    card.innerHTML = `<div class="vnsong-top"><span class="vnsong-eq" aria-hidden="true"><u></u><u></u><u></u></span><small>Shared song</small></div><div class="vnsong-main"><span class="vnsong-cv">${cover ? `<img loading="lazy" alt="" referrerpolicy="no-referrer" src="${esc(cover)}">` : '♪'}</span><span class="vnsong-tx"><b>${esc(j.t || 'Song')}</b><small>${esc(j.a || '')}</small></span></div>${j.n ? `<p class="vnsong-note">${esc(j.n)}</p>` : ''}${clipOk(+j.cs, +j.ce) ? `<span class="vnsong-clip">✂ Clip ${fmtClip(+j.cs)} – ${fmtClip(+j.ce)}</span>` : ''}<div class="vnsong-bt"><button type="button" data-sg="play">${ic('play')} ${clipOk(+j.cs, +j.ce) ? 'Play clip' : 'Play'}</button><button type="button" data-sg="tog">Listen together</button><button type="button" data-sg="link">Copy link</button></div>`;
    card.addEventListener('click', e => {
      const b = e.target.closest('[data-sg]'); if (!b) return; e.stopPropagation();
      const tr = trackOfCard(j);
      if (b.dataset.sg === 'play' && clipOk(+j.cs, +j.ce)) { playClip(tr, +j.cs, +j.ce); if (tr.k === 'y' && window.VNMusicUI) { try { VNMusicUI.nowPlaying(); } catch (_) {} } }
      else if (b.dataset.sg === 'play') { M.setQueue([tr], 0); if (tr.k === 'y' && window.VNMusicUI) { try { VNMusicUI.nowPlaying(); } catch (_) {} } }
      else if (b.dataset.sg === 'tog') { if (window.VNTogether && VNTogether.requestSong) VNTogether.requestSong(tr, message.conversation_id); }
      else copySongLink(tr);
    });
    text.replaceChildren(card); row.querySelectorAll('.link-embed').forEach(n => n.remove());
  }
  function wrapChat() {
    const prev = window.createMessageElement;
    if (typeof prev !== 'function') return false;
    if (prev.__vnsong) return true;
    const w = function (message) {
      const row = prev.apply(this, arguments);
      try { const j = message && !message.is_deleted && parseSong(message.content); if (j) decorateSong(row, message, j); } catch (e) { console.error('[music] song card', e); }
      return row;
    };
    w.__vnsong = true; window.createMessageElement = w; return true;
  }
  if (!wrapChat()) document.addEventListener('DOMContentLoaded', wrapChat, { once: true });
  window.VNSongShare = { pick: pickSong, pickTrack: () => window.VNSaavn ? new Promise(res => pickSong(null, res)) : (toast('Music is still loading. Try again in a moment.', 'warning'), Promise.resolve(null)), suggestionsFor: suggestionsFor, clipPicker: clipPicker, clipOk: clipOk, fmtClip: fmtClip, share: shareSheet, copyLink: copySongLink, link: songLink, parse: parseSong };

  /* YouTube songs play in a real video player: show it (and give the tap-to-start fallback) instead of hiding it */
  function openVideo() { const c = M.cur(); if (c && c.k === 'y' && V.open) showNP(); }
  function rowMenu(row) {
    const t = trackFromRow(row); if (!t || t.q) return; const tr = t.list[t.i]; if (!tr) return;
    const items = [['Play next', () => { M.addNext(tr); toast('Playing next'); }], ['Add to queue', () => { M.addEnd(tr); toast('Added to queue'); }], ['Add to playlist…', () => plSheet(tr)], ['Change mood…', () => moodSheet(tr)], [isFav(tr) ? 'Remove from Favorites' : 'Add to Favorites', () => { const on = toggleFav(tr); toast(on ? 'Added to Favorites' : 'Removed from Favorites'); if (V.tab === 'favs') render(); }]];
    items.push(...shareItems(tr));
    if (row.dataset.src === 'pl') items.push(['Remove from playlist', () => { M.pl.removeAt(V.plId, t.i); render(); }]);
    if (tr.k === 'y') items.push(['Open on YouTube', () => openYt(tr)]); else if (M.policy.allow_downloads !== false) { items.push([isOnline(tr) ? 'Download song' : 'Download audio file', () => dl(tr)]); }
    if (tr.k === 'a' && M.policy.allow_downloads !== false) items.push(['Save to my library' + (isOnline(tr) ? ' (offline)' : ''), () => saveLib(tr)]);
    if (isY(tr)) items.push(['Open on YouTube Music', () => openYtm(tr)]); else if (tr.src === 'saavn') items.push(['Open on JioSaavn', () => openSaavn(tr)]);
    items.splice(2, 0, ...radioItems(tr));
    if (tr.k === 'l' && row.dataset.src !== 'pl') items.push(['Remove from library', async () => { if (await dlgConfirm('Remove from library?', 'The file itself is not deleted.', 'Remove', true)) { await M.removeSong(tr.id); } }]);
    sheet(tr.title || 'Song', items);
  }
  const openYt = tr => { try { window.open('https://www.youtube.com/watch?v=' + encodeURIComponent(tr.id), '_blank', 'noopener'); } catch (_) {} };
  async function saveLib(tr) { busy('Saving…'); const r = await M.saveToLibrary(tr); busy(''); toast(r.ok ? (r.added ? 'Saved to your library — plays offline' : 'Already in your library') : 'That server doesn’t allow saving this song. Try Download instead.', r.ok ? undefined : 'warning'); }
  const openYtm = tr => { const id = String(tr.sid || tr.id || '').replace(/^(yt~|ym:)/, ''); try { window.open('https://music.youtube.com/watch?v=' + encodeURIComponent(id), '_blank', 'noopener'); } catch (_) {} toast('Opened on YouTube Music'); };
  function dlAs(tr) { if (window.VNYTM) VNYTM.downloadDialog(tr, fmt => dl(tr, { fmt })); else dl(tr); }
  /* v158: download tray (progress bars, cancel) */
  function dlTray(list) {
    let t = $('vnmDl'); const act = list.filter(x => x.state !== 'cancelled');
    if (!act.length) { if (t) t.remove(); return; }
    if (!t) { t = document.createElement('div'); t.id = 'vnmDl'; t.className = 'vnm-dl'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t);
      t.addEventListener('click', e => { const b = e.target.closest('[data-dlc]'); if (b) M.dlq.cancel(+b.dataset.dlc); }); }
    const left = act.filter(x => x.state === 'wait' || x.state === 'run').length;
    t.innerHTML = `<div class="vnm-dl-h">${left ? 'Downloading' + (left > 1 ? ' · ' + left + ' left' : '') : 'Downloads'}</div>` + act.slice(0, 4).map(x => {
      const pct = Math.round((x.pct || 0) * 100), st = x.state === 'done' ? 'Saved ✓' : x.state === 'fail' ? 'Failed' : x.state === 'wait' ? 'Waiting' : x.total ? pct + '%' : 'Starting…';
      return `<div class="vnm-dl-r" data-s="${x.state}"><div class="vnm-dl-t"><b>${esc((x.title || 'Song').slice(0, 40))}</b><span>${st}</span></div><i class="vnm-dl-bar"><u style="width:${x.state === 'done' ? 100 : pct}%"></u></i>${x.state === 'run' || x.state === 'wait' ? `<button data-dlc="${x.id}" aria-label="Cancel download">✕</button>` : ''}</div>`;
    }).join('') + (act.length > 4 ? `<div class="vnm-dl-more">+${act.length - 4} more</div>` : '');
  }
  M.on('dl', e => { try { dlTray(e.detail || []); } catch (_) {} });
  async function dl(tr, opt) {
    if (M.policy.allow_downloads === false) { toast('Downloads are switched off by the admin.'); return; }
    const q0 = M.dlq ? M.dlq.list().filter(x => x.state === 'wait' || x.state === 'run').length : 0;
    if (isOnline(tr) && q0) toast('Added to downloads (' + (q0 + 1) + ' in the queue)');
    const r = await M.download(tr, opt);
    if (r.dup || r.err === 'cancelled') return;
    if (r.ok) toast('Saved “' + (tr.title || 'song').slice(0, 28) + '” — check your Downloads'); else if (r.err === 'limit') toast(r.reason === 'daily_limit' ? 'You’ve reached today’s download limit. Try again tomorrow.' : 'Downloads are turned off right now.', 'warning'); else if (r.err === 'rights') toast('This song can’t be downloaded.', 'warning'); else if (r.err === 'cors') toast('That server doesn’t allow saving here — opened the link instead.', 'warning');
    else if (r.err === 'gone') toast('That file isn’t available any more. Refresh your library.', 'warning'); else toast('Couldn’t download this song.', 'warning');
  }
  /* Saavn and YouTube songs are stream-only; local files and direct audio links can be downloaded (unless the admin switched downloads off) */
  const canDownload = c => !!c && c.k !== 'y' && M.policy.allow_downloads !== false;
  function npMenu() {
    const c = M.cur(); if (!c) return; const run = x => { const b = document.createElement('button'); b.dataset.a = x; b.hidden = true; app.appendChild(b); b.click(); b.remove(); };
    const left = M.E.sleepAt ? Math.max(1, Math.round((M.E.sleepAt - Date.now()) / 60000)) : 0;
    const items = [['Add to playlist…', () => plSheet(c)], ['Playback speed · ' + M.P.rate + '×', () => sheet('Playback speed', [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map(r => [r + '×' + (M.P.rate === r ? ' ✓' : ''), () => M.setRate(r)]))],
      ['Sleep timer' + (left ? ' · ' + left + ' min' : ''), () => sheet('Sleep timer', [[left ? 'Turn off' : 'Off ✓', () => M.setSleep(0)], [(M.E.stopAfter ? '✓ ' : '') + 'End of this song', () => { if (!M.E.stopAfter) M.toggleStopAfter(); toast('Will stop after this song'); }]].concat([5, 10, 15, 30, 45, 60, 90].map(n => [n + ' minutes', () => { M.setSleep(n); toast('Sleep timer: ' + n + ' min'); }])))],
      ['Volume · ' + M.P.vol + '%', () => sheet('Volume', [25, 50, 75, 100, 150, 200, 300].filter(v => v <= M.policy.max_volume).map(v => [v + '%' + (M.P.vol === v ? ' ✓' : ''), () => M.setVol(v)]))],
      ['Spatial audio · ' + ((M.spatial && M.spatial.modes.find(x => x[0] === M.spatial.mode()) || [0, 'Off'])[1]), () => spatialSheet()], ['Equaliser · ' + ({ flat: 'Flat', bass: 'Bass', vocal: 'Vocal', treble: 'Treble', acoustic: 'Acoustic' }[M.P.eq] || 'Flat'), () => run('eq')], ['Bass boost · ' + (M.P.bass ? '+' + M.P.bass : 'off'), () => run('bass')], ['Change mood…', () => moodSheet(c)]];
    items.push(...shareItems(c));
    if (M.policy.autoplay !== false) items.push([(M.P.auto === false ? 'Turn on autoplay' : 'Turn off autoplay'), () => run('auto')]);
    items.push([M.E.stopAfter ? 'Keep playing after this song' : 'Stop after this song', () => run('once')]);
    if (c.k === 'y') items.push(['Open on YouTube', () => openYt(c)]);
    else if (canDownload(c)) { items.push([isOnline(c) ? 'Download song' : 'Download audio file', () => dl(c)]); if (c.k === 'a') items.push(['Save to my library' + (isOnline(c) ? ' (offline)' : ''), () => saveLib(c)]); if (isY(c)) items.push(['Open on YouTube Music', () => openYtm(c)]); else if (c.src === 'saavn') items.push(['Open on JioSaavn', () => openSaavn(c)]); }
    else if (isY(c)) items.push(['Open on YouTube Music', () => openYtm(c)]);
    else if (c.src === 'saavn') items.push(['Open on JioSaavn', () => openSaavn(c)]);
    items.push(['Music bar style', () => run('pmode')]);
    items.splice(1, 0, ...radioItems(c));
    sheet('Song options', items);
  }
  function saveCurrent() {
    const c = M.cur(); if (!c) return;
    if (c.k === 'y') { openYt(c); toast('Opened on YouTube. Saving videos offline is only available inside YouTube (Premium).'); return; }
    if (M.policy.allow_downloads === false) { toast('Downloads are switched off by the admin.'); return; }
    dl(c);
  }
  function plSheet(tr) {
    const L = M.pl.list(), items = L.map(p => [p.name + ' (' + p.items.length + ')', () => { const r = M.pl.add(p.id, tr); toast(r === 'dup' ? 'Already in ' + p.name : 'Added to ' + p.name); }]);
    items.push(['＋ New playlist', () => { dlgPrompt('New playlist', '', 'Create').then(n => { if (n) { const p = M.pl.create(n); M.pl.add(p.id, tr); toast('Added to ' + p.name); } }); }]);
    sheet('Add to playlist', items);
  }
  function moodSheet(tr) {
    if (!tr) return;
    sheet('Mood for this song', M.MOODS.map(m => [scene(m).e + ' ' + m + (tr.mood === m ? ' ✓' : ''), () => M.setMood(tr, m)]));
  }
  /* v154: Play options — repeat (off / all / one), shuffle, reshuffle what is left, refetch the list */
  const REP = { off: 'Repeat off', all: 'Repeat all', one: 'Repeat this song' };
  const playOpts = () => {
    const r = M.P.rep, ck = (on, t) => (on ? '✓ ' : '') + t;
    return [
      [ck(r === 'off', REP.off) + ' · plays on, Autoplay adds more', () => { M.setRepeat('off'); toast('Repeat off'); }],
      [ck(r === 'all', REP.all) + ' · loops the queue', () => { M.setRepeat('all'); toast('Repeat all'); }],
      [ck(r === 'one', REP.one) + ' · same song again', () => { M.setRepeat('one'); toast('Repeat this song'); }],
      [ck(M.P.shuf, 'Shuffle') + (M.P.shuf ? ' · tap to turn off' : ' · tap to turn on'), () => { const on = M.setShuffle(); toast(on ? 'Shuffle on' : 'Shuffle off'); }],
      ['Shuffle up next · mix only what is still to come', () => { const n = M.reshuffle(); toast(n ? n + ' songs shuffled' : 'Nothing left to shuffle'); }],
      ['Refetch list · replace Autoplay picks with fresh songs', () => { toast('Fetching fresh songs…'); M.refetch().then(o => toast(o.added ? 'New list: ' + o.added + ' fresh songs' + (o.dropped ? ' (replaced ' + o.dropped + ')' : '') : 'Couldn’t find new songs right now', o.added ? undefined : 'warning')); }]
    ];
  };
  function playOptions() { sheet('Play options', playOpts()); }
  function queueSheet() {
    const E = M.E; if (!E.q.length) return toast('Queue is empty');
    /* v78b: now playing / your queue / autoplay picks are told apart (Spotify-style) */
    const mark = (qi, p) => p === E.pos ? '▶ ' : p < E.pos ? '✓ ' : E.q[qi].auto ? '✨ ' : '';
    /* v123: "Why this song" — the VNPRO engine's reason for songs that are still to come (queue, autoplay and shelf plays) */
    const whyOf = (qi, p) => { try { return p > E.pos && window.VNProReco && VNProReco.why ? VNProReco.why(E.q[qi]) : ''; } catch (_) { return ''; } };
    const rows = E.ord.map((qi, p) => [mark(qi, p) + (E.q[qi].title || 'Song') + (E.q[qi].artist && p >= E.pos ? ' · ' + E.q[qi].artist : ''), () => M.jump(qi), qi, whyOf(qi, p)]);
    const na = E.ord.filter((qi, p) => p > E.pos && E.q[qi].auto).length;
    rows.unshift(['↻ Refetch list', () => { toast('Fetching fresh songs…'); M.refetch().then(o => toast(o.added ? 'New list: ' + o.added + ' fresh songs' : 'Couldn’t find new songs right now')); }, null, ''], ['Shuffle up next', () => { const n = M.reshuffle(); toast(n ? n + ' songs shuffled' : 'Nothing left to shuffle'); }, null, '']);
    sheet('Queue · ' + (E.ord.length - E.pos - 1 > 0 ? (E.ord.length - E.pos - 1) + ' up next' : 'end') + (na ? ' · ✨ ' + na + ' autoplay' : ''), rows, true);
  }
  const SI = [[/^share/i, '<path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v14"/>'], [/^mention/i, '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>'], [/listen together/i, '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>'], [/story/i, '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><path d="M12 8v8M8 12h8"/>'], [/copy song link/i, '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'], [/play next/i, '<path d="M5 4l9 8-9 8zM18 5v14"/>'], [/queue/i, '<path d="M3 6h13M3 12h13M3 18h8M18 15v6M15 18h6"/>'], [/playlist/i, '<path d="M3 6h13M3 12h13M3 18h7"/><path d="M19 8v9a2 2 0 1 1-2-2"/>'], [/mood/i, '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>'], [/favou?rite/i, '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>'], [/download/i, '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>'], [/remove|delete/i, '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>'], [/share/i, '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>'], [/album/i, '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>'], [/artist/i, '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>']];
  /* v145: an icon for every menu row (the old list fell back to a dot) */
  SI.push(
    [/stats|story|graph/i, '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'], [/^sort/i, '<path d="M3 6h18M6 12h12M10 18h4"/>'], [/bar style|^look|movable|static|compact|pill|vinyl|glass|frosted/i, '<rect x="3" y="14" width="18" height="6" rx="3"/><path d="M7 17h4"/>'],
    [/refresh|rescan/i, '<path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7"/>'], [/folder/i, '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>'],
    [/add songs|^add\b|^new/i, '<path d="M12 5v14M5 12h14"/>'], [/ai\b|✨/i, '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>'],
    [/sleep|timer/i, '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>'], [/speed|rate|×/i, '<path d="M12 14l4-5"/><path d="M4 18a9 9 0 1116 0"/>'], [/volume|loud|bass/i, '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 010 7"/>'],
    [/equali[sz]er|flat|vocal|treble|acoustic/i, '<path d="M5 4v16M12 4v16M19 4v16"/><circle cx="5" cy="9" r="2" fill="currentColor"/><circle cx="12" cy="15" r="2" fill="currentColor"/><circle cx="19" cy="8" r="2" fill="currentColor"/>'],
    [/shuffle/i, '<path d="M16 4h4v4M4 20L20 4M20 16v4h-4M4 4l5 5M15 15l5 5"/>'], [/repeat|loop/i, '<path d="M17 2l4 4-4 4M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 01-3 3H3"/>'],
    [/lyrics/i, '<path d="M4 6h16M4 11h16M4 16h10"/>'], [/info|details|about/i, '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'], [/video/i, '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>'],
    [/turn off|off ✓|^off|stop/i, '<circle cx="12" cy="12" r="9"/><path d="M9 9h6v6H9z"/>'], [/clear|history|recent/i, '<path d="M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8"/><path d="M3 3v5h5M12 8v5l3 2"/>'],
    [/play\b|play all|^play/i, '<path d="M7 4.5v15l13-7.5z"/>'], [/like|heart/i, '<path d="M12 20.5s-7.5-4.6-9-9.4C2 8 4 5 7 5c2 0 3.5 1.2 5 3 1.5-1.8 3-3 5-3 3 0 5 3 4 6.1-1.5 4.8-9 9.4-9 9.4z"/>'],
    [/hide|block|not interested|dislike/i, '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>'], [/report|flag/i, '<path d="M5 21V4h11l-1.5 4L16 12H5"/>'], [/settings|options|preferences/i, '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'],
    [/radio|station|similar|mix/i, '<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 000 8.4M16.2 7.8a6 6 0 010 8.4M4.9 4.9a10 10 0 000 14.2M19.1 4.9a10 10 0 010 14.2"/>']);
  /* tab bar icons */
  const iconTabs = () => { const T = { sug: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>', explore: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>', songs: ICON.music, art: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>', alb: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>', mov: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M8 5v4M13 5v4M18 5v4"/>', fol: ICON.folder, lists: '<path d="M4 6h12M4 12h12M4 18h8M18 14v6l4-3z"/>', moods: '<circle cx="12" cy="12" r="9"/><path d="M8 14.5s1.5 2 4 2 4-2 4-2M9 9.5v.5M15 9.5v.5"/>', favs: '<path d="M12 20.5s-7.5-4.6-9-9.4C2 8 4 5 7 5c2 0 3.5 1.2 5 3 1.5-1.8 3-3 5-3 3 0 5 3 4 6.1-1.5 4.8-9 9.4-9 9.4z"/>', hist: '<path d="M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8"/><path d="M3 3v5h5M12 8v5l3 2"/>' };
    const nav = document.getElementById('vnmTabs'); if (!nav || nav.dataset.ico) return; nav.dataset.ico = '1';
    nav.querySelectorAll('button[data-t]').forEach(b => { const p = T[b.dataset.t]; if (p) b.insertAdjacentHTML('afterbegin', '<svg class="vnm-tico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'); }); };
  const siIcon = t => { const h = SI.find(x => x[0].test(t)); return `<svg class="vnm-sico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${h ? h[1] : '<circle cx="12" cy="12" r="2"/>'}</svg>`; };
  function sheet(title, items, queue) {
    const old = $('vnmSheet'); if (old) old.remove();
    const o = document.createElement('div'); o.id = 'vnmSheet'; o.className = 'vnm-sheet';
    const shut = () => { o.remove(); try { VNBack.pop('music-sheet'); } catch (_) {} };   // plan75 N2: a sheet is its own Back step
    /* v156: option rows show a state (✓ → "on" pill), queue rows show now / played / autoplay as a coloured marker instead of a text glyph */
    const OI = { rep: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>', one: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/><path d="M11 10h1v4"/>', shuf: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>', ref: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>' };
    const parse = (t, q) => {
      const m = /^(▶ |✓ |✨ |↻ )?([\s\S]*)$/.exec(t), g = m[1] || '', rest = m[2]; let st = '', ico = '';
      if (q) st = g === '▶ ' ? 'now' : g === '✓ ' ? 'done' : g === '✨ ' ? 'auto' : '';
      else if (g === '✓ ') st = 'on';
      if (!q) { if (/^Repeat this/i.test(rest)) ico = OI.one; else if (/^Repeat/i.test(rest)) ico = OI.rep; else if (/^Shuffle/i.test(rest)) ico = OI.shuf; else if (/^Refetch/i.test(rest)) ico = OI.ref; }
      else if (g === '↻ ') { ico = OI.ref; } else if (/^Shuffle up next/i.test(rest)) ico = OI.shuf;
      return { st, rest, ico };
    };
    const ico = (i, t) => i ? `<svg class="vnm-sico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${i}</svg>` : siIcon(t);
    o.innerHTML = `<div class="vnm-sheet-b"><div class="vnm-sheet-h">${esc(title)}</div>${items.map((x, i) => { const P = parse(x[0], queue); const lead = queue ? (P.ico ? ico(P.ico, P.rest) : `<i class="vnm-qdot" aria-hidden="true"></i>`) : ico(P.ico, P.rest); return `<div class="vnm-si" ${P.st ? `data-s="${P.st}"` : ''}><button data-i="${i}" ${P.st === 'on' ? 'aria-pressed="true"' : ''}>${lead}<span>${esc(P.rest)}${queue && x[3] ? `<small class="vnm-qwhy">${esc(x[3])}</small>` : ''}</span>${P.st === 'on' ? '<em class="vnm-on">On</em>' : ''}</button>${queue && x[2] != null ? `<button class="x" data-rm="${x[2]}" aria-label="Remove">✕</button>` : ''}</div>`; }).join('')}</div>`;
    o.addEventListener('click', e => {
      const rm = e.target.closest('[data-rm]'); if (rm) { M.removeQ(+rm.dataset.rm); rm.closest('.vnm-si').remove(); return; }
      const b = e.target.closest('[data-i]'); if (b) { shut(); items[+b.dataset.i][1](); } else if (e.target === o) shut();
    });
    document.body.appendChild(o);
    try { VNBack.push('music-sheet', () => o.remove()); } catch (_) {}
  }
  async function doRefresh() {
    if (!M.caps.folder) return $('vnmFile').click();
    busy('Scanning folder…'); const r = await M.refreshFolder(); busy('');
    if (r.err === 'nofolder') return doFolder();
    if (r.err === 'perm') return toast('Allow access to the folder to refresh.', 'warning');
    if (r.err && r.err !== 'abort') return toast('Couldn’t read the folder.', 'warning');
    if (r.busy) return; toast(`Refreshed: ${r.added} new, ${r.removed} removed${r.dupes ? ', ' + r.dupes + ' duplicate' + (r.dupes > 1 ? 's' : '') + ' skipped' : ''} · ${r.total} songs`);
  }
  async function doFolder() { busy('Scanning folder…'); const r = await M.pickFolder(); busy(''); if (r.err) { if (r.err !== 'abort') toast('Couldn’t read the folder.', 'warning'); return; } toast(`${r.total} songs in your library` + (r.dupes ? ` · ${r.dupes} duplicate${r.dupes > 1 ? 's' : ''} skipped` : '')); }

  /* ---------- show / hide ---------- */
  function syncMusicNav(open) {
    const nav = document.querySelector('.bottom-nav'); if (!nav) return;
    const music = $('vn43Music'); if (!music) return;
    if (open) {
      if (!V.navBeforeMusic) V.navBeforeMusic = Array.from(nav.querySelectorAll('.nav-item.active')).map(b => b.id || b.dataset.tab || '');
      nav.querySelectorAll('.nav-item').forEach(b => { b.classList.toggle('active', b === music); if (b === music) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    } else {
      music.classList.remove('active'); music.removeAttribute('aria-current');
      const restore = new Set(V.navBeforeMusic || []);
      nav.querySelectorAll('.nav-item').forEach(b => {
        const key = b.id || b.dataset.tab || '';
        if (b !== music && restore.has(key)) b.classList.add('active');
      });
      V.navBeforeMusic = null;
    }
  }
  function showApp() {
    const reopen = !V.open;                         // every time Music opens it is a new home session: new seed, songs shown lately pushed down
    build(); if (!V.open) syncMusicNav(true); V.open = true; app.hidden = false; flt.hidden = true;
    document.documentElement.classList.add('vnm-lock');
    if (reopen) { V.home = null; V.exfresh = null; V.hm = {}; V.ai = null; if (V.tab === 'explore') V.exploreFresh = true; }
    setTabs();
    if (reopen && V.tab === 'sug') {
      body.innerHTML = '<div class="vnh-open"><span></span><b>Opening your music…</b></div>';
      M.loadLib().then(() => { if (V.open && V.tab === 'sug' && !V.q) renderSuggested(true); else if (V.open) render(); });
    } else { M.loadLib().then(() => { if (V.open) render(); }); render(); }
    try { VNBack.push('music', () => hideApp(true)); } catch (_) {}   // plan75 N1: one Back stack, no private history entry
    refreshNow();
  }
  function hideApp(fromPop) {
    if (!app) return; hideNP(true); V.open = false; app.hidden = true; document.documentElement.classList.remove('vnm-lock'); syncMusicNav(false); stopAmb();
    if (!fromPop) { try { VNBack.pop('music'); } catch (_) {} }   // also drops 'music-np' above it
    showFloat();
  }
  function showNP() { if (!M.cur()) return; V.np = true; try { VNBack.push('music-np', () => hideNP(true)); } catch (_) {} document.documentElement.classList.add('vnm-np-open'); np.hidden = false; paintNP(); startAmb(); placeYt(); requestAnimationFrame(placeYt); setTimeout(placeYt, 250); }
  function hideNP(fromPop) { if (!np) return; if (!fromPop) { try { VNBack.pop('music-np'); } catch (_) {} } V.np = false; document.documentElement.classList.remove('vnm-np-open'); np.hidden = true; stopAmb(); placeYt(); const o = $('vnmSheet'); if (o && np.contains(o)) o.remove(); }

  /* ---------- now playing ---------- */
  let lastTrackKey = '', lastPos = -1;
  /* v156: a song change slides the cover and text in from the side it came from (next → from the right, previous → from the left) */
  function swapAnim() {
    try {
      const E = M.E, dir = E.pos < lastPos ? 'p' : 'n'; lastPos = E.pos;
      if (look() !== 'vibe' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
      [$('vnmArt'), $('vnmT') && $('vnmT').parentNode].forEach(el => { if (!el) return; el.classList.remove('vnm-in-n', 'vnm-in-p'); void el.offsetWidth; el.classList.add('vnm-in-' + dir); });
    } catch (_) {}
  }
  function refreshNow() {
    if (!app) return; const c = M.cur(), pp = M.playing() ? ic('pause') : ic('play');
    const m = M.curMood(), sc = scene(m);
    if (mini) { mini.hidden = !c || V.np || !V.open; if (c) { const mar = mini.querySelector('.vnm-mb-art'); if (mar) mar.style.backgroundImage = c.cover ? 'url("' + String(c.cover).replace(/["\\\n]/g, '') + '")' : ''; mini.querySelector('b').textContent = c.title || 'Loading…'; mini.querySelector('small').textContent = c.artist || (c.mood || ''); mini.querySelector('.vnm-mb-pp').innerHTML = pp; mini.classList.toggle('play', M.playing()); mini.style.setProperty('--a', sc.c[0]); } }
    if (flt) { const t = flt.querySelector('.vnm-fl-t'); if (c) { t.querySelector('b').textContent = c.title || 'Loading…'; t.querySelector('small').textContent = c.artist || (c.mood || ''); flt.querySelector('button[data-a="pp"]').innerHTML = pp; flt.querySelector('.vnm-fl-e').textContent = sc.e; { const ar = flt.querySelector('.vnm-fl-art'); ar.style.backgroundImage = c && c.cover ? 'url("' + String(c.cover).replace(/["\\\n]/g, '') + '")' : ''; ar.classList.toggle('has-img', !!(c && c.cover)); const cvu = c && c.cover ? 'url("' + String(c.cover).replace(/["\\\n]/g, '') + '")' : 'none'; flt.style.setProperty('--vnm-cv', cvu); if (mini) mini.style.setProperty('--vnm-cv', cvu); } flt.classList.toggle('play', M.playing()); flt.style.setProperty('--a', sc.c[0]); } showFloat(); }
    if (V.np) paintNP();
    const ck = curKey();
    if (V.open && !V.q && ck !== lastCurKey) { lastCurKey = ck; const list = $('vnmList'); if (list && V.tab === 'songs') list.querySelectorAll('.vnm-row').forEach(r => { const t = trackFromRow(r); r.classList.toggle('cur', !!(t && t.list && t.list[t.i] && isCur(t.list[t.i]))); }); }
  }
  /* v161: every look gets the song's mood colours (vivid versions of the mood palette mixed with the cover) as --mood-a/b/c */
  const vivid = hex => {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return hex; const n = parseInt(m[1], 16); let r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; let h = 0, sa = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
    sa = Math.max(.78, sa); const L = Math.min(.62, Math.max(.5, l)); return 'hsl(' + Math.round(h) + ',' + Math.round(sa * 100) + '%,' + Math.round(L * 100) + '%)';
  };
  let tintKey = '';
  async function moodTint(mood) {
    try {
      const np = $('vnmNP'), c = M.cur(), V = window.VNVibe; if (!np || !c || !V || !V.paletteFor) return;
      const m = mood || (V.classify(c) || {}).mood || 'Chill', k = (c.id || c.url) + '|' + m; if (k === tintKey) return; tintKey = k;
      const pal = await V.paletteFor(c, m); if (tintKey !== k) return;
      np.style.setProperty('--mood-a', vivid(pal.a)); np.style.setProperty('--mood-b', vivid(pal.b)); np.style.setProperty('--mood-c', vivid(pal.c)); np.dataset.mood = m; document.documentElement.style.setProperty('--vnm-mood-a', vivid(pal.a)); document.documentElement.style.setProperty('--vnm-song', vivid(pal.a));
    } catch (_) {}
  }
  function paintNP() {
    const c = M.cur(); if (!c) { hideNP(); return; }
    moodTint(); try { document.documentElement.dataset.vnmSpatial = M.spatial ? M.spatial.mode() : 'off'; } catch (_) {}
    const m = M.curMood(), sc = scene(m), key = (c.id || c.url) + '|' + m;
    $('vnmT').textContent = c.title || 'Loading…'; $('vnmA').textContent = c.artist || '';
    { const lm = look() === 'vibe' && window.VNVibe && VNVibe.live ? VNVibe.live() : ''; const sl = lm ? scene(lm) : sc; $('vnmMoodChip').textContent = (lm || m); } $('vnmSrc').textContent = c.k === 'y' ? 'YouTube' : isY(c) ? 'Saavn' : c.src === 'saavn' ? 'JioSaavn · stream' : c.k === 'a' ? 'Online audio' : 'On this phone'; np.style.setProperty('--a', sc.c[0]); np.dataset.mood = m; np.classList.toggle('is-play', M.playing());
    $('vnmPP').innerHTML = M.playing() ? ic('pause') : ic('play');
    $('vnmShuf').classList.toggle('on', M.P.shuf); $('vnmRep').classList.toggle('on', M.P.rep !== 'off'); $('vnmRep').innerHTML = ic('repeat') + (M.P.rep === 'one' ? '<i>1</i>' : '');
    $('vnmRate').textContent = M.P.rate + '×'; $('vnmBass').textContent = 'Bass ' + (M.P.bass ? '+' + M.P.bass : 'off'); $('vnmBass').classList.toggle('on', !!M.P.bass); { const sp = M.spatial, m = sp ? sp.mode() : 'off', b = $('vnmSpatial'); if (b) { b.textContent = 'Spatial ' + (m === 'off' ? 'off' : (sp.modes.find(x => x[0] === m) || [0, m])[1]); b.classList.toggle('on', m !== 'off'); } }
    const left = M.E.sleepAt ? Math.max(1, Math.round((M.E.sleepAt - Date.now()) / 60000)) : 0; $('vnmSleep').innerHTML = ic('moon') + (left ? ' ' + left + ' min' : ' Sleep'); $('vnmSleep').classList.toggle('on', !!left);
    $('vnmAuto').textContent = M.P.auto === false ? '∞ Autoplay off' : '∞ Autoplay'; $('vnmAuto').classList.toggle('on', M.P.auto !== false && M.policy.autoplay !== false); $('vnmAuto').hidden = M.policy.autoplay === false;
    $('vnmOnce').textContent = M.E.stopAfter ? '⏹ Stops after this' : '⏹ Stop after song'; $('vnmOnce').classList.toggle('on', !!M.E.stopAfter);
    applyVol();
    const yt = c.k === 'y', img = $('vnmCover'), fb = $('vnmArtFb'), slot = $('vnmSlot');
    /* v33: YouTube songs show the thumbnail only — the player itself stays hidden (it still plays the sound) */
    const needTap = yt && M.E.needTap && !M.playing(); slot.hidden = !needTap; if (needTap) slot.innerHTML = ic('play');
    if (M.E.cover && c.k === 'l') { img.onerror = null; img.src = M.E.cover; img.hidden = false; fb.hidden = true; }
    else if (yt && c.id) {
      const hi = 'https://i.ytimg.com/vi/' + c.id + '/maxresdefault.jpg', lo = 'https://i.ytimg.com/vi/' + c.id + '/mqdefault.jpg';
      if (img.dataset.yt !== c.id) { img.dataset.yt = c.id; img.onerror = () => { img.onerror = null; img.src = lo; }; img.onload = () => { if (img.naturalWidth && img.naturalWidth < 200 && img.src === hi) img.src = lo; }; img.src = hi; }
      img.hidden = false; fb.hidden = true;
    } else if (c.cover) { img.dataset.yt = ''; img.onerror = () => { img.onerror = null; img.hidden = true; fb.hidden = false; fb.textContent = sc.e; }; if (img.getAttribute('src') !== c.cover) img.src = c.cover; img.hidden = false; fb.hidden = true; }
    else { img.dataset.yt = ''; img.hidden = true; fb.hidden = false; fb.textContent = sc.e; }
    $('vnmHint').textContent = yt ? (M.E.needTap && !M.playing() ? 'Your phone blocked autoplay — tap the ▶ button to start the song.' : 'YouTube plays at normal volume (apps can’t boost it). Your own songs can go up to 300%.') : (M.P.vol > 150 ? 'High volume — protect your ears.' : '');
    $('vnmSave').hidden = !canDownload(c); $('vnmPmode').textContent = isStatic() ? '📌 Docked' : '↔ Movable';
    $('vnmFav').innerHTML = ic('heart').replace('fill="none"', isFav(c) ? 'fill="currentColor"' : 'fill="none"'); $('vnmFav').classList.toggle('on', isFav(c)); $('vnmFav').setAttribute('aria-pressed', String(isFav(c)));
    applyLook(); requestAnimationFrame(coverBackdrop); setTimeout(coverBackdrop, 400);
    if (key !== lastTrackKey) { lastTrackKey = key; setScene(m); swapAnim(); }
    placeYt();
  }
  function applyVol() { const v = $('vnmVol'); if (!v) return; v.max = M.policy.max_volume; v.value = M.P.vol; $('vnmVolL').textContent = 'Vol ' + M.P.vol + '%'; }
  /* progress ticks only while something is visible */
  setInterval(() => {
    if (document.hidden || !app) return; const d = M.dur(), t = M.time();
    if (V.np && !np.hidden && !V.seeking()) { $('vnmC').textContent = fmt(t); $('vnmD').textContent = fmt(d); $('vnmS').value = d ? Math.round(t / d * 1000) : 0; }
    if (flt && !flt.hidden && M.playing()) flt.querySelector('.vnm-fl-bar').style.transform = 'scaleX(' + (d ? Math.min(1, t / d) : 0) + ')';
  }, 500);
  /* the YouTube iframe stays hidden (a real-sized, invisible player keeps YouTube playing); the art area shows the thumbnail */
  function placeYt() {
    const box = M.ytBox(); if (!box) return;
    box.classList.remove('show'); box.removeAttribute('style');            // v33: never shown — thumbnail only
  }

  /* ---------- mood ambience (canvas, 30 fps, sprites, stops when hidden) ---------- */
  const Amb = { tm: 0, flash: 0, raf: 0, last: 0, sc: null, parts: [], rings: [], spr: {}, w: 0, h: 0, ctx: null, prevL: 0, ringAt: 0, flip: 0, t0: 0 };
  const reduce = () => (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || document.documentElement.classList.contains('vncs-no-motion') || document.documentElement.classList.contains('vn-reduced-motion') || document.documentElement.dataset.vnAnim === 'off';
  const lite = () => !!(window.VN34 && VN34.lite());
  /* v157: Player look — "pro" (default): still, flat, professional; "vibe": the animated glow / flow / ambience */
  /* v160: player themes. Each one has a glass-mode and a normal-mode version (html[data-glass] = glass mode). Only "vibe" is animated by the mood engine. */
  const THEMES = [['pro', 'Professional', 'Still, flat and calm'], ['vibe', 'Mood glow', 'Animated colours that follow the song'], ['frost', 'Frost', 'Soft frosted panels over the cover'], ['poster', 'Poster', 'Big cover, controls below'], ['vinyl', 'Vinyl', 'A spinning record'], ['mono', 'Minimal', 'Pure black, big type'], ['tint', 'Song colour', 'Whole player takes the song’s colour, still'], ['dusk', 'Dusk', 'Warm dark gradient with soft light cover']];
  const look = () => { try { const v = window.VNX && VNX.get('musicLook'); return THEMES.some(t => t[0] === v) ? v : 'pro'; } catch (_) { return 'pro'; } };
  function themeSheet() {
    const cur = look(), glass = document.documentElement.hasAttribute('data-glass');
    sheet('Player theme · ' + (glass ? 'glass mode' : 'normal mode'), THEMES.map(([k, n, d]) => [(k === cur ? '✓ ' : '') + n + ' — ' + d, () => { try { VNX.set('musicLook', k); } catch (_) {} applyLook(); toast('Theme: ' + n); }]));
  }
  function applyLook() {
    const n = $('vnmNP'); if (!n) return; const l = look(); n.dataset.look = l; n.dataset.play = (M.playing && M.playing()) ? '1' : '0';
    const b = $('vnmLook'); if (b) b.textContent = '✦ Theme: ' + ((THEMES.find(t => t[0] === l) || THEMES[0])[1]);
    if (l !== 'vibe') { try { if (Amb.raf) { cancelAnimationFrame(Amb.raf); Amb.raf = 0; } n.classList.remove('vnf-on'); } catch (_) {} }
    else { try { startAmb(); window.VNVibe && VNVibe.refresh && VNVibe.refresh(); } catch (_) {} }
  }
  /* v159: the cover photo itself becomes the backdrop (blurred, colour-boosted, tinted with the mood colours) */
  function coverBackdrop() {
    const b = $('vnmCbg'), img = $('vnmCover'); if (!b || !img) return;
    const u = (!img.hidden && img.getAttribute('src')) || ''; if (b.dataset.u === u) return; b.dataset.u = u;
    b.style.backgroundImage = u ? 'url("' + u.replace(/"/g, '%22') + '")' : 'none'; b.classList.remove('in'); void b.offsetWidth; if (u) b.classList.add('in');
  }
  window.addEventListener('vn-music-look', applyLook);
  window.addEventListener('vn-mood-set', () => { tintKey = ''; moodTint(); });
  /* v159: tap the mood chip to correct the song's mood; the app remembers it for the song and learns the artist */
  function moodPicker() {
    const V = window.VNVibe, c = M.cur(); if (!V || !c) return; const cl = V.classify(c);
    const rows = V.moods().map(m => [(m === cl.mood ? '✓ ' : '') + scene(m).e + ' ' + m, () => { V.setMood(c, m); tintKey = ''; moodTint(m); toast('Mood set to ' + m + ' — remembered'); applyLook(); setScene(m); const chip = $('vnmMoodChip'); if (chip) chip.textContent = scene(m).e + ' ' + m; }]);
    sheet('Mood · ' + cl.mood + (cl.conf < 1 ? ' (' + Math.round(cl.conf * 100) + '% sure)' : ''), rows);
  }
  document.addEventListener('click', e => { const ch = e.target.closest && e.target.closest('#vnmMoodChip'); if (ch) moodPicker(); });
  /* v158: the mood follows the music (drop -> energetic scene, break -> calm scene); the chip and the ambience scene change with it */
  window.addEventListener('vn-mood-live', e => {
    try { { const mm = e.detail && e.detail.mood; if (mm) moodTint(mm); } if (look() !== 'vibe') return; const m = e.detail && e.detail.mood; if (!m) return; const sc = scene(m); const chip = $('vnmMoodChip'); if (chip) chip.textContent = sc.e + ' ' + m; setScene(m); } catch (_) {}
  });
  const moodOff = () => true;   /* v163: the animated particle/ring/flow scene is gone; the ambience is now a calm gradient from the mood colours (CSS) */
  function sprite(color) {
    if (Amb.spr[color]) return Amb.spr[color]; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, color); g.addColorStop(.35, color + '88'); g.addColorStop(1, color + '00'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return (Amb.spr[color] = c);
  }
  function setScene(m) {
    const sc = scene(m), a = $('vnmBgA'), b = $('vnmBgB'); if (!a) return; Amb.flip ^= 1;
    const on = Amb.flip ? b : a, off = Amb.flip ? a : b; on.style.background = `radial-gradient(120% 80% at 50% 0%, ${sc.bg[1]}, ${sc.bg[0]} 70%)`; on.style.opacity = 1; off.style.opacity = 0;
    Amb.sc = sc; Amb.parts = []; Amb.rings = []; const n = reduce() || moodOff() ? 0 : Math.round(sc.n * (lite() ? .5 : 1)), W = Amb.w || 300, H = Amb.h || 500;
    for (let i = 0; i < n; i++) Amb.parts.push(spawn(sc, W, H, true));
  }
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  function spawn(sc, W, H, init) {
    const p = { x: rnd(0, W), y: init ? rnd(0, H) : H + 20, r: rnd(8, 26), v: rnd(.4, 1) * sc.sp, ph: rnd(0, 6.28), col: pick(sc.c), life: 0 };
    if (sc.shape === 'rain') { p.y = init ? rnd(0, H) : -20; p.r = rnd(8, 18); p.v = rnd(2, 4.5) * sc.sp; }
    if (sc.shape === 'spark') p.r = rnd(3, 9);
    if (sc.shape === 'ember') { p.r = rnd(3, 10); }
    if (sc.shape === 'burst') { p.y = rnd(0, H); p.life = rnd(0, 1); p.r = rnd(10, 30); }
    if (sc.shape === 'star') { p.r = rnd(2, 6); p.y = rnd(0, H); }
    if (sc.shape === 'note') { p.r = rnd(10, 20); p.g = Math.random() < .5; }
    if (sc.shape === 'confetti') { p.y = init ? rnd(0, H) : -20; p.r = rnd(8, 18); p.v = rnd(.6, 1.4) * sc.sp; }
    if (sc.shape === 'leaf') { p.y = init ? rnd(0, H) : -20; p.r = rnd(12, 26); }
    if (sc.shape === 'pixel') { p.r = rnd(8, 20); }
    if (sc.shape === 'road') { p.x = init ? rnd(0, W) : W + 40; p.y = rnd(0, H); p.r = rnd(10, 34); }
    if (sc.shape === 'ripple') { p.x = W / 2; p.y = H * .38; p.life = init ? i2(p) : 0; }
    return p;
  }
  const i2 = () => Math.random();
  function size() {
    const cv = $('vnmCv'); if (!cv || !np || np.hidden || !V.open) return; const sc = lite() ? .3 : .42, w = Math.max(100, Math.round(np.clientWidth * sc)), h = Math.max(160, Math.round(np.clientHeight * sc));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } Amb.w = w; Amb.h = h; Amb.ctx = cv.getContext('2d');
  }
  function startAmb() { if (Amb.raf || document.hidden || !V.open || !V.np || moodOff()) return; size(); Amb.t0 = performance.now(); if (!Amb.sc || (!Amb.parts.length && !reduce() && !moodOff())) setScene(M.curMood()); if (reduce()) { draw(0, 0); return; } Amb.raf = requestAnimationFrame(tick); }
  function stopAmb() { if (Amb.raf) cancelAnimationFrame(Amb.raf); Amb.raf = 0; }
  function tick(ts) {
    Amb.raf = requestAnimationFrame(tick); if (ts - Amb.last < (lite() ? 50 : 33)) return; const dt = Math.min(2.5, (ts - Amb.last) / 16.7); Amb.last = ts;
    let L = M.level(); const c = M.cur();
    if (L < 0) { const tempo = (c && c.tempo) || 100, t = (ts - Amb.t0) / 1000; L = M.playing() ? .35 + .3 * Math.max(0, Math.sin(t * Math.PI * 2 * tempo / 60)) ** 2 : .12; }
    draw(dt, L);
  }
  function draw(dt, L) {
    const x = Amb.ctx, sc = Amb.sc; if (!x || !sc) return; const W = Amb.w, H = Amb.h; x.clearRect(0, 0, W, H); x.globalCompositeOperation = 'lighter';
    const boost = 1 + L * 1.1, k = W / 300;
    if ((sc.shape === 'ring' || sc.shape === 'burst' || sc.rings) && L - Amb.prevL > .12 && performance.now() - Amb.ringAt > 300 && M.playing()) { Amb.ringAt = performance.now(); if (sc.flash) Amb.flash = .2; Amb.rings.push({ r: 8 * k, a: .8, col: pick(sc.c) }); if (Amb.rings.length > 6) Amb.rings.shift(); }
    Amb.prevL = L; Amb.tm += .03 * dt;
    if (Amb.flash > .01) { x.globalAlpha = Amb.flash; x.fillStyle = sc.c[0]; x.fillRect(0, 0, W, H); Amb.flash *= Math.pow(.86, dt); }             // beat flash
    if (sc.rays) { x.fillStyle = sc.c[0]; x.globalAlpha = .06 + L * .06; for (let r = 0; r < 5; r++) { const a = Amb.tm * .25 + r * 1.256; x.beginPath(); x.moveTo(W / 2, -10); x.lineTo(W / 2 + Math.cos(a) * W * 1.6, Math.sin(a) * W * 1.6 + H * .4); x.lineTo(W / 2 + Math.cos(a + .22) * W * 1.6, Math.sin(a + .22) * W * 1.6 + H * .4); x.closePath(); x.fill(); } }   // sun rays
    if (sc.wave) { x.lineWidth = 2 * k; for (let w = 0; w < 3; w++) { x.globalAlpha = .16 + L * .14; x.strokeStyle = sc.c[w % sc.c.length]; x.beginPath(); for (let xx = 0; xx <= W; xx += 8) { const yy = H * (.62 + w * .09) + Math.sin(xx / (46 * k) + Amb.tm * (.8 + w * .35) + w * 1.7) * (8 + L * 24) * k; xx ? x.lineTo(xx, yy) : x.moveTo(xx, yy); } x.stroke(); } }   // water waves
    if (sc.shape === 'ring' || sc.shape === 'burst' || sc.rings) { x.lineWidth = 3 * k; for (const g of Amb.rings) { g.r += 4.5 * k * dt; g.a -= .018 * dt; if (g.a <= 0) continue; x.globalAlpha = g.a; x.strokeStyle = g.col; x.beginPath(); x.arc(W / 2, H * .38, g.r, 0, 6.283); x.stroke(); } Amb.rings = Amb.rings.filter(g => g.a > 0); }
    for (let i = 0; i < Amb.parts.length; i++) {
      const p = Amb.parts[i]; p.ph += .02 * dt;
      switch (sc.shape) {
        case 'glow': p.y -= p.v * dt * boost; p.x += Math.sin(p.ph) * .3 * k; x.globalAlpha = .16 + L * .16; { const s = p.r * 3.2 * k * (1 + L * .4); x.drawImage(sprite(p.col), p.x - s / 2, p.y - s / 2, s, s); } if (p.y < -40) Amb.parts[i] = spawn(sc, W, H); break;
        case 'spark': p.y -= p.v * dt * boost * 2; p.x += Math.sin(p.ph * 2) * .5 * k; x.globalAlpha = .55 + .35 * Math.sin(p.ph * 3); { const s = p.r * 2.2 * k * (1 + L * .7); x.drawImage(sprite(p.col), p.x - s / 2, p.y - s / 2, s, s); } if (p.y < -20) Amb.parts[i] = spawn(sc, W, H); break;
        case 'ember': p.y -= p.v * dt * boost * 2; p.x += Math.sin(p.ph) * .6 * k; x.globalAlpha = .5 + .3 * Math.sin(p.ph * 2); { const s = p.r * 2.4 * k; x.drawImage(sprite(p.col), p.x - s / 2, p.y - s / 2, s, s); } if (p.y < -20) Amb.parts[i] = spawn(sc, W, H); break;
        case 'rain': p.y += p.v * dt * boost * 3; x.globalAlpha = .35; x.strokeStyle = p.col; x.lineWidth = 1.2 * k; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x - 2 * k, p.y + p.r * k); x.stroke(); if (p.y > H + 20) Amb.parts[i] = spawn(sc, W, H); break;
        case 'heart': p.y -= p.v * dt * boost * 2; p.x += Math.sin(p.ph) * .7 * k; x.globalAlpha = .45; x.fillStyle = p.col; heart(x, p.x, p.y, p.r * .9 * k * (1 + L * .3)); if (p.y < -30) Amb.parts[i] = spawn(sc, W, H); break;
        case 'burst': p.life += .012 * dt * boost; x.globalAlpha = Math.max(0, .5 - Math.abs(p.life - .5)); { const s = p.r * 3 * k * (1 + L); x.drawImage(sprite(p.col), p.x - s / 2, p.y - s / 2, s, s); } if (p.life > 1) Amb.parts[i] = spawn(sc, W, H); break;
        case 'star': p.y -= p.v * dt * .4; x.globalAlpha = .2 + .6 * Math.abs(Math.sin(p.ph * 1.5)); { const s = p.r * 1.6 * k * (1 + L * .3); x.drawImage(sprite(p.col), p.x - s / 2, p.y - s / 2, s, s); } if (p.y < -10) Amb.parts[i] = spawn(sc, W, H); break;
        case 'note': p.y -= p.v * dt * boost * 1.5; x.globalAlpha = .5; x.fillStyle = p.col; x.font = (p.r * 1.6 * k) + 'px serif'; x.fillText(p.g ? '♪' : '♫', p.x + Math.sin(p.ph) * 10 * k, p.y); if (p.y < -30) Amb.parts[i] = spawn(sc, W, H); break;
        case 'confetti': p.y += p.v * dt * boost * 2.2; p.x += Math.sin(p.ph) * 1.2 * k; x.save(); x.translate(p.x, p.y); x.rotate(p.ph * 3); x.globalAlpha = .7; x.fillStyle = p.col; x.fillRect(-p.r * .2 * k, -p.r * .12 * k, p.r * .4 * k, p.r * .24 * k); x.restore(); if (p.y > H + 20) Amb.parts[i] = spawn(sc, W, H); break;
        case 'leaf': p.y += p.v * dt * boost * .8; p.x += Math.sin(p.ph) * .8 * k; x.save(); x.translate(p.x, p.y); x.rotate(p.ph); x.globalAlpha = .4; x.fillStyle = p.col; x.beginPath(); x.ellipse(0, 0, p.r * .5 * k, p.r * .22 * k, 0, 0, 6.283); x.fill(); x.restore(); if (p.y > H + 20) Amb.parts[i] = spawn(sc, W, H); break;
        case 'pixel': p.y -= p.v * dt * boost * 1.6; x.globalAlpha = .55; x.fillStyle = p.col; { const q = 6 * k, s = p.r * .5 * k; x.fillRect(Math.round(p.x / q) * q, Math.round(p.y / q) * q, s, s); } if (p.y < -20) Amb.parts[i] = spawn(sc, W, H); break;
        case 'road': p.x -= p.v * dt * boost * 6; x.globalAlpha = .3; x.strokeStyle = p.col; x.lineWidth = 1.5 * k; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x + p.r * 3 * k, p.y); x.stroke(); if (p.x < -90) Amb.parts[i] = spawn(sc, W, H); break;
        case 'ring': p.y -= p.v * dt * boost; x.globalAlpha = .22; { const s = p.r * 2.2 * k; x.drawImage(sprite(p.col), p.x - s / 2, p.y - s / 2, s, s); } if (p.y < -30) Amb.parts[i] = spawn(sc, W, H); break;
        case 'ripple': p.life += .004 * dt * (1 + L); if (p.life > 1) p.life = 0; x.globalAlpha = (1 - p.life) * .5; x.strokeStyle = p.col; x.lineWidth = 2 * k; x.beginPath(); x.arc(p.x, p.y, (20 + p.life * 150 + i * 14) * k * (1 + L * .15), 0, 6.283); x.stroke(); break;
      }
    }
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  }
  function heart(x, cx, cy, s) { x.beginPath(); x.moveTo(cx, cy + s * .35); x.bezierCurveTo(cx - s, cy - s * .3, cx - s * .5, cy - s * .9, cx, cy - s * .4); x.bezierCurveTo(cx + s * .5, cy - s * .9, cx + s, cy - s * .3, cx, cy + s * .35); x.fill(); }

  /* ---------- draggable mini player ---------- */
  const FK = 'vn_music_float';
  const isStatic = () => !!(window.VN34 && VN34.get('player') === 'static');
  /* ---------- v129: the dock inside a chat ----------
     The floating bar used to be hidden on the chat screen (it would sit on top of the message box). Now it moves INTO the chat layout - directly above the
     message box, or under the header (Settings > Chats > Dock position) - so it can never cover the input, the keyboard or the last message. */
  const chatIsOpen = () => document.documentElement.classList.contains('vn42-chat');
  const dockPos = () => 'off';   /* v131: the music dock is never shown inside a chat */
  function dockInChat() {
    if (!flt) return;
    if (flt.hidden && !flt.classList.contains('in-chat')) { const cv0 = document.getElementById('chatView'); if (!cv0 || !cv0.classList.contains('vnm-has-dock')) return; }   /* nothing playing, nothing docked: cheap exit (this runs on every <html> class change) */
    const host = $('chatView'), pos = dockPos();
    const want = !!host && chatIsOpen() && !flt.hidden && pos !== 'off' && !V.open;
    if (want) {
      const comp = host.querySelector(':scope > .composer'), head = host.querySelector(':scope > .chat-header');
      if (pos === 'top' && head) { if (flt.previousElementSibling !== head || flt.parentNode !== host) head.after(flt); }
      else if (comp) { if (flt.nextElementSibling !== comp || flt.parentNode !== host) host.insertBefore(flt, comp); }
      else return;
      flt.classList.add('in-chat'); flt.style.transform = '';
      host.classList.add('vnm-has-dock');
    } else {
      if (flt.classList.contains('in-chat')) { flt.classList.remove('in-chat'); document.body.appendChild(flt); if (!isStatic() && !flt.hidden) { flt.dataset.placed = 1; applyFloatPos(); } }
      const h2 = $('chatView'); if (h2) h2.classList.remove('vnm-has-dock');
    }
  }
  function watchChat() {
    let queued = 0;
    try { new MutationObserver(() => { if (queued) return; queued = requestAnimationFrame(() => { queued = 0; dockInChat(); }); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] }); } catch (_) {}
    if (window.VN34) VN34.on(dockInChat);
  }
  function applyPlayerMode() {
    if (!flt) return; const st = isStatic(); flt.classList.toggle('static', st); document.body.classList.toggle('vnm-static-player', st);
    if (st || flt.classList.contains('in-chat')) { flt.style.transform = ''; } else { delete flt.dataset.placed; if (!flt.hidden) { flt.dataset.placed = 1; applyFloatPos(); } }
    dockInChat();
  }
  function showFloat() {
    if (!flt) return; const c = M.cur(); flt.hidden = !(c && !V.open && !V.floatOff && !chatIsOpen());
    flt.classList.toggle('static', isStatic());
    if (!flt.hidden && !flt.dataset.placed && !isStatic() && !flt.classList.contains('in-chat')) { flt.dataset.placed = 1; applyFloatPos(); }
    dockInChat();
  }
  function applyFloatPos() {
    let s; try { s = JSON.parse(localStorage.getItem(FK) || 'null'); } catch (_) {} const w = flt.offsetWidth || 250, h = flt.offsetHeight || 60, vw = innerWidth, vh = innerHeight;
    const fx = s ? s.x : 1, fy = s ? s.y : .82; setFloat(clampN(fx * (vw - w), 0, vw - w), clampN(fy * (vh - h), 6, vh - h - 6));
  }
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  const FP = { x: 0, y: 0 };
  function setFloat(x, y) { FP.x = x; FP.y = y; flt.style.transform = `translate3d(${x}px,${y}px,0)`; }
  function clampFloat() { if (!flt || flt.hidden || isStatic() || flt.classList.contains('in-chat')) return; const w = flt.offsetWidth, h = flt.offsetHeight; setFloat(clampN(FP.x, 0, innerWidth - w), clampN(FP.y, 6, innerHeight - h - 6)); }
  function initDrag() {
    let sx = 0, sy = 0, ox = 0, oy = 0, moved = false, on = false, id = null;
    flt.addEventListener('pointerdown', e => { if (isStatic() || flt.classList.contains('in-chat') || e.target.closest('button')) return; on = true; moved = false; id = e.pointerId; sx = e.clientX; sy = e.clientY; ox = FP.x; oy = FP.y; flt.setPointerCapture(id); flt.classList.add('drag'); });
    flt.addEventListener('pointermove', e => { if (!on) return; const dx = e.clientX - sx, dy = e.clientY - sy; if (!moved && Math.hypot(dx, dy) < 6) return; moved = true; const w = flt.offsetWidth, h = flt.offsetHeight; setFloat(clampN(ox + dx, 0, innerWidth - w), clampN(oy + dy, 6, innerHeight - h - 6)); });
    const end = e => { if (!on) return; on = false; flt.classList.remove('drag'); try { flt.releasePointerCapture(id); } catch (_) {} if (moved) { const w = flt.offsetWidth, h = flt.offsetHeight; try { localStorage.setItem(FK, JSON.stringify({ x: FP.x / Math.max(1, innerWidth - w), y: FP.y / Math.max(1, innerHeight - h) })); } catch (_) {} flt.dataset.dragged = '1'; setTimeout(() => { delete flt.dataset.dragged; }, 80); } };
    flt.addEventListener('pointerup', end); flt.addEventListener('pointercancel', end);
    /* v145: double-tap the floating player to put it away (music keeps playing; the next song brings it back, or reopen from Music) */
    let lastTap = 0;
    flt.addEventListener('pointerup', e => { if (moved || flt.classList.contains('in-chat') || e.target.closest('button')) return; const t = Date.now(); if (t - lastTap < 320) { lastTap = 0; V.floatOff = true; flt.hidden = true; try { VN.toast ? VN.toast('Player hidden. It returns with the next song.') : 0; } catch (_) {} e.preventDefault(); } else lastTap = t; });
    flt.addEventListener('dblclick', e => { if (e.target.closest('button')) return; V.floatOff = true; flt.hidden = true; });
    try { M.on('track', () => { if (V.floatOff) { V.floatOff = false; showFloat(); } }); } catch (_) {}
    flt.addEventListener('click', e => { if (flt.dataset.dragged) { e.stopPropagation(); e.preventDefault(); } }, true);
  }

  /* ---------- entry points ---------- */
  function addCard() {
    const home = $('vntgHome'); if (!home || $('vnmOpenCard')) return !!home;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'vnmOpenCard'; b.className = 'vntg-music-card vnm-card';
    b.innerHTML = `<span>${ic('music')}</span><div><b>Music player</b><small>Your songs · mood · playlists · shuffle · search</small></div>`;
    b.onclick = () => showApp(); const anchor = home.querySelector('.vntg-actions') || home.querySelector('#vntgRecent'); anchor ? anchor.before(b) : home.appendChild(b); return true;
  }
  function boot() {
    build(); M.loadLib().then(() => M.restore()).then(ok => { if (ok) refreshNow(); });
    VN.when(addCard, () => {}, { max: 20000 });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
  window.VNMusicUI = { open: showApp, close: hideApp, nowPlaying: () => { showApp(); showNP(); }, isFav, toggleFav, shareSong };
})();
