/* =========================================================
   VNmessenger — Stories (People tab)
   * Photo story: pick a photo from the gallery → the photo editor opens (crop, draw, text, emoji, filters, caption)
     → optional "Add music" link → Share. The photo is shrunk on the phone (~150-250 KB) and uploaded to Storage
     under stories/<you>/…; it is deleted again after 24 hours.
   * Link story: YouTube / Shorts, Instagram reel, Spotify, any page, a direct video / audio / image link,
     Only the link is saved.
   * Music behind a photo: a YouTube song, a Spotify link or a direct .mp3 link.
   * Stories vanish after 24 hours. Needs supabase/vnpro/009_stories_links.sql (+ 010 for server-side cleanup).
   No console.error: every failure becomes a calm message on screen.
========================================================= */
(() => {
  'use strict';
  /* plan75 X1: peer URLs reach href / window.open / img only if they are plain http(s) */
  const safeU = u => (window.VN && VN.safeUrl ? VN.safeUrl(u) : '');
  if (window.VNStories) return;

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, t) => { try { typeof showToast === 'function' ? showToast(m, t) : 0; } catch (_) {} };
  const client = () => { try { return supabaseClient; } catch (_) { return null; } };
  const meProfile = () => { try { return currentProfile; } catch (_) { return null; } };
  const MAX_ACTIVE = 8;
  const PHOTO_MS = 7000, PAGE_MS = 8000;

  /* ---------- link understanding ---------- */
  /* v97: a song clip is the standard media fragment #t=start,end on the link (5-60 s) */
  function clipOf(raw) {
    const m = /#t=(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)$/.exec(String(raw || '')); if (!m) return null;
    const a = +m[1], b = +m[2]; return b > a && b - a <= 60 && b < 36000 ? { s: a, e: b } : null;
  }
  function parseLink(raw) {
    const r = parseLinkCore(raw); if (!r) return r;
    const c = clipOf(raw); if (c && /^(youtube|audio)$/.test(r.kind)) { r.clip = c; if (r.kind === 'youtube') r.start = Math.floor(c.s); if (r.kind === 'audio') r.url = r.url.split('#')[0]; }
    return r;
  }
  function parseLinkCore(raw) {
    let u; try { u = new URL(String(raw || '').trim()); } catch (_) { return null; }
    if (!/^https?:$/.test(u.protocol) || u.href.length > 600) return null;
    const h = u.hostname.replace(/^(www|m|music)\./, '');
    let id = '', m;
    if (h === 'youtu.be') id = u.pathname.slice(1, 12);
    else if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') id = u.searchParams.get('v') || '';
      else if ((m = /^\/(shorts|embed|live|v)\/([\w-]{11})/.exec(u.pathname))) id = m[2];
    }
    if (/^[\w-]{11}$/.test(id)) {
      let start = 0; const t = u.searchParams.get('t') || u.searchParams.get('start');
      if (t && /^\d+s?$/.test(t)) start = parseInt(t, 10);
      return { kind: 'youtube', id, start, url: u.href, short: /\/shorts\//.test(u.pathname) };
    }
    if (h === 'instagram.com' && (m = /^\/(reels?|p|tv)\/([\w-]+)/.exec(u.pathname))) return { kind: 'instagram', code: m[2], type: m[1] === 'p' ? 'p' : 'reel', url: u.href };
    if (h === 'open.spotify.com' && (m = /^\/(?:intl-[a-z]+\/)?(track|album|playlist|episode|show)\/(\w+)/.exec(u.pathname))) return { kind: 'spotify', type: m[1], id: m[2], url: u.href };
    if (/(^|\.)saavncdn\.com$/i.test(u.hostname) && /\.(mp4|m4a|aac|mp3)$/i.test(u.pathname)) return { kind: 'audio', url: u.href };   /* v90: JioSaavn streams are audio even with an .mp4 name */
    if (/\.(mp4|webm|mov|m4v)$/i.test(u.pathname)) return { kind: 'video', url: u.href };
    if (/\.(mp3|m4a|ogg|oga|wav|aac|opus)$/i.test(u.pathname)) return { kind: 'audio', url: u.href };
    if (/\.(jpe?g|png|gif|webp|avif|svg)$/i.test(u.pathname)) return { kind: 'image', url: u.href };
    return { kind: 'web', url: u.href, host: h };
  }
  const KIND_LABEL = { youtube: 'YouTube video', instagram: 'Instagram reel', spotify: 'Spotify', video: 'Video link', audio: 'Audio link', image: 'Picture', web: 'Web link' };

  async function lookupTitle(info) {
    if (!info || info.kind !== 'youtube') return '';
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + info.id), { signal: ctl.signal });
      clearTimeout(t);
      const j = await r.json();
      return String(j.title || '').slice(0, 150);
    } catch (_) { return ''; }
  }

  /* ---------- YouTube player script (shared with Reels / Together) ---------- */
  let ytReady = null;
  function ensureYT() {
    if (window.YT && window.YT.Player) return Promise.resolve();
    if (ytReady) return ytReady;
    ytReady = new Promise((res, rej) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { try { prev && prev(); } catch (_) {} res(); };
      if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
        const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
        s.onerror = () => { ytReady = null; rej(new Error('yt')); }; document.head.appendChild(s);
      }
      setTimeout(() => { if (!(window.YT && window.YT.Player)) { ytReady = null; rej(new Error('yt timeout')); } }, 12000);
    });
    return ytReady;
  }

  /* The player's iframe is built here (not by YT.Player) so it carries allow="autoplay": Chrome then lets the person's
     tap on the app count for the video, which is what gives stories their sound. */
  function ytFrame(id, vars) {
    const f = document.createElement('iframe');
    f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
    f.setAttribute('allowfullscreen', ''); f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin'); f.title = 'YouTube';
    const q = new URLSearchParams(Object.assign({ enablejsapi: '1', autoplay: '1', playsinline: '1', rel: '0', modestbranding: '1', iv_load_policy: '3' }, vars || {}, /^https?:$/.test(location.protocol) ? { origin: location.origin } : {}));
    f.src = 'https://www.youtube.com/embed/' + encodeURIComponent(id) + '?' + q.toString();
    return f;
  }

  /* ---------- data ---------- */
  const st = { groups: [], seen: new Set(), liked: new Set(), profiles: {}, loaded: 0, loading: false, error: '' };
  const ago = iso => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 1 ? 'now' : m < 60 ? m + 'm' : Math.round(m / 60) + 'h'; };
  const initialsOf = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
  const nameOf = p => (p && (p.display_name || p.username)) || 'Someone';
  function explainError(e) {
    const t = ((e && (e.code || '')) + ' ' + (e && e.message || '')).toLowerCase();
    if (/42p01|pgrst205|does not exist|could not find the table/.test(t) && /stories/.test(t)) return 'Stories need the database table. Run supabase/vnpro/003_stories.sql, then 009_stories_links.sql, in the Supabase SQL editor.';
    if (/42703|pgrst204|column|schema cache|check constraint|violates/.test(t)) return 'Run supabase/vnpro/009_stories_links.sql once in the Supabase SQL editor, then try again.';
    if (/jwt|permission|policy|rls|401|403/.test(t)) return 'Supabase refused the request. Run 009_stories_links.sql (it sets the access policy).';
    return navigator.onLine ? 'Couldn’t reach Supabase. Try again in a moment.' : 'You’re offline.';
  }

  /* Once per visit: remove my own story photos that are more than 26 hours old (the server cleanup does the same for
     people who never come back). */
  let cleaned = false;
  async function cleanOwnFiles() {
    const c = client(), p = meProfile(); if (cleaned || !c || !p) return; cleaned = true;
    try {
      const { data } = await c.storage.from(BUCKET).list('stories/' + p.id, { limit: 100 });
      const keep = new Set((st.groups.find(g => g.uid === p.id) || { list: [] }).list.map(s => pathOfUrl(s.media_url)));
      const old = (data || []).filter(f => { const t = parseInt(f.name, 10); return t && Date.now() - t > 26 * 3600000 && !keep.has('stories/' + p.id + '/' + f.name); }).map(f => 'stories/' + p.id + '/' + f.name);
      if (old.length) await c.storage.from(BUCKET).remove(old);
    } catch (_) {}
  }

  async function load(force) {
    const c = client(), p = meProfile();
    if (!c || !p || st.loading) return;
    if (!force && Date.now() - st.loaded < 45000) return;
    st.loading = true;
    try {
      const { data: cons } = await c.from('contacts').select('contact_user_id').eq('user_id', p.id);
      const ids = [p.id].concat((cons || []).map(x => x.contact_user_id).filter(Boolean));
      const { data: rows, error } = await c.from('stories').select('*').in('user_id', ids).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: true }).limit(200);
      if (error) { st.error = explainError(error); st.groups = []; st.loaded = Date.now(); return; }
      st.error = '';
      const sid = (rows || []).map(r => r.id);
      const uids = [...new Set((rows || []).map(r => r.user_id).concat([p.id]))];
      /* the two follow-up lookups are independent, so they run together */
      const [vres, pres] = await Promise.all([
        sid.length ? c.from('story_views').select('story_id,liked').eq('viewer_id', p.id).in('story_id', sid) : Promise.resolve({ data: [] }),
        c.from('profiles').select('id,display_name,username,avatar_url').in('id', uids)
      ]);
      st.seen = new Set(); st.liked = new Set();
      ((vres && vres.data) || []).forEach(x => { st.seen.add(x.story_id); if (x.liked) st.liked.add(x.story_id); });
      ((pres && pres.data) || []).forEach(x => { st.profiles[x.id] = x; });
      const by = new Map();
      (rows || []).forEach(r => { if (!by.has(r.user_id)) by.set(r.user_id, []); by.get(r.user_id).push(r); });
      st.groups = [...by.entries()].map(([uid, list]) => ({ uid, list, unseen: list.some(s => !st.seen.has(s.id)), newest: list[list.length - 1].created_at }));
      st.groups.sort((a, b) => (a.uid === p.id ? -1 : b.uid === p.id ? 1 : (b.unseen - a.unseen) || (b.newest > a.newest ? 1 : -1)));
      st.loaded = Date.now();
      cleanOwnFiles();
    } catch (_) { st.error = explainError(_); }
    finally { st.loading = false; renderRow(); }
  }

  /* ---------- story row on the People tab ---------- */
  function avatarHtml(p) {
    return p && p.avatar_url ? '<img alt="" loading="lazy" referrerpolicy="no-referrer" src="' + esc(p.avatar_url) + '">' : '<span>' + esc(initialsOf(nameOf(p))) + '</span>';
  }
  function renderRow() {
    const host = $('vnsRow'); if (!host) return;
    const p = meProfile(); if (!p) { host.innerHTML = ''; return; }
    const mine = st.groups.find(g => g.uid === p.id);
    const prof = st.profiles[p.id] || p;
    let html = '<button type="button" class="vst-b vst-mine' + (mine ? (mine.unseen ? '' : ' vst-seen') + ' vst-has' : '') + '" data-uid="' + esc(p.id) + '" aria-label="Your story">' +
      '<span class="vst-av">' + avatarHtml(prof) + '</span><i class="vst-plus" data-add="1" aria-label="Add story">+</i><em>Your story</em></button>';
    st.groups.filter(g => g.uid !== p.id).forEach(g => {
      const pr = st.profiles[g.uid];
      html += '<button type="button" class="vst-b vst-has' + (g.unseen ? '' : ' vst-seen') + '" data-uid="' + esc(g.uid) + '"><span class="vst-av">' + avatarHtml(pr) + '</span><em>' + esc(nameOf(pr).split(' ')[0].slice(0, 12)) + '</em></button>';
    });
    host.innerHTML = html;
    host.classList.toggle('vst-err', !!st.error);
    host.title = st.error || '';
  }
  function buildRow() {
    const pane = $('peoplePanePeople'); if (!pane || $('vnsRow')) return;
    const row = document.createElement('div'); row.id = 'vnsRow'; row.className = 'vst-row'; row.setAttribute('aria-label', 'Stories');
    pane.insertBefore(row, pane.firstChild);
    row.addEventListener('click', e => {
      const b = e.target.closest('.vst-b'); if (!b) return;
      const p = meProfile(); const g = st.groups.find(x => x.uid === b.dataset.uid);
      if (e.target.closest('[data-add]') || (b.classList.contains('vst-mine') && !g)) { if (st.error) toast(st.error); return compose(); }
      if (g) openViewer(g);
    });
    const refreshIfOn = () => { renderRow(); const page = $('peoplePage'); if (page && page.classList.contains('active') && pane.classList.contains('active')) load(false); };
    new MutationObserver(refreshIfOn).observe(pane, { attributes: true, attributeFilter: ['class'] });
    const page = $('peoplePage'); if (page) new MutationObserver(refreshIfOn).observe(page, { attributes: true, attributeFilter: ['class'] });
    renderRow(); refreshIfOn();
  }

  /* =========================================================
     composer
       + → Photo from gallery → your photo editor (crop, draw, text, emoji, filters, caption) → "Add music" link → Share
       + → Link or reel (YouTube / Instagram / Spotify / any page)
     The photo is shrunk on the phone to about 150-250 KB and uploaded to Storage under stories/<you>/…
     It is deleted again after the story's 24 hours.
  ========================================================= */
  const BUCKET = 'vnmessenger';
  function canPost() {
    const p = meProfile(), c = client();
    if (!p || !c) { toast('Sign in to post a story.'); return null; }
    const mineCount = (st.groups.find(g => g.uid === p.id) || { list: [] }).list.length;
    if (mineCount >= MAX_ACTIVE) { toast('You have ' + MAX_ACTIVE + ' stories running. Delete one or wait for it to expire.'); return null; }
    return { p, c };
  }
  const pathOfUrl = u => { const m = /\/object\/(?:public|sign)\/vnmessenger\/(.+?)(?:\?|$)/.exec(String(u || '')); return m ? decodeURIComponent(m[1]) : ''; };

  function compose(opts) {
    opts = opts || {};
    if (!canPost()) return;
    closeSheet();
    if (opts.link) return composeLink(opts);
    const sheet = document.createElement('div'); sheet.className = 'vst-sheet'; sheet.id = 'vnsSheet';
    sheet.innerHTML = '<div class="vst-card" role="dialog" aria-label="New story"><div class="vst-handle"></div><div class="vst-ct">New story</div>' +
      '<button type="button" class="vst-big" data-c="photo"><span class="vst-bi" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg></span><span><b>Photo from gallery</b><small>Edit it, add music, share</small></span></button>' +
      '<button type="button" class="vst-big" data-c="link"><span class="vst-bi" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg></span><span><b>Link</b><small>YouTube, Instagram, Spotify, any page</small></span></button>' +
      '<div class="vst-actions"><button type="button" class="vst-ghost" data-x="1">Cancel</button></div></div>';
    document.body.appendChild(sheet);
    requestAnimationFrame(() => sheet.classList.add('show'));
    sheet.addEventListener('click', e => {
      if (e.target === sheet || e.target.closest('[data-x]')) return closeSheet();
      const b = e.target.closest('[data-c]'); if (!b) return;
      if (b.dataset.c === 'link') return composeLink({});
      pickPhoto();                               // runs inside the tap, so the gallery opens at once
    });
  }

  /* ---------- gallery → editor ---------- */
  function pickPhoto() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
    document.body.appendChild(inp);
    const done = () => setTimeout(() => inp.remove(), 1000);
    inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0]; done();
      if (f) await editThenCompose(f);
    });
    inp.addEventListener('cancel', done);
    inp.click();
  }

  async function editThenCompose(file, audio0) {
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif|avif|gif)$/i.test(file.name || '')) { toast('Pick a photo.'); return; }
    closeSheet();
    let edited = { file, caption: '', audio: audio0 || undefined };
    const ed = window.VN15 && typeof window.VN15.editPhoto === 'function' ? window.VN15.editPhoto : null;
    if (ed) {
      let promise;
      try { promise = ed(file, { audio: audio0 || true }); } catch (_) { promise = null; }
      if (promise) {
        /* the editor opens at once: tell it this is a story */
        try {
          const root = document.querySelector('.vn15-ed');
          if (root) {
            const t = root.querySelector('.vn15-title'); if (t) t.textContent = 'Edit story';
            const cap = root.querySelector('.vn15-cap'); if (cap) { cap.maxLength = 140; cap.placeholder = 'Add a caption…'; }
            const sb = root.querySelector('[data-act=send]'); if (sb) sb.setAttribute('aria-label', 'Next');
          }
        } catch (_) {}
        try { edited = await promise; } catch (_) { edited = { file, caption: '' }; }
        if (!edited) return;                                   // cancelled in the editor
      }
    }
    let blob;
    try { blob = await shrinkPhoto(edited.file); } catch (e) { toast((e && e.message) || 'This photo could not be opened.'); return; }
    composePhoto({ blob, caption: (edited.caption || '').slice(0, 140), original: file, audio: edited.audio && edited.audio.track ? edited.audio : null });
  }

  /* about 150-250 KB: longest side 1280 px, JPEG; lower the quality until it is under 380 KB */
  async function shrinkPhoto(file) {
    let bmp = null;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_) {}
    if (!bmp) {
      bmp = await new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('This photo could not be opened.')); }; im.src = u; });
    }
    const w0 = bmp.width || bmp.naturalWidth, h0 = bmp.height || bmp.naturalHeight;
    let k = Math.min(1, 1280 / Math.max(w0, h0)), q = .82, blob = null;
    for (let n = 0; n < 4; n++) {
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
      const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height);
      blob = await new Promise(res => c.toBlob(res, 'image/jpeg', q));
      if (blob && blob.size <= 380 * 1024) break;
      q = Math.max(.6, q - .08); k *= .88;
    }
    if (bmp.close) try { bmp.close(); } catch (_) {}
    if (!blob) throw new Error('Could not prepare the photo.');
    return blob;
  }

  /* ---------- photo + caption + music link → share ---------- */
  function composePhoto(o) {
    const ctx = canPost(); if (!ctx) return;
    const { p, c } = ctx;
    closeSheet();
    const url = URL.createObjectURL(o.blob);
    const sheet = document.createElement('div'); sheet.className = 'vst-sheet'; sheet.id = 'vnsSheet';
    sheet.innerHTML = '<div class="vst-card" role="dialog" aria-label="Share your story"><div class="vst-handle"></div><div class="vst-ct">Your story</div>' +
      '<div class="vst-pv"><img alt="" src="' + url + '"><button type="button" class="vst-edit" data-e="1">✎ Edit</button></div>' +
      '<label>Caption <small>(optional)</small></label><input type="text" id="vnsCap" maxlength="140" placeholder="Say something…" value="' + esc(o.caption || '') + '">' +
      '<label>♪ Add music <small>(optional)</small></label>' +
      '<div class="vst-line"><input type="url" inputmode="url" autocomplete="off" id="vnsMusic" placeholder="Paste a YouTube song, Spotify or .mp3 link"><button type="button" class="vst-mini" data-paste="vnsMusic">Paste</button></div>' +
      '<button type="button" class="vst-audiopick" data-pick="1">Use audio from this device</button><input type="file" id="vnsAudioFile" accept="audio/*,.mp3,.m4a,.aac,.ogg,.wav,.opus" hidden>' +
      '<div class="vst-prev" id="vnsPrevM"></div>' +
      '<p class="vst-note">The photo is saved small (' + Math.max(1, Math.round(o.blob.size / 1024)) + ' KB) and deleted after 24 hours. Music plays from its link (a song from the editor’s Audio tool, or a link you paste); nothing is copied.</p>' +
      '<div class="vst-actions"><button type="button" class="vst-ghost" data-x="1">Cancel</button><button type="button" class="vst-go" id="vnsPost">Share story</button></div></div>';
    document.body.appendChild(sheet);
    requestAnimationFrame(() => sheet.classList.add('show'));
    const q = s => sheet.querySelector(s);
    const close = () => { URL.revokeObjectURL(url); closeSheet(); };
    let musicInfo = null, musicTitle = '', localAudio = null;
    let saavn = o.audio && o.audio.track ? { track: o.audio.track, clip: o.audio.clip || null } : null;   // v98: a song picked in the photo editor
    const saavnLabel = () => ((saavn.track.title || 'Song') + (saavn.track.artist ? ' · ' + saavn.track.artist : '')).slice(0, 150);
    const showSaavn = () => {
      if (!saavn) return;
      const c = saavn.clip; musicInfo = { kind: 'audio', url: null }; musicTitle = saavnLabel();
      setPrev('♪ <b>' + esc(saavn.track.title || 'Song') + '</b>' + (saavn.track.artist ? ' · ' + esc(saavn.track.artist) : '') + ' · ✂ ' + (c && window.VNSongShare ? VNSongShare.fmtClip(c.s) + ' – ' + VNSongShare.fmtClip(c.e) : 'whole song') + ' <button type="button" class="vst-mini" data-clip="1">Trim</button> <button type="button" class="vst-mini" data-noaudio="1">Remove</button>');
    };
    const setPrev = (html, bad) => { const el = q('#vnsPrevM'); el.innerHTML = html; el.classList.toggle('bad', !!bad); };
    showSaavn();
    async function onMusic() {
      const v = q('#vnsMusic').value.trim();
      if (localAudio && !v) return;
      if (saavn && !v) return;
      if (v) { localAudio = null; saavn = null; }
      if (!v) { musicInfo = null; musicTitle = ''; setPrev(''); return; }
      const mi = parseLink(v);
      if (!mi || !/^(youtube|audio|spotify)$/.test(mi.kind)) { musicInfo = null; setPrev('Music can be a YouTube link, a Spotify link or a direct audio file (.mp3) link.', true); return; }
      musicInfo = mi; musicTitle = '';
      setPrev('♪ <b>' + esc(KIND_LABEL[mi.kind]) + '</b>' + (mi.kind === 'spotify' ? ' · viewers tap play' : mi.start ? ' · starts at ' + mi.start + ' s' : ''));
      if (mi.kind === 'youtube') { const t = await lookupTitle(mi); if (mi === musicInfo && t) { musicTitle = t; setPrev('♪ ' + esc(t.slice(0, 80)) + (mi.start ? ' · starts at ' + mi.start + ' s' : '')); } }
    }
    q('#vnsAudioFile').addEventListener('change', ev => {
      const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!f) return;
      if (!/^audio\//.test(f.type) && !/\.(mp3|m4a|aac|ogg|oga|wav|opus)$/i.test(f.name)) { toast('Choose an audio file.'); return; }
      if (f.size > 6 * 1024 * 1024) { toast('That audio is over 6 MB. Pick a shorter clip.'); return; }
      saavn = null; localAudio = f; musicInfo = { kind: 'audio', url: null }; musicTitle = f.name.replace(/\.[^.]+$/, '').slice(0, 60); q('#vnsMusic').value = '';
      setPrev('♪ <b>' + esc(musicTitle) + '</b> · from this device · ' + Math.max(1, Math.round(f.size / 1024)) + ' KB');
    });
    let tm = 0; q('#vnsMusic').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(onMusic, 280); });

    sheet.addEventListener('click', async e => {
      if (e.target === sheet || e.target.closest('[data-x]')) return close();
      if (e.target.closest('[data-e]')) { close(); editThenCompose(o.original, saavn); return; }
      if (e.target.closest('[data-noaudio]')) { saavn = null; musicInfo = null; musicTitle = ''; setPrev(''); return; }
      if (e.target.closest('[data-clip]')) {
        if (!saavn || !window.VNSongShare || !VNSongShare.clipPicker) return;
        const r = await VNSongShare.clipPicker(saavn.track, saavn.clip); if (r === false) return;
        saavn.clip = r; showSaavn(); return;
      }
      if (e.target.closest('[data-pick]')) { q('#vnsAudioFile').click(); return; }
      const pb = e.target.closest('[data-paste]');
      if (pb) {
        try { const t = await navigator.clipboard.readText(); const inp = q('#' + pb.dataset.paste); inp.value = (t || '').trim(); inp.dispatchEvent(new Event('input')); }
        catch (_) { toast('Paste with a long-press in the box.'); }
        return;
      }
      if (e.target.closest('#vnsPost')) await post();
    });

    async function post() {
      const btn = q('#vnsPost'); if (btn.disabled) return;
      await onMusic();
      if (q('#vnsMusic').value.trim() && !musicInfo) { toast('Fix the music link or clear it.'); return; }
      if (!navigator.onLine) { toast('You’re offline.'); return; }
      let saavnUrl = '';
      if (saavn) {   /* a fresh stream link, so the story still plays later; the clip is the #t=start,end fragment */
        btn.disabled = true; btn.textContent = 'Getting the song…';
        try { const r = window.VNSaavn && saavn.track.sid ? await VNSaavn.resolve(saavn.track.sid) : null; saavnUrl = (r && r.url) || saavn.track.url || ''; } catch (_) { saavnUrl = saavn.track.url || ''; }
        if (saavnUrl && saavn.clip) saavnUrl += '#t=' + Math.round(saavn.clip.s) + ',' + Math.round(saavn.clip.e);
        btn.disabled = false; btn.textContent = 'Share story';
        if (!/^https:\/\//i.test(saavnUrl) || saavnUrl.length > 590) { toast('That song can’t be added right now. Pick it again or remove it.'); return; }
        musicInfo = { kind: 'audio', url: saavnUrl }; musicTitle = saavnLabel();
      }
      btn.disabled = true; btn.textContent = 'Uploading…';
      const reset = () => { btn.disabled = false; btn.textContent = 'Share story'; };
      const path = 'stories/' + p.id + '/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.jpg';
      try {
        const up = await c.storage.from(BUCKET).upload(path, o.blob, { contentType: 'image/jpeg', cacheControl: '86400', upsert: false });
        if (up.error) { toast(storageError(up.error)); reset(); return; }
        const pub = c.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
        if (localAudio) {
          const ext = (/\.(mp3|m4a|aac|ogg|oga|wav|opus)$/i.exec(localAudio.name) || [, 'mp3'])[1].toLowerCase();
          const apath = 'stories/' + p.id + '/' + Date.now() + '_a' + Math.random().toString(36).slice(2, 6) + '.' + ext;
          const ua = await c.storage.from(BUCKET).upload(apath, localAudio, { contentType: localAudio.type || 'audio/mpeg', cacheControl: '86400', upsert: false });
          if (ua.error) { try { await c.storage.from(BUCKET).remove([path]); } catch (_) {} toast(storageError(ua.error)); reset(); return; }
          musicInfo = { kind: 'audio', url: c.storage.from(BUCKET).getPublicUrl(apath).data.publicUrl };
        }
        const row = { user_id: p.id, media_type: 'photo', media_url: pub, link_kind: 'image', caption: q('#vnsCap').value.trim().slice(0, 140) || null,
          music_url: musicInfo ? musicInfo.url : null, music_title: musicInfo && musicTitle ? musicTitle.slice(0, 150) : null, bg_style: 'g1' };
        const { error } = await c.from('stories').insert(row);
        if (error) { try { await c.storage.from(BUCKET).remove([path]); } catch (_) {} toast(explainError(error)); reset(); return; }
        URL.revokeObjectURL(url); closeSheet(); toast('Story shared for 24 hours.'); load(true);
      } catch (err) { toast(explainError(err)); reset(); }
    }
  }
  function storageError(e) {
    const t = ((e && (e.statusCode || '')) + ' ' + (e && e.message || '')).toLowerCase();
    if (/bucket|not found|404/.test(t)) return 'Create the “vnmessenger” Storage bucket in Supabase (run 004_access_storage_realtime_freetier.sql).';
    if (/policy|permission|403|401|unauthorized|row-level/.test(t)) return 'Supabase refused the upload. Run 004_access_storage_realtime_freetier.sql so the app may use Storage.';
    if (/size|too large|413/.test(t)) return 'That photo is too large to upload.';
    return navigator.onLine ? 'The photo could not be uploaded. Try again.' : 'You’re offline.';
  }


  /* ---------- v90: a song from the Music tab as a story ---------- */
  async function composeSong(tr) {
    if (!tr) return;
    const yt = tr.k === 'y' && /^[\w-]{11}$/.test(tr.id || '');
    if (!yt && !(tr.sid || /^https:\/\//i.test(tr.url || ''))) { toast('Only online songs (JioSaavn or YouTube) can go in a story.'); return; }
    const ctx = canPost(); if (!ctx) return;
    const { p, c } = ctx;
    closeSheet();
    const cover = /^https:\/\//i.test(tr.cover || '') ? tr.cover : '';
    const title = String(tr.title || 'Song').slice(0, 90), who = String(tr.artist || '').slice(0, 60);
    const sheet = document.createElement('div'); sheet.className = 'vst-sheet'; sheet.id = 'vnsSheet';
    sheet.innerHTML = '<div class="vst-card" role="dialog" aria-label="Add song to your story"><div class="vst-handle"></div><div class="vst-ct">Song for your story</div>' +
      '<div class="vst-pv vst-songpv">' + (cover ? '<img alt="" referrerpolicy="no-referrer" src="' + esc(cover) + '">' : '<div class="vst-songnc">♪</div>') + '</div>' +
      '<div class="vst-prev" id="vnsPrevS"><b>' + esc(title) + '</b>' + (who ? ' · ' + esc(who) : '') + '</div>' +
      '<button type="button" class="vst-audiopick" id="vnsClip">✂ Clip: whole song</button>' +
      '<label>Caption <small>(optional)</small></label><input type="text" id="vnsCap" maxlength="140" placeholder="Say something…">' +
      '<p class="vst-note">Only the song link and cover are saved. The story disappears after 24 hours.</p>' +
      '<div class="vst-actions"><button type="button" class="vst-ghost" data-x="1">Cancel</button><button type="button" class="vst-go" id="vnsPost">Share story</button></div></div>';
    document.body.appendChild(sheet);
    requestAnimationFrame(() => sheet.classList.add('show'));
    const q = s => sheet.querySelector(s);
    let clip = null;
    sheet.addEventListener('click', async e => {
      if (e.target === sheet || e.target.closest('[data-x]')) return closeSheet();
      if (e.target.closest('#vnsClip')) {
        if (!window.VNSongShare || !VNSongShare.clipPicker) return;
        const r = await VNSongShare.clipPicker(tr, clip); if (r === false) return;
        clip = r; q('#vnsClip').textContent = clip ? '✂ Clip: ' + VNSongShare.fmtClip(clip.s) + ' – ' + VNSongShare.fmtClip(clip.e) : '✂ Clip: whole song';
        q('.vst-note').textContent = clip ? 'Only that part of the song plays in your story. Only the song link and cover are saved; it disappears after 24 hours.' : 'Only the song link and cover are saved. The story disappears after 24 hours.';
        return;
      }
      if (!e.target.closest('#vnsPost')) return;
      const btn = q('#vnsPost'); if (btn.disabled) return;
      if (!navigator.onLine) { toast('You’re offline.'); return; }
      btn.disabled = true; btn.textContent = 'Sharing…';
      const reset = () => { btn.disabled = false; btn.textContent = 'Share story'; };
      const frag = clip ? '#t=' + Math.round(clip.s) + ',' + Math.round(clip.e) : '';
      const caption = q('#vnsCap').value.trim().slice(0, 140) || null;
      const label = (title + (who ? ' · ' + who : '')).slice(0, 150);
      try {
        let row;
        if (yt) row = { user_id: p.id, bg_style: 'g1', media_type: 'link', link_url: 'https://youtu.be/' + tr.id + (clip ? '?t=' + Math.round(clip.s) : '') + frag, link_kind: 'youtube', link_title: label, caption };
        else {
          let url = /^https:\/\//i.test(tr.url || '') ? tr.url : '';
          if (window.VNSaavn && tr.sid) { try { const r = await VNSaavn.resolve(tr.sid); if (r && r.url) url = r.url; } catch (_) {} }   // a fresh stream link, so the story still plays later
          url += frag;
          if (!/^https:\/\//i.test(url) || url.length > 590) { toast('That song can’t be added right now. Try again.'); reset(); return; }
          row = cover
            ? { user_id: p.id, bg_style: 'g1', media_type: 'photo', media_url: cover, link_kind: 'image', music_url: url, music_title: label, caption }
            : { user_id: p.id, bg_style: 'g1', media_type: 'link', link_url: url, link_kind: 'audio', link_title: label, caption };
        }
        const { error } = await c.from('stories').insert(row);
        if (error) { toast(explainError(error)); reset(); return; }
        closeSheet(); toast('Song added to your story for 24 hours.'); load(true);
      } catch (err) { toast(explainError(err)); reset(); }
    });
  }

  /* ---------- link / reel story ---------- */
  function composeLink(opts) {
    opts = opts || {};
    const ctx = canPost(); if (!ctx) return;
    const { p, c } = ctx;
    closeSheet();
    const sheet = document.createElement('div'); sheet.className = 'vst-sheet'; sheet.id = 'vnsSheet';
    sheet.innerHTML = '<div class="vst-card" role="dialog" aria-label="Story from a link"><div class="vst-handle"></div><div class="vst-ct">Story from a link</div>' +
      '<label>Paste a link</label><div class="vst-line"><input type="url" inputmode="url" autocomplete="off" id="vnsLink" placeholder="YouTube, Instagram, Spotify, any page…" value="' + esc(opts.link || '') + '"><button type="button" class="vst-mini" data-paste="vnsLink">Paste</button></div>' +
      '<div class="vst-prev" id="vnsPrevL"></div>' +
      '<label>Caption <small>(optional)</small></label><input type="text" id="vnsCap" maxlength="140" placeholder="Say something…" value="' + esc(opts.title && opts.link ? opts.title.slice(0, 140) : '') + '">' +
      '<p class="vst-note">Only the link is saved. The story disappears after 24 hours.</p>' +
      '<div class="vst-actions"><button type="button" class="vst-ghost" data-x="1">Cancel</button><button type="button" class="vst-go" id="vnsPost">Share story</button></div></div>';
    document.body.appendChild(sheet);
    requestAnimationFrame(() => sheet.classList.add('show'));
    const q = s => sheet.querySelector(s);
    let linkInfo = null, titleOf = opts.title || '';
    const setPrev = (html, bad) => { const el = q('#vnsPrevL'); el.innerHTML = html; el.classList.toggle('bad', !!bad); };
    async function onLink() {
      const v = q('#vnsLink').value.trim();
      if (!v) { linkInfo = null; setPrev(''); return; }
      linkInfo = parseLink(v);
      if (!linkInfo) { setPrev('That doesn’t look like a web link (it must start with https://).', true); return; }
      setPrev('<b>' + esc(KIND_LABEL[linkInfo.kind]) + '</b>' + (opts.title && v === opts.link ? ' · ' + esc(opts.title.slice(0, 80)) : ''));
      if (linkInfo.kind === 'youtube') { const mine = linkInfo; const t = opts.title && v === opts.link ? opts.title : await lookupTitle(linkInfo); if (mine === linkInfo && t) { titleOf = t; setPrev('<b>' + esc(KIND_LABEL[linkInfo.kind]) + '</b> · ' + esc(t.slice(0, 80))); } }
    }
    let tm = 0; q('#vnsLink').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(onLink, 280); });
    if (opts.link) onLink();
    sheet.addEventListener('click', async e => {
      if (e.target === sheet || e.target.closest('[data-x]')) return closeSheet();
      const pb = e.target.closest('[data-paste]');
      if (pb) {
        try { const t = await navigator.clipboard.readText(); const inp = q('#' + pb.dataset.paste); inp.value = (t || '').trim(); inp.dispatchEvent(new Event('input')); }
        catch (_) { toast('Paste with a long-press in the box.'); }
        return;
      }
      if (e.target.closest('#vnsPost')) await post();
    });
    async function post() {
      const btn = q('#vnsPost'); if (btn.disabled) return;
      await onLink();
      if (!linkInfo) { toast('Paste a link first.'); return; }
      const caption = q('#vnsCap').value.trim().slice(0, 140);
      const row = { user_id: p.id, bg_style: 'g1', media_type: opts.kind === 'reel' || linkInfo.kind === 'instagram' || linkInfo.short ? 'reel' : 'link', link_url: linkInfo.url, link_kind: linkInfo.kind, link_title: (titleOf || '').slice(0, 150) || null, caption: caption || null };
      btn.disabled = true; btn.textContent = 'Sharing…';
      try {
        const { error } = await c.from('stories').insert(row);
        if (error) { toast(explainError(error)); btn.disabled = false; btn.textContent = 'Share story'; return; }
        closeSheet(); toast('Story shared for 24 hours.'); load(true);
      } catch (err) { toast(explainError(err)); btn.disabled = false; btn.textContent = 'Share story'; }
    }
  }
  function closeSheet() { const s = $('vnsSheet'); if (s) { s.id = ''; s.classList.remove('show'); setTimeout(() => s.remove(), 180); } }

  /* =========================================================
     viewer
  ========================================================= */
  let V = null;           // { el, group, i, raf, t0, dur, paused, holdAt, yt, music, nodes… }
  function stopMedia() {
    if (!V) return;
    cancelAnimationFrame(V.raf); V.raf = 0;
    if (V.yt) { try { V.yt.destroy(); } catch (_) {} V.yt = null; }
    if (V.music) { try { V.music.destroy ? V.music.destroy() : (V.music.pause(), V.music.src = ''); } catch (_) {} V.music = null; }
    if (V.media) { try { V.media.pause(); V.media.removeAttribute('src'); V.media.load(); } catch (_) {} V.media = null; }
    V.stage.innerHTML = ''; V.audioBox.innerHTML = ''; V.audioBox.className = 'vst-audio'; V.chip.hidden = true; V.chip.dataset.on = '';
  }
  function closeViewer() {
    if (!V) return;
    stopMedia(); document.removeEventListener('keydown', onViewerKey, true);
    V.el.remove(); document.documentElement.classList.remove('vst-open'); V = null;
    renderRow();
  }
  function onViewerKey(e) {
    if (!V) return;
    if (e.key === 'Escape') { e.preventDefault(); closeViewer(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  }
  function openViewer(group, at) {
    closeViewer();
    const p = meProfile();
    const startAt = typeof at === 'number' ? at : Math.max(0, group.list.findIndex(s => !st.seen.has(s.id)));
    const el = document.createElement('div'); el.className = 'vst-viewer'; el.id = 'vnsViewer';
    el.innerHTML = '<div class="vst-bars"></div>' +
      '<div class="vst-top"><span class="vst-tav"></span><div class="vst-who"><b></b><small></small></div><span class="vst-grow"></span>' +
        '<button type="button" class="vst-ib" data-v="menu" aria-label="More" hidden>⋯</button><button type="button" class="vst-ib" data-v="close" aria-label="Close">✕</button></div>' +
      '<div class="vst-stage"></div>' +
      '<div class="vst-zone vst-zl" data-v="prev"></div><div class="vst-zone vst-zr" data-v="next"></div>' +
      '<div class="vst-chip" hidden><button type="button" data-v="mus"><i class="vst-eq" aria-hidden="true"><u></u><u></u><u></u></i><span></span></button></div>' +
      '<div class="vst-cap"></div>' +
      '<div class="vst-bot"><button type="button" class="vst-heart" data-v="like" aria-label="Like"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.9 5 6.2 5c2 0 3.5 1.1 4.3 2.4h3C14.3 6.1 15.8 5 17.8 5c3.3 0 5.3 3.4 3.8 6.8C19.5 16.4 12 21 12 21z"/></svg></button><button type="button" class="vst-open" data-v="open" hidden>Open link</button></div>' +
      '<div class="vst-audio" aria-hidden="true"></div>';
    document.body.appendChild(el); document.documentElement.classList.add('vst-open');
    V = { el, group, i: startAt, raf: 0, t0: 0, dur: PHOTO_MS, paused: false, holdAt: 0, yt: null, music: null, media: null, held: false,
      stage: el.querySelector('.vst-stage'), audioBox: el.querySelector('.vst-audio'), chip: el.querySelector('.vst-chip'), mine: !!(p && group.uid === p.id) };
    const bars = el.querySelector('.vst-bars'); bars.innerHTML = group.list.map(() => '<i><b></b></i>').join('');
    el.querySelector('[data-v="menu"]').hidden = !V.mine;
    const pr = st.profiles[group.uid];
    el.querySelector('.vst-tav').innerHTML = avatarHtml(pr);
    el.querySelector('.vst-who b').textContent = V.mine ? 'Your story' : nameOf(pr);
    el.addEventListener('click', onViewerClick);
    el.addEventListener('animationend', function () { el.style.animation = 'none'; }, { once: true });   /* v103: the open animation's fill-mode kept overriding the drag transform */
    bindGestures(el);
    document.addEventListener('keydown', onViewerKey, true);
    show(V.i);
  }
  /* v103: touch gestures. Quick tap on a side = previous/next (with a flash). Press and hold (200 ms) = pause and hide the bars,
     and letting go does NOT also count as a tap. Drag down = the story shrinks and follows the finger, release to close.
     Drag sideways = slide to the previous/next person. Everything springs back when the gesture is not finished. */
  function bindGestures(el) {
    let g = null;
    const reduce = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
    const spring = () => { el.style.transition = reduce() ? 'none' : 'transform .26s cubic-bezier(.2,.9,.3,1.15), opacity .2s ease, border-radius .2s'; el.style.transform = ''; el.style.opacity = ''; el.style.borderRadius = ''; setTimeout(() => { el.style.transition = ''; }, 300); };
    const move = e => {
      if (!g || e.pointerId !== g.id || !V) return;
      g.dx = e.clientX - g.x; g.dy = e.clientY - g.y;
      if (!g.mode) {
        if (Math.abs(g.dx) < 10 && Math.abs(g.dy) < 10) return;
        g.mode = Math.abs(g.dy) > Math.abs(g.dx) ? (g.dy > 0 ? 'down' : 'none') : 'side';
        clearTimeout(g.timer); el.classList.remove('vst-holding'); el.classList.add('vst-drag'); hold(true);
        if (g.mode !== 'none') el.style.transition = 'none';
      }
      if (g.mode === 'down') { const d = Math.max(0, g.dy); el.style.transform = 'translateY(' + d + 'px) scale(' + (1 - Math.min(.2, d / 1600)).toFixed(3) + ')'; el.style.opacity = String(1 - Math.min(.65, d / 560)); el.style.borderRadius = Math.min(32, d / 5) + 'px'; }
      else if (g.mode === 'side') { el.style.transform = 'translateX(' + (g.dx * .9).toFixed(1) + 'px) rotate(' + (g.dx / 70).toFixed(2) + 'deg)'; el.style.opacity = String(1 - Math.min(.5, Math.abs(g.dx) / 520)); }
    };
    const up = e => {
      if (!g || e.pointerId !== g.id) return;
      document.removeEventListener('pointermove', move, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true);
      const G = g; g = null; clearTimeout(G.timer);
      if (!V || V.el !== el) return;
      el.classList.remove('vst-holding', 'vst-drag');
      if (G.held || G.mode) { V.noClick = true; setTimeout(() => { if (V) V.noClick = false; }, 400); }
      const fast = performance.now() - G.t < 260, v = V, ok = e.type === 'pointerup';
      if (ok && G.mode === 'down' && (G.dy > 120 || (G.dy > 50 && fast))) {
        el.style.transition = reduce() ? 'none' : 'transform .22s ease-in, opacity .22s ease-in'; el.style.transform = 'translateY(100%) scale(.82)'; el.style.opacity = '0';
        setTimeout(() => { if (V === v) closeViewer(); }, reduce() ? 0 : 220); return;
      }
      if (ok && G.mode === 'side' && (Math.abs(G.dx) > 80 || (Math.abs(G.dx) > 40 && fast))) {
        const idx = st.groups.indexOf(v.group), target = st.groups[idx + (G.dx < 0 ? 1 : -1)];
        if (target) {
          el.style.transition = reduce() ? 'none' : 'transform .2s ease-in, opacity .2s ease-in'; el.style.transform = 'translateX(' + (G.dx < 0 ? '-110%' : '110%') + ')'; el.style.opacity = '0';
          setTimeout(() => { if (V === v) openViewer(target); }, reduce() ? 0 : 200); return;
        }
      }
      if (G.mode) spring();
      hold(false);
    };
    el.addEventListener('pointerdown', e => {
      if (!V || g || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (e.target.closest('button,a,input,textarea,.vst-bot,.vst-chip')) return;
      const pz = e.target.closest && e.target.closest('.vst-zone'); if (pz) { pz.classList.add('press'); const rel = () => { pz.classList.remove('press'); document.removeEventListener('pointerup', rel, true); document.removeEventListener('pointercancel', rel, true); }; document.addEventListener('pointerup', rel, true); document.addEventListener('pointercancel', rel, true); }
      g = { x: e.clientX, y: e.clientY, dx: 0, dy: 0, t: performance.now(), mode: '', held: false, id: e.pointerId };
      g.timer = setTimeout(() => { if (g && !g.mode) { g.held = true; hold(true); el.classList.add('vst-holding'); } }, 200);
      document.addEventListener('pointermove', move, true); document.addEventListener('pointerup', up, true); document.addEventListener('pointercancel', up, true);
    });
  }
  function hold(on) {
    if (!V || V.held === on) return;
    V.held = on;
    if (on) V.holdAt = performance.now(); else if (V.holdAt) { V.t0 += performance.now() - V.holdAt; V.holdAt = 0; }
    if (V.media) { try { on ? V.media.pause() : V.media.play(); } catch (_) {} }
    if (V.yt && V.yt.getPlayerState) { try { on ? V.yt.pauseVideo() : V.yt.playVideo(); } catch (_) {} }
    if (V.music && V.chip.dataset.on === '1') { try { V.music.getPlayerState ? (on ? V.music.pauseVideo() : V.music.playVideo()) : (on ? V.music.pause() : V.music.play()); } catch (_) {} }
  }
  /* v107: tap feedback that does not depend on CSS animations. Phones with "reduce motion" / low power switch every CSS animation off,
     which is why the tap flash and the heart pop vanished. These use the Web Animations API (not touched by those rules): a soft ripple
     where you tapped (opacity only when motion is reduced) and a quick press-pop on buttons. */
  function tapFx(e, zone) {
    try {
      if (!V || !V.el || !zone.animate) return;
      const vr = V.el.getBoundingClientRect(), x = (e && e.clientX ? e.clientX : zone.getBoundingClientRect().left + zone.offsetWidth / 2) - vr.left, y = (e && e.clientY ? e.clientY : vr.height / 2) - vr.top;
      const dot = document.createElement('i'); dot.className = 'vst-rip'; dot.style.left = x + 'px'; dot.style.top = y + 'px'; V.el.appendChild(dot);
      const calm = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('vn30-reduce-motion'); } catch (_) { return false; } })();
      const a = dot.animate(calm ? [{ opacity: .55 }, { opacity: 0 }] : [{ opacity: .6, transform: 'translate(-50%,-50%) scale(.15)' }, { opacity: 0, transform: 'translate(-50%,-50%) scale(1.15)' }], { duration: calm ? 240 : 460, easing: 'ease-out' });
      a.onfinish = a.oncancel = () => dot.remove();
      setTimeout(() => dot.remove(), 700);
      zone.animate([{ opacity: .55 }, { opacity: 1 }], { duration: 1 });   // keeps the zone repainted on low-end phones
    } catch (_) {}
  }
  function popFx(b) {
    try { if (b && b.animate) b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: .4 }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' }); } catch (_) {}
  }
  function onViewerClick(e) {
    const t = e.target.closest('[data-v]'); if (!t || !V) return;
    if (V.noClick) return;                       /* v103: letting go after a hold or a swipe is not a tap */
    if (t.classList.contains('vst-zone')) { t.classList.remove('tap'); void t.offsetWidth; t.classList.add('tap'); tapFx(e, t); }
    else if (t.classList.contains('vst-heart') || t.classList.contains('vst-ib') || t.classList.contains('vst-open')) popFx(t);
    const a = t.dataset.v;
    if (a === 'close') closeViewer();
    else if (a === 'next') step(1);
    else if (a === 'prev') step(-1);
    else if (a === 'like') like();
    else if (a === 'open') { const s = V.group.list[V.i]; const u = safeU(s.link_url) || safeU(s.media_url); if (u) try { window.open(u, '_blank', 'noopener'); } catch (_) {} }
    else if (a === 'mus') toggleMusic();
    else if (a === 'menu') ownMenu();
  }
  function step(d) {
    if (!V) return;
    const n = V.i + d;
    if (n < 0) { show(0); return; }
    if (n >= V.group.list.length) {
      /* move on to the next person with unseen stories, else close */
      const idx = st.groups.indexOf(V.group), next = st.groups.slice(idx + 1).find(g => g.unseen);
      if (next) openViewer(next); else closeViewer();
      return;
    }
    show(n);
  }

  function setBars(i, frac) {
    if (!V) return;
    const bs = V.el.querySelectorAll('.vst-bars b');
    bs.forEach((b, k) => { b.style.transform = 'scaleX(' + (k < i ? 1 : k === i ? Math.max(0, Math.min(1, frac)) : 0) + ')'; });
  }
  function runTimer(ms) {
    V.dur = ms; V.t0 = performance.now(); V.holdAt = V.held ? performance.now() : 0;
    const mine = V.i;
    const tick = () => {
      if (!V || V.i !== mine) return;
      if (V.dur > 0 && !V.held && !V.paused) {
        const f = (performance.now() - V.t0) / V.dur; setBars(mine, f);
        if (f >= 1) { step(1); return; }
      }
      V.raf = requestAnimationFrame(tick);
    };
    V.raf = requestAnimationFrame(tick);
  }
  /* progress that follows a player's own clock (video / audio / YouTube) */
  function followClock(getPair, capMs) {
    const mine = V.i, t0 = performance.now();
    const tick = () => {
      if (!V || V.i !== mine) return;
      try {
        const [t, d] = getPair();
        if (d > 0) setBars(mine, t / d);
        if (performance.now() - t0 > capMs) { step(1); return; }
      } catch (_) {}
      V.raf = requestAnimationFrame(tick);
    };
    V.raf = requestAnimationFrame(tick);
  }

  async function show(i) {
    stopMedia();
    if (V.stage) { V.stage.classList.remove('vst-in'); void V.stage.offsetWidth; V.stage.classList.add('vst-in'); }
    V.i = i; V.held = false; V.paused = false;
    const s = V.group.list[i];
    setBars(i, 0);
    V.el.querySelector('.vst-who small').textContent = ago(s.created_at);
    V.el.querySelector('.vst-cap').textContent = s.caption || '';
    V.el.querySelector('.vst-cap').hidden = !s.caption;
    V.el.querySelector('.vst-heart').classList.toggle('on', st.liked.has(s.id));
    V.el.querySelector('.vst-heart').hidden = V.mine;
    const url = safeU(s.link_url) || safeU(s.media_url);
    V.el.querySelector('.vst-open').hidden = !url;
    markSeen(s);
    const mine = i;
    const alive = () => V && V.i === mine;

    if (s.media_type === 'photo' || s.link_kind === 'image') {
      const src = safeU(s.media_url) || safeU(s.link_url);
      const bg = document.createElement('div'); bg.className = 'vst-bgb'; bg.style.backgroundImage = 'url(' + JSON.stringify(String(src)) + ')'; if (window.VNMedia && VNMedia.bg) VNMedia.bg(bg, src);
      const img = document.createElement('img'); img.className = 'vst-photo'; img.alt = ''; img.referrerPolicy = 'no-referrer'; img.decoding = 'async'; img.src = src;
      img.onerror = () => { if (alive()) V.stage.innerHTML = '<div class="vst-msg">This picture can’t be loaded.<br><small>The photo may have expired.</small></div>'; };
      V.stage.append(bg, img);
      if (s.music_url) startMusic(s, alive);
      runTimer(s.music_url ? 12000 : PHOTO_MS);
      preloadNext();
      return;
    }
    const info = parseLink(s.link_url);
    if (!info) { V.stage.innerHTML = '<div class="vst-msg">This link can’t be shown.</div>'; runTimer(PAGE_MS); return; }

    if (info.kind === 'youtube') {
      try { await ensureYT(); } catch (_) { if (alive()) { webCard(info, s); runTimer(PAGE_MS); } return; }
      if (!alive()) return;
      const frame = ytFrame(info.id, Object.assign({ controls: '1', fs: '1' }, info.start ? { start: String(info.start) } : {}, info.clip ? { end: String(Math.ceil(info.clip.e)) } : {}));
      V.stage.appendChild(frame);
      try {
        V.yt = new YT.Player(frame, { events: {
          onReady: e => { if (!alive()) return; try { e.target.unMute(); e.target.setVolume(100); e.target.setPlaybackQuality('hd1080'); e.target.playVideo(); } catch (_) {} },
          onStateChange: e => { if (!alive() || !window.YT) return; if (e.data === YT.PlayerState.ENDED) step(1); },
          onError: () => { if (!alive()) return; stopYtOnly(); webCard(info, s); runTimer(PAGE_MS); }
        } });
      } catch (_) { webCard(info, s); runTimer(PAGE_MS); return; }
      V.dur = 0;
      followClock(() => { const y = V.yt; return y && y.getCurrentTime ? [y.getCurrentTime(), y.getDuration() || 0] : [0, 0]; }, 180000);
      return;
    }
    if (info.kind === 'video' || info.kind === 'audio') {
      const m = document.createElement(info.kind === 'video' ? 'video' : 'audio');
      m.className = 'vst-media'; m.controls = true; m.playsInline = true; m.autoplay = true; m.src = info.url; m.preload = 'auto';
      if (info.clip) {   /* v97: a song clip plays only that part, then the story moves on */
        m.addEventListener('loadedmetadata', () => { try { m.currentTime = info.clip.s; } catch (_) {} }, { once: true });
        m.addEventListener('timeupdate', () => { if (alive() && m.currentTime >= info.clip.e) { try { m.pause(); } catch (_) {} step(1); } });
      }
      if (info.kind === 'audio') V.stage.innerHTML = '<div class="vst-audiocard"><div class="vst-disc">♪</div></div>';
      V.stage.appendChild(m); V.media = m;
      m.addEventListener('ended', () => { if (alive()) step(1); });
      m.addEventListener('error', () => { if (alive()) { V.stage.innerHTML = '<div class="vst-msg">This file can’t be played here.<br><small>Use “Open link”.</small></div>'; runTimer(PAGE_MS); } });
      m.play().catch(() => { try { m.muted = true; m.play(); toast('Tap the video to turn sound on.'); } catch (_) {} });
      followClock(() => info.clip ? [Math.max(0, (m.currentTime || 0) - info.clip.s), info.clip.e - info.clip.s] : [m.currentTime || 0, m.duration || 0], 180000);
      return;
    }
    if (info.kind === 'instagram') {
      V.stage.innerHTML = '<iframe class="vst-frame" title="Instagram" src="https://www.instagram.com/' + (info.type === 'p' ? 'p' : 'reel') + '/' + encodeURIComponent(info.code) + '/embed/" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen scrolling="no" referrerpolicy="strict-origin-when-cross-origin"></iframe>';
      V.dur = 0; setBars(i, 1); return;                    // embedded players can’t tell us when they end: tap right to move on
    }
    if (info.kind === 'spotify') {
      V.stage.innerHTML = '<iframe class="vst-frame vst-spot" title="Spotify" src="https://open.spotify.com/embed/' + info.type + '/' + encodeURIComponent(info.id) + '" allow="autoplay; encrypted-media; clipboard-write" loading="lazy"></iframe>';
      V.dur = 0; setBars(i, 1); return;
    }
    webCard(info, s); runTimer(PAGE_MS);
  }
  /* the next photo is fetched while this one is on screen, so tapping forward is instant */
  function preloadNext() {
    if (!V) return;
    const n = V.group.list[V.i + 1]; if (!n) return;
    try { if ((window.VN80 && VN80.lowData()) || (window.VN && VN.net && VN.net.weak())) return; } catch (_) {}   /* v81: low-data / weak connection: fetch it only when tapped */
    if (n.media_type === 'photo' || n.link_kind === 'image') { try { const im = new Image(); im.decoding = 'async'; im.src = n.media_url || n.link_url; } catch (_) {} }
  }
  function stopYtOnly() { if (V && V.yt) { try { V.yt.destroy(); } catch (_) {} V.yt = null; } cancelAnimationFrame(V.raf); }
  function webCard(info, s) {
    V.stage.innerHTML = '<div class="vst-web"><div class="vst-globe">🔗</div><b>' + esc((s.link_title || info.host || info.kind)) + '</b><small>' + esc((info.host || new URL(info.url).hostname)) + '</small><a href="' + esc(info.url) + '" target="_blank" rel="noopener noreferrer">Open link</a></div>';
  }

  /* ---------- music behind a photo ---------- */
  async function startMusic(s, alive) {
    const info = parseLink(s.music_url); if (!info) return;
    V.chip.hidden = false; V.chip.querySelector('span').textContent = (s.music_title || KIND_LABEL[info.kind] || 'Music').slice(0, 40); V.chip.dataset.on = '1';
    if (info.kind === 'audio') {
      const a = new Audio(info.url); a.loop = !info.clip; V.music = a;
      if (info.clip) {   /* v97: loop only the chosen clip */
        a.addEventListener('loadedmetadata', () => { try { a.currentTime = info.clip.s; } catch (_) {} }, { once: true });
        a.addEventListener('timeupdate', () => { if (a.currentTime >= info.clip.e) { try { a.currentTime = info.clip.s; } catch (_) {} } });
      }
      a.play().catch(() => { V.chip.dataset.on = ''; toast('Tap ♪ to play the music.'); }); return;
    }
    if (info.kind === 'spotify') {
      V.audioBox.className = 'vst-audio vst-audio-spot';
      V.audioBox.innerHTML = '<iframe title="Spotify" src="https://open.spotify.com/embed/' + info.type + '/' + encodeURIComponent(info.id) + '" allow="autoplay; encrypted-media" loading="lazy" height="80"></iframe>';
      V.chip.hidden = true; return;
    }
    if (info.kind === 'youtube') {
      try { await ensureYT(); } catch (_) { return; }
      if (!alive()) return;
      const frame = ytFrame(info.id, Object.assign({ controls: '1', loop: '1', playlist: info.id }, info.start ? { start: String(info.start) } : {}, info.clip ? { end: String(Math.ceil(info.clip.e)) } : {}));
      V.audioBox.className = 'vst-audio'; V.audioBox.appendChild(frame);
      let playing = false;
      /* If the browser keeps the sound back, the small player slides on screen so one tap on ITS play button starts it */
      const fb = setTimeout(() => { if (alive() && !playing) { V.audioBox.classList.add('vst-audio-show'); V.chip.dataset.on = ''; toast('Tap play on the little player to hear the music.'); } }, 2600);
      try {
        V.music = new YT.Player(frame, { events: {
          onReady: e => { if (!alive()) return; try { e.target.unMute(); e.target.setVolume(100); e.target.playVideo(); } catch (_) {} },
          onStateChange: e => {
            if (!alive() || !window.YT) return;
            if (e.data === YT.PlayerState.PLAYING) {
              try { if (e.target.isMuted()) { e.target.unMute(); e.target.setVolume(100); } } catch (_) {}
              /* playing but still muted = the browser kept the sound back: show the small player for one tap on it */
              setTimeout(() => {
                if (!alive()) return;
                let muted = false; try { muted = e.target.isMuted(); } catch (_) {}
                if (muted) { playing = false; V.audioBox.classList.add('vst-audio-show'); V.chip.dataset.on = ''; toast('Tap the little player to hear the music.'); }
                else { playing = true; clearTimeout(fb); V.audioBox.classList.remove('vst-audio-show'); V.chip.dataset.on = '1'; }
              }, 500);
            }
            if (e.data === YT.PlayerState.ENDED) { try { e.target.seekTo(info.start || 0, true); e.target.playVideo(); } catch (_) {} }
          },
          onError: () => { clearTimeout(fb); if (alive()) { V.chip.hidden = true; V.audioBox.classList.remove('vst-audio-show'); toast('The music link can’t be played.'); } }
        } });
      } catch (_) { clearTimeout(fb); }
    }
  }
  function toggleMusic() {
    if (!V || !V.music) return;
    const m = V.music, on = V.chip.dataset.on === '1';
    try {
      if (m.getPlayerState) {
        if (on) m.pauseVideo(); else { m.unMute(); m.setVolume(100); m.playVideo(); if (!V.audioBox.classList.contains('vst-audio-spot')) V.audioBox.classList.add('vst-audio-show'); }
      } else { on ? m.pause() : m.play(); }
      V.chip.dataset.on = on ? '' : '1';
      if (on) V.audioBox.classList.remove('vst-audio-show');
    } catch (_) {}
  }

  /* ---------- views, likes, own-story menu ---------- */
  async function markSeen(s) {
    const c = client(), p = meProfile();
    if (!c || !p || s.user_id === p.id || st.seen.has(s.id)) return;
    st.seen.add(s.id);
    try { await c.from('story_views').upsert({ story_id: s.id, viewer_id: p.id }, { onConflict: 'story_id,viewer_id', ignoreDuplicates: true }); } catch (_) {}
    st.groups.forEach(g => { g.unseen = g.list.some(x => !st.seen.has(x.id)); });
  }
  async function like() {
    if (!V) return;
    const c = client(), p = meProfile(); if (!c || !p) return;
    const s = V.group.list[V.i], on = !st.liked.has(s.id);
    on ? st.liked.add(s.id) : st.liked.delete(s.id);
    V.el.querySelector('.vst-heart').classList.toggle('on', on); popFx(V.el.querySelector('.vst-heart'));
    try { await c.from('story_views').upsert({ story_id: s.id, viewer_id: p.id, liked: on }, { onConflict: 'story_id,viewer_id' }); } catch (_) {}
  }
  async function ownMenu() {
    if (!V || !V.mine) return;
    const s = V.group.list[V.i], c = client(); if (!c) return;
    V.paused = true;
    let seen = 0, likes = 0;
    try { const { data } = await c.from('story_views').select('liked').eq('story_id', s.id); seen = (data || []).length; likes = (data || []).filter(x => x.liked).length; } catch (_) {}
    const box = document.createElement('div'); box.className = 'vst-sheet show'; box.id = 'vnsMenu';
    box.innerHTML = '<div class="vst-card"><div class="vst-handle"></div><div class="vst-ct">' + seen + ' view' + (seen === 1 ? '' : 's') + ' · ' + likes + ' like' + (likes === 1 ? '' : 's') + '</div><button type="button" class="vst-row-b" data-m="del">Delete this story</button><button type="button" class="vst-row-b" data-m="x">Close</button></div>';
    V.el.appendChild(box);
    box.addEventListener('click', async e => {
      if (e.target === box || e.target.closest('[data-m="x"]')) { box.remove(); if (V) V.paused = false; return; }
      if (e.target.closest('[data-m="del"]')) {
        box.remove();
        try { const { error } = await c.from('stories').delete().eq('id', s.id); if (error) { toast(explainError(error)); if (V) V.paused = false; return; } } catch (_) { if (V) V.paused = false; return; }
        toast('Story deleted.');
        { const pth = pathOfUrl(s.media_url); if (pth) { try { c.storage.from(BUCKET).remove([pth]); } catch (_) {} } }
        const g = V.group; g.list = g.list.filter(x => x.id !== s.id);
        if (!g.list.length) { st.groups = st.groups.filter(x => x !== g); closeViewer(); renderRow(); }
        else { const keep = Math.min(V.i, g.list.length - 1); openViewerAt(g, keep); }
      }
    });
  }
  function openViewerAt(g, i) { openViewer(g, i); }

  /* ---------- boot ---------- */
  const api = { compose, composeSong, refresh: () => load(true), open: uid => { const g = st.groups.find(x => x.uid === uid); if (g) openViewer(g); }, parseLink, version: 21 };
  window.VNStories = api;
  const boot = () => { try { buildRow(); } catch (_) {} };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
