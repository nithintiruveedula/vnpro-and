/* v147: Achievements + "you found a hidden feature" congratulation popups.
   Everything stays on this device (localStorage "vn_ach146"); nothing is sent to the server.
   Open the gallery: VN135X.achievements146()  (Settings > Dashboard > Quick links > Achievements).
   Events used: vn:msg-sent, vn:msg-received, vn:outbox-sent (dispatched by app.js), plus plain DOM signals. */
(function () {
  'use strict';
  if (window.VNAch) return;
  var W = window, D = document, KEY = 'vn_ach146';
  var S = { u: {}, c: {}, days: [], seenTabs: {}, from: {} };

  function load() { try { var j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && typeof j === 'object') { S.u = j.u || {}; S.c = j.c || {}; S.days = j.days || []; S.seenTabs = j.seenTabs || {}; S.from = j.from || {}; } } catch (e) {} }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function esc(t) { return String(t).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); }
  function n(k) { return S.c[k] || 0; }
  function bump(k, by) { S.c[k] = n(k) + (by || 1); return S.c[k]; }

  /* tier: bronze 10 xp, silver 25, gold 60. hidden = shown as "???" until found (these are the unknown features). */
  var DEFS = [
    { id: 'first_msg', ic: '✉️', t: 'First words', d: 'Send your first message.', xp: 10, g: 'Messaging' },
    { id: 'sent_10', ic: '💬', t: 'Warming up', d: 'Send 10 messages.', xp: 10, g: 'Messaging' },
    { id: 'sent_100', ic: '🔥', t: 'Chatterbox', d: 'Send 100 messages.', xp: 25, g: 'Messaging' },
    { id: 'sent_500', ic: '🚀', t: 'Conversation machine', d: 'Send 500 messages.', xp: 60, g: 'Messaging' },
    { id: 'sent_1000', ic: '👑', t: 'Legend of the chat', d: 'Send 1,000 messages.', xp: 60, g: 'Messaging' },
    { id: 'got_reply', ic: '📬', t: 'Somebody is listening', d: 'Receive a message from a friend.', xp: 10, g: 'Messaging' },
    { id: 'butterfly', ic: '🦋', t: 'Social butterfly', d: 'Get messages from 5 different people.', xp: 25, g: 'Messaging' },
    { id: 'voice_note', ic: '🎙️', t: 'Say it out loud', d: 'Send your first voice message.', xp: 10, g: 'Messaging' },
    { id: 'photo', ic: '📷', t: 'Picture perfect', d: 'Send a photo or video.', xp: 10, g: 'Messaging' },
    { id: 'streak_3', ic: '📅', t: 'Three in a row', d: 'Open VNmessenger 3 days in a row.', xp: 10, g: 'Habits' },
    { id: 'streak_7', ic: '🗓️', t: 'A whole week', d: 'Open VNmessenger 7 days in a row.', xp: 25, g: 'Habits' },
    { id: 'streak_30', ic: '🏆', t: 'Part of the furniture', d: 'Open VNmessenger 30 days in a row.', xp: 60, g: 'Habits' },
    { id: 'explorer', ic: '🧭', t: 'Explorer', d: 'Visit every tab at least once.', xp: 25, g: 'Discover' },
    { id: 'first_song', ic: '🎵', t: 'Press play', d: 'Play a song or video from the app.', xp: 10, g: 'Discover' },
    /* hidden: features many people never find */
    { id: 'night_owl', ic: '🦉', t: 'Night owl', d: 'Sent a message between midnight and 4 AM.', xp: 25, g: 'Hidden', h: 1 },
    { id: 'early_bird', ic: '🌅', t: 'Early bird', d: 'Sent a message between 5 and 7 AM.', xp: 25, g: 'Hidden', h: 1 },
    { id: 'offline_hero', ic: '🛰️', t: 'Delivery never fails', d: 'A message you wrote offline reached its destination on its own.', xp: 60, g: 'Hidden', h: 1, hint: 'The send queue keeps messages safe while you have no signal. You found it working.' },
    { id: 'kbd_ninja', ic: '⌨️', t: 'Keyboard ninja', d: 'Pressed / to jump straight to search.', xp: 25, g: 'Hidden', h: 1, hint: 'On a computer, press / anywhere to search your chats.' },
    { id: 'restyle', ic: '🎨', t: 'Style shifter', d: 'Changed the theme.', xp: 10, g: 'Hidden', h: 1, hint: 'Settings > Appearance has themes, palettes, bubble styles and more.' },
    { id: 'dash', ic: '📊', t: 'Control room', d: 'Opened the Dashboard.', xp: 25, g: 'Hidden', h: 1, hint: 'Settings has a Dashboard with live status and quick links to hidden tools.' },
    { id: 'voice_status', ic: '🗣️', t: 'Voice status pioneer', d: 'Opened Voice status.', xp: 25, g: 'Hidden', h: 1, hint: 'You can leave a 30-second voice status that friends can hear for 24 hours.' },
    { id: 'stats_nerd', ic: '📈', t: 'Number cruncher', d: 'Opened your Listening stats.', xp: 25, g: 'Hidden', h: 1, hint: 'Listening stats and a Wrapped-style story live in Music options.' },
    { id: 'installed', ic: '📲', t: 'At home', d: 'Installed VNmessenger on your device.', xp: 25, g: 'Hidden', h: 1 },
    /* v148: more hidden features, each unlocked the first time its screen really opens */
    { id: 'sticker_maker', ic: '🖼️', t: 'Sticker artist', d: 'Opened the Sticker maker.', xp: 25, g: 'Hidden', h: 1, hint: 'Turn any photo into a 512 px sticker for your chats.' },
    { id: 'scanner', ic: '📄', t: 'Paper to PDF', d: 'Opened the Document scanner.', xp: 25, g: 'Hidden', h: 1, hint: 'Photos become a real PDF: grey, black and white, or colour.' },
    { id: 'car_mode', ic: '🚗', t: 'Eyes on the road', d: 'Opened Car mode.', xp: 25, g: 'Hidden', h: 1, hint: 'Car mode gives big buttons for music and calls while driving.' },
    { id: 'send_later', ic: '⏰', t: 'Time traveller', d: 'Opened Send later.', xp: 25, g: 'Hidden', h: 1, hint: 'Press and hold the send button to schedule a message.' },
    { id: 'saved_notes', ic: '📝', t: 'Note to self', d: 'Opened Saved notes.', xp: 10, g: 'Hidden', h: 1, hint: 'Saved notes keeps private notes that never leave this phone.' },
    { id: 'labs', ic: '🧪', t: 'Lab rat', d: 'Opened Labs.', xp: 25, g: 'Hidden', h: 1, hint: 'Labs holds experimental features and the safe mode switch.' },
    { id: 'splitter', ic: '🧾', t: 'Fair share', d: 'Opened the Expense splitter.', xp: 25, g: 'Hidden', h: 1, hint: 'Split a bill between friends and send the result in a chat.' },
    { id: 'audio_trim', ic: '✂️', t: 'Sound editor', d: 'Opened Audio trim.', xp: 25, g: 'Hidden', h: 1, hint: 'Trim a recording and add fades before you send it.' },
    { id: 'app_lock', ic: '🔐', t: 'Locked down', d: 'Opened the App lock screen.', xp: 25, g: 'Hidden', h: 1, hint: 'App lock puts a PIN in front of VNmessenger.' },
    { id: 'story_viewer', ic: '📖', t: 'Story time', d: 'Opened a story.', xp: 10, g: 'Hidden', h: 1, hint: 'Stories live in the People tab and last 24 hours.' },
    { id: 'double_tap', ic: '❤️', t: 'Double-tap love', d: 'Double-tapped a message to react.', xp: 25, g: 'Hidden', h: 1, hint: 'Double-tap any message to react to it.' },
    { id: 'jump_latest', ic: '⏬', t: 'Back to now', d: 'Used the jump-to-latest button.', xp: 10, g: 'Hidden', h: 1, hint: 'The arrow button at the bottom of a chat jumps to the newest message.' },
    { id: 'all_hidden', ic: '💎', t: 'Secret keeper', d: 'Found every hidden feature.', xp: 60, g: 'Hidden', h: 1 }
  ];
  var BY = {}; DEFS.forEach(function (d) { BY[d.id] = d; });
  function level() { var xp = 0; Object.keys(S.u).forEach(function (k) { if (BY[k]) xp += BY[k].xp; }); return { xp: xp, lv: Math.floor(Math.sqrt(xp / 20)) + 1, next: Math.pow(Math.floor(Math.sqrt(xp / 20)) + 1, 2) * 20 }; }

  /* ------------------------------ popups ------------------------------ */
  var queue = [], showing = false;
  function lite() { try { return D.documentElement.classList.contains('vn-lite') || (W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  function confetti(host) {
    if (lite()) return;
    var colors = ['#ff5f6d', '#ffc371', '#4facfe', '#43e97b', '#a18cd1', '#f6d365'], f = D.createDocumentFragment();
    for (var i = 0; i < 26; i++) {
      var s = D.createElement('i'); s.className = 'vna-conf';
      s.style.cssText = '--x:' + (Math.random() * 280 - 140).toFixed(0) + 'px;--y:' + (Math.random() * 90 + 60).toFixed(0) + 'px;--r:' + (Math.random() * 720 - 360).toFixed(0) + 'deg;--d:' + (Math.random() * 0.25).toFixed(2) + 's;background:' + colors[i % colors.length];
      f.appendChild(s);
    }
    host.appendChild(f);
  }
  function next() {
    try { if (!(window.VNX && VNX.get('x_decor') === true)) { queue.length = 0; return; } } catch (e) { queue.length = 0; return; }
    if (showing || !queue.length) return; showing = true;
    var d = queue.shift(), hidden = !!d.h, el = D.createElement('div');
    el.className = 'vna-pop' + (hidden ? ' vna-found' : ''); el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<span class="vna-ic" aria-hidden="true">' + d.ic + '</span><span class="vna-tx"><small>' + (hidden ? 'You found a hidden feature!' : 'Achievement unlocked') + '</small><b>' + esc(d.t) + '</b><em>' + esc(d.hint || d.d) + '</em></span><span class="vna-xp">+' + d.xp + ' XP</span>';
    D.body.appendChild(el); confetti(el);
    try { if (typeof vibrateTap === 'function') vibrateTap([30, 40, 30]); } catch (e) {}
    function done() { el.classList.add('out'); setTimeout(function () { try { el.remove(); } catch (e) {} showing = false; setTimeout(next, 250); }, 350); }
    var t = setTimeout(done, hidden ? 5200 : 4200);
    el.addEventListener('click', function () { clearTimeout(t); done(); if (!el.__open) { el.__open = 1; open(); } });
  }
  function unlock(id) {
    var d = BY[id]; if (!d || S.u[id]) return false;
    S.u[id] = Date.now();
    if (d.h) { var all = DEFS.filter(function (x) { return x.h && x.id !== 'all_hidden'; }); if (all.every(function (x) { return S.u[x.id]; })) setTimeout(function () { unlock('all_hidden'); }, 6000); }
    save(); queue.push(d); setTimeout(next, 300);
    try { D.dispatchEvent(new CustomEvent('vn:achievement', { detail: { id: id } })); } catch (e) {}
    return true;
  }

  /* ------------------------------ triggers ------------------------------ */
  function onSent(e) {
    var type = String(e && e.detail && e.detail.type || 'text'), c = bump('sent'), h = new Date().getHours();
    unlock('first_msg'); if (c >= 10) unlock('sent_10'); if (c >= 100) unlock('sent_100'); if (c >= 500) unlock('sent_500'); if (c >= 1000) unlock('sent_1000');
    if (/voice|audio/.test(type)) unlock('voice_note'); if (/image|photo|video/.test(type)) unlock('photo');
    if (h < 4) unlock('night_owl'); else if (h >= 5 && h < 7) unlock('early_bird');
    save();
  }
  function onRecv(e) {
    var from = e && e.detail && e.detail.from; bump('recv'); unlock('got_reply');
    if (from && !S.from[from] && Object.keys(S.from).length < 60) { S.from[from] = 1; if (Object.keys(S.from).length >= 5) unlock('butterfly'); }
    save();
  }
  function day(ts) { var d = new Date(ts); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function streak() {
    var today = day(Date.now()); if (S.days[S.days.length - 1] !== today) { S.days.push(today); if (S.days.length > 60) S.days = S.days.slice(-60); save(); }
    var run = 0, t = Date.now(); for (var i = S.days.length - 1; i >= 0; i--) { if (S.days[i] === day(t)) { run++; t -= 864e5; } else break; }
    if (run >= 3) unlock('streak_3'); if (run >= 7) unlock('streak_7'); if (run >= 30) unlock('streak_30');
  }
  var IDMAP = { vn144DashPanel: 'dash', vn145Voice: 'voice_status', vnStats: 'stats_nerd', vn142Sticker: 'sticker_maker', vn141Scan: 'scanner', vn140Car: 'car_mode',
    vn141Sched: 'send_later', vn141Notes: 'saved_notes', vn142Labs: 'labs', vn142Split: 'splitter', vn142Audio: 'audio_trim', vn139Lock: 'app_lock', vn143Lock: 'app_lock',
    vnsViewer: 'story_viewer' };
  function watchBody() {
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) for (var j = 0; j < list[i].addedNodes.length; j++) { var nd = list[i].addedNodes[j]; if (!nd || nd.nodeType !== 1) continue; if (nd.id && IDMAP[nd.id]) unlock(IDMAP[nd.id]); else if (nd.querySelector) { for (var k in IDMAP) { if (nd.querySelector('#' + k)) unlock(IDMAP[k]); } } }
    }).observe(D.body, { childList: true });
  }
  function wire() {
    D.addEventListener('vn:msg-sent', onSent); D.addEventListener('vn:msg-received', onRecv);
    D.addEventListener('vn:outbox-sent', function () { unlock('offline_hero'); });
    D.addEventListener('keydown', function (e) { if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') && !(e.target && e.target.isContentEditable)) setTimeout(function () { if (D.activeElement && D.activeElement.id === 'chatSearch') unlock('kbd_ninja'); }, 150); }, true);
    D.addEventListener('play', function () { unlock('first_song'); }, true);
    W.addEventListener('appinstalled', function () { unlock('installed'); });
    try { if (W.matchMedia && W.matchMedia('(display-mode: standalone)').matches && n('boot') > 0) unlock('installed'); } catch (e) {}
    var t0 = D.documentElement.getAttribute('data-theme');
    new MutationObserver(function () { var t = D.documentElement.getAttribute('data-theme'); if (t !== t0 && Date.now() - bootAt > 6000) unlock('restyle'); t0 = t; }).observe(D.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    D.addEventListener('click', function (e) {
      var b = e.target && e.target.closest && e.target.closest('.nav-item[data-tab]'); if (!b) return;
      S.seenTabs[b.getAttribute('data-tab')] = 1; if (Object.keys(S.seenTabs).length >= 5) unlock('explorer'); save();
    }, true);
    /* a double-tap that lands on a message bubble, and the jump-to-latest arrow */
    var lastTap = 0, lastEl = null;
    D.addEventListener('pointerup', function (e) {
      var m = e.target && e.target.closest && e.target.closest('#messages [data-message-id]'); if (!m) return;
      var now = Date.now(); if (m === lastEl && now - lastTap < 350) unlock('double_tap'); lastEl = m; lastTap = now;
    }, true);
    D.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('#scrollBottomFab')) unlock('jump_latest'); }, true);
    watchBody();
  }
  var bootAt = Date.now();

  /* ------------------------------ gallery ------------------------------ */
  function open() {
    var old = D.getElementById('vnAch146'); if (old) old.remove();
    var L = level(), got = DEFS.filter(function (d) { return S.u[d.id]; }).length, pct = Math.round(got / DEFS.length * 100);
    var box = D.createElement('div'); box.id = 'vnAch146'; box.className = 'vna-sheet'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Achievements');
    var groups = {}; DEFS.forEach(function (d) { (groups[d.g] = groups[d.g] || []).push(d); });
    var html = '<div class="vna-head"><button type="button" class="vna-x" aria-label="Close">‹</button><b>Achievements</b><span></span></div>' +
      '<div class="vna-hero"><div class="vna-ring" style="--p:' + pct + '"><b>' + got + '/' + DEFS.length + '</b><small>unlocked</small></div><div class="vna-lv"><b>Level ' + L.lv + '</b><small>' + L.xp + ' / ' + L.next + ' XP</small><div class="vna-bar"><i style="width:' + Math.min(100, Math.round(L.xp / L.next * 100)) + '%"></i></div></div></div>';
    Object.keys(groups).forEach(function (g) {
      html += '<h4 class="vna-h">' + esc(g === 'Hidden' ? 'Hidden features' : g) + '</h4><ul class="vna-list">';
      groups[g].forEach(function (d) {
        var on = !!S.u[d.id], mask = d.h && !on;
        html += '<li class="vna-card' + (on ? ' on' : '') + '"><span class="vna-ic">' + (mask ? '❔' : d.ic) + '</span><span class="vna-tx"><b>' + esc(mask ? 'Hidden feature' : d.t) + '</b><em>' + esc(mask ? 'Explore the app to discover it.' : (on && d.hint ? d.hint : d.d)) + '</em></span><span class="vna-xp">' + (on ? '✓' : '+' + d.xp) + '</span></li>';
      });
      html += '</ul>';
    });
    box.innerHTML = html; D.body.appendChild(box);
    function close() { box.classList.add('out'); setTimeout(function () { try { box.remove(); } catch (e) {} D.removeEventListener('keydown', esc2, true); }, 220); }
    function esc2(ev) { if (ev.key === 'Escape') close(); }
    box.querySelector('.vna-x').addEventListener('click', close); D.addEventListener('keydown', esc2, true);
    try { box.querySelector('.vna-x').focus(); } catch (e) {}
  }

  load(); bump('boot'); save();
  function boot() { wire(); streak(); }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
  W.VNAch = { unlock: unlock, open: open, state: function () { return JSON.parse(JSON.stringify(S)); }, defs: DEFS };
  (W.VN135X = W.VN135X || {}).achievements146 = open;
})();
