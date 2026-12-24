/* =========================================================
   VNmessenger — core features
   Free-tier safety, calls, chat experience, performance.
   Loaded after app.js. Every feature is wrapped so a failure in
   one never breaks the rest of the app. Settings UI: vn-pro-ui.js
========================================================= */
(() => {
  'use strict';
  if (window.VNPro) return;

  /* ---------------------------------------------------------
     tiny helpers
  --------------------------------------------------------- */
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } };
  const toast = (m, t) => { try { (typeof showToast === 'function' ? showToast : console.info)(m, t); } catch (_) {} };
  const safe = fn => (...a) => { try { return fn(...a); } catch (e) { logErr('vnpro', e); } };
  const sb = () => (typeof supabaseClient !== 'undefined' ? supabaseClient : null);
  const me = () => (typeof currentProfile !== 'undefined' && currentProfile ? currentProfile : null);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const wrapGlobal = (name, make) => {
    const orig = window[name];
    if (typeof orig !== 'function' || orig.__vnpro) return false;
    const w = make(orig); w.__vnpro = true; window[name] = w; return true;
  };

  /* ---------------------------------------------------------
     error log (first, so everything after it is captured)
  --------------------------------------------------------- */
  const LOG_KEY = 'vnpro_errlog';
  let errLog = lsGet(LOG_KEY, []);
  let logTimer = null;
  function logErr(src, err, extra) {
    try {
      const msg = err && err.message ? err.message : String(err);
      const last = errLog[errLog.length - 1];
      if (last && last.m === msg && Date.now() - last.t < 2000) { last.n = (last.n || 1) + 1; }
      else errLog.push({ t: Date.now(), s: src, m: String(msg).slice(0, 400), st: err && err.stack ? String(err.stack).split('\n').slice(0, 4).join(' | ').slice(0, 500) : '', x: extra ? String(extra).slice(0, 200) : '' });
      if (errLog.length > 120) errLog = errLog.slice(-100);
      clearTimeout(logTimer); logTimer = setTimeout(() => lsSet(LOG_KEY, errLog), 800);
    } catch (_) {}
  }
  window.addEventListener('error', e => logErr('error', e.error || e.message, (e.filename || '').split('/').pop() + ':' + e.lineno));
  window.addEventListener('unhandledrejection', e => logErr('promise', e.reason || 'rejected'));
  const origCE = console.error;
  console.error = function (...a) { try { logErr('console', a.map(x => (x && x.message) || (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ')); } catch (_) {} return origCE.apply(this, a); };

  /* ---------------------------------------------------------
     preferences
  --------------------------------------------------------- */
  const DEF = {
    compress: true, maxPx: 1280, quality: 0.82,
    warnMB: 10, blockMB: 45, voiceWarnMB: 5,
    autoDeleteDays: 0,
    freeTurn: true, turnUrl: '', turnUser: '', turnPass: '', alwaysRelay: false,
    lite: 'auto', dataSaver: 'cellular', releaseMedia: true,
    autoDark: false, darkFrom: '20:00', darkTo: '07:00',
    bubble: 'rounded', font: 'system', iconSet: 'violet',
    bigTargets: false, highContrast: false,
    hideNotifPreview: false, bio: false,
    tone: 'default', skin: '', voiceHold: true, aiTools: true,
    limitGuard: true, stopAt: 90, stopText: false, theme2: '',
    installDismissed: 0
  };
  let prefs = { ...DEF, ...lsGet('vnpro_prefs', {}) };
  const subs = new Set();
  const P = {
    get: k => prefs[k],
    set(k, v) { prefs[k] = v; lsSet('vnpro_prefs', prefs); applyLook(); subs.forEach(f => { try { f(k, v); } catch (_) {} }); },
    on: f => subs.add(f), DEF
  };

  /* =========================================================
     1. FREE-TIER SAFETY
  ========================================================= */

  /* ---- realtime meter: counts frames this device receives ---- */
  const rtKey = () => new Date().toISOString().slice(0, 7);
  let rt = lsGet('vnpro_rt', { m: rtKey(), frames: 0, secs: 0 });
  if (rt.m !== rtKey()) rt = { m: rtKey(), frames: 0, secs: 0 };
  function startRealtimeMeter() {
    try { const c = sb(); c && c.realtime && c.realtime.onMessage && c.realtime.onMessage(() => { rt.frames++; }); } catch (_) {}
    setInterval(() => { if (!document.hidden && me()) rt.secs += 30; if (rt.m !== rtKey()) rt = { m: rtKey(), frames: 0, secs: 0 }; lsSet('vnpro_rt', rt); }, 30000);
  }

  async function usage() {
    const c = sb(); if (!c) return null;
    const r = await c.rpc('vn_usage_public');
    if (r.error) throw r.error;
    return { ...r.data, rt };
  }

  /* ---- keep-alive ping so a free project never pauses ---- */
  async function keepalive(force) {
    const last = lsGet('vnpro_ka', 0);
    if (!force && Date.now() - last < 5 * 864e5) return true;
    const c = sb(); if (!c) return false;
    try {
      let r = await c.rpc('vn_keepalive');
      if (r.error) r = await c.from('profiles').select('id').limit(1);
      if (!r.error) { lsSet('vnpro_ka', Date.now()); return true; }
    } catch (_) {}
    return false;
  }


  /* ---- v10: limit guard — at 90% of the free plan the app stops adding data ---- */
  const LIMITS = { db: 500, storage: 1024 };
  let guard = lsGet('vnpro_guard', { stop: false, db: 0, st: 0, at: 0 });
  const guardOn = () => prefs.limitGuard !== false;
  const guardStopped = () => guardOn() && !!guard.stop;
  function renderGuardBanner() {
    let bar = document.getElementById('vnproLimitBar');
    if (!guardStopped()) { bar && bar.remove(); return; }
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'vnproLimitBar'; bar.className = 'vnpro-limitbar'; bar.setAttribute('role', 'alert');
      bar.innerHTML = '<span class="t"></span><button type="button" class="x" aria-label="Dismiss">✕</button>';
      bar.querySelector('.x').onclick = () => { bar.remove(); try { sessionStorage.setItem('vnpro_limit_dismiss', String(guard.at)); } catch (_) {} };
      document.body.appendChild(bar);
    }
    try { if (sessionStorage.getItem('vnpro_limit_dismiss') && Number(sessionStorage.getItem('vnpro_limit_dismiss')) >= guard.at - 1) { bar.remove(); return; } } catch (_) {}
    bar.querySelector('.t').textContent = `Free plan ${Math.max(guard.db, guard.st)}% full. Uploads and AI history sync are paused${prefs.stopText ? ', and sending is paused too' : ''}. Free space in Settings → Extra tools → Backup and storage.`;
  }
  async function refreshGuard(maxAgeMs) {
    if (!guardOn() || !me()) { if (guard.stop) { guard.stop = false; renderGuardBanner(); } return guard; }
    if (Date.now() - guard.at < (maxAgeMs == null ? 10 * 60 * 1000 : maxAgeMs)) return guard;
    try {
      const u = await usage(); if (!u) return guard;
      const db = u.db_mb / LIMITS.db * 100, st = u.storage_mb / LIMITS.storage * 100, at = Number(prefs.stopAt) || 90;
      guard = { db: Math.round(db), st: Math.round(st), stop: db >= at || st >= at, at: Date.now() };
      lsSet('vnpro_guard', guard); renderGuardBanner();
    } catch (_) { guard.at = Date.now() - 8 * 60 * 1000; }   /* usage RPC missing (008 not run): try again in ~2 min, never block */
    return guard;
  }
  function hookGuard() {
    wrapGlobal('syncAiChatsToCloud', orig => function (...a) { if (guardStopped()) return Promise.resolve(); return orig.apply(this, a); });
    renderGuardBanner();
    let n = 0; const t = setInterval(() => { if (me()) { clearInterval(t); refreshGuard(0); setInterval(() => refreshGuard(), 10 * 60 * 1000); } else if (++n > 80) clearInterval(t); }, 1500);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshGuard(); });
  }

  /* ---- upload pipeline: compress images, enforce size limits ---- */
  const uploaded = new WeakMap();
  let blockedAt = 0;
  async function compressImage(file, path) {
    if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type)) return null;
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_) { return null; }
    const max = /avatar/i.test(path) ? 512 : Number(prefs.maxPx) || 1280;
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (s === 1 && file.size < 300 * 1024) { bmp.close && bmp.close(); return null; }
    const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    const png = file.type === 'image/png';
    if (!png) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(bmp, 0, 0, w, h); bmp.close && bmp.close();
    const q = Number(prefs.quality) || 0.82;
    let out = await new Promise(r => cv.toBlob(r, png ? 'image/webp' : 'image/jpeg', q));
    if (png && out && out.type !== 'image/webp') out = null;      // browser can't encode webp: keep the PNG
    if (!out || out.size >= file.size) return null;
    const ext = out.type === 'image/webp' ? '.webp' : '.jpg';
    return new File([out], file.name.replace(/\.[a-z0-9]+$/i, '') + ext, { type: out.type });
  }
  async function prepareUpload(path, file, opts) {
    if (!file || typeof file.size !== 'number') return { file, opts };
    if (guardOn()) {
      await refreshGuard(2 * 60 * 1000);
      if (guardStopped() && !(/avatar/i.test(path) && file.size < 600 * 1024)) {
        blockedAt = Date.now(); renderGuardBanner();
        toast(`Uploads are paused: the free plan is ${Math.max(guard.db, guard.st)}% full. Delete old media in Settings → Storage and data.`, 'error');
        return { error: { message: 'Free plan almost full' } };
      }
    }
    const type = file.type || '';
    let f = file;
    if (prefs.compress && type.startsWith('image/')) { try { f = (await compressImage(file, path)) || file; } catch (e) { logErr('compress', e); } }
    const mb = f.size / 1048576;
    if (mb > prefs.blockMB) {
      blockedAt = Date.now();
      toast(`That file is ${mb.toFixed(0)} MB — the limit is ${prefs.blockMB} MB.`, 'error');
      return { error: { message: 'File too large' } };
    }
    const warn = type.startsWith('audio/') ? prefs.voiceWarnMB : prefs.warnMB;
    if (mb > warn && window.VNX) {
      const ok = await VNX.confirmDialog({ title: 'Large upload', body: `This is ${mb.toFixed(1)} MB. Free storage is limited to 1 GB in total, so large files fill it quickly. Send it anyway?`, ok: 'Send anyway' });
      if (!ok) { blockedAt = Date.now(); return { error: { message: 'Cancelled' } }; }
    }
    if (f !== file) { uploaded.set(file, { size: f.size, type: f.type }); opts = { ...(opts || {}), contentType: f.type }; }
    return { file: f, opts };
  }
  function patchStorage() {
    const c = sb(); if (!c || c.__vnproStorage) return;
    const st = c.storage, origFrom = st.from.bind(st);
    st.from = function (bucket) {
      const b = origFrom(bucket);
      if (bucket !== 'vnmessenger' || b.__vn) return b;
      const up = b.upload.bind(b);
      b.upload = async function (path, file, opts) {
        let r; try { r = await prepareUpload(path, file, opts); } catch (e) { logErr('upload-prep', e); r = { file, opts }; }
        if (r.error) return { data: null, error: r.error };
        return up(path, r.file, r.opts);
      };
      b.__vn = true; return b;
    };
    c.__vnproStorage = true;
    /* the app says "create a bucket" on any upload error; stay quiet when we blocked it ourselves */
    wrapGlobal('showToast', orig => function (msg, type) {
      if (Date.now() - blockedAt < 2500 && /^Upload failed/i.test(String(msg))) return;
      return orig.call(this, msg, type);
    });
  }

  /* ---- auto-delete my old media ---- */
  const pathFromUrl = u => { const m = String(u || '').match(/\/vnmessenger\/(.+?)(\?|$)/); return m ? decodeURIComponent(m[1]) : null; };
  async function pruneOldMedia(days, limit) {
    const c = sb(), p = me(); if (!c || !p || !days) return { removed: 0 };
    const r = await c.rpc('vn_my_old_media', { p_user: p.id, p_days: days, p_limit: limit || 100 });
    if (r.error) throw r.error;
    const rows = r.data || []; if (!rows.length) return { removed: 0 };
    const paths = rows.map(x => pathFromUrl(x.attachment_url)).filter(Boolean);
    if (paths.length) await c.storage.from('vnmessenger').remove(paths);
    const f = await c.rpc('vn_my_media_pruned', { p_user: p.id, p_ids: rows.map(x => x.message_id) });
    if (f.error) throw f.error;
    guard.at = 0; refreshGuard(0);
    return { removed: rows.length };
  }
  async function dailyHousekeeping() {
    if (!me()) return;
    keepalive(false);
    const d = Number(prefs.autoDeleteDays);
    if (d && Date.now() - lsGet('vnpro_prune_at', 0) > 864e5) {
      try { const r = await pruneOldMedia(d, 150); lsSet('vnpro_prune_at', Date.now()); if (r.removed) toast(`Removed ${r.removed} old media file(s) you sent.`); } catch (e) { logErr('prune', e); }
    }
  }

  /* =========================================================
     2. CALLS
  ========================================================= */
  const call = { isCaller: false, timer: null, t0: 0, remote: { mic: true, cam: true }, prev: null, last: null, lvl: 'good' };

  /* ---- TURN fallback (works for every RTCPeerConnection, incl. Together) ---- */
  /* v75 C1: the admin can set one shared relay in app_config.features.ice = [{urls, username, credential}] (read by vn-v54, cached 10 min
     by its own config cache). It is used when the person has no TURN of their own, and it replaces the community relay. */
  function sharedIce() {
    try {
      const f = window.VN54 && window.VN54.cfg && window.VN54.cfg().features, l = f && f.ice;
      if (!Array.isArray(l)) return [];
      return l.map(x => {
        const urls = [].concat(x && x.urls || []).filter(u => typeof u === 'string' && /^(stun|turns?):[\w.\-:\[\]]+(\?transport=(udp|tcp))?$/i.test(u)).slice(0, 6);
        return urls.length ? { urls, username: typeof x.username === 'string' ? x.username : undefined, credential: typeof x.credential === 'string' ? x.credential : undefined } : null;
      }).filter(Boolean).slice(0, 4);
    } catch (_) { return []; }
  }
  const hasTurn = l => l.some(s => [].concat(s.urls || s.url || []).some(u => /^turns?:/i.test(u)));
  function turnList(existing) {
    const has = hasTurn(existing);
    const extra = [];
    if (prefs.turnUrl) {
      const urls = prefs.turnUrl.split(/[\s,]+/).filter(Boolean);
      if (urls.length) extra.push({ urls, username: prefs.turnUser || undefined, credential: prefs.turnPass || undefined });
    } else if (sharedIce().length) {
      Array.prototype.push.apply(extra, sharedIce());
    } else if (prefs.freeTurn && !has) {
      extra.push({ urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' });
    }
    return existing.concat(extra);
  }
  function patchRTC() {
    const Orig = window.RTCPeerConnection; if (!Orig || Orig.__vnpro) return;
    const W = function (cfg, ...rest) {
      cfg = { ...(cfg || {}) };
      try {
        cfg.iceServers = turnList(cfg.iceServers || []); cfg.iceCandidatePoolSize = cfg.iceCandidatePoolSize || 2;
        if (prefs.alwaysRelay && hasTurn(cfg.iceServers)) cfg.iceTransportPolicy = 'relay';   // v75 F15: hides the device IP; only when a relay exists
      } catch (_) {}
      const pc = new Orig(cfg, ...rest);
      /* v75 C1: a connection that never reaches "connected" in 15 s says so instead of hanging */
      try {
        let t = 0;   // starts when the connection check begins (not while the phone is still ringing)
        pc.addEventListener('iceconnectionstatechange', () => {
          const st = pc.iceConnectionState;
          if (st === 'checking' && !t) t = setTimeout(() => { if (!/^(connected|completed|closed)$/.test(pc.iceConnectionState)) toast('Could not reach the other phone. Check both connections' + (hasTurn(cfg.iceServers) ? '.' : ' (no relay is set up).'), 'warning'); }, 15000);
          if (/^(connected|completed|closed|failed)$/.test(st)) { clearTimeout(t); t = -1; }
        });
      } catch (_) {}
      return pc;
    };
    W.prototype = Orig.prototype; W.__vnpro = true;
    Object.getOwnPropertyNames(Orig).forEach(k => { if (!['prototype', 'length', 'name'].includes(k)) { try { W[k] = Orig[k]; } catch (_) {} } });
    window.RTCPeerConnection = W;
  }

  /* ---- call UI additions ---- */
  function ensureCallUI() {
    const v = $('callView'); if (!v || $('vnproQ')) return;
    v.insertAdjacentHTML('beforeend',
      `<div id="vnproQ" class="vnpro-q" hidden aria-live="polite"><span class="vnpro-bars"><i></i><i></i><i></i></span><span id="vnproQText"></span></div>` +
      `<div id="vnproPeer" class="vnpro-peer" hidden aria-live="polite"></div>` +
      `<div class="vnpro-calltools"><button id="vnproMin" type="button" aria-label="Minimise call" title="Minimise">⌄</button><button id="vnproPip" type="button" aria-label="Picture in picture" title="Picture in picture" hidden>⧉</button></div>` +
      `<div id="vnproMiniBar" class="vnpro-minibar"><button id="vnproExpand" type="button" aria-label="Return to call">⤢</button><span id="vnproMiniName"></span><button id="vnproMiniEnd" type="button" aria-label="End call">✕</button></div>`);
    $('vnproMin').onclick = () => { v.classList.add('vnpro-mini'); $('vnproMiniName').textContent = (callState.peerName || 'Call'); };
    $('vnproExpand').onclick = () => v.classList.remove('vnpro-mini');
    $('vnproMiniEnd').onclick = () => { try { endCall(false); } catch (_) {} };
    $('vnproPip').onclick = async () => {
      try {
        const rv = $('remoteVideo');
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else await rv.requestPictureInPicture();
      } catch (e) { toast('Picture-in-picture is not available here.'); }
    };
    ['toggleMuteBtn', 'toggleCameraBtn'].forEach(id => { const b = $(id); b && b.addEventListener('click', () => setTimeout(sendMediaState, 0)); });
  }
  function setQuality(level, txt) {
    const q = $('vnproQ'); if (!q) return;
    q.hidden = false; q.dataset.level = level; $('vnproQText').textContent = txt;
  }
  function showReconnect(on) {
    const t = $('callStatusText');
    if (on) setQuality('poor', 'Reconnecting…');
    else if (call.lvl !== 'poor') { const q = $('vnproQ'); if (q) q.dataset.level = call.lvl; }
    if (t && on) t.dataset.vnReconnect = '1';
  }

  function onPeerConnection() {
    const pc = peerConnection; if (!pc) return;
    call.isCaller = callState.status === 'outgoing';
    call.remote = { mic: true, cam: true }; call.last = null; call.lvl = 'good'; clearRecon();
    ensureCallUI();
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') { clearRecon(); showReconnect(false); sendMediaState(); }
      else if ((st === 'disconnected' || st === 'failed') && callState.status === 'active') startRecon(pc, st === 'failed');
      else if (st === 'closed' && callState.status === 'active') { try { endCall(false, true); } catch (_) {} }
    };
  }
  function clearRecon() { clearTimeout(call.timer); call.timer = null; }
  function startRecon(pc, failed) {
    if (call.timer) return;
    call.t0 = Date.now(); showReconnect(true);
    const tick = async () => {
      if (peerConnection !== pc || callState.status === 'idle') return clearRecon();
      if (pc.connectionState === 'connected') { clearRecon(); showReconnect(false); return; }
      if (Date.now() - call.t0 > 35000) { clearRecon(); toast('Call ended: the connection was lost.'); try { endCall(false); } catch (_) {} return; }
      if (call.isCaller && navigator.onLine) await restartIce(pc);
      call.timer = setTimeout(tick, 6000);
    };
    call.timer = setTimeout(tick, failed ? 0 : 2500);
  }
  async function restartIce(pc) {
    try {
      const offer = await pc.createOffer({ iceRestart: true });
      await pc.setLocalDescription(offer);
      await sendSignal(callState.peerId, 'call-reneg-offer', { call_id: callState.callId, sdp: pc.localDescription });
    } catch (e) { logErr('ice-restart', e); }
  }
  window.addEventListener('online', () => { if (call.timer && peerConnection && call.isCaller) restartIce(peerConnection); });

  async function onCallSignal(ev, p) {
    try {
      if (!p || p.call_id !== callState.callId) return;
      if (ev === 'call-media-state') { call.remote = { mic: p.mic !== false, cam: p.cam !== false }; renderPeerState(); return; }
      if (!peerConnection) return;
      if (ev === 'call-reneg-offer') {
        await peerConnection.setRemoteDescription(p.sdp);
        const ans = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(ans);
        await sendSignal(callState.peerId, 'call-reneg-answer', { call_id: callState.callId, sdp: peerConnection.localDescription });
      } else if (ev === 'call-reneg-answer' && peerConnection.signalingState === 'have-local-offer') {
        await peerConnection.setRemoteDescription(p.sdp);
      }
    } catch (e) { logErr('call-signal', e); }
  }
  function sendMediaState() {
    try {
      if (callState.status !== 'active' && callState.status !== 'outgoing') return;
      sendSignal(callState.peerId, 'call-media-state', { call_id: callState.callId, mic: !micMuted, cam: callState.type === 'video' && !cameraOff });
    } catch (_) {}
  }
  function renderPeerState() {
    const el = $('vnproPeer'); if (!el) return;
    const bits = [];
    if (!call.remote.mic) bits.push('🔇 Muted');
    if (callState.type === 'video' && !call.remote.cam) bits.push('📷 Camera off');
    el.hidden = !bits.length; el.textContent = bits.join(' · ');
  }
  async function callTick() {
    const v = $('callView'); if (!v) return;
    if (callState.status === 'idle') {
      v.classList.remove('vnpro-mini'); const q = $('vnproQ'); if (q) q.hidden = true; const pe = $('vnproPeer'); if (pe) pe.hidden = true; return;
    }
    const pip = $('vnproPip'); if (pip) pip.hidden = !(callState.type === 'video' && document.pictureInPictureEnabled);
    if (callState.status !== 'active' || !peerConnection || call.timer) return;
    try {
      const stats = await peerConnection.getStats();
      let rtt = null, lost = 0, recv = 0, jit = 0;
      stats.forEach(r => {
        if (r.type === 'candidate-pair' && (r.nominated || r.state === 'succeeded') && r.currentRoundTripTime != null) rtt = r.currentRoundTripTime * 1000;
        if (r.type === 'inbound-rtp' && !r.isRemote) { lost += r.packetsLost || 0; recv += r.packetsReceived || 0; jit = Math.max(jit, (r.jitter || 0) * 1000); }
      });
      let loss = 0;
      if (call.last) { const dl = Math.max(0, lost - call.last.lost), dr = Math.max(0, recv - call.last.recv); loss = dl + dr ? dl / (dl + dr) * 100 : 0; }
      call.last = { lost, recv };
      let lvl = 'good', txt = 'Good connection';
      if ((rtt != null && rtt > 400) || loss > 8 || jit > 80) { lvl = 'poor'; txt = 'Weak connection — audio may break up'; }
      else if ((rtt != null && rtt > 200) || loss > 3 || jit > 40) { lvl = 'fair'; txt = 'Connection is fair'; }
      call.lvl = lvl; setQuality(lvl, txt);
      if (lvl === 'poor' && !call.warned) { call.warned = true; try { vibrateTap([40]); } catch (_) {} }
      if (lvl !== 'poor') call.warned = false;
    } catch (_) {}
  }

  /* =========================================================
     3. CHAT EXPERIENCE
  ========================================================= */

  /* ---- typing indicator: "recording voice…" ---- */
  function sendRecording(on) {
    try {
      if (typeof typingChannel === 'undefined' || !typingChannel || typingChannel.state !== 'joined' || !currentConversation) return;
      typingChannel.send({ type: 'broadcast', event: 'typing', payload: { user_id: me().id, isTyping: on, recording: on } });
    } catch (_) {}
  }
  function hookVoice() {
    wrapGlobal('startVoiceRecording', orig => async function (...a) { const r = await orig.apply(this, a); try { if (voiceRecording) sendRecording(true); } catch (_) {} return r; });
    wrapGlobal('stopVoiceRecording', orig => function (...a) { sendRecording(false); hideHoldHint(); return orig.apply(this, a); });
    const b = $('voiceBtn'); if (!b || b.__vnHold) return; b.__vnHold = true;
    b.style.touchAction = 'none';
    b.addEventListener('contextmenu', e => { if (prefs.voiceHold) e.preventDefault(); });
    let t = null, held = false, locked = false, down = false, sx = 0, sy = 0, suppress = false;
    b.addEventListener('click', e => { if (suppress) { e.stopImmediatePropagation(); e.preventDefault(); suppress = false; } }, true);
    b.addEventListener('pointerdown', e => {
      if (!prefs.voiceHold || voiceRecording || e.button > 0) return;
      down = true; held = false; locked = false; sx = e.clientX; sy = e.clientY;
      try { b.setPointerCapture(e.pointerId); } catch (_) {}
      t = setTimeout(async () => {
        if (!down) return; held = true; suppress = true;
        await startVoiceRecording(); showHoldHint();
        if (!down && !locked) { stopVoiceRecording(true); }
      }, 350);
    });
    b.addEventListener('pointermove', e => {
      if (!held || locked || !down) return;
      if (sy - e.clientY > 60) { locked = true; setHoldHint('🔒 Locked — tap the mic to send'); setTimeout(hideHoldHint, 1800); try { vibrateTap([20]); } catch (_) {} }
      else if (sx - e.clientX > 90) { down = false; held = false; stopVoiceRecording(false); toast('Recording cancelled.'); }
    });
    const up = () => {
      clearTimeout(t); const wasHeld = held; down = false;
      if (wasHeld && !locked && voiceRecording) { held = false; stopVoiceRecording(true); }
      if (locked) { held = false; }
    };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  }
  function showHoldHint() { let h = $('vnproHold'); if (!h) { h = document.createElement('div'); h.id = 'vnproHold'; h.className = 'vnpro-hold'; document.body.appendChild(h); } h.textContent = '↑ Slide up to lock · ← slide left to cancel · release to send'; h.hidden = false; }
  function setHoldHint(t) { const h = $('vnproHold'); if (h) h.textContent = t; }
  function hideHoldHint() { const h = $('vnproHold'); if (h) h.hidden = true; }

  /* ---- unread separator ---- */
  let unreadSnap = { id: null, at: null };
  function hookOpenConversation() {
    wrapGlobal('openConversation', orig => function (id, ...r) {
      try { if (!unreadSnap.id || unreadSnap.id !== id) unreadSnap = { id, at: localStorage.getItem('vnm_last_read_' + id) }; } catch (_) {}
      closeInChatSearch();
      const out = orig.call(this, id, ...r);
      try { const m = $('messages'); if (m && !m.children.length) { m.innerHTML = skeletonHTML(); setTimeout(() => m.querySelectorAll('.vnpro-skel').forEach(x => x.remove()), 7000); } } catch (_) {}
      return out;
    });
    wrapGlobal('closeChat', orig => function (...a) { unreadSnap = { id: null, at: null }; closeInChatSearch(); return orig.apply(this, a); });
  }
  function placeSeparator() {
    const m = $('messages'); if (!m || typeof currentConversation === 'undefined' || !currentConversation) return;
    const old = m.querySelector('.vnpro-unread-sep');
    if (!unreadSnap.at || unreadSnap.id !== currentConversation.id) { old && old.remove(); return; }
    const cut = new Date(unreadSnap.at).getTime();
    let target = null;
    for (const row of m.querySelectorAll('[data-message-id]')) {
      const msg = currentMessages.find(x => x.id === row.dataset.messageId);
      if (msg && msg.sender_id !== me().id && new Date(msg.created_at).getTime() > cut) { target = row; break; }
    }
    if (!target) { old && old.remove(); return; }
    if (old && old.nextElementSibling === target) return;
    old && old.remove();
    const s = document.createElement('div'); s.className = 'vnpro-unread-sep'; s.textContent = 'Unread messages';
    target.before(s);
  }
  const skeletonHTML = () => Array.from({ length: 6 }, (_, i) => `<div class="vnpro-skel ${i % 2 ? 'r' : 'l'}" style="width:${40 + (i * 13) % 35}%"></div>`).join('');

  /* ---- in-chat message search ---- */
  function addChatSearchButton() {
    const gone = $('vnproChatSearchBtn'); if (gone) gone.remove();   /* v10: search icon removed from the chat header */
    return;
    const act = document.querySelector('.chat-actions'); if (!act || $('vnproChatSearchBtn')) return;
    const b = document.createElement('button');
    b.id = 'vnproChatSearchBtn'; b.type = 'button'; b.className = 'icon-btn'; b.title = 'Search in chat'; b.setAttribute('aria-label', 'Search in this chat');
    b.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>';
    b.onclick = openInChatSearch; act.prepend(b);
  }
  function closeInChatSearch() { const p = $('vnproCS'); if (p) p.remove(); }
  function openInChatSearch() {
    if (typeof currentConversation === 'undefined' || !currentConversation) return;
    if ($('vnproCS')) { $('vnproCSInput').focus(); return; }
    const p = document.createElement('div'); p.id = 'vnproCS'; p.className = 'vnpro-cs';
    p.innerHTML = `<div class="vnpro-cs-bar"><input id="vnproCSInput" type="search" placeholder="Search in this chat" aria-label="Search in this chat" autocomplete="off"><button type="button" id="vnproCSClose" aria-label="Close search">✕</button></div><div id="vnproCSList" class="vnpro-cs-list"></div>`;
    const hdr = document.querySelector('.chat-header'); hdr.after(p);
    const inp = $('vnproCSInput'), list = $('vnproCSList'); let timer = null, seq = 0;
    $('vnproCSClose').onclick = closeInChatSearch;
    inp.addEventListener('keydown', e => { if (e.key === 'Escape') closeInChatSearch(); });
    inp.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const q = inp.value.trim(); const my = ++seq;
        if (q.length < 2) { list.innerHTML = ''; return; }
        list.innerHTML = '<div class="vnpro-cs-empty">Searching…</div>';
        const r = await sb().from('messages').select('id,content,created_at,sender_id,is_deleted').eq('conversation_id', currentConversation.id).ilike('content', '%' + q.replace(/[%_\\]/g, '\\$&') + '%').eq('is_deleted', false).order('created_at', { ascending: false }).limit(40);
        if (my !== seq) return;
        if (r.error || !r.data.length) { list.innerHTML = '<div class="vnpro-cs-empty">No messages found.</div>'; return; }
        const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
        list.innerHTML = r.data.map(m => `<button type="button" class="vnpro-cs-item" data-id="${m.id}"><b>${m.sender_id === me().id ? 'You' : esc(currentOtherUser?.display_name || currentOtherUser?.username || 'Them')}</b> <small>${esc(new Date(m.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))}</small><span>${esc(String(m.content).slice(0, 140)).replace(re, '<mark>$1</mark>')}</span></button>`).join('');
      }, 260);
    });
    list.addEventListener('click', async e => {
      const it = e.target.closest('.vnpro-cs-item'); if (!it) return;
      const id = it.dataset.id; closeInChatSearch(); await jumpToMessage(id);
    });
    setTimeout(() => inp.focus(), 30);
  }
  async function jumpToMessage(id) {
    const find = () => document.querySelector(`#messages [data-message-id="${id}"]`);
    let row = find(), n = 0;
    while (!row && n++ < 20 && typeof loadOlderMessages === 'function' && hasMoreOlderMessages) { try { await loadOlderMessages(); } catch (_) { break; } await wait(120); row = find(); }
    if (!row) { toast('Could not find that message.'); return; }
    row.scrollIntoView({ block: 'center', behavior: 'auto' }); row.classList.remove('vnpro-flash'); void row.offsetWidth; row.classList.add('vnpro-flash');
    setTimeout(() => row.classList.remove('vnpro-flash'), 2200);
  }

  /* ---- chat list: pins, archive, swipe actions ---- */
  let pins = lsGet('vnpro_pins', []), archived = lsGet('vnpro_arch', []), showArchive = false;
  const savePins = () => lsSet('vnpro_pins', pins), saveArch = () => lsSet('vnpro_arch', archived);
  const mutedNow = id => { try { return isConversationMuted(id); } catch (_) { return false; } };

  /* 4C-3: the person chooses what a left / right swipe does. The
     defaults are exactly the old behaviour: left opens the action
     tray, right does nothing. */
  const SWIPE_CHOICES = ['none', 'menu', 'pin', 'mute', 'archive', 'read', 'reply'];
  function swipeActionFor(side) {
    const def = side === 'right' ? 'none' : 'menu';
    let v = '';
    try {
      const raw = side === 'right' ? VNX.get('swipeRight') : VNX.get('swipeLeft');
      v = String(raw || '');
    } catch (_) {}
    return SWIPE_CHOICES.includes(v) ? v : def;
  }
  function runSwipe(action, id) {
    if (!action || action === 'none' || !id) return false;
    if (action === 'pin' || action === 'mute' || action === 'archive') { handleAction(action, id); return true; }
    if (action === 'read') {
      try { markConversationRead(id); } catch (_) { try { localStorage.setItem('vnm_last_read_' + id, new Date().toISOString()); } catch (__) {} }
      return true;
    }
    if (action === 'reply') {
      try { if (typeof openConversation === 'function') openConversation(id); } catch (_) {}
      return true;
    }
    return false;
  }
  const SVG = {
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5M9 3h6l-1 7 3 3v2H7v-2l3-3z"/></svg>',
    mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4zM23 9l-6 6M17 9l6 6"/></svg>',
    arch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/></svg>',
    del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/></svg>'
  };
  let decorating = false;
  function decorateChatList() {
    const list = $('chatList'); if (!list || decorating) return;
    decorating = true;
    try {
      const rows = [...list.querySelectorAll(':scope > .list-item[data-conversation]')];
      list.querySelectorAll(':scope > .vnpro-arch-row').forEach(x => x.remove());
      rows.forEach(r => {
        const id = r.dataset.conversation, isArch = archived.includes(id), isPin = pins.includes(id), isMute = mutedNow(id);
        r.hidden = showArchive ? !isArch : isArch;
        r.classList.toggle('vnpro-pinned', isPin);
        const title = r.querySelector('.list-title > span:first-child');
        if (title) {
          let ic = title.querySelector('.vnpro-ic');
          const html = (isPin ? '<i title="Pinned">📌</i>' : '') + (isMute ? '<i title="Muted">🔕</i>' : '');
          if (html) { if (!ic) { ic = document.createElement('span'); ic.className = 'vnpro-ic'; title.appendChild(ic); } if (ic.innerHTML !== html) ic.innerHTML = html; }
          else if (ic) ic.remove();
        }
        let act = r.querySelector(':scope > .vnpro-actions');
        const key = [isPin, isMute, isArch].join();
        if (!act) { act = document.createElement('div'); act.className = 'vnpro-actions'; r.appendChild(act); }
        if (act.dataset.k !== key) {
          act.dataset.k = key;
          act.innerHTML = `<button type="button" data-a="pin" class="a-pin" aria-label="${isPin ? 'Unpin' : 'Pin'} chat">${SVG.pin}<span>${isPin ? 'Unpin' : 'Pin'}</span></button>` +
            `<button type="button" data-a="mute" class="a-mute" aria-label="${isMute ? 'Unmute' : 'Mute'} chat">${SVG.mute}<span>${isMute ? 'Unmute' : 'Mute'}</span></button>` +
            `<button type="button" data-a="arch" class="a-arch" aria-label="${isArch ? 'Unarchive' : 'Archive'} chat">${SVG.arch}<span>${isArch ? 'Unarchive' : 'Archive'}</span></button>` +
            `<button type="button" data-a="del" class="a-del" aria-label="Delete chat">${SVG.del}<span>Delete</span></button>`;
        }
        /* F6: pinned rows get a grip. Dragging it reorders the pins; the
           arrow keys do the same thing without a pointer. */
        let grip = r.querySelector(':scope > .vnpro-grip');
        if (isPin && !isArch) {
          if (!grip) {
            grip = document.createElement('button');
            grip.type = 'button';
            grip.className = 'vnpro-grip';
            grip.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="7" r="1.5"/><circle cx="15" cy="7" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="17" r="1.5"/><circle cx="15" cy="17" r="1.5"/></svg>';
            grip.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); });
            r.insertBefore(grip, r.firstChild);
          }
          grip.title = 'Drag to reorder pinned chats';
          grip.setAttribute('aria-label', 'Reorder pinned chat. Use the up and down arrow keys.');
        } else if (grip) grip.remove();
      });
      /* pinned chats first, in the order they were pinned */
      const visible = rows.filter(r => !r.hidden);
      const wanted = [...pins.map(id => visible.find(r => r.dataset.conversation === id)).filter(Boolean), ...visible.filter(r => !pins.includes(r.dataset.conversation))];
      const current = [...list.querySelectorAll(':scope > .list-item[data-conversation]')].filter(r => !r.hidden);
      if (wanted.some((r, i) => r !== current[i])) { const ref = list.querySelector(':scope > .list-item[data-conversation]'); wanted.forEach(r => list.insertBefore(r, ref && ref.hidden ? null : ref)); wanted.forEach(r => list.appendChild(r)); rows.filter(r => r.hidden).forEach(r => list.appendChild(r)); }
      /* entry row for the archive */
      const aCount = rows.filter(r => archived.includes(r.dataset.conversation)).length;
      if (showArchive || aCount) {
        const row = document.createElement('button'); row.type = 'button'; row.className = 'vnpro-arch-row';
        row.textContent = showArchive ? '‹ Back to chats' : `Archived chats (${aCount})`;
        row.onclick = () => { showArchive = !showArchive; decorateChatList(); };
        list.insertBefore(row, list.firstChild);
      }
    } catch (e) { logErr('decorate', e); }
    decorating = false;
  }
  let swipeBound = false;
  function initSwipe() {
    const list = $('chatList'); if (!list || swipeBound) return; swipeBound = true;
    const W = 216; let row = null, x0 = 0, y0 = 0, base = 0, dragging = false, moved = false, dxLast = 0, openRow = null;
    const setX = (r, x) => { r.style.setProperty('--vnpro-sx', x + 'px'); r.classList.toggle('vnpro-open', x < -10); };
    list.addEventListener('pointerdown', e => {
      const r = e.target.closest('.list-item[data-conversation]'); if (!r || e.target.closest('.vnpro-actions')) return;
      if (openRow && openRow !== r) { setX(openRow, 0); openRow = null; }
      row = r; x0 = e.clientX; y0 = e.clientY; base = r === openRow ? -W : 0; dragging = false; moved = false; dxLast = 0;
    });
    list.addEventListener('pointermove', e => {
      if (!row) return; const dx = e.clientX - x0, dy = e.clientY - y0;
      if (!dragging) {
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          const act = dx < 0 ? swipeActionFor('left') : swipeActionFor('right');
          if (act === 'none') { row = null; return; }
          dragging = true; row.classList.add('vnpro-drag'); try { row.setPointerCapture(e.pointerId); } catch (_) {}
        } else if (Math.abs(dy) > 12) { row = null; return; }
      }
      if (dragging) {
        moved = true; dxLast = dx;
        if (dx < 0) setX(row, Math.max(-W, Math.min(0, base + dx)));
        else { row.style.setProperty('--vnpro-sx', Math.min(W, dx) + 'px'); row.classList.remove('vnpro-open'); }
      }
    });
    const end = () => {
      if (!row) return;
      if (dragging) {
        row.classList.remove('vnpro-drag');
        const cur = parseFloat(row.style.getPropertyValue('--vnpro-sx')) || 0;
        const act = dxLast < 0 ? swipeActionFor('left') : swipeActionFor('right');
        if (act === 'menu' && dxLast < 0) { const open = cur < -W / 3; setX(row, open ? -W : 0); openRow = open ? row : null; }
        else if (act !== 'none' && Math.abs(dxLast) >= W / 2) { const id = row.dataset.conversation; setX(row, 0); openRow = null; runSwipe(act, id); }
        else { setX(row, 0); openRow = null; }
      }
      row = null; dragging = false;
    };
    list.addEventListener('pointerup', end); list.addEventListener('pointercancel', end);
    list.addEventListener('click', e => {
      if (e.target.closest('.vnpro-grip')) { e.stopPropagation(); e.preventDefault(); return; }
      const btn = e.target.closest('.vnpro-actions button');
      if (btn) { e.stopPropagation(); const r = btn.closest('.list-item'); handleAction(btn.dataset.a, r.dataset.conversation); setX(r, 0); openRow = null; return; }
      if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; return; }
      const r = e.target.closest('.list-item[data-conversation]');
      if (r && openRow === r) { e.stopPropagation(); e.preventDefault(); setX(r, 0); openRow = null; }
    }, true);
  }
  /* F6: drag a pinned chat by its grip to change the pin order. Only
     pinned rows have a grip, so the ordinary swipe gesture is never
     competing with this. */
  let pinDragBound = false;
  function initPinDrag() {
    const list = $('chatList'); if (!list || pinDragBound) return; pinDragBound = true;
    let dragRow = null, startY = 0, moved = false;
    const pinnedRows = () => [...list.querySelectorAll(':scope > .list-item.vnpro-pinned:not([hidden])')];
    const reorder = (id, targetId, after) => {
      if (!id || !targetId || id === targetId) return false;
      const from = pins.indexOf(id), to = pins.indexOf(targetId);
      if (from < 0 || to < 0) return false;
      pins = pins.filter(x => x !== id);
      let at = pins.indexOf(targetId);
      if (at < 0) at = pins.length;
      if (after) at += 1;
      pins.splice(at, 0, id);
      return true;
    };
    const finish = () => {
      if (!dragRow) return;
      dragRow.classList.remove('vnpro-reorder');
      if (moved) savePins();
      dragRow = null; moved = false;
      decorateChatList();
    };
    list.addEventListener('pointerdown', e => {
      const grip = e.target.closest('.vnpro-grip'); if (!grip) return;
      const row = grip.closest('.list-item[data-conversation]'); if (!row) return;
      e.preventDefault(); e.stopPropagation();
      dragRow = row; startY = e.clientY; moved = false;
      row.classList.add('vnpro-reorder');
      try { grip.setPointerCapture(e.pointerId); } catch (_) {}
    }, true);
    list.addEventListener('pointermove', e => {
      if (!dragRow) return;
      e.preventDefault();
      if (Math.abs(e.clientY - startY) > 4) moved = true;
      const over = pinnedRows().find(r => {
        if (r === dragRow) return false;
        const b = r.getBoundingClientRect();
        return e.clientY >= b.top && e.clientY <= b.bottom;
      });
      if (!over) return;
      const b = over.getBoundingClientRect();
      const after = e.clientY > b.top + b.height / 2;
      if (reorder(dragRow.dataset.conversation, over.dataset.conversation, after)) {
        if (after) over.after(dragRow); else over.before(dragRow);
      }
    }, true);
    list.addEventListener('pointerup', finish, true);
    list.addEventListener('pointercancel', finish, true);
    list.addEventListener('keydown', e => {
      const grip = e.target.closest('.vnpro-grip'); if (!grip) return;
      const row = grip.closest('.list-item[data-conversation]'); if (!row) return;
      const id = row.dataset.conversation;
      const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      if (!dir) return;
      e.preventDefault(); e.stopPropagation();
      const i = pins.indexOf(id), j = i + dir;
      if (i < 0 || j < 0 || j >= pins.length) return;
      pins = pins.slice();
      [pins[i], pins[j]] = [pins[j], pins[i]];
      savePins(); decorateChatList();
      const next = list.querySelector(`.list-item[data-conversation="${id}"] .vnpro-grip`);
      if (next) next.focus();
    });
  }
  async function handleAction(a, id) {
    if (a === 'pin') { if (pins.includes(id)) pins = pins.filter(x => x !== id); else { if (pins.length >= 5) { toast('You can pin up to 5 chats.'); return; } pins.push(id); } savePins(); decorateChatList(); }
    else if (a === 'mute') { try { toggleMuteConversation(id); } catch (e) { logErr('mute', e); } setTimeout(decorateChatList, 50); }
    else if (a === 'arch' || a === 'archive') { archived = archived.includes(id) ? archived.filter(x => x !== id) : archived.concat(id); saveArch(); if (!archived.length) showArchive = false; decorateChatList(); toast(archived.includes(id) ? 'Chat archived.' : 'Chat moved back to your list.'); }
    else if (a === 'del') {
      const ok = await VNUI.confirm({ title: 'Delete conversation?', message: 'It will be removed from your chat list along with all of its messages, for everyone in it.', confirmText: 'Delete', danger: true });
      if (!ok) return;
      const c = sb();
      await c.from('messages').delete().eq('conversation_id', id);
      await c.from('conversation_members').delete().eq('conversation_id', id);
      const { error } = await c.from('conversations').delete().eq('id', id);
      if (error) { toast('Could not delete the conversation.', 'error'); return; }
      pins = pins.filter(x => x !== id); archived = archived.filter(x => x !== id); savePins(); saveArch();
      toast('Conversation deleted.'); loadConversations();
    }
  }

  /* ---- voice-note speed chip ---- */
  function decorateVoice() {
    const speed = (() => { try { return Number(VNX.get('playbackSpeed')) || 1; } catch (_) { return 1; } })();
    document.querySelectorAll('#messages .voice-player:not([data-vnspd])').forEach(v => {
      v.dataset.vnspd = '1';
      const b = document.createElement('button'); b.type = 'button'; b.className = 'vnpro-speed'; b.setAttribute('aria-label', 'Playback speed');
      b.addEventListener('click', e => {
        e.stopPropagation(); const order = [1, 1.5, 2]; const cur = Number(VNX.get('playbackSpeed')) || 1;
        const next = order[(order.indexOf(cur) + 1) % order.length];
        VNX.set('playbackSpeed', next);
        try { if (typeof voiceSharedAudio !== 'undefined' && voiceSharedAudio) voiceSharedAudio.playbackRate = next; } catch (_) {}
        document.querySelectorAll('.vnpro-speed').forEach(x => { x.textContent = next + '×'; });
      });
      b.textContent = speed + '×'; v.appendChild(b);
    });
  }

  /* ---- received-message sound ---- */
  function hookSound() {
    wrapGlobal('playReceivedSound', orig => function (...a) {
      try { if (typeof soundEffectsEnabled === 'function' && !soundEffectsEnabled()) return; } catch (_) {}
      playToneChoice(prefs.tone) || orig.apply(this, a);
    });
  }
  function playToneChoice(t) {
    if (t === 'default') return false;
    try {
      if (t === 'none') return true;
      if (t === 'chime') { playTone(880, 90); setTimeout(() => playTone(1175, 150), 100); }
      else if (t === 'pop') playTone(420, 70, 'square', 0.05);
      else if (t === 'bell') { playTone(1320, 260, 'sine', 0.08); setTimeout(() => playTone(1760, 220, 'sine', 0.05), 120); }
      else if (t === 'drop') { playTone(740, 80, 'triangle'); setTimeout(() => playTone(520, 140, 'triangle'), 90); }
      else return false;
      return true;
    } catch (_) { return false; }
  }

  /* ---- emoji skin tone ---- */
  const TONES = { '': '', light: '\u{1F3FB}', 'medium-light': '\u{1F3FC}', medium: '\u{1F3FD}', 'medium-dark': '\u{1F3FE}', dark: '\u{1F3FF}' };
  function applySkin(root) {
    const tone = TONES[prefs.skin] || ''; if (!tone) return;
    (root || document).querySelectorAll('.emoji-panel .emoji-cell:not([data-vntone])').forEach(c => {
      c.dataset.vntone = '1';
      const cps = [...c.textContent.replace(/\uFE0F/g, '')];
      if (cps.length === 1 && /\p{Emoji_Modifier_Base}/u.test(cps[0])) { c.textContent = cps[0] + tone; c.setAttribute('aria-label', c.textContent); }
    });
  }
  function hookEmoji() {
    if (!window.VNUI || !VNUI.emojiPanel || VNUI.emojiPanel.__vn) return;
    const o = VNUI.emojiPanel;
    VNUI.emojiPanel = function (...a) { const r = o.apply(this, a); setTimeout(() => applySkin(document), 0); return r; };
    VNUI.emojiPanel.__vn = true;
  }

  /* ---- AI helpers: smart replies + tone check (only when tapped) ---- */
  function addAiButton() {
    const old = $('vnproAi'); if (old) old.remove();   /* v10: AI helpers live in the message long-press menu now */
    return;
    const pill = document.querySelector('.composer .vn-pill'); if (!pill || $('vnproAi') || !prefs.aiTools) return;
    const b = document.createElement('button'); b.id = 'vnproAi'; b.type = 'button'; b.className = 'icon-btn composer-hide-recording'; b.title = 'AI help'; b.setAttribute('aria-label', 'AI help: suggest replies or check tone'); b.innerHTML = '<span aria-hidden="true">✨</span>';
    b.onclick = e => { e.stopPropagation(); aiMenu(b); };
    const emoji = $('emojiBtn'); emoji ? emoji.before(b) : pill.appendChild(b);
  }
  function aiMenu(anchor) {
    let m = $('vnproAiMenu'); if (m) { m.remove(); return; }
    m = document.createElement('div'); m.id = 'vnproAiMenu'; m.className = 'vnpro-aimenu';
    m.innerHTML = '<button type="button" data-k="reply">💬 Suggest replies</button><button type="button" data-k="tone">🎭 Check my tone</button><small>Sends the text to the AI only when you tap.</small>';
    document.body.appendChild(m);
    const r = anchor.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(innerWidth - 230, r.left - 90)) + 'px'; m.style.bottom = (innerHeight - r.top + 8) + 'px';
    const off = e => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', off, true); } };
    setTimeout(() => document.addEventListener('click', off, true), 0);
    m.onclick = async e => { const k = e.target.closest('button')?.dataset.k; if (!k) return; m.remove(); document.removeEventListener('click', off, true); k === 'reply' ? aiReplies() : aiTone(); };
  }
  async function aiReplies() {
    if (typeof callAI !== 'function') return toast('AI is not available.');
    const recent = currentMessages.filter(x => x.content && !x.is_deleted && !/^\[vn-/.test(x.content)).slice(-6);
    if (!recent.length) return toast('Nothing to reply to yet.');
    const convo = recent.map(x => (x.sender_id === me().id ? 'Me: ' : 'Them: ') + x.content.slice(0, 300)).join('\n');
    toast('Thinking…');
    try {
      const out = await callAI(`Chat so far:\n${convo}\n\nWrite exactly 3 short, natural replies I could send next, in the same language as the chat. Answer ONLY with a JSON array of 3 strings.`);
      const arr = JSON.parse((out.match(/\[[\s\S]*\]/) || ['[]'])[0]).filter(s => typeof s === 'string').slice(0, 3);
      if (!arr.length) throw new Error('empty');
      showChips(arr);
    } catch (e) { logErr('ai-replies', e); toast('Could not get suggestions right now.'); }
  }
  function showChips(arr) {
    let bar = $('vnproChips'); if (bar) bar.remove();
    bar = document.createElement('div'); bar.id = 'vnproChips'; bar.className = 'vnpro-chips';
    bar.innerHTML = arr.map(s => `<button type="button">${esc(s)}</button>`).join('') + '<button type="button" class="x" aria-label="Dismiss">✕</button>';
    document.querySelector('.composer').before(bar);
    bar.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (!b.classList.contains('x')) { const i = $('messageInput'); i.value = b.textContent; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); } bar.remove(); };
  }
  async function aiTone() {
    const text = ($('messageInput').value || '').trim();
    if (!text) return toast('Type a message first, then check its tone.');
    if (typeof callAI !== 'function') return toast('AI is not available.');
    toast('Checking tone…');
    try {
      const out = await callAI(`Describe the tone of this message in at most 8 words (e.g. "friendly but a bit blunt"), then on a new line give one short suggestion if it could be taken the wrong way, otherwise say "Reads well." Message:\n"""${text.slice(0, 600)}"""`);
      const card = document.createElement('div'); card.className = 'vnpro-tonecard'; card.setAttribute('role', 'status');
      card.innerHTML = `<b>Tone</b><div>${esc(out).replace(/\n/g, '<br>')}</div>`; document.body.appendChild(card); setTimeout(() => card.remove(), 7000); card.onclick = () => card.remove();
    } catch (e) { logErr('ai-tone', e); toast('Could not check the tone right now.'); }
  }


  /* ---- AI catch-up + helpers, reached from the long-press menu (no button in the message box) ---- */
  const aiRows = () => currentMessages.filter(x => x.content && !x.is_deleted && !/^\[vn-/.test(x.content));
  const otherName = () => { try { return (currentConversation && (currentConversation.name || currentConversation.display_name)) || 'Them'; } catch (_) { return 'Them'; } };
  function aiResultSheet(title, body) {
    const U = window.VNUpgrade; if (U && U.showAiResultModal) { U.showAiResultModal(title, body); return true; }
    toast(body); return false;
  }
  function aiSetResult(text) { const el = $('aiActionResultBody'); if (el) el.textContent = text; }
  async function aiCatchUp(kind, fromMsg) {
    if (typeof callAI !== 'function') return toast('AI is not available.');
    const rows = aiRows(); if (!rows.length) return toast('There is nothing to catch up on yet.');
    let slice = [], title = 'Catch-up';
    const mine = me() && me().id;
    if (kind === 'here' && fromMsg) {
      const i = rows.findIndex(x => x.id === fromMsg.id); slice = rows.slice(Math.max(0, i)).slice(-80); title = 'Catch-up from this message';
    } else if (kind === 'chat') {
      slice = rows.slice(-120); title = 'Chat summary';
    } else {
      let cut = 0; try { if (unreadSnap.id && currentConversation && unreadSnap.id === currentConversation.id && unreadSnap.at) cut = new Date(unreadSnap.at).getTime(); } catch (_) {}
      slice = cut ? rows.filter(x => x.sender_id !== mine && new Date(x.created_at).getTime() > cut) : [];
      if (slice.length) { const first = rows.indexOf(slice[0]); slice = rows.slice(first).slice(-80); title = 'Catch-up on unread messages'; }
      else { slice = rows.slice(-30); title = 'Catch-up on the latest messages'; }
    }
    if (!slice.length) return toast('There is nothing to catch up on yet.');
    const who = otherName();
    let transcript = slice.map(x => `${x.sender_id === mine ? 'Me' : who}: ${String(x.content).replace(/\s+/g, ' ').slice(0, 400)}`).join('\n');
    if (transcript.length > 14000) transcript = transcript.slice(-14000);
    aiResultSheet(title, 'Reading the conversation…');
    try {
      const out = await callAI(`You are helping me catch up on a chat. "Me" is the person asking; "${who}" is the other person.\nWrite a short catch-up in the same language as the chat, using this layout (skip a heading that has nothing under it):\nWhat happened: 2-4 short bullet points\nFor me: questions or requests aimed at me\nTo do: anything that needs action, with dates or times if mentioned\nOnly use what is in the chat. Do not invent anything.\n\nChat:\n${transcript}`);
      aiSetResult(String(out).replace(/\*\*/g, '').trim());
    } catch (e) { logErr('ai-catchup', e); aiSetResult((e && e.message) || 'Could not catch you up right now. Please try again.'); }
  }
  const aiChatActions = msg => [
    { label: 'Catch me up', sub: 'Unread or latest messages', run: () => aiCatchUp('unread', msg) },
    { label: 'Catch up from here', sub: 'From this message onward', run: () => aiCatchUp('here', msg) },
    { label: 'Summarize this chat', sub: 'Last 120 messages', run: () => aiCatchUp('chat', msg) },
    { label: 'Suggest replies', sub: 'Three ideas you can tap', run: () => aiReplies() },
    { label: 'Check my tone', sub: 'Uses the text in the message box', run: () => aiTone() }
  ];

  /* ---- global search: filters + open result ---- */
  const sf = { sender: 'any', range: 'any' };
  function searchFilters() { return { ...sf, me: me() && me().id }; }
  function initSearchFilters() {
    const box = document.querySelector('#searchModal .search-box'); if (!box || $('vnproSF')) return;
    const f = document.createElement('div'); f.id = 'vnproSF'; f.className = 'vnpro-sf';
    f.innerHTML = `<label>From <select id="vnproSFs"><option value="any">Anyone</option><option value="me">Me</option><option value="them">Them</option></select></label><label>When <select id="vnproSFr"><option value="any">Any time</option><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select></label>`;
    box.after(f);
    const go = () => { sf.sender = $('vnproSFs').value; sf.range = $('vnproSFr').value; $('globalSearchInput').dispatchEvent(new Event('input')); };
    $('vnproSFs').onchange = go; $('vnproSFr').onchange = go;
    $('searchResults').addEventListener('click', e => {
      const it = e.target.closest('[data-search-conv]'); if (!it) return;
      $('searchModal').classList.remove('show'); const cid = it.dataset.searchConv, mid = it.dataset.searchMsg;
      Promise.resolve(openConversation(cid)).then(() => setTimeout(() => jumpToMessage(mid), 700));
    });
  }

  /* =========================================================
     4. PERFORMANCE
  ========================================================= */
  const isSlowDevice = () => (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || (navigator.connection && navigator.connection.saveData);
  const cellular = () => { const c = navigator.connection; return !!c && (c.saveData || c.type === 'cellular' || /(^|-)2g$|3g/.test(c.effectiveType || '')); };
  const shouldHoldImages = () => prefs.dataSaver === 'always' || (prefs.dataSaver === 'cellular' && cellular());

  const rel = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  let io = null;
  function mediaObserver() {
    if (!('IntersectionObserver' in window)) return null;
    return io || (io = new IntersectionObserver(es => {
      es.forEach(en => {
        const img = en.target;
        if (en.isIntersecting) { if (img.dataset.vnRel) { img.src = img.dataset.vnRel; delete img.dataset.vnRel; img.style.width = img.style.height = ''; } }
        else if (prefs.releaseMedia && img.complete && img.naturalWidth && img.src && !img.src.startsWith('data:') && !img.dataset.vnRel && img.closest('#messages')) {
          img.style.width = img.clientWidth + 'px'; img.style.height = img.clientHeight + 'px'; img.dataset.vnRel = img.src; img.src = rel;
        }
      });
    }, { rootMargin: '1600px 0px' }));
  }
  function hookLazy() {
    wrapGlobal('observeLazyImage', orig => function (img, ...r) {
      if (!shouldHoldImages() || !img.dataset.src) return orig.call(this, img, ...r);
      img.hidden = true; img.dataset.vnHeld = '1';
      setTimeout(() => {
        if (!img.parentNode) return;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'vnpro-dl'; b.innerHTML = '<span aria-hidden="true">⬇</span> Tap to download photo';
        b.onclick = e => { e.stopPropagation(); img.hidden = false; img.src = img.dataset.src; delete img.dataset.vnHeld; b.remove(); const o = mediaObserver(); o && o.observe(img); };
        img.before(b);
      }, 0);
    });
  }
  function decorateImages() {
    const obs = mediaObserver();
    document.querySelectorAll('#messages img.message-media:not([data-vnimg])').forEach(img => {
      img.dataset.vnimg = '1'; img.decoding = 'async';
      if (img.dataset.vnHeld) return;
      obs && obs.observe(img);
    });
    document.querySelectorAll('#messages video:not([data-vnvid])').forEach(v => { v.dataset.vnvid = '1'; v.preload = 'none'; });
  }

  /* =========================================================
     5. LOOK & ACCESSIBILITY (CSS classes on <html>)
  ========================================================= */
  function applyLook() {
    const h = document.documentElement, c = h.classList;
    const lite = prefs.lite === 'on' || (prefs.lite === 'auto' && isSlowDevice());
    c.toggle('vnpro-lite', !!lite);
    c.toggle('vnpro-big', !!prefs.bigTargets);
    c.toggle('vnpro-hc', !!prefs.highContrast);
    try { c.toggle('vnpro-nomotion', !!(window.VNX && VNX.motionReduced && VNX.motionReduced())); } catch (_) {}
    [...c].filter(x => /^vnpro-(bubble|font)-/.test(x)).forEach(x => c.remove(x));
    c.add('vnpro-bubble-' + prefs.bubble, 'vnpro-font-' + prefs.font);
  }
  let darkState = null;
  function scheduleDark() {
    if (!prefs.autoDark) { darkState = null; return; }
    const [fh, fm] = prefs.darkFrom.split(':').map(Number), [th, tm] = prefs.darkTo.split(':').map(Number);
    const now = new Date(), cur = now.getHours() * 60 + now.getMinutes(), a = fh * 60 + fm, b = th * 60 + tm;
    const night = a <= b ? (cur >= a && cur < b) : (cur >= a || cur < b);
    if (night !== darkState) { darkState = night; try { setThemePreference(night ? 'dark' : 'light'); } catch (_) {} }
  }
  function a11yLabels(root) {
    (root || document).querySelectorAll('button:not([aria-label]), [role="button"]:not([aria-label]), a:not([aria-label])').forEach(b => {
      if (b.textContent.trim().replace(/[‹›×⋮✕]/g, '').length > 0 && !/^[‹›×⋮✕]$/.test(b.textContent.trim())) return;
      const map = { '‹': 'Back', '×': 'Close', '⋮': 'More options', '✕': 'Close' };
      const t = b.title || map[b.textContent.trim()] || (b.id ? b.id.replace(/(Btn|Button)$/, '').replace(/([A-Z])/g, ' $1').trim() : '') || (b.querySelector('svg title') || {}).textContent;
      if (t) b.setAttribute('aria-label', t[0].toUpperCase() + t.slice(1));
    });
    document.querySelectorAll('[id*="oast"]:not([aria-live]), .toast:not([aria-live])').forEach(t => { t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); });
  }

  /* ---- hide message previews in notifications ---- */
  function hookNotifyPreview() {
    wrapGlobal('notifyIncomingMessage', orig => function (msg, ...r) {
      if (prefs.hideNotifPreview && msg) msg = { ...msg, content: 'New message', message_type: 'text', attachment_url: null };
      return orig.call(this, msg, ...r);
    });
  }
  async function pushPrefsToSW() {
    try { const reg = await navigator.serviceWorker.ready; reg.active && reg.active.postMessage({ type: 'SET_HIDE_PREVIEW', value: !!prefs.hideNotifPreview }); } catch (_) {}
  }

  /* ---- install prompt (one gentle banner) ---- */
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', e => { installEvt = e; });
  function maybeInstallBanner() {
    return; /* v63: replaced by js/vn-v63-install.js */
    if (prefs.installDismissed || matchMedia('(display-mode: standalone)').matches || navigator.standalone || $('vnproInstall')) return;
    const visits = (lsGet('vnpro_visits', 0)) + 1; lsSet('vnpro_visits', visits); if (visits < 3) return;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    setTimeout(() => {
      if (!installEvt && !ios) return;
      const b = document.createElement('div'); b.id = 'vnproInstall'; b.className = 'floating-banner vnpro-install';
      b.innerHTML = ios ? '<span>Install VNmessenger: tap Share, then “Add to Home Screen”.</span><button type="button" data-k="x">Got it</button>' : '<span>Install VNmessenger for faster start and alerts when the app is closed.</span><button type="button" data-k="i">Install</button><button type="button" data-k="x" aria-label="Dismiss">✕</button>';
      b.onclick = async e => { const k = e.target.dataset.k; if (!k) return; if (k === 'i' && installEvt) { installEvt.prompt(); installEvt = null; } P.set('installDismissed', Date.now()); b.remove(); };
      document.body.appendChild(b);
    }, 20000);
  }

  /* =========================================================
     BOOT
  ========================================================= */
  let mo = null;
  function observeUI() {
    let t = null;
    const run = () => {
      safe(decorateChatList)(); safe(placeSeparator)(); safe(decorateVoice)(); safe(decorateImages)(); safe(a11yLabels)(); safe(addChatSearchButton)(); safe(addAiButton)(); safe(applySkin)(); safe(initSearchFilters)(); safe(ensureCallUI)();
      const sk = $('messages') && $('messages').querySelector('[data-message-id]'); if (sk) $('messages').querySelectorAll('.vnpro-skel').forEach(x => x.remove());
    };
    mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(run, 60); });
    mo.observe(document.body, { childList: true, subtree: true });
    run();
  }

  function boot() {
    applyLook();
    safe(patchStorage)(); safe(hookGuard)(); safe(patchRTC)(); safe(hookCalls)();
    safe(hookVoice)(); safe(hookOpenConversation)(); safe(hookSound)(); safe(hookEmoji)(); safe(hookLazy)(); safe(hookNotifyPreview)();
    safe(startRealtimeMeter)(); safe(initSwipe)(); safe(initPinDrag)(); safe(observeUI)(); safe(maybeInstallBanner)();
    setTimeout(() => { safe(pushPrefsToSW)(); }, 1500);
    setInterval(() => { if (!document.hidden) safe(callTick)(); }, 3000);
    setInterval(safe(scheduleDark), 60000); scheduleDark();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { safe(dailyHousekeeping)(); safe(scheduleDark)(); } });
    let tries = 0; const wait4 = setInterval(() => { if (me() || ++tries > 60) { clearInterval(wait4); if (me()) { safe(dailyHousekeeping)(); } } }, 1500);
    if (window.VNX && VNX.onChange) VNX.onChange(() => { applyLook(); decorateVoice(); });
    window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', applyLook);
  }
  function hookCalls() {
    wrapGlobal('createPeerConnection', orig => function (...a) { const r = orig.apply(this, a); try { onPeerConnection(); } catch (e) { logErr('pc-hook', e); } return r; });
  }

  window.VNPro = {
    P, prefs: () => prefs, usage, keepalive, pruneOldMedia, rt: () => rt,
    uploadedSize: f => (uploaded.get(f) || {}).size, uploadedType: f => (uploaded.get(f) || {}).type,
    onCallSignal, searchFilters, jumpToMessage, playToneChoice, aiChatActions, aiCatchUp,
    guard: () => guard, refreshGuard, guardStopped, LIMITS,
    blockText: () => { if (guardStopped() && prefs.stopText) { toast('Sending is paused: the free plan is almost full. Free up space first.', 'error'); return true; } return false; },
    errors: () => errLog.slice(), clearErrors: () => { errLog = []; lsSet(LOG_KEY, errLog); },
    pushPrefsToSW, logErr, scheduleDark, applyLook, applySkin,
    archivedCount: () => archived.length, pinned: () => pins.slice(),
    swipeActionFor, runSwipe, initSwipe, initPinDrag, decorateChatList,
    isSlowDevice, cellular, pathFromUrl
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
