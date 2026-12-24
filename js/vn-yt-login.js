/* =========================================================
   VNmessenger v150 - OPTIONAL "Connect YouTube" (Settings > Account > YouTube).
   Login is never required. Connecting unlocks: (1) Shorts from channels you subscribe to inside Reels, (2) a YouTube song queue for Scroll music (your liked songs + new music from channels you
   subscribe to). YouTube songs are NEVER put in the Music home/hero, the taste engines or the history: only Scroll music and search use YouTube, (3) it is remembered on the server (table vn_yt_link, refresh token
   encrypted) so you never sign in again, on any phone, until you disconnect.
   Uses Google's device-code flow (works inside the Android WebView, where normal Google sign-in pages are blocked). Tokens stay on the server.
   Backend: Edge Function `yt-link` (supabase/functions/yt-link). Settings keys (synced with the account by vn-sync): vn_ytl_reels, vn_ytl_songs.
   Device-only: vn_meter_ytl (last check time), vn_meter_ytl_feed, vn_meter_ytl_applied.
========================================================= */
(function () {
  'use strict';
  if (window.VNYouTube) return;
  var W = window, HOUR = 36e5;
  var lsGet = function (k) { try { return localStorage.getItem(k); } catch (_) { return null; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); } catch (_) {} };
  var S = { linked: false, configured: true, email: '', name: '', picture: '', subs: 0, syncedAt: '', loaded: false, busy: false, err: '' };
  var listeners = [];
  function emit() { listeners.forEach(function (f) { try { f(S); } catch (_) {} }); }
  var optOn = function (k) { return lsGet(k) !== '0'; };           /* both switches default ON once connected */

  /* app.js declares these as top-level consts, so they are read directly (no eval: the site's CSP does not allow it) */
  var G = {
    SUPABASE_URL: function () { try { return typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : null; } catch (_) { return null; } },
    SUPABASE_ANON_KEY: function () { try { return typeof SUPABASE_ANON_KEY !== 'undefined' ? SUPABASE_ANON_KEY : null; } catch (_) { return null; } },
    supabaseClient: function () { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (_) { return null; } }
  };
  function g(name) { return G[name] ? G[name]() : null; }
  function endpoint() { var u = g('SUPABASE_URL'); return u ? u + '/functions/v1/yt-link' : ''; }
  async function token() { var c = g('supabaseClient'); if (!c || !c.auth) return ''; try { var r = await c.auth.getSession(); return (r && r.data && r.data.session && r.data.session.access_token) || ''; } catch (_) { return ''; } }
  async function call(action, extra) {
    var ep = endpoint(), t = await token();
    if (!ep) return { ok: false, code: 'config' };
    if (!t) return { ok: false, code: 'signin' };
    var ctl = typeof AbortController === 'function' ? new AbortController() : null, to = setTimeout(function () { try { ctl && ctl.abort(); } catch (_) {} }, 25000);
    try {
      var r = await fetch(ep, { method: 'POST', signal: ctl ? ctl.signal : undefined, headers: { 'Content-Type': 'application/json', apikey: g('SUPABASE_ANON_KEY') || '', Authorization: 'Bearer ' + t }, body: JSON.stringify(Object.assign({ action: action }, extra || {})) });
      clearTimeout(to);
      if (r.status === 404) return { ok: false, code: 'missing' };
      var j = await r.json().catch(function () { return null; });
      return j && typeof j === 'object' ? j : { ok: false, code: 'upstream' };
    } catch (_) { clearTimeout(to); return { ok: false, code: 'net' }; }
  }
  function take(j) {
    if (!j) return;
    if ('configured' in j) S.configured = !!j.configured;
    if ('linked' in j) { S.linked = !!j.linked; S.email = j.email || ''; S.name = j.name || ''; S.picture = j.picture || ''; S.subs = j.subs || 0; S.syncedAt = j.syncedAt || S.syncedAt; if (!j.linked) S.syncedAt = ''; }
    S.loaded = true; emit();
  }
  var MSG = { config: 'YouTube login is not set up on the server yet.', missing: 'The yt-link function is not deployed yet.', signin: 'Sign in to VNmessenger first.', net: 'No connection. Try again.', quota: 'YouTube is busy today. Try again later.', relink: 'YouTube access expired. Connect again.', access_denied: 'You cancelled on Google. Nothing was connected.', expired_token: 'The code expired. Start again.' };
  var say = function (j) { return (j && (MSG[j.code] || j.error)) || 'Something went wrong. Try again.'; };

  /* ---------------- status / sync / apply ---------------- */
  async function refresh() { var j = await call('status'); if (j && j.ok) take(j); else { S.err = say(j); S.loaded = true; emit(); } lsSet('vn_meter_ytl', String(Date.now())); return S; }

  async function sync(force) {
    if (!S.linked || S.busy) return S; S.busy = true; emit();
    var j = await call('sync', { force: !!force });
    S.busy = false;
    if (j && j.ok) { take(j); S.err = ''; songsCache = null; } else { S.err = say(j); if (j && j.code === 'relink') { S.linked = false; } }
    emit(); return S;
  }
  async function feed(force) {
    if (!S.linked || !optOn('vn_ytl_reels')) return 0;
    var last = +lsGet('vn_meter_ytl_feed') || 0; if (!force && Date.now() - last < 25 * 60e3) return 0;
    if (feedBusy) return feedBusy; var run = (async function () {
      var j = await call('feed', { channels: 15 });
      /* v151: the 25 minute pause starts only after an ANSWER; a failed call is retried after 2 minutes (it used to wait 25 minutes and show nothing) */
      if (!j || !j.ok) { S.feedErr = (j && j.code) || 'net'; lsSet('vn_meter_ytl_feed', String(Date.now() - 23 * 60e3)); if (j && j.code === 'relink') { S.linked = false; emit(); } else emit(); return 0; }
      S.feedErr = ''; lsSet('vn_meter_ytl_feed', String(Date.now()));
      if (!j.items || !j.items.length) return 0;
      var n = 0; try { var E = W.VNReels && W.VNReels._engine; if (E) { n = E.ingest(j.items); if (n && E.rebuildUpcoming) E.rebuildUpcoming(); } } catch (_) {}
      return n;
    })();
    feedBusy = run; try { return await run; } finally { feedBusy = null; }
  }
  var feedBusy = null;

  /* queue for Scroll music only (vn-music135.js). Cached 20 min; every call to the server rotates which subscribed channels are read. */
  var songsCache = null;
  async function songs(force) {
    if (!S.linked || !optOn('vn_ytl_songs')) return [];
    if (!force && songsCache && Date.now() - songsCache.t < 20 * 60e3) return songsCache.items.slice();
    var j = await call('songs', { channels: 10 }); if (!j || !j.ok) return [];
    var items = (j.items || []).filter(function (x) { return x && /^[\w-]{11}$/.test(x.id || ''); });
    songsCache = { t: Date.now(), items: items }; return items.slice();
  }

  /* ---------------- connect sheet ---------------- */
  var CSS = '.vnytl{position:fixed;inset:0;z-index:100000;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.55)}.vnytl-c{width:min(520px,100%);box-sizing:border-box;background:var(--vn-surface,#1c1c1e);color:var(--vn-text,#f2f2f7);border-radius:20px 20px 0 0;padding:20px 20px calc(20px + env(safe-area-inset-bottom,0px));font:15px/1.45 system-ui,sans-serif}.vnytl-c h3{margin:0 0 6px;font-size:19px}.vnytl-c p{margin:0 0 12px;opacity:.85}.vnytl-c ul{margin:0 0 14px;padding-left:18px;opacity:.9}.vnytl-code{font:700 30px/1.2 ui-monospace,monospace;letter-spacing:3px;text-align:center;padding:14px;margin:10px 0;border-radius:12px;background:rgba(127,127,127,.18);user-select:all}.vnytl-b{display:block;width:100%;box-sizing:border-box;border:0;border-radius:12px;padding:13px;font:600 15px system-ui;margin-top:8px;background:#ff3b30;color:#fff;cursor:pointer}.vnytl-b.alt{background:rgba(127,127,127,.2);color:inherit}.vnytl-e{color:#ff6b6b;margin:6px 0}.vnytl-s{font-size:12px;opacity:.65;margin-top:8px}';
  var sheet = null, polling = 0;
  function closeSheet() { polling++; if (sheet) { sheet.remove(); sheet = null; } }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function btn(txt, fn, alt) { var b = el('button', 'vnytl-b' + (alt ? ' alt' : ''), txt); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function render(build) {
    if (!document.getElementById('vnytlCss')) { var st = el('style'); st.id = 'vnytlCss'; st.textContent = CSS; document.head.appendChild(st); }
    if (!sheet) { sheet = el('div', 'vnytl'); sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); }); document.body.appendChild(sheet); }
    var c = el('div', 'vnytl-c'); build(c); sheet.replaceChildren(c);
  }
  function viewIntro(msg) {
    render(function (c) {
      c.append(el('h3', '', 'Connect YouTube'), el('p', '', 'Optional. VNmessenger works fully without it. Connecting unlocks:'));
      var ul = el('ul'); ['Reels from channels you subscribe to', 'Scroll music queues built from your YouTube likes and subscriptions', 'Remembered for good: no signing in again, on any phone'].forEach(function (t) { ul.append(el('li', '', t)); }); c.append(ul);
      c.append(el('div', 'vnytl-s', 'View-only access. We never post, comment or change anything on YouTube, and never read your Gmail. You can disconnect any time.'));
      if (msg) c.append(el('div', 'vnytl-e', msg));
      c.append(btn('Continue with Google', start), btn('Not now', closeSheet, true));
    });
  }
  async function start() {
    render(function (c) { c.append(el('h3', '', 'Getting your code…')); });
    var j = await call('start'); if (!j || !j.ok) return viewIntro(say(j));
    var my = ++polling, until = Date.now() + (j.expires_in || 1800) * 1000, every = Math.max(3, j.interval || 5) * 1000;
    render(function (c) {
      c.append(el('h3', '', 'Enter this code on Google'), el('p', '', 'Open the Google page, sign in, and type the code. Keep this screen open.'));
      c.append(el('div', 'vnytl-code', j.user_code));
      c.append(btn('Copy code and open Google', function () { try { navigator.clipboard && navigator.clipboard.writeText(j.user_code); } catch (_) {} window.open(j.url, '_blank', 'noopener'); }), btn('Cancel', closeSheet, true));
      c.append(el('div', 'vnytl-s', 'Waiting for you to finish on Google…'));
    });
    while (my === polling && Date.now() < until) {
      await new Promise(function (r) { setTimeout(r, every); }); if (my !== polling) return;
      var p = await call('poll', { device_code: j.device_code });
      if (p && p.ok && p.slow) every += 5000;
      if (p && p.ok && p.done) { take(p); viewDone(); sync(true).then(function () { feed(true); }); return; }
      if (p && !p.ok && p.code !== 'net') return viewIntro(say(p));
    }
    if (my === polling) viewIntro(MSG.expired_token);
  }
  function viewDone() {
    render(function (c) {
      c.append(el('h3', '', 'YouTube connected'), el('p', '', (S.email || 'Your account') + ' is linked. It is remembered, so you will not need to sign in again.'));
      c.append(el('div', 'vnytl-s', 'Your Reels feed and the Scroll music queue will start using it in a moment.'), btn('Done', closeSheet));
    });
  }
  function open() { if (S.linked) return viewDone(); viewIntro(S.configured ? '' : MSG.config); }
  async function disconnect() { var j = await call('unlink'); if (j && j.ok) { take({ linked: false }); } else { S.err = say(j); emit(); } return S; }

  /* v151: one button that says in plain words what works and what does not (server key, YouTube login, subscription Shorts, songs) */
  async function check() {
    var L = [], rf = W.VNReelsFeed ? await W.VNReelsFeed.recheck() : { ok: false, code: 'config' };
    L.push(rf && rf.ok ? (rf.youtube ? 'Reels server: working, YouTube key found.' : 'Reels server: reachable, but no YouTube key is set (public channel feeds only).') : 'Reels server: ' + ({ missing: 'reels-feed is not deployed.', gateway: 'refused the app (deploy with --no-verify-jwt).', net: 'no connection.', config: 'no backend address.' }[rf && rf.code] || 'not answering.'));
    var st = await call('status');
    if (!st || !st.ok) L.push('YouTube login: ' + say(st));
    else if (!st.configured) L.push('YouTube login: server secrets GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / YT_TOKEN_KEY are not set.');
    else if (!st.linked) L.push('YouTube login: ready, not connected yet.');
    else {
      take(st); L.push('YouTube login: connected' + (st.email ? ' (' + st.email + ')' : '') + ', ' + (st.subs || 0) + ' subscriptions.');
      var f = await call('feed', { channels: 6 }); L.push(f && f.ok ? 'Subscription Shorts: ' + ((f.items || []).length ? (f.items || []).length + ' found.' : (f.note === 'no_subs' ? 'no subscriptions synced yet (tap Sync now).' : 'none new right now.')) : 'Subscription Shorts: ' + say(f));
      var sg = await call('songs', { channels: 6 }); L.push(sg && sg.ok ? 'YouTube songs: ' + (sg.items || []).length + ' ready for Scroll music.' : 'YouTube songs: ' + say(sg));
    }
    var m = L.join('\n'); if (typeof W.vnAlert === 'function') W.vnAlert('Reels and YouTube check\n' + m); return m;
  }

  /* ---------------- Settings > Account > YouTube ---------------- */
  function settings() {
    var VS = W.VNSettings; if (!VS || !VS.inject || !VS.rowEl || !VS.toggle) return false;
    var main = VS.rowEl({ icon: 'user', title: 'Connect YouTube', sub: 'Optional. Your subscriptions in Reels and a YouTube queue for Scroll music.', end: '›', onClick: function () { open(); }, data: { vnytl: 'main' } });
    var sw1 = VS.toggle({ icon: 'sparkle', title: 'Show my YouTube feed in Reels', sub: 'Shorts from channels you subscribe to', get: function () { return optOn('vn_ytl_reels'); }, set: function (v) { lsSet('vn_ytl_reels', v ? '1' : '0'); if (v) feed(true); return true; }, data: { vnytl: 'reels' } });
    var sw2 = VS.toggle({ icon: 'music', title: 'Use YouTube in Scroll music', sub: 'Songs you liked and new music from your subscriptions become the scroll queue. Not shown on the Music home', get: function () { return optOn('vn_ytl_songs'); }, set: function (v) { lsSet('vn_ytl_songs', v ? '1' : '0'); songsCache = null; return true; }, data: { vnytl: 'songs' } });
    var syn = VS.rowEl({ icon: 'bolt', title: 'Sync now', sub: 'Refresh subscriptions and liked songs', end: '›', onClick: function () { sync(true).then(function () { feed(true); }); }, data: { vnytl: 'sync' } });
    var chk = VS.rowEl({ icon: 'gauge', title: 'Check Reels and YouTube', sub: 'Tests the server, your login, subscription Shorts and songs', end: '›', onClick: function () { check(); }, data: { vnytl: 'check' } });
    var off = VS.rowEl({ icon: 'lock', title: 'Disconnect YouTube', sub: 'Removes the saved login from the server', end: '›', onClick: async function () { if ((await window.vnConfirm('Disconnect YouTube? Your VNmessenger account and settings stay.', { danger: true, confirmText: 'Disconnect' }))) disconnect(); }, data: { vnytl: 'off' } });
    var ok = VS.inject('account', { heading: 'YouTube (optional)', marker: 'ytlogin', keywords: 'youtube login google connect reels feed subscriptions music taste', rows: [main, sw1, sw2, syn, chk, off] });
    if (!ok) return false;
    var paint = function () {
      var t = main.querySelector('.vns-title'), s = main.querySelector('.vns-sub');
      if (t) t.textContent = S.linked ? 'YouTube connected' : 'Connect YouTube';
      if (s) s.textContent = S.err ? S.err : S.busy ? 'Syncing…' : S.linked ? (S.email || 'Linked') + (S.subs ? ' · ' + S.subs + ' subscriptions' : '') : 'Optional. Your subscriptions in Reels and a YouTube queue for Scroll music.';
      [sw1, sw2, syn, off].forEach(function (r) { r.hidden = !S.linked; });   /* the check row stays visible: it also explains a missing server setup */
    };
    listeners.push(paint); paint(); return true;
  }

  /* ---------------- start-up and Reels hook ---------------- */
  function hookReels() {
    var R = W.VNReels; if (!R || !R.open || R.open._ytl) return !!(R && R.open && R.open._ytl);
    var o = R.open; var w = function () { var r = o.apply(this, arguments); try { feed(false); } catch (_) {} return r; }; w._ytl = 1; R.open = w; return true;
  }
  function boot() {
    var tries = 0, iv = setInterval(function () { tries++; var a = settings(), b = hookReels(); if ((a && b) || tries > 40) clearInterval(iv); }, 750);
    setTimeout(async function () {
      var last = +lsGet('vn_meter_ytl') || 0;
      if (Date.now() - last < 6 * HOUR && S.loaded) return;
      await refresh();
      if (S.linked) { await sync(false); feed(false); }
    }, 5000);
  }
  W.VNYouTube = { open: open, state: function () { return Object.assign({}, S); }, refresh: refresh, sync: sync, feed: feed, check: check, disconnect: disconnect, onChange: function (f) { listeners.push(f); }, songs: songs };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
