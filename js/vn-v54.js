/* =========================================================
   VNmessenger v54
   1. Admin console for the account "vnmessenger" (limits, storage, domain, features, AI, users, tools)
   2. Admin-controlled app settings (app_config) applied for everyone
   3. Requests tab in People (replaces VNHub): send / accept / decline / cancel
   4. Technical settings are shown to the admin only
   5. Banned accounts are signed out
   Server side: supabase/migrations/018_v54_admin_requests_settings.sql (the database checks who is admin).
========================================================= */
(function () {
  'use strict';
  if (window.VN54) return;
  var D = document, R = D.documentElement;
  var $ = function (id) { return D.getElementById(id); };
  var sb = function () { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; };
  var me = function () { return typeof currentProfile !== 'undefined' ? currentProfile : null; };
  var toast = function (m) { try { showToast(m); } catch (_) {} };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ls = { get: function (k) { try { return localStorage.getItem(k); } catch (_) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (_) {} } };
  var later = function (f, ms) { return setTimeout(f, ms || 0); };

  /* ---------------------------------------------------------
     0. who is admin (server decides; the username is only a hint)
  --------------------------------------------------------- */
  var isAdmin = false, adminHint = false, migrationMissing = false;
  async function checkAdmin() {
    var p = me(), c = sb(); if (!p || !c) return;
    adminHint = String(p.username_lower || p.username || '').toLowerCase() === 'vnmessenger';
    if (!adminHint) { migrationMissing = false; setAdmin(false); return; }
    try {
      var r = await c.rpc('vn_is_admin');
      if (r.error) { migrationMissing = true; setAdmin(false); injectAdminRow(); return; }
      migrationMissing = false; setAdmin(r.data === true);
    } catch (_) { migrationMissing = true; }
    injectAdminRow();
  }
  function setAdmin(v) { isAdmin = !!v; R.classList.toggle('vn-admin', isAdmin); if (!isAdmin && !migrationMissing) { var sec = $('vn54AdminSection'); if (sec) sec.remove(); if (adminEl) closeAdmin(); } }

  /* ---------------------------------------------------------
     1. app config (applies to everyone)
  --------------------------------------------------------- */
  var CFG_KEY = 'vncfg54', CFG = {};
  try { CFG = JSON.parse(ls.get(CFG_KEY) || '{}') || {}; } catch (_) { CFG = {}; }
  var FEATURES = [
    ['stories', 'Stories', 'Photo and link stories'], ['calls', 'Voice and video calls', 'Calls inside chats'],
    ['music', 'Music tab', 'Library and playlists'], ['ai', 'AI assistant tab', 'Jarvis and AI answers'],
    ['together', 'Listen / watch together', 'Shared playback'], ['voice_notes', 'Voice notes', 'Record and send audio'],
    ['polls', 'Polls', 'Polls in chats'], ['groups', 'Group chats', 'Create and join groups'],
    ['scheduled', 'Scheduled messages', 'Send later'], ['link_previews', 'Link previews', 'Cards for pasted links'],
    ['apologies', 'vn-apologies', 'Say sorry with an animation'], ['colosseum', 'VN Colosseum', 'Board games, including vs computer']
  ];
  var cfgLoaded = false;
  async function loadCfg(force) {
    var c = sb(); if (!c) return;
    if (cfgLoaded && !force) return;                    /* v108: read once per app open (the admin's "Reload settings" button forces a fresh read) */
    try {
      var r = await c.from('app_config').select('key,value'); if (r.error || !r.data) return;
      var o = {}; r.data.forEach(function (x) { o[x.key] = x.value; }); CFG = o; cfgLoaded = true; ls.set(CFG_KEY, JSON.stringify(o));
    } catch (_) {}
    applyCfg();
  }
  function feat(k) { var f = CFG.features; return !(f && f[k] === false); }
  /* v57: the live app_config stores announcement, maintenance, limits and music as objects. Older versions stored plain strings / flat keys; both are read. */
  var LEVELS = ['info', 'success', 'warning', 'critical'];
  var isObj = function (v) { return v && typeof v === 'object' && !Array.isArray(v); };
  function annCfg(src) {
    var a = (src || CFG).announcement;
    if (isObj(a)) { var t = String(a.text || '').trim(); return { on: a.on === true && !!t, text: t, level: LEVELS.indexOf(a.level) >= 0 ? a.level : 'info', at: Number(a.at) || 0 }; }
    var t2 = String(a == null ? '' : a).trim(); return { on: !!t2 && t2 !== '[object Object]', text: t2, level: 'info', at: 0 };
  }
  function maintCfg() {
    var m = CFG.maintenance; if (isObj(m)) return { on: m.on === true, message: String(m.message || '') };
    return { on: CFG.maintenance_mode === true, message: '' };
  }
  function lim(k, d) { var L = CFG.limits; if (isObj(L) && L[k] != null && L[k] !== '') return Number(L[k]); if (CFG[k] != null && CFG[k] !== '' && !isObj(CFG[k])) return Number(CFG[k]); return d; }
  function musicCfg() {
    var m = Object.assign({ youtube: true, autoplay: true, max_volume: 300, allow_downloads: true, hide_explicit: false, blocklist: '', cache_epoch: 0 }, isObj(CFG.music) ? CFG.music : {});
    var f = CFG.features || {}; m.home = f.musicHome !== false; m.type_suggest = f.musicTypeSuggest !== false; return m;
  }
  function applyMusicPolicy() { try { if (window.VNMusic && VNMusic.setPolicy) VNMusic.setPolicy(musicCfg()); } catch (_) {} }
  var pageStart = Date.now();
  function checkReload() {   /* "Make everyone reload" (Admin → Tools): reload once when reload_at is newer than this page and than the last one handled */
    var at = Number(CFG.reload_at) || 0, seen = Number(ls.get('vn57_reload_seen')) || 0;
    if (at > 1e12 && at > seen && at > pageStart - 5000) { ls.set('vn57_reload_seen', String(at)); toast('Updating…'); later(function () { location.reload(); }, 800); }
    else if (at > seen && at <= pageStart) ls.set('vn57_reload_seen', String(at));
  }
  function applyCfg() {
    FEATURES.forEach(function (f) { R.classList.toggle('vn-off-' + f[0], !feat(f[0])); });
    if (CFG.app_name) { try { D.title = String(CFG.app_name); } catch (_) {} }
    var mi = $('messageInput'); if (mi) { var n = lim('max_message_chars', 0); if (n > 0 && n <= 20000) mi.maxLength = n; }
    var su = $('signupTab'); if (su) su.style.display = CFG.registration_open === false ? 'none' : '';
    maintenance(); announce(); applyMusicPolicy(); checkReload();
  }
  function maintenance() {
    var m = maintCfg(), on = m.on && !isAdmin, el = $('vn54Maint');
    if (!on) { if (el) el.remove(); return; }
    var msg = m.message || ((CFG.app_name || 'VNmessenger') + ' is being updated. Please try again in a little while.');
    if (el) { var pp = el.querySelector('p'); if (pp && pp.textContent !== msg) pp.textContent = msg; return; }
    el = D.createElement('div'); el.id = 'vn54Maint'; el.className = 'vn54-maint'; el.setAttribute('role', 'alertdialog');
    el.innerHTML = '<div><b>We’ll be right back</b><p>' + esc(msg) + '</p><button type="button" class="vn54-btn">Try again</button></div>';
    el.querySelector('button').onclick = function () { location.reload(); };
    D.body.appendChild(el);
  }
  var ANN_ICON = { info: 'ℹ️', success: '✅', warning: '⚠️', critical: '🚨' };
  function annKey(a) { return 'vn54ann_' + hash(a.level + '|' + a.at + '|' + a.text); }
  function announce() {
    var a = annCfg(), el = $('vn54Ann');
    if (!a.on || ls.get(annKey(a)) === '1') { if (el) el.remove(); return; }
    if (el && el.dataset.t === annKey(a)) return; if (el) el.remove();
    el = D.createElement('div'); el.id = 'vn54Ann'; el.className = 'vn54-ann lvl-' + a.level; el.dataset.t = annKey(a); el.setAttribute('role', a.level === 'critical' || a.level === 'warning' ? 'alert' : 'status');
    el.innerHTML = '<i aria-hidden="true">' + ANN_ICON[a.level] + '</i><span>' + esc(a.text) + '</span><button type="button" aria-label="Dismiss announcement">×</button>';
    el.querySelector('button').onclick = function () { ls.set(annKey(a), '1'); el.remove(); };
    D.body.appendChild(el);
  }
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h); }

  /* upload size limit (everyone except the admin) */
  D.addEventListener('change', function (e) {
    var t = e.target; if (isAdmin || !t || t.type !== 'file' || !t.files || !t.files.length) return;
    var mb = lim('max_upload_mb', 25) || 25, cap = mb * 1048576;
    for (var i = 0; i < t.files.length; i++) if (t.files[i].size > cap) { toast('That file is too big. The limit is ' + mb + ' MB.'); try { t.value = ''; } catch (_) {} e.stopImmediatePropagation(); return; }
  }, true);

  /* feature: calls switched off */
  (function () {
    var tries = 0, t = setInterval(function () {
      if (typeof window.startCall === 'function' && !window.startCall.__v54) {
        var o = window.startCall, w = function () { if (!feat('calls') && !isAdmin) { toast('Calls are switched off for now.'); return; } return o.apply(this, arguments); };
        w.__v54 = 1; try { window.startCall = w; } catch (_) {}
        clearInterval(t);
      } else if (++tries > 80) clearInterval(t);
    }, 500);
  })();

  /* banned accounts */
  async function checkBan() {
    var p = me(), c = sb(); if (!p || !c) return;
    try {
      var r = await c.from('vn_user_flags').select('banned,suspended_until').eq('user_id', p.id).maybeSingle();
      var until = r.data && r.data.suspended_until ? Date.parse(r.data.suspended_until) : 0;
      if (r.data && r.data.banned === true && (!until || until > Date.now())) { toast('This account has been suspended.'); await c.auth.signOut(); later(function () { location.reload(); }, 900); }
    } catch (_) {}
  }

  /* ---------------------------------------------------------
     2. Requests tab
  --------------------------------------------------------- */
  var reqs = [], lastIn = -1, reqBusy = false;
  var pane = function () { return $('peoplePaneRequests'); };
  function buildPane() {
    var p = pane(); if (!p || $('vn54Req')) return;
    p.innerHTML = '<div id="vn54Req" class="vn54-req">' +
      '<div class="vn54-card"><b>Send a request</b><p>Ask someone to be your friend. They need to accept before you can chat.</p>' +
      '<div class="add-contact"><input id="vn54ReqUser" type="text" autocomplete="off" aria-label="Username" placeholder="Username"><button id="vn54ReqSend" class="small-btn" type="button">Send</button></div></div>' +
      '<div id="vn54ReqIn"></div><div id="vn54ReqOut"></div></div>';
    $('vn54ReqSend').onclick = sendReq;
    $('vn54ReqUser').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); sendReq(); } });
    p.addEventListener('click', onReqClick);
    renderReqs();
  }
  var MSG = { SENT: 'Request sent.', ACCEPTED: 'You are now friends.', NOT_FOUND: 'No one has that username.', SELF: 'You cannot add yourself.', ALREADY: 'You are already friends.',
    PENDING: 'You already sent a request.', BLOCKED: 'You cannot send a request to this person.', LIMIT: 'You sent too many requests today. Try again tomorrow.', BANNED: 'Your account cannot send requests.', NO_USER: 'Please log in again.' };
  async function sendReq(name) {
    var c = sb(); if (!c || !me()) return false;
    var inp = $('vn54ReqUser'), u = String(typeof name === 'string' ? name : (inp && inp.value) || '').trim().replace(/^@/, '');
    if (!u) return false;
    var r = await c.rpc('vn_send_friend_request', { p_username: u });
    if (r.error) { if (/PGRST202|function/i.test(String(r.error.code) + r.error.message)) return 'fallback'; toast('Could not send the request. Please try again.'); return false; }
    var d = r.data || {}; toast(MSG[d.code] || (d.ok ? 'Done.' : 'Something went wrong.'));
    if (d.ok) { if (inp) inp.value = ''; if (d.code === 'ACCEPTED') afterAccept(); refreshReqs(); }
    return !!d.ok;
  }
  function afterAccept() { try { typeof loadContacts === 'function' && loadContacts(); typeof loadConversations === 'function' && loadConversations(); } catch (_) {} }
  async function refreshReqs() {
    var c = sb(); if (!c || !me() || reqBusy) return; reqBusy = true;
    try {
      var r = await c.rpc('vn_my_requests'); if (!r.error && Array.isArray(r.data)) reqs = r.data;
    } catch (_) {} finally { reqBusy = false; }
    var n = reqs.filter(function (x) { return x.direction === 'in'; }).length;
    if (lastIn >= 0 && n > lastIn) toast('You have a new friend request.');
    lastIn = n; badge(n); renderReqs();
  }
  function badge(n) { var b = $('vnReqBadge'); if (!b) return; b.textContent = n > 9 ? '9+' : String(n); b.hidden = !n; }
  function row(x) {
    var name = esc(x.display_name || x.username), av = x.avatar_url ? '<img src="' + esc(x.avatar_url) + '" alt="">' : esc((name[0] || '?').toUpperCase());
    var btns = x.direction === 'in'
      ? '<button class="small-btn" data-act="accept" data-id="' + esc(x.id) + '">Accept</button><button class="small-btn vn54-ghost" data-act="decline" data-id="' + esc(x.id) + '">Decline</button>'
      : '<button class="small-btn vn54-ghost" data-act="cancel" data-id="' + esc(x.id) + '">Cancel</button>';
    return '<div class="list-item vn54-reqrow"><div class="avatar">' + av + '</div><div class="list-content"><div class="list-title"><span>' + name + '</span></div><div class="list-preview">@' + esc(x.username) + '</div></div><div class="vn54-acts">' + btns + '</div></div>';
  }
  function renderReqs() {
    var i = $('vn54ReqIn'), o = $('vn54ReqOut'); if (!i || !o) return;
    var inn = reqs.filter(function (x) { return x.direction === 'in'; }), out = reqs.filter(function (x) { return x.direction === 'out'; });
    i.innerHTML = '<div class="vn54-h">Received' + (inn.length ? ' · ' + inn.length : '') + '</div>' + (inn.length ? inn.map(row).join('') : '<div class="empty">No new requests.</div>');
    o.innerHTML = out.length ? '<div class="vn54-h">Sent · ' + out.length + '</div>' + out.map(row).join('') : '';
  }
  async function onReqClick(e) {
    var b = e.target.closest && e.target.closest('button[data-act]'); if (!b) return;
    var c = sb(), id = b.dataset.id, act = b.dataset.act; b.disabled = true;
    try {
      var r = act === 'cancel' ? await c.from('friend_requests').delete().eq('id', id)
        : await c.from('friend_requests').update({ status: act === 'accept' ? 'accepted' : 'declined' }).eq('id', id);
      if (r.error) throw r.error;
      toast(act === 'accept' ? 'Friend added.' : act === 'decline' ? 'Request declined.' : 'Request cancelled.');
      if (act === 'accept') afterAccept();
    } catch (_) { toast('That did not work. Please try again.'); b.disabled = false; }
    refreshReqs();
  }
  /* the Friends tab "Find" button now sends a request (falls back to the old direct add if 018 is not installed yet) */
  D.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('#findContactBtn'); if (!b || b.__v54) return;
    var inp = $('contactUsername'), u = inp && inp.value.trim(); if (!u) return;
    e.stopImmediatePropagation(); e.preventDefault();
    var r = await sendReq(u);
    if (r === 'fallback') { b.__v54 = 1; b.click(); b.__v54 = 0; } else if (inp && r) inp.value = '';
  }, true);
  var reqTimer = null;
  function startReqs() {
    buildPane(); refreshReqs(); if (reqTimer) return;
    reqTimer = setInterval(function () { if (!D.hidden && !(window.VN && VN.skipTick && VN.skipTick('v54req'))) refreshReqs(); }, 45000);
    try {
      /* plan75 R3: only this person's requests (to_user_id / from_user_id = me), and the channels are removed on logout */
      var c = sb(), m = me(); if (c && c.channel && m) {
        var f1 = c.channel('vn54-fr-to').on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests', filter: 'to_user_id=eq.' + m.id }, function () { refreshReqs(); }).subscribe();
        var f2 = c.channel('vn54-fr-from').on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests', filter: 'from_user_id=eq.' + m.id }, function () { refreshReqs(); }).subscribe();
        document.addEventListener('vn:logout', function () { try { c.removeChannel(f1); c.removeChannel(f2); } catch (_) {} if (reqTimer) { clearInterval(reqTimer); reqTimer = null; } }, { once: true });
      }
    } catch (_) {}
    D.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#hubTab')) later(function () { buildPane(); refreshReqs(); }, 40); });
  }

  /* ---------------------------------------------------------
     3. technical settings: admin only
  --------------------------------------------------------- */
  var ADMIN_ROWS = ['advanced options', 'efficiency tools', 'keyboard shortcuts', 'features', 'app health check', 'gateway address', 'gateway key', 'test connection', 'use a backup ai gateway',
    'model', 'quality', 'sync tolerance', 'share system audio', 'allow viewers to point', 'performance mode', 'pause animations when idle', 'load images only when needed',
    'export device preferences', 'import device preferences', 'reset device preferences', 'export settings', 'import settings', 'extra shortcuts', 'open command palette', 'fullscreen',
    'reset together settings', 'smart text', 'open links', 'default playback speed', 'character counter'];
  var ADMIN_BLOCKS = ['free-tier safety', 'background delivery', 'error log', 'performance and data', 'more tools', 'backup and storage'];
  var tagTimer = 0;
  function tagTech() {
    var host = $('profilePage'); if (!host) return;
    host.querySelectorAll('.vns-row').forEach(function (r) {
      var t = r.querySelector('.vns-title'); var s = ((t && t.textContent) || '').trim().toLowerCase();
      if (ADMIN_ROWS.indexOf(s) >= 0) r.setAttribute('data-vn-admin', '');
    });
    host.querySelectorAll('.vn12-pro-block').forEach(function (b) {
      var h = b.querySelector('.vn12-pro-bh b'); var s = ((h && h.textContent) || '').trim().toLowerCase();
      if (ADMIN_BLOCKS.indexOf(s) >= 0) b.setAttribute('data-vn-admin', '');
    });
    host.querySelectorAll('[data-page="storage"] .vns-heading, [data-page="about"] .vns-heading').forEach(function (h) {
      if (/database|connection|server|supabase|developer/i.test(h.textContent)) h.setAttribute('data-vn-admin', '');
    });
  }
  function watchSettings() {
    var host = $('profilePage'); if (!host || host.__v54) return; host.__v54 = 1;
    new MutationObserver(function () { clearTimeout(tagTimer); tagTimer = later(tagTech, 60); }).observe(host, { childList: true, subtree: true });
    tagTech();
  }

  /* ---------------------------------------------------------
     4. Admin console
  --------------------------------------------------------- */
  function injectAdminRow() {
    var home = D.querySelector('#vnSettingsShell .vns-home'); if (!home || $('vn54AdminRow')) return;
    if (!isAdmin && !(adminHint && migrationMissing)) return;
    if (!window.VNSettings || !VNSettings.rowEl) return;
    /* plan75 U1: the shared row builder (was a hand-built button) */
    var b = VNSettings.rowEl({ id: 'vn54AdminRow', cls: 'vn54-adminrow', iconPath: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>', title: 'Admin console',
      sub: isAdmin ? 'Manage app settings, users, reports and roadmap' : 'Database update needed — tap for steps', end: '›', onClick: openAdmin });
    var sec = $('vn54AdminSection');
    if (!sec) { sec = D.createElement('section'); sec.id = 'vn54AdminSection'; sec.className = 'vn54-admin-section'; var h = D.createElement('div'); h.classList.add('vns-heading', 'vn54-admin-heading'); h.textContent = 'Administration'; var g = D.createElement('div'); g.classList.add('vns-group'); sec.append(h, g); home.appendChild(sec); }
    (sec.querySelector('.vns-group') || sec).appendChild(b);
  }
  var DB_LABELS = { max_message_chars: ['Longest message (characters)', 'Longer text is cut'], db_warn_mb: ['Database warning (MB)', 'Usage report flags above this'], db_squeeze_mb: ['Database squeeze (MB)', 'Nightly clean-up gets stricter above this'],
    storage_warn_mb: ['File storage warning (MB)', 'Usage report flags above this'], media_keep_days: ['Keep chat media (days)', '0 = keep forever'], emergency_trim_messages: ['Emergency trim (0 off / 1 on)', 'Deletes oldest messages if still over the limit'] };
  var tab = 'overview', draft = {}, limitsDraft = {}, adminEl = null;
  var AI_MODELS = ['', 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];

  function openAdmin() {
    if (!isAdmin) { migrationHelp(); return; }
    if (adminEl) adminEl.remove(); draft = {}; limitsDraft = {};
    adminEl = D.createElement('div'); adminEl.className = 'vn54-admin'; adminEl.id = 'vn54Admin'; adminEl.setAttribute('role', 'dialog'); adminEl.setAttribute('aria-label', 'Admin console');
    adminEl.innerHTML = '<div class="vn54-top"><button type="button" class="vn54-x" aria-label="Close">‹</button><h2>Admin console</h2><button type="button" id="vn54Save" class="vn54-btn" disabled>Save</button></div>' +
      '<div class="vn54-tabs" role="tablist"></div><div class="vn54-body" id="vn54Body"></div>';
    D.body.appendChild(adminEl);
    adminEl.querySelector('.vn54-x').onclick = closeAdmin; $('vn54Save').onclick = saveAll;
    var tabs = [['overview', 'Overview'], ['announce', 'Announcements'], ['limits', 'Storage & limits'], ['app', 'App & domain'], ['features', 'Features'], ['music', 'Music'], ['ai', 'AI'], ['users', 'Users'], ['reports', 'Reports'], ['trends', 'Trends'], ['audit', 'Activity'], ['tools', 'Tools'], ['roadmap', 'Remaining work']];
    var tb = adminEl.querySelector('.vn54-tabs');
    tabs.forEach(function (t) { var b = D.createElement('button'); b.type = 'button'; b.textContent = t[1]; b.dataset.t = t[0]; b.onclick = function () { go(t[0]); }; tb.appendChild(b); });
    go(tab);
  }
  function closeAdmin() { if (adminEl) { adminEl.remove(); adminEl = null; } }
  function dirty() { var b = $('vn54Save'); if (b) b.disabled = !(Object.keys(draft).length || Object.keys(limitsDraft).length); }
  function go(t) {
    tab = t; adminEl.querySelectorAll('.vn54-tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.t === t); });
    var body = $('vn54Body'); body.innerHTML = '<div class="vn54-info">Loading…</div>'; body.scrollTop = 0;
    ({ overview: tOverview, announce: tAnnounce, limits: tLimits, app: tApp, features: tFeatures, music: tMusic, ai: tAi, users: tUsers, reports: tReports, trends: tTrends, audit: tAudit, tools: tTools, roadmap: tRoadmap }[t] || tOverview)(body);
  }
  /* object-valued keys (limits, music, maintenance): edit one field, keep the others */
  function ov(k, f, d) { var b = isObj(draft[k]) ? draft[k] : (isObj(CFG[k]) ? CFG[k] : {}); return b[f] != null ? b[f] : d; }
  function setOv(k, f, v) { draft[k] = Object.assign({}, isObj(CFG[k]) ? CFG[k] : {}, isObj(draft[k]) ? draft[k] : {}); draft[k][f] = v; dirty(); }
  var cv = function (k, d) { return draft.hasOwnProperty(k) ? draft[k] : (CFG.hasOwnProperty(k) ? CFG[k] : d); };
  function fText(body, k, label, hint, ph) {
    var w = D.createElement('label'); w.className = 'vn54-f'; w.innerHTML = '<span>' + esc(label) + '</span>' + (hint ? '<small>' + esc(hint) + '</small>' : '') + '<input type="text" placeholder="' + esc(ph || '') + '">';
    var i = w.querySelector('input'); i.value = cv(k, ''); i.oninput = function () { draft[k] = i.value; dirty(); }; body.appendChild(w);
  }
  function fNum(body, k, label, hint, min, max) {
    var w = D.createElement('label'); w.className = 'vn54-f'; w.innerHTML = '<span>' + esc(label) + '</span>' + (hint ? '<small>' + esc(hint) + '</small>' : '') + '<input type="number" inputmode="numeric" min="' + min + '" max="' + max + '">';
    var i = w.querySelector('input'); i.value = cv(k, ''); i.oninput = function () { var n = Number(i.value); if (i.value !== '' && n >= min && n <= max) { draft[k] = n; dirty(); } }; body.appendChild(w);
  }
  function fSwitch(body, label, hint, get, set) {
    var w = D.createElement('label'); w.className = 'vn54-sw'; w.innerHTML = '<span><b>' + esc(label) + '</b>' + (hint ? '<small>' + esc(hint) + '</small>' : '') + '</span><input type="checkbox" role="switch"><i></i>';
    var i = w.querySelector('input'); i.checked = !!get(); i.onchange = function () { set(i.checked); dirty(); }; body.appendChild(w);
  }
  function fSelect(body, k, label, hint, opts) {
    var w = D.createElement('label'); w.className = 'vn54-f'; w.innerHTML = '<span>' + esc(label) + '</span>' + (hint ? '<small>' + esc(hint) + '</small>' : '') + '<select></select>';
    var s = w.querySelector('select'); opts.forEach(function (o) { var e = D.createElement('option'); e.value = o; e.textContent = o || 'Automatic (recommended)'; s.appendChild(e); });
    s.value = cv(k, ''); s.onchange = function () { draft[k] = s.value; dirty(); }; body.appendChild(w);
  }
  var h3 = function (body, t) { var h = D.createElement('div'); h.className = 'vn54-h'; h.textContent = t; body.appendChild(h); };
  async function rpc(name, args) { var c = sb(); var r = await c.rpc(name, args || {}); if (r.error) throw r.error; return r.data; }

  var repFilter = 'open';
  async function tReports(body) {
    try {
      var rows = await rpc('vn_admin_reports_list', { p_limit: 100 }), flags = [];
      try { flags = await rpc('vn_admin_flags_list', { p_limit: 20 }); } catch (_) {}
      body.innerHTML = '';
      if (flags && flags.length) {
        h3(body, 'Flagged accounts');
        flags.forEach(function (f) { var d = D.createElement('div'); d.className = 'vn54-rep'; d.innerHTML = '<b>@' + esc(f.username || 'unknown') + '</b><small>' + esc(f.reason === 'multiple_reports' ? 'Reported by 3 or more people this week' : f.reason) + ' · ' + esc(new Date(f.created_at).toLocaleString()) + '</small>'; body.appendChild(d); });
      }
      var bar = D.createElement('div'); bar.className = 'acts'; bar.style.margin = '8px 0';
      [['open', 'Open'], ['reviewed', 'Reviewed'], ['dismissed', 'Dismissed'], ['all', 'All']].forEach(function (f) {
        var n = (rows || []).filter(function (x) { return f[0] === 'all' || x.status === f[0]; }).length;
        var bt = D.createElement('button'); bt.type = 'button'; bt.className = 'vn54-btn' + (repFilter === f[0] ? ' on' : ''); bt.textContent = f[1] + ' (' + n + ')';
        bt.onclick = function () { repFilter = f[0]; tReports(body); }; bar.appendChild(bt);
      });
      body.appendChild(bar);
      var list = (rows || []).filter(function (x) { return repFilter === 'all' || x.status === repFilter; });
      if (!list.length) { var e = D.createElement('div'); e.className = 'vn54-info'; e.textContent = repFilter === 'open' ? 'No open reports. Reports from the message menu appear here.' : 'Nothing here.'; body.appendChild(e); return; }
      list.forEach(function (x) {
        var d = D.createElement('div'); d.className = 'vn54-rep';
        d.innerHTML = '<b>@' + esc(x.reported || 'unknown') + (x.reported_count > 1 ? ' · ' + x.reported_count + ' reports in 30 days' : '') + '</b><small>reported by @' + esc(x.reporter || 'unknown') + ' · ' + esc(new Date(x.created_at).toLocaleString()) + (x.message_id ? ' · about a message' : '') + ' · ' + esc(x.status) + '</small><p>' + esc(x.reason || 'No reason given') + '</p>' + (x.note ? '<small>Note: ' + esc(x.note) + '</small>' : '') + '<div class="acts"></div>';
        var a = d.querySelector('.acts');
        function setStatus(st) {
          return async function () {
            var note = st === 'open' ? null : (await vnPrompt('Note for your records (optional)', x.note || '')); if (note === null && st !== 'open') return;
            try { await rpc('vn_admin_report_set', { p_report: x.id, p_status: st, p_note: note }); toast('Report marked ' + st + '.'); tReports(body); } catch (er) { toast('Could not update: ' + (er.message || 'error')); }
          };
        }
        if (x.status !== 'reviewed') { var r1 = D.createElement('button'); r1.type = 'button'; r1.className = 'vn54-btn'; r1.textContent = 'Mark reviewed'; r1.onclick = setStatus('reviewed'); a.appendChild(r1); }
        if (x.status !== 'dismissed') { var r2 = D.createElement('button'); r2.type = 'button'; r2.className = 'vn54-btn'; r2.textContent = 'Dismiss'; r2.onclick = setStatus('dismissed'); a.appendChild(r2); }
        if (x.status !== 'open') { var r3 = D.createElement('button'); r3.type = 'button'; r3.className = 'vn54-btn'; r3.textContent = 'Reopen'; r3.onclick = setStatus('open'); a.appendChild(r3); }
        var b = D.createElement('button'); b.type = 'button'; b.className = 'vn54-btn'; b.textContent = 'Suspend @' + (x.reported || 'user');
        b.onclick = async function () {
          if (!x.reported_id || !(await vnConfirm('Suspend @' + x.reported + '? They will not be able to use the app until you restore the account in Users.'))) return;
          try { await rpc('vn_admin_set_user', { p_user: x.reported_id, p_banned: true, p_reason: ('Report: ' + (x.reason || '')).slice(0, 200) }); toast('Account suspended.'); } catch (e) { toast('Could not suspend: ' + (e.message || 'error')); }
        };
        a.appendChild(b); body.appendChild(d);
      });
    } catch (e) { body.innerHTML = '<div class="vn54-info">Could not load reports. ' + esc(e.message || '') + '</div>'; }
  }
  async function tTrends(body) {
    try {
      var rows = await rpc('vn_admin_trends', { p_days: 30 }); body.innerHTML = '';
      if (!rows || !rows.length) { body.innerHTML = '<div class="vn54-info">No history yet. A daily snapshot is saved at about 03:45 UTC, so charts fill in over the coming days.</div>'; return; }
      function chart(title, key, fmt) {
        h3(body, title);
        var max = Math.max.apply(null, rows.map(function (r) { return Number(r[key]) || 0; }).concat([1])), w = 300, h = 80, bw = Math.max(2, Math.floor(w / rows.length) - 2);
        var bars = rows.map(function (r, i) { var v = Number(r[key]) || 0, bh = Math.max(1, Math.round(v / max * (h - 4))); return '<rect x="' + (i * (bw + 2)) + '" y="' + (h - bh) + '" width="' + bw + '" height="' + bh + '" rx="1" fill="currentColor"><title>' + esc(r.day) + ': ' + esc(fmt ? fmt(v) : v) + '</title></rect>'; }).join('');
        var last = rows[rows.length - 1];
        var d = D.createElement('div'); d.className = 'vn54-rep';
        d.innerHTML = '<svg viewBox="0 0 ' + Math.max(w, rows.length * (bw + 2)) + ' ' + h + '" width="100%" height="' + h + '" role="img" aria-label="' + esc(title) + ' over the last ' + rows.length + ' days" style="color:var(--primary,#5b6cff)">' + bars + '</svg><small>Latest: ' + esc(fmt ? fmt(Number(last[key]) || 0) : last[key]) + ' · ' + esc(rows[0].day) + ' to ' + esc(last.day) + '</small>';
        body.appendChild(d);
      }
      chart('Messages per day', 'messages'); chart('Active people (last 24 hours)', 'active_users'); chart('New accounts per day', 'new_users'); chart('Total accounts', 'users');
      chart('Database size', 'db_mb', function (v) { return v.toFixed(1) + ' MB'; });
    } catch (e) { body.innerHTML = '<div class="vn54-info">Could not load trends. ' + esc(e.message || '') + '</div>'; }
  }
  function tRoadmap(body) {
    var wrap = D.createElement('div'); wrap.className = 'vn54-roadmap';
    function card(title, status, description) { var c = D.createElement('section'); c.className = 'vn54-card vn54-roadmap-card'; var b = D.createElement('b'); b.textContent = title; var tag = D.createElement('span'); tag.className = 'vn54-roadmap-status'; tag.textContent = status; var p = D.createElement('p'); p.textContent = description; c.append(b, tag, p); wrap.appendChild(c); }
    var intro = D.createElement('div'); intro.className = 'vn54-info'; intro.textContent = 'Work tracker based on plan81.md. These are release and verification tasks, not automatic deployment actions. Database changes and production configuration remain separate approvals.'; body.appendChild(intro);
    var h1 = D.createElement('h3'); h1.className = 'vn54-h'; h1.textContent = 'Already present in this build'; wrap.appendChild(h1);
    card('Draft labels and swipe actions (B1)', 'Code present · device QA', 'Draft indicators and configurable swipe actions are implemented. Confirm behaviour on two real phones.');
    card('Undo delete-for-me and pin reorder (B2)', 'Code present · device QA', 'Undo flow and drag-reorder support are present. Verify touch behaviour on Android and iOS.');
    card('Shared wallpaper', 'Code present · account QA', 'Existing per-chat and shared-look sync is retained. Verify both accounts see updates and private-media rules are respected.');
    card('Smart autoplay and queue safeguards', 'Code updated · playback QA', 'Smart autoplay is the default. Queue size and duplicate checks are bounded; verify fast skipping and screen-locked playback.');
    card('Settings backup validation', 'Code updated · import QA', 'Full backup now validates known settings and device preferences. Test old backups and cross-device import before production use.');
    var h2 = D.createElement('h3'); h2.className = 'vn54-h'; h2.textContent = 'Needs owner action or live verification'; wrap.appendChild(h2);
    card('Y3 · Two-phone release test', 'Owner action', 'Test navigation layers, offline outbox, low-data mode, settings persistence, locked-screen playback, and calls across different mobile networks.');
    card('Y1 · AI function secrets', 'Supabase dashboard', 'Set ALLOWED_ORIGIN to the exact deployed app origin. Add REQUIRE_SESSION only after every account has signed in once after the Auth move.');
    card('Y4 · Deploy and private-media rollout', 'Separate deployment', 'Deploy dist and the username-auth function, then test two accounts. Enable private media and apply migration 029 only in the documented order.');
    card('Y8 · Edge-function JWT review', 'Supabase review', 'Review each function independently. Keep login/passkey functions unauthenticated by JWT; check trigger/scheduled functions before changes.');
    card('Y2 · TURN relay', 'Optional · external setup', 'Requires a TURN provider credential and two-network call testing. Not configured in this archive.');
    card('Y5 · Vendor Supabase JS', 'Needs vendor file', 'Requires the approved supabase-js 2.45.4 UMD file to be added locally and service-worker/CSP updated.');
    card('Y6 · JS bundle and SRI', 'Optional · PC/npm', 'Requires a Node/npm workstation and bundle-size comparison. Not needed to block a basic deploy.');
    card('Y7 · Migration 035', 'Reported complete in plan81.md', 'The plan says stories.link_url validation migration 035 is already applied. Confirm the target project before any later schema work.');
    card('Y9 · Release defaults', 'Defaults applied · confirm on device', 'Smart autoplay is the default. Keep artist-based suggestions until the two-phone test passes; keep bulk playlist/album downloads behind the admin switch; no edge proxy.');
    card('B3 · Equaliser and My week', 'Code updated · device QA', 'Local-file EQ and the weekly listening summary are implemented. EQ does not process Saavn or YouTube streams.');
    card('B4 · Three-tap onboarding and Catch me up', 'Blocked by Y1 + AI verification', 'Complete after the AI function is secured and one AI reply is confirmed on a signed-in account.');
    card('B5 · Message to self and refresh/shelf actions', 'Remaining feature work', 'Implement as a separate release, preserving existing chat and shelf behaviour.');
    card('Part C · DB-backed and larger features', 'Separate scoped releases', 'Typing/last-seen controls, pinned messages, reply from notification, location, group calls and other DB-dependent items need their own migration and rollback plans.');
    body.appendChild(wrap);
  }

  async function tOverview(body) {
    try {
      var o = await rpc('vn_admin_overview'), lim2 = {}; try { (await rpc('vn_admin_limits')).forEach(function (x) { lim2[x.key] = Number(x.value); }); } catch (_) {}
      body.innerHTML = '';
      var g = D.createElement('div'); g.className = 'vn54-grid';
      [['Accounts', o.users], ['New this week', o.new_7d], ['Online now', o.online], ['Messages stored', o.messages], ['Messages today', o.messages_24h], ['Conversations', o.conversations], ['Stories', o.stories], ['Open requests', o.pending_requests], ['Reports', o.reports], ['Suspended', o.banned]]
        .forEach(function (st) { g.insertAdjacentHTML('beforeend', '<div class="vn54-stat"><b>' + Number(st[1] || 0).toLocaleString() + '</b><small>' + st[0] + '</small></div>'); });
      body.appendChild(g);
      meter(body, 'Database', o.db_mb, lim2.db_squeeze_mb || 500, 'MB');
      if (Number(o.db_mb) >= 0.8 * (lim2.db_squeeze_mb || 500)) body.insertAdjacentHTML('beforeend', '<div class="vn54-info">⚠ The database is above 80% of the free limit. Prune old data or upgrade the plan.</div>');
      try {
        var u = await rpc('vn_admin_usage'); if (u && u.length) {
          h3(body, 'Free-plan usage');
          u.forEach(function (x) { body.insertAdjacentHTML('beforeend', '<div class="vn54-meter"><div><b>' + esc(x.item) + '</b><span>' + esc(x.value) + (x.free_tier_limit ? ' / ' + esc(x.free_tier_limit) : '') + (x.status ? ' · ' + esc(x.status) : '') + '</span></div></div>'); });
        }
      } catch (_) {}
      body.insertAdjacentHTML('beforeend', '<div class="vn54-info">Free plan limits: 500 MB database, 1 GB files. Change the warning levels in “Storage &amp; limits”.</div>');
      var rb = D.createElement('button'); rb.className = 'vn54-btn vn54-wide'; rb.textContent = 'Refresh'; rb.onclick = function () { go('overview'); }; body.appendChild(rb);
    } catch (e) { body.innerHTML = '<div class="vn54-info">Could not load the numbers. ' + esc(e.message || '') + '</div>'; }
  }
  function meter(body, name, v, max, unit) {
    v = Number(v); var has = isFinite(v), pct = has ? Math.min(100, Math.round(v / max * 100)) : 0;
    body.insertAdjacentHTML('beforeend', '<div class="vn54-meter"><div><b>' + name + '</b><span>' + (has ? v + ' ' + unit + ' of ' + max : 'not available') + '</span></div><div class="bar"><i class="' + (pct > 85 ? 'hot' : pct > 65 ? 'warm' : '') + '" style="width:' + pct + '%"></i></div></div>');
  }
  function fLim(body, k, label, hint, min, max, d) {
    var w = D.createElement('label'); w.className = 'vn54-f'; w.innerHTML = '<span>' + esc(label) + '</span>' + (hint ? '<small>' + esc(hint) + '</small>' : '') + '<input type="number" inputmode="numeric" min="' + min + '" max="' + max + '">';
    var i = w.querySelector('input'); i.value = ov('limits', k, lim(k, d)); i.oninput = function () { var n = Number(i.value); if (i.value !== '' && n >= min && n <= max) setOv('limits', k, n); }; body.appendChild(w);
  }
  async function tLimits(body) {
    try {
      var rows = await rpc('vn_admin_limits'); body.innerHTML = '';
      h3(body, 'Upload and chat limits (everyone)');
      fLim(body, 'max_upload_mb', 'Largest upload (MB)', 'Photos, videos, files and voice notes', 1, 500, 25);
      fLim(body, 'max_group_members', 'Most people in a group', '', 2, 5000, 256);
      fLim(body, 'max_contacts', 'Most contacts per person', '', 1, 20000, 2000);
      fLim(body, 'max_requests_pending', 'Open friend requests per person', '', 1, 1000, 50);
      fLim(body, 'story_hours', 'Stories last (hours)', '', 1, 168, 24);
      fLim(body, 'apologies_per_day', 'Sorry notes per person per day', 'vn-apologies', 1, 200, 20);
      fLim(body, 'ai_daily_chars', 'AI characters per person per day', 'Information for the AI tab', 1000, 1000000, 60000);
      h3(body, 'Storage and clean-up (database)');
      rows.forEach(function (x) {
        var L = DB_LABELS[x.key] || [x.key, x.note || ''];
        var w = D.createElement('label'); w.className = 'vn54-f'; w.innerHTML = '<span>' + esc(L[0]) + '</span><small>' + esc(L[1]) + '</small><input type="number" inputmode="numeric" min="0">';
        var i = w.querySelector('input'); i.value = limitsDraft.hasOwnProperty(x.key) ? limitsDraft[x.key] : x.value;
        i.oninput = function () { if (i.value !== '' && Number(i.value) >= 0) { limitsDraft[x.key] = Number(i.value); dirty(); } }; body.appendChild(w);
      });
    } catch (e) { body.innerHTML = '<div class="vn54-info">' + esc(e.message || 'Could not load limits.') + '</div>'; }
  }
  function tApp(body) {
    body.innerHTML = '';
    h3(body, 'Name and address');
    fText(body, 'app_name', 'App name', 'Shown in the browser tab', 'VNmessenger');
    fText(body, 'app_domain', 'App domain', 'Used for share and invite links, e.g. https://chat.example.com', 'https://');
    fText(body, 'support_email', 'Support email', 'Shown in help screens', 'help@example.com');
    h3(body, 'Instagram alerts');
    fText(body, 'instagram_handle', 'Official Instagram account', 'Shown to people when they link Instagram, e.g. vnmessenger', 'vnmessenger');
    fText(body, 'instagram_account_id', 'Instagram account ID', 'The numeric ID of that account (Meta developer dashboard). The access token is kept as a server secret, never here.', '17841400000000000');
    h3(body, 'Defaults for new people');
    var wd = D.createElement('label'); wd.className = 'vn54-f'; wd.innerHTML = '<span>Chat list order</span><small>Used until someone picks their own in Settings.</small><select><option value="pinned">Pinned, then recent</option><option value="recent">Recent activity</option><option value="unread">Unread first</option><option value="name">Name A to Z</option></select>';
    var sd = wd.querySelector('select'); sd.value = ov('defaults', 'chat_sort', 'pinned'); sd.onchange = function () { setOv('defaults', 'chat_sort', sd.value); }; body.appendChild(wd);
    var wl = D.createElement('label'); wl.className = 'vn54-f'; wl.innerHTML = '<span>Music home languages</span><small>Comma separated, e.g. Telugu, Hindi. Empty = the device language.</small><input type="text" placeholder="Telugu, Hindi">';
    var il = wl.querySelector('input'); var dl0 = ov('defaults', 'music_langs', ''); il.value = Array.isArray(dl0) ? dl0.join(', ') : String(dl0 || ''); il.oninput = function () { setOv('defaults', 'music_langs', il.value); }; body.appendChild(wl);
    h3(body, 'Control');
    fSwitch(body, 'Open registration', 'Turn off to hide “Sign up” on the login screen', function () { return cv('registration_open', true) !== false; }, function (v) { draft.registration_open = v; });
    fSwitch(body, 'Maintenance mode', 'Everyone except you sees a “be right back” screen', function () { return ov('maintenance', 'on', maintCfg().on) === true; }, function (v) { setOv('maintenance', 'on', v); });
    var w = D.createElement('label'); w.className = 'vn54-f'; w.innerHTML = '<span>Maintenance message</span><small>Shown on the “be right back” screen</small><input type="text" maxlength="200" placeholder="VNmessenger is being updated. Please try again in a few minutes.">';
    var i = w.querySelector('input'); i.value = ov('maintenance', 'message', maintCfg().message); i.oninput = function () { setOv('maintenance', 'message', i.value); }; body.appendChild(w);
  }
  /* ---- Announcements: write it, pick a style, see a live preview, publish or take it down ---- */
  function tAnnounce(body) {
    var cur = annCfg(), st = { text: cur.text, level: cur.level };
    body.innerHTML = ''; h3(body, 'Message to everyone');
    body.insertAdjacentHTML('beforeend', '<div class="vn54-info">Shown as a banner at the top of the app. People can dismiss it; publishing again (even with the same words) shows it to everyone again.</div>');
    var w = D.createElement('label'); w.className = 'vn54-f'; w.innerHTML = '<span>Announcement</span><small id="vn57Cnt">0 / 240</small><textarea rows="3" maxlength="240" placeholder="e.g. New music features this week!"></textarea>';
    var ta = w.querySelector('textarea'); ta.value = st.text; body.appendChild(w);
    var sw = D.createElement('div'); sw.className = 'vn57-levels'; sw.setAttribute('role', 'radiogroup'); sw.setAttribute('aria-label', 'Style');
    LEVELS.forEach(function (l) { var b = D.createElement('button'); b.type = 'button'; b.dataset.l = l; b.className = 'lvl-' + l; b.setAttribute('role', 'radio'); b.textContent = ANN_ICON[l] + ' ' + l[0].toUpperCase() + l.slice(1); b.onclick = function () { st.level = l; paint(); }; sw.appendChild(b); });
    body.appendChild(sw);
    var pv = D.createElement('div'); pv.className = 'vn57-preview'; body.appendChild(pv);
    var status = D.createElement('div'); status.className = 'vn54-info'; body.appendChild(status);
    var row = D.createElement('div'); row.className = 'vn57-row';
    var pub = D.createElement('button'); pub.type = 'button'; pub.className = 'vn54-btn'; pub.textContent = 'Publish now';
    var off = D.createElement('button'); off.type = 'button'; off.className = 'vn54-btn vn54-line'; off.textContent = 'Take it down';
    row.appendChild(pub); row.appendChild(off); body.appendChild(row);
    function paint() {
      var t = ta.value.trim(); st.text = ta.value; $('vn57Cnt').textContent = ta.value.length + ' / 240';
      sw.querySelectorAll('button').forEach(function (b) { var on = b.dataset.l === st.level; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
      pv.className = 'vn57-preview vn54-ann lvl-' + st.level; pv.innerHTML = '<i aria-hidden="true">' + ANN_ICON[st.level] + '</i><span>' + (t ? esc(t) : 'Your message appears here') + '</span><button type="button" tabindex="-1" aria-hidden="true">×</button>';
      pub.disabled = !t;
      var live = annCfg(); status.textContent = live.on ? 'Live now: “' + live.text.slice(0, 80) + (live.text.length > 80 ? '…' : '') + '” (' + live.level + ').' : 'No announcement is live.';
    }
    ta.oninput = paint; paint();
    pub.onclick = async function () {
      var t = ta.value.trim(); if (!t) return; pub.disabled = true;
      try { await saveKeys({ announcement: { on: true, text: t, level: st.level, at: Date.now() } }); toast('Announcement published.'); } catch (e) { toast('Could not publish: ' + (e.message || 'error')); }
      paint();
    };
    off.onclick = async function () {
      off.disabled = true;
      try { await saveKeys({ announcement: { on: false, text: annCfg().text || ta.value.trim(), level: st.level, at: Date.now() } }); toast('Announcement taken down.'); } catch (e) { toast('Could not change it: ' + (e.message || 'error')); }
      off.disabled = false; paint();
    };
  }
  /* ---- Music: what everyone's player may do ---- */
  function tMusic(body) {
    var m0 = musicCfg();
    body.innerHTML = ''; h3(body, 'Music for everyone');
    fSwitch(body, 'YouTube songs', 'Search and play songs from YouTube. Off = only songs people have on their own device.', function () { return ov('music', 'youtube', m0.youtube) !== false; }, function (v) { setOv('music', 'youtube', v); });
    fSwitch(body, 'Autoplay when the queue ends', 'Keep playing similar songs from the library instead of stopping. People can still turn it off in the player.', function () { return ov('music', 'autoplay', m0.autoplay) !== false; }, function (v) { setOv('music', 'autoplay', v); });
    fSwitch(body, 'Allow downloads', 'Shows the “Download” button for songs in the library', function () { return ov('music', 'allow_downloads', m0.allow_downloads) !== false; }, function (v) { setOv('music', 'allow_downloads', v); });
    h3(body, 'Content');
    fSwitch(body, 'Hide explicit songs for everyone', 'Uses the explicit flag the song source provides', function () { return ov('music', 'hide_explicit', m0.hide_explicit) === true; }, function (v) { setOv('music', 'hide_explicit', v); });
    var wb = D.createElement('label'); wb.className = 'vn54-f'; wb.innerHTML = '<span>Blocked words or artists</span><small>Comma separated. Matching songs are hidden from shelves and search.</small><input type="text" placeholder="e.g. word one, artist two">';
    var ib = wb.querySelector('input'); var bl0 = ov('music', 'blocklist', m0.blocklist); ib.value = Array.isArray(bl0) ? bl0.join(', ') : String(bl0 || ''); ib.oninput = function () { setOv('music', 'blocklist', ib.value); }; body.appendChild(wb);
    h3(body, 'Player');
    var w = D.createElement('label'); w.className = 'vn54-f'; w.innerHTML = '<span>Highest volume (%)</span><small>100 = normal. Above 100 boosts local songs (protect people’s ears).</small><input type="number" inputmode="numeric" min="50" max="300">';
    var i = w.querySelector('input'); i.value = ov('music', 'max_volume', m0.max_volume); i.oninput = function () { var n = Number(i.value); if (i.value !== '' && n >= 50 && n <= 300) setOv('music', 'max_volume', n); }; body.appendChild(w);
    body.insertAdjacentHTML('beforeend', '<div class="vn54-info">Press Save. Open players pick the change up within two minutes.</div>');
  }
  /* ---- Activity log (every admin change is recorded by the database) ---- */
  async function tAudit(body) {
    try {
      var rows = await rpc('vn_admin_audit_list', { p_limit: 60 }); body.innerHTML = ''; h3(body, 'Recent admin activity');
      if (!rows.length) { body.insertAdjacentHTML('beforeend', '<div class="vn54-info">Nothing yet. Changes you save here will be listed.</div>'); return; }
      rows.forEach(function (r) {
        var d = r.detail || {}, what = r.action === 'set_config' ? 'Changed “' + esc(d.key) + '”' : r.action === 'set_limit' ? 'Limit “' + esc(d.key) + '” → ' + esc(d.value) : r.action === 'signout_user' ? 'Signed an account out' : r.action === 'set_user' ? (d.banned === true ? 'Suspended an account' + (d.until ? ' until ' + new Date(d.until).toLocaleDateString() : '') : d.banned === false ? 'Restored an account' : 'Updated an account') : esc(r.action);
        body.insertAdjacentHTML('beforeend', '<div class="vn54-user"><div><b>' + what + '</b><small>' + esc(r.admin || 'admin') + ' · ' + new Date(r.created_at).toLocaleString() + '</small></div></div>');
      });
    } catch (e) { body.innerHTML = '<div class="vn54-info">' + esc(e.message || 'Could not load activity.') + '</div>'; }
  }
  function tFeatures(body) {
    body.innerHTML = ''; h3(body, 'Switch features on or off for everyone (you always keep access)');
    FEATURES.forEach(function (f) {
      fSwitch(body, f[1], f[2], function () { var fs = draft.features || CFG.features || {}; return fs[f[0]] !== false; },
        function (v) { var fs = Object.assign({}, CFG.features || {}, draft.features || {}); fs[f[0]] = v; draft.features = fs; });
    });
    fSwitch(body, 'Passkey sign-in (optional)', 'Adds “Sign in with a passkey” and Settings → Passkeys. Off until you switch it on; you always see it. Passwords keep working.', function () { var fs = draft.features || CFG.features || {}; return fs.passkeys === true; },
      function (v) { var fs = Object.assign({}, CFG.features || {}, draft.features || {}); fs.passkeys = v; draft.features = fs; });
    [['privateMedia', 'Private media (the 029 switch)', 'Turn on ONLY after the two-account test, then run migration 029. Photos, voice notes, avatars and downloads then use short-lived signed links. See docs/APPLY_029.md.', false],
     ['musicHome', 'Music home shelves', 'Trending, new releases, vibes, playlists and albums on the Suggested tab', true],
     ['musicTypeSuggest', 'Type-based music suggestions', 'Suggest by mood, genre, language and era. Off = the older artist-based suggestions.', true]].forEach(function (f) {
      fSwitch(body, f[1], f[2], function () { var fs = draft.features || CFG.features || {}; return f[3] ? fs[f[0]] !== false : fs[f[0]] === true; },
        function (v) { var fs = Object.assign({}, CFG.features || {}, draft.features || {}); fs[f[0]] = v; draft.features = fs; });
    });
    body.insertAdjacentHTML('beforeend', '<div class="vn54-info">New features you add later can be listed here too: add a key to <code>features</code> in <code>app_config</code> and the same switch appears.</div>');
  }
  async function tAi(body) {
    body.innerHTML = ''; h3(body, 'AI assistant');
    fSwitch(body, 'AI is on', 'Turns off every AI answer and Jarvis reply', function () { return cv('ai_enabled', true) !== false; }, function (v) { draft.ai_enabled = v; });
    fSelect(body, 'ai_model', 'AI model', 'Leave on automatic unless you know you need a specific one', AI_MODELS);
    var out = D.createElement('div'); out.className = 'vn54-info'; out.textContent = 'Press “Test AI” to check the connection.'; body.appendChild(out);
    var b = D.createElement('button'); b.className = 'vn54-btn vn54-wide'; b.textContent = 'Test AI'; body.appendChild(b);
    b.onclick = async function () {
      b.disabled = true; out.textContent = 'Testing…';
      try {
        var url = SUPABASE_URL + '/functions/v1/' + (typeof AI_EDGE_FUNCTION !== 'undefined' ? AI_EDGE_FUNCTION : 'vnstudy-ai'), tok = typeof aiAuthToken === 'function' ? await aiAuthToken() : SUPABASE_ANON_KEY;
        var r = await fetch(url, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + tok } }), msg;
        if (r.status === 401 || r.status === 403) msg = 'The AI function rejected the sign-in (HTTP ' + r.status + '). Redeploy it with: supabase functions deploy vnstudy-ai --no-verify-jwt';
        else if (r.status === 404) msg = 'The AI function is not deployed. Run: supabase functions deploy vnstudy-ai --no-verify-jwt';
        else { var j = await r.json(); msg = !j.keys ? 'The function works but has no Gemini key. Add GEMINI_API_KEY in Supabase → Edge Functions → Secrets.' : 'The function is online with ' + j.keys + ' key(s).';
          if (j.keys) { try { var a = await window.callAI('Reply with the single word: ready'); msg += ' Test answer: “' + String(a).slice(0, 40) + '”. All good.'; } catch (e) { msg += ' But a test question failed: ' + (e.message || e.code || 'unknown') + '.'; } } }
        out.textContent = msg;
      } catch (e) { out.textContent = 'Could not reach the function: ' + (e.message || 'network error') + '.'; }
      b.disabled = false;
    };
    /* v57: OmniRoute (or any OpenAI-compatible router) as the backup when the Gemini function fails. Stored on THIS device only. */
    h3(body, 'Backup gateway — OmniRoute (this device only)');
    var G = window.VNGateway; if (!G) { body.insertAdjacentHTML('beforeend', '<div class="vn54-info">The gateway module is not loaded.</div>'); return; }
    var g0 = G.get();
    body.insertAdjacentHTML('beforeend', '<div class="vn54-info">Run <code>npm install -g omniroute &amp;&amp; omniroute</code>, create a key in its dashboard, then enter its address here (default <code>http://localhost:20128/v1</code>). It is used only when the built-in AI fails. Keys never leave this device.</div>');
    fSwitch(body, 'Use the backup gateway', 'Only used when the built-in AI fails', function () { return g0.on; }, function (v) { G.set({ on: v }); });
    [['url', 'Gateway address', 'text', 'http://localhost:20128/v1'], ['key', 'API key', 'password', 'sk-…'], ['model', 'Model or combo name', 'text', 'auto']].forEach(function (f) {
      var w = D.createElement('label'); w.className = 'vn54-f'; w.innerHTML = '<span>' + f[1] + '</span><input type="' + f[2] + '" autocomplete="off" spellcheck="false" placeholder="' + f[3] + '">';
      var i = w.querySelector('input'); i.value = g0[f[0]] || ''; i.onchange = function () { var p = {}; p[f[0]] = i.value.trim(); G.set(p); }; body.appendChild(w);
    });
    var out2 = D.createElement('div'); out2.className = 'vn54-info'; out2.textContent = 'Press “Test gateway” after entering the address.'; body.appendChild(out2);
    var tb = D.createElement('button'); tb.className = 'vn54-btn vn54-wide vn54-line'; tb.textContent = 'Test gateway'; body.appendChild(tb);
    tb.onclick = async function () {
      var c = G.get(); if (!G.valid(c.url)) { out2.textContent = 'Enter a valid address: https://… (or http://localhost:…).'; return; }
      tb.disabled = true; out2.textContent = 'Testing…';
      try { var ms = await G.test(); out2.textContent = 'Gateway answered in ' + ms + ' ms.'; } catch (e) { out2.textContent = 'Gateway failed: ' + (e.message || 'error') + '. Check the address, key, and that the router allows this site (CORS).'; }
      tb.disabled = false;
    };
  }
  async function tUsers(body) {
    body.innerHTML = '<div class="vn54-f"><span>Find a person</span><input id="vn54UQ" type="search" placeholder="username or name"></div><div id="vn54UL"></div>';
    var q = $('vn54UQ'), t = 0;
    async function load() {
      var L = $('vn54UL'); if (!L) return; L.innerHTML = '<div class="vn54-info">Loading…</div>';
      try {
        var rows = await rpc('vn_admin_users', { p_q: q.value.trim(), p_limit: 50 }); L.innerHTML = rows.length ? '' : '<div class="vn54-info">No one found.</div>';
        rows.forEach(function (u) {
          var d = D.createElement('div'); d.className = 'vn54-user' + (u.banned ? ' off' : '');
          d.innerHTML = '<div><b>' + esc(u.display_name || u.username) + '</b><small>@' + esc(u.username) + ' · joined ' + new Date(u.created_at).toLocaleDateString() + (u.is_online ? ' · online' : '') + ' · ' + Number(u.messages || 0).toLocaleString() + ' messages' + (u.banned ? ' · suspended' + (u.suspended_until ? ' until ' + new Date(u.suspended_until).toLocaleDateString() : '') + (u.reason ? ': ' + esc(u.reason) : '') : '') + (u.needs_password_update ? ' · needs new password' : '') + '</small></div>';
          if (u.needs_password_update) {
            var rb = D.createElement('button'); rb.className = 'vn54-btn'; rb.textContent = 'Copy reminder';
            rb.onclick = function () { var m = 'Please open VNmessenger and update your password when it asks. It takes 20 seconds.'; try { navigator.clipboard.writeText(m).then(function () { toast('Reminder copied. Paste it in a chat with @' + u.username + '.'); }, function () { vnPrompt('Copy this message:', m); }); } catch (e) { vnPrompt('Copy this message:', m); } };
            d.appendChild(rb);
          }
          if (u.username.toLowerCase() !== 'vnmessenger') {
            var mb = D.createElement('button'); mb.className = 'vn54-btn'; mb.textContent = 'Message';
            mb.onclick = async function () {
              mb.disabled = true;
              try {
                var cid = await rpc('vn_admin_open_chat', { p_user: u.id });
                try { closeAdmin(); } catch (_) {}
                if (typeof openConversation === 'function') await openConversation(cid); else toast('Chat created. Open it from your chat list.');
              } catch (e) { toast(/42883|PGRST202|could not find/i.test(String(e && (e.code || e.message))) ? 'Run migration 039_admin_open_chat.sql first.' : 'Could not open the chat: ' + ((e && e.message) || 'error')); }
              mb.disabled = false;
            }; d.appendChild(mb);
            var b = D.createElement('button'); b.className = 'vn54-btn ' + (u.banned ? '' : 'vn54-danger'); b.textContent = u.banned ? 'Restore' : 'Suspend';
            b.onclick = async function () {
              var why = null, until = null;
              if (!u.banned) {
                var days = (await vnPrompt('Suspend @' + u.username + '? They are signed out at once and cannot sign in or post.\n\nFor how many days? (leave empty = until you restore them)', ''));
                if (days === null) return;
                days = parseInt(days, 10); if (days > 0) until = new Date(Date.now() + Math.min(days, 3650) * 864e5).toISOString();
                why = (await vnPrompt('Reason (optional, only you see it):', '')); if (why === null) return;
              }
              try { await rpc('vn_admin_set_user', { p_user: u.id, p_banned: !u.banned, p_reason: why ? why.slice(0, 200) : null, p_until: until }); toast(u.banned ? 'Account restored.' : 'Account suspended' + (until ? ' until ' + new Date(until).toLocaleDateString() + '.' : '.')); load(); } catch (e) { toast('Could not change that account: ' + (e.message || 'error')); }
            }; d.appendChild(b);
            if (!u.banned) {
              var ul = D.createElement('button'); ul.className = 'vn54-btn'; ul.textContent = 'Upload limit';
              ul.onclick = async function () {
                var v = (await vnPrompt('Largest upload for @' + u.username + ' in MB (' + (u.upload_limit_mb ? 'now ' + u.upload_limit_mb : 'now: same as everyone') + ').\nType 0 to go back to the shared limit.', u.upload_limit_mb || ''));
                if (v === null) return; var n = parseInt(v, 10); if (!(n >= 0 && n <= 500)) { toast('Type a number from 0 to 500.'); return; }
                try { await rpc('vn_admin_set_user', n === 0 ? { p_user: u.id, p_clear_limit: true } : { p_user: u.id, p_upload_limit_mb: n }); toast(n === 0 ? 'Back to the shared limit.' : 'Upload limit set to ' + n + ' MB.'); load(); } catch (e) { toast('Could not save: ' + ((e && e.message) || 'error')); }
              }; d.appendChild(ul);
              var nb = D.createElement('button'); nb.className = 'vn54-btn'; nb.textContent = 'Note';
              nb.onclick = async function () {
                var v = (await vnPrompt('Private note about @' + u.username + ' (only admins see it, max 300 characters):', u.note || '')); if (v === null) return;
                try { await rpc('vn_admin_set_user', { p_user: u.id, p_note: v.slice(0, 300) }); toast('Note saved.'); load(); } catch (e) { toast('Could not save: ' + ((e && e.message) || 'error')); }
              }; d.appendChild(nb);
              var so = D.createElement('button'); so.className = 'vn54-btn'; so.textContent = 'Sign out';
              so.onclick = async function () { if (!(await vnConfirm('Sign @' + u.username + ' out of every phone? They can sign in again.'))) return; try { var n = await rpc('vn_admin_signout_user', { p_user: u.id }); toast('Signed out' + (n ? ' (' + n + ' session' + (n === 1 ? '' : 's') + ').' : '. No active sessions.')); } catch (e) { toast('Could not sign out: ' + (e.message || 'error')); } }; d.appendChild(so);
            }
          }
          L.appendChild(d);
        });
      } catch (e) { L.innerHTML = '<div class="vn54-info">' + esc(e.message || 'Could not load people.') + '</div>'; }
    }
    q.oninput = function () { clearTimeout(t); t = later(load, 300); }; load();
  }
  function tTools(body) {
    body.innerHTML = ''; h3(body, 'Tools');
    var T = [
      ['Send a message to everyone…', async function () {
        var t = (await vnPrompt('Message to send to every person (max 500 characters). It arrives in each person\u2019s own chat with you and cannot be taken back.', '')); if (t === null) return; t = t.trim(); if (!t) return;
        if (t.length > 500) { toast('That is over 500 characters.'); return; }
        if (!(await vnConfirm('Send this to everyone now?\n\n' + t.slice(0, 300)))) return;
        var r = await rpc('vn_admin_broadcast', { p_text: t });
        if (r && r.ok) toast('Sent to ' + r.sent + ' people' + (r.skipped ? ' (' + r.skipped + ' skipped)' : '') + '.');
        else toast(r && r.code === 'COOLDOWN' ? 'Wait 10 minutes between broadcasts.' : r && r.code === 'BAD_TEXT' ? 'Write 1 to 500 characters.' : 'The server refused the broadcast.');
      }],
      ['Make everyone reload the app now', async function () { if (!(await vnConfirm('Every open copy of the app will reload within about two minutes. Continue?'))) return; await saveKeys({ reload_at: Date.now() }); toast('Done. Everyone reloads shortly.'); }],
      ['Clear cached music shelves for everyone', async function () { if (!(await vnConfirm('Everyone’s music home reloads fresh the next time they open it. Continue?'))) return; var m = Object.assign({}, isObj(CFG.music) ? CFG.music : {}); m.cache_epoch = (Number(m.cache_epoch) || 0) + 1; await saveKeys({ music: m }); toast('Done.'); }],
      ['Download the activity log (CSV)', async function () { var rows = await rpc('vn_admin_audit_list', { p_limit: 500 }); var q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }; var csv = 'time,admin,action,detail\n' + rows.map(function (r) { return [r.created_at, r.admin, r.action, JSON.stringify(r.detail || {})].map(q).join(','); }).join('\n'); var a = D.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'vnmessenger-activity.csv'; D.body.appendChild(a); a.click(); a.remove(); }],
      ['Reload settings from the server', function () { return loadCfg(true).then(function () { toast('Reloaded.'); }); }],
      ['Save my settings to my account now', function () { return window.VNv28 && VNv28.pushSettings ? VNv28.pushSettings().then(function () { toast('Saved.'); }) : toast('Not available yet.'); }],
      ['Run a backup of my chats', function () { return window.VNv28 && VNv28.backupNow ? VNv28.backupNow(true) : toast('Not available yet.'); }],
      ['Copy diagnostics', function () { var d = { app: CFG.app_name, ua: navigator.userAgent, online: navigator.onLine, sw: !!navigator.serviceWorker, cfg: CFG, ai: window.__vnAiLast || null, time: new Date().toISOString() };
        return (navigator.clipboard ? navigator.clipboard.writeText(JSON.stringify(d, null, 2)).then(function () { toast('Copied.'); }) : toast('Copy not allowed here.')); }],
      ['Clear app cache and reload', async function () { try { var ks = await caches.keys(); await Promise.all(ks.map(function (k) { return caches.delete(k); })); var rg = await navigator.serviceWorker.getRegistrations(); rg.forEach(function (r) { r.unregister(); }); } catch (_) {} location.reload(); }]
    ];
    T.forEach(function (t) { var b = D.createElement('button'); b.className = 'vn54-btn vn54-wide vn54-line'; b.textContent = t[0]; b.onclick = async function () { b.disabled = true; try { await t[1](); } catch (_) { toast('That did not work.'); } b.disabled = false; }; body.appendChild(b); });
    body.insertAdjacentHTML('beforeend', '<div class="vn54-info">Everyone’s settings (theme, text size, notifications, privacy and so on) are saved to their account automatically and come back when they log in again.</div>');
  }
  /* Writes config keys (one call) and applies them here at once. Throws a readable error. */
  async function saveKeys(obj) {
    var r = await rpc('vn_admin_save_config', { p: obj });
    if (!r || r.ok !== true) throw new Error(r && r.code === 'NOT_ADMIN' ? 'this account is not the admin' : 'the server refused the change');
    Object.assign(CFG, obj); ls.set(CFG_KEY, JSON.stringify(CFG)); applyCfg();
  }
  async function saveAll() {
    var b = $('vn54Save'); b.disabled = true; b.textContent = 'Saving…';
    try {
      if (Object.keys(draft).length) { await saveKeys(draft); draft = {}; }
      for (var k in limitsDraft) { await rpc('vn_admin_set_limit', { p_key: k, p_value: limitsDraft[k] }); }   /* returns nothing; an error is thrown if refused */
      limitsDraft = {}; toast('Saved. Everyone gets the change within a minute or two.');
    } catch (e) { toast('Could not save: ' + (e.message || 'error')); }
    b.textContent = 'Save'; dirty();
  }
  function migrationHelp() {
    vnAlert('One-time database update needed.\n\nOpen Supabase → SQL Editor, paste the file supabase/migrations/018_v54_admin_requests_settings.sql from the project, and press Run. Then reload the app.');
  }

  /* ---------------------------------------------------------
     boot
  --------------------------------------------------------- */
  /* v100: the admin's first look is ready at login (config + overview are fetched once, quietly) so the console opens without a spinner */
  var warmed = false;
  function warmAdmin() { if (warmed) return; warmed = true; later(function () { try { rpc('vn_admin_overview').catch(function () {}); } catch (_) {} }, 1500); }
  var booted = false, lastUser = null;
  function onUser() {
    var p = me(); if (!p) { lastUser = null; return; } if (lastUser === p.id) return; lastUser = p.id;
    checkAdmin().then(function () { applyCfg(); try { injectAdminRow(); } catch (_) {} if (isAdmin) warmAdmin(); }); loadCfg(); checkBan(); startReqs(); watchSettings();
  }
  function boot() {
    if (booted) return; booted = true; applyCfg();
    /* plan75 P2: no 5-minute poll. Run when signed in, when the lazy layers are ready, and when the settings home is drawn. */
    var step = function () { onUser(); watchSettings(); if (isAdmin || adminHint) injectAdminRow(); };
    VN.when(function () { return !!me(); }, step, { max: 600000 });
    VN.when(function () { return D.querySelector('#vnSettingsShell .vns-home'); }, step, { max: 600000 });
    D.addEventListener('vn:lazy-ready', step);
    /* v108: the 2-minute config poll is gone (config is read once when the app opens) */
    D.addEventListener('visibilitychange', function () { if (!D.hidden) { onUser(); if (me()) refreshReqs(); } });
    D.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.nav-item[data-tab="profilePage"]')) later(function () { watchSettings(); injectAdminRow(); tagTech(); }, 120); });
  }
  window.VN54 = { isAdmin: function () { return isAdmin; }, cfg: function () { return CFG; }, openAdmin: openAdmin, refreshRequests: refreshReqs };
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
})();
