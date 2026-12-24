/* v134 - Playback guard: keeps music playing and keeps the person informed through several independent routes.
   Route 1  Media Session (lock screen / notification shade)      - already in vn-music-core.js, untouched
   Route 2  Silent keep-alive + Audio Session 'playback' + wake lock - already in vn-music-core.js, untouched
   Route 3  (new) Interruption recovery: if the phone / another app / the browser pauses the music and the person did not, try to resume (once per
            event, again when the app comes back to the front, again when the audio session turns active)
   Route 4  (new) Service-worker notification:  "Music paused - Resume" when recovery fails while the app is in the background, and an optional
            "Now playing" backup card with Prev / Play-Pause / Next for browsers where Media Session shows nothing
   Route 5  (new) Tab title ticker ("▶ Song - Artist") for desktop tabs, and an in-app banner when a tap is needed
   Nothing here changes how songs are chosen, fetched or queued. */
(function () {
  'use strict';
  var W = window, D = document, nav = navigator, now = Date.now;
  var st = { want: false, userAt: 0, intAt: 0, tries: 0, note: '', baseTitle: '', lastKey: '', alerted: 0 };
  function X() { return W.VNX || null; }
  function prefOf(k, d) { try { var x = X(); var v = x ? x.get(k) : undefined; return v === undefined ? d : v; } catch (_) { return d; } }
  function M() { return W.VNMusic || null; }
  function playing() { try { return !!(M() && M().playing()); } catch (_) { return false; } }
  function curTrack() { try { return M() && M().cur ? M().cur() : null; } catch (_) { return null; } }
  function toast(t, k) { try { (X() && X().toast ? X().toast : W.toast || function () {})(t, k); } catch (_) {} }
  var hasMS = 'mediaSession' in nav;

  /* ---- who paused? Anything that goes through the app's own buttons, the lock screen or a notification action counts as the person ---- */
  function userNow() { st.userAt = now(); st.want = false; }
  if (hasMS && nav.mediaSession.setActionHandler && !nav.mediaSession.__vnGuard) {
    var orig = nav.mediaSession.setActionHandler.bind(nav.mediaSession);
    nav.mediaSession.setActionHandler = function (a, f) {
      if (typeof f === 'function' && /^(pause|stop|nexttrack|previoustrack|seekto)$/.test(a)) { var g = f; f = function () { userNow(); return g.apply(this, arguments); }; }
      return orig(a, f);
    };
    nav.mediaSession.__vnGuard = 1;
  }
  function wrapApi() {
    var m = M(); if (!m || m.__guard) return !!(m && m.__guard);
    ['pause', 'stop', 'next', 'prev', 'jump', 'setQueue', 'toggle'].forEach(function (n) { var f = m[n]; if (typeof f !== 'function') return; m[n] = function () { userNow(); return f.apply(this, arguments); }; });
    m.__guard = 1; return true;
  }

  /* ---- route 3: interruption recovery ---- */
  function tryPlay(why) {
    var m = M(); if (!m || playing() || !curTrack()) return Promise.resolve(false);
    st.tries++;
    try { var r = m.play(); return Promise.resolve(r).then(function () { return new Promise(function (res) { setTimeout(function () { res(playing()); }, 900); }); }, function () { return false; }); } catch (_) { return Promise.resolve(false); }
  }
  function onInterrupted() {
    if (!prefOf('musicGuardResume', true) || !curTrack()) return;
    st.want = true; st.intAt = now(); st.tries = 0; var at = st.intAt;
    setTimeout(function () {
      if (st.intAt !== at || !st.want || playing()) return;
      tryPlay('auto').then(function (ok) {
        if (st.intAt !== at || ok || !st.want) return;
        if (D.hidden) notifyPaused(); else banner();
      });
    }, 1200);
  }
  function resumeIfWanted(src) {
    if (!st.want || playing() || now() - st.intAt > 10 * 60e3) return;
    tryPlay(src).then(function (ok) { if (ok) { st.want = false; closeNote('vn-music-alert'); hideBanner(); } else if (!D.hidden) banner(); });
  }
  D.addEventListener('visibilitychange', function () { if (!D.hidden) { resumeIfWanted('visible'); syncNow(); } else syncNow(); });
  W.addEventListener('focus', function () { resumeIfWanted('focus'); });
  W.addEventListener('pageshow', function () { resumeIfWanted('pageshow'); });
  try { if (nav.audioSession && nav.audioSession.addEventListener) nav.audioSession.addEventListener('statechange', function () { if (nav.audioSession.state === 'active') resumeIfWanted('audiosession'); }); } catch (_) {}

  /* ---- route 5: banner + title ---- */
  var bn = null;
  function banner() {
    if (bn || !D.body) return; bn = D.createElement('button'); bn.type = 'button'; bn.className = 'vn-pg-banner'; bn.setAttribute('aria-live', 'polite');
    bn.innerHTML = '<span class="vn-pg-dot"></span><span>Music paused. Tap to resume</span>';
    bn.addEventListener('click', function () { userNow(); try { M().play(); } catch (_) {} hideBanner(); });
    D.body.appendChild(bn); setTimeout(hideBanner, 20000);
  }
  function hideBanner() { if (bn) { try { bn.remove(); } catch (_) {} bn = null; } }
  function title() {
    if (!prefOf('musicTitleTicker', true)) { if (st.baseTitle) { D.title = st.baseTitle; st.baseTitle = ''; } return; }
    var c = curTrack();
    if (playing() && c && c.title) { if (!st.baseTitle) st.baseTitle = D.title; D.title = '▶ ' + c.title + (c.artist ? ' · ' + c.artist : ''); }
    else if (st.baseTitle) { D.title = st.baseTitle; st.baseTitle = ''; }
  }

  /* ---- route 4: service-worker notifications ---- */
  function canNotify() { try { return 'Notification' in W && Notification.permission === 'granted' && nav.serviceWorker; } catch (_) { return false; } }
  function reg() { return nav.serviceWorker && nav.serviceWorker.getRegistration ? nav.serviceWorker.getRegistration() : Promise.resolve(null); }
  function show(title, opts) { return reg().then(function (r) { return r && r.showNotification ? r.showNotification(title, opts) : null; }).catch(function () {}); }
  function closeNote(tag) { reg().then(function (r) { return r && r.getNotifications ? r.getNotifications({ tag: tag }) : []; }).then(function (l) { (l || []).forEach(function (n) { try { n.close(); } catch (_) {} }); }).catch(function () {}); }
  function notifyPaused() {
    if (!prefOf('musicInterruptAlert', true) || !canNotify() || now() - st.alerted < 30e3) return; st.alerted = now();
    var c = curTrack() || {};
    show('Music paused', { body: (c.title || 'Your song') + ' was interrupted. Tap Resume to carry on.', tag: 'vn-music-alert', renotify: false, silent: true, icon: 'icons/icon-192.png', badge: 'icons/badge-72.png', data: { vnMusic: 1 }, actions: [{ action: 'resume', title: 'Resume' }] });
  }
  function backupOn() { return prefOf('musicBackupNote', !hasMS); }
  function syncNow() {
    title();
    if (!backupOn() || !canNotify()) { return; }
    var c = curTrack();
    if (!D.hidden || !c) { closeNote('vn-music-now'); return; }
    var key = (c.id || c.title) + ':' + (playing() ? 1 : 0); if (key === st.lastKey) return; st.lastKey = key;
    var cover = c.k === 'y' ? 'https://i.ytimg.com/vi/' + c.id + '/hqdefault.jpg' : (c.cover || 'icons/icon-192.png');
    show((playing() ? '▶ ' : '⏸ ') + (c.title || 'Music'), { body: c.artist || 'VNmessenger Music', tag: 'vn-music-now', renotify: false, silent: true, icon: cover, badge: 'icons/badge-72.png', requireInteraction: false, data: { vnMusic: 1 },
      actions: [{ action: 'prev', title: '⏮' }, { action: 'toggle', title: playing() ? 'Pause' : 'Play' }, { action: 'next', title: '⏭' }] });
  }
  function askPermissionIfNeeded() { try { if ('Notification' in W && Notification.permission === 'default') Notification.requestPermission(); } catch (_) {} }
  function onPref(k) { try { if (k === 'musicBackupNote' || k === 'musicInterruptAlert') askPermissionIfNeeded(); st.lastKey = ''; syncNow(); if (k === 'musicTitleTicker') title(); } catch (_) {} }
  if (nav.serviceWorker) nav.serviceWorker.addEventListener('message', function (ev) {
    var d = ev && ev.data; if (!d || d.type !== 'MUSIC_ACTION') return; var m = M(); if (!m) return;
    try {
      if (d.action === 'toggle') { userNow(); m.toggle(); } else if (d.action === 'next') { userNow(); m.next(false); } else if (d.action === 'prev') { userNow(); m.prev(); }
      else if (d.action === 'resume') { userNow(); m.play(); closeNote('vn-music-alert'); } st.lastKey = '';
    } catch (_) {}
  });

  /* ---- wire up when the music engine exists ---- */
  var wired = false, prevPlaying = false;
  function wire() {
    if (wired || !wrapApi()) return; wired = true; var m = M();
    m.on('state', function () {
      var p = playing();
      if (prevPlaying && !p && now() - st.userAt > 1500) { var c = curTrack(), end = false; try { end = m.dur() > 0 && m.time() >= m.dur() - 1.5; } catch (_) {} if (c && !end) onInterrupted(); }
      if (p) { st.want = false; hideBanner(); closeNote('vn-music-alert'); }
      prevPlaying = p; syncNow();
    });
    m.on('track', function () { st.lastKey = ''; syncNow(); });
    try { if (X() && X().onChange) X().onChange(onPref); } catch (_) {}
  }
  var tries = 0; (function poll() { wire(); if (!wired && ++tries <= 120) setTimeout(poll, 500); })();
  W.VNPlayGuard = { status: function () { return { wired: wired, want: st.want, tries: st.tries, hasMediaSession: hasMS, canNotify: canNotify() }; }, _interrupt: onInterrupted, _userNow: userNow };
})();
