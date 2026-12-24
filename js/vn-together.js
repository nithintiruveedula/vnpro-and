/* =========================================================
   VNmessenger — Together
   Listen together · Watch together (videos) ·
   Screen sharing over WebRTC · instant chat from the bottom.

   Transport: one Supabase Realtime *broadcast + presence* channel
   per session ("room"). Nothing about a session is stored in the
   database except the invite message that lands in the chat.

   Honest limits (also shown in the UI):
   - A web page cannot remotely CONTROL another computer. Viewers
     get a live view + a laser pointer; true remote control needs
     a native app.
   - YouTube, Vimeo and direct audio/video links are frame-accurate
     synced. Instagram / TikTok / Facebook / Dailymotion expose no
     player API, so everyone opens the same item but playback is
     not synced -- use Screen share for those.
   - Screen capture is unavailable in most mobile browsers; phones
     can still view and join everything.
========================================================= */
(() => {
  'use strict';
  if (window.VNTogether) return;

  const $ = id => document.getElementById(id);
  const MARK = '[vn-together]';

  /* ---------------------------------------------------------
     settings (device-local)
  --------------------------------------------------------- */
  const DEFAULTS = {
    showRequests: true,        // pop-up when someone invites me
    requestSound: true,
    volume: 100,               // v27: 0-300 %. Up to 100 is normal volume; 101-300 is extra gain (direct audio links only: YouTube/Vimeo embeds are capped at 100 % by the providers)
    boost: true,               // v25: extra gain for direct audio links (YouTube is capped at 100 % by YouTube)
    guestsControl: false,      // default for new sessions
    guestsAdd: true,           // 4C-7: guests may add songs to the shared queue (the host still plays them)
    autoNext: true,            // when the queue ends, keep going with related YouTube videos
    syncTolerance: 0.6,        // seconds of drift tolerated before a hard re-sync (smaller drifts are nudged smoothly)
    floatingChat: true,
    chatFade: 8,               // seconds
    shareQuality: '1080p30',   // 720p30 | 1080p30 | 1080p60 | auto
    shareAudio: true,
    allowPointer: true,
    turnUrl: '',
    turnUser: '',
    turnPass: ''
  };
  const KEY = 'vn_together_v1';
  let settings = { ...DEFAULTS };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) {}
  try { if (!localStorage.getItem('vn_tg_v25')) { localStorage.setItem('vn_tg_v25', '1'); if (settings.volume === 80) { settings.volume = 100; localStorage.setItem(KEY, JSON.stringify(settings)); } } } catch (_) {}   // v25: one-time bump of the old 80 % default
  const listeners = new Set();
  const Settings = {
    get: k => settings[k],
    set(k, v) {
      settings[k] = v;
      try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (_) {}
      listeners.forEach(f => { try { f(k, v); } catch (_) {} });
    },
    reset() {
      settings = { ...DEFAULTS };
      try { localStorage.removeItem(KEY); } catch (_) {}
      listeners.forEach(f => { try { f(null); } catch (_) {} });
    },
    onChange: f => { listeners.add(f); return () => listeners.delete(f); },
    defaults: DEFAULTS
  };

  /* ---------------------------------------------------------
     small helpers
  --------------------------------------------------------- */
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, t) => { try { window.showToast ? window.showToast(m, t) : console.log(m); } catch (_) {} };
  const sb = () => (typeof supabaseClient !== 'undefined' ? supabaseClient : null);
  const me = () => (typeof currentProfile !== 'undefined' ? currentProfile : null);
  const uuid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const fmtTime = s => { s = Math.max(0, Math.floor(s || 0)); const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); };
  const ico = {
    listen: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>',
    watch: '<rect x="2" y="4" width="20" height="14" rx="2"/><polygon points="10 8.5 15.5 11 10 13.5" fill="currentColor"/><path d="M8 21h8"/>',
    screen: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
    play: '<polygon points="6 4 20 12 6 20" fill="currentColor"/>',
    pause: '<rect x="6" y="4" width="4" height="16" fill="currentColor"/><rect x="14" y="4" width="4" height="16" fill="currentColor"/>',
    next: '<polygon points="5 4 15 12 5 20" fill="currentColor"/><line x1="19" y1="5" x2="19" y2="19"/>',
    full: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
    exitfull: '<path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/>',
    min: '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    vol: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
    mute: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    point: '<path d="M5 3l14 7-6 2-2 6z"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    prev: '<polygon points="19 4 9 12 19 20" fill="currentColor"/><line x1="5" y1="5" x2="5" y2="19"/>',
    back10: '<path d="M3 12a9 9 0 1 0 3-6.7"/><polyline points="3 4 3 9 8 9"/><text x="12" y="15.5" font-size="7.5" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700">10</text>',
    fwd10: '<path d="M21 12a9 9 0 1 1-3-6.7"/><polyline points="21 4 21 9 16 9"/><text x="12" y="15.5" font-size="7.5" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700">10</text>',
    repeat: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    repeat1: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/><text x="12" y="15" font-size="7" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700">1</text>',
    shuffle: '<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.5" y2="16.5"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9.5" x2="9" y2="9.5"/><line x1="15" y1="9.5" x2="15" y2="9.5"/>'
  };
  const svg = n => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ico[n] || ''}</svg>`;
  const KIND_LABEL = { listen: 'Listen together', watch: 'Watch together', screen: 'Screen share' };
  const KIND_VERB = { listen: 'listen to music together', watch: 'watch together', screen: 'share their screen' };

  function iceServers() {
    const list = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
    if (settings.turnUrl) {
      const urls = settings.turnUrl.split(/[\s,]+/).filter(Boolean);
      if (urls.length) list.push({ urls, username: settings.turnUser || undefined, credential: settings.turnPass || undefined });
    }
    return list;
  }

  function beep() {
    if (!settings.requestSound) return;
    try {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      const ctx = new A(); const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = 880; g.gain.value = 0.05;
      o.connect(g); g.connect(ctx.destination); o.start();
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35); o.stop(ctx.currentTime + 0.4);
      setTimeout(() => ctx.close().catch(() => {}), 700);
    } catch (_) {}
  }

  /* ---------------------------------------------------------
     invite message format
  --------------------------------------------------------- */
  const encodeInvite = o => MARK + JSON.stringify(o);
  function parseInvite(content) {
    if (typeof content !== 'string' || !content.startsWith(MARK)) return null;
    try {
      const j = JSON.parse(content.slice(MARK.length));
      if (!j || !j.r || !['listen', 'watch', 'screen'].includes(j.k)) return null;
      return j;
    } catch (_) { return null; }
  }

  /* ---------------------------------------------------------
     source parsing
  --------------------------------------------------------- */
  function parseSource(raw) {
    const url = String(raw || '').trim();
    if (!url) return null;
    let u;
    try { u = new URL(/^[a-z]+:\/\//i.test(url) ? url : 'https://' + url); } catch (_) { return null; }
    const host = u.hostname.replace(/^www\.|^m\./, '');
    const path = u.pathname;

    const listParam = u.searchParams.get('list') || '';
    const listId = /^[\w-]{10,80}$/.test(listParam) ? listParam : '';
    const withList = o => (listId ? Object.assign(o, { list: listId }) : o);
    if (host === 'youtu.be') { const id = path.slice(1).split('/')[0]; if (/^[\w-]{11}$/.test(id)) return withList({ prov: 'youtube', id, url: u.href }); }
    if (/(^|\.)youtube(-nocookie)?\.com$/.test(host) || host === 'music.youtube.com') {
      let id = u.searchParams.get('v');
      const m = path.match(/^\/(shorts|embed|live|v)\/([\w-]{11})/);
      if (m) id = m[2];
      if (id && /^[\w-]{11}$/.test(id)) return withList({ prov: 'youtube', id, url: u.href, short: /shorts/.test(path) });
      if (listId && /^\/playlist\/?$/.test(path)) return { prov: 'youtube', id: '', list: listId, url: u.href, playlistOnly: true };
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const m = path.match(/(\d{6,})/); if (m) return { prov: 'vimeo', id: m[1], url: u.href };
    }
    if (host === 'instagram.com') {
      const m = path.match(/^\/(?:[\w.]+\/)?(reel|reels|p|tv)\/([\w-]+)/);
      if (m) return { prov: 'instagram', id: m[2], kind: m[1] === 'reels' ? 'reel' : m[1], url: u.href };
    }
    if (host === 'tiktok.com') {
      const m = path.match(/\/video\/(\d+)/); if (m) return { prov: 'tiktok', id: m[1], url: u.href };
      return { prov: 'unsupported', url: u.href, why: 'Short TikTok links can’t be opened. Paste the full link that contains /video/…' };
    }
    if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') return { prov: 'unsupported', url: u.href, why: 'Short TikTok links can’t be opened. Open it in TikTok, copy the full link (it contains /video/…) and paste that.' };
    if (host === 'facebook.com' || host === 'fb.watch') return { prov: 'facebook', url: u.href };
    if (host === 'dailymotion.com' || host === 'dai.ly') {
      const m = path.match(/\/video\/([a-z0-9]+)/i) || (host === 'dai.ly' ? path.match(/^\/([a-z0-9]+)/i) : null);
      if (m) return { prov: 'dailymotion', id: m[1], url: u.href };
    }
    if (/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)(\?|#|$)/i.test(u.pathname + u.search)) return { prov: 'audio', url: u.href };
    if (/\.(mp4|webm|ogv|mov|m4v)(\?|#|$)/i.test(u.pathname + u.search)) return { prov: 'video', url: u.href };
    return { prov: 'unsupported', url: u.href, why: 'That site can’t be embedded. Use Screen share to watch it together instead.' };
  }
  const SYNCED = new Set(['youtube', 'vimeo', 'audio', 'video']);
  const PROV_NAME = { youtube: 'YouTube', vimeo: 'Vimeo', audio: 'Audio link', video: 'Video link', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', dailymotion: 'Dailymotion' };

  function embedUrl(src) {
    switch (src.prov) {
      case 'instagram': return `https://www.instagram.com/${src.kind === 'p' ? 'p' : src.kind === 'tv' ? 'tv' : 'reel'}/${encodeURIComponent(src.id)}/embed/`;
      case 'tiktok': return `https://www.tiktok.com/embed/v2/${encodeURIComponent(src.id)}`;
      case 'facebook': return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(src.url)}&show_text=false&width=560`;
      case 'dailymotion': return `https://www.dailymotion.com/embed/video/${encodeURIComponent(src.id)}`;
      default: return '';
    }
  }

  /* ---------------------------------------------------------
     third-party player APIs
  --------------------------------------------------------- */
  const scriptCache = {};
  function loadScript(src) {
    if (scriptCache[src]) return scriptCache[src];
    scriptCache[src] = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = () => res(); s.onerror = () => { delete scriptCache[src]; rej(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
    return scriptCache[src];
  }
  function loadYT() {
    if (window.YT && window.YT.Player) return Promise.resolve();
    if (scriptCache.yt) return scriptCache.yt;
    scriptCache.yt = new Promise((res, rej) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { try { prev && prev(); } catch (_) {} res(); };
      loadScript('https://www.youtube.com/iframe_api').catch(e => { delete scriptCache.yt; rej(e); });
      setTimeout(() => { if (!(window.YT && window.YT.Player)) { delete scriptCache.yt; rej(new Error('YouTube player did not load')); } }, 12000);
    });
    return scriptCache.yt;
  }
  const loadVimeo = () => (window.Vimeo && window.Vimeo.Player) ? Promise.resolve() : loadScript('https://player.vimeo.com/api/player.js');

  /* ---------------------------------------------------------
     player adapters  --  uniform interface:
       load() -> Promise, play(), pause(), seek(t), time(), duration(),
       playing(), setVolume(0..1), destroy(), events via cb:
       cb.user('play'|'pause'|'seek'|'ended', t)  (user-initiated only)
       cb.title(str)
  --------------------------------------------------------- */
  function html5Adapter(mount, src, cb, isVideo) {
    const m = document.createElement(isVideo ? 'video' : 'audio');
    m.className = 'vntg-media'; m.playsInline = true; m.preload = 'auto'; m.crossOrigin = 'anonymous';
    m.src = src.url; mount.appendChild(m);
    let applying = 0; let lastT = 0; let boostCtx = null; let boostGain = null; let noCors = false;
    const quiet = ms => { applying++; setTimeout(() => { applying = Math.max(0, applying - 1); }, ms); };
    m.addEventListener('play', () => { if (!applying) cb.user('play', m.currentTime); });
    m.addEventListener('pause', () => { if (!applying && !m.ended) cb.user('pause', m.currentTime); });
    m.addEventListener('seeked', () => { if (!applying) cb.user('seek', m.currentTime); });
    m.addEventListener('ended', () => { if (!applying) cb.user('ended', m.currentTime); });
    m.addEventListener('error', () => {
      /* v26: a link without CORS headers does not load at all when crossOrigin is set. Retry once without it (no extra volume then). */
      if (!noCors && m.crossOrigin) {
        noCors = true; const at = lastT || m.currentTime || 0; m.removeAttribute('crossorigin'); m.crossOrigin = null; m.src = src.url; try { m.load(); if (at > 1) m.currentTime = at; m.play().catch(() => {}); } catch (_) {}
        return;
      }
      cb.error && cb.error('Could not play this link (the site may block playback).');
    });
    return {
      load: () => new Promise(res => { if (m.readyState >= 1) return res(); m.addEventListener('loadedmetadata', () => res(), { once: true }); setTimeout(res, 6000); }),
      play: () => { quiet(500); return m.play().catch(err => { if (err && err.name === 'NotAllowedError') cb.blocked && cb.blocked(); }); },
      pause: () => { quiet(500); m.pause(); },
      seek: t => { quiet(700); try { m.currentTime = Math.max(0, t); } catch (_) {} },
      nudgeOk: true,
      time: () => m.currentTime, duration: () => m.duration || 0, playing: () => !m.paused && !m.ended,
      setVolume: v => { m.volume = Math.min(1, v); },
      setBoost: g => {   // v25: >1 amplifies (direct audio only; a compressor keeps it from clipping)
        try {
          if (noCors) return;     // without CORS the Web Audio graph would output silence
          if (!(g > 1) && !boostCtx) return;
          if (!boostCtx) {
            const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
            boostCtx = new A(); const node = boostCtx.createMediaElementSource(m);
            boostGain = boostCtx.createGain(); const comp = boostCtx.createDynamicsCompressor();
            comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
            node.connect(boostGain); boostGain.connect(comp); comp.connect(boostCtx.destination);
          }
          boostGain.gain.value = Math.max(0.1, g);
          if (boostCtx.state === 'suspended') boostCtx.resume().catch(() => {});
        } catch (_) {}
      },
      setMuted: x => { m.muted = x; }, setRate: r => { try { m.playbackRate = r; } catch (_) {} },
      destroy: () => { try { m.pause(); m.removeAttribute('src'); m.load(); } catch (_) {} try { boostCtx && boostCtx.close(); } catch (_) {} m.remove(); }
    };
  }

  function ytAdapter(mount, src, cb0) {
    let cb = cb0;
    let player = null; let applying = 0; let ready = false; let poll = null; let lastT = 0; let lastWall = 0; let resumeUntil = 0; document.addEventListener('visibilitychange', () => { resumeUntil = Date.now() + 2500; });
    const quiet = ms => { applying++; setTimeout(() => { applying = Math.max(0, applying - 1); }, ms); };
    const host = document.createElement('div'); host.className = 'vntg-yt'; mount.appendChild(host);
    const inner = document.createElement('div'); host.appendChild(inner);
    return {
      load: () => loadYT().then(() => new Promise((res, rej) => {
        player = new YT.Player(inner, {
          videoId: src.id, width: '100%', height: '100%',
          playerVars: { playsinline: 1, controls: 0, rel: 0, modestbranding: 1, disablekb: 1, fs: 0, iv_load_policy: 3, origin: location.origin },
          events: {
            onReady: () => {
              ready = true;
              try { const t = player.getVideoData && player.getVideoData().title; if (t) cb.title(t); } catch (_) {}
              lastT = 0; lastWall = Date.now();
              poll = setInterval(() => {
                if (!ready || applying || document.hidden || Date.now() < resumeUntil) { lastT = safeT(); lastWall = Date.now(); return; }
                const t = safeT(); const wall = Date.now();
                const expected = lastT + (player.getPlayerState() === 1 ? (wall - lastWall) / 1000 : 0);
                if (Math.abs(t - expected) > 1.6) cb.user('seek', t);
                lastT = t; lastWall = wall;
              }, 500);
              res();
            },
            onStateChange: e => {
              try { const t = player.getVideoData && player.getVideoData().title; if (t) cb.title(t); } catch (_) {}
              if (applying) return;
              if (e.data === 1) cb.user('play', safeT());
              else if (e.data === 2) { cb.user('pause', safeT()); if (document.hidden && cb.bg) cb.bg(); }
              else if (e.data === 0) cb.user('ended', safeT());
            },
            onError: () => { cb.error && cb.error('YouTube could not play this video (it may be private or blocked from embedding).'); rej(new Error('yt')); }
          }
        });
      })),
      setCb: c => { cb = c; },
      swap: (id, at, play) => { quiet(2200); try { const o = { videoId: id, startSeconds: at || 0 }; play === false ? player.cueVideoById(o) : player.loadVideoById(o); } catch (_) {} },
      play: () => { quiet(900); try { player.playVideo(); } catch (_) {} },
      pause: () => { quiet(900); try { player.pauseVideo(); } catch (_) {} },
      seek: t => { quiet(1200); try { player.seekTo(Math.max(0, t), true); } catch (_) {} },
      time: safeT, duration: () => { try { return player.getDuration() || 0; } catch (_) { return 0; } },
      playing: () => { try { return player.getPlayerState() === 1; } catch (_) { return false; } },
      setVolume: v => { try { player.setVolume(Math.round(v * 100)); } catch (_) {} },
      setMuted: x => { try { x ? player.mute() : player.unMute(); } catch (_) {} },
      setRate: r => { try { player.setPlaybackRate(r); } catch (_) {} },
      destroy: () => { clearInterval(poll); try { player && player.destroy(); } catch (_) {} host.remove(); }
    };
    function safeT() { try { return player.getCurrentTime() || 0; } catch (_) { return 0; } }
  }

  function vimeoAdapter(mount, src, cb) {
    let player = null; let applying = 0; let t = 0; let dur = 0; let isPlaying = false;
    const quiet = ms => { applying++; setTimeout(() => { applying = Math.max(0, applying - 1); }, ms); };
    const host = document.createElement('div'); host.className = 'vntg-yt'; mount.appendChild(host);
    return {
      load: () => loadVimeo().then(() => {
        player = new Vimeo.Player(host, { id: Number(src.id), controls: false, playsinline: true, responsive: true, byline: false, title: false });
        player.on('timeupdate', d => { t = d.seconds; dur = d.duration; });
        player.on('play', () => { isPlaying = true; if (!applying) cb.user('play', t); });
        player.on('pause', () => { isPlaying = false; if (!applying) cb.user('pause', t); });
        player.on('seeked', d => { t = d.seconds; if (!applying) cb.user('seek', t); });
        player.on('ended', () => { isPlaying = false; if (!applying) cb.user('ended', t); });
        player.getVideoTitle().then(x => cb.title(x)).catch(() => {});
        return player.ready();
      }),
      play: () => { quiet(900); player.play().catch(err => { if (err && err.name === 'NotAllowedError') cb.blocked && cb.blocked(); }); },
      pause: () => { quiet(900); player.pause().catch(() => {}); },
      seek: x => { quiet(1200); t = x; player.setCurrentTime(Math.max(0, x)).catch(() => {}); },
      time: () => t, duration: () => dur, playing: () => isPlaying,
      setVolume: v => { player && player.setVolume(v).catch(() => {}); }, setMuted: x => { player && player.setMuted(x).catch(() => {}); }, setRate: r => { player && player.setPlaybackRate(r).catch(() => {}); },
      destroy: () => { try { player && player.destroy(); } catch (_) {} host.remove(); }
    };
  }

  function makeAdapter(mount, src, cb) {
    if (src.prov === 'youtube') return ytAdapter(mount, src, cb);
    if (src.prov === 'vimeo') return vimeoAdapter(mount, src, cb);
    if (src.prov === 'audio') return html5Adapter(mount, src, cb, false);
    if (src.prov === 'video') return html5Adapter(mount, src, cb, true);
    return null;
  }

  /* =========================================================
     SESSION
  ========================================================= */
  let S = null;         // active session
  let ui = null;        // stage DOM refs

  function profileBrief() {
    const p = me() || {};
    return { id: p.id, name: p.display_name || p.username || 'Someone', avatar: p.avatar_url || null };
  }

  /* ---- create (host) ---- */
  async function start(kind, conv, source, extras) {
    if (!me() || !sb()) return toast('Sign in first.', 'error');
    if (S) return toast('Leave your current session first.', 'warning');
    if (kind === 'screen' && !(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia)) {
      return toast('Screen sharing isn’t supported in this browser. Use a desktop browser to share; phones can still view.', 'error');
    }
    const roomId = uuid();
    let stream = null;
    if (kind === 'screen') {
      try { stream = await captureScreen(); }
      catch (e) { if (e && e.name === 'NotAllowedError') return toast('Screen share was cancelled.', 'warning'); return toast('Could not start screen share.', 'error'); }
    }
    const title = (conv && conv.title) || '';
    const invite = { k: kind, r: roomId, h: me().id, hn: profileBrief().name, t: kind === 'screen' ? 'Screen share' : (source && source.label) || KIND_LABEL[kind] };
    if (conv && conv.id) {
      const { error } = await sb().from('messages').insert({ conversation_id: conv.id, sender_id: me().id, content: encodeInvite(invite), message_type: 'text' });
      if (error) { console.error(error); stream && stream.getTracks().forEach(t => t.stop()); return toast('Could not send the request.', 'error'); }
    }
    S = newSession({ kind, roomId, convId: conv && conv.id, isHost: true, title: title || KIND_LABEL[kind] });
    S.ctl = settings.guestsControl ? 'all' : 'host';
    S.add = settings.guestsAdd ? 'all' : 'host';
    S.hostId = me().id;
    if (source && source.src && !source.src.list) { S.queue = [source.src]; S.qi = 0; }
    openStage();
    await connectChannel();
    if (!S || S.roomId !== roomId) { stream && stream.getTracks().forEach(t => t.stop()); return; }     // v36: connection failed and the session was closed
    if (kind === 'screen') attachScreenStream(stream);
    if (source && source.src && source.src.list) {
      const entries = await expandSource(source.src);
      if (S && entries.length) { S.queue = entries; S.qi = 0; await loadSource(entries[0], { announce: true, play: kind !== 'screen' }); hydrateTitles(); }
      else if (S) toast('Couldn’t read that playlist. Tap + to add a link.', 'warning');
    } else if (source && source.src) await loadSource(source.src, { announce: true, play: kind !== 'screen' });
    if (extras && extras.length && S && S.roomId === roomId && kind !== 'screen') addEntries(extras.slice(0, QMAX), { now: false });
    /* v167: an empty listen session fills its queue with suggested songs (in the background, so the stage opens at once) */
    if (kind === 'listen' && S && S.roomId === roomId && S.isHost && !S.queue.length && svOn()) {
      const s0 = S;
      (async () => {
        let r = null; try { r = await svSuggest(svSeedId(), 8); } catch (_) {}
        if (S !== s0 || !r || !r.items || !r.items.length || s0.queue.length) return;
        const ents = [];
        for (const t of r.items) { if (ents.length >= 6 || S !== s0 || s0.queue.length) break; const e = await svEntry(t); if (e) ents.push(e); }
        if (S === s0 && ents.length && !s0.queue.length) { s0.queue = ents; s0.qi = 0; await loadSource(ents[0], { announce: true, play: true }); hydrateTitles(); }
      })();
    }
    toast('Request sent in the chat. Waiting for others to join…');
  }

  /* ---- join (guest) ---- */
  async function join(invite, convId) {
    if (!me() || !sb()) return;
    if (S) {
      if (S.roomId === invite.r) { showStage(); return; }
      return toast('Leave your current session first.', 'warning');
    }
    S = newSession({ kind: invite.k, roomId: invite.r, convId, isHost: false, title: invite.t || KIND_LABEL[invite.k] });
    S.hostId = invite.h; S.hostName = invite.hn;
    openStage();
    ui.status.textContent = 'Connecting…';
    const joined = S; await connectChannel();
    if (!S || S !== joined) return;
    S.joinTimer = setTimeout(() => {                    // v36: 20 s (was 12) and a fresh look at who is in the room, so a slow phone doesn't see "already ended"
      if (!S || S.hostPresent) return;
      try { refreshPresence(); } catch (_) {}
      if (S && !S.hostPresent) endSession('This session has already ended.', true);
    }, 20000);
  }

  function newSession(o) {
    return Object.assign({
      peers: new Map(), pendingIce: new Map(), participants: new Map(), channel: null, hostPresent: false,
      offset: 0, bestRtt: Infinity, src: null, adapter: null, playing: false, queue: [], qi: -1, ctl: 'host',
      stream: null, chatLog: [], unread: 0, ending: false, hb: null, loadToken: 0, minimized: false, rate: 1, rep: 'off', shuf: false,
      autoNext: settings.autoNext !== false, sugg: [], suggFor: null, suggBusy: false, suggFail: false,
      svSugg: [], svSuggFor: null, svSuggBusy: false, svSuggFail: false
    }, o);
  }

  /* ---- channel ---- */
  async function connectChannel() {
    const s = S; const id = me().id;
    const ch = sb().channel('vntg-' + s.roomId, { config: { broadcast: { self: false }, presence: { key: id } } });
    s.channel = ch;
    const on = (ev, fn) => ch.on('broadcast', { event: ev }, m => { if (S === s) { try { fn(m.payload || {}); } catch (e) { console.error('[together]', ev, e); } } });

    on('state', onState);
    on('chat', onChat);
    on('creact', onChatReact);
    on('react', p => floatReaction(p.e, p.n));
    on('typing', p => showTyping(p.n));
    on('ptr', onPointer);
    on('rtc', onRtc);
    on('end', () => endSession('The host ended the session.', true));
    on('vote', p => {                       // host tallies queue votes from everyone (guests can't control playback)
      if (!s.isHost || typeof p.i !== 'number' || !s.queue[p.i]) return;
      s.votes = s.votes || {}; const set = new Set(s.votes[p.i] || []); set.has(p.from) ? set.delete(p.from) : set.add(p.from);
      s.votes[p.i] = [...set]; if (!set.size) delete s.votes[p.i];
      const need = Math.max(2, Math.ceil(s.participants.size / 2));
      if (set.size >= need) { s.votes = {}; send('votes', { v: {} }); playQueueIndex(p.i); sysMsg('Vote passed: ' + (s.queue[p.i].label || 'next track')); return; }
      send('votes', { v: s.votes }); renderControls();
    });
    on('add', async p => {                  // 4C-7: a guest asks the host to queue a link
      if (!s.isHost) return;
      s.jamAt = s.jamAt || {};
      if (typeof p.sv === 'string' && /^[\w-]{3,40}$/.test(p.sv)) {   // v90: a JioSaavn song id (the host resolves the stream itself)
        const c0 = jamCheck(s, { u: 'sv:' + p.sv, from: p.from }, Date.now(), s.jamAt[p.from]); if (!c0.ok || !svOn()) return;
        s.jamAt[p.from] = Date.now();
        let r = null; try { r = await VNSaavn.resolve(p.sv); } catch (_) {}
        const e0 = r && r.track ? await svEntry(Object.assign({}, r.track, { url: r.url })) : null;
        if (S !== s || !e0) return;
        addEntries([e0], { now: false });
        toast(String(p.n || 'A friend').slice(0, 30) + ' added “' + String(e0.label).slice(0, 40) + '”');
        return;
      }
      const c = jamCheck(s, p, Date.now(), s.jamAt[p.from]); if (!c.ok) return;
      s.jamAt[p.from] = Date.now();
      const src = parseSource(c.url); if (!src || src.prov === 'unsupported') return;
      const entries = await expandSource(src); if (S !== s || !entries.length) return;
      addEntries(entries.slice(0, 5), { now: false });
      toast(String(p.n || 'A friend').slice(0, 30) + ' added ' + Math.min(entries.length, 5) + (entries.length === 1 ? ' song' : ' songs'));
    });
    on('votes', p => { if (S === s && !s.isHost) { s.votes = p.v || {}; renderControls(); } });
    on('declined', p => { if (s.isHost) toast((p.n || 'Someone') + ' declined.'); });
    on('ping', p => { if (s.isHost) send('pong', { to: p.from, t0: p.t0, th: Date.now() }); });
    on('pong', p => {
      if (p.to !== id) return;
      const t1 = Date.now(); const rtt = t1 - p.t0;
      if (rtt < s.bestRtt * 1.3) { s.bestRtt = Math.min(s.bestRtt * 1.05 + 1, rtt); s.offset = p.th + rtt / 2 - t1; }
    });
    on('hello', p => {
      if (!s.isHost) return;
      broadcastState(false);
      if (s.kind === 'screen' && s.stream && p.id) makePeerForViewer(p.id);
    });

    ch.on('presence', { event: 'sync' }, () => { if (S === s) refreshPresence(); });
    ch.on('presence', { event: 'join', }, ({ key }) => {
      if (!(S === s && s.isHost && key !== id)) return;
      if (s.kind === 'screen') { if (s.stream) makePeerForViewer(key); }
      else setTimeout(() => { if (S === s) broadcastState(false); }, 400);   // v55: full state (incl. queue) to whoever just (re)joined
    });
    ch.on('presence', { event: 'leave' }, ({ key }) => { if (S === s) closePeer(key); });

    let subscribed = false;
    await new Promise(res => {
      const giveUp = setTimeout(res, 15000);                       // v36: if the channel never connects the screen used to wait forever
      ch.subscribe(async status => {
        if (status === 'SUBSCRIBED') {
          const wasDown = !!s._chDown; s._chDown = false; subscribed = true; clearTimeout(giveUp);
          try { await ch.track({ ...profileBrief(), role: s.isHost ? 'host' : 'guest' }); } catch (_) {}
          res();
          if (wasDown) { notice(null); toast('Back in sync', 'success'); if (s.isHost) setTimeout(() => { if (S === s) broadcastState(false); }, 300); }
          if (!s.isHost) {
            send('hello', { id });
            for (let i = 0; i < 4; i++) setTimeout(() => S === s && send('ping', { from: id, t0: Date.now() }), 250 * i);
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (S === s && !s.ending) { if (!s._chDown) toast('Connection to the session was lost. Reconnecting…', 'warning'); s._chDown = true; notice('Reconnecting to the session…'); }
        }
      });
    });
    if (!subscribed) { if (S === s && !s.ending) endSession('Couldn’t connect to the session. Check your internet and try again.', true); return; }
    if (!s.isHost) s.pingTimer = setInterval(() => { if (S === s) send('ping', { from: id, t0: Date.now() }); }, 20000);
    if (s.isHost) s.hb = setInterval(() => { if (S === s && s.playing) broadcastState(true); }, 2000);
  }

  function send(event, payload) {
    if (!S || !S.channel) return;
    try { S.channel.send({ type: 'broadcast', event, payload: { ...payload, from: me().id } }); } catch (e) { console.warn(e); }
  }

  function refreshPresence() {
    const st = S.channel.presenceState(); S.participants.clear(); let host = false;
    for (const [key, metas] of Object.entries(st)) {
      const m = metas[metas.length - 1]; S.participants.set(key, m);
      if (m.role === 'host') { host = true; S.hostId = key; S.hostName = m.name; }
    }
    const keys = new Set(S.participants.keys());
    if (S._pkeys) {
      keys.forEach(k => { if (!S._pkeys.has(k) && k !== me().id) sysMsg(((S.participants.get(k) || {}).name || 'Someone') + ' joined'); });
      S._pkeys.forEach(k => { if (!keys.has(k) && k !== me().id) sysMsg(((S._pnames && S._pnames[k]) || 'Someone') + ' left'); });
    }
    S._pkeys = keys; S._pnames = Object.fromEntries([...S.participants].map(([k, v]) => [k, v.name]));
    S.hostPresent = host || S.isHost;
    if (host && S.joinTimer) { clearTimeout(S.joinTimer); S.joinTimer = null; }
    if (!S.isHost && !host && S.hadHost) {
      clearTimeout(S.hostGone);
      S.hostGone = setTimeout(() => { if (S && !S.hostPresent) endSession('The host left, so the session ended.', true); }, 20000);
    }
    if (host) { S.hadHost = true; clearTimeout(S.hostGone); }
    renderParticipants();
  }

  /* =========================================================
     STAGE UI
  ========================================================= */
  function openStage() {
    closeStage();
    const root = el('div', 'vntg-stage');
    root.id = 'vntgStage';
    root.innerHTML = `
      <div class="vntg-top">
        <div class="vntg-top-l">
          <span class="vntg-kind">${svg(S.kind)}</span>
          <div class="vntg-titles"><b class="vntg-title">${esc(S.title)}</b><span class="vntg-status" id="vntgStatus"></span></div>
        </div>
        <div class="vntg-people" id="vntgPeople" aria-label="In this session"></div>
        <div class="vntg-top-r">
          <button type="button" class="vntg-ib" id="vntgFull" aria-label="Full screen">${svg('full')}</button>
          <button type="button" class="vntg-ib" id="vntgMin" aria-label="Minimise">${svg('min')}</button>
          <button type="button" class="vntg-ib vntg-danger" id="vntgLeave" aria-label="${S.isHost ? 'End session' : 'Leave session'}">${svg('close')}</button>
        </div>
      </div>
      <div class="vntg-body" id="vntgBody">
        <div class="vntg-content" id="vntgContent"></div>
        <div class="vntg-notice" id="vntgNotice" hidden></div>
        <div class="vntg-tapplay" id="vntgTap" hidden><button type="button" class="vntg-bigbtn">${svg('play')} Tap to start</button></div>
        <div class="vntg-ptr" id="vntgPtrLayer"></div>
        <div class="vntg-react-layer" id="vntgReactLayer"></div>
      </div>
      <div class="vntg-bottom">
        <div class="vntg-controls" id="vntgControls"></div>
        <div class="vntg-float" id="vntgFloat" aria-live="polite"></div>
        <div class="vntg-typing" id="vntgTyping" hidden></div>
        <div class="vntg-history" id="vntgHistory" hidden></div>
        <div class="vntg-quick" id="vntgQuick" hidden>${['Ready?', 'Wait for me ✋', 'Pause please', 'Play again 🔁', 'Loving this 😍', 'Brb'].map(t => `<button type="button" data-q="${t}">${t}</button>`).join('')}</div>
        <form class="vntg-chatbar" id="vntgChatForm" autocomplete="off">
          <button type="button" class="vntg-ib" id="vntgHistBtn" aria-label="Chat history">${svg('chat')}<i class="vntg-badge" id="vntgBadge" hidden></i></button>
          <input id="vntgChatInput" type="text" maxlength="500" placeholder="Say something…" enterkeyhint="send" autocapitalize="sentences" aria-label="Message">
          <button type="button" class="vntg-ib" id="vntgEmoBtn" aria-label="Reactions" aria-expanded="false">${svg('smile')}</button>
          <div class="vntg-emojis">${['❤️', '😂', '🔥', '👏', '😮', '😢', '👍', '🎉'].map(e => `<button type="button" class="vntg-emo" data-e="${e}" aria-label="React ${e}">${e}</button>`).join('')}</div>
          <button type="submit" class="vntg-ib vntg-send" aria-label="Send">${svg('send')}</button>
        </form>
      </div>`;
    document.body.appendChild(root);
    const mini = el('div', 'vntg-mini'); mini.id = 'vntgMini'; mini.hidden = true;
    mini.innerHTML = `<button type="button" class="vntg-mini-open" aria-label="Open session"><span class="vntg-kind">${svg(S.kind)}</span><span class="vntg-mini-t"></span></button><button type="button" class="vntg-mini-pp" aria-label="Play or pause" hidden></button><button type="button" class="vntg-mini-x vntg-ib" aria-label="Leave">${svg('close')}</button>`;
    document.body.appendChild(mini);

    ui = {
      root, mini, status: root.querySelector('#vntgStatus'), people: root.querySelector('#vntgPeople'), content: root.querySelector('#vntgContent'),
      notice: root.querySelector('#vntgNotice'), tap: root.querySelector('#vntgTap'), ptr: root.querySelector('#vntgPtrLayer'), reacts: root.querySelector('#vntgReactLayer'),
      controls: root.querySelector('#vntgControls'), float: root.querySelector('#vntgFloat'), history: root.querySelector('#vntgHistory'),
      input: root.querySelector('#vntgChatInput'), typing: root.querySelector('#vntgTyping'), badge: root.querySelector('#vntgBadge'), body: root.querySelector('#vntgBody')
    };
    ui.status.textContent = S.isHost ? 'Waiting for others…' : '';
    root.classList.add('kind-' + S.kind);
    document.documentElement.classList.add('vntg-open');
    document.dispatchEvent(new CustomEvent('vntg:change'));

    root.querySelector('#vntgLeave').onclick = () => confirmLeave();
    root.querySelector('#vntgMin').onclick = () => minimize(true);
    root.querySelector('#vntgFull').onclick = toggleFullscreen;
    mini.querySelector('.vntg-mini-open').onclick = () => minimize(false);
    mini.querySelector('.vntg-mini-x').onclick = () => confirmLeave();
    root.querySelector('#vntgChatForm').addEventListener('submit', e => { e.preventDefault(); sendChat(); });
    root.querySelector('#vntgHistBtn').onclick = () => { ui.history.hidden = !ui.history.hidden; if (!ui.history.hidden) { S.unread = 0; ui.badge.hidden = true; renderHistory(); } };
    const quick = root.querySelector('#vntgQuick');
    quick.onclick = e => { const b = e.target.closest('button[data-q]'); if (b) pushChat(b.dataset.q); };
    ui.input.addEventListener('focus', () => { if (!ui.input.value) quick.hidden = false; });
    ui.input.addEventListener('input', () => { quick.hidden = !!ui.input.value; });
    ui.history.addEventListener('click', e => { const r = e.target.closest('.vntg-rx'); if (r) { reactToChat(r.dataset.id, r.dataset.e); return; } const b = e.target.closest('.vntg-bub'); if (b && b.dataset.id && !e.target.closest('a')) { const now = Date.now(); if (now - (b._lt || 0) < 350) reactToChat(b.dataset.id, '❤️'); b._lt = now; } });
    root.querySelectorAll('.vntg-emo').forEach(b => b.onclick = () => { floatReaction(b.dataset.e, 'You'); send('react', { e: b.dataset.e, n: profileBrief().name }); });
    const chatForm = root.querySelector('#vntgChatForm'); const emoBtn = root.querySelector('#vntgEmoBtn');
    emoBtn.onclick = () => { const o = chatForm.classList.toggle('emo-open'); emoBtn.setAttribute('aria-expanded', o); };
    ui.input.addEventListener('input', () => { const n = Date.now(); if (ui.input.value && n - (S._typedAt || 0) > 2500) { S._typedAt = n; send('typing', { n: profileBrief().name }); } });
    ui.float.addEventListener('click', e => { if (e.target.closest('.vntg-fmsg') && ui.history.hidden) root.querySelector('#vntgHistBtn').click(); });
    ui.tap.querySelector('button').onclick = () => { ui.tap.hidden = true; if (S && S.adapter) { S.adapter.play(); } };
    ui.tap.addEventListener('click', e => { if (e.target === ui.tap) ui.tap.querySelector('button').click(); });
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVis);
    renderControls(); renderParticipants();
    if (S.kind === 'screen' && !S.isHost) renderScreenViewerPlaceholder();
    if (S.kind !== 'screen' && !S.src) renderEmptyState();
  }

  function closeStage() {
    document.removeEventListener('fullscreenchange', onFsChange);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    const r = $('vntgStage'); if (r) r.remove();
    const m = $('vntgMini'); if (m) m.remove();
    document.documentElement.classList.remove('vntg-open');
    ui = null;
  }
  const showStage = () => minimize(false);

  function minimize(v) {
    if (!ui || !S) return;
    S.minimized = !!v;
    ui.root.classList.toggle('is-min', !!v);
    ui.mini.hidden = !v;
    if (v && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    document.documentElement.classList.toggle('vntg-open', !v);
    refreshMini();
  }
  /* v26: Now-playing card on the Together tab */
  function refreshNow() {
    const box = $('vntgNow'); if (!box) return;
    const on = !!(S && S.kind !== 'screen' && S.src);
    box.hidden = !on; box.classList.toggle('is-playing', !!(on && S.playing));
    if (!on) return;
    const k = $('vntgNowK'), t = $('vntgNowT'), pp = $('vntgNowPP');
    if (k) k.textContent = 'Now playing · ' + (S.title || 'Together');
    if (t) t.textContent = S.src.label || KIND_LABEL[S.kind] || 'Playing';
    if (pp) { pp.hidden = !(S.adapter && canControl()); pp.innerHTML = svg(S.playing ? 'pause' : 'play'); }
  }
  function refreshMini() {
    refreshNow();
    if (!ui || !S) return;
    ui.mini.querySelector('.vntg-mini-t').textContent = S.title + (S.src && S.src.label ? ' · ' + S.src.label : '');
    const pp = ui.mini.querySelector('.vntg-mini-pp');
    const can = S.adapter && canControl();
    pp.hidden = !can;
    if (can) { pp.innerHTML = svg(S.playing ? 'pause' : 'play'); pp.className = 'vntg-mini-pp vntg-ib'; pp.onclick = () => togglePlay(); }
  }

  function toggleFullscreen() {
    if (!ui) return;
    if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
    const t = ui.root;
    const fn = t.requestFullscreen || t.webkitRequestFullscreen;
    if (fn) { Promise.resolve(fn.call(t)).catch(() => ui.root.classList.toggle('is-theater')); }
    else ui.root.classList.toggle('is-theater');   // iOS Safari: no element fullscreen -> fill the viewport
    updateFsIcon();
  }
  function onFsChange() { updateFsIcon(); }
  function updateFsIcon() {
    if (!ui) return;
    const on = !!document.fullscreenElement || ui.root.classList.contains('is-theater');
    ui.root.classList.toggle('is-full', on);
    const b = ui.root.querySelector('#vntgFull'); if (b) b.innerHTML = svg(on ? 'exitfull' : 'full');
  }
  function onKey(e) {
    if (!S || S.minimized) return;
    if (e.key === 'Escape' && ui && ui.root.classList.contains('is-theater')) { ui.root.classList.remove('is-theater'); updateFsIcon(); }
  }
  function onVis() {
    if (!S) return;
    S._quietUntil = Date.now() + 2500; /* ignore the burst of events when the app returns to the foreground */
    if (document.visibilityState !== 'visible' || S.kind === 'screen') return;
    const s = S;   // v55: phones throttle background tabs, so the player may be stale - resync once we are visible again
    setTimeout(() => { if (S !== s) return; if (s.isHost) broadcastState(false); else send('hello', { id: me().id }); }, 700);
  }

  function renderParticipants() {
    if (!ui || !S) return;
    const list = [...S.participants.values()];
    ui.people.innerHTML = list.slice(0, 5).map(p => `<span class="vntg-av${p.role === 'host' ? ' is-host' : ''}" title="${esc(p.name)}${p.role === 'host' ? ' (host)' : ''}">${p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : esc((p.name || '?').trim().slice(0, 1).toUpperCase())}</span>`).join('') + (list.length > 5 ? `<span class="vntg-av">+${list.length - 5}</span>` : '');
    const others = list.length - 1;
    if (S.isHost) ui.status.textContent = others > 0 ? `${others} watching/listening` : 'Waiting for others…';
    else ui.status.textContent = S.hostName ? `Hosted by ${S.hostName}` : '';
  }

  function notice(msg) { if (!ui) return; ui.notice.hidden = !msg; ui.notice.textContent = msg || ''; }

  /* ---- confirm leave ---- */
  async function confirmLeave() {
    if (!S) return;
    if (S.isHost && S.participants.size > 1) {
      const ok = window.VNUI && VNUI.confirm ? await VNUI.confirm({ title: 'End session for everyone?', message: 'Others will be disconnected.', confirmText: 'End session', danger: true }) : false;
      if (!ok) return;
    }
    endSession(null, false);
  }

  function endSession(message, remote) {
    const s = S; if (!s || s.ending) return;
    s.ending = true;
    try { if (s.isHost && !remote) send('end', {}); } catch (_) {}
    clearInterval(s.hb); clearInterval(s.pingTimer); clearTimeout(s._nudge); clearTimeout(s.joinTimer); clearTimeout(s.hostGone);
    s.peers.forEach((pc, k) => { try { pc.close(); } catch (_) {} });
    s.peers.clear();
    if (s.stream) s.stream.getTracks().forEach(t => { t.onended = null; try { t.stop(); } catch (_) {} });
    try { s.adapter && s.adapter.destroy(); } catch (_) {}
    stopKeepAlive(); clearInterval(bgTimer); try { if ('mediaSession' in navigator) { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; } } catch (_) {}
    const ch = s.channel;
    if (ch) { try { ch.untrack(); } catch (_) {} setTimeout(() => { try { sb().removeChannel(ch); } catch (_) {} }, 150); }
    S = null;
    closeStage();
    try { if (s._sharedMood || s.isHost) { window.VN13 && VN13.applyChatMood ? VN13.applyChatMood() : VN12.setMoodOverride(null); } } catch (_) {}
    if (message) toast(message);
    refreshTogetherPane();
    document.dispatchEvent(new CustomEvent('vntg:change'));
  }

  /* =========================================================
     LISTEN / WATCH  (synced playback)
  ========================================================= */
  const canControl = () => !!S && (S.isHost || S.ctl === 'all');
  /* 4C-7 Jam queue: a guest who cannot control playback may still ADD songs when the host allows it (S.add === 'all').
     The guest sends only a link; the host re-parses it, checks the limits and adds it, so a guest never writes the queue directly. */
  const canAdd = () => !!S && S.kind !== 'screen' && (canControl() || S.add === 'all');
  const sheetMode = () => canControl() ? 'c' : canAdd() ? 'a' : 'n';
  const JAM_URL_MAX = 300, JAM_GAP_MS = 2000;
  /* pure check used by the host handler (and by tests): returns { ok:true, url } or { ok:false, why } */
  function jamCheck(sess, p, now, lastAt) {
    if (!sess || !sess.isHost || sess.kind === 'screen') return { ok: false, why: 'not-host' };
    if (sess.add !== 'all') return { ok: false, why: 'off' };
    const u = p && typeof p.u === 'string' ? p.u.trim() : '';
    if (!u || u.length > JAM_URL_MAX) return { ok: false, why: 'bad-link' };
    if (typeof p.from !== 'string' || !p.from) return { ok: false, why: 'no-sender' };
    if (lastAt && now - lastAt < JAM_GAP_MS) return { ok: false, why: 'too-fast' };
    if ((sess.queue || []).length >= QMAX) return { ok: false, why: 'full' };
    return { ok: true, url: u };
  }
  const hostNow = () => Date.now() + (S && !S.isHost ? S.offset : 0);

  function renderEmptyState() {
    if (!ui || !S) return;
    ui.content.innerHTML = `<div class="vntg-empty">${svg(S.kind)}<h3>${S.kind === 'listen' ? 'Pick something to listen to' : 'Pick something to watch'}</h3><p>${canControl() ? (S.kind === 'listen' ? 'Tap + to pick a song or a suggestion.' : 'Tap + below to add a link or a playlist.') : 'Waiting for the host to pick something…'}</p></div>`;
    renderControls();
  }

  function mkCbs(s, src) {
    return {
      user: (type, t) => onUserPlayerEvent(type, t),
      title: t => { if (t && S === s && s.src === src) { const first = src.label !== t; src.label = t; const e = $('vntgSong'); if (e) e.textContent = t; refreshMini(); updateMediaSession(); if (first) sysMsg('Now playing: ' + t); rememberRecent(src); } },
      bg: () => { if (S === s && S.want && document.hidden && S.adapter) { try { S.adapter.play(); startKeepAlive(); } catch (_) {} } },
      blocked: () => { if (ui) ui.tap.hidden = false; },
      error: m => notice(m)
    };
  }

  async function loadSource(src, { announce = false, play = true, at = 0 } = {}) {
    if (!S) return;
    const s = S; const token = ++s.loadToken;
    if (src.prov === 'youtube' && s.adapter && s.adapter.swap && s.src && s.src.prov === 'youtube' && ui && $('vntgDisc') && document.hidden) {
      s.src = src; notice(null); ui.tap.hidden = true;
      s.adapter.setCb(mkCbs(s, src)); s.adapter.swap(src.id, at, play);
      const im = $('vntgDisc').querySelector('img'); if (im) im.src = `https://i.ytimg.com/vi/${src.id}/hqdefault.jpg`;
      const so = $('vntgSong'); if (so) so.textContent = src.label || PROV_NAME[src.prov];
      s.playing = !!play; s.want = !!play; renderPlayState(); renderControls(); refreshMini();
      if (announce && canControl()) broadcastState(false);
      rememberRecent(src); hydrateTitles(); renderUpNext();
      setTimeout(() => { if (S === s && s.src === src) refreshSuggestions(false); }, 1500);
      return;
    }
    if (s.adapter) { try { s.adapter.destroy(); } catch (_) {} s.adapter = null; }
    s.src = src; s.playing = false; notice(null); ui.tap.hidden = true;
    if (src.sv) rememberSong({ sid: src.sv });
    ui.content.innerHTML = '';
    ui.root.classList.toggle('is-synced', SYNCED.has(src.prov));
    ui.root.dataset.prov = src.prov;

    if (src.prov === 'unsupported') { ui.content.innerHTML = `<div class="vntg-empty">${svg('link')}<h3>Can’t play that here</h3><p>${esc(src.why || 'Unsupported link.')}</p></div>`; renderControls(); return; }

    if (!SYNCED.has(src.prov)) {
      const wrap = el('div', 'vntg-embed vntg-embed-' + src.prov);
      const f = document.createElement('iframe');
      f.src = embedUrl(src); f.allow = 'autoplay; encrypted-media; picture-in-picture; clipboard-write; fullscreen'; f.allowFullscreen = true;
      f.setAttribute('loading', 'eager'); f.referrerPolicy = 'strict-origin-when-cross-origin';
      wrap.appendChild(f); ui.content.appendChild(wrap);
      src.label = src.label || PROV_NAME[src.prov];
      notice(`${PROV_NAME[src.prov]} doesn’t allow synced playback — everyone sees the same ${src.prov === 'instagram' || src.prov === 'tiktok' ? 'reel' : 'video'}, but press play yourselves (or use Screen share for a perfectly synced view).`);
      renderControls(); refreshMini();
      if (announce && canControl()) broadcastState(false);
      return;
    }

    const stageArt = el('div', 'vntg-art'); ui.content.appendChild(stageArt);
    const audioOnly = S.kind === 'listen' || src.prov === 'audio';
    const artU = src.prov === 'youtube' ? 'https://i.ytimg.com/vi/' + src.id + '/hqdefault.jpg' : (/^https:\/\//i.test(src.art || '') ? src.art : '');
    if (audioOnly) {
      stageArt.innerHTML = `<div class="vntg-disc ${artU ? '' : 'no-art'}" id="vntgDisc">${artU ? `<img alt="" referrerpolicy="no-referrer" src="${esc(artU)}">` : svg('listen')}</div><div class="vntg-eq" id="vntgEq"><i></i><i></i><i></i><i></i><i></i></div><div class="vntg-song" id="vntgSong">${esc(src.label || PROV_NAME[src.prov])}</div>`;
    }
    const mount = el('div', 'vntg-player' + (audioOnly ? ' is-listen' : '')); ui.content.appendChild(mount);
    const cbs = mkCbs(s, src);
    const adapter = makeAdapter(mount, src, cbs);
    s.adapter = adapter;
    try { await adapter.load(); } catch (e) { if (S === s) notice('Could not load this link.'); return; }
    if (S !== s || token !== s.loadToken) { try { adapter.destroy(); } catch (_) {} return; }
    adapter.setVolume(volPlain()); try { adapter.setMuted(false); } catch (_) {} applyBoost();
    try { adapter.setRate && adapter.setRate(S.rate || 1); } catch (_) {}
    renderControls(); refreshMini();
    if (at) adapter.seek(at);
    if (play) { adapter.play(); s.playing = true; s.want = true; }
    renderPlayState();
    if (announce && canControl()) broadcastState(false);
    startUiTick();
    rememberRecent(src); hydrateTitles(); renderUpNext();
    setTimeout(() => { if (S === s && s.src === src) refreshSuggestions(false); }, 1500);
  }

  let tick = null;
  function startUiTick() {
    clearInterval(tick);
    tick = setInterval(() => {
      if (!S || !S.adapter) { clearInterval(tick); return; }
      if (document.hidden) { const real0 = S.adapter.playing(); if (real0 !== S.playing && !S._settling) S.playing = real0; return; }   // v36: no DOM work while the screen is off
      const t = S.adapter.time(); const d = S.adapter.duration();
      const bar = $('vntgSeek'); const tl = $('vntgTime');
      if (bar && !bar.dataset.drag) { bar.max = d || 1; bar.value = t; }
      if (tl) tl.textContent = fmtTime(t) + ' / ' + fmtTime(d);
      if (ui && !ui.tap.hidden && S.adapter.playing()) ui.tap.hidden = true;
      const real = S.adapter.playing();
      if (real !== S.playing && !S._settling) { S.playing = real; renderPlayState(); }
    }, 400);
  }

  function renderPlayState() {
    if (!ui) return;
    const b = $('vntgPP'); if (b) b.innerHTML = svg(S.playing ? 'pause' : 'play');
    const d = $('vntgDisc'); if (d) d.classList.toggle('spin', !!S.playing);
    const eq = $('vntgEq'); if (eq) eq.classList.toggle('on', !!S.playing);
    refreshMini(); updateMediaSession(); S.playing ? startKeepAlive() : stopKeepAlive();
  }

  /* =========================================================
     v25 — background play, lock-screen controls, extra volume
  ========================================================= */
  let keepEl = null; let bgTimer = null; let msInit = false;
  function silentUrl() {
    const sr = 8000, n = sr, b = new ArrayBuffer(44 + n), v = new DataView(b);
    const w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
    new Uint8Array(b, 44).fill(128); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }
  function startKeepAlive() {
    try {
      if (!S || S.kind === 'screen') return;
      if (!keepEl) { keepEl = new Audio(silentUrl()); keepEl.loop = true; keepEl.volume = 0.02; keepEl.setAttribute('playsinline', ''); }
      if (keepEl.paused) keepEl.play().catch(() => {});
    } catch (_) {}
  }
  function stopKeepAlive() { try { keepEl && !keepEl.paused && keepEl.pause(); } catch (_) {} }
  function updateMediaSession() {
    if (!('mediaSession' in navigator) || !S || S.kind === 'screen' || !S.src) return;
    try {
      const t = qLabel(S.src);
      const yt = S.src.prov === 'youtube' && YTID.test(S.src.id || '');   /* v27: several sizes so Android / iOS / Chrome pick a sharp cover for the notification card */
      const art = yt ? [
        { src: 'https://i.ytimg.com/vi/' + S.src.id + '/default.jpg', sizes: '120x90', type: 'image/jpeg' },
        { src: 'https://i.ytimg.com/vi/' + S.src.id + '/mqdefault.jpg', sizes: '320x180', type: 'image/jpeg' },
        { src: 'https://i.ytimg.com/vi/' + S.src.id + '/hqdefault.jpg', sizes: '480x360', type: 'image/jpeg' },
        { src: 'https://i.ytimg.com/vi/' + S.src.id + '/sddefault.jpg', sizes: '640x480', type: 'image/jpeg' }
      ] : [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }];
      navigator.mediaSession.metadata = new MediaMetadata({ title: t === 'YouTube' ? 'YouTube' : t, artist: 'Together · ' + S.title, album: 'VNmessenger', artwork: art });
      navigator.mediaSession.playbackState = S.playing ? 'playing' : 'paused';
      if (!msInit) {
        msInit = true;
        const h = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch (_) {} };
        h('play', () => { if (S && S.adapter && canControl()) { S.want = true; S.adapter.play(); S.playing = true; renderPlayState(); emitState(); } });
        h('pause', () => { if (S && S.adapter && canControl()) { S.want = false; S.adapter.pause(); S.playing = false; renderPlayState(); emitState(); } });
        h('nexttrack', () => nextTrack());
        h('previoustrack', () => prevTrack());
        h('seekbackward', () => skipBy(-10));
        h('seekforward', () => skipBy(10));
        h('stop', () => { if (S && S.adapter && canControl()) { S.want = false; S.adapter.pause(); S.playing = false; renderPlayState(); emitState(); } });
        /* keep the card's progress bar moving: one cheap update every 5 s while something plays */
        setInterval(() => { try { if (!S || !S.adapter || !S.playing || !navigator.mediaSession.setPositionState) return; const d = S.adapter.duration(); if (d > 0 && isFinite(d)) navigator.mediaSession.setPositionState({ duration: d, playbackRate: S.rate || 1, position: Math.min(d, Math.max(0, S.adapter.time())) }); } catch (_) {} }, 5000);
        h('seekto', d => { if (S && S.adapter && canControl() && d && typeof d.seekTime === 'number') { S.adapter.seek(d.seekTime); emitState(); } });
      }
      if (S.adapter && navigator.mediaSession.setPositionState) { const d = S.adapter.duration(); if (d > 0 && isFinite(d)) navigator.mediaSession.setPositionState({ duration: d, playbackRate: S.rate || 1, position: Math.min(d, Math.max(0, S.adapter.time())) }); }
    } catch (_) {}
  }
  function applyBoost() {
    if (!S || !S.adapter || !S.adapter.setBoost) return;
    S.adapter.setBoost(boostGain());
  }
  /* v27: volume 0-300. The element/player volume tops out at 100; everything above is Web Audio gain (direct audio only) */
  const volPlain = () => Math.min(100, Math.max(0, settings.volume)) / 100;
  const boostGain = () => (settings.boost !== false ? Math.min(3, Math.max(1, settings.volume / 100)) : 1);
  const boostCapable = () => !!(S && S.src && (S.src.prov === 'audio' || S.src.prov === 'video'));
  function volHint() {
    return settings.volume > 100 && S && S.src && !boostCapable() ? 'Above 100 % only works for direct audio links (.mp3, .m4a…). YouTube plays at its own maximum.' : '';
  }
  function setVolumeAll(v) {
    v = Math.min(300, Math.max(0, Math.round(v)));
    S.muted = v === 0; if (v > 0) { settings.volume = v; Settings.set('volume', v); }
    if (S.adapter) { try { S.adapter.setMuted(S.muted); S.adapter.setVolume(Math.min(100, v) / 100); } catch (_) {} applyBoost(); }
    return v;
  }
  /* the OS may pause the page when the screen locks: ask again straight away and then every 1.8 s while hidden */
  const resumeNow = () => { try { if (S && S.adapter && S.want && !S.adapter.playing()) S.adapter.play(); } catch (_) {} startKeepAlive(); };
  document.addEventListener('visibilitychange', () => {
    clearInterval(bgTimer);
    if (!S || S.kind === 'screen') return;
    if (document.hidden) {
      S._hiddenAt = Date.now();
      [150, 500, 1100].forEach(ms => setTimeout(() => { if (document.hidden) resumeNow(); }, ms));
      bgTimer = setInterval(() => { if (!S || !S.adapter || !S.want) { clearInterval(bgTimer); return; } resumeNow(); }, 1800);
    } else if (S.want && S.adapter) {
      resumeNow();
      /* v26: say honestly when the phone did not let it play in the background */
      const s0 = S, away = Date.now() - (S._hiddenAt || Date.now());
      setTimeout(() => { if (S === s0 && s0.want && s0.adapter && !s0.adapter.playing() && away > 3000) { s0.playing = false; renderPlayState(); notice(s0.src && s0.src.prov === 'youtube' ? 'Your phone paused the music while the app was in the background — YouTube does not allow background play in a browser. Tap play to continue. Direct audio links (.mp3) keep playing with the screen off.' : 'Your phone paused the music in the background. Tap play to continue.'); } }, 1500);
    }
  });
  /* the first tap anywhere also "unlocks" the silent keep-alive sound that tells the phone this page is a music player */
  document.addEventListener('pointerdown', () => { if (S && S.want && S.kind !== 'screen') startKeepAlive(); }, { passive: true });

  /* =========================================================
     v14 — a simple player
       row 1  seek bar + time
       row 2  mute · previous · play/pause · next · (guests) catch me up
       row 3  "Up next" pill  +  round + button
     Everything else (add a link or playlist, suggestions, the queue,
     repeat / shuffle / speed / volume, permissions) lives in ONE sheet
     that opens from the pill or the + button.
  ========================================================= */
  const QMAX = 40;                         // keeps the broadcast state small on the free tier
  const RECENT_KEY = 'vn_tg_recent_v1';
  const YTID = /^[\w-]{11}$/;
  const ytUrl = id => 'https://youtu.be/' + id;
  const ytThumb = id => 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';
  const mkYt = (id, label) => ({ prov: 'youtube', id, url: ytUrl(id), label: label || '' });
  const qLabel = q => (q && q.label && q.label !== PROV_NAME[q.prov]) ? q.label : ((q && PROV_NAME[q.prov]) || 'Link');
  const titleCache = new Map();

  /* ---------- v90: JioSaavn songs inside a session ----------
     A song becomes an ordinary 'audio' queue entry (a stream URL plus a label and cover), so every device plays the same
     file and the existing sync, queue, voting and Jam rules apply unchanged. A guest only sends the song id; the host resolves it. */
  const svOn = () => !!(window.VNSaavn && typeof VNSaavn.search === 'function');
  async function svEntry(tr) {
    if (!tr) return null;
    let url = /^https:\/\//i.test(tr.url || '') ? tr.url : '';
    if (!url && tr.sid && svOn()) { try { const r = await VNSaavn.resolve(tr.sid); url = r && r.url || ''; if (r && r.track && !tr.cover) tr.cover = r.track.cover; } catch (_) {} }
    if (!/^https:\/\//i.test(url)) return null;
    const label = [tr.title, tr.artist].filter(Boolean).join(' · ').slice(0, 110) || 'Song';
    return { prov: 'audio', url, label, art: /^https:\/\//i.test(tr.cover || '') ? tr.cover : '', sv: tr.sid ? String(tr.sid).slice(0, 40) : '' };
  }
  const LAST_SV_KEY = 'vn_tg_last_sv';
  const svSeedId = () => { if (S && S.src && S.src.sv) return String(S.src.sv); try { return localStorage.getItem(LAST_SV_KEY) || ''; } catch (_) { return ''; } };
  const rememberSong = tr => { if (tr && tr.sid) { try { localStorage.setItem(LAST_SV_KEY, String(tr.sid).slice(0, 40)); } catch (_) {} } };

  /* v167: suggested songs — similar to the last song, or trending when there is no seed */
  async function svSuggest(seed, limit) {
    if (!svOn()) return { ok: false, items: [] };
    limit = limit || 10;
    const out = [], seen = new Set();
    const add = list => (list || []).forEach(t => { if (t && t.sid && !seen.has(t.sid) && !(S && S.queue.some(q => q.sv && q.sv === String(t.sid)))) { seen.add(t.sid); out.push(t); } });
    const sid = String(seed || svSeedId() || '').replace(/^sv:/, '');
    if (sid) { try { const r = await VNSaavn.suggestions(sid, { limit: limit + 4 }); if (r && r.ok) add(r.items); } catch (_) {} }
    if (out.length < 6) { try { const r = await VNSaavn.trending(undefined, {}); if (r && r.ok) add(r.items); } catch (_) {} }
    return { ok: out.length > 0, items: out.slice(0, limit) };
  }

  /* one row layout for every song list (picker, suggested songs, search results) */
  function svRowsHtml(items, rowOpts) {
    const canNow = !!(rowOpts && rowOpts.now);
    return items.map((t, i) => `<div class="vntg-svr"><span class="vntg-svc">${t.cover ? `<img loading="lazy" alt="" referrerpolicy="no-referrer" src="${esc(t.cover)}">` : '<i>♪</i>'}</span><span class="vntg-svt"><b>${esc(t.title || 'Song')}</b><small>${esc(t.artist || t.movie || '')}</small></span>${canNow ? `<button type="button" class="vntg-svb pri" data-i="${i}" data-m="now" aria-label="Play ${esc(t.title || 'song')} now">${svg('play')}</button>` : ''}<button type="button" class="vntg-svb${canNow ? '' : ' pri'}" data-i="${i}" data-m="add" aria-label="${esc((rowOpts && rowOpts.addLabel) || 'Add')} ${esc(t.title || 'song')}">${svg('plus')}</button><button type="button" class="vntg-svb vntg-svb-more" data-i="${i}" data-m="more" aria-label="More options for ${esc(t.title || 'song')}" aria-haspopup="menu">⋯</button></div>`).join('');
  }
  function openSongMenu(anchor, t, rowOpts) {
    document.querySelectorAll('.vntg-menu').forEach(m => m.remove());
    const m = el('div', 'vntg-menu'); m.setAttribute('role', 'menu');
    const acts = [];
    if (rowOpts && rowOpts.now) { acts.push(['Play now', 'now']); acts.push(['Add as next song', 'next']); }
    acts.push([(rowOpts && rowOpts.addLabel) || 'Add to queue', 'add']);
    const link = t && t.url && /^https:\/\//i.test(t.url) ? t.url : '';
    if (link) acts.push(['Copy link', () => { const done = () => toast('Link copied'); try { navigator.clipboard.writeText(link).then(done, () => toast('Could not copy the link.', 'warning')); } catch (_) { toast('Could not copy the link.', 'warning'); } }]);
    m.innerHTML = acts.map(([label], i) => `<button type="button" role="menuitem" data-i="${i}">${esc(label)}</button>`).join('');
    document.body.appendChild(m);
    const r = anchor.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(innerWidth - 210, r.right - 200)) + 'px';
    m.style.top = Math.max(8, Math.min(innerHeight - (acts.length * 42 + 70), r.bottom + 6)) + 'px';
    const off = () => { m.remove(); document.removeEventListener('click', off, true); document.removeEventListener('scroll', off, true); };
    setTimeout(() => { document.addEventListener('click', off, true); document.addEventListener('scroll', off, true); }, 0);
    m.onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; const a = acts[+b.dataset.i]; off(); if (!a) return; if (typeof a[1] === 'function') a[1](); else Promise.resolve(rowOpts && rowOpts.onPick(t, a[1], null)).catch(() => {}); };
  }
  function svMount(root, opts) {
    if (!svOn()) { root.hidden = true; return; }
    opts = opts || {};
    const rowOpts = { now: !!opts.now, addLabel: opts.addLabel || (opts.now ? 'Add to queue' : 'Add'), onPick: opts.onPick };
    root.innerHTML = `<div class="vntg-pl-sec"><b>${esc(opts.title || 'Suggested songs')}</b><small class="vntg-sv-by">JioSaavn</small></div><form class="vntg-sv-f" autocomplete="off"><input type="search" enterkeyhint="search" inputmode="search" maxlength="100" placeholder="Search songs, artists, albums" aria-label="Search songs"><button type="submit" class="vntg-btn">Search</button></form><div class="vntg-sv-out" aria-live="polite"></div>`;
    const f = root.querySelector('form'), q = root.querySelector('input'), out = root.querySelector('.vntg-sv-out');
    let items = [], seq = 0, tm = 0;
    const draw = msg => { out.innerHTML = msg ? `<p class="vntg-pl-note">${esc(msg)}</p>` : svRowsHtml(items, rowOpts); };
    const suggest = async () => {
      const my = ++seq; draw('Loading songs…');
      let r = null; try { r = await svSuggest(svSeedId(), 10); } catch (_) {}
      if (my !== seq || q.value.trim().length >= 2) return;
      items = (r && r.items) || []; draw(items.length ? '' : 'Type a song name to search.');
    };
    const run = async () => {
      const v = q.value.trim(); if (v.length < 2) { items = []; if (!v) return suggest(); return draw('Type at least 2 letters.'); }
      const my = ++seq; draw('Searching…');
      let r = null; try { r = await VNSaavn.search(v, { limit: 15 }); } catch (_) {}
      if (my !== seq) return;
      if (!r || !r.ok) { if (r && r.aborted) return; items = []; return draw((r && r.msg) || 'Songs are unavailable right now.'); }
      items = (r.items || []).slice(0, 15); draw(items.length ? '' : 'No songs found. Try another name.');
    };
    f.addEventListener('submit', e => { e.preventDefault(); clearTimeout(tm); run(); });
    q.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 520); });
    out.addEventListener('click', e => {
      const b = e.target.closest('[data-i]'); if (!b || b.disabled) return; const t = items[+b.dataset.i]; if (!t) return;
      if (b.dataset.m === 'more') return openSongMenu(b, t, rowOpts);
      opts.onPick(t, b.dataset.m, b);
    });
    suggest();
  }
  async function svPick(t, mode, btn) {
    if (!S || S.kind === 'screen') return;
    if (!canControl()) {                                         // a guest sends only the song id; the host resolves and queues it
      if (!canAdd()) return toast('Only the host can add songs.', 'warning');
      if (S.queue.length >= QMAX) return toast('The queue is full (' + QMAX + ').', 'warning');
      if (Date.now() - (S._jamSent || 0) < JAM_GAP_MS) return toast('One song at a time, please.', 'warning');
      S._jamSent = Date.now(); send('add', { sv: String(t.sid || '').slice(0, 40), n: profileBrief().name }); return toast('Sent to the host');
    }
    if (btn) btn.disabled = true;
    const e = await svEntry(t);
    if (btn) btn.disabled = false;
    if (!e) return toast('That song can’t be loaded right now. Try another.', 'warning');
    if (!S) return;
    rememberSong(t);
    if (mode === 'next') {
      if (S.queue.length >= QMAX) return toast('The queue is full (' + QMAX + ').', 'warning');
      S.queue.splice(S.qi >= 0 ? S.qi + 1 : 0, 0, e);
      renderControls(); renderSheet(); renderUpNext(); broadcastState(false); hydrateTitles();
      return toast('Playing next: “' + String(t.title || 'song').slice(0, 30) + '”');
    }
    addEntries([e], { now: mode === 'now' });
    toast(mode === 'now' ? 'Playing “' + String(t.title || 'song').slice(0, 30) + '”' : 'Added to the queue');
  }

  /* v167: suggested songs in the queue sheet */
  async function refreshSongSuggestions(force) {
    const s = S; if (!s || s.kind === 'screen' || !svOn()) return;
    const cur = svSeedId();
    if (!force && s.svSuggFor === cur && (s.svSugg || []).length) return;
    if (s.svSuggBusy) return;
    s.svSuggBusy = true; s.svSuggFor = cur;
    if (sheetEl()) renderSheet();
    try { const r = await svSuggest(cur, 10); if (S === s) { s.svSugg = (r && r.items) || []; s.svSuggFail = !s.svSugg.length; } }
    catch (_) { if (S === s) { s.svSugg = []; s.svSuggFail = true; } }
    finally { if (S === s) { s.svSuggBusy = false; if (sheetEl()) renderSheet(); } }
  }
  async function autoFillQueue() {
    if (!S || !canControl() || S.kind === 'screen') return;
    const s = S; const r = await svSuggest(svSeedId(), 10);
    if (S !== s) return;
    const ents = [];
    for (const t of ((r && r.items) || [])) {
      if (s.queue.length + ents.length >= QMAX || ents.length >= 8) break;
      const e = await svEntry(t);
      if (e && !s.queue.some(x => x.sv && x.sv === e.sv) && !ents.some(x => x.sv && x.sv === e.sv)) ents.push(e);
    }
    if (!ents.length) return toast('No song suggestions right now.', 'warning');
    if (!s.src) addEntries(ents, { now: false });
    else { s.queue.push(...ents); renderControls(); renderSheet(); renderUpNext(); broadcastState(false); hydrateTitles(); }
    toast('Added ' + ents.length + ' suggested song' + (ents.length > 1 ? 's' : '') + ' to the queue');
  }
  async function songEntry(tr) {                                  // any playable Music-tab track -> a session queue entry (or null)
    if (!tr) return null;
    if (tr.k === 'y' && YTID.test(tr.id || '')) return mkYt(tr.id, tr.title || '');
    if (tr.k === 'a' && (tr.sid || /^https:\/\//i.test(tr.url || ''))) {
      if (tr.sid) return svEntry(tr);
      return { prov: 'audio', url: tr.url, label: [tr.title, tr.artist].filter(Boolean).join(' · ').slice(0, 110) || 'Song', art: /^https:\/\//i.test(tr.cover || '') ? tr.cover : '', sv: '' };
    }
    return null;
  }
  async function requestSong(tr, convId) {
    const e = await songEntry(tr);
    if (!e) return toast('Only online songs (JioSaavn or YouTube) can be played together.', 'warning');
    if (S && S.kind !== 'screen') {
      if (canControl()) { addEntries([e], { now: false }); return toast('Added to your session'); }
      if (canAdd()) { send('add', e.sv ? { sv: e.sv, n: profileBrief().name } : { u: e.url, n: profileBrief().name }); return toast('Sent to the host'); }
      return toast('You’re already in a session — leave it first.', 'warning');
    }
    if (S) return toast('You’re already in a session — leave it first.', 'warning');
    openPicker('listen', convId || null, [e]);
  }

  function recents() {
    try { const a = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(a) ? a.filter(r => r && YTID.test(r.id || '')) : []; } catch (_) { return []; }
  }
  function rememberRecent(src) {
    if (!src || src.prov !== 'youtube' || !YTID.test(src.id || '')) return;
    const lbl = qLabel(src); const t = lbl !== 'YouTube' ? lbl : (titleCache.get(src.id) || '');
    const list = recents().filter(r => r.id !== src.id); list.unshift({ id: src.id, t });
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 20))); } catch (_) {}
  }

  /* video title without an API key (YouTube's public oEmbed endpoint) */
  async function ytTitle(id) {
    if (titleCache.has(id)) return titleCache.get(id);
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 6000);
    try {
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { signal: ctl.signal });
      if (!r.ok) throw new Error('oembed');
      const j = await r.json(); const t = String((j && j.title) || '').slice(0, 120);
      if (t) titleCache.set(id, t);
      return t;
    } catch (_) { return ''; } finally { clearTimeout(to); }
  }
  async function hydrateTitles() {
    const s = S; if (!s || !canControl()) return;
    const todo = [...s.queue, ...(s.sugg || [])].filter(x => x && x.prov === 'youtube' && YTID.test(x.id || '') && (!x.label || x.label === 'YouTube'));
    if (!todo.length) return;
    let i = 0, changed = false;
    const worker = async () => { while (i < todo.length) { const x = todo[i++]; const t = await ytTitle(x.id); if (t && S === s) { x.label = t; changed = true; } } };
    await Promise.all([worker(), worker(), worker()]);
    if (S !== s || !changed) return;
    renderUpNext(); renderSheet();
    broadcastState(false);
  }

  /* Read a YouTube playlist (or a "Mix") through a hidden player — no API key, no extra backend. */
  function ytListIds(listId, max) {
    return loadYT().then(() => new Promise(resolve => {
      const holder = document.createElement('div');
      holder.setAttribute('aria-hidden', 'true');
      holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:200px;height:200px;opacity:0;pointer-events:none';
      const inner = document.createElement('div'); holder.appendChild(inner); document.body.appendChild(holder);
      let p = null, done = false, tries = 0, timer = null;
      const finish = ids => { if (done) return; done = true; clearInterval(timer); clearTimeout(cap); try { p && p.destroy(); } catch (_) {} holder.remove(); resolve(ids || []); };
      const cap = setTimeout(() => finish([]), 12000);
      try {
        p = new YT.Player(inner, {
          width: 200, height: 200,
          playerVars: { listType: 'playlist', list: listId, playsinline: 1, controls: 0, origin: location.origin },
          events: {
            onReady: () => {
              try { p.mute(); } catch (_) {}
              timer = setInterval(() => {
                tries++; let ids = null;
                try { ids = p.getPlaylist(); } catch (_) {}
                if (ids && ids.length) finish(ids.filter(x => YTID.test(x)).slice(0, max));
                else if (tries > 26) finish([]);
              }, 350);
            },
            onError: () => finish([])
          }
        });
      } catch (_) { finish([]); }
    })).catch(() => []);
  }

  /* A pasted link -> list of queue entries (a playlist link becomes many) */
  async function expandSource(src) {
    if (src.prov === 'youtube' && src.list) {
      const isMix = /^RD/.test(src.list);
      if (isMix && src.id) return [mkYt(src.id)];
      const ids = await ytListIds(src.list, QMAX);
      if (!ids.length) return src.id ? [mkYt(src.id)] : [];
      const out = []; if (src.id) out.push(mkYt(src.id));
      ids.forEach(id => { if (id !== src.id) out.push(mkYt(id)); });
      return out;
    }
    if (src.prov === 'youtube' && YTID.test(src.id || '')) return [mkYt(src.id)];
    const copy = { ...src }; delete copy.list; delete copy.playlistOnly;
    copy.label = copy.label || PROV_NAME[copy.prov];
    return [copy];
  }

  /* ---- suggestions: YouTube's own "Mix" for the current video ---- */
  const relCache = new Map();
  async function relatedFor(id) {
    if (relCache.has(id)) return relCache.get(id);
    const ids = (await ytListIds('RD' + id, 16)).filter(x => x !== id);
    if (ids.length) relCache.set(id, ids);
    return ids;
  }
  async function refreshSuggestions(force) {
    const s = S; if (!s || !canControl() || s.kind === 'screen') return;
    const cur = s.src && s.src.prov === 'youtube' && YTID.test(s.src.id || '') ? s.src.id : null;
    if (!cur) { s.sugg = []; s.suggFor = null; s.suggFail = false; renderUpNext(); renderSheet(); return; }
    if (!force && s.suggFor === cur) return;
    if (s.suggBusy) return;
    s.suggBusy = true; s.suggFor = cur; s.suggFail = false; renderUpNext(); renderSheet();
    try {
      const ids = await relatedFor(cur);
      if (S !== s) return;
      const have = new Set(s.queue.map(q => q.id));
      s.sugg = ids.filter(id => !have.has(id)).slice(0, 10).map(id => mkYt(id, titleCache.get(id) || ''));
      s.suggFail = !s.sugg.length;
    } catch (_) { if (S === s) s.suggFail = true; }
    finally { if (S === s) { s.suggBusy = false; renderUpNext(); renderSheet(); } }
    if (S === s) { hydrateTitles(); if (s.isHost && s.src && s.src.id === cur) { /* the pill/next button may have become enabled */ renderControls(); } }
  }

  /* queue ran out (or Next pressed with nothing queued): carry on with related videos */
  async function autoContinue(manual) {
    const s = S; if (!s || !canControl() || s.kind === 'screen') return false;
    if (!manual && s.autoNext === false) return false;
    const cur = s.src && s.src.prov === 'youtube' ? s.src.id : null;
    if (!cur) return false;
    if (!s.sugg.length || s.suggFor !== cur) { s.suggFor = null; await refreshSuggestions(true); if (S !== s) return false; }
    const have = new Set(s.queue.map(q => q.id));
    const pick = s.sugg.filter(x => !have.has(x.id)).slice(0, 5);
    if (!pick.length) { if (manual) toast('No related videos found. Tap + to add one.', 'warning'); return false; }
    s.sugg = s.sugg.filter(x => !pick.includes(x));
    s.queue.push(...pick);
    playQueueIndex(s.qi + 1);
    hydrateTitles();
    return true;
  }

  function upNextText() {
    const can = canControl(); const nxt = S.queue[S.qi + 1];
    if (nxt) return { k: 'Up next', t: qLabel(nxt) };
    if (S.queue.length > 1 && S.rep === 'all') return { k: 'Up next · repeat', t: qLabel(S.queue[0]) };
    if (can && S.autoNext !== false && S.src && S.src.prov === 'youtube') {
      if (S.suggBusy) return { k: 'Up next · auto', t: 'Finding something similar…' };
      if (S.sugg.length) return { k: 'Up next · auto', t: qLabel(S.sugg[0]) };
    }
    return S.src
      ? { k: 'Queue', t: can ? 'Nothing next — tap + to add' : 'Nothing queued yet' }
      : { k: 'Playlist', t: can ? 'Empty — tap + to add a link' : 'Waiting for the host…' };
  }
  function renderUpNext() {
    const b = ui && ui.root.querySelector('#vntgUpNext'); if (!b || !S) return;
    const u = upNextText();
    b.innerHTML = `<small>${esc(u.k)}</small><b>${esc(u.t)}</b>${S.queue.length > 1 ? `<i>${S.queue.length}</i>` : ''}`;
  }

  function renderControls() {
    if (!ui || !S) return;
    const synced = S.src && SYNCED.has(S.src.prov) && S.adapter;
    const can = canControl();
    let html = '';
    if (S.kind !== 'screen') {
      if (synced) {
        const canNext = can && (S.queue.length > S.qi + 1 || (S.rep === 'all' && S.queue.length) || (S.shuf && S.queue.length > 1) || (S.src.prov === 'youtube' && S.sugg.length > 0));
        html += `<div class="vntg-ctl-row vntg-r1">
          <input type="range" id="vntgSeek" class="vntg-seek" min="0" max="1" step="0.1" value="0" ${can ? '' : 'disabled'} aria-label="Seek">
          <span class="vntg-time" id="vntgTime">0:00 / 0:00</span>
        </div>
        <div class="vntg-ctl-row vntg-r2">
          <button type="button" class="vntg-ib" id="vntgMute" aria-label="Mute">${svg(S.muted ? 'mute' : 'vol')}</button>
          <div class="vntg-tr">
            <button type="button" class="vntg-ib" id="vntgPrev" ${can ? '' : 'disabled'} aria-label="Previous or restart">${svg('prev')}</button>
            <button type="button" class="vntg-ib vntg-big" id="vntgPP" ${can ? '' : 'disabled'} aria-label="Play or pause">${svg(S.playing ? 'pause' : 'play')}</button>
            <button type="button" class="vntg-ib" id="vntgNext" ${canNext ? '' : 'disabled'} aria-label="Next">${svg('next')}</button>
          </div>
          ${S.isHost ? '<span class="vntg-sp"></span>' : '<button type="button" class="vntg-opt" id="vntgCatch" aria-label="Jump to where the host is now">Catch me up</button>'}
        </div>
        <div class="vntg-ctl-row vntg-r3">
          <button type="button" class="vntg-opt${S.rep === 'one' || S.rep === 'all' ? ' on' : ''}" id="vntgRep" ${can ? '' : 'disabled'} aria-label="Repeat">${svg(S.rep === 'one' ? 'repeat1' : 'repeat')}<span>${S.rep === 'one' ? 'One' : S.rep === 'all' ? 'All' : 'Repeat'}</span></button>
          <button type="button" class="vntg-opt${S.shuf ? ' on' : ''}" id="vntgShuf" ${can ? '' : 'disabled'} aria-label="Shuffle">${svg('shuffle')}<span>Shuffle</span></button>
          <button type="button" class="vntg-opt${(S.rate || 1) !== 1 ? ' on' : ''}" id="vntgRate" ${can ? '' : 'disabled'} aria-label="Playback speed">${S.rate || 1}×</button>
          <button type="button" class="vntg-opt" id="vntgBack10" ${can ? '' : 'disabled'} aria-label="Back 10 seconds">${svg('back10')}</button>
          <button type="button" class="vntg-opt" id="vntgFwd10" ${can ? '' : 'disabled'} aria-label="Forward 10 seconds">${svg('fwd10')}</button>
        </div>`;
      }
      const u = upNextText();
      html += `<div class="vntg-ctl-row vntg-uprow">
        <button type="button" class="vntg-up" id="vntgUpNext" aria-label="Open the playlist"><small>${esc(u.k)}</small><b>${esc(u.t)}</b>${S.queue.length > 1 ? `<i>${S.queue.length}</i>` : ''}</button>
        ${can ? `<button type="button" class="vntg-plus" id="vntgPlus" aria-label="Add a link or change the list">${svg('plus')}</button>` : ''}
      </div>`;
      if (!synced && S.src && !SYNCED.has(S.src.prov)) html += `<p class="vntg-hint">This site can’t be synced — everyone presses play on their own screen.</p>`;
    } else {
      html += S.isHost
        ? `<div class="vntg-ctl-row"><span class="vntg-live"><i></i> You’re sharing your screen</span><button type="button" class="vntg-btn danger" id="vntgStopShare">Stop sharing</button></div><p class="vntg-hint">Viewers can point at things with a laser. A browser can’t give them control of your computer.</p>`
        : `<div class="vntg-ctl-row"><button type="button" class="vntg-btn ghost" id="vntgPointBtn" ${settings.allowPointer ? '' : 'disabled'}>${svg('point')} Point</button><button type="button" class="vntg-btn ghost" id="vntgVidFull">${svg('full')} Full screen</button><span class="vntg-hint" id="vntgQ"></span></div>`;
    }
    ui.controls.innerHTML = html;

    const q = id => ui.controls.querySelector('#' + id);
    if (q('vntgPP')) q('vntgPP').onclick = togglePlay;
    if (q('vntgRep')) q('vntgRep').onclick = cycleRepeat;
    if (q('vntgShuf')) q('vntgShuf').onclick = toggleShuffle;
    if (q('vntgRate')) q('vntgRate').onclick = cycleRate;
    if (q('vntgBack10')) q('vntgBack10').onclick = () => skipBy(-10);
    if (q('vntgFwd10')) q('vntgFwd10').onclick = () => skipBy(10);
    if (q('vntgNext')) q('vntgNext').onclick = nextTrack;
    if (q('vntgPrev')) q('vntgPrev').onclick = prevTrack;
    if (q('vntgCatch')) q('vntgCatch').onclick = catchMeUp;
    if (q('vntgMute')) q('vntgMute').onclick = () => { S.muted = !S.muted; S.adapter && S.adapter.setMuted(S.muted); q('vntgMute').innerHTML = svg(S.muted ? 'mute' : 'vol'); };
    if (q('vntgUpNext')) q('vntgUpNext').onclick = () => openSheet(false);
    if (q('vntgPlus')) q('vntgPlus').onclick = () => openSheet(true);
    const seek = q('vntgSeek');
    if (seek) {
      seek.addEventListener('input', () => { seek.dataset.drag = '1'; });
      seek.addEventListener('change', () => { delete seek.dataset.drag; if (S.adapter && canControl()) { S.adapter.seek(+seek.value); emitState(); } });
    }
    if (q('vntgStopShare')) q('vntgStopShare').onclick = () => confirmLeave();
    if (q('vntgPointBtn')) q('vntgPointBtn').onclick = e => { S.pointing = !S.pointing; ui.root.classList.toggle('is-pointing', S.pointing); e.currentTarget.classList.toggle('on', S.pointing); };
    if (q('vntgVidFull')) q('vntgVidFull').onclick = toggleFullscreen;
    startUiTick();
    if (sheetEl()) renderSheet();
  }

  /* ---------------------------------------------------------
     the + sheet
  --------------------------------------------------------- */
  const sheetEl = () => (ui && ui.root) ? ui.root.querySelector('#vntgPl') : null;
  function closeSheet() { const o = sheetEl(); if (o) o.remove(); }

  function openSheet(focusAdd) {
    if (!ui || !S || S.kind === 'screen') return;
    if (sheetEl()) { renderSheet(); return; }
    const can = canControl(); const mayAdd = canAdd();
    const ov = el('div', 'vntg-pl-ov'); ov.id = 'vntgPl'; ov.dataset.can = sheetMode();
    ov.innerHTML = `<div class="vntg-pl" role="dialog" aria-label="Playlist">
      <div class="vntg-pl-h"><b>Playlist</b><button type="button" class="vntg-ib" data-x aria-label="Close">${svg('close')}</button></div>
      <div class="vntg-pl-scroll">
        ${mayAdd ? `<div class="vntg-sv" id="vntgSv"></div><form class="vntg-pl-add" id="vntgPlForm" autocomplete="off">
          <input id="vntgPlUrl" type="url" inputmode="url" placeholder="Paste a song, video or playlist link and press Enter" aria-label="Link">
        </form>
        <p class="vntg-hint" id="vntgPlHint"></p>` : ''}
        <div id="vntgPlDyn"></div>
      </div></div>`;
    ui.root.appendChild(ov);
    const svRoot = ov.querySelector('#vntgSv'); if (svRoot) svMount(svRoot, { now: can, onPick: svPick });

    ov.addEventListener('click', e => {
      if (e.target === ov || e.target.closest('[data-x]')) return closeSheet();
      const row = e.target.closest('.vntg-svr [data-i]');
      if (row && S) {
        const song = (S.svSugg || [])[+row.dataset.i]; if (!song) return;
        if (row.dataset.m === 'more') { openSongMenu(row, song, { now: canControl(), addLabel: 'Add to queue', onPick: svPick }); return; }
        svPick(song, row.dataset.m, row); return;
      }
      const t = e.target.closest('[data-act]'); if (!t || !S) return;
      const act = t.dataset.act; const i = +t.dataset.i;
      if (act === 'play') {
        if (canControl()) { S.votes = {}; if (S.isHost) send('votes', { v: {} }); closeSheet(); playQueueIndex(i); }
        else if (i !== S.qi) { send('vote', { i }); toast('Vote sent'); }
      } else if (act === 'rm') removeAt(i);
      else if (act === 'up') moveUp(i);
      else if (act === 'clear') clearQueue();
      else if (act === 'sg' || act === 'rc') {
        const id = t.dataset.id; if (!YTID.test(id || '') || !canControl()) return;
        const item = (act === 'sg' ? (S.sugg || []).find(x => x.id === id) : null) || mkYt(id, t.dataset.t || '');
        S.sugg = (S.sugg || []).filter(x => x.id !== id);
        addEntries([{ ...item }], { now: false }); toast('Added to the queue');
      } else if (act === 'refresh') { S.suggFor = null; refreshSuggestions(true); }
      else if (act === 'svref') { S.svSuggFor = null; refreshSongSuggestions(true); }
      else if (act === 'autofill') autoFillQueue();
      else if (act === 'rep') cycleRepeat();
      else if (act === 'shuf') toggleShuffle();
      else if (act === 'rate') cycleRate();
      else if (act === 'back') skipBy(-10);
      else if (act === 'fwd') skipBy(10);
    });
    ov.addEventListener('change', e => {
      const t = e.target; if (!S || !t.dataset) return;
      if (t.dataset.act === 'auto') { S.autoNext = t.checked; Settings.set('autoNext', t.checked); renderUpNext(); renderControls(); if (t.checked) refreshSuggestions(false); }
      else if (t.dataset.act === 'addall') { S.add = t.checked ? 'all' : 'host'; Settings.set('guestsAdd', t.checked); broadcastState(false); renderControls(); renderSheet(); }
      else if (t.dataset.act === 'ctl') { S.ctl = t.checked ? 'all' : 'host'; broadcastState(false); renderControls(); }
    });
    ov.addEventListener('input', e => {
      const t = e.target; if (t && t.dataset && t.dataset.act === 'vol' && S) { setVolumeAll(+t.value); const o = t.parentNode.querySelector('.vntg-volnum'); if (o) o.textContent = t.value + '%'; }
    });
    ov.addEventListener('toggle', e => { if (S && e.target && e.target.classList && e.target.classList.contains('vntg-pl-more')) S._plMore = e.target.open; }, true);
    const form = ov.querySelector('#vntgPlForm');
    if (form) form.addEventListener('submit', e => { e.preventDefault(); addFromInput(false); });
    renderSheet();
    if (focusAdd && form) setTimeout(() => { const i = ov.querySelector('#vntgPlUrl'); if (i) i.focus(); }, 60);
    if (canControl()) { refreshSuggestions(false); hydrateTitles(); }
    if (svOn()) refreshSongSuggestions(false);
  }

  function chipHtml(x, act) {
    const l = qLabel(x); const label = l === 'YouTube' ? 'YouTube video' : l;
    return `<button type="button" class="vntg-sg" data-act="${act}" data-id="${esc(x.id)}" data-t="${esc(x.label || '')}"><img alt="" loading="lazy" src="${ytThumb(esc(x.id))}"><span>${esc(label)}</span><i aria-hidden="true">+</i></button>`;
  }

  function renderSheet() {
    const ov = sheetEl(); if (!ov || !S) return;
    const can = canControl();
    if (ov.dataset.can !== sheetMode()) { ov.remove(); return openSheet(false); }
    const dyn = ov.querySelector('#vntgPlDyn'); if (!dyn) return;
    const ae = document.activeElement;
    if (ae && dyn.contains(ae) && ae.type === 'range') return;     // don't fight a slider that is being dragged

    let sg = '';
    if (can && S.kind !== 'screen') {
      const inQ = new Set(S.queue.map(q => q.id));
      const list = (S.sugg || []).slice(0, 10);
      const onYt = S.src && S.src.prov === 'youtube';
      const rec = recents().filter(r => !inQ.has(r.id) && !list.some(x => x.id === r.id)).slice(0, 8).map(r => mkYt(r.id, r.t));
      if (S.suggBusy) sg += `<div class="vntg-pl-sec"><b>Suggested next</b></div><p class="vntg-pl-note">Finding similar videos…</p>`;
      else if (list.length) sg += `<div class="vntg-pl-sec"><b>Suggested next</b><button type="button" class="vntg-link" data-act="refresh">Refresh</button></div><div class="vntg-sgs">${list.map(x => chipHtml(x, 'sg')).join('')}</div>`;
      else if (onYt) sg += `<div class="vntg-pl-sec"><b>Suggested next</b><button type="button" class="vntg-link" data-act="refresh">Try again</button></div><p class="vntg-pl-note">${S.suggFail ? 'YouTube didn’t offer related videos for this one.' : 'Suggestions appear here once the video is playing.'}</p>`;
      if (rec.length) sg += `<div class="vntg-pl-sec"><b>Played before</b></div><div class="vntg-sgs">${rec.map(x => chipHtml(x, 'rc')).join('')}</div>`;
    }

    const n = S.queue.length;
    let songs = '';
    if (S.kind !== 'screen' && svOn()) {
      const list = (S.svSugg || []).slice(0, 10);
      const head = `<div class="vntg-pl-sec"><b>Suggested songs</b>${can ? '<button type="button" class="vntg-link" data-act="svref">Refresh</button>' : ''}</div>`;
      if (S.svSuggBusy && !list.length) songs = head + `<p class="vntg-pl-note">Finding songs for you…</p>`;
      else if (list.length) songs = head + `<div class="vntg-sv-out vntg-sv-sheet">${svRowsHtml(list, { now: can, addLabel: 'Add to queue', onPick: svPick })}</div>`;
      else songs = head + `<p class="vntg-pl-note">${S.svSuggFail ? 'No song suggestions right now. Search above.' : 'Suggestions appear here once the current song plays.'}</p>`;
    }
    const rows = S.queue.map((q, i) => {
      const v = ((S.votes || {})[i] || []).length;
      const cur = i === S.qi;
      return `<div class="vntg-qr${cur ? ' on' : ''}"><button type="button" class="vntg-qr-m" data-act="play" data-i="${i}" ${(!can && cur) ? 'disabled' : ''}><em>${cur ? '▶' : i + 1}</em><span>${esc(qLabel(q))}</span>${v ? `<small>${v} vote${v > 1 ? 's' : ''}</small>` : ''}</button>${can && !cur ? `${i > 0 ? `<button type="button" class="vntg-qr-b" data-act="up" data-i="${i}" aria-label="Move up">↑</button>` : ''}<button type="button" class="vntg-qr-b" data-act="rm" data-i="${i}" aria-label="Remove">×</button>` : ''}</div>`;
    }).join('');
    const queue = `<div class="vntg-pl-sec"><b>Queue${n ? ' · ' + n : ''}</b><span class="vntg-pl-acts">${can ? '<button type="button" class="vntg-link" data-act="autofill">Auto-fill</button>' : ''}${can && n > 1 ? '<button type="button" class="vntg-link" data-act="clear">Clear</button>' : ''}</span></div>`
      + (n ? `<div class="vntg-qlist">${rows}</div>${can ? '' : '<p class="vntg-pl-note">Tap a track to vote for it.</p>'}` : '<p class="vntg-pl-note">Nothing here yet. Use Auto-fill or add a song above.</p>');

    const more = S.src && SYNCED.has(S.src.prov) ? `<details class="vntg-pl-more" ${S._plMore ? 'open' : ''}><summary>More options</summary><div class="vntg-pl-opts">
      ${S.isHost ? `<label class="vntg-ctl-toggle"><input type="checkbox" data-act="auto" ${S.autoNext !== false ? 'checked' : ''}> Keep playing related videos when the queue ends</label>
      <label class="vntg-ctl-toggle"><input type="checkbox" data-act="ctl" ${S.ctl === 'all' ? 'checked' : ''}> Let everyone control playback</label>
      <label class="vntg-ctl-toggle"><input type="checkbox" data-act="addall" ${S.add === 'all' ? 'checked' : ''}> Let my friend add songs</label>` : ''}
    </div></details>` : '';

    dyn.innerHTML = sg + songs + queue + more;
  }

  /* ---------------------------------------------------------
     queue editing
  --------------------------------------------------------- */
  function addEntries(entries, { now = false } = {}) {
    if (!S || !canControl() || !entries || !entries.length) return;
    const room = QMAX - S.queue.length;
    if (room <= 0) return toast('The queue is full (' + QMAX + ').', 'warning');
    if (entries.length > room) { toast('Only the first ' + room + ' fit in the queue.', 'warning'); entries = entries.slice(0, room); }
    if (S.votes && Object.keys(S.votes).length) { S.votes = {}; if (S.isHost) send('votes', { v: {} }); }
    if (!S.src || now) {
      S.queue.splice(S.qi + 1, 0, ...entries); S.qi = S.qi + 1;
      loadSource(S.queue[S.qi], { announce: true, play: true });
      if (now) closeSheet();
    } else {
      S.queue.push(...entries); renderControls(); broadcastState(false);
    }
    renderUpNext(); renderSheet(); hydrateTitles();
  }

  async function addFromInput(now) {
    const inp = $('vntgPlUrl'); if (!inp || !S || !canAdd()) return;
    const hint = $('vntgPlHint');
    if (!canControl()) {                      // 4C-7: a guest only sends the link; the host checks it and queues it
      const u = inp.value.trim(); const g = parseSource(u);
      if (!g) return toast('That doesn’t look like a link.', 'warning');
      if (g.prov === 'unsupported') return toast(g.why, 'warning');
      if (u.length > JAM_URL_MAX) return toast('That link is too long.', 'warning');
      if (S.queue.length >= QMAX) return toast('The queue is full (' + QMAX + ').', 'warning');
      if (Date.now() - (S._jamSent || 0) < JAM_GAP_MS) return toast('One song at a time, please.', 'warning');
      S._jamSent = Date.now(); send('add', { u, n: profileBrief().name }); inp.value = ''; toast('Sent to the host'); return;
    }
    const src = parseSource(inp.value);
    if (!src) return toast('That doesn’t look like a link.', 'warning');
    if (src.prov === 'unsupported') return toast(src.why, 'warning');
    inp.disabled = true;
    if (hint) hint.textContent = src.list ? 'Reading the playlist…' : '';
    try {
      const entries = await expandSource(src);
      if (!S) return;
      if (!entries.length) { toast('Couldn’t read that playlist — it may be private.', 'warning'); return; }
      inp.value = '';
      addEntries(entries, { now });
      if (entries.length > 1) toast('Added ' + entries.length + ' videos');
    } finally { inp.disabled = false; if (hint) hint.textContent = ''; }
  }

  function removeAt(i) {
    if (!S || !canControl() || i === S.qi || !S.queue[i]) return;
    S.queue.splice(i, 1); if (i < S.qi) S.qi--;
    S.votes = {}; if (S.isHost) send('votes', { v: {} });
    renderControls(); broadcastState(false);
  }
  function moveUp(i) {
    if (!S || !canControl() || i <= 0 || !S.queue[i]) return;
    const a = S.queue[i - 1]; S.queue[i - 1] = S.queue[i]; S.queue[i] = a;
    if (S.qi === i) S.qi = i - 1; else if (S.qi === i - 1) S.qi = i;
    S.votes = {}; if (S.isHost) send('votes', { v: {} });
    renderControls(); broadcastState(false);
  }
  function clearQueue() {
    if (!S || !canControl()) return;
    const cur = S.queue[S.qi];
    S.queue = cur ? [cur] : []; S.qi = cur ? 0 : -1;
    S.votes = {}; if (S.isHost) send('votes', { v: {} });
    renderControls(); broadcastState(false);
  }

  /* for the AI tab and other modules */
  async function addUrl(url, opts) {
    if (!S || S.kind === 'screen') return { ok: false, why: 'no-session' };
    if (!canControl()) return { ok: false, why: 'no-control' };
    const src = parseSource(url);
    if (!src || src.prov === 'unsupported') return { ok: false, why: 'bad-link' };
    const entries = await expandSource(src);
    if (!entries.length) return { ok: false, why: 'empty' };
    addEntries(entries, { now: !!(opts && opts.now) });
    return { ok: true, n: entries.length };
  }

  function playQueueIndex(i) {
    const src = S.queue[i]; if (!src) return;
    if (S.votes && Object.keys(S.votes).length) { S.votes = {}; if (S.isHost) send('votes', { v: {} }); }
    S.qi = i; loadSource(src, { announce: true, play: true });
  }
  function nextTrack() {
    if (!S || !canControl()) return;
    if (S.shuf && S.queue.length > 1) { let i; do { i = Math.floor(Math.random() * S.queue.length); } while (i === S.qi); return playQueueIndex(i); }
    if (S.queue.length > S.qi + 1) playQueueIndex(S.qi + 1);
    else if (S.rep === 'all' && S.queue.length) playQueueIndex(0);
    else autoContinue(true);
  }
  function prevTrack() {
    if (!S || !canControl() || !S.adapter) return;
    if (S.adapter.time() > 4 || S.qi <= 0) { S.adapter.seek(0); emitState(); return; }
    playQueueIndex(S.qi - 1);
  }
  function trackEnded() {
    if (S.rep === 'one' && S.adapter) { S.adapter.seek(0); S.adapter.play(); S.playing = true; renderPlayState(); emitState(); return; }
    if (S.shuf && S.queue.length > 1) return nextTrack();
    if (S.queue.length > S.qi + 1) return nextTrack();
    if (S.rep === 'all' && S.queue.length) return playQueueIndex(0);
    const s0 = S;
    autoContinue(false).then(ok => { if (!ok && S === s0) { S.playing = false; renderPlayState(); emitState(); } });
  }
  const RATES = [0.75, 1, 1.25, 1.5, 2];
  function skipBy(d) {
    if (!S || !S.adapter || !canControl()) return;
    const dur = S.adapter.duration() || Infinity;
    S.adapter.seek(Math.min(Math.max(0, S.adapter.time() + d), dur - 0.5)); emitState();
  }
  function cycleRate() {
    if (!canControl()) return;
    const i = RATES.indexOf(S.rate); S.rate = RATES[(i + 1) % RATES.length];
    if (S.adapter && S.adapter.setRate) S.adapter.setRate(S.rate);
    renderControls(); emitState();
  }
  function cycleRepeat() { if (!canControl()) return; S.rep = S.rep === 'off' ? 'all' : S.rep === 'all' ? 'one' : 'off'; renderControls(); emitState(); }
  function toggleShuffle() { if (!canControl()) return; S.shuf = !S.shuf; renderControls(); emitState(); }

  function togglePlay() {
    if (!S || !S.adapter || !canControl()) return;
    if (S.adapter.playing()) { S.adapter.pause(); S.playing = false; S.want = false; } else { S.adapter.play(); S.playing = true; S.want = true; }
    renderPlayState(); emitState();
  }

  function onUserPlayerEvent(type, t) {
    // A stall, background/foreground switch or blocked autoplay on ONE device must never move everyone else.
    // Our own buttons call emitState() themselves; adapter events only count for the host, on screen, and settled.
    if (S && type !== 'ended' && (document.hidden || S._settling || !S.isHost || Date.now() < (S._quietUntil || 0))) return;
    if (!S || !canControl()) {
      // a viewer without control poked the player: snap back to the shared state on next heartbeat
      return;
    }
    if (type === 'ended') { if (S.isHost) trackEnded(); return; }
    S.playing = type === 'play' ? true : type === 'pause' ? false : S.adapter.playing(); S.want = S.playing;
    renderPlayState(); emitState();
  }

  /* Guest button: jump to exactly where the host is right now (uses the last host state we received). */
  function catchMeUp() {
    if (!S || S.isHost || !S.adapter) return;
    const h = S._hostSt;
    if (!h || !h.st || !h.st.src) { toast('Waiting for the host…'); return; }
    const st = h.st, rate = st.rate || 1;
    const target = st.t + (st.playing ? Math.max(0, hostNow() - st.at) / 1000 * rate : 0);
    S._settling = true; setTimeout(() => { if (S) S._settling = false; }, 1200);
    try { S.adapter.seek(target); } catch (_) {}
    if (st.playing && !S.adapter.playing()) { try { S.adapter.play(); S.playing = true; renderPlayState(); } catch (_) {} }
    toast('Caught up');
  }

  function snapshot(slim) {
    return {
      src: S.src, queue: slim ? undefined : S.queue, qi: S.qi, ctl: S.ctl, add: S.add === 'all' ? 'all' : 'host', rate: S.rate || 1, rep: S.rep || 'off', shuf: !!S.shuf,
      playing: S.adapter ? S.adapter.playing() : false,
      t: S.adapter ? S.adapter.time() : 0, at: hostNow(), kind: S.kind,
      mood: (window.VN12 && VN12.currentMood && S.shareMood !== false) ? VN12.currentMood() : ''
    };
  }
  function emitState() { if (S && canControl()) send('state', { st: snapshot(), hb: false }); }
  function broadcastState(hb) { if (S && S.kind !== 'screen' && canControl()) send('state', { st: snapshot(hb), hb }); }

  async function onState(p) {
    if (!S || S.kind === 'screen') return;
    const st = p.st; if (!st) return;
    if (S._loading) { S._pendingState = p; return; }          // v36: a video is loading - keep only the newest update and apply it when ready
    const fromHost = p.from === S.hostId;
    if (!fromHost && S.ctl !== 'all') return;      // only the host (or everyone, if the host allows) may drive
    if (fromHost) { S.ctl = st.ctl === 'all' ? 'all' : 'host'; S.add = st.add === 'all' ? 'all' : 'host'; }
    if (fromHost && window.VN12 && VN12.setMoodOverride && (st.mood || '') !== (S._sharedMood || '')) { S._sharedMood = st.mood || ''; try { VN12.setMoodOverride(S._sharedMood || null); } catch (_) {} }   // shared mood: guests see the host's ambience
    if (fromHost) S._hostSt = { st, rcv: Date.now() };   // remembered for the "Catch me up" button
    S.queue = Array.isArray(st.queue) ? st.queue : S.queue;
    S.qi = typeof st.qi === 'number' ? st.qi : S.qi;

    const same = S.src && st.src && S.src.prov === st.src.prov && (S.src.id || S.src.url) === (st.src.id || st.src.url);
    if (!st.src) { if (S.src) { try { S.adapter && S.adapter.destroy(); } catch (_) {} S.adapter = null; S.src = null; renderEmptyState(); } renderControls(); return; }
    S.rep = st.rep || 'off'; S.shuf = !!st.shuf;
    const rate = st.rate || 1; const rateChanged = rate !== S.rate; S.rate = rate;
    const target = st.t + (st.playing ? Math.max(0, (hostNow() - st.at)) / 1000 * rate : 0);
    if (!same) {
      const s0 = S; s0._loading = true;
      try { await loadSource(st.src, { announce: false, play: false }); } finally { if (S === s0) s0._loading = false; }
      if (!S || !S.adapter) { renderControls(); return; }
      const pend = S._pendingState; S._pendingState = null;
      if (pend && pend !== p) { setTimeout(() => { if (S) onState(pend); }, 0); }
    }
    if (!S.adapter) { renderControls(); return; }
    if (rateChanged && S.adapter.setRate) S.adapter.setRate(rate);
    S._settling = true; setTimeout(() => { if (S) S._settling = false; }, 1200);
    const signed = S.adapter.time() - target; const drift = Math.abs(signed);
    const tol = Math.max(0.3, settings.syncTolerance);
    if (!p.hb || drift > tol) {
      if (drift > 0.25 || !same) S.adapter.seek(target + (st.playing && !same ? 0.15 : 0));
      if (S._nudge) { clearTimeout(S._nudge); S._nudge = null; if (S.adapter.setRate) S.adapter.setRate(S.rate || 1); }
    } else if (p.hb && st.playing && drift > 0.12 && S.adapter.nudgeOk && S.adapter.setRate && !S._nudge) {
      /* small drift: speed up / slow down by 5 % for a moment instead of jumping, so playback never stutters */
      S.adapter.setRate((S.rate || 1) * (signed > 0 ? 0.95 : 1.05));
      S._nudge = setTimeout(() => { S._nudge = null; try { S && S.adapter && S.adapter.setRate && S.adapter.setRate(S.rate || 1); } catch (_) {} }, Math.min(2500, Math.max(600, drift * 1000 * 10)));
    }
    if (st.playing && !S.adapter.playing()) S.adapter.play();
    if (!st.playing && S.adapter.playing()) S.adapter.pause();
    S.playing = !!st.playing; renderPlayState(); if (!p.hb || !same || rateChanged) renderControls();
  }

  /* =========================================================
     SCREEN SHARE (WebRTC, host -> each viewer)
  ========================================================= */
  async function captureScreen() {
    const q = settings.shareQuality;
    const v = q === '720p30' ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
      : q === '1080p60' ? { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } }
      : q === 'auto' ? { frameRate: { ideal: 30 } }
      : { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
    return navigator.mediaDevices.getDisplayMedia({ video: v, audio: !!settings.shareAudio });
  }

  function attachScreenStream(stream) {
    S.stream = stream;
    const vt = stream.getVideoTracks()[0];
    if (vt) { try { vt.contentHint = 'detail'; } catch (_) {} vt.onended = () => { if (S && S.isHost && S.kind === 'screen') endSession('Screen sharing stopped.', false); }; }
    const v = document.createElement('video'); v.autoplay = true; v.muted = true; v.playsInline = true; v.className = 'vntg-screen'; v.srcObject = stream;
    ui.content.innerHTML = ''; ui.content.appendChild(v);
    const tag = el('div', 'vntg-selfnote', 'Preview of what viewers see'); ui.content.appendChild(tag);
    renderControls();
    S.participants.forEach((_, k) => { if (k !== me().id) makePeerForViewer(k); });
  }

  function newPeer(remoteId) {
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    S.peers.set(remoteId, pc);
    pc.onicecandidate = e => { if (e.candidate) send('rtc', { to: remoteId, kind: 'ice', c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
    pc.onconnectionstatechange = () => {
      if (!S) return;
      if (pc.connectionState === 'failed') {
        if (S.isHost) { try { pc.restartIce(); } catch (_) {} }
        else notice('Connection problem. If this keeps happening, the host may need a TURN server (Settings → Together).');
      }
      if (pc.connectionState === 'connected') notice(null);
    };
    return pc;
  }

  async function makePeerForViewer(viewerId) {
    if (!S || !S.stream || viewerId === me().id) return;
    const old = S.peers.get(viewerId);
    if (old && ['connected', 'connecting', 'new'].includes(old.connectionState)) return;
    if (old) { try { old.close(); } catch (_) {} }
    const pc = newPeer(viewerId);
    S.stream.getTracks().forEach(t => pc.addTrack(t, S.stream));
    try {
      const sender = pc.getSenders().find(x => x.track && x.track.kind === 'video');
      if (sender) {
        const params = sender.getParameters(); params.encodings = params.encodings && params.encodings.length ? params.encodings : [{}];
        const q = settings.shareQuality;
        params.encodings[0].maxBitrate = q === '720p30' ? 3_000_000 : q === '1080p60' ? 9_000_000 : 5_000_000;
        params.degradationPreference = 'maintain-resolution';
        await sender.setParameters(params).catch(() => {});
      }
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      send('rtc', { to: viewerId, kind: 'offer', sdp: { type: offer.type, sdp: offer.sdp } });
    } catch (e) { console.error('[together] offer failed', e); }
  }

  function closePeer(key) { const pc = S && S.peers.get(key); if (pc) { try { pc.close(); } catch (_) {} S.peers.delete(key); } }

  async function onRtc(p) {
    if (!S || p.to !== me().id) return;
    const from = p.from;
    if (p.kind === 'offer' && !S.isHost) {
      closePeer(from);
      const pc = newPeer(from);
      pc.ontrack = e => showRemoteStream(e.streams[0] || new MediaStream([e.track]));
      await pc.setRemoteDescription(p.sdp);
      await flushIce(from, pc);
      const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
      send('rtc', { to: from, kind: 'answer', sdp: { type: ans.type, sdp: ans.sdp } });
    } else if (p.kind === 'answer' && S.isHost) {
      const pc = S.peers.get(from); if (!pc) return;
      await pc.setRemoteDescription(p.sdp); await flushIce(from, pc);
    } else if (p.kind === 'ice') {
      const pc = S.peers.get(from);
      if (!pc || !pc.remoteDescription) { const q = S.pendingIce.get(from) || []; q.push(p.c); S.pendingIce.set(from, q); return; }
      try { await pc.addIceCandidate(p.c); } catch (_) {}
    }
  }
  async function flushIce(from, pc) {
    const q = S.pendingIce.get(from) || []; S.pendingIce.delete(from);
    for (const c of q) { try { await pc.addIceCandidate(c); } catch (_) {} }
  }

  function renderScreenViewerPlaceholder() {
    ui.content.innerHTML = `<div class="vntg-empty">${svg('screen')}<h3>Connecting to the screen…</h3><p>This can take a few seconds.</p></div>`;
    renderControls();
  }

  function showRemoteStream(stream) {
    if (!ui) return;
    let v = ui.content.querySelector('video.vntg-screen');
    if (!v) {
      ui.content.innerHTML = '';
      v = document.createElement('video'); v.className = 'vntg-screen'; v.autoplay = true; v.playsInline = true; ui.content.appendChild(v);
      v.addEventListener('pointermove', onViewerPointer); v.addEventListener('pointerdown', onViewerPointer);
      v.addEventListener('dblclick', toggleFullscreen);
    }
    v.srcObject = stream; v.muted = false; v.volume = Math.min(1, settings.volume / 100);
    v.play().catch(err => {
      if (!err || err.name !== 'NotAllowedError') return;
      // the browser blocked sound without a tap: play muted, offer to unmute
      v.muted = true; v.play().catch(() => {});
      ui.tap.hidden = false;
      ui.tap.querySelector('button').onclick = () => { v.muted = false; v.play().catch(() => {}); ui.tap.hidden = true; };
    });
    v.addEventListener('resize', () => { const q = $('vntgQ'); if (q) q.textContent = `${v.videoWidth}×${v.videoHeight}`; });
    renderControls();
  }

  let lastPtr = 0;
  function onViewerPointer(e) {
    if (!S || S.isHost || !S.pointing || !settings.allowPointer) return;
    if (e.type === 'pointermove' && e.buttons === 0 && e.pointerType === 'mouse' && false) return;
    const now = performance.now(); if (now - lastPtr < 33) return; lastPtr = now;
    const r = e.currentTarget.getBoundingClientRect();
    const vw = e.currentTarget.videoWidth || r.width, vh = e.currentTarget.videoHeight || r.height;
    // account for object-fit: contain letterboxing
    const scale = Math.min(r.width / vw, r.height / vh); const dw = vw * scale, dh = vh * scale;
    const ox = (r.width - dw) / 2, oy = (r.height - dh) / 2;
    const x = (e.clientX - r.left - ox) / dw, y = (e.clientY - r.top - oy) / dh;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    send('ptr', { x, y, n: profileBrief().name });
    drawPointer(me().id, x, y, 'You');
  }
  function onPointer(p) { if (settings.allowPointer) drawPointer(p.from, p.x, p.y, p.n); }
  function drawPointer(id, x, y, name) {
    if (!ui) return;
    const v = ui.content.querySelector('video.vntg-screen') || ui.content.querySelector('video'); if (!v) return;   /* v137: lasers also on Watch together */
    let d = ui.ptr.querySelector(`[data-p="${CSS.escape(id)}"]`);
    if (!d) { d = el('div', 'vntg-laser'); d.dataset.p = id; d.innerHTML = `<i></i><span>${esc(name)}</span>`; ui.ptr.appendChild(d); }
    const br = ui.ptr.getBoundingClientRect(), r = v.getBoundingClientRect();
    const vw = v.videoWidth || r.width, vh = v.videoHeight || r.height;
    const scale = Math.min(r.width / vw, r.height / vh); const dw = vw * scale, dh = vh * scale;
    const ox = (r.width - dw) / 2, oy = (r.height - dh) / 2;
    d.style.transform = `translate(${r.left - br.left + ox + x * dw}px, ${r.top - br.top + oy + y * dh}px)`;
    clearTimeout(d._t); d._t = setTimeout(() => d.remove(), 1500);
  }

  /* =========================================================
     CHAT + REACTIONS (instant, over the room channel)
  ========================================================= */
  function sendChat() {
    const text = ui.input.value.trim(); if (!text) return;
    ui.input.value = '';
    pushChat(text);
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function pushChat(text) {
    const m = { id: newId(), n: profileBrief().name, t: String(text).slice(0, 500), ts: Date.now() };
    send('chat', m); addChat({ ...m, mine: true });
    if (ui && ui.root) { const q = ui.root.querySelector('#vntgQuick'); if (q) q.hidden = true; }
  }
  function onChat(p) {
    addChat({ id: p.id || newId(), n: p.n, t: String(p.t || '').slice(0, 500), ts: p.ts || Date.now(), mine: false });
    try { if (navigator.vibrate && S && S.minimized) navigator.vibrate(20); } catch (_) {}
  }
  /* tap a message in the history to heart it; counts are shared with everyone in the room */
  function onChatReact(p) {
    const m = S && S.chatLog.find(x => x.id === p.id); if (!m) return;
    m.r = m.r || {}; const set = new Set(m.r[p.e] || []); if (p.off) set.delete(p.u || p.n || '?'); else set.add(p.u || p.n || '?'); m.r[p.e] = [...set]; if (!m.r[p.e].length) delete m.r[p.e];
    if (ui && !ui.history.hidden) renderHistory();
  }
  function reactToChat(id, e) {
    const m = S && S.chatLog.find(x => x.id === id); if (!m) return;
    const who = profileBrief().name || 'me';
    m.r = m.r || {}; const set = new Set(m.r[e] || []);
    if (set.has(who)) set.delete(who); else set.add(who);
    m.r[e] = [...set]; if (!m.r[e].length) delete m.r[e];
    send('creact', { id, e, n: who, u: who, off: !set.has(who) });
    renderHistory();
  }
  const linkify = t => esc(t).replace(/(https?:\/\/[^\s<]+)/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
  const hhmm = ts => { try { return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (_) { return ''; } };
  let typingT = null;
  function showTyping(name) {
    if (!ui || !ui.typing) return;
    ui.typing.hidden = false; ui.typing.textContent = (name || 'Someone') + ' is typing…';
    clearTimeout(typingT); typingT = setTimeout(() => { if (ui && ui.typing) ui.typing.hidden = true; }, 3500);
  }
  function sysMsg(t) { if (S) addChat({ sys: true, t, ts: Date.now() }); }
  function addChat(m) {
    S.chatLog.push(m); if (S.chatLog.length > 200) S.chatLog.shift();
    if (!ui) return;
    if (!m.sys && ui.typing) { ui.typing.hidden = true; }
    if (settings.floatingChat && !S.minimized) {
      const b = m.sys ? el('div', 'vntg-fmsg sys', esc(m.t)) : el('div', 'vntg-fmsg' + (m.mine ? ' mine' : ''), `<i class="vntg-fav">${esc((m.mine ? 'Y' : (m.n || '?')).trim().charAt(0).toUpperCase())}</i><span><b>${esc(m.mine ? 'You' : m.n)}</b> ${esc(m.t)}</span>`);
      ui.float.appendChild(b);
      while (ui.float.children.length > 5) ui.float.firstChild.remove();
      setTimeout(() => { b.classList.add('out'); setTimeout(() => b.remove(), 400); }, Math.max(2, settings.chatFade) * 1000);
    }
    if (!ui.history.hidden) renderHistory();
    else if (!m.mine && !m.sys) { S.unread++; ui.badge.hidden = false; ui.badge.textContent = Math.min(S.unread, 9); }
    if (S.minimized && !m.mine && !m.sys) toast(`${m.n}: ${m.t}`);
  }
  function renderHistory() {
    if (!ui || !ui.history) return;
    if (!S.chatLog.length) { ui.history.innerHTML = '<div class="vntg-hempty">No messages yet. Say hi 👋</div>'; return; }
    let prev = null;
    ui.history.innerHTML = S.chatLog.map(m => {
      if (m.sys) { prev = null; return `<div class="vntg-hmsg sys">${esc(m.t)}</div>`; }
      const first = !prev || prev.mine !== m.mine || prev.n !== m.n || (m.ts - prev.ts) > 120000; prev = m;
      const rx = m.r ? Object.keys(m.r).map(e => `<span class="vntg-rx${m.r[e].includes(profileBrief().name) ? ' me' : ''}" data-id="${esc(m.id)}" data-e="${esc(e)}">${esc(e)} ${m.r[e].length}</span>`).join('') : '';
      return `<div class="vntg-hrow${m.mine ? ' mine' : ''}${first ? ' first' : ''}">${first && !m.mine ? `<i class="vntg-fav">${esc((m.n || '?').trim().charAt(0).toUpperCase())}</i>` : '<i class="vntg-fav gap"></i>'}<div class="vntg-bub" data-id="${esc(m.id || '')}">${first && !m.mine ? `<b>${esc(m.n)}</b>` : ''}<span class="t">${linkify(m.t)}</span><small>${hhmm(m.ts)}</small>${rx ? `<div class="vntg-rxs">${rx}</div>` : ''}</div></div>`;
    }).join('');
    ui.history.scrollTop = ui.history.scrollHeight;
  }
  function floatReaction(emoji, name) {
    if (!ui) return;
    const e = el('div', 'vntg-react', `<span>${esc(emoji)}</span>`);
    e.style.left = (10 + Math.random() * 70) + '%';
    ui.reacts.appendChild(e); setTimeout(() => e.remove(), 2200);
  }

  /* =========================================================
     INVITES: cards in chat + incoming request popup
  ========================================================= */
  const invitePrev = (typeof window.createMessageElement === 'function') ? window.createMessageElement : null;
  if (invitePrev) {
    window.createMessageElement = function (message) {
      const row = invitePrev.apply(this, arguments);
      try {
        const inv = !message.is_deleted && parseInvite(message.content);
        if (inv) decorateInvite(row, message, inv);
      } catch (e) { console.error('[together] invite render', e); }
      return row;
    };
  }

  function decorateInvite(row, message, inv) {
    const text = row.querySelector('.message-text');
    if (!text) return;
    const mine = message.sender_id === (me() && me().id);
    const age = Date.now() - new Date(message.created_at).getTime();
    const card = el('div', 'vntg-card kind-' + inv.k);
    const who = mine ? 'You' : (inv.hn || 'Someone');
    card.innerHTML = `<div class="vntg-card-ic">${svg(inv.k)}</div><div class="vntg-card-tx"><b>${esc(KIND_LABEL[inv.k])}</b><span>${esc(who)} ${mine ? 'started a session' : 'invited you'}${inv.k !== 'screen' && inv.t && inv.t !== KIND_LABEL[inv.k] ? ' · ' + esc(inv.t) : ''}</span></div><button type="button" class="vntg-card-btn"></button>`;
    const btn = card.querySelector('button');
    const refresh = () => {
      const active = S && S.roomId === inv.r;
      if (active) { btn.textContent = 'Open'; btn.disabled = false; btn.onclick = () => showStage(); return; }
      if (age > 6 * 3600 * 1000 || mine) { btn.textContent = mine ? 'Ended' : 'Expired'; btn.disabled = true; card.classList.add('is-ended'); return; }
      btn.textContent = 'Join'; btn.disabled = false;
      btn.onclick = () => join(inv, message.conversation_id);
    };
    refresh(); document.addEventListener('vntg:change', refresh);
    text.replaceChildren(card);
    row.querySelectorAll('.link-embed').forEach(n => n.remove());
  }

  let popup = null;
  function onIncoming(message) {
    try {
      if (!message || !me() || message.sender_id === me().id) return;
      const inv = parseInvite(message.content); if (!inv) return;
      if (!settings.showRequests) return;
      if (Date.now() - new Date(message.created_at).getTime() > 90000) return;
      if (S) return;
      try { if (typeof isConversationMuted === 'function' && isConversationMuted(message.conversation_id)) return; } catch (_) {}
      showRequest(inv, message);
    } catch (e) { console.error(e); }
  }

  function showRequest(inv, message) {
    if (popup) popup.remove();
    const p = el('div', 'vntg-req'); popup = p;
    p.setAttribute('role', 'alertdialog'); p.setAttribute('aria-label', 'Together request');
    p.innerHTML = `<div class="vntg-req-ic kind-${inv.k}">${svg(inv.k)}</div><div class="vntg-req-tx"><b>${esc(inv.hn || 'Someone')}</b> wants to ${esc(KIND_VERB[inv.k])}<small>${esc(inv.k === 'screen' ? 'You will only watch — nothing on your device is shared.' : (inv.t || ''))}</small></div><div class="vntg-req-btns"><button type="button" class="vntg-btn ghost" data-a="no">Decline</button><button type="button" class="vntg-btn" data-a="yes">Accept</button></div>`;
    document.body.appendChild(p); beep();
    const done = () => { p.remove(); if (popup === p) popup = null; clearTimeout(timer); };
    const timer = setTimeout(done, 45000);
    p.querySelector('[data-a="yes"]').onclick = () => { done(); join(inv, message.conversation_id); };
    p.querySelector('[data-a="no"]').onclick = () => { done(); declineInvite(inv); };
  }
  function declineInvite(inv) {
    try {
      const ch = sb().channel('vntg-' + inv.r, { config: { broadcast: { self: false } } });
      ch.subscribe(status => { if (status === 'SUBSCRIBED') { ch.send({ type: 'broadcast', event: 'declined', payload: { from: me().id, n: profileBrief().name } }); setTimeout(() => sb().removeChannel(ch), 800); } });
    } catch (_) {}
  }

  /* =========================================================
     PICKER (conversation + source) used by the tab and chat header
  ========================================================= */
  function convList() {
    const items = (typeof lastLoadedConversationItems !== 'undefined' ? lastLoadedConversationItems : []) || [];
    return items.map(i => {
      const c = i.conversation || {};
      const name = (c.type && c.type !== 'direct') ? (c.name || 'Group') : ((i.other && (i.other.display_name || i.other.username)) || c.name || 'Chat');
      const avatar = (c.type && c.type !== 'direct') ? c.avatar_url : (i.other && i.other.avatar_url);
      return { id: c.id, title: name, avatar, group: !!(c.type && c.type !== 'direct'), t: i.lastMessage ? new Date(i.lastMessage.created_at).getTime() : 0 };
    }).filter(c => c.id).sort((a, b) => b.t - a.t);
  }

  function openPicker(kind, presetConvId, preEntries) {
    if (S) return toast('You’re already in a session — leave it first.', 'warning');
    closePicker();
    const ov = el('div', 'vntg-sheet-ov'); ov.id = 'vntgSheet';
    const sheet = el('div', 'vntg-sheet'); ov.appendChild(sheet); document.body.appendChild(ov);
    ov.addEventListener('click', e => { if (e.target === ov) closePicker(); });
    let chosen = null;
    let pre = Array.isArray(preEntries) ? preEntries.filter(Boolean).slice(0, 10) : [];
    const stepConv = () => {
      const convs = convList();
      sheet.innerHTML = `<div class="vntg-sheet-h"><b>${esc(KIND_LABEL[kind])}</b><button type="button" class="vntg-ib" data-x aria-label="Close">${svg('close')}</button></div><p class="vntg-sheet-p">Who do you want to ${esc(KIND_VERB[kind] === 'share their screen' ? 'share your screen with' : kind === 'listen' ? 'listen with' : 'watch with')}? They’ll get a request in the chat.</p><input class="vntg-search" type="search" placeholder="Search chats" aria-label="Search chats"><div class="vntg-convs"></div>`;
      const box = sheet.querySelector('.vntg-convs'); const search = sheet.querySelector('.vntg-search');
      const draw = () => {
        const q = search.value.trim().toLowerCase();
        const rows = convs.filter(c => c.title.toLowerCase().includes(q));
        box.innerHTML = rows.length ? '' : '<div class="vntg-hempty">No chats found. Start a chat from People first.</div>';
        rows.forEach(c => {
          const b = el('button', 'vntg-conv', `<span class="vntg-av">${c.avatar ? `<img src="${esc(c.avatar)}" alt="">` : esc(c.title.slice(0, 1).toUpperCase())}</span><span class="vntg-conv-n">${esc(c.title)}</span>${c.group ? '<small>Group</small>' : ''}`);
          b.type = 'button'; b.onclick = () => { chosen = c; kind === 'screen' ? go() : stepSource(); };
          box.appendChild(b);
        });
      };
      search.oninput = draw; draw();
      sheet.querySelector('[data-x]').onclick = closePicker;
    };
    const stepSource = () => {
      const isL = kind === 'listen';
      sheet.innerHTML = `<div class="vntg-sheet-h"><b>${esc(KIND_LABEL[kind])} · ${esc(chosen.title)}</b><button type="button" class="vntg-ib" data-x aria-label="Close">${svg('close')}</button></div>
        ${isL && svOn() ? '<div class="vntg-sv" id="vntgPreSv"></div><div class="vntg-pre" id="vntgPre"></div>' : ''}
        ${isL && !svOn() ? '<p class="vntg-hint" id="vntgSrcHint">Songs are still loading. Start now — suggestions will appear inside the session.</p>' : ''}
        ${isL ? '' : '<input class="vntg-search" id="vntgSrcIn" type="url" inputmode="url" placeholder="Paste a link (optional)" aria-label="Link (optional)"><p class="vntg-hint" id="vntgSrcHint"></p>'}
        <label class="vntg-ctl-toggle"><input type="checkbox" id="vntgCtlIn" ${settings.guestsControl ? 'checked' : ''}> Let everyone control playback</label>
        <div class="vntg-sheet-f"><button type="button" class="vntg-btn" id="vntgGo">Start session</button></div>`;
      const inp = sheet.querySelector('#vntgSrcIn'); const hint = sheet.querySelector('#vntgSrcHint');
      if (inp) inp.oninput = () => { const s = parseSource(inp.value); if (hint) hint.textContent = !inp.value.trim() ? '' : !s ? 'That doesn’t look like a link.' : s.prov === 'unsupported' ? s.why : SYNCED.has(s.prov) ? `✓ ${PROV_NAME[s.prov]} — playback will be synced for everyone.` : `${PROV_NAME[s.prov]} — everyone opens the same item, but playback isn’t synced.`; };
      sheet.querySelector('[data-x]').onclick = closePicker;
      const svr = sheet.querySelector('#vntgPreSv'), preBox = sheet.querySelector('#vntgPre');
      const drawPre = () => { if (preBox) preBox.innerHTML = pre.map((e, i) => `<span class="vntg-chip"><span>${esc(qLabel(e))}</span><button type="button" data-rm="${i}" aria-label="Remove ${esc(qLabel(e))}">✕</button></span>`).join(''); };
      if (svr) svMount(svr, { now: false, addLabel: 'Add to the list', onPick: async (t, m, b) => {
        if (pre.length >= 10) return toast('Up to 10 songs to start with. Add more inside the session.', 'warning');
        if (b) b.disabled = true; const e = await svEntry(t); if (b) b.disabled = false;
        if (!e) return toast('That song can’t be loaded right now. Try another.', 'warning');
        if (pre.some(x => x.url === e.url)) return toast('Already in your list');
        pre.push(e); drawPre(); toast('Added “' + String(t.title || 'song').slice(0, 30) + '”');
      } });
      if (preBox) preBox.onclick = ev => { const r = ev.target.closest('[data-rm]'); if (r) { pre.splice(+r.dataset.rm, 1); drawPre(); } };
      drawPre();
      sheet.querySelector('#vntgGo').onclick = () => {
        const i = sheet.querySelector('#vntgSrcIn'); const v = i ? i.value.trim() : '';
        if (!v) return go(null);
        const s = parseSource(v);
        if (!s) return toast('That doesn’t look like a link.', 'warning');
        if (s.prov === 'unsupported') return toast(s.why, 'warning');
        go(s);
      };
    };
    const go = src => {
      const ctlIn = sheet.querySelector('#vntgCtlIn'); if (ctlIn) Settings.set('guestsControl', ctlIn.checked);
      closePicker();
      let source = null, extras = []; const list = pre.slice();
      if (src) { src.label = PROV_NAME[src.prov]; source = { src, label: PROV_NAME[src.prov] }; extras = list; }
      else if (list.length) { source = { src: list[0], label: qLabel(list[0]) }; extras = list.slice(1); }
      start(kind, chosen, source, extras);
    };
    if (presetConvId) { const c = convList().find(x => x.id === presetConvId); if (c) { chosen = c; return kind === 'screen' ? go() : stepSource(); } }
    stepConv();
  }
  function closePicker() { const o = $('vntgSheet'); if (o) o.remove(); }

  /* =========================================================
     TOGETHER TAB (inside People)
  ========================================================= */
  function buildPane() {
    const pane = $('peoplePaneCalls'); if (!pane || $('vntgHome')) return;
    const home = el('div', 'vntg-home'); home.id = 'vntgHome';
    home.innerHTML = `
      <div class="vntg-hero">
        <div class="vntg-hero-r"><h2>VNHub</h2></div><p>Your shared space: listen, watch and share live, and jump to anything.</p>
      </div>
      <div class="vntg-now" id="vntgNow" hidden><button type="button" class="vntg-now-open" id="vntgNowOpen" aria-label="Open the player"><span class="vntg-now-eq" aria-hidden="true"><u></u><u></u><u></u></span><span class="vntg-now-t"><small id="vntgNowK"></small><b id="vntgNowT"></b></span></button><button type="button" class="vntg-ib vntg-now-pp" id="vntgNowPP" aria-label="Play or pause"></button></div>
      <div class="vntg-actions">
        <button type="button" class="vntg-action kind-listen" data-k="listen"><span>${svg('listen')}</span><b>Listen together</b><small>Music in sync</small></button>
        <button type="button" class="vntg-action kind-watch" data-k="watch"><span>${svg('watch')}</span><b>Watch together</b><small>Videos &amp; videos</small></button>
        <button type="button" class="vntg-action kind-screen" data-k="screen"><span>${svg('screen')}</span><b>Share screen</b><small>Live over WebRTC</small></button>
      </div>
      <div class="vntg-sec"><h3>Live &amp; recent requests</h3><button type="button" class="vntg-link" id="vntgRefresh">Refresh</button></div>
      <div id="vntgRecent" class="vntg-recent"></div>`;
    pane.prepend(home);
    home.querySelectorAll('.vntg-action').forEach(b => b.onclick = () => openPicker(b.dataset.k));
    home.querySelector('#vntgNowOpen').onclick = () => showStage();
    home.querySelector('#vntgNowPP').onclick = () => { try { togglePlay(); } catch (_) {} setTimeout(refreshNow, 80); };
    document.addEventListener('vntg:change', refreshNow);
    refreshNow();
    home.querySelector('#vntgRefresh').onclick = refreshTogetherPane;
    // segment label
    const seg = document.querySelector('.vn-seg[data-pane="peoplePaneCalls"]'); if (seg) seg.textContent = 'VNHub';
    document.addEventListener('click', e => { const s = e.target.closest && e.target.closest('.vn-seg[data-pane="peoplePaneCalls"]'); if (s) setTimeout(refreshTogetherPane, 30); });
    const sub = document.querySelector('#peoplePage .page-subtitle'); if (sub) sub.textContent = 'Contacts and VNHub';
  }

  let recentBusy = false;
  async function refreshTogetherPane() {
    const box = $('vntgRecent'); if (!box || !me() || !sb() || recentBusy) return;
    const pane = $('peoplePaneCalls'); if (pane && !pane.classList.contains('active')) return;
    recentBusy = true;
    try {
      const ids = convList().map(c => c.id);
      if (!ids.length) { box.innerHTML = '<div class="vntg-hempty">Nothing yet — start one above.</div>'; return; }
      const since = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
      const { data, error } = await sb().from('messages').select('id,conversation_id,sender_id,content,created_at,is_deleted').like('content', MARK + '%').gte('created_at', since).in('conversation_id', ids.slice(0, 60)).eq('is_deleted', false).order('created_at', { ascending: false }).limit(12);
      if (error) throw error;
      const names = Object.fromEntries(convList().map(c => [c.id, c.title]));
      box.innerHTML = '';
      const rows = (data || []).map(m => ({ m, inv: parseInvite(m.content) })).filter(x => x.inv);
      if (!rows.length) { box.innerHTML = '<div class="vntg-hempty">No recent requests. Start something above!</div>'; return; }
      rows.forEach(({ m, inv }) => {
        const mine = m.sender_id === me().id; const active = S && S.roomId === inv.r;
        const r = el('div', 'vntg-rrow kind-' + inv.k, `<span class="vntg-rrow-ic">${svg(inv.k)}</span><span class="vntg-rrow-t"><b>${esc(KIND_LABEL[inv.k])}</b><small>${esc(names[m.conversation_id] || 'Chat')} · ${mine ? 'you' : esc(inv.hn || '')} · ${esc(timeAgo(m.created_at))}</small></span>`);
        const b = el('button', 'vntg-btn' + (mine && !active ? ' ghost' : ''), active ? 'Open' : mine ? 'Ended' : 'Join');
        b.type = 'button'; b.disabled = mine && !active;
        b.onclick = () => active ? showStage() : join(inv, m.conversation_id);
        r.appendChild(b); box.appendChild(r);
      });
    } catch (e) { console.error('[together] recent', e); box.innerHTML = '<div class="vntg-hempty">Couldn’t load requests.</div>'; }
    finally { recentBusy = false; }
  }
  function timeAgo(ts) { const s = (Date.now() - new Date(ts).getTime()) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; return Math.floor(s / 3600) + ' h ago'; }

  /* ---- chat header button ---- */
  function addHeaderButton() {
    const actions = document.querySelector('.chat-actions'); if (!actions || $('chatTogetherBtn')) return;
    const b = el('button', 'icon-btn', svg('users')); b.id = 'chatTogetherBtn'; b.type = 'button'; b.title = 'Listen, watch or share together'; b.setAttribute('aria-label', 'Together');
    const div = actions.querySelector('.chat-actions-divider');
    div ? actions.insertBefore(b, div) : actions.prepend(b);
    b.onclick = e => {
      e.stopPropagation();
      if (typeof currentConversation === 'undefined' || !currentConversation) return;
      const cid = currentConversation.id;
      const menu = el('div', 'vntg-pop');
      menu.innerHTML = ['listen', 'watch', 'screen'].map(k => `<button type="button" data-k="${k}">${svg(k)}${esc(KIND_LABEL[k])}</button>`).join('');
      document.body.appendChild(menu);
      const r = b.getBoundingClientRect(); menu.style.top = r.bottom + 6 + 'px'; menu.style.right = Math.max(8, innerWidth - r.right) + 'px';
      const off = () => { menu.remove(); document.removeEventListener('click', off, true); };
      setTimeout(() => document.addEventListener('click', off, true), 0);
      menu.onclick = ev => { const k = ev.target.closest('button'); if (k) { off(); openPicker(k.dataset.k, cid); } };
    };
  }

  /* ---------------------------------------------------------
     boot
  --------------------------------------------------------- */
  function boot() {
    buildPane(); addHeaderButton();
    Settings.onChange(k => { if (S && (k === 'autoNext' || k === null)) { S.autoNext = settings.autoNext !== false; renderUpNext(); } });
    window.addEventListener('beforeunload', () => { if (S && S.isHost) try { send('end', {}); } catch (_) {} });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();

  window.VNTogether = {
    settings: Settings, iceServers, onIncoming, start: openPicker, startSession: start, join, leave: () => endSession(null, false),
    active: () => !!S, parseInvite, parseSource, _state: () => S,
    addUrl, openList: () => { if (S && S.kind !== 'screen') { showStage(); openSheet(true); return true; } return false; },
    requestSong, songEntry, next: () => nextTrack(), prev: () => prevTrack(), toggle: () => togglePlay(), canControl: () => canControl(), canAdd: () => canAdd(), _jamCheck: jamCheck
  };
})();
