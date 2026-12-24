/* =========================================================
   VNmessenger v41 — Jarvis in the app's own UI, and Jarvis that can DO things.
   1. AI page header in chat style (face avatar, status, overflow menu), name follows the face editor
   2. Jarvis is a contact in the chat list: sorted by recency like everyone else, can be pinned, long-press menu
   3. Chat-list sort (Recent / Unread / Online / A–Z / Oldest) used by the button and by Jarvis
   4. Skills: call, pin, mute, archive, mark read, sort, filter, search, summarise, unread digest, customise face,
      open screens, wallpaper, log out ... shared by the AI text chat and the live voice mode
   Additive: no schema changes, no new tables.
========================================================= */
(function () {
  'use strict';
  if (window.VN41) return;
  var $ = function (id) { return document.getElementById(id); };
  var q = function (s, r) { return (r || document).querySelector(s); };
  var lsGet = function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var me = function () { try { return typeof currentProfile !== 'undefined' ? currentProfile : null; } catch (e) { return null; } };
  var toast = function (m, t) { try { window.showToast ? showToast(m, t) : 0; } catch (e) {} };
  var A = function () { return window.VNActions || null; };
  var pname = function () { try { return window.VNFace ? window.VNFace.get().name : 'Assistant'; } catch (e) { return 'Assistant'; } };
  var I = {
    more: '<circle cx="12" cy="5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="19" r="1.2" fill="currentColor"/>',
    wave: '<line x1="4" y1="10" x2="4" y2="14"/><line x1="8" y1="6" x2="8" y2="18"/><line x1="12" y1="3" x2="12" y2="21"/><line x1="16" y1="7" x2="16" y2="17"/><line x1="20" y1="10" x2="20" y2="14"/>',
    term: '<rect x="3" y="4" width="18" height="16" rx="2"/><polyline points="7 9 10 12 7 15"/><line x1="12" y1="15" x2="17" y2="15"/>',
    clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    face: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    pin: '<line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24z"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    eyeoff: '<path d="M17.9 17.9A10.9 10.9 0 0 1 12 20C5 20 1 12 1 12a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.2"/><line x1="1" y1="1" x2="23" y2="23"/>',
    sort: '<path d="M3 6h18M6 12h12M10 18h4"/>',
    img: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>'
  };
  var ico = function (k) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + I[k] + '</svg>'; };
  var faceSvg = function (id) { try { return window.VNFace ? window.VNFace.svg(id) : ''; } catch (e) { return ''; } };

  /* ---------------------------------------------------------
     popup menu helper
  --------------------------------------------------------- */
  function popMenu(anchor, items) {
    var old = q('.vn41-menu'); if (old) old.remove();
    var m = document.createElement('div'); m.className = 'vn41-menu'; m.setAttribute('role', 'menu');
    items.forEach(function (it) {
      var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem');
      b.innerHTML = ico(it.icon || 'chat') + '<span></span>'; b.lastChild.textContent = it.label;
      b.onclick = function () { close(); setTimeout(it.run, 20); }; m.appendChild(b);
    });
    document.body.appendChild(m);
    var r = anchor.getBoundingClientRect(), W = innerWidth;
    m.style.top = Math.min(innerHeight - m.offsetHeight - 10, r.bottom + 6) + 'px';
    m.style.left = Math.max(8, Math.min(W - m.offsetWidth - 8, r.right - m.offsetWidth)) + 'px';
    function close() { m.remove(); document.removeEventListener('pointerdown', away, true); }
    function away(e) { if (!m.contains(e.target)) close(); }
    setTimeout(function () { document.addEventListener('pointerdown', away, true); }, 0);
    return m;
  }

  /* ---------------------------------------------------------
     1. AI page header
  --------------------------------------------------------- */
  function buildHeader() {
    var page = $('aiPage'); if (!page) return false;
    var h = q('.ai-page-header', page); if (!h) return false;
    if (!h.querySelector('.vn41-av')) {
      var av = document.createElement('button'); av.type = 'button'; av.className = 'vn41-av'; av.setAttribute('data-vnface-host', '1'); av.setAttribute('aria-label', 'Customise face');
      av.innerHTML = faceSvg('h'); av.onclick = function () { try { window.VNFace.openEditor(); } catch (e) {} };
      var back = h.querySelector('.vn40-back'); if (back) back.after(av); else h.insertBefore(av, h.firstChild);
    }
    var acts = q('.ai-header-actions', h);
    if (acts && !acts.querySelector('.vn41-more')) {
      var more = document.createElement('button'); more.type = 'button'; more.className = 'icon-btn vn41-more'; more.setAttribute('aria-label', 'More'); more.setAttribute('aria-haspopup', 'menu'); more.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + I.more + '</svg>';
      more.onclick = function () {
        popMenu(more, [
          { icon: 'plus', label: 'New chat', run: function () { var b = $('aiNewChatBtn'); b && b.click(); } },
          { icon: 'clock', label: 'Chat history', run: function () { var b = $('aiHistoryBtn'); b && b.click(); } },
          { icon: 'img', label: 'Search by image', run: function () { var b = $('vn13Attach'); if (b) b.click(); } },
          { icon: 'term', label: 'Code compiler', run: function () { var b = $('aiCompilerBtn'); b && b.click(); } },
          { icon: 'face', label: 'Faces & look · ' + pname(), run: function () { try { window.VNFace.openEditor(); } catch (e) {} } },
          { icon: 'gear', label: pname() + ' settings', run: function () { try { window.VNSettings.open('jarvis'); } catch (e) {} } }
        ]);
      };
      acts.appendChild(more);
    }
    applyName();
    return true;
  }
  function applyName() {
    var n = pname(), page = $('aiPage');
    if (page) {
      var t = q('.page-title', page); if (t) t.textContent = n;
      var s = q('.page-subtitle', page); if (s) s.textContent = 'AI assistant · always online';
      var ta = $('aiInput'); if (ta) { ta.placeholder = 'Message ' + n + '…'; ta.setAttribute('aria-label', 'Message ' + n); }
    }
    var row = $('vn40AiRow'); if (row) { var sp = row.querySelector('.list-title > span'); if (sp) { var i = sp.querySelector('i'); sp.textContent = n + ' '; if (i) sp.appendChild(i); } row.setAttribute('aria-label', 'Chat with ' + n); }
    var rf = $('vn40AiRowF'); if (rf) { var sp2 = rf.querySelector('.list-title > span'); if (sp2) { var i2 = sp2.querySelector('i'); sp2.textContent = n + ' '; if (i2) sp2.appendChild(i2); } }
    var f = $('vnjFace'); if (f) f.setAttribute('aria-label', n + '. Tap to open, hold and drag to move');
    var lb = $('vnjLiveBtn'); if (lb) { lb.title = 'Talk live with ' + n; lb.setAttribute('aria-label', 'Talk live with ' + n); }
  }

  /* ---------------------------------------------------------
     2. Jarvis as a contact (row inside the chat list, by recency)
  --------------------------------------------------------- */
  var AI_PIN = 'vn41_ai_pinned', AI_FIRST = 'vn41_ai_first';
  function aiInfo() {
    var id = me() && me().id, best = null, last = '';
    try {
      var chats = JSON.parse(lsGet('vn_ai_chats_' + (id || 'anon'), '{}')) || {};
      Object.keys(chats).forEach(function (k) {
        var c = chats[k]; if (!c || !c.messages || !c.messages.length) return;
        var m = c.messages[c.messages.length - 1], t = new Date(m.createdAt || c.updatedAt || 0).getTime();
        if (!best || t > best) { best = t; last = m.role === 'user' ? 'You: ' + String(m.content || '') : String(m.text || (m.data && (m.data.answer || m.data.final_answer)) || m.content || m.error || ''); }
      });
    } catch (e) {}
    if (!lsGet(AI_FIRST)) lsSet(AI_FIRST, String(Date.now()));
    return { t: best, first: Number(lsGet(AI_FIRST, Date.now())), preview: last.replace(/[*_`#>\[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90) };
  }
  function fmtTime(t) {
    var d = new Date(t), n = new Date(), same = d.toDateString() === n.toDateString();
    if (same) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    var y = new Date(n); y.setDate(n.getDate() - 1); if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  }
  var rowObs = null, rowT = 0;
  function aiPinned() { return lsGet(AI_PIN) === '1'; }
  function syncAiRow() {
    var l = $('chatList'), row = $('vn40AiRow'); if (!l) return;
    if (!row) return;
    var info = aiInfo(), t = info.t || info.first;
    row.dataset.vnai = '1';
    var tm = row.querySelector('.list-time'); if (tm) tm.textContent = fmtTime(t);
    var pv = row.querySelector('.list-preview'); if (pv) pv.textContent = info.preview || 'Ask me anything, or tell me what to do';
    var title = row.querySelector('.list-title > span'); if (title && !title.querySelector('.vn41-pin') && aiPinned()) { var p = document.createElement('span'); p.className = 'vn41-pin'; p.innerHTML = ico('pin'); title.appendChild(p); }
    if (title && !aiPinned()) { var op = title.querySelector('.vn41-pin'); if (op) op.remove(); }
    var av = row.querySelector('.avatar'); if (av && window.VNFace && !av.dataset.v41f) { av.dataset.v41f = '1'; av.setAttribute('data-vnface-host', '1'); av.innerHTML = faceSvg('c'); }
    /* position: pinned -> top; otherwise before the first conversation whose newest message is older than Jarvis's last activity */
    if (rowObs) rowObs.disconnect();
    var rows = [].slice.call(l.children).filter(function (x) { return x.classList.contains('list-item') && x !== row; });
    var items = []; try { items = lastLoadedConversationItems || []; } catch (e) {}
    var when = {}; items.forEach(function (it) { if (it.conversation) when[it.conversation.id] = it.lastMessage ? new Date(it.lastMessage.created_at).getTime() : 0; });
    var target = null;
    if (aiPinned()) target = l.firstElementChild;
    else if (lsGet('vn41_sort', 'recent') === 'recent') {
      for (var i = 0; i < rows.length; i++) { var r = rows[i]; if (r.classList.contains('vn40-pinned')) continue; var rt = when[r.dataset.conversation]; if (rt != null && rt < t) { target = r; break; } }
    } else target = null;
    if (target === undefined) target = null;
    if (!rows.length && !l.contains(row)) { /* empty list: still show Jarvis */ }
    if (target !== row) { if (target) { if (row.nextElementSibling !== target || row.parentNode !== l) l.insertBefore(row, target); } else if (row.parentNode !== l || l.lastElementChild !== row) { var emp = l.querySelector(':scope > .empty'); l.insertBefore(row, emp && emp.nextSibling && 0 ? null : null); } }
    if (rowObs) rowObs.observe(l, { childList: true });
    applySearchFilter();
  }
  function applySearchFilter() {
    var row = $('vn40AiRow'), s = $('chatSearch'); if (!row) return;
    var qv = s ? s.value.trim().toLowerCase() : '';
    var filter = (document.querySelector('#vn39Chips .on') || {}).dataset; var f = filter ? filter.f : 'all';
    var hide = (qv && (pname() + ' jarvis ai assistant').toLowerCase().indexOf(qv) < 0) || (f && f !== 'all');
    row.classList.toggle('vn39-hide', !!hide);
  }
  function mountAiRow() {
    var cp = $('chatsPage'), l = $('chatList'); if (!cp || !l) return false;
    var row = $('vn40AiRow');
    if (!row) { var a = $('vn40AiRowF'); /* built by vn-v40 */ return false; }
    if (row.parentNode !== l) { l.appendChild(row); }
    if (!rowObs) { rowObs = new MutationObserver(function () { clearTimeout(rowT); rowT = setTimeout(syncAiRow, 50); }); rowObs.observe(l, { childList: true }); }
    syncAiRow(); return true;
  }
  function aiMenu(row, x, y) {
    var pinned = aiPinned();
    var anchor = { getBoundingClientRect: function () { return { right: x, bottom: y, left: x, top: y }; } };
    popMenu(anchor, [
      { icon: 'chat', label: 'Open ' + pname(), run: function () { var b = q('.nav-item[data-tab="aiPage"]'); b && b.click(); } },
      { icon: 'pin', label: pinned ? 'Unpin from top' : 'Pin to top', run: function () { lsSet(AI_PIN, pinned ? '0' : '1'); syncAiRow(); } },
      { icon: 'face', label: 'Customise face', run: function () { try { window.VNFace.openEditor(); } catch (e) {} } },
      { icon: 'eyeoff', label: 'Hide floating face', run: function () { lsSet('vnj_face', '0'); document.dispatchEvent(new CustomEvent('vnj:settings')); toast('Face hidden. Turn it on in Settings → Jarvis.'); } }
    ]);
  }
  function wireAiRowMenu() {
    var l = $('chatList'); if (!l || l.dataset.vn41lp) return; l.dataset.vn41lp = '1';
    var timer = 0, sx = 0, sy = 0, row = null;
    var cancel = function () { clearTimeout(timer); timer = 0; row = null; };
    l.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' || e.button) return; var r = e.target.closest('[data-vnai]'); if (!r) return;
      row = r; sx = e.clientX; sy = e.clientY; timer = setTimeout(function () { var rr = row; cancel(); if (rr) { window.__vn41supp = Date.now() + 900; aiMenu(rr, sx, sy); } }, 450);
    }, { passive: true });
    l.addEventListener('pointermove', function (e) { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); }, { passive: true });
    ['pointerup', 'pointercancel'].forEach(function (ev) { l.addEventListener(ev, cancel, { passive: true }); });
    l.addEventListener('click', function (e) { if (Date.now() < (window.__vn41supp || 0) && e.target.closest('[data-vnai]')) { e.stopPropagation(); e.preventDefault(); } }, true);
    l.addEventListener('contextmenu', function (e) { var r = e.target.closest('[data-vnai]'); if (!r) return; e.preventDefault(); aiMenu(r, e.clientX, e.clientY); });
  }

  /* ---------------------------------------------------------
     3. Chat-list sort
  --------------------------------------------------------- */
  var SORTS = [['recent', 'Most recent'], ['unread', 'Unread first'], ['online', 'Online first'], ['name', 'A to Z'], ['oldest', 'Oldest first']];
  var sortObs = null, sortT = 0;
  var rowName = function (r) { var t = r.querySelector('.list-title > span'); return (t ? t.textContent : '').replace(/\bAI\b\s*$/, '').trim().toLowerCase(); };
  function applySort() {
    var l = $('chatList'); if (!l) return; var mode = lsGet('vn41_sort', 'recent');
    if (sortObs) sortObs.disconnect();
    var rows = [].slice.call(l.children).filter(function (x) { return x.classList.contains('list-item'); });
    if (mode !== 'recent' && rows.length > 1) {
      var idx = new Map(); rows.forEach(function (r, i) { idx.set(r, i); });
      var key = function (r) { if (r.classList.contains('vn40-pinned') || (r.dataset.vnai && aiPinned())) return -1; if (mode === 'unread') return r.querySelector('.unread-dot') ? 0 : 1; if (mode === 'online') return (r.querySelector('.online-dot') || r.dataset.vnai) ? 0 : 1; return 0; };
      var sorted = rows.slice().sort(function (a, b) {
        var ka = key(a), kb = key(b); if (ka !== kb) return ka - kb;
        if (mode === 'name') return rowName(a).localeCompare(rowName(b));
        if (mode === 'oldest') return idx.get(b) - idx.get(a);
        return idx.get(a) - idx.get(b);
      });
      var changed = sorted.some(function (r, i) { return r !== rows[i]; });
      if (changed) { var first = rows[0], ref = first.previousSibling; sorted.forEach(function (r) { l.insertBefore(r, first.parentNode === l ? null : null); }); }
    }
    if (sortObs) sortObs.observe(l, { childList: true });
    paintSort();
  }
  function setSort(mode) {
    if (!SORTS.some(function (s) { return s[0] === mode; })) return false;
    lsSet('vn41_sort', mode); var l = $('chatList');
    try { if (typeof loadConversations === 'function') { loadConversations(); } } catch (e) {}
    setTimeout(function () { syncAiRow(); applySort(); }, 120); setTimeout(function () { syncAiRow(); applySort(); }, 600);
    paintSort(); return true;
  }
  function sortLabel() { var m = lsGet('vn41_sort', 'recent'); return (SORTS.filter(function (s) { return s[0] === m; })[0] || SORTS[0])[1]; }
  function paintSort() { var b = $('vn41Sort'); if (b) { var sp = b.querySelector('span'); if (sp) sp.textContent = sortLabel(); b.classList.toggle('on', lsGet('vn41_sort', 'recent') !== 'recent'); } }
  function mountSort() {
    var chips = $('vn39Chips'), l = $('chatList'); if (!chips || !l) return false;
    if (!$('vn41Sort')) {
      var b = document.createElement('button'); b.type = 'button'; b.id = 'vn41Sort'; b.className = 'vn41-sort'; b.setAttribute('aria-haspopup', 'menu');
      b.innerHTML = ico('sort') + '<span></span>';
      b.onclick = function () { popMenu(b, SORTS.map(function (s) { return { icon: 'sort', label: s[1], run: function () { setSort(s[0]); } }; })); };
      chips.appendChild(b);
    }
    if (!sortObs) { sortObs = new MutationObserver(function () { clearTimeout(sortT); sortT = setTimeout(applySort, 70); }); sortObs.observe(l, { childList: true }); }
    paintSort(); return true;
  }

  /* ---------------------------------------------------------
     4. Skills
  --------------------------------------------------------- */
  var skills = [];
  var addSkill = function (s) { skills.push(s); return s; };
  var clean = function (t) { return String(t || '').trim().replace(/[.!?]+$/g, '').replace(/^(?:hey |hi |ok |okay |please |pls |jarvis,? |can you |could you |would you |will you |i want you to |i want to |i need to |i would like to )+/i, '').trim(); };
  var nameRx = '([^]+?)';

  async function people(name) {
    var a = A(); if (!a || !a.people) return [];
    var list = await a.people.load(); return a.people.match(list, name);
  }
  function convOf(person) {
    var items = []; try { items = lastLoadedConversationItems || []; } catch (e) {}
    var it = items.filter(function (x) { return x.other && x.other.id === person.id; })[0];
    return it ? it : null;
  }
  async function one(name) {
    var hits = await people(name);
    if (!hits.length) return { err: 'I couldn’t find anyone called ' + name + '.' };
    var exact = hits.filter(function (h) { return String(h.name).toLowerCase() === String(name).toLowerCase(); });
    if (exact.length === 1) return { p: exact[0] };
    if (hits.length > 1) return { err: 'I found ' + hits.slice(0, 3).map(function (h) { return h.name; }).join(', ') + '. Which one do you mean?' };
    return { p: hits[0] };
  }
  var goChats = function () { var b = q('.nav-item[data-tab="chatsPage"]'); if (b) b.click(); };

  /* call */
  addSkill({
    id: 'call', match: function (t) { var m = /^(?:make a |start a |place a )?(?:(video|voice|audio)\s+)?(?:call|ring|phone|dial)\s+(?:to\s+)?(.+?)(?:\s+(?:on|with)\s+(video|voice))?$/i.exec(t); if (!m || /^(?:me|back|later|it)$/i.test(m[2])) return null; var v = (m[1] || m[3] || '').toLowerCase(); return { who: m[2], video: v === 'video' }; },
    ai: 'call: {"skill":"call","who":"<contact>","video":true|false}', fromArgs: function (a) { return a && a.who ? { who: a.who, video: !!a.video } : null; },
    run: async function (p) {
      var r = await one(p.who); if (r.err) return { say: r.err };
      return { say: (p.video ? 'Video call ' : 'Call ') + r.p.name + '?', confirm: { label: p.video ? 'Video call' : 'Call', yes: async function () {
        var ok = await A().people.open(r.p); if (!ok) return { say: 'I couldn’t open that chat.' };
        await new Promise(function (res) { setTimeout(res, 700); });
        try { await startCall(p.video ? 'video' : 'voice'); } catch (e) { return { say: 'I couldn’t start the call.' }; }
        return { say: (p.video ? 'Video calling ' : 'Calling ') + r.p.name + '…', closeLive: true };
      } } };
    }
  });
  /* pin / unpin */
  addSkill({
    id: 'pin', match: function (t) { var m = /^(un)?pin\s+(?:my\s+)?(?:(?:the\s+)?chat\s+(?:with\s+)?)?(.+?)(?:\s+chat)?(?:\s+(?:to|on|at)\s+(?:the\s+)?top)?$/i.exec(t); if (!m) return null; return { off: !!m[1], who: m[2] }; },
    ai: 'pin: {"skill":"pin","who":"<contact>","off":true|false}', fromArgs: function (a) { return a && a.who ? { who: a.who, off: !!a.off } : null; },
    run: async function (p) {
      if (/^(?:you|yourself|jarvis|ai|this)$/i.test(p.who) || p.who.toLowerCase() === pname().toLowerCase()) { lsSet(AI_PIN, p.off ? '0' : '1'); syncAiRow(); return { say: (p.off ? 'Unpinned' : 'Pinned') + ' ' + pname() + '.', undo: function () { lsSet(AI_PIN, p.off ? '1' : '0'); syncAiRow(); } }; }
      var r = await one(p.who); if (r.err) return { say: r.err };
      var it = convOf(r.p); if (!it) return { say: 'You don’t have a chat with ' + r.p.name + ' yet.' };
      var id = it.conversation.id, pins = []; try { pins = JSON.parse(lsGet('vn40_pins', '[]')); } catch (e) {}
      var before = pins.slice(); pins = pins.filter(function (x) { return x !== id; }); if (!p.off) pins.unshift(id);
      lsSet('vn40_pins', JSON.stringify(pins)); try { loadConversations(); } catch (e) {}
      return { say: (p.off ? 'Unpinned ' : 'Pinned ') + r.p.name + '.', undo: function () { lsSet('vn40_pins', JSON.stringify(before)); try { loadConversations(); } catch (e) {} } };
    }
  });
  /* mute / unmute */
  addSkill({
    id: 'mute', match: function (t) { var m = /^(un)?mute\s+(?:notifications\s+(?:from|for)\s+)?(?:my\s+)?(?:(?:the\s+)?chat\s+(?:with\s+)?)?(.+?)(?:\s+chat)?$/i.exec(t); if (!m || /^(?:notifications?|sounds?|everything|the app|app|mic|microphone|all)$/i.test(m[2])) return null; return { off: !!m[1], who: m[2] }; },
    ai: 'mute: {"skill":"mute","who":"<contact>","off":true|false}  (off=true means unmute)', fromArgs: function (a) { return a && a.who ? { who: a.who, off: !!a.off } : null; },
    run: async function (p) {
      var r = await one(p.who); if (r.err) return { say: r.err };
      var it = convOf(r.p); if (!it) return { say: 'You don’t have a chat with ' + r.p.name + ' yet.' };
      var id = it.conversation.id, muted = false; try { muted = isConversationMuted(id); } catch (e) {}
      if (muted === !p.off) return { say: r.p.name + ' is already ' + (p.off ? 'unmuted' : 'muted') + '.' };
      try { toggleMuteConversation(id); } catch (e) { return { say: 'I couldn’t change that.' }; }
      return { say: (p.off ? 'Unmuted ' : 'Muted ') + r.p.name + '.', undo: function () { try { toggleMuteConversation(id); } catch (e) {} } };
    }
  });
  /* archive */
  addSkill({
    id: 'archive', match: function (t) { var m = /^(un)?archive\s+(?:my\s+)?(?:(?:the\s+)?chat\s+(?:with\s+)?)?(.+?)(?:\s+chat)?$/i.exec(t); return m ? { off: !!m[1], who: m[2] } : null; },
    ai: 'archive: {"skill":"archive","who":"<contact>","off":true|false}', fromArgs: function (a) { return a && a.who ? { who: a.who, off: !!a.off } : null; },
    run: async function (p) {
      var r = await one(p.who); if (r.err) return { say: r.err };
      var it = convOf(r.p); if (!it) return { say: 'You don’t have a chat with ' + r.p.name + ' yet.' };
      var U = window.VNUpgrade; if (!U || !U.archiveChat) return { say: 'Archiving isn’t available right now.' };
      var id = it.conversation.id; if (p.off) await U.unarchiveChat(id); else await U.archiveChat(id);
      return { say: (p.off ? 'Unarchived ' : 'Archived ') + r.p.name + '.', undo: function () { return p.off ? U.archiveChat(id) : U.unarchiveChat(id); } };
    }
  });
  /* mark read */
  addSkill({
    id: 'read', match: function (t) { var m = /^mark\s+(?:all(?:\s+my)?(?:\s+(?:chats?|messages?|conversations?))?|everything)\s+(?:as\s+)?read$/i.exec(t) || /^(?:clear|read)\s+all\s+(?:my\s+)?(?:unread|notifications?|chats?)$/i.exec(t); return m ? { all: true } : null; },
    run: async function () {
      var items = []; try { items = lastLoadedConversationItems || []; } catch (e) {}
      var un = items.filter(function (it) { try { return isConversationUnread(it); } catch (e) { return false; } });
      if (!un.length) return { say: 'You have no unread chats.' };
      un.forEach(function (it) { try { markConversationRead(it.conversation.id); } catch (e) {} });
      try { loadConversations(); } catch (e) {}
      return { say: 'Marked ' + un.length + ' chat' + (un.length === 1 ? '' : 's') + ' as read.' };
    }
  });
  /* sort */
  addSkill({
    id: 'sort', match: function (t) {
      var m = /^(?:sort|order|arrange|organi[sz]e|rearrange)\s+(?:my\s+)?(?:chats?|conversations?|messages?|list|contacts?)?\s*(?:by|with|so|:)?\s*(.*)$/i.exec(t); if (!m) return null;
      var w = (m[1] || '').toLowerCase(), mode = /unread|new/.test(w) ? 'unread' : /online|active|available/.test(w) ? 'online' : /name|alpha|a\s*(?:to|-)\s*z|abc/.test(w) ? 'name' : /old/.test(w) ? 'oldest' : /recent|latest|time|date|default|normal|newest|last/.test(w) ? 'recent' : null;
      return mode ? { mode: mode } : (w ? null : { mode: 'recent' });
    },
    ai: 'sort: {"skill":"sort","mode":"recent|unread|online|name|oldest"}', fromArgs: function (a) { return a && a.mode ? { mode: a.mode } : null; },
    run: async function (p) { var before = lsGet('vn41_sort', 'recent'); goChats(); setSort(p.mode); return { say: 'Chats are now sorted: ' + (SORTS.filter(function (s) { return s[0] === p.mode; })[0] || [0, p.mode])[1].toLowerCase() + '.', undo: function () { setSort(before); } }; }
  });
  /* filter */
  addSkill({
    id: 'filter', match: function (t) { var m = /^(?:show|filter|display|only show|list)\s+(?:me\s+)?(?:only\s+)?(?:my\s+)?(unread|online|all|everything)\s*(?:chats?|conversations?|messages?|people|contacts?)?$/i.exec(t); return m ? { f: /^(?:all|everything)$/i.test(m[1]) ? 'all' : m[1].toLowerCase() } : null; },
    ai: 'filter: {"skill":"filter","f":"all|unread|online"}', fromArgs: function (a) { return a && a.f ? { f: a.f } : null; },
    run: async function (p) { goChats(); var b = q('#vn39Chips [data-f="' + p.f + '"]'); if (!b) return { say: 'The chat filters are turned off in Settings.' }; b.click(); return { say: p.f === 'all' ? 'Showing all chats.' : 'Showing only ' + p.f + ' chats.' }; }
  });
  /* search chats */
  addSkill({
    id: 'search', match: function (t) { var m = /^(?:search|find|look)\s+(?:for\s+)?(?:(?:in\s+)?(?:my\s+)?(?:chats?|conversations?|messages?)\s+(?:for\s+)?)?(.+)$/i.exec(t); if (!m || /^(?:the|a|an|how|what|why|who|when|where)\b/i.test(m[1])) return null; if (!/\b(?:chats?|conversations?|messages?)\b/i.test(t) && !/^search\b/i.test(t)) return null; return { text: m[1].replace(/^(?:for\s+)/i, '') }; },
    run: async function (p) { goChats(); var s = $('chatSearch'); if (!s) return { say: 'I couldn’t find the search box.' }; s.value = p.text; s.dispatchEvent(new Event('input', { bubbles: true })); return { say: 'Searching your chats for “' + p.text + '”.', undo: function () { s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })); } }; }
  });
  /* unread digest */
  addSkill({
    id: 'unread', match: function (t) { return /^(?:what(?:'s| is| are)?\s+)?(?:(?:my|the)\s+)?(?:unread|new)\s+(?:messages?|chats?|conversations?)|^(?:do i have|have i got|any)\s+(?:any\s+)?(?:new|unread)\s+(?:messages?|chats?)|^who (?:messaged|texted|wrote to) me|^read (?:my )?(?:unread |new )?messages$/i.test(t) ? {} : null; },
    run: async function () {
      var items = []; try { items = lastLoadedConversationItems || []; } catch (e) {}
      var un = items.filter(function (it) { try { return isConversationUnread(it); } catch (e) { return false; } });
      if (!un.length) return { say: 'You’re all caught up. No unread chats.' };
      var nm = function (it) { return (it.other && (it.other.display_name || it.other.username)) || it.conversation.name || 'Chat'; };
      var lines = un.slice(0, 5).map(function (it) { var c = it.lastMessage && it.lastMessage.content ? String(it.lastMessage.content).replace(/\s+/g, ' ').slice(0, 70) : 'Attachment'; return nm(it) + ': ' + c; });
      return { say: 'You have ' + un.length + ' unread chat' + (un.length === 1 ? '' : 's') + '. ' + lines.join('. ') + '.', md: 'You have **' + un.length + '** unread chat' + (un.length === 1 ? '' : 's') + ':\n\n' + lines.map(function (l) { return '- ' + l; }).join('\n') };
    }
  });
  /* summarise a chat */
  addSkill({
    id: 'summarize', match: function (t) { var m = /^(?:summari[sz]e|recap|sum up)\s+(?:my\s+)?(?:(?:the\s+)?(?:chat|conversation)\s+(?:with\s+)?)?(.+?)(?:\s+(?:chat|conversation))?$/i.exec(t) || /^what(?:'s| is| has| have)?\s+(.+?)\s+(?:said|saying|messaged|texted|sent(?: me)?)(?:\s+(?:lately|recently|today))?$/i.exec(t); return m && !/^(?:this|it|that|the (?:text|article|page))$/i.test(m[1]) ? { who: m[1] } : null; },
    ai: 'summarize: {"skill":"summarize","who":"<contact>"}', fromArgs: function (a) { return a && a.who ? { who: a.who } : null; },
    run: async function (p) {
      var r = await one(p.who); if (r.err) return { say: r.err };
      var it = convOf(r.p); if (!it) return { say: 'You don’t have a chat with ' + r.p.name + ' yet.' };
      var c = window.supabaseClient || (typeof supabaseClient !== 'undefined' ? supabaseClient : null); if (!c || typeof window.callAI !== 'function' && typeof callAI !== 'function') return { say: 'I can’t read that chat right now.' };
      var res = await c.from('messages').select('sender_id,content,created_at,is_deleted').eq('conversation_id', it.conversation.id).order('created_at', { ascending: false }).limit(40);
      var rows = ((res && res.data) || []).filter(function (m) { return m.content && !m.is_deleted; }).reverse();
      if (!rows.length) return { say: 'There are no text messages to summarise with ' + r.p.name + '.' };
      var my = me() && me().id, tx = rows.map(function (m) { return (m.sender_id === my ? 'Me' : r.p.name) + ': ' + String(m.content).slice(0, 300); }).join('\n').slice(0, 6000);
      var out = await (window.callAI || callAI)('Summarise this chat conversation in 2 to 4 short sentences. Mention any plans, questions or things that need a reply. Write in plain text, no markdown.\n\n' + tx);
      out = String(out || '').trim(); return { say: out || 'I couldn’t summarise it.', md: out ? '**Chat with ' + r.p.name + '**\n\n' + out : null };
    }
  });
  /* customise the face */
  var FACE_WORDS = { acc: { crown: 'crown', halo: 'halo', glasses: 'glasses', bow: 'bow', headphones: 'headphones', bunny: 'bunny', 'cat ears': 'cat', cat: 'cat', ears: 'cat', 'no accessory': 'none', flower: 'flower', antenna: 'antenna', star: 'star' }, theme: { aurora: 1, sunset: 1, mint: 1, candy: 1, pink: 'candy', ocean: 1, blue: 'ocean', latte: 1, brown: 'latte', night: 1, dark: 'night', green: 'mint', purple: 'aurora', orange: 'sunset', opal: 1, galaxy: 1, lemon: 1, rose: 1, yellow: 'lemon', red: 'rose' }, eyes: { round: 1, sparkle: 1, sparkly: 'sparkle', happy: 1, sleepy: 1, heart: 1, hearts: 'heart', wink: 1 }, mouth: { smile: 1, grin: 1, kitty: 'cat', tiny: 1, tongue: 1 } };
  addSkill({
    id: 'face', match: function (t) {
      var low = t.toLowerCase(); var ren = /^(?:rename (?:yourself|you)|change your name|call yourself|your name is|from now on (?:you(?:'| a)re|your name is)(?: called)?)\s*(?:to|as)?\s+(.+)$/i.exec(t);
      if (ren) return { name: ren[1].replace(/["“”.]/g, '').trim().slice(0, 14) };
      if (/^(?:customi[sz]e|edit|change|style|open)\s+(?:your|the|jarvis'?s?)\s+(?:face|look|avatar)$/.test(low)) return { open: true };
      if (!/\b(?:your|yourself|you)\b/.test(low) || !/^(?:make|change|put|give|wear|use|turn|set|add|remove|take|look|be)\b/.test(low)) return null;
      var patch = {}, k;
      if (/\b(?:no|remove|take off|without)\b.*\b(?:accessor|crown|halo|glasses|bow|headphones|ears|bunny)/.test(low)) patch.acc = 'none';
      else for (k in FACE_WORDS.acc) if (low.indexOf(k) >= 0) { patch.acc = FACE_WORDS.acc[k]; break; }
      for (k in FACE_WORDS.theme) if (new RegExp('\\b' + k + '\\b').test(low)) { patch.theme = FACE_WORDS.theme[k] === 1 ? k : FACE_WORDS.theme[k]; break; }
      for (k in FACE_WORDS.eyes) if (new RegExp('\\b' + k + '\\b').test(low)) { patch.eyes = FACE_WORDS.eyes[k] === 1 ? k : FACE_WORDS.eyes[k]; break; }
      for (k in FACE_WORDS.mouth) if (new RegExp('\\b' + k + '\\b').test(low)) { patch.mouth = FACE_WORDS.mouth[k] === 1 ? k : FACE_WORDS.mouth[k]; break; }
      if (/\b(?:blush|cheeks)\b/.test(low)) patch.blush = !/\b(?:no|remove|without|off|hide)\b/.test(low);
      return Object.keys(patch).length ? { patch: patch } : null;
    },
    run: async function (p) {
      if (!window.VNFace) return { say: 'The face editor isn’t loaded yet.' };
      if (p.open) { setTimeout(function () { window.VNFace.openEditor(); }, 200); return { say: 'Opening the face editor.' }; }
      var before = window.VNFace.get();
      if (p.name) { if (!p.name) return { say: 'What should my name be?' }; window.VNFace.set({ name: p.name }); return { say: 'Okay, call me ' + p.name + ' from now on.', undo: function () { window.VNFace.set({ name: before.name }); } }; }
      window.VNFace.set(p.patch); return { say: 'Done. How do I look?', undo: function () { window.VNFace.set(before); } };
    }
  });
  /* face on / off */
  addSkill({
    id: 'faceVis', match: function (t) { var m = /^(hide|show|remove|bring back)\s+(?:your|the|jarvis'?s?)?\s*(?:floating\s+)?(?:face|bubble|avatar)$/i.exec(t); return m ? { on: /show|bring/i.test(m[1]) } : null; },
    run: async function (p) { var was = lsGet('vnj_face', '1'); lsSet('vnj_face', p.on ? '1' : '0'); document.dispatchEvent(new CustomEvent('vnj:settings')); return { say: p.on ? 'My face is back.' : 'I’ve hidden my floating face.', undo: function () { lsSet('vnj_face', was); document.dispatchEvent(new CustomEvent('vnj:settings')); } }; }
  });
  /* open things */
  var OPEN = [
    [/^(?:open|show|go to|start|launch)\s+(?:the\s+|my\s+)?(?:music|music player|songs|playlist)$/i, 'Opening the music player.', function () { window.VNMusicUI && VNMusicUI.open(); }],
    [/^(?:add|post|create|make|share|open)\s+(?:a\s+|my\s+|the\s+)?(?:new\s+)?(?:story|status)(?:\s+composer)?$/i, 'Opening the story composer.', function () { var b = q('.nav-item[data-tab="peoplePage"]'); b && b.click(); setTimeout(function () { window.VNStories && VNStories.compose(); }, 250); }],
    [/^(?:edit|open|show|change)\s+(?:my\s+)?profile(?:\s+(?:settings|options|page))?$/i, 'Opening your profile settings.', function () { window.VNSettings && VNSettings.open('account'); }],
    [/^(?:start|open|begin)\s+(?:a\s+)?(?:listen|watch)(?:ing)?\s+together$/i, 'Opening Together.', function () { var b = q('.nav-item[data-tab="peoplePage"]'); b && b.click(); setTimeout(function () { var s = q('.vn-seg[data-pane="peoplePaneCalls"]'); s && s.click(); }, 250); }]
  ];
  OPEN.forEach(function (o, i) { addSkill({ id: 'open' + i, match: function (t) { return o[0].test(t) ? {} : null; }, run: async function () { setTimeout(o[2], 150); return { say: o[1], closeLive: true }; } }); });
  /* wallpaper */
  addSkill({
    id: 'wallpaper', match: function (t) { var m = /^(?:set|change|use|make|switch)\s+(?:my\s+)?(?:default\s+)?(?:chat\s+)?(?:wallpaper|background)\s+(?:to|as)?\s*(.+)$/i.exec(t); return m ? { name: m[1] } : null; },
    run: async function (p) {
      var WP = null; try { WP = WALLPAPER_PRESETS; } catch (e) {} if (!WP) return { say: 'Wallpapers aren’t available.' };
      var w = p.name.toLowerCase().replace(/\b(?:wallpaper|please)\b/g, '').trim(); var hit = WP.filter(function (x) { return x.name.toLowerCase() === w; })[0] || WP.filter(function (x) { return w.indexOf(x.name.toLowerCase()) >= 0 || x.name.toLowerCase().indexOf(w) >= 0; })[0];
      if (!hit) return { say: 'I don’t have a wallpaper called ' + p.name + '. Try ' + WP.slice(1, 6).map(function (x) { return x.name; }).join(', ') + '.' };
      var prev = lsGet('vnm_chat_wallpaper_default'); if (hit.name === 'None') try { localStorage.removeItem('vnm_chat_wallpaper_default'); } catch (e) {} else lsSet('vnm_chat_wallpaper_default', hit.name);
      return { say: 'Default chat wallpaper is now ' + hit.name + '.', undo: function () { if (prev) lsSet('vnm_chat_wallpaper_default', prev); else try { localStorage.removeItem('vnm_chat_wallpaper_default'); } catch (e) {} } };
    }
  });
  /* message colours */
  addSkill({
    id: 'bubble', match: function (t) { var m = /^(?:set|change|make|use|switch|turn)\s+(?:my\s+)?(?:(?:message|chat|text)\s+)?(?:bubbles?|messages?|message box|chat colou?r|message colou?r)\s*(?:colou?r\s*)?(?:to|as|into)?\s*(.*)$/i.exec(t); if (!m) return null; var w = m[1].toLowerCase().replace(/\b(?:colou?r|please)\b/g, '').trim(); if (/^(?:default|normal|reset|original)$/.test(w) || !w) return { reset: true }; return { name: w, theirs: /\b(?:their|other|received|incoming)\b/.test(t) }; },
    run: async function (p) {
      var V = window.VN42; if (!V) return { say: 'Colours aren’t available yet.' };
      var before = { m: lsGet('vn42_mine'), t: lsGet('vn42_theirs') };
      var undo = function () { if (before.m) lsSet('vn42_mine', before.m); else try { localStorage.removeItem('vn42_mine'); } catch (e) {} if (before.t) lsSet('vn42_theirs', before.t); else try { localStorage.removeItem('vn42_theirs'); } catch (e) {} V.applyBubbles(); };
      if (p.reset) { V.setMine(null); V.setTheirs(null); return { say: 'Message colours are back to default.', undo: undo }; }
      var nm = p.name.replace(/^(?:to\s+)/, '');
      var alias = { purple: 'Violet', pink: 'Rose', red: 'Rose', orange: 'Sunset', yellow: 'Gold', grey: 'Slate', gray: 'Slate', dark: 'Black', light: 'White', cyan: 'Sky' };
      var key = alias[nm] || nm.charAt(0).toUpperCase() + nm.slice(1);
      var m = V.byName(key, V.MINE), th = V.byName(key, V.THEIRS);
      if (p.theirs && th) { V.setTheirs(th[1]); return { say: 'Their messages are now ' + th[0] + '.', undo: undo }; }
      if (m) { V.setMine(m[1], m[2]); return { say: 'Your messages are now ' + m[0] + '.', undo: undo }; }
      if (/^#[0-9a-f]{6}$/i.test(nm)) { V.setMine(nm); return { say: 'Your message colour is set.', undo: undo }; }
      return { say: 'I know ' + V.MINE.map(function (x) { return x[0]; }).join(', ') + '. Which one?' };
    }
  });
  /* notifications */
  addSkill({
    id: 'notif', match: function (t) { return /^(?:turn on|enable|allow|fix|set up|check|test)\s+(?:my\s+)?(?:push\s+)?notifications?$/i.test(t) ? { test: /test|check/i.test(t) } : null; },
    run: async function (p) {
      if (!('Notification' in window)) return { say: 'This browser doesn’t support notifications.' };
      if (Notification.permission === 'denied') return { say: 'Notifications are blocked for this site. Allow them in your browser or phone settings, then ask me again.' };
      if (Notification.permission !== 'granted') { var r = await Notification.requestPermission(); if (r !== 'granted') return { say: 'Notifications weren’t allowed.' }; }
      try { if (window.VN41N) await VN41N.heal(true); else if (typeof ensurePushSubscriptionHealthy === 'function') await ensurePushSubscriptionHealthy(); } catch (e) {}
      return { say: 'Notifications are on and registered on this device.' };
    }
  });
  /* log out (always asks) */
  addSkill({
    id: 'logout', match: function (t) { return /^(?:log ?out|sign ?out|log me out|sign me out)$/i.test(t) ? {} : null; },
    run: async function () { return { say: 'Log out of VNmessenger?', confirm: { label: 'Log out', yes: async function () { var b = $('logoutBtn'); if (b) { setTimeout(function () { b.click(); }, 150); return { say: 'Logging you out.', closeLive: true }; } return { say: 'I couldn’t find the log out button.' }; } } }; }
  });
  /* new AI chat / clear */
  addSkill({
    id: 'newchat', match: function (t) { return /^(?:start a |open a |begin a )?(?:new|fresh)\s+(?:ai\s+)?(?:chat|conversation)$|^(?:clear|reset)\s+(?:this\s+)?(?:ai\s+)?(?:chat|conversation)$/i.test(t) && !/with\b/i.test(t) ? {} : null; },
    run: async function () { var b = $('aiNewChatBtn'); if (b) b.click(); return { say: 'Started a fresh chat.' }; }
  });

  /* ---- a short list of "what can you do" ---- */
  addSkill({
    id: 'help', match: function (t) { return /^(?:\/help|help|what can you do|what all can you do|what are your (?:skills|commands|features)|how can you help(?: me)?)\??$/i.test(t) ? {} : null; },
    run: async function () {
      var md = 'Here is what I can do. Just say it:\n\n- **Messages**: “Tell Ravi I’ll be late”, “Schedule a message to Mom tomorrow at 9”\n- **Calls**: “Call Priya”, “Video call Arjun”\n- **Chats**: “Pin Ravi”, “Mute Sam”, “Archive Meera”, “Mark all as read”, “Show unread chats”\n- **Sort**: “Sort chats by unread / name / online / recent”\n- **Catch up**: “What’s unread?”, “Summarise my chat with Ravi”\n- **Settings**: “Turn on dark mode”, “Set text size to 120%”, “Hide my last seen”\n- **Screens**: “Add a story”, “Open music”, “Edit my profile”\n- **Me**: “Put a crown on yourself”, “Change your colour to pink”, “Call yourself Nova”';
      return { say: 'I can send and schedule messages, make calls, pin, mute and archive chats, sort and filter your list, summarise chats, change settings, open screens, and change how I look. Just ask.', md: md };
    }
  });

  /* ---------------------------------------------------------
     LLM planner fallback (only for command-looking text that no pattern caught)
  --------------------------------------------------------- */
  var COMMANDY = /^(?:(?:hey|hi|ok|okay|please|pls|jarvis|can you|could you|would you|i want to|i need to|i'd like to|go ahead and|and|also)[\s,]+)*(?:send|tell|text|message|msg|dm|ping|remind|schedule|let|ask|write|drop|shoot|wish|call|ring|video|pin|unpin|mute|unmute|archive|unarchive|sort|show|filter|summari[sz]e|recap|put|move|organi[sz]e|arrange|make|open|turn|set|change|hide|add|edit|cancel|list|what'?s|whats|mark|clear|enable|disable|switch|go|start|stop|forward|reply|delete|block|unblock|share|read|find|search)\b/i;
  var CMDISH = /^(?:please\s+|can you\s+|could you\s+|would you\s+)?(?:call|ring|pin|unpin|mute|unmute|archive|unarchive|sort|show|filter|summari[sz]e|recap|put|move|organi[sz]e|arrange|make)\b/i;
  async function planWithAI(text) {
    if (typeof window.callAI !== 'function' && typeof callAI !== 'function') return null;
    var cat = skills.filter(function (s) { return s.ai; }).map(function (s) { return '- ' + s.ai; }).join('\n');
    var prompt = 'You map a chat-app request to ONE skill. Reply with ONLY compact JSON, no markdown. Use {"skill":"none"} if it is a normal question or not one of these skills.\nSkills:\n' + cat + '\nRequest: """' + String(text).slice(0, 300).replace(/"""/g, '"') + '"""';
    var out; try { out = await (window.callAI || callAI)(prompt); } catch (e) { return null; }
    var s = String(out || '').replace(/```json|```/g, ''), i = s.indexOf('{'), j = s.lastIndexOf('}'); if (i < 0 || j <= i) return null;
    var o; try { o = JSON.parse(s.slice(i, j + 1)); } catch (e) { return null; }
    var sk = skills.filter(function (x) { return x.id === o.skill && x.fromArgs; })[0]; if (!sk) return null;
    var p = sk.fromArgs(o); return p ? { skill: sk, params: p } : null;
  }

  /* ---------------------------------------------------------
     public runner
  --------------------------------------------------------- */
  async function interpret(text, allowAI) {
    var t = clean(text); if (!t || t.length > 300) return null;
    for (var i = 0; i < skills.length; i++) {
      var s = skills[i], p = null; try { p = s.match ? s.match(t) : null; } catch (e) { p = null; }
      if (p) return { skill: s, params: p };
    }
    if (allowAI && CMDISH.test(t)) return await planWithAI(t);
    return null;
  }
  async function exec(cmd) {
    try { return await cmd.skill.run(cmd.params) || { say: 'Done.' }; } catch (e) { console.warn('[VN41 skill]', e); return { say: 'Sorry, that didn’t work.' }; }
  }
  /* text chat: returns true when handled */
  async function tryChat(text) {
    var a = A(); if (!a || !a.post) return false;
    var cmd = await interpret(text, true); if (!cmd) return false;
    var res = await exec(cmd);
    if (res.confirm) {
      return a.post(text, res.say, null, function (host) {
        var card = document.createElement('div'); card.className = 'vn14-card';
        var msg = document.createElement('div'); msg.className = 'vn14-card-to'; msg.textContent = res.say;
        var row = document.createElement('div'); row.className = 'vn14-card-row';
        var no = document.createElement('button'); no.type = 'button'; no.className = 'vn14-card-no'; no.textContent = 'Cancel';
        var go = document.createElement('button'); go.type = 'button'; go.className = 'vn14-card-go'; go.textContent = res.confirm.label || 'Confirm';
        var done = false;
        no.onclick = function () { if (done) return; done = true; card.textContent = 'Cancelled.'; card.className = 'vn14-card vn14-card-done'; };
        go.onclick = async function () { if (done) return; done = true; go.disabled = no.disabled = true; var r2 = await res.confirm.yes(); card.textContent = r2.say || 'Done.'; card.className = 'vn14-card vn14-card-done'; };
        row.append(no, go); card.append(msg, row); host.appendChild(card);
      });
    }
    return a.post(text, res.md || res.say, res.undo ? [res.undo] : null);
  }
  /* live voice: {handled, say, confirm?, closeLive?} */
  async function runVoice(text) {
    var cmd = await interpret(text, true); if (!cmd) return { handled: false };
    var res = await exec(cmd); res.handled = true; return res;
  }

  function boot() {
    buildHeader(); mountAiRow(); mountSort(); wireAiRowMenu(); applyName();
    document.addEventListener('vnface-change', function () { applyName(); syncAiRow(); });
    document.addEventListener('vn:lazy-ready', function () { buildHeader(); mountAiRow(); mountSort(); });
    VN.when(function () { buildHeader(); var a = mountAiRow(), b = mountSort(); wireAiRowMenu(); return !!(a && b && $('aiPage') && q('.vn41-av')); }, function () {}, { max: 24000 });
    document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-tab="aiPage"], .vn40-ai-row')) document.querySelectorAll('.vnj-bubble, .vnj-face').forEach(function (n) { if (n.classList.contains('vnj-bubble')) n.remove(); }); }, true);
    var s = $('chatSearch'); if (s) s.addEventListener('input', function () { setTimeout(applySearchFilter, 30); });
    document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#vn39Chips [data-f]')) setTimeout(applySearchFilter, 30); }, true);
    /* keep Jarvis's row preview/time fresh after every AI exchange */
    var hookSave = function () { if (typeof window.saveAiChatsToStorage === 'function' && !window.saveAiChatsToStorage.__v41) { var o = window.saveAiChatsToStorage; var w = function () { var r = o.apply(this, arguments); setTimeout(syncAiRow, 30); return r; }; w.__v41 = true; window.saveAiChatsToStorage = w; } };
    hookSave(); setTimeout(hookSave, 1500);
    /* wrap the AI composer so skills run before the normal handlers */
    var hookSend = function () {
      if (typeof window.sendAiMessage !== 'function') return false; if (window.sendAiMessage.__v41) return true;
      var orig = window.sendAiMessage;
      var w = async function () {
        try {
          var input = $('aiInput'), text = input ? input.value.trim() : '';
          var busy = typeof aiBusy !== 'undefined' && aiBusy, img = typeof aiPendingImage !== 'undefined' && aiPendingImage;
          /* v44: casual messages skip every command layer and go straight to the streaming chat */
          if (text && !busy && !img && !COMMANDY.test(text) && !/schedul|remind|unread|\b(?:chat|chats)\b.*\b(?:with|from)\b/i.test(text) && typeof window.__vnAiBase === 'function') return window.__vnAiBase();
          if (text && !busy && !img && (await tryChat(text))) return;
        } catch (e) { console.warn('[VN41] chat hook', e); }
        return orig.apply(this, arguments);
      };
      w.__v41 = true; if (orig.__vnj) w.__vnj = true; if (orig.__vn14) w.__vn14 = true; window.sendAiMessage = w; return true;
    };
    VN.when(hookSend, function () {}, { max: 20000 });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();

  window.VN41 = { version: 41, skills: skills, interpret: interpret, tryChat: tryChat, runVoice: runVoice, setSort: setSort, sorts: SORTS, popMenu: popMenu, syncAiRow: syncAiRow, ico: ico };
  window.VNJarvisX = window.VN41;
})();
