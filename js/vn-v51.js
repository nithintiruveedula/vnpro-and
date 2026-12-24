/* VNmessenger v51 — runtime helpers
   1. Reliable online dot (Realtime Presence; the database flag is only a fallback)
   2. VNHub quick links (replaces the old "Together" tab in People)
   3. Long-press menu fallback for messages at the top of the screen
   4. Chat settings re-apply live (wallpaper, bubble colour) when changed
   5. Login screen wording / icons aligned with the reference
   Everything is guarded: if something it hooks is missing, it does nothing. */
(function () {
  'use strict';
  if (window.VN51) return;
  var root = document.documentElement;
  var $ = function (id) { return document.getElementById(id); };
  function sb() { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (_) { return null; } }
  function me() { try { return typeof currentProfile !== 'undefined' ? currentProfile : null; } catch (_) { return null; } }
  function conv() { try { return typeof currentConversation !== 'undefined' ? currentConversation : null; } catch (_) { return null; } }
  function later(fn, ms) { return setTimeout(function () { try { fn(); } catch (_) {} }, ms || 0); }

  /* ================= 1. PRESENCE ================= */
  var chan = null, online = Object.create(null), seen = Object.create(null), synced = false, joined = false, paintT = 0;
  var STALE = 150 * 1000;

  function dbOnline(u) {
    if (!u || !u.is_online || !u.last_seen) return false;
    var age = Date.now() - new Date(u.last_seen).getTime();
    /* v78: another phone's clock can be ahead or behind: compare the size of the gap, like isActuallyOnline in app.js */
    return Math.abs(age) < STALE;
  }
  function isOnline(u) {
    if (!u) return false;
    var m = me();
    if (m && u.id === m.id) return true;
    /* once a person has appeared in the live channel, the channel is the truth (it drops within seconds of closing the app) */
    /* v147: the single shared live channel lives in vn-presence137.js (a second channel on the same topic made dots flap) */
    var P = window.VNPresence;
    if (P && P.seen && u.id && P.synced() && P.seen(u.id)) return P.has(u.id);
    if (u.id && seen[u.id] && synced) return !!online[u.id];
    return dbOnline(u);
  }
  window.isActuallyOnline = isOnline;

  function readState() {
    var n = Object.create(null);
    try { var st = chan.presenceState(); for (var k in st) { n[k] = 1; seen[k] = 1; } } catch (_) {}
    online = n;
  }
  function paintPeople() {
    var list = $('contactList'); if (!list) return;
    var items = list.querySelectorAll('.vn50-contact');
    Array.prototype.forEach.call(items, function (it) {
      var u = it.__vnUser; if (!u) return;
      var on = isOnline(u);
      var av = it.querySelector('.vn50-av'); if (av) av.classList.toggle('is-online', on);
      var st = it.querySelector('.vn50-status');
      if (st) {
        st.classList.toggle('on', on);
        if (on) st.textContent = 'online';
        else if (u.last_seen && typeof formatLastSeen === 'function') st.textContent = String(formatLastSeen(u.last_seen)).replace(/^last seen /, 'seen ');
        else st.textContent = 'offline';
      }
    });
    try { if (window.VN50 && VN50.groupContacts) VN50.groupContacts(); } catch (_) {}
  }
  function repaint() {
    clearTimeout(paintT);
    paintT = later(function () {
      try { if (typeof refreshChatHeaderStatus === 'function') refreshChatHeaderStatus(); } catch (_) {}
      try { if (typeof lastLoadedConversationItems !== 'undefined' && Array.isArray(lastLoadedConversationItems) && typeof renderConversationList === 'function') renderConversationList(lastLoadedConversationItems); } catch (_) {}
      paintPeople();
      document.dispatchEvent(new CustomEvent('vn51:presence'));
    }, 120);
  }
  /* remember the user object on each People row so the dot can change without a refetch */
  if (typeof window.renderContact === 'function' && !window.renderContact.__vn51) {
    var origRC = window.renderContact;
    window.renderContact = function (user) {
      var d = origRC.apply(this, arguments);
      try { if (d && d.nodeType === 1) d.__vnUser = user; } catch (_) {}
      return d;
    };
    window.renderContact.__vn51 = true;
  }

  function track() {
    if (!chan || !joined) return;
    var m = me(); if (!m) return;
    try { chan.track({ id: m.id, at: Date.now() }); } catch (_) {}
  }
  var sharedHooked = false;
  function startPresence() {
    if (window.VNPresence && window.VNPresence.seen) {
      if (!sharedHooked) { sharedHooked = true; window.VNPresence.onChange(repaint); }
      return;
    }
    var c = sb(), m = me();
    if (chan || !c || !m || !c.channel) return;
    try {
      chan = c.channel('vn-presence', { config: { presence: { key: m.id } } });
      chan.on('presence', { event: 'sync' }, function () { readState(); synced = true; repaint(); });
      chan.on('presence', { event: 'join' }, function (p) { if (p && p.key) { seen[p.key] = 1; online[p.key] = 1; } repaint(); });
      chan.on('presence', { event: 'leave' }, function (p) { if (p && p.key) { delete online[p.key]; } repaint(); });
      chan.subscribe(function (status) {
        if (status === 'SUBSCRIBED') { joined = true; track(); }
        else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { joined = false; synced = false; repaint(); scheduleRejoin(); }
      });
    } catch (_) { chan = null; }
  }
  /* v78b: the live channel can die after a network blip: rebuild it with back-off (2, 4, 8, 16, 30 s) instead of staying on the slower database fallback */
  var rejoinT = 0, rejoinN = 0;
  function scheduleRejoin() {
    clearTimeout(rejoinT); if (document.hidden) return;
    rejoinT = setTimeout(function () {
      if (joined || document.hidden) { rejoinN = 0; return; }
      rejoinN++; var c = sb();
      try { if (chan && c && c.removeChannel) c.removeChannel(chan); } catch (_) {}
      chan = null; startPresence();
      if (rejoinN < 6) scheduleRejoin();
    }, Math.min(30000, 2000 * Math.pow(2, rejoinN)));
  }
  function stopPresence() {
    if (window.VNPresence && window.VNPresence.seen) return;
    try { if (chan && chan.untrack) chan.untrack(); } catch (_) {}
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { if (!chan) startPresence(); else if (!joined) { rejoinN = 0; scheduleRejoin(); } else { track(); } }
    else stopPresence();
  });
  window.addEventListener('pagehide', stopPresence);
  window.addEventListener('online', function () { rejoinN = 0; if (chan && !joined) scheduleRejoin(); later(track, 500); });
  /* start once the user is signed in (poll lightly until then) */
  var pollN = 0, pollT = setInterval(function () {
    pollN++;
    if (me() && sb()) { clearInterval(pollT); startPresence(); }
    else if (pollN > 120) clearInterval(pollT);
  }, 1500);
  /* time passing alone can make a database-only dot stale: re-check cheaply */
  setInterval(function () { if (!document.hidden) paintPeople(); }, 45000);

  /* ================= 2. VNHUB ================= */
  var SVG = {
    music: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    ai: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l1.8 5.8L20 9.5l-6.2 1.7L12 17l-1.8-5.8L4 9.5l6.2-1.7z"/></svg>',
    story: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><path d="M12 8v8M8 12h8"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    sorry: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-4.4-9-9.2C1.8 8.6 3.6 5 7 5c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.4 0 5.2 3.6 4 6.8-2 4.8-9 9.2-9 9.2z"/></svg>',
    reels: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M3 9h18M9 3l3 6M15 3l3 6"/><path d="M10 13l5 3-5 3z"/></svg>',
    games: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="16" cy="11.5" r=".6"/><circle cx="18.5" cy="13.5" r=".6"/></svg>'
  };
  function tab(match) {
    return document.querySelector('.nav-item[data-tab="' + match + '"]') || document.querySelector('.nav-item[data-tab*="' + match + '"]');
  }
  function goPeople() {
    var t = tab('peoplePage'); if (t) t.click();
    later(function () { var s = document.querySelector('.vn-seg[data-pane="peoplePanePeople"]'); if (s) s.click(); }, 30);
  }
  var LINKS = [
    ['reels', 'Reels', 'Shorts made for you', function () { if (window.VNReels) VNReels.open(); }],
    ['music', 'Music', 'Library & playlists', function () { var t = tab('usic'); if (t) t.click(); }],
    ['ai', 'Jarvis', 'Ask anything', function () { var t = tab('aiPage'); if (t) t.click(); }],
    ['story', 'Add story', 'Photo or link', function () { goPeople(); later(function () { if (window.VNStories && VNStories.compose) VNStories.compose(); }, 120); }],
    ['chat', 'New chat', 'Pick a friend', goPeople],
    ['sorry', 'vn-apologies', 'Say sorry with an animation', function () { if (window.VNApologies && VNApologies.compose) VNApologies.compose({}); }],
    ['games', 'VN Colosseum', '10 games, bots or friends', function () { if (window.VNGames && VNGames.open) VNGames.open(); }]
  ];
  function buildHub() {
    var home = $('vntgHome'); if (!home || $('vnhubLinks')) return;
    var box = document.createElement('div'); box.id = 'vnhubLinks'; box.className = 'vnhub-links';
    box.innerHTML = '<div class="vnhub-cap">Quick links</div><div class="vnhub-grid"></div>';
    var grid = box.querySelector('.vnhub-grid');
    LINKS.forEach(function (l) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'vnhub-tile k-' + l[0];
      b.innerHTML = '<span class="vnhub-ic">' + SVG[l[0]] + '</span><b>' + l[1] + '</b><small>' + l[2] + '</small>';
      b.addEventListener('click', l[3]);
      grid.appendChild(b);
    });
    var acts = home.querySelector('.vntg-actions');
    if (acts && acts.parentNode) acts.parentNode.insertBefore(box, acts.nextSibling); else home.appendChild(box);
  }
  /* plan75 P1: the "Together" -> "VNHub" rename now happens at the source (vn-together.js); no timers. Build the quick links when the
     VNHub home exists, and again after a segment click. */
  VN.when(function () { return $('vntgHome'); }, buildHub, { max: 120000 });
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.vn-seg')) later(function () { buildHub(); }, 60); }, true);

  /* ================= 3. LONG-PRESS FALLBACK (top-of-screen messages) ================= */
  var lp = null;
  function bubbleAt(x, y) {
    var els = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
    for (var i = 0; i < els.length; i++) {
      var b = els[i].closest && els[i].closest('#messages .bubble');
      if (b) return b;
    }
    return null;
  }
  function clearLP() { if (lp) { clearTimeout(lp.t); lp = null; } }
  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse') return;
    var cv = $('chatView'); if (!cv || !cv.contains(e.target)) return;
    if (e.target.closest && e.target.closest('button,a,input,textarea,video,audio,canvas,.composer,.vn-cm')) return;
    var b0 = bubbleAt(e.clientX, e.clientY); if (!b0) return;
    var row0 = b0.closest('.message-row'), id = row0 && row0.dataset.messageId;
    var x = e.clientX, y = e.clientY;
    clearLP();
    lp = { x: x, y: y, id: id, t: setTimeout(function () {
      var cur = lp; lp = null; if (!cur) return;
      if (document.querySelector('.vn-cm')) return;          /* the normal handler already opened it */
      /* the list may have been rebuilt or scrolled while holding (older messages load at the top): find the same message again */
      var row = cur.id ? document.querySelector('#messages .message-row[data-message-id="' + cur.id + '"]') : null;
      var b = row ? row.querySelector('.bubble') : bubbleAt(cur.x, cur.y); if (!b) return;
      try { b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: cur.x, clientY: cur.y })); } catch (_) {}
    }, 520) };
  }, { capture: true, passive: true });
  document.addEventListener('pointermove', function (e) { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) clearLP(); }, { capture: true, passive: true });
  ['pointerup', 'pointercancel', 'touchend', 'touchcancel'].forEach(function (n) { document.addEventListener(n, clearLP, { capture: true, passive: true }); });

  /* ================= 4. CHAT SETTINGS APPLY LIVE ================= */
  function applyChatLook() {
    var c = conv(); if (!c) return;
    try { if (window.VNChatLook && VNChatLook.apply) VNChatLook.apply(c.id); } catch (_) {}
    try { if (typeof applyWallpaper === 'function') applyWallpaper(c.id); } catch (_) {}
  }
  var lookT = 0;
  function scheduleLook() { clearTimeout(lookT); lookT = later(applyChatLook, 40); }
  try {
    var SP = Storage.prototype, oSet = SP.setItem, oDel = SP.removeItem;
    var watched = /^vnm_(chat_bubble_|chat_wallpaper_|wp_dim_)/;
    SP.setItem = function (k, v) { var r = oSet.apply(this, arguments); if (watched.test(String(k))) scheduleLook(); return r; };
    SP.removeItem = function (k) { var r = oDel.apply(this, arguments); if (watched.test(String(k))) scheduleLook(); return r; };
  } catch (_) {}
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('.vn-theme,.vns-swatch,.wallpaper-swatch,.vns-chip,[data-theme-option],[data-glass-base],[data-glass-frost]')) scheduleLook();
  }, true);
  /* when a chat opens, the header name changes: re-apply once */
  var nm = $('chatUserName');
  if (nm && window.MutationObserver) new MutationObserver(scheduleLook).observe(nm, { childList: true, characterData: true, subtree: true });

  /* ================= 5. LOGIN SCREEN ================= */
  function tidyLogin() {
    var lt = $('loginTab'), st = $('signupTab'), ab = $('authButton');
    if (lt && lt.textContent.trim() !== 'Log in') lt.textContent = 'Log in';
    if (st && st.textContent.trim() !== 'Sign up') st.textContent = 'Sign up';
    if (ab && ab.textContent.trim() !== 'Continue' && !ab.disabled) ab.textContent = 'Continue';
    var u = $('authUsername'), p = $('authPassword');
    if (u && u.placeholder !== 'Username') u.placeholder = 'Username';
    if (p && p.placeholder !== 'Password') p.placeholder = 'Password';
  }
  var auth = $('authScreen');
  if (auth && window.MutationObserver) {
    new MutationObserver(function () { tidyLogin(); }).observe(auth, { childList: true, subtree: true, characterData: true });
    tidyLogin();
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('#vnLoginInstall');
    if (!a) return; e.preventDefault();
    var b = $('installAppBtn'); if (b) b.click();
    else if (typeof showToast === 'function') showToast('Use your browser menu → Add to Home Screen to install.');
  });

  window.VN51 = { version: 51, isOnline: isOnline, repaint: repaint, applyChatLook: applyChatLook, startPresence: startPresence };
})();
