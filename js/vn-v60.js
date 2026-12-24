/* VNmessenger v60 - groups (create + options) and friend-request follow-through.
   - "New group" and "Add people" live in the Chats quick-actions (more) menu.
   - Group options in the chat menu: Group info (rename, members, add, remove, make admin, only-admins-can-send, leave, delete).
   - Accepting a request: the new friend can be messaged or added to a group at once; the sender is told when it was accepted.
   - Messaging someone who is not a friend asks for a friend request first (the admin account is exempt).
   Uses only existing tables (conversations, conversation_members, group_settings, contacts). No database change is needed. */
(function () {
  'use strict';
  if (window.VN60) return;
  var D = document;
  var $ = function (id) { return D.getElementById(id); };
  var sb = function () { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; };
  var me = function () { return typeof currentProfile !== 'undefined' ? currentProfile : null; };
  var toast = function (m) { try { showToast(m); } catch (_) {} };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var isAdmin = function () { try { return !!(window.VN54 && VN54.isAdmin()); } catch (_) { return false; } };
  var PCOLS = 'id,username,display_name,avatar_url';
  var ICON_USERS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';

  function groupsOn() { try { var f = VN54.cfg().features; return !(f && f.groups === false); } catch (_) { return true; } }
  function nameOf(p) { return (p && (p.display_name || p.username)) || 'Someone'; }
  function avatar(p) { var n = nameOf(p); return p && p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : esc((n[0] || '?').toUpperCase()); }

  /* ---------- friends (contacts) ---------- */
  var friendIds = null;
  async function loadFriends(force) {
    var c = sb(), m = me(); if (!c || !m) return [];
    var r = await c.from('contacts').select('contact_user_id').eq('user_id', m.id);
    if (r.error) return [];
    var ids = (r.data || []).map(function (x) { return x.contact_user_id; });
    friendIds = new Set(ids);
    if (!ids.length) return [];
    var p = await c.from('profiles').select(PCOLS).in('id', ids);
    return (p.data || []).sort(function (a, b) { return nameOf(a).localeCompare(nameOf(b)); });
  }

  /* ---------- small UI kit ---------- */
  function overlay(title, build) {
    close();
    var ov = D.createElement('div'); ov.id = 'vn60Ov'; ov.className = 'vn60-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', title);
    ov.innerHTML = '<div class="vn60-card"><div class="vn60-head"><b></b><button type="button" class="vn60-x" aria-label="Close">✕</button></div><div class="vn60-body"></div></div>';
    ov.querySelector('b').textContent = title;
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('.vn60-x').onclick = close;
    D.body.appendChild(ov);
    build(ov.querySelector('.vn60-body'), ov);
    return ov;
  }
  function close() { var o = $('vn60Ov'); if (o) o.remove(); }
  D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('vn60Ov')) close(); });

  function snack(text, actions) {
    var s = $('vn60Snack'); if (s) s.remove();
    s = D.createElement('div'); s.id = 'vn60Snack'; s.className = 'vn60-snack'; s.setAttribute('role', 'status');
    var t = D.createElement('span'); t.textContent = text; s.appendChild(t);
    (actions || []).forEach(function (a) { var b = D.createElement('button'); b.type = 'button'; b.textContent = a.label; b.onclick = function () { s.remove(); a.fn(); }; s.appendChild(b); });
    D.body.appendChild(s); setTimeout(function () { if (s.parentNode) s.remove(); }, 9000);
  }

  /* ---------- picker (multi-select friends) ---------- */
  function picker(host, friends, picked, onChange) {
    host.innerHTML = '<input class="vn60-search" type="search" placeholder="Search friends" aria-label="Search friends" autocomplete="off"><div class="vn60-list" role="listbox" aria-multiselectable="true"></div>';
    var list = host.querySelector('.vn60-list'), q = host.querySelector('.vn60-search');
    function draw() {
      var s = q.value.trim().toLowerCase();
      var rows = friends.filter(function (f) { return !s || (nameOf(f) + ' ' + f.username).toLowerCase().indexOf(s) >= 0; });
      list.innerHTML = rows.length ? rows.map(function (f) {
        var on = picked.has(f.id);
        return '<button type="button" class="vn60-row' + (on ? ' on' : '') + '" role="option" aria-selected="' + on + '" data-id="' + esc(f.id) + '"><span class="avatar">' + avatar(f) + '</span><span class="vn60-t"><b>' + esc(nameOf(f)) + '</b><small>@' + esc(f.username) + '</small></span><i class="vn60-tick" aria-hidden="true">' + (on ? '✓' : '') + '</i></button>';
      }).join('') : '<div class="vn60-empty">' + (friends.length ? 'No one matches.' : 'No friends to add yet. Send a request from People.') + '</div>';
    }
    list.addEventListener('click', function (e) {
      var b = e.target.closest('.vn60-row'); if (!b) return;
      var id = b.dataset.id; picked.has(id) ? picked.delete(id) : picked.add(id); draw(); onChange && onChange();
    });
    q.addEventListener('input', draw); draw();
  }

  /* ---------- create group ---------- */
  async function openCreate(preselect) {
    if (!me()) return;
    if (!groupsOn() && !isAdmin()) { toast('Groups are switched off for now.'); return; }
    var friends = await loadFriends(), picked = new Set(preselect || []);
    overlay('New group', function (body) {
      body.innerHTML = '<label class="vn60-lab" for="vn60Name">Group name</label><input id="vn60Name" class="vn60-input" maxlength="60" placeholder="e.g. Weekend plans" autocomplete="off">' +
        '<div class="vn60-lab">Add friends <span id="vn60Count" class="vn60-count"></span></div><div id="vn60Pick"></div>' +
        '<button id="vn60Make" type="button" class="vn60-primary" disabled>Create group</button>';
      var make = $('vn60Make'), nm = $('vn60Name');
      function upd() { $('vn60Count').textContent = picked.size ? '· ' + picked.size + ' selected' : ''; make.disabled = !(nm.value.trim() && picked.size); }
      picker($('vn60Pick'), friends, picked, upd); nm.addEventListener('input', upd); upd();
      make.onclick = async function () {
        make.disabled = true; make.textContent = 'Creating…';
        var id = await createGroup(nm.value.trim(), Array.from(picked));
        if (id) { close(); try { await loadConversations(); } catch (_) {} try { await openConversation(id); } catch (_) {} }
        else { make.disabled = false; make.textContent = 'Create group'; }
      };
      setTimeout(function () { nm.focus(); }, 60);
    });
  }
  async function createGroup(name, ids) {
    var c = sb(), m = me(); if (!c || !m || !name || !ids.length) return null;
    try {
      var cv = await c.from('conversations').insert({ type: 'group', name: name, created_by: m.id }).select().single();
      if (cv.error) throw cv.error;
      var id = cv.data.id;
      var rows = [{ conversation_id: id, user_id: m.id, role: 'owner' }].concat(ids.map(function (u) { return { conversation_id: id, user_id: u, role: 'member' }; }));
      var mem = await c.from('conversation_members').insert(rows);
      if (mem.error) { try { await c.from('conversations').delete().eq('id', id); } catch (_) {} throw mem.error; }
      try { await c.from('group_settings').insert({ conversation_id: id }); } catch (_) {}
      return id;
    } catch (e) {
      var msg = String((e && e.message) || '');
      toast(/GROUP_FULL/.test(msg) ? 'That group is full.' : 'Could not create the group. Please try again.');
      return null;
    }
  }

  /* ---------- group info / options ---------- */
  var isGroup = function () { return typeof currentConversation !== 'undefined' && currentConversation && currentConversation.type === 'group'; };
  async function openInfo() {
    if (!isGroup()) return;
    var c = sb(), m = me(), cid = currentConversation.id;
    overlay('Group info', function (body) { body.innerHTML = '<div class="vn60-empty">Loading…</div>'; });
    async function render() {
      var body = D.querySelector('#vn60Ov .vn60-body'); if (!body) return;
      var mr = await c.from('conversation_members').select('user_id,role').eq('conversation_id', cid);
      if (mr.error) { body.innerHTML = '<div class="vn60-empty">Could not load the group.</div>'; return; }
      var mem = mr.data || [], ids = mem.map(function (x) { return x.user_id; });
      var pr = await c.from('profiles').select(PCOLS).in('id', ids), pm = {};
      (pr.data || []).forEach(function (p) { pm[p.id] = p; });
      var mine = (mem.find(function (x) { return x.user_id === m.id; }) || {}).role || 'member';
      var canAdmin = mine === 'owner' || mine === 'admin' || isAdmin();
      var gs = null; try { var g = await c.from('group_settings').select('*').eq('conversation_id', cid).maybeSingle(); gs = g.data; } catch (_) {}
      var onlyAdmins = gs && gs.who_can_send === 'admins';
      var order = { owner: 0, admin: 1, member: 2 };
      mem.sort(function (a, b) { return (order[a.role] || 2) - (order[b.role] || 2) || nameOf(pm[a.user_id]).localeCompare(nameOf(pm[b.user_id])); });
      body.innerHTML =
        '<div class="vn60-gh"><span class="avatar vn60-big">' + esc((currentConversation.name || 'G')[0].toUpperCase()) + '</span><div><b id="vn60GName">' + esc(currentConversation.name || 'Group') + '</b><small>' + mem.length + ' member' + (mem.length === 1 ? '' : 's') + '</small></div>' +
        (canAdmin ? '<button type="button" class="vn60-ghost" id="vn60Rename">Rename</button>' : '') + '</div>' +
        (canAdmin ? '<div class="vn60-opt"><div><b>Only admins can send</b><small>Everyone else can read but not post.</small></div><button type="button" id="vn60Only" class="vn60-sw' + (onlyAdmins ? ' on' : '') + '" role="switch" aria-checked="' + !!onlyAdmins + '" aria-label="Only admins can send"></button></div>' : '') +
        (canAdmin ? '<button type="button" class="vn60-primary" id="vn60Add">Add friends</button>' : '') +
        ((mine === 'owner' || mine === 'admin') && window.VN62 ? '<button type="button" class="vn60-ghost vn60-wide" id="vn60Invite">Invite link</button>' : '') +
        '<div class="vn60-lab">Members</div><div class="vn60-list">' + mem.map(function (x) {
          var p = pm[x.user_id] || {}, self = x.user_id === m.id;
          var acts = '';
          if (canAdmin && !self && x.role !== 'owner') acts = '<button type="button" class="vn60-ghost" data-act="' + (x.role === 'admin' ? 'demote' : 'promote') + '" data-id="' + esc(x.user_id) + '">' + (x.role === 'admin' ? 'Remove admin' : 'Make admin') + '</button><button type="button" class="vn60-ghost vn60-danger" data-act="remove" data-id="' + esc(x.user_id) + '">Remove</button>';
          return '<div class="vn60-row static"><span class="avatar">' + avatar(p) + '</span><span class="vn60-t"><b>' + esc(nameOf(p)) + (self ? ' (you)' : '') + '</b><small>@' + esc(p.username || '') + (x.role !== 'member' ? ' · ' + x.role : '') + '</small></span><span class="vn60-acts">' + acts + '</span></div>';
        }).join('') + '</div>' +
        '<button type="button" class="vn60-ghost vn60-danger vn60-wide" id="vn60Leave">Leave group</button>' +
        (mine === 'owner' ? '<button type="button" class="vn60-ghost vn60-danger vn60-wide" id="vn60Del">Delete group for everyone</button>' : '');
      try { if (window.VN63C) VN63C.decorateGroupInfo(body, { cid: cid, canAdmin: canAdmin, render: render }); } catch (_) {}
      var rn = $('vn60Rename'); if (rn) rn.onclick = async function () {
        var v = (await vnPrompt('Group name', currentConversation.name || '')); if (v == null) return; v = v.trim().slice(0, 60); if (!v) return;
        var r = await c.from('conversations').update({ name: v }).eq('id', cid);
        if (r.error) { toast('Could not rename the group.'); return; }
        currentConversation.name = v; try { $('chatUserName').textContent = v; loadConversations(); } catch (_) {} render();
      };
      var on = $('vn60Only'); if (on) on.onclick = async function () {
        var next = onlyAdmins ? 'everyone' : 'admins';
        var r = await c.from('group_settings').upsert({ conversation_id: cid, who_can_send: next }, { onConflict: 'conversation_id' });
        if (r.error) { toast('Could not change that.'); return; }
        toast(next === 'admins' ? 'Only admins can send now.' : 'Everyone can send.'); lockComposer(); render();
      };
      var ad = $('vn60Add'); if (ad) ad.onclick = function () { openAddMembers(cid, ids, render); };
      var iv = $('vn60Invite'); if (iv) iv.onclick = function () { window.VN62 && VN62.inviteLink(cid); };
      body.onclick = async function (e) {
        var b = e.target.closest('button[data-act]'); if (!b) return;
        var uid = b.dataset.id, act = b.dataset.act, r;
        b.disabled = true;
        if (act === 'remove') { if (!(await vnConfirm('Remove this person from the group?'))) { b.disabled = false; return; } r = await c.from('conversation_members').delete().eq('conversation_id', cid).eq('user_id', uid); }
        else r = await c.from('conversation_members').update({ role: act === 'promote' ? 'admin' : 'member' }).eq('conversation_id', cid).eq('user_id', uid);
        if (r.error) toast('That did not work. Please try again.');
        render();
      };
      $('vn60Leave').onclick = async function () {
        if (!(await vnConfirm('Leave this group?'))) return;
        if (mine === 'owner') {   /* hand the group to someone else first */
          var next = mem.find(function (x) { return x.user_id !== m.id && x.role === 'admin'; }) || mem.find(function (x) { return x.user_id !== m.id; });
          if (!next) { await c.from('conversations').delete().eq('id', cid); }
          else await c.from('conversation_members').update({ role: 'owner' }).eq('conversation_id', cid).eq('user_id', next.user_id);
        }
        var r = await c.from('conversation_members').delete().eq('conversation_id', cid).eq('user_id', m.id);
        if (r.error) { toast('Could not leave the group.'); return; }
        afterGone();
      };
      var dl = $('vn60Del'); if (dl) dl.onclick = async function () {
        if (!(await vnConfirm('Delete this group and its messages for everyone?'))) return;
        var r = await c.from('conversations').delete().eq('id', cid);
        if (r.error) { toast('Could not delete the group.'); return; }
        afterGone();
      };
    }
    render();
  }
  function afterGone() {
    close(); toast('Done.');
    try { if (typeof closeChat === 'function') closeChat(); else { var cv = $('chatView'); if (cv) cv.classList.remove('show'); } } catch (_) {}
    try { loadConversations(); } catch (_) {}
  }
  async function openAddMembers(cid, existingIds, back) {
    var friends = (await loadFriends()).filter(function (f) { return existingIds.indexOf(f.id) < 0; }), picked = new Set();
    overlay('Add friends', function (body) {
      body.innerHTML = '<div id="vn60Pick"></div><button id="vn60Do" type="button" class="vn60-primary" disabled>Add</button>';
      picker($('vn60Pick'), friends, picked, function () { $('vn60Do').disabled = !picked.size; });
      $('vn60Do').onclick = async function () {
        var b = this; b.disabled = true;
        var r = await sb().from('conversation_members').insert(Array.from(picked).map(function (u) { return { conversation_id: cid, user_id: u, role: 'member' }; }));
        if (r.error) { toast(/GROUP_FULL/.test(r.error.message || '') ? 'That group is full.' : 'Could not add them.'); b.disabled = false; return; }
        toast('Added.'); openInfo();
      };
    });
  }

  /* chat menu entry (groups only) */
  function menuItem() {
    var dd = $('chatDropdown'); if (!dd || $('vn60Info')) return;
    var b = D.createElement('button'); b.type = 'button'; b.id = 'vn60Info'; b.hidden = true;
    b.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg> Group info and options';
    b.addEventListener('click', function () { dd.classList.remove('show'); openInfo(); });
    dd.insertBefore(b, dd.firstChild);
    new MutationObserver(sync).observe(dd, { attributes: true, attributeFilter: ['class'] });
  }
  function sync() {
    var b = $('vn60Info'), v = $('viewContactOption'); if (!b) return;
    var g = isGroup(); b.hidden = !g; if (v) v.hidden = g;
    ['chatVoiceBtn', 'chatVideoBtn'].forEach(function (id) { var x = $(id); if (x) x.style.display = g ? 'none' : ''; });   /* calls are 1:1 */
    if (g) {
      var av = $('chatAvatar'); if (av && !av.querySelector('img')) av.textContent = (currentConversation.name || 'G')[0].toUpperCase();
      var st = $('chatUserStatus'); if (st) { st.classList.remove('online'); st.textContent = 'Group · tap the name for options'; }
    }
  }
  /* "Only admins can send": read-only composer for plain members */
  async function lockComposer() {
    var inp = $('messageInput'), snd = $('sendBtn'), note = $('vn60Lock'), lock = false;
    try {
      if (isGroup() && !isAdmin()) {
        var c = sb(), cid = currentConversation.id;
        var g = await c.from('group_settings').select('who_can_send').eq('conversation_id', cid).maybeSingle();
        if (g.data && g.data.who_can_send === 'admins') {
          var r = await c.from('conversation_members').select('role').eq('conversation_id', cid).eq('user_id', me().id).maybeSingle();
          lock = !(r.data && (r.data.role === 'owner' || r.data.role === 'admin'));
        }
      }
    } catch (_) {}
    var bar = D.querySelector('#chatView .composer');
    if (lock && bar && !note) { note = D.createElement('div'); note.id = 'vn60Lock'; note.className = 'vn60-lock'; note.textContent = 'Only admins can send messages in this group.'; bar.parentNode.insertBefore(note, bar); }
    if (note) note.hidden = !lock;
    if (bar) bar.classList.toggle('vn60-hidden', lock);
    if (inp) inp.disabled = lock; if (snd) snd.disabled = lock;
  }
  D.addEventListener('vn:conversation-opened', function () { setTimeout(sync, 0); setTimeout(sync, 400); lockComposer(); });
  D.addEventListener('click', function (e) {   /* tapping the chat title in a group opens the group options */
    var t = e.target.closest && e.target.closest('#chatUserName, #chatAvatar');
    if (t && isGroup()) { e.stopImmediatePropagation(); openInfo(); }
  }, true);

  /* ---------- consolidated quick actions in the existing Chats popover ---------- */
  function addEntryPoints() {
    var hub = D.querySelector('.vn43-hub');
    /* The hub is created lazily by v47; this runs after its menu opens. */
    if (hub) {
      if (!$('vn60AddPeople')) {
        var a = D.createElement('button'); a.type = 'button'; a.id = 'vn60AddPeople'; a.className = 'vn43-cell tone-r';
        a.innerHTML = '<span class="vn43-cell-ic" aria-hidden="true">' + ICON_USERS + '</span><b>Add people</b><small>Find friends by username</small>';
        a.setAttribute('aria-label', 'Add people. Find friends by username');
        a.onclick = function () {
          var tab = D.querySelector('.nav-item[data-tab="peoplePage"]'); if (tab) tab.click();
          setTimeout(function () {
            var seg = D.querySelector('.vn-seg[data-pane="peoplePanePeople"]'); if (seg) seg.click();
            var input = $('contactUsername'); if (input) { input.focus(); input.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
          }, 180);
        };
        hub.appendChild(a);
      }
      if (!$('vn60HubCell')) {
        var b = D.createElement('button'); b.type = 'button'; b.id = 'vn60HubCell'; b.className = 'vn43-cell tone-g';
        b.innerHTML = '<span class="vn43-cell-ic" aria-hidden="true">' + ICON_USERS + '</span><b>New group</b><small>Chat with several friends</small>';
        b.setAttribute('aria-label', 'New group. Chat with several friends'); b.onclick = function () { openCreate(); };
        hub.appendChild(b);
      }
    }
    /* Remove the former duplicate entry points; the hub remains the single home for these actions. */
    ['vn60NewGroup', 'vn60ChatsGroup', 'vn47AddContact'].forEach(function (id) { var old = $(id); if (old) old.remove(); });
  }

  /* ---------- friend requests: accepted -> message / add to group ---------- */
  async function profileByUsername(u) {
    var r = await sb().from('profiles').select(PCOLS).eq('username_lower', String(u).toLowerCase()).maybeSingle();
    return r.data || null;
  }
  function goChat(p) {
    friendIds = null;
    var chats = D.querySelector('.nav-item[data-tab="chatsPage"]'); if (chats) chats.click();
    try { loadContacts(); } catch (_) {}
    try { startDirectConversation(p); } catch (_) {}
  }
  function acceptedSnack(p) {
    if (!p) return;
    snack(nameOf(p) + ' is now your friend.', [
      { label: 'Message', fn: function () { goChat(p); } },
      { label: 'Add to group', fn: function () { openCreate([p.id]); } }
    ]);
  }
  D.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#peoplePaneRequests button[data-act="accept"]'); if (!b) return;
    var row = b.closest('.vn54-reqrow'), u = row && (row.querySelector('.list-preview') || {}).textContent;
    if (!u) return; u = u.replace(/^@/, '').trim();
    friendIds = null;
    setTimeout(async function () { acceptedSnack(await profileByUsername(u)); }, 900);
  }, true);

  function watchAccepted() {
    var c = sb(), m = me(); if (!c || !c.channel || !m || watchAccepted.on) return; watchAccepted.on = true;
    try {
      var fr60 = c.channel('vn60-fr').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'friend_requests', filter: 'from_user_id=eq.' + m.id }, async function (p) {
        var n = p && p.new; if (!n || n.status !== 'accepted' || n.from_user_id !== m.id) return;
        friendIds = null; try { loadContacts(); } catch (_) {}
        var r = await c.from('profiles').select(PCOLS).eq('id', n.to_user_id).maybeSingle();
        if (r.data) { toast(nameOf(r.data) + ' accepted your request.'); acceptedSnack(r.data); }
      }).subscribe();
      /* plan75 R3: handle kept; removed on logout */
      document.addEventListener('vn:logout', function () { try { c.removeChannel(fr60); } catch (_) {} watchAccepted.on = false; }, { once: true });
    } catch (_) {}
  }

  /* ---------- messaging needs a friendship ---------- */
  function gateMessaging() {
    if (typeof startDirectConversation !== 'function' || window.startDirectConversation.__v60) return;
    var orig = window.startDirectConversation;
    var wrapped = async function (user) {
      try {
        if (user && !isAdmin() && me() && user.id !== me().id) {
          if (!friendIds) await loadFriends();
          var existing = (typeof lastLoadedConversationItems !== 'undefined' ? lastLoadedConversationItems : []).some(function (i) { return i.other && i.other.id === user.id; });
          if (friendIds && !friendIds.has(user.id) && !existing) {
            var hasRpc = true;
            snack('Send ' + nameOf(user) + ' a friend request first. You can chat once they accept.', [{ label: 'Send request', fn: async function () {
              var r = await sb().rpc('vn_send_friend_request', { p_username: user.username });
              if (r.error) { hasRpc = false; toast('Could not send the request.'); return; }
              var d = r.data || {}; toast(d.code === 'SENT' ? 'Request sent.' : d.code === 'PENDING' ? 'You already sent a request.' : d.code === 'ACCEPTED' ? 'You are now friends.' : 'Could not send the request.');
            } }]);
            return;
          }
        }
      } catch (_) { /* fail open: never block chatting because the check failed */ }
      return orig.apply(this, arguments);
    };
    wrapped.__v60 = 1; window.startDirectConversation = wrapped;
  }

  function boot() {
    menuItem(); addEntryPoints(); gateMessaging(); watchAccepted(); sync();
  }
  VN.when(function () { boot(); return false; }, function () {}, { max: 60000 });
  D.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.nav-item, #vn47HubBtn')) setTimeout(addEntryPoints, 120); });
  window.VN60 = { newGroup: openCreate, groupInfo: openInfo, version: 60 };
})();
