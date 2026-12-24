/* VNmessenger v62 - group invite links, report a message, and extra health checks.
   Server side: migrations 022 (vn_create_group_invite / vn_join_group) and 024 (vn_report, vn_admin_reports_list).
   - Group info -> "Invite link" (owner/admin): shows a link of the form  <site>/?join=<code>  to copy or share.
   - Opening such a link (before or after signing in) asks "Join this group?" and joins through vn_join_group.
   - Message menu -> "Report" on other people's messages.
   - Chat menu -> "Search in chat" and "Export chat (text file)"; invite links can be reset or turned off.
   - Adds server-rule checks to Settings -> App health check. */
(function () {
  'use strict';
  if (window.VN62) return;
  var D = document;
  var $ = function (id) { return D.getElementById(id); };
  var sb = function () { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; };
  var me = function () { return typeof currentProfile !== 'undefined' ? currentProfile : null; };
  var toast = function (m) { try { showToast(m); } catch (_) {} };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var JOIN_KEY = 'vn62_join', JOIN_TTL = 6 * 3600 * 1000;
  var CODE_RE = /^[a-z0-9]{8,32}$/i;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (_) {} }

  /* ---------- small modal (reuses the v60 look) ---------- */
  function close() { var o = $('vn62Ov'); if (o) o.remove(); }
  function modal(title, build) {
    close();
    var ov = D.createElement('div'); ov.id = 'vn62Ov'; ov.className = 'vn60-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', title);
    ov.style.zIndex = "var(--z-toast)";
    ov.innerHTML = '<div class="vn60-card"><div class="vn60-head"><b></b><button type="button" class="vn60-x" aria-label="Close">✕</button></div><div class="vn60-body"></div></div>';
    ov.querySelector('b').textContent = title;
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('.vn60-x').onclick = close;
    D.body.appendChild(ov);
    build(ov.querySelector('.vn60-body'));
    return ov;
  }
  D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('vn62Ov')) close(); });

  /* ---------- invite link (admins) ---------- */
  function linkFor(code) { return location.origin + '/?join=' + encodeURIComponent(code); }
  var invOpts = { days: 7, max: 100 };
  async function inviteLink(cid) {
    var c = sb(); if (!c || !cid) return;
    modal('Invite link', function (body) { body.innerHTML = '<div class="vn60-empty">Creating the link…</div>'; });
    var r = await c.rpc('vn_create_group_invite', { p_conv: cid, p_days: invOpts.days, p_max_uses: invOpts.max });
    var body = D.querySelector('#vn62Ov .vn60-body'); if (!body) return;
    if (r.error || !r.data) { body.innerHTML = '<div class="vn60-empty">' + esc(r.error && r.error.message ? r.error.message : 'Could not create the link.') + '</div>'; return; }
    var url = linkFor(r.data);
    var optSel = function (id, label, vals, cur) { return '<label class="vn62-opt"><span>' + label + '</span><select id="' + id + '">' + vals.map(function (v) { return '<option value="' + v[0] + '"' + (v[0] === cur ? ' selected' : '') + '>' + v[1] + '</option>'; }).join('') + '</select></label>'; };
    body.innerHTML = '<p class="vn62-note">Anyone with this link can join the group' + (invOpts.days ? ' for ' + invOpts.days + ' day' + (invOpts.days === 1 ? '' : 's') : ' with no expiry') + (invOpts.max === 0 || invOpts.max >= 100000 ? '.' : ' or ' + invOpts.max + ' joins.') + ' Share it only with people you trust. To check new people first, turn on “Approve new members” in Group info.</p>' +
      '<div class="vn62-opts">' + optSel('vn62Days', 'Expires after', [[1, '1 day'], [7, '7 days'], [30, '30 days'], [0, 'Never']], invOpts.days) + optSel('vn62Max', 'Can be used', [[10, '10 times'], [100, '100 times'], [0, 'Unlimited']], invOpts.max >= 100000 ? 0 : invOpts.max) + '</div>' +
      '<input id="vn62Link" class="vn60-search" type="text" readonly aria-label="Invite link" value="' + esc(url) + '">' +
      '<div class="vn62-actions"><button type="button" class="vn60-primary" id="vn62Copy">Copy link</button>' +
      (navigator.share ? '<button type="button" class="vn60-ghost" id="vn62Share">Share…</button>' : '') + '</div>' +
      '<div class="vn62-actions"><button type="button" class="vn60-ghost" id="vn62Reset">Make a new link</button><button type="button" class="vn60-ghost vn60-danger" id="vn62Revoke">Stop sharing</button></div><div id="vn62InvMsg" class="vn62-note" role="status"></div>';
    async function revokeAll() { return c.from('group_invites').delete().eq('conversation_id', cid); }
    $('vn62Reset').onclick = async function () {
      if (!(await vnConfirm('The old link will stop working. Make a new one?'))) return;
      var d = await revokeAll(); if (d.error) { $('vn62InvMsg').textContent = 'Could not reset the link.'; return; }
      inviteLink(cid);
    };
    $('vn62Revoke').onclick = async function () {
      if (!(await vnConfirm('Turn off all invite links for this group? People can no longer join with them.'))) return;
      var d = await revokeAll(); if (d.error) { $('vn62InvMsg').textContent = 'Could not turn the links off.'; return; }
      close(); toast('Invite links are off.');
    };
    var chg = async function () { invOpts = { days: parseInt($('vn62Days').value, 10), max: parseInt($('vn62Max').value, 10) }; inviteLink(cid); };
    $('vn62Days').onchange = chg; $('vn62Max').onchange = chg;
    var inp = $('vn62Link'); inp.onfocus = function () { inp.select(); };
    $('vn62Copy').onclick = async function () {
      try { await navigator.clipboard.writeText(url); toast('Link copied.'); }
      catch (_) { inp.focus(); inp.select(); try { toast(D.execCommand('copy') ? 'Link copied.' : 'Press and hold to copy the link.'); } catch (__) { toast('Press and hold to copy the link.'); } }
    };
    var sh = $('vn62Share'); if (sh) sh.onclick = function () { navigator.share({ title: 'Join my group on VNmessenger', url: url }).catch(function () {}); };
  }

  /* ---------- opening a link ---------- */
  function captureJoin() {
    try {
      var u = new URL(location.href), code = u.searchParams.get('join');
      if (code && CODE_RE.test(code)) {
        lsSet(JOIN_KEY, JSON.stringify({ code: code, t: Date.now() }));
        u.searchParams.delete('join');
        history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash);
      } else if (code) {
        u.searchParams.delete('join'); history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash);
      }
    } catch (_) {}
  }
  function pendingJoin() {
    try { var j = JSON.parse(lsGet(JOIN_KEY) || 'null'); if (j && CODE_RE.test(j.code) && Date.now() - j.t < JOIN_TTL) return j.code; } catch (_) {}
    lsDel(JOIN_KEY); return null;
  }
  var joining = false;
  async function offerJoin(code) {
    if (joining) return; joining = true;
    modal('Join this group?', function (body) {
      body.innerHTML = '<p class="vn62-note">You opened a group invite link. Join the group to read and send messages there.</p>' +
        '<div class="vn62-actions"><button type="button" class="vn60-primary" id="vn62Join">Join group</button><button type="button" class="vn60-ghost" id="vn62No">Not now</button></div><div id="vn62JoinMsg" class="vn62-note" role="status"></div>';
      $('vn62No').onclick = function () { lsDel(JOIN_KEY); joining = false; close(); };
      $('vn62Join').onclick = async function () {
        var b = $('vn62Join'); b.disabled = true; $('vn62JoinMsg').textContent = 'Joining…';
        var r = await sb().rpc('vn_join_group', { p_code: code });
        if (!r.error && !r.data) {
          lsDel(JOIN_KEY); joining = false; b.remove();
          $('vn62JoinMsg').textContent = 'Request sent. An admin of the group needs to accept you. You will see the group in your chats once they do.'; return;
        }
        if (r.error || !r.data) {
          $('vn62JoinMsg').textContent = r.error && r.error.message ? r.error.message : 'Could not join the group.';
          lsDel(JOIN_KEY); b.remove(); joining = false; return;
        }
        lsDel(JOIN_KEY); joining = false; close(); toast('You joined the group.');
        try { await loadConversations(); } catch (_) {}
        try { await openConversation(r.data); } catch (_) {}
      };
    });
    /* closing with the X or the backdrop counts as "not now" for this session but keeps the link for a later start */
    var ov = $('vn62Ov'); if (ov) { var done = function () { joining = false; }; ov.querySelector('.vn60-x').addEventListener('click', done); ov.addEventListener('click', function (e) { if (e.target === ov) done(); }); }
  }
  function watchJoin() {
    VN.when(function () {
      var code = pendingJoin(); if (!code) return false;
      var app = $('app');
      return !(!me() || !sb() || (app && app.classList.contains('hidden')) || $('vn62Ov'));
    }, function () { var code = pendingJoin(); if (code) offerJoin(code); }, { max: 600000 });
  }

  /* ---------- report a message ---------- */
  var REASONS = ['Spam or scam', 'Harassment or bullying', 'Hate or threats', 'Sexual or inappropriate content', 'Something else'];
  function reportMessage(message) {
    var m = me(); if (!m || !message || !message.sender_id || message.sender_id === m.id) return;
    modal('Report this message', function (body) {
      body.innerHTML = '<p class="vn62-note">The VNmessenger admin will review it. The person is not told who reported them.</p>' +
        '<div class="vn60-list" role="radiogroup" aria-label="Reason">' + REASONS.map(function (r, i) { return '<button type="button" class="vn60-row" role="radio" aria-checked="' + (i === 0) + '" data-r="' + esc(r) + '"><span class="vn60-t"><b>' + esc(r) + '</b></span></button>'; }).join('') + '</div>' +
        '<textarea id="vn62Detail" class="vn60-search vn62-ta" maxlength="250" rows="3" placeholder="Add details (optional)" aria-label="Details"></textarea>' +
        '<div class="vn62-actions"><button type="button" class="vn60-primary" id="vn62Send">Send report</button></div><div id="vn62RepMsg" class="vn62-note" role="status"></div>';
      var pick = REASONS[0];
      body.querySelector('.vn60-list').onclick = function (e) {
        var b = e.target.closest('.vn60-row'); if (!b) return; pick = b.dataset.r;
        body.querySelectorAll('.vn60-row').forEach(function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
      };
      body.querySelector('.vn60-row').classList.add('on');
      $('vn62Send').onclick = async function () {
        var b = $('vn62Send'); b.disabled = true; $('vn62RepMsg').textContent = 'Sending…';
        var extra = $('vn62Detail').value.trim();
        var r = await sb().rpc('vn_report', { p_reported: message.sender_id, p_reason: pick + (extra ? ': ' + extra : ''), p_message: message.id });
        if (r.error) { $('vn62RepMsg').textContent = r.error.code === '54000' ? 'You have sent a lot of reports today. Try again tomorrow.' : 'Could not send the report. ' + (r.error.message || ''); b.disabled = false; return; }
        close(); toast('Report sent. Thank you.');
      };
    });
  }


  /* ---------- search in this chat ---------- */
  var cur = function () { return typeof currentConversation !== 'undefined' ? currentConversation : null; };
  function snippet(s, q) {
    s = String(s || '').replace(/\s+/g, ' '); var i = s.toLowerCase().indexOf(q.toLowerCase());
    var a = Math.max(0, i - 30), part = s.slice(a, a + 110);
    var h = esc(part), qe = esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try { h = h.replace(new RegExp('(' + qe + ')', 'ig'), '<mark>$1</mark>'); } catch (_) {}
    return (a > 0 ? '…' : '') + h + (a + 110 < s.length ? '…' : '');
  }
  function searchChat() {
    var conv = cur(), c = sb(), m = me(); if (!conv || !c || !m) return;
    modal('Search in this chat', function (body) {
      body.innerHTML = '<input id="vn62Q" class="vn60-search" type="search" placeholder="Search messages" aria-label="Search messages" autocomplete="off"><div id="vn62Res" class="vn60-list" aria-live="polite"><div class="vn60-empty">Type at least 2 letters.</div></div>';
      var q = $('vn62Q'), res = $('vn62Res'), timer = null, seq = 0;
      q.oninput = function () {
        clearTimeout(timer); var v = q.value.trim();
        if (v.length < 2) { res.innerHTML = '<div class="vn60-empty">Type at least 2 letters.</div>'; return; }
        timer = setTimeout(async function () {
          var my = ++seq, like = '%' + v.replace(/[\\%_]/g, '\\$&') + '%';
          var r = await c.from('messages').select('id,content,sender_id,created_at').eq('conversation_id', conv.id).eq('is_deleted', false).ilike('content', like).order('created_at', { ascending: false }).limit(40);
          if (my !== seq) return;
          if (r.error) { res.innerHTML = '<div class="vn60-empty">Search failed. Check your connection.</div>'; return; }
          var rows = r.data || [];
          res.innerHTML = rows.length ? rows.map(function (x) {
            return '<button type="button" class="vn60-row" data-id="' + esc(x.id) + '"><span class="vn60-t"><b>' + (x.sender_id === m.id ? 'You' : 'Them') + ' · ' + esc(new Date(x.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })) + '</b><small>' + snippet(x.content, v) + '</small></span></button>';
          }).join('') : '<div class="vn60-empty">No messages match.</div>';
        }, 300);
      };
      res.onclick = function (e) {
        var b = e.target.closest('.vn60-row'); if (!b) return;
        var row = D.querySelector('[data-message-id="' + b.dataset.id + '"]'); close();
        if (row) { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); row.classList.add('vn62-hit'); setTimeout(function () { row.classList.remove('vn62-hit'); }, 2500); }
        else toast('That message is older than what is loaded. Scroll up to load more.');
      };
      setTimeout(function () { q.focus(); }, 60);
    });
  }

  /* ---------- export this chat as a text file ---------- */
  async function exportChat() {
    var conv = cur(), c = sb(), m = me(); if (!conv || !c || !m) return;
    toast('Preparing the export…');
    var all = [], from = 0, CAP = 20000;
    while (from < CAP) {
      var r = await c.from('messages').select('sender_id,content,created_at,attachment_url,is_deleted').eq('conversation_id', conv.id).order('created_at', { ascending: true }).range(from, from + 999);
      if (r.error) { toast('Could not export the chat.'); return; }
      all = all.concat(r.data || []); if (!r.data || r.data.length < 1000) break; from += 1000;
    }
    var ids = Array.from(new Set(all.map(function (x) { return x.sender_id; }))), names = {};
    if (ids.length) { var p = await c.from('profiles').select('id,username,display_name').in('id', ids); (p.data || []).forEach(function (x) { names[x.id] = x.display_name || x.username; }); }
    var title = conv.name || (D.getElementById('chatTitle') && D.getElementById('chatTitle').textContent.trim()) || 'chat';
    var lines = ['VNmessenger chat: ' + title, 'Exported ' + new Date().toLocaleString() + ' · ' + all.length + ' messages', ''];
    all.forEach(function (x) {
      if (x.is_deleted) return;
      var body = (x.content || '') + (x.attachment_url ? (x.content ? ' ' : '') + '[attachment]' : '');
      lines.push('[' + new Date(x.created_at).toLocaleString() + '] ' + (x.sender_id === m.id ? 'You' : names[x.sender_id] || 'Them') + ': ' + body.replace(/\n/g, '\n    '));
    });
    var blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }), a = D.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'VNmessenger - ' + title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) + '.txt';
    D.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast(all.length >= CAP ? 'Exported the oldest ' + CAP + ' messages.' : 'Chat exported.');
  }
  function chatMenuItems() {
    var dd = $('chatDropdown'); if (!dd || $('vn62Search')) return;
    var ic = function (d) { return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg> '; };
    var mk = function (id, icon, label, fn) { var b = D.createElement('button'); b.type = 'button'; b.id = id; b.innerHTML = ic(icon) + label; b.addEventListener('click', function () { dd.classList.remove('show'); fn(); }); return b; };
    var anchor = $('chatWallpaperOption');
    var s = mk('vn62Search', '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>', 'Search in chat', searchChat);
    var e = mk('vn62Export', '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>', 'Export chat (text file)', exportChat);
    if (anchor && anchor.parentNode === dd) { anchor.after(s); s.after(e); } else { dd.appendChild(s); dd.appendChild(e); }
  }
  VN.when(function () { chatMenuItems(); return !!$('vn62Search'); }, function () {}, { max: 60000 });

  /* ---------- health check additions ---------- */
  var ERR_MISSING = /42883|PGRST202|could not find the function/i;
  function extendHealth() {
    if (!window.VNQA || VNQA.__v62) return false;
    var orig = VNQA.run;
    VNQA.run = async function () {
      var out = await orig.apply(this, arguments);
      var add = function (id, label, state, detail) { out.push({ id: id, label: label, state: state, detail: detail }); };
      try {
        var c = sb(), m = me();
        if (c && m && navigator.onLine) {
          try {
            var s = await c.auth.getSession();
            add('v62auth', 'Signed in with the secure session', s && s.data && s.data.session ? 'ok' : 'warn', s && s.data && s.data.session ? 'Server rules can recognise you.' : 'No secure session yet. Sign out and in again so the server can apply its rules to your account.');
          } catch (_) { add('v62auth', 'Signed in with the secure session', 'info', 'Could not read the session on this browser.'); }
          /* Probes use deliberately invalid input, so nothing is created or changed. */
          var probes = [['vn_join_group', { p_code: '' }, 'Group invite links'], ['vn_report', { p_reported: null, p_reason: '', p_message: null }, 'Reporting']];
          for (var i = 0; i < probes.length; i++) {
            var p = probes[i], r = await c.rpc(p[0], p[1]);
            var missing = r.error && (ERR_MISSING.test(r.error.code || '') || ERR_MISSING.test(r.error.message || ''));
            add('v62' + p[0], p[2] + ' (server)', missing ? 'bad' : 'ok', missing ? 'The server is missing this feature. Apply the latest database migrations.' : 'Ready on the server.');
          }
        }
      } catch (_) { /* extra checks never break the main report */ }
      return out;
    };
    VNQA.__v62 = 1; return true;
  }
  VN.when(extendHealth, function () {}, { max: 30000 });

  captureJoin(); watchJoin();
  window.VN62 = { inviteLink: inviteLink, reportMessage: reportMessage, searchChat: searchChat, exportChat: exportChat, version: 62 };
})();
