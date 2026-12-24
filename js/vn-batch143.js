/* vn-batch143.js — v143 part 1: shared helpers (window.VN143), Social hub, Verified badges, Requests tray, Broadcast channels (+ creator dashboard), Interest rooms.
   Needs supabase/migrations/047_v143_social_pack.sql. Until it is applied each feature says "needs update 047" instead of failing. */
(function () {
  "use strict";
  var W = window, D = document, X = (W.VN135X = W.VN135X || {});
  if (W.VN143) return;
  function pref(k, d) { try { var v = W.VNX && W.VNX.get(k); return v === undefined || v === null ? d : v; } catch (e) { return d; } }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; }
  function jget(k, d) { try { var v = JSON.parse(ls(k)); return v == null ? d : v; } catch (e) { return d; } }
  function jset(k, v) { ls(k, JSON.stringify(v)); }
  function toast(m) { try { if (typeof showToast === "function") showToast(m); } catch (e) {} }
  function el(t, c, h) { var e = D.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function on(v) { return v === true || v === "on"; }
  function sb() { try { return typeof supabaseClient !== "undefined" ? supabaseClient : W.supabaseClient || null; } catch (e) { return null; } }
  function me() { try { return typeof currentProfile !== "undefined" ? currentProfile : null; } catch (e) { return null; } }
  function conv() { try { return typeof currentConversation !== "undefined" ? currentConversation : null; } catch (e) { return null; } }
  function other() { try { return typeof currentOtherUser !== "undefined" ? currentOtherUser : null; } catch (e) { return null; } }
  function when(ts) { return new Date(ts).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
  function ago(ts) { var s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000); if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + " min ago"; if (s < 86400) return Math.floor(s / 3600) + " h ago"; return Math.floor(s / 86400) + " d ago"; }
  function initials(n) { return (String(n || "?").match(/[A-Za-z0-9À-￿]/g) || ["?"]).slice(0, 2).join("").toUpperCase(); }
  function avatar(p) { return '<div class="vn143-av">' + (p && p.avatar_url && /^https:/.test(p.avatar_url) ? '<img alt="" loading="lazy" src="' + esc(p.avatar_url) + '">' : esc(initials(p && (p.display_name || p.username)))) + "</div>"; }

  /* ---------- database calls: a missing function means migration 047 is not applied yet ---------- */
  async function rpc(fn, args) {
    var c = sb(); if (!c) throw new Error("Sign in first");
    var r = await c.rpc(fn, args || {});
    if (r.error) {
      var m = String(r.error.message || "");
      if (r.error.code === "PGRST202" || r.error.code === "42883" || /could not find the function|schema cache/i.test(m)) { var e = new Error("needs update 047"); e.notSetUp = true; throw e; }
      throw r.error;
    }
    return r.data;
  }
  function fail(e) { toast(e && e.notSetUp ? "Not set up yet: run supabase/migrations/047_v143_social_pack.sql once" : String((e && e.message) || "Something went wrong").slice(0, 140)); }
  function guard(fn) { return function () { try { var p = fn.apply(this, arguments); if (p && p.catch) p.catch(fail); } catch (e) { fail(e); } }; }

  /* ---------- UI ---------- */
  function sheet(id, inner) {
    var o = D.getElementById(id); if (o) o.remove();
    var b = el("div", "vn139-back"); b.id = id; b.innerHTML = '<div class="vn139-box" role="dialog" aria-modal="true">' + inner + "</div>";
    b.addEventListener("click", function (e) { if (e.target === b || (e.target.closest && e.target.closest("[data-close]"))) b.remove(); });
    D.body.appendChild(b); return b;
  }
  /* a sheet whose body can be re-drawn: p.set(html); p.on(fn(action, node, event)); p.close() */
  /* one shared 250 ms ticker for every v143 timer (keeps the app's setInterval budget flat) */
  var TK = { n: 0, m: {}, h: 0 };
  function every(fn, ms) { var id = ++TK.n; TK.m[id] = { f: fn, ms: ms, due: Date.now() + ms }; if (!TK.h) TK.h = setInterval(function () { var t = Date.now(); Object.keys(TK.m).forEach(function (k) { var e = TK.m[k]; if (e && t >= e.due) { e.due = t + e.ms; try { e.f(); } catch (er) {} } }); }, 250); return id; }
  function unevery(id) { delete TK.m[id]; }
  function panel(id, title, backFn) {
    var b = sheet(id, '<div class="vn143-head">' + (backFn ? '<button type="button" data-a="__back" aria-label="Back">‹</button>' : "") + "<h3>" + esc(title) + '</h3><button type="button" data-close="1" aria-label="Close">✕</button></div><div class="vn143-body"></div>');
    var body = b.querySelector(".vn143-body"), handler = null, p = {
      el: b, body: body, close: function () { try { if (p.onclose) p.onclose(); } catch (e) {} b.remove(); },
      set: function (h) { body.innerHTML = h; }, on: function (f) { handler = f; }, alive: function () { return D.body.contains(b); }
    };
    b.addEventListener("click", function (e) {
      if (e.target === b || (e.target.closest && e.target.closest("[data-close]"))) { try { if (p.onclose) p.onclose(); } catch (er) {} return; }
      var a = e.target.closest && e.target.closest("[data-a]"); if (!a || !b.contains(a)) return;
      if (a.dataset.a === "__back") { p.close(); if (backFn) backFn(); return; }
      if (handler) { try { var r = handler(a.dataset.a, a, e); if (r && r.catch) r.catch(fail); } catch (er) { fail(er); } }
    });
    return p;
  }
  function rows(list) {
    if (!list.length) return '<ul class="vn143-list"><li><div class="vn143-tx"><span>Nothing here yet</span></div></li></ul>';
    return '<ul class="vn143-list">' + list.map(function (r) {
      return "<li" + (r.a ? ' data-a="' + r.a + '"' : "") + (r.id ? ' data-id="' + esc(r.id) + '"' : "") + ">" + (r.av || "") + '<div class="vn143-tx"><b>' + (r.t || "") + "</b>" + (r.s ? "<span>" + r.s + "</span>" : "") + "</div>" + (r.end ? '<div class="vn143-end">' + r.end + "</div>" : "") + "</li>";
    }).join("") + "</ul>";
  }
  function btn(a, label, cls, id) { return '<button type="button" class="vn143-btn ' + (cls || "") + '" data-a="' + a + '"' + (id ? ' data-id="' + esc(id) + '"' : "") + ">" + label + "</button>"; }
  async function ask(q, def) { var v = (await W.vnPrompt(q, def || "")); return v == null ? null : String(v).trim(); }

  /* ---------- people ---------- */
  var FR = { at: 0, list: [] };
  async function friends(force) {
    if (!force && Date.now() - FR.at < 120000 && FR.list.length) return FR.list;
    var c = sb(), m = me(); if (!c || !m) return [];
    var r = await c.from("contacts").select("contact_user_id").eq("user_id", m.id), ids = (r.data || []).map(function (x) { return x.contact_user_id; }).filter(Boolean);
    if (!ids.length) { FR = { at: Date.now(), list: [] }; return []; }
    var p = await c.from("profiles").select("id,username,display_name,avatar_url").in("id", ids.slice(0, 400));
    FR = { at: Date.now(), list: (p.data || []).sort(function (a, b) { return String(a.display_name || a.username).localeCompare(String(b.display_name || b.username)); }) };
    return FR.list;
  }
  async function pickFriend(title, filterFn) {
    var list = await friends(); if (filterFn) list = list.filter(filterFn);
    return new Promise(function (res) {
      var p = panel("vn143Pick", title);
      p.set('<input class="vn143-in" placeholder="Search friends" data-q="1"><div class="vn143-pl"></div>');
      var q = p.body.querySelector("[data-q]"), box = p.body.querySelector(".vn143-pl");
      function draw() { var t = q.value.toLowerCase(); box.innerHTML = rows(list.filter(function (f) { return !t || String(f.display_name || f.username).toLowerCase().indexOf(t) > -1; }).slice(0, 60).map(function (f) { return { a: "pick", id: f.id, av: avatar(f), t: esc(f.display_name || f.username), s: "@" + esc(f.username) }; })); }
      q.addEventListener("input", draw); draw();
      var done = false; p.on(function (a, n) { if (a === "pick") { done = true; var f = list.filter(function (x) { return x.id === n.dataset.id; })[0]; p.close(); res(f || null); } });
      p.onclose = function () { if (!done) { done = true; res(null); } };
    });
  }
  async function openChatWith(person) {
    try { if (typeof startDirectConversation === "function") { await startDirectConversation(person); return true; } } catch (e) {}
    toast("Open the chat from the People tab"); return false;
  }

  /* ---------- hint channel: tiny realtime pings so open screens refresh at once (polling stays as the fallback) ---------- */
  var HINTS = {};
  function hintSub(topic, cb) {
    var c = sb(); if (!c || !c.channel) return function () {};
    try {
      var ch = c.channel("vn143-" + topic, { config: { broadcast: { self: false } } });
      ch.on("broadcast", { event: "p" }, function (m) { try { cb(m && m.payload); } catch (e) {} }).subscribe();
      return function () { try { c.removeChannel(ch); } catch (e) {} };
    } catch (e) { return function () {}; }
  }
  function hintSend(topic, payload) {
    var c = sb(); if (!c || !c.channel) return;
    try {
      var ch = c.channel("vn143-" + topic, { config: { broadcast: { self: false } } });
      ch.subscribe(function (st) { if (st === "SUBSCRIBED") { try { ch.send({ type: "broadcast", event: "p", payload: payload || {} }); } catch (e) {} setTimeout(function () { try { c.removeChannel(ch); } catch (e) {} }, 1500); } });
    } catch (e) {}
  }

  /* ---------- hub registry: every part adds its entries here ---------- */
  var HUB = [];
  function hubAdd(it) { HUB.push(it); }

  var K = W.VN143 = {
    version: 143, W: W, D: D, X: X, pref: pref, ls: ls, jget: jget, jset: jset, toast: toast, el: el, esc: esc, on: on, sb: sb, me: me, conv: conv, other: other, when: when, ago: ago, initials: initials, avatar: avatar,
    rpc: rpc, fail: fail, guard: guard, sheet: sheet, panel: panel, rows: rows, btn: btn, ask: ask, friends: friends, pickFriend: pickFriend, openChatWith: openChatWith, every: every, unevery: unevery, hintSub: hintSub, hintSend: hintSend, hubAdd: hubAdd, hub: HUB, chatTools: []
  };

  /* ================= Verified badges ================= */
  var VER = { map: {}, at: 0 };
  function badge(kind) {
    if (!kind || !on(pref("x_showBadges", true))) return "";
    var c = kind === "creator" ? "#F5B301" : kind === "official" ? "#7E8AA3" : "#3B82F6", label = kind === "creator" ? "Verified creator" : kind === "official" ? "Official account" : "Verified";
    return '<svg class="vn143-vb" viewBox="0 0 24 24" role="img" aria-label="' + label + '"><title>' + label + '</title><path fill="' + c + '" d="M12 1.8l2.4 1.7 2.9-.2 1 2.8 2.4 1.7-.8 2.8.8 2.8-2.4 1.7-1 2.8-2.9-.2L12 22.2l-2.4-1.7-2.9.2-1-2.8-2.4-1.7.8-2.8-.8-2.8 2.4-1.7 1-2.8 2.9.2z"/><path d="M8 12.2l2.8 2.8 5.4-5.4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  async function loadVerified(force) {
    var c = jget("vn143_ver", null);
    if (!force && c && Date.now() - c.at < 1800000) { VER = c; return VER.map; }
    try { var d = await rpc("vn143_verified_all"), m = {}; (d || []).forEach(function (r) { m[r.user_id] = r.kind; }); VER = { map: m, at: Date.now() }; jset("vn143_ver", VER); } catch (e) { if (c) VER = c; }
    return VER.map;
  }
  function kindOf(id) { return VER.map[id] || ""; }
  K.badge = badge; K.kindOf = kindOf; K.loadVerified = loadVerified;
  function decorate() {
    if (!on(pref("x_showBadges", true))) return;
    try {
      var o = other(), cv = conv(), nm = D.getElementById("chatUserName");
      if (nm && o && cv && !nm.querySelector(".vn143-vb") && kindOf(o.id)) nm.insertAdjacentHTML("beforeend", badge(kindOf(o.id)));
      var m = me(), pn = D.getElementById("profileName");
      if (pn && m && !pn.querySelector(".vn143-vb") && kindOf(m.id)) pn.insertAdjacentHTML("beforeend", badge(kindOf(m.id)));
      var items = typeof lastLoadedConversationItems !== "undefined" ? lastLoadedConversationItems : null;
      if (items && items.length) items.forEach(function (it) {
        if (!it || !it.other || !kindOf(it.other.id) || !it.conversation) return;
        var li = D.querySelector('#chatList [data-conversation="' + it.conversation.id + '"] .list-title > span'); if (li && !li.querySelector(".vn143-vb")) li.insertAdjacentHTML("beforeend", badge(kindOf(it.other.id)));
      });
    } catch (e) {}
  }
  X.verifyApply = guard(async function () {
    var m = me(); if (m && kindOf(m.id)) { toast("You already have a badge"); return; }
    var n = (await ask("Why should your account be verified? (who you are, a link to your work)", "")); if (n == null) return; if (!n) { toast("Write a short note"); return; }
    await rpc("vn143_verified_apply", { p_note: n }); toast("Request sent. The VNmessenger team will review it");
  });
  X.verifyAdmin = guard(async function () {
    var p = panel("vn143Vfy", "Verification requests"), data;
    async function draw() {
      data = await rpc("vn143_verified_requests");
      p.set('<p class="vn143-sub">Admin account only. Approve as Verified, Creator or Official.</p>' + rows((data || []).map(function (r) { return { id: r.id, t: esc(r.display_name || r.username), s: esc(r.note) + " · " + ago(r.created_at), end: btn("ok", "✓", "pri", r.user_id) + btn("cr", "★", "", r.user_id) + btn("no", "✕", "bad", r.user_id) }; })) +
        '<div class="vn139-row"><button type="button" data-a="grant">Grant by username…</button></div>');
    }
    p.on(async function (a, n) {
      if (a === "grant") { var u = (await ask("Username to verify", "")); if (!u) return; var r = await sb().from("profiles").select("id").eq("username_lower", u.replace(/^@/, "").toLowerCase()).maybeSingle(); if (!r.data) { toast("No such user"); return; } var k = (await ask("Badge: verified, creator, official or none", "verified")); if (!k) return; await rpc("vn143_verified_set", { p_user: r.data.id, p_kind: k.toLowerCase() }); toast("Saved"); loadVerified(true); return; }
      var kind = a === "ok" ? "verified" : a === "cr" ? "creator" : a === "no" ? "none" : null; if (!kind) return;
      await rpc("vn143_verified_set", { p_user: n.dataset.id, p_kind: kind }); toast("Saved"); loadVerified(true); await draw();
    });
    await draw();
  });
  hubAdd({ g: "People", k: "verify", t: "Get verified", s: "Ask for a badge next to your name", open: function () { X.verifyApply(); } });

  /* ================= Requests tray (messages from people who are not friends yet) ================= */
  var REQ = { n: 0, at: 0 };
  async function reqCount() { try { var d = await rpc("vn143_request_inbox"); REQ = { n: (d || []).length, at: Date.now() }; paintBar(); return REQ.n; } catch (e) { return 0; } }
  X.requestsOpen = guard(async function () {
    var p = panel("vn143Req", "Requests"), list = [];
    async function draw() {
      list = (await rpc("vn143_request_inbox")) || []; REQ.n = list.length; paintBar();
      p.set('<p class="vn143-sub">Notes from people who are not your friends yet. They only reach a chat if you accept.</p>' + rows(list.map(function (r) {
        return { id: r.id, av: avatar(r), t: esc(r.display_name || r.username) + badge(r.verified), s: esc(r.preview) + "<br>" + (r.mutual > 0 ? r.mutual + " mutual friend" + (r.mutual > 1 ? "s" : "") + " · " : "") + ago(r.created_at),
          end: '<div style="display:flex;flex-direction:column;gap:6px">' + btn("acc", "Accept", "pri", r.id) + btn("dec", "Decline", "", r.id) + btn("blk", "Block", "bad", r.id) + "</div>" };
      })) + '<div class="vn139-row"><button type="button" data-a="new">Message someone new…</button></div>');
    }
    p.on(async function (a, n) {
      if (a === "new") { await X.requestNew(); return; }
      var r = list.filter(function (x) { return x.id === n.dataset.id; })[0]; if (!r) return;
      if (a === "blk" && !(await W.vnConfirm("Block " + (r.display_name || r.username) + "?", { danger: true, confirmText: "Block" }))) return;
      var d = await rpc("vn143_request_resolve", { p_id: r.id, p_action: a === "acc" ? "accept" : a === "blk" ? "block" : "decline" });
      toast(a === "acc" ? "Accepted. You can chat now" : a === "blk" ? "Blocked" : "Declined");
      if (a === "acc") { friends(true); p.close(); openChatWith({ id: r.from_id, username: r.username, display_name: r.display_name, avatar_url: r.avatar_url }); return; }
      await draw();
    });
    await draw();
  });
  X.requestNew = guard(async function () {
    var u = (await ask("Username of the person (without @)", "")); if (!u) return;
    var r = await sb().from("profiles").select("id,username,display_name").eq("username_lower", u.replace(/^@/, "").toLowerCase()).maybeSingle();
    if (!r.data) { toast("No one with that username"); return; }
    var note = (await ask("Short note for " + (r.data.display_name || r.data.username) + " (max 300 letters)", "Hi! ")); if (!note) return;
    var d = await rpc("vn143_request_send", { p_to: r.data.id, p_text: note });
    toast(d && d.friends ? "You are already friends. Just open the chat" : "Request sent. They will see it in their Requests");
  });
  /* a stranger's profile can offer this too */
  K.requestTo = guard(async function (userId, name) { var note = (await ask("Short note for " + (name || "them"), "Hi! ")); if (!note) return; var d = await rpc("vn143_request_send", { p_to: userId, p_text: note }); toast(d && d.friends ? "You are already friends" : "Request sent"); });
  hubAdd({ g: "People", k: "req", t: "Requests", s: "Notes from people you do not know yet", open: function () { X.requestsOpen(); } });

  /* ================= Broadcast channels ================= */
  async function chBody(p, id) { /* single channel view */
    var info = null, posts = [], role = "follower", unsub = null, oldest = null, more = true;
    async function load(reset) {
      if (reset) { posts = []; oldest = null; more = true; }
      var d = (await rpc("vn143_ch_posts", { p_ch: id, p_before: oldest, p_limit: 30 })) || [];
      posts = posts.concat(d); more = d.length >= 30; if (d.length) oldest = d[d.length - 1].created_at;
      if (on(pref("x_chSeenMark", true)) && d.length) rpc("vn143_ch_seen", { p_posts: d.map(function (x) { return x.id; }) }).catch(function () {});
    }
    async function head() { var r = (await rpc("vn143_ch_mine")) || [], f = r.filter(function (x) { return x.id === id; })[0]; if (f) { info = f; role = f.role; return; } var s = ((await rpc("vn143_ch_find", { p_q: "" })) || []).filter(function (x) { return x.id === id; })[0]; info = s ? { id: s.id, handle: s.handle, name: s.name, about: s.about, role: null, followers: s.followers, verified: s.verified } : { id: id, name: "Channel", role: null }; role = info.role; }
    function draw() {
      var owner = role === "owner" || role === "admin", fol = !!role;
      p.set('<p class="vn143-sub">@' + esc(info.handle || "") + " · " + (info.followers || 0) + " followers" + (info.about ? "<br>" + esc(info.about) : "") + "</p>" +
        '<div class="vn139-row" style="margin-top:6px">' + (owner ? btn("post", "New post", "pri") + btn("dash", "Dashboard") : fol ? btn("unf", "Following ✓") + btn("mute", info.muted ? "Unmute" : "Mute") : btn("fol", "Follow", "pri")) + "</div>" +
        (posts.length ? posts.map(function (x) { return '<div class="vn143-post">' + esc(x.body).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>') + (x.link_url ? '<br><a href="' + esc(x.link_url) + '" target="_blank" rel="noopener noreferrer">' + esc(x.link_url.slice(0, 60)) + "</a>" : "") + "<small><span>" + when(x.created_at) + " · 👁 " + x.views + "</span>" + (owner ? btn("del", "Delete", "bad", x.id) : "") + "</small></div>"; }).join("") : '<div class="vn143-post">No posts yet.</div>') +
        (more ? '<div class="vn139-row"><button type="button" data-a="more">Older posts</button></div>' : ""));
    }
    p.on(async function (a, n) {
      if (a === "fol" || a === "unf") { await rpc("vn143_ch_follow", { p_ch: id, p_on: a === "fol" }); await head(); await load(true); draw(); return; }
      if (a === "mute") { await rpc("vn143_ch_mute", { p_ch: id, p_muted: !info.muted }); info.muted = !info.muted; draw(); return; }
      if (a === "more") { await load(false); draw(); return; }
      if (a === "post") { var t = (await ask("What do you want to tell your followers?", "")); if (!t) return; var l = (await ask("Optional link (https://…)", "")); await rpc("vn143_ch_post", { p_ch: id, p_body: t, p_link: l || null }); hintSend("ch-" + id, { n: Date.now() }); await load(true); draw(); toast("Posted"); return; }
      if (a === "del") { if (!(await W.vnConfirm("Delete this post?", { danger: true, confirmText: "Delete" }))) return; await rpc("vn143_ch_post_delete", { p_post: n.dataset.id }); await load(true); draw(); return; }
      if (a === "dash") { p.close(); X.creatorDash(id); return; }
    });
    p.onclose = function () { if (unsub) unsub(); };
    await head(); await load(true); draw();
    unsub = hintSub("ch-" + id, function () { if (p.alive()) load(true).then(draw).catch(function () {}); });
  }
  X.channelsOpen = guard(async function (tab) {
    var p = panel("vn143Ch", "Channels"), q = "", mine = [], found = [];
    async function draw() {
      if (tab === "find") found = (await rpc("vn143_ch_find", { p_q: q })) || []; else mine = (await rpc("vn143_ch_mine")) || [];
      var tabs = '<div class="vn143-tabs"><button type="button" data-a="t-mine" class="' + (tab !== "find" ? "on" : "") + '">Following</button><button type="button" data-a="t-find" class="' + (tab === "find" ? "on" : "") + '">Discover</button></div>';
      if (tab === "find") p.set(tabs + '<input class="vn143-in" data-q="1" placeholder="Search channels" value="' + esc(q) + '">' + rows(found.map(function (c) { return { a: "open", id: c.id, av: '<div class="vn143-av">📢</div>', t: esc(c.name) + badge(c.verified), s: "@" + esc(c.handle) + " · " + c.followers + " followers" + (c.about ? "<br>" + esc(c.about) : ""), end: c.following ? "" : btn("fol", "Follow", "pri", c.id) }; })));
      else p.set(tabs + rows(mine.map(function (c) { return { a: "open", id: c.id, av: '<div class="vn143-av">📢</div>', t: esc(c.name) + badge(c.verified), s: "@" + esc(c.handle) + " · " + c.followers + " followers" + (c.last_post ? " · " + ago(c.last_post) : ""), end: c.role === "owner" ? "owner" : "" }; })) + '<div class="vn139-row"><button type="button" class="pri" data-a="new">Create a channel</button></div>');
      var inp = p.body.querySelector("[data-q]"); if (inp) { var tmr = 0; inp.addEventListener("input", function () { clearTimeout(tmr); tmr = setTimeout(function () { q = inp.value; draw().then(function () { var i2 = p.body.querySelector("[data-q]"); if (i2) { i2.focus(); i2.setSelectionRange(q.length, q.length); } }); }, 350); }); }
    }
    p.on(async function (a, n) {
      if (a === "t-mine" || a === "t-find") { tab = a === "t-find" ? "find" : "mine"; await draw(); return; }
      if (a === "new") { p.close(); X.channelCreate(); return; }
      if (a === "fol") { await rpc("vn143_ch_follow", { p_ch: n.dataset.id, p_on: true }); toast("Following"); await draw(); return; }
      if (a === "open") { var id = n.dataset.id; p.close(); var p2 = panel("vn143ChV", "Channel", function () { X.channelsOpen(tab); }); await chBody(p2, id); }
    });
    await draw();
  });
  X.channelCreate = guard(async function () {
    var h = (await ask("Channel handle: 3 to 24 letters, numbers or _ (this is its address)", "")); if (!h) return;
    var n = (await ask("Channel name", "")); if (!n) return;
    var a = (await ask("What is it about? (optional)", "")); if (a == null) return;
    var pub = (await W.vnConfirm("Make it public?", { title: "Make it public?", message: "Anyone can find and follow a public channel. Private ones are invite only.", confirmText: "Public", cancelText: "Private" }));
    var d = await rpc("vn143_ch_create", { p_handle: h, p_name: n, p_about: a || null, p_public: pub });
    toast("Channel created"); X.channelsOpen("mine"); return d;
  });
  /* creator dashboard: followers over time, daily views, top posts. Owner or admin only. */
  function chart(vals, labels, kind) {
    var w = 320, h = 120, pad = 14, max = Math.max.apply(null, vals.concat([1])), min = kind === "line" ? Math.min.apply(null, vals) : 0, span = Math.max(max - min, 1), n = vals.length;
    var sx = function (i) { return pad + (n < 2 ? 0 : i * (w - pad * 2) / (n - 1)); }, sy = function (v) { return h - 16 - (v - min) / span * (h - 34); }, out = "";
    if (kind === "line") { out = '<polyline fill="none" stroke="#9C83F5" stroke-width="2.5" stroke-linejoin="round" points="' + vals.map(function (v, i) { return sx(i).toFixed(1) + "," + sy(v).toFixed(1); }).join(" ") + '"/>'; }
    else { var bw = Math.max(2, (w - pad * 2) / n - 2); out = vals.map(function (v, i) { var y = sy(v); return '<rect x="' + (pad + i * (w - pad * 2) / n).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, h - 16 - y).toFixed(1) + '" rx="1.5" fill="#9C83F5"/>'; }).join(""); }
    return '<svg class="vn143-chart" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + esc(kind === "line" ? "Followers over time" : "Views per day") + '">' + out + '<text x="' + pad + '" y="' + (h - 3) + '">' + esc(labels[0] || "") + '</text><text x="' + (w - pad) + '" y="' + (h - 3) + '" text-anchor="end">' + esc(labels[labels.length - 1] || "") + '</text><text x="' + pad + '" y="10">' + (kind === "line" ? max : max + " max") + "</text></svg>";
  }
  X.creatorDash = guard(async function (id) {
    if (!id) { var mine = ((await rpc("vn143_ch_mine")) || []).filter(function (c) { return c.role === "owner" || c.role === "admin"; }); if (!mine.length) { toast("Create a channel first"); return X.channelsOpen("mine"); } id = mine[0].id; if (mine.length > 1) { var pick = (await ask("Which channel? Type a number:\n" + mine.map(function (c, i) { return (i + 1) + ". " + c.name; }).join("\n"), "1")); id = (mine[(+pick || 1) - 1] || mine[0]).id; } }
    var days = +pref("x_dashDays", 30) || 30, p = panel("vn143Dash", "Creator dashboard"), s = await rpc("vn143_ch_stats", { p_ch: id, p_days: days });
    var ser = s.series || [], foll = [], run = s.start_followers || 0;
    ser.forEach(function (d) { run += (d.joins || 0) - (d.leaves || 0); foll.push(run); });
    var views = ser.map(function (d) { return d.views || 0; }), lab = ser.map(function (d) { return String(d.day).slice(5); });
    var gained = ser.reduce(function (a, d) { return a + (d.joins || 0); }, 0), lost = ser.reduce(function (a, d) { return a + (d.leaves || 0); }, 0), v30 = views.reduce(function (a, b) { return a + b; }, 0);
    p.set('<div class="vn143-stats"><div><b>' + s.followers + "</b><span>followers</span></div><div><b>" + s.views_total + "</b><span>all-time views</span></div><div><b>" + s.posts + "</b><span>posts</span></div></div>" +
      "<h4>Follower graph · last " + days + " days</h4>" + chart(foll, lab, "line") + '<p class="vn143-sub">+' + gained + " joined · −" + lost + " left</p>" +
      "<h4>Views per day (" + v30 + " in total)</h4>" + chart(views, lab, "bars") + "<h4>Top posts</h4>" +
      rows((s.top || []).map(function (t) { return { t: esc(t.body), s: "👁 " + t.views + " · " + when(t.at) }; })) +
      '<div class="vn139-row"><button type="button" data-a="d7">7 days</button><button type="button" data-a="d30">30 days</button><button type="button" data-a="d90">90 days</button></div>');
    p.on(function (a) { if (/^d(7|30|90)$/.test(a)) { try { W.VNX.set("x_dashDays", String(a.slice(1))); } catch (e) {} p.close(); X.creatorDash(id); } });
  });
  hubAdd({ g: "Social", k: "ch", t: "Channels", s: "One-way broadcasts you can follow or run", open: function () { X.channelsOpen("mine"); } });
  hubAdd({ g: "Social", k: "dash", t: "Creator dashboard", s: "Views and follower graph for your channels", open: function () { X.creatorDash(); } });

  /* ================= Interest rooms ================= */
  async function roomView(r, back) {
    var p = panel("vn143RoomV", (r.emoji || "💬") + " " + r.title, back), last = null, msgs = [], joined = !!r.joined, timer = 0, unsub = null, mid = me() && me().id;
    function draw() {
      if (!joined) { p.set('<p class="vn143-sub">' + esc(r.topic) + " · " + r.members + " members. Be kind: messages in rooms are visible to everyone who joined.</p>" + '<div class="vn139-row"><button type="button" class="pri" data-a="join">Join room</button></div>'); return; }
      var box = p.body.querySelector(".vn143-msgs"), stick = !box || box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
      if (!p.body.querySelector(".vn143-msgs")) p.set('<div class="vn143-msgs"></div><div class="vn139-row" style="margin-top:6px"><input class="vn143-in" data-t="1" maxlength="800" placeholder="Message the room" style="flex:1"><button type="button" class="pri" data-a="send" style="flex:none;min-width:72px">Send</button></div><div class="vn139-row"><button type="button" data-a="leave">Leave room</button></div>');
      box = p.body.querySelector(".vn143-msgs");
      box.innerHTML = msgs.length ? msgs.map(function (m) { return '<p class="' + (m.sender_id === mid ? "me" : "") + '" data-a="msg" data-id="' + esc(m.id) + '"><b>' + esc(m.sender) + " · " + new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + "</b>" + esc(m.body) + "</p>"; }).join("") : "<p>Say hello 👋</p>";
      if (stick) box.scrollTop = box.scrollHeight;
    }
    async function poll() {
      if (!p.alive() || !joined) return;
      try { var d = (await rpc("vn143_room_messages", { p_room: r.id, p_after: last, p_limit: last ? 60 : 50 })) || []; if (d.length) { msgs = msgs.concat(d).slice(-200); last = d[d.length - 1].created_at; draw(); } } catch (e) { if (e.notSetUp) fail(e); }
    }
    function start() { unevery(timer); timer = every(poll, (+pref("x_roomPoll", 5) || 5) * 1000); poll(); unsub = hintSub("room-" + r.id, poll); }
    p.onclose = function () { unevery(timer); if (unsub) unsub(); };
    p.on(async function (a, n) {
      if (a === "join") { await rpc("vn143_room_join", { p_room: r.id, p_on: true }); joined = true; r.members++; if (on(pref("x_roomJoinToast", true))) toast("Joined " + r.title); draw(); start(); return; }
      if (a === "leave") { await rpc("vn143_room_join", { p_room: r.id, p_on: false }); p.close(); if (back) back(); return; }
      if (a === "send") { var inp = p.body.querySelector("[data-t]"), t = inp.value.trim(); if (!t) return; inp.value = ""; await rpc("vn143_room_send", { p_room: r.id, p_body: t }); hintSend("room-" + r.id, {}); poll(); return; }
      if (a === "msg") { var m = msgs.filter(function (x) { return x.id === n.dataset.id; })[0]; if (!m || m.sender_id === mid) return; if ((await W.vnConfirm("Report this message from " + m.sender + "?", { danger: true, confirmText: "Report" }))) { await rpc("vn143_room_report", { p_msg: m.id, p_reason: "reported from room" }); toast("Reported. Thank you"); } }
    });
    draw(); if (joined) start();
  }
  X.roomsOpen = guard(async function () {
    var p = panel("vn143Rooms", "Interest rooms"), q = "", list = [];
    async function draw() {
      list = (await rpc("vn143_room_list", { p_q: q || null })) || [];
      p.set('<p class="vn143-sub">Open group chats about one topic. Join what you like.</p><input class="vn143-in" data-q="1" placeholder="Search rooms or topics" value="' + esc(q) + '">' +
        rows(list.map(function (r) { return { a: "open", id: r.id, av: '<div class="vn143-av">' + esc(r.emoji || "💬") + "</div>", t: esc(r.title), s: esc(r.topic) + " · " + r.members + " members" + (r.joined ? " · joined" : "") }; })) + '<div class="vn139-row"><button type="button" class="pri" data-a="new">Start a room</button></div>');
      var inp = p.body.querySelector("[data-q]"), tmr = 0; inp.addEventListener("input", function () { clearTimeout(tmr); tmr = setTimeout(function () { q = inp.value.trim(); draw().then(function () { var i2 = p.body.querySelector("[data-q]"); if (i2) { i2.focus(); i2.setSelectionRange(q.length, q.length); } }); }, 350); });
    }
    p.on(async function (a, n) {
      if (a === "new") { var t = (await ask("Room name", "")); if (!t) return; var tp = (await ask("Topic (one word: music, tech, study…)", "general")); var em = (await ask("Emoji (optional)", "💬")); await rpc("vn143_room_create", { p_title: t, p_topic: tp || "general", p_emoji: em || null }); await draw(); return; }
      if (a === "open") { var r = list.filter(function (x) { return x.id === n.dataset.id; })[0]; if (r) { p.close(); roomView(r, function () { X.roomsOpen(); }); } }
    });
    await draw();
  });
  hubAdd({ g: "Social", k: "rooms", t: "Interest rooms", s: "Join open chats about music, study, tech and more", open: function () { X.roomsOpen(); } });

  /* ================= Social hub ================= */
  function hubOpen() {
    var groups = {}, order = ["Social", "People", "Music and listening", "Plans", "Tools", "Fun"];
    HUB.forEach(function (it) { (groups[it.g] = groups[it.g] || []).push(it); });
    Object.keys(groups).forEach(function (g) { if (order.indexOf(g) < 0) order.push(g); });
    var html = "";
    order.forEach(function (g) { if (!groups[g]) return; html += "<h4>" + esc(g) + "</h4>" + '<ul class="vn143-list">' + groups[g].map(function (it) { return '<li data-a="hub" data-id="' + esc(it.k) + '"><div class="vn143-tx"><b>' + esc(it.t) + (it.k === "req" && REQ.n ? ' <span style="margin-left:6px;padding:1px 8px;border-radius:10px;background:var(--primary,#9C83F5);color:#fff;font-size:12px">' + REQ.n + "</span>" : "") + "</b><span>" + esc(it.s) + "</span></div></li>"; }).join("") + "</ul>"; });
    var p = panel("vn143Hub", "Social and media");
    p.set(html + '<p class="vn143-sub" style="margin-top:12px">Per-chat tools (live location, voicemail, voice room, events, translate, sounds, lock, gallery) are in the ⋮ menu inside a chat.</p>');
    p.on(function (a, n) { if (a !== "hub") return; var it = HUB.filter(function (x) { return x.k === n.dataset.id; })[0]; if (it) { p.close(); it.open(); } });
    reqCount();
  }
  X.hub143 = hubOpen;
  K.reqCount = function () { return REQ.n; };

  /* ---------- the chat-list chip bar and the chat ⋮ menu entry ---------- */
  /* v144: the chip bar (Requests / Channels / Rooms / Events / More) is gone from the Chats tab. Channels, rooms, events and playlists live in
     Discover, the dashboard and the "More" hub in Settings. Chats keeps ONE contextual row, and only while message requests are waiting. */
  function paintBar() {
    var row = D.getElementById("vn143ReqRow"); if (!row) return;
    var t = "Message requests", n = String(REQ.n || 0);
    if (row.dataset.n !== n) { row.dataset.n = n; row.querySelector("b").textContent = t; row.querySelector("i").textContent = n; }
  }
  function mountBar() {
    var old = D.getElementById("vn143Bar"); if (old) old.remove();
    var row = D.getElementById("vn143ReqRow");
    if (!REQ.n || !on(pref("x_reqBadge", true))) { if (row) row.remove(); return; }
    if (row) { paintBar(); return; }
    var list = D.getElementById("chatList"); if (!list || !list.parentNode) return;
    row = el("button", "vn143-reqrow"); row.type = "button"; row.id = "vn143ReqRow"; row.setAttribute("aria-label", "Message requests");
    row.innerHTML = '<span class="vn143-reqic" aria-hidden="true">✉</span><b></b><i></i><span class="vn143-reqgo" aria-hidden="true">›</span>';
    row.addEventListener("click", function () { X.requestsOpen(); });
    list.parentNode.insertBefore(row, D.getElementById("vn39Chips") || list); paintBar();
  }
  function mountMenu() {
    var dd = D.getElementById("chatDropdown"); if (!dd || D.getElementById("vn143ChatTools")) return;
    var b = el("button", "", "More tools…"); b.type = "button"; b.id = "vn143ChatTools";
    b.addEventListener("click", function (e) { e.stopPropagation(); try { dd.classList.remove("open", "show", "active"); } catch (er) {} chatTools(); });
    dd.insertBefore(b, dd.firstChild);
  }
  function chatTools() {
    var cv = conv(); if (!cv) { toast("Open a chat first"); return; }
    var items = K.chatTools.filter(function (t) { return !t.when || t.when(cv); });
    var p = panel("vn143Tools", "Chat tools");
    p.set('<ul class="vn143-list">' + items.map(function (t) { return '<li data-a="tool" data-id="' + esc(t.k) + '"><div class="vn143-tx"><b>' + esc(typeof t.t === "function" ? t.t(cv) : t.t) + "</b><span>" + esc(typeof t.s === "function" ? t.s(cv) : t.s) + "</span></div></li>"; }).join("") + "</ul>");
    p.on(function (a, n) { if (a !== "tool") return; var t = items.filter(function (x) { return x.k === n.dataset.id; })[0]; if (t) { p.close(); t.open(cv); } });
  }
  K.openChatTools = chatTools;
  X.chatTools143 = chatTools;

  /* the message list shows readable text for the special messages the app now sends (cards are drawn by part 2/3) */
  (function patchPretty() {
    var o = W.vnPrettyContent; if (typeof o !== "function" || o.__v143) return;
    var f = function (t) {
      if (typeof t === "string") {
        if (t.indexOf("[vn-ev]") === 0) { try { var j = JSON.parse(t.slice(7)); return (j.k === "call" ? "📞 Call planned · " : "📅 Event · ") + String(j.t || "").slice(0, 50); } catch (e) { return "📅 Event"; } }
        if (t.indexOf("[vn-loc]") === 0) return "📍 Live location";
        if (t.indexOf("[vn-vr]") === 0) return "🎙 Voice room";
        if (t.indexOf("[vn-pl]") === 0) { try { return "🎵 Playlist · " + String(JSON.parse(t.slice(7)).n || "").slice(0, 40); } catch (e) { return "🎵 Playlist"; } }
      }
      return o.apply(this, arguments);
    };
    f.__v143 = true; try { W.vnPrettyContent = f; } catch (e) {}
  })();

  function boot() {
    mountBar(); mountMenu(); loadVerified().then(decorate);
    var mo = new MutationObserver(function () { mountBar(); mountMenu(); decorate(); });
    mo.observe(D.body, { childList: true, subtree: true });
    setTimeout(function () { reqCount(); }, 4000); every(function () { if (!D.hidden) reqCount(); }, 120000);
    setTimeout(decorate, 2500);
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
})();
