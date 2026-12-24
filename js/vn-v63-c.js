/* VNmessenger v63 Part C - group description and photo, approve-new-members + join requests,
   hide a person's messages in groups (this device only), @mentions, admin Trends data helper.
   Server side: migrations 030 (reports, rate limits), 031 (join requests, invite options), 032 (daily stats).
   Nothing here removes or locks an account. */
(function () {
  'use strict';
  if (window.VN63C) return;
  var D = document;
  var $ = function (id) { return D.getElementById(id); };
  var sb = function () { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; };
  var me = function () { return typeof currentProfile !== 'undefined' ? currentProfile : null; };
  var conv = function () { return typeof currentConversation !== 'undefined' ? currentConversation : null; };
  var toast = function (m) { try { showToast(m); } catch (_) {} };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var lsGet = function (k) { try { return localStorage.getItem(k); } catch (_) { return null; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); } catch (_) {} };
  var isGroup = function () { var c = conv(); return !!(c && c.type === 'group'); };

  /* ---------- hidden people (per account, per device) ---------- */
  function hideKey() { var m = me(); return 'vn63_hidden_' + (m ? m.id : 'x'); }
  function hiddenList() { try { var a = JSON.parse(lsGet(hideKey()) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } }
  function isHidden(id) { return !!id && hiddenList().indexOf(id) >= 0; }
  function setHidden(id, on) {
    var a = hiddenList().filter(function (x) { return x !== id; });
    if (on) a.push(id);
    lsSet(hideKey(), JSON.stringify(a.slice(0, 500)));
  }

  /* ---------- message decoration: hidden stubs and mention chips ---------- */
  var MENTION_RE = /(^|[^\w@])@([A-Za-z0-9_.]{2,30})/g;
  function chipify(root) {
    var m = me(), mine = m && m.username ? String(m.username).toLowerCase() : '';
    var walker = D.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), nodes = [], n;
    while ((n = walker.nextNode())) {
      if (n.nodeValue.indexOf('@') < 0) continue;
      if (n.parentNode && n.parentNode.closest && n.parentNode.closest('a,button,.vn63-mention')) continue;
      nodes.push(n);
    }
    nodes.forEach(function (t) {
      var s = t.nodeValue, last = 0, frag = D.createDocumentFragment(), hit = false, x;
      MENTION_RE.lastIndex = 0;
      while ((x = MENTION_RE.exec(s)) !== null) {
        var start = x.index + x[1].length;
        frag.appendChild(D.createTextNode(s.slice(last, start)));
        var sp = D.createElement('span');
        sp.className = 'vn63-mention' + (x[2].toLowerCase() === mine ? ' me' : '');
        sp.textContent = '@' + x[2];
        frag.appendChild(sp);
        last = start + 1 + x[2].length; hit = true;
      }
      if (!hit) return;
      frag.appendChild(D.createTextNode(s.slice(last)));
      t.parentNode.replaceChild(frag, t);
    });
  }
  function decorate(el, message) {
    if (!el || !message || !el.classList || !isGroup()) return;
    var m = me();
    if (message.sender_id && m && message.sender_id !== m.id && isHidden(message.sender_id)) {
      el.classList.add('vn63-hidden');
      var stub = D.createElement('button');
      stub.type = 'button'; stub.className = 'vn63-stub'; stub.textContent = 'Hidden message. Tap to show';
      stub.onclick = function () { el.classList.remove('vn63-hidden'); stub.remove(); };
      el.insertBefore(stub, el.firstChild);
    }
    if (message.content && String(message.content).indexOf('@') >= 0) {
      el.querySelectorAll('.message-text').forEach(chipify);
    }
  }
  function wrapRenderer() {
    var prev = window.createMessageElement;
    if (typeof prev !== 'function') return false;
    if (prev.__vn63c) return true;
    var w = function (message) { var el = prev.apply(this, arguments); try { decorate(el, message); } catch (_) {} return el; };
    w.__vn63c = true; window.createMessageElement = w; return true;
  }

  /* ---------- @mention picker ---------- */
  var memCache = { id: null, list: [] };
  async function members() {
    var c = sb(), cv = conv(); if (!c || !cv) return [];
    if (memCache.id === cv.id && memCache.list.length) return memCache.list;
    var mr = await c.from('conversation_members').select('user_id').eq('conversation_id', cv.id);
    var ids = (mr.data || []).map(function (x) { return x.user_id; });
    if (!ids.length) return [];
    var pr = await c.from('profiles').select('id,username,display_name').in('id', ids);
    memCache = { id: cv.id, list: pr.data || [] };
    return memCache.list;
  }
  function setupMentions() {
    var inp = $('messageInput'); if (!inp || inp.dataset.vn63m) return;
    inp.dataset.vn63m = '1';
    var box = D.createElement('div'); box.id = 'vn63Mentions'; box.className = 'vn63-mlist'; box.hidden = true; box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', 'Mention a member');
    var host = inp.closest('form') || inp.parentNode; if (host && getComputedStyle(host).position === 'static') host.style.position = 'relative'; host.appendChild(box);
    function hide() { box.hidden = true; box.innerHTML = ''; }
    inp.addEventListener('input', async function () {
      if (!isGroup()) return hide();
      var pos = inp.selectionStart == null ? inp.value.length : inp.selectionStart;
      var mt = /(^|\s)@([A-Za-z0-9_.]{0,30})$/.exec(inp.value.slice(0, pos));
      if (!mt) return hide();
      var q = mt[2].toLowerCase(), m = me(), list = (await members()).filter(function (p) {
        return p.id !== (m && m.id) && (p.username || '').toLowerCase().indexOf(q) === 0 || (p.id !== (m && m.id) && q.length > 1 && (p.display_name || '').toLowerCase().indexOf(q) === 0);
      }).slice(0, 5);
      if (!list.length) return hide();
      box.innerHTML = list.map(function (p) { return '<button type="button" role="option" data-u="' + esc(p.username) + '"><b>' + esc(p.display_name || p.username) + '</b> <small>@' + esc(p.username) + '</small></button>'; }).join('');
      box.hidden = false;
      box.onmousedown = function (e) { e.preventDefault(); };
      box.onclick = function (e) {
        var b = e.target.closest('button[data-u]'); if (!b) return;
        var before = inp.value.slice(0, pos).replace(/@([A-Za-z0-9_.]{0,30})$/, '@' + b.dataset.u + ' ');
        inp.value = before + inp.value.slice(pos); inp.focus();
        try { inp.setSelectionRange(before.length, before.length); inp.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
        hide();
      };
    });
    inp.addEventListener('blur', function () { setTimeout(hide, 150); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
  }

  /* ---------- group info additions (called from vn-v60.js openInfo) ---------- */
  function compress(file, max) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(1, max / Math.max(img.width, img.height)), cv = D.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.width * s)); cv.height = Math.max(1, Math.round(img.height * s));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
        cv.toBlob(function (b) { b ? resolve(b) : reject(new Error('encode')); }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image')); };
      img.src = url;
    });
  }
  async function decorateGroupInfo(body, ctx) {
    try {
      var c = sb(), m = me(), cid = ctx.cid; if (!c || !m || !body) return;
      var gh = body.querySelector('.vn60-gh'); if (!gh) return;
      var info = await c.from('conversations').select('description,avatar_url').eq('id', cid).maybeSingle();
      var cv = conv(); var d = (info.data && info.data.description) || '', av = (info.data && info.data.avatar_url) || '';
      if (cv && cv.id === cid) { cv.description = d; cv.avatar_url = av; }
      if (av) { var big = gh.querySelector('.vn60-big'); if (big) { big.textContent = ''; var im = D.createElement('img'); im.src = av; im.alt = ''; im.className = 'vn63-gphoto'; big.appendChild(im); } }
      var box = D.createElement('div'); box.className = 'vn63-ginfo';
      box.innerHTML = (d ? '<p class="vn63-gdesc">' + esc(d) + '</p>' : (ctx.canAdmin ? '<p class="vn63-gdesc dim">No description yet.</p>' : '')) +
        (ctx.canAdmin ? '<div class="vn62-actions"><button type="button" class="vn60-ghost" id="vn63Desc">Edit description</button><button type="button" class="vn60-ghost" id="vn63Photo">Change photo</button></div>' : '');
      gh.insertAdjacentElement('afterend', box);
      if (ctx.canAdmin) {
        $('vn63Desc').onclick = async function () {
          var v = (await vnPrompt('Group description (up to 300 characters)', d)); if (v == null) return;
          v = v.trim().slice(0, 300);
          var r = await c.from('conversations').update({ description: v || null }).eq('id', cid);
          if (r.error) { toast('Could not save the description.'); return; }
          toast('Description saved.'); if (ctx.render) ctx.render();
        };
        $('vn63Photo').onclick = function () {
          var i = D.createElement('input'); i.type = 'file'; i.accept = 'image/*';
          i.onchange = async function () {
            var f = i.files && i.files[0]; if (!f) return;
            try {
              toast('Uploading photo…');
              var blob = await compress(f, 256), path = 'avatars/' + m.id + '_g' + Date.now() + '.jpg';
              var up = await c.storage.from('vnmessenger').upload(path, blob, { contentType: 'image/jpeg', upsert: true });
              if (up.error) throw up.error;
              var url = c.storage.from('vnmessenger').getPublicUrl(path).data.publicUrl;
              var r = await c.from('conversations').update({ avatar_url: url }).eq('id', cid);
              if (r.error) throw r.error;
              toast('Group photo updated.'); if (ctx.render) ctx.render();
            } catch (_) { toast('Could not upload the photo.'); }
          };
          i.click();
        };
        await approvalSection(body, cid, box);
      }
      await hideButtons(body, cid);
    } catch (_) {}
  }
  async function approvalSection(body, cid, after) {
    var c = sb(), gs = null;
    try { var g = await c.from('group_settings').select('join_mode').eq('conversation_id', cid).maybeSingle(); gs = g.data; } catch (_) {}
    var on = !!(gs && gs.join_mode === 'approval');
    var sec = D.createElement('div'); sec.className = 'vn63-approve';
    sec.innerHTML = '<div class="vn60-opt"><div><b>Approve new members</b><small>People who use an invite link wait until an admin accepts them.</small></div>' +
      '<button type="button" id="vn63Appr" class="vn60-sw' + (on ? ' on' : '') + '" role="switch" aria-checked="' + on + '" aria-label="Approve new members"></button></div><div id="vn63Reqs"></div>';
    after.insertAdjacentElement('afterend', sec);
    $('vn63Appr').onclick = async function () {
      var next = on ? 'open' : 'approval';
      var r = await c.from('group_settings').upsert({ conversation_id: cid, join_mode: next }, { onConflict: 'conversation_id' });
      if (r.error) { toast('Could not change that.'); return; }
      on = !on; this.classList.toggle('on', on); this.setAttribute('aria-checked', on);
      toast(on ? 'New members need approval.' : 'Invite links join right away.');
    };
    await loadRequests(cid);
  }
  async function loadRequests(cid) {
    var c = sb(), host = $('vn63Reqs'); if (!host) return;
    var r = await c.rpc('vn_group_join_requests', { p_conv: cid });
    if (r.error || !r.data || !r.data.length) { host.innerHTML = ''; return; }
    host.innerHTML = '<div class="vn60-lab">Join requests (' + r.data.length + ')</div>' + r.data.map(function (x) {
      return '<div class="vn60-row static"><span class="vn60-t"><b>' + esc(x.display_name || x.username) + '</b><small>@' + esc(x.username) + '</small></span><span class="vn60-acts"><button type="button" class="vn60-primary" data-q="' + esc(x.id) + '" data-ok="1">Approve</button><button type="button" class="vn60-ghost" data-q="' + esc(x.id) + '" data-ok="0">Decline</button></span></div>';
    }).join('');
    host.onclick = async function (e) {
      var b = e.target.closest('button[data-q]'); if (!b) return; b.disabled = true;
      var res = await c.rpc('vn_resolve_join_request', { p_request: b.dataset.q, p_approve: b.dataset.ok === '1' });
      if (res.error) toast('That did not work. Please try again.'); else toast(b.dataset.ok === '1' ? 'Member added.' : 'Request declined.');
      loadRequests(cid);
    };
  }
  async function hideButtons(body, cid) {
    var c = sb(), m = me(); if (!c || !m) return;
    var mr = await c.from('conversation_members').select('user_id').eq('conversation_id', cid);
    var ids = (mr.data || []).map(function (x) { return x.user_id; }).filter(function (x) { return x !== m.id; });
    if (!ids.length) return;
    var pr = await c.from('profiles').select('id,username').in('id', ids), byName = {};
    (pr.data || []).forEach(function (p) { byName[String(p.username).toLowerCase()] = p.id; });
    body.querySelectorAll('.vn60-list .vn60-row.static').forEach(function (row) {
      var sm = row.querySelector('.vn60-t small'); if (!sm) return;
      var uname = (/^@([^\s·]+)/.exec(sm.textContent) || [])[1]; var uid = uname && byName[uname.toLowerCase()];
      if (!uid) return;
      var b = D.createElement('button'); b.type = 'button'; b.className = 'vn60-ghost vn63-hidebtn';
      var paint = function () { b.textContent = isHidden(uid) ? 'Show messages' : 'Hide messages'; };
      paint();
      b.onclick = function (e) {
        e.stopPropagation(); setHidden(uid, !isHidden(uid)); paint();
        toast(isHidden(uid) ? 'Their messages are hidden on this device only.' : 'Their messages are shown again.');
      };
      var acts = row.querySelector('.vn60-acts'); if (acts) acts.insertBefore(b, acts.firstChild); else row.appendChild(b);
    });
  }

  /* ---------- start ---------- */
  VN.when(function () {
    var ok = wrapRenderer();
    try { setupMentions(); } catch (_) {}
    return ok && $('messageInput') && $('messageInput').dataset.vn63m;
  }, function () {}, { max: 120000 });

  window.VN63C = { decorateGroupInfo: decorateGroupInfo, setHidden: setHidden, isHidden: isHidden, chipify: chipify, version: 63 };
})();
