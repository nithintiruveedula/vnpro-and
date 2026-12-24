/* v144 - where the v143 features live now.
   Discover: cells for Channels, Rooms, Events, Playlists... (grouped, same look as the other Discover cells).
   Settings: a Dashboard card on top (live status tiles) that opens a full dashboard with quick links and an app-health check. */
(function () {
  'use strict';
  var W = window, D = document, K = W.VN143, X = W.VN135X || (W.VN135X = {});
  if (!K || W.VN144) return;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function run(name, a) { return function () { try { var f = X[name]; if (f) return f(a); K.toast('Still loading, try again'); } catch (e) { K.toast('Could not open that'); } }; }
  var P = {
    broadcast: '<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19a10 10 0 0 1 0-14"/>',
    rooms: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="16" y1="11" x2="22" y2="11"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
    list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
    headphones: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>',
    mic: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
    chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>'
  };
  var svg = function (k) { return '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + P[k] + '</svg>'; };

  /* ---------------- Discover ---------------- */
  var GROUPS = [
    ['Social', [['broadcast', 'Channels', 'Follow or run one-way channels', 'b', run('channelsOpen', 'mine')], ['rooms', 'Interest rooms', 'Public rooms by topic', 'g', run('roomsOpen')],
                ['people', 'People you may know', 'Friends of friends', 'p', run('pymkOpen')], ['mail', 'Message requests', 'From people you have not added', 'r', run('requestsOpen')]]],
    ['Plans', [['cal', 'Events', 'Plan a call or meet-up, RSVP', 'o', run('eventsOpen')], ['heart', 'Anniversaries', 'Dates worth remembering', 'r', run('annivOpen')]]],
    ['Music and audio', [['list', 'Shared playlists', 'Build with friends', 'p', run('plOpen')], ['headphones', 'Listening now', 'Join a friend’s song', 'g', run('listenOpen')],
                         ['mic', 'Podcasts and books', 'Resumes where you stopped', 'o', run('shelfOpen')]]],
    ['You', [['trophy', 'Leaderboard', 'Game wins with friends', 'v', run('leaderboardOpen')], ['image', 'Year in review', 'Your year in chats and music', 'b', run('yearReview')]]]
  ];
  function fillDiscover() {
    var box = D.querySelector('#vn135DiscPage .vn43-hub'); if (!box || box.dataset.vn144) return; box.dataset.vn144 = '1';
    GROUPS.forEach(function (g) {
      var h = D.createElement('h3'); h.className = 'vn144-sec'; h.textContent = g[0]; box.appendChild(h);
      g[1].forEach(function (c) {
        var b = D.createElement('button'); b.type = 'button'; b.className = 'vn43-cell tone-' + c[3];
        b.innerHTML = '<span class="vn43-cell-ic" aria-hidden="true">' + svg(c[0]) + '</span><b></b><small></small>';
        b.querySelector('b').textContent = c[1]; b.querySelector('small').textContent = c[2]; b.setAttribute('aria-label', c[1] + '. ' + c[2]); b.addEventListener('click', c[4]); box.appendChild(b);
      });
    });
  }

  /* ---------------- Settings dashboard ---------------- */
  function bytes(n) { if (!(n >= 0)) return '—'; var u = ['B', 'KB', 'MB', 'GB'], i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++; } return (i ? n.toFixed(n < 10 ? 1 : 0) : Math.round(n)) + ' ' + u[i]; }
  async function stats() {
    var s = { online: navigator.onLine !== false, req: 0, unread: 0, notif: 'Notification' in W ? Notification.permission : 'unsupported', android: false, pushReg: false, used: NaN, quota: NaN, sw: '', playing: '' };
    try { s.req = +K.reqCount() || 0; } catch (e) {}
    try { s.unread = D.querySelectorAll('#chatList .unread-dot').length; } catch (e) {}
    try { s.android = !!(W.Capacitor && W.Capacitor.Plugins && W.Capacitor.Plugins.VNFcm); s.pushReg = !!K.ls('vn_fcm_last') || !!(function () { try { return localStorage.getItem('vn_fcm_last'); } catch (e) { return ''; } })(); } catch (e) {}
    try { if (navigator.storage && navigator.storage.estimate) { var e = await navigator.storage.estimate(); s.used = e.usage; s.quota = e.quota; } } catch (e) {}
    try { var ks = await caches.keys(); var m = ks.map(function (k) { return /shell-v(\d+)/.exec(k); }).filter(Boolean).map(function (x) { return +x[1]; }).sort(function (a, b) { return b - a; })[0]; s.sw = m ? 'v' + m : ''; } catch (e) {}
    try { var c = W.VNMusic && VNMusic.cur && VNMusic.cur(); if (c) s.playing = c.title || ''; } catch (e) {}
    return s;
  }
  var TILES = function (s) { return [
    ['Requests', s.req ? String(s.req) : 'None', s.req ? 'warn' : 'ok'],
    ['Unread', s.unread ? String(s.unread) : 'All read', s.unread ? 'warn' : 'ok'],
    ['Network', s.online ? 'Online' : 'Offline', s.online ? 'ok' : 'bad'],
    ['Storage', isNaN(s.used) ? '—' : bytes(s.used), 'info']
  ]; };
  /* v154: the Me tab is a profile page: profile card, then the Dashboard (live tiles + quick links in sections), then Settings */
  function mountDash() {
    var home = D.querySelector('.vns-home'); if (!home || D.getElementById('vn144Dash')) return;
    var list = home.querySelector('.vns-list'); if (!list) return;
    var box = D.createElement('section'); box.id = 'vn144Dash'; box.className = 'vn144-dash vn154-prof'; box.setAttribute('aria-label', 'Dashboard');
    box.innerHTML = '<div class="vn144-dash-h"><b>Dashboard</b><small>Your status at a glance</small><button type="button" class="vn154-full" data-a="open">Full dashboard ›</button></div><div class="vn144-tiles"></div>' +
      '<div class="vn154-tabs" role="tablist">' + SECTIONS.map(function (g, i) { return '<button type="button" role="tab" class="vn154-tab' + (i ? '' : ' on') + '" data-a="sec" data-s="' + i + '" aria-selected="' + (i ? 'false' : 'true') + '">' + esc(g[0].replace(' and ', ' & ')) + '</button>'; }).join('') + '</div>' +
      '<div class="vn154-secs">' + (function () { var n = 0; return SECTIONS.map(function (g, si) { return '<div class="vn144-links vn154-sec" data-s="' + si + '"' + (si ? ' hidden' : '') + '>' + g[1].map(function (l) { return '<button type="button" class="vn144-link" data-a="go" data-i="' + (n++) + '">' + esc(l[0]) + '</button>'; }).join('') + '</div>'; }).join(''); })() + '</div>';
    box.addEventListener('click', function (e) {
      var o = e.target.closest('[data-a]'); if (!o) return;
      if (o.dataset.a === 'open') return openDash();
      if (o.dataset.a === 'sec') { box.querySelectorAll('.vn154-tab').forEach(function (t) { var on = t === o; t.classList.toggle('on', on); t.setAttribute('aria-selected', on ? 'true' : 'false'); }); box.querySelectorAll('.vn154-sec').forEach(function (d) { d.hidden = d.dataset.s !== o.dataset.s; }); return; }
      var l = LINKS[+o.dataset.i]; if (l) run(l[1], l[2])();
    });
    home.insertBefore(box, list); paintDash();
  }
  async function paintDash() {
    var card = D.getElementById('vn144Dash'); if (!card) return; var s = await stats();
    card.querySelector('.vn144-tiles').innerHTML = TILES(s).map(function (t) { return '<span class="vn144-tile ' + t[2] + '"><small>' + esc(t[0]) + '</small><b>' + esc(t[1]) + '</b></span>'; }).join('');
  }
  /* v154: the quick links live in sections (existing Discover sections + a new "Activity" one) instead of one flat row of 17 chips */
  var SECTIONS = [
    ['Inbox and people', [['Message requests', 'requestsOpen'], ['People you may know', 'pymkOpen'], ['Friends listening', 'listenOpen']]],
    ['Channels and rooms', [['Channels', 'channelsOpen', 'mine'], ['Creator dashboard', 'creatorDash'], ['Interest rooms', 'roomsOpen']]],
    ['Plans', [['Events', 'eventsOpen'], ['Anniversaries', 'annivOpen']]],
    ['Music and audio', [['Shared playlists', 'plOpen'], ['Podcasts and books', 'shelfOpen'], ['Listening stats', 'musicStats'], ['Voice status', 'voiceStatus'], ['Voicemail', 'voicemailInbox']]],
    ['Activity', [['Leaderboard', 'leaderboardOpen'], ['Achievements', 'achievements146'], ['Year in review', 'yearReview']]],
    ['More', [['More…', 'hub143']]]
  ];
  var LINKS = []; SECTIONS.forEach(function (g) { g[1].forEach(function (l) { LINKS.push(l); }); });
  function linkSections(wrap) {
    var n = 0; return SECTIONS.map(function (g) {
      return '<h4 class="vn144-h4">' + esc(g[0]) + '</h4><div class="vn144-links">' + g[1].map(function (l) { return '<button type="button" class="vn144-link" data-a="go" data-i="' + (n++) + '">' + esc(l[0]) + '</button>'; }).join('') + '</div>';
    }).join('');
  }
  async function openDash() {
    var p = K.panel('vn144DashPanel', 'Dashboard'); p.set('<p class="vn143-sub">Loading…</p>'); var s = await stats(); if (!p.alive()) return;
    var perm = { granted: ['On', 'ok'], denied: ['Blocked in phone settings', 'bad'], default: ['Not asked yet', 'warn'], unsupported: ['Not supported here', 'warn'] }[s.notif] || ['Unknown', 'warn'];
    var health = [['Internet', s.online ? 'Connected' : 'Offline', s.online ? 'ok' : 'bad'], ['Notifications', perm[0], perm[1]]];
    if (s.android) health.push(['Android push', s.pushReg ? 'This phone is registered' : 'Not registered yet: open the app online once', s.pushReg ? 'ok' : 'warn']);
    health.push(['Storage', isNaN(s.used) ? '—' : bytes(s.used) + (isNaN(s.quota) ? '' : ' of ' + bytes(s.quota)), 'info']);
    if (s.sw) health.push(['App version', s.sw, 'info']);
    if (s.playing) health.push(['Playing now', s.playing, 'info']);
    p.set('<div class="vn144-tiles big">' + TILES(s).map(function (t) { return '<span class="vn144-tile ' + t[2] + '"><small>' + esc(t[0]) + '</small><b>' + esc(t[1]) + '</b></span>'; }).join('') + '</div>' +
      linkSections() +
      '<h4 class="vn144-h4">App health</h4><ul class="vn144-health">' + health.map(function (h) { return '<li><span>' + esc(h[0]) + '</span><b class="' + h[2] + '">' + esc(h[1]) + '</b></li>'; }).join('') + '</ul>');
    p.on(function (a, n) { if (a !== 'go') return; var l = LINKS[+n.dataset.i]; if (l) { p.close(); run(l[1], l[2])(); } });
  }
  /* the Me tab is the profile page: say so */
  function retitle() { var h = D.querySelector('#profilePage .page-title'); if (h && h.textContent.trim() === 'Settings') { h.textContent = 'Profile'; var sub = D.querySelector('#profilePage .page-subtitle'); if (sub) sub.textContent = 'You, your dashboard and settings'; } }
  X.dashboard144 = openDash;
  W.VN144 = { version: 144, openDash: openDash, fillDiscover: fillDiscover, mountDash: mountDash };

  var t = 0;
  function tick() { clearTimeout(t); t = setTimeout(function () { fillDiscover(); mountDash(); retitle(); }, 80); }
  function boot() { tick(); new MutationObserver(tick).observe(D.body, { childList: true, subtree: true }); D.addEventListener('visibilitychange', function () { if (!D.hidden) paintDash(); }); W.addEventListener('online', paintDash); W.addEventListener('offline', paintDash); }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
})();
