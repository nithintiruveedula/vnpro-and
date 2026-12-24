/* vn-batch143c.js — v143 part 2: shared playlists, listening activity (+ one-tap join), profile music + mood, close friends, story polls,
   events + scheduled calls with RSVP (+ reminders), anniversaries, people you may know, game leaderboard, year in review, chat gallery, search by meaning. */
(function () {
  "use strict";
  var K = window.VN143; if (!K || K.c) return; K.c = true;
  var W = K.W, D = K.D, X = K.X, pref = K.pref, ls = K.ls, jget = K.jget, jset = K.jset, toast = K.toast, esc = K.esc, on = K.on, sb = K.sb, me = K.me, conv = K.conv, rpc = K.rpc, fail = K.fail, guard = K.guard,
    panel = K.panel, rows = K.rows, btn = K.btn, ask = K.ask, when = K.when, ago = K.ago, avatar = K.avatar, badge = K.badge;

  /* ---------- play a song by NAME (never by id): the app finds the playable version itself ---------- */
  async function playByName(title, artist, queueAll) {
    try {
      if (!W.VNSaavn || !W.VNMusic) { toast("The music player is not ready yet"); return false; }
      var list = Array.isArray(queueAll) ? queueAll.slice(0, 25) : [{ title: title, artist: artist }];
      toast("Finding “" + (list[0] && list[0].title) + "”…");
      var found = await Promise.all(list.map(function (it) { return W.VNSaavn.byName(it.title, it.artist || "").catch(function () { return null; }); }));
      var tracks = found.filter(Boolean);
      if (!tracks.length) { toast("Could not find that song right now"); return false; }
      W.VNMusic.setQueue(tracks, 0); return true;
    } catch (e) { toast("Could not play that right now"); return false; }
  }
  K.playByName = playByName;
  function nowPlaying() { try { var c = W.VNMusic && W.VNMusic.cur && W.VNMusic.cur(); if (!c) return null; return { title: c.title || "", artist: c.artist || c.channel || "", art: c.art || c.img || c.cover || "" }; } catch (e) { return null; } }
  K.nowPlaying = nowPlaying;

  /* ================= Shared playlists ================= */
  X.plOpen = guard(async function () {
    var p = panel("vn143Pl", "Shared playlists"), list = [];
    async function draw() {
      list = (await rpc("vn143_pl_mine")) || [];
      p.set('<p class="vn143-sub">Playlists you build together with friends. Songs are saved by name.</p>' + rows(list.map(function (l) { return { a: "open", id: l.id, av: '<div class="vn143-av">🎵</div>', t: esc(l.name), s: l.tracks + " songs · " + l.members + " people · " + l.role }; })) + '<div class="vn139-row"><button type="button" class="pri" data-a="new">New shared playlist</button></div>');
    }
    p.on(async function (a, n) {
      if (a === "new") { var nm = (await ask("Playlist name", "")); if (!nm) return; await rpc("vn143_pl_create", { p_name: nm }); await draw(); return; }
      if (a === "open") { p.close(); plView(n.dataset.id); }
    });
    await draw();
  });
  async function plView(id) {
    var p = panel("vn143PlV", "Playlist", function () { X.plOpen(); }), d;
    async function draw() {
      d = await rpc("vn143_pl_get", { p_pl: id }); var canAdd = d.role !== "viewer";
      p.el.querySelector("h3").textContent = d.name;
      p.set('<p class="vn143-sub">' + d.members.map(function (m) { return esc(m.name); }).join(", ") + "</p>" +
        '<div class="vn139-row" style="margin-top:4px"><button type="button" class="pri" data-a="all">▶ Play all</button>' + (canAdd ? '<button type="button" data-a="addnow">+ Playing now</button><button type="button" data-a="addq">+ By name</button>' : "") + "</div>" +
        rows(d.tracks.map(function (t, i) { return { a: "play", id: String(i), t: esc(t.title), s: esc(t.artist || "") + " · added by " + esc(t.by || "someone"), end: canAdd ? btn("rm", "✕", "bad", t.id) : "" }; })) +
        '<div class="vn139-row">' + (d.role === "owner" ? '<button type="button" data-a="inv">Invite a friend</button><button type="button" data-a="share">Send to chat</button>' : "") + '<button type="button" data-a="leave">' + (d.role === "owner" ? "Delete" : "Leave") + "</button></div>");
    }
    p.on(async function (a, n) {
      if (a === "all") { playByName(null, null, d.tracks); toast("Starting…"); return; }
      if (a === "play") { var t = d.tracks[+n.dataset.id]; if (t) playByName(t.title, t.artist); return; }
      if (a === "addnow") { var np = nowPlaying(); if (!np || !np.title) { toast("Play a song first"); return; } await rpc("vn143_pl_add", { p_pl: id, p_title: np.title, p_artist: np.artist, p_art: /^https:/.test(np.art) ? np.art : null }); toast("Added"); await draw(); return; }
      if (a === "addq") { var q = (await ask("Song name (and artist)", "")); if (!q) return; var r = W.VNSaavn && await W.VNSaavn.byName(q, ""); var tt = r ? (r.title || r.name || q) : q, ar = r ? (r.artist || "") : ""; await rpc("vn143_pl_add", { p_pl: id, p_title: tt, p_artist: ar, p_art: r && /^https:/.test(r.art || r.img || "") ? (r.art || r.img) : null }); toast("Added " + tt); await draw(); return; }
      if (a === "rm") { await rpc("vn143_pl_remove", { p_track: n.dataset.id }); await draw(); return; }
      if (a === "inv") { var f = await K.pickFriend("Invite to playlist"); if (!f) return; await rpc("vn143_pl_invite", { p_pl: id, p_user: f.id, p_role: "editor" }); toast(f.display_name || f.username + " can add songs now"); await draw(); return; }
      if (a === "share") { var cv = conv(), m = me(); if (!cv) { toast("Open a chat, then share from there"); return; } await sb().from("messages").insert({ conversation_id: cv.id, sender_id: m.id, content: "[vn-pl]" + JSON.stringify({ i: id, n: d.name }), message_type: "text" }); toast("Sent to this chat"); return; }
      if (a === "leave") { if (!(await W.vnConfirm(d.role === "owner" ? "Delete this playlist for everyone?" : "Leave this playlist?"))) return; await rpc("vn143_pl_leave", { p_pl: id }); p.close(); X.plOpen(); }
    });
    await draw();
  }
  K.plView = plView;
  K.hubAdd({ g: "Music and listening", k: "pl", t: "Shared playlists", s: "Build playlists with friends", open: function () { X.plOpen(); } });

  /* ================= Listening activity ================= */
  var LS = { last: "", at: 0 };
  function shareMode() { var v = pref("x_shareListening", "off"); return v === "friends" || v === "close" ? v : "off"; }
  async function publishListening() {
    var mode = shareMode(); if (mode === "off") return;
    var np = nowPlaying(); if (!np || !np.title) return;
    var sig = np.title + "|" + np.artist; if (sig === LS.last && Date.now() - LS.at < 240000) return;
    LS = { last: sig, at: Date.now() };
    try { await rpc("vn143_listening_set", { p_title: np.title, p_artist: np.artist, p_art: /^https:/.test(np.art) ? np.art : null, p_audience: mode }); } catch (e) { if (e.notSetUp) LS.at = Date.now() + 3600000; }
  }
  function startListeningWatch() {
    try { if (W.VNMusic && W.VNMusic.on) W.VNMusic.on("track", function () { setTimeout(publishListening, 1500); }); } catch (e) {}
    K.every(function () { if (!D.hidden) publishListening(); }, 60000);
  }
  X.listenOpen = guard(async function () {
    var p = panel("vn143Lst", "Friends listening now"), list = [];
    async function draw() {
      list = (await rpc("vn143_listening_friends")) || [];
      var mode = shareMode();
      p.set('<p class="vn143-sub">You are sharing: <b>' + (mode === "off" ? "nobody (off)" : mode === "close" ? "close friends" : "all friends") + "</b>. Change it in Settings → Listening.</p>" +
        rows(list.map(function (l) { return { a: "join", id: l.user_id, av: avatar(l), t: esc(l.display_name || l.username), s: "🎧 " + esc(l.title) + (l.artist ? " · " + esc(l.artist) : "") + " · " + ago(l.updated_at), end: btn("join", "Join", "pri", l.user_id) }; })) +
        '<div class="vn139-row"><button type="button" data-a="share">' + (mode === "off" ? "Turn sharing on (friends)" : "Stop sharing") + "</button></div>");
    }
    p.on(async function (a, n) {
      if (a === "share") { try { W.VNX.set("x_shareListening", shareMode() === "off" ? "friends" : "off"); } catch (e) {} if (shareMode() === "off") rpc("vn143_listening_clear").catch(function () {}); else publishListening(); await draw(); return; }
      if (a === "join") { var l = list.filter(function (x) { return x.user_id === n.dataset.id; })[0]; if (!l) return; if (on(pref("x_listenJoinAsk", false)) && !(await W.vnConfirm("Play “" + l.title + "” too?"))) return; playByName(l.title, l.artist); }
    });
    await draw();
  });
  K.hubAdd({ g: "Music and listening", k: "lst", t: "Friends listening now", s: "See what friends play and join in one tap", open: function () { X.listenOpen(); } });

  /* ================= Profile music + mood ================= */
  X.profileMusic = guard(async function () {
    var m = me(); if (!m) return; var cur = ((await rpc("vn143_extras_get", { p_users: [m.id] })) || [])[0] || {};
    var p = panel("vn143Pm", "Profile music and mood");
    p.set('<p class="vn143-sub">Shown on your profile for people who open it.</p><h4>Profile song</h4><p id="vn143PmS">' + (cur.music_title ? "🎵 " + esc(cur.music_title) + (cur.music_artist ? " · " + esc(cur.music_artist) : "") : "None") + "</p>" +
      '<div class="vn139-row" style="margin-top:0"><button type="button" data-a="now">Use playing song</button><button type="button" data-a="find">Pick by name</button><button type="button" data-a="clr">Remove</button></div>' +
      '<h4>Mood</h4><input class="vn143-in" data-e="1" maxlength="4" placeholder="Emoji, e.g. 😴" value="' + esc(cur.mood_emoji || "") + '"><input class="vn143-in" data-t="1" maxlength="60" placeholder="What is your mood?" value="' + esc(cur.mood_text || "") + '">' +
      '<div class="vn139-row"><button type="button" class="pri" data-a="save">Save mood</button></div>');
    var st = { t: cur.music_title || "", a: cur.music_artist || "", r: cur.music_art || "" };
    async function save(extra) { var hrs = +pref("x_moodHours", 24); var e = p.body.querySelector("[data-e]").value.trim(), t = p.body.querySelector("[data-t]").value.trim(); await rpc("vn143_extras_set", { p: { music_title: st.t || null, music_artist: st.a || null, music_art: st.r || null, mood_emoji: e || null, mood_text: t || null, mood_hours: hrs } }); toast(extra || "Saved"); paintProfile(); }
    p.on(async function (a) {
      if (a === "now") { var np = nowPlaying(); if (!np || !np.title) { toast("Play a song first"); return; } st = { t: np.title, a: np.artist, r: /^https:/.test(np.art) ? np.art : "" }; p.body.querySelector("#vn143PmS").textContent = "🎵 " + np.title; await save("Profile song set"); }
      if (a === "find") { var q = (await ask("Song name", "")); if (!q) return; var r = W.VNSaavn && await W.VNSaavn.byName(q, ""); if (!r) { toast("Could not find it"); return; } st = { t: r.title || r.name || q, a: r.artist || "", r: /^https:/.test(r.art || r.img || "") ? (r.art || r.img) : "" }; p.body.querySelector("#vn143PmS").textContent = "🎵 " + st.t; await save("Profile song set"); }
      if (a === "clr") { st = { t: "", a: "", r: "" }; p.body.querySelector("#vn143PmS").textContent = "None"; await save("Removed"); }
      if (a === "save") await save();
    });
  });
  async function paintProfile() {
    try {
      var m = me(), pn = D.getElementById("profileName"); if (!m || !pn || !pn.parentNode) return;
      var d = ((await rpc("vn143_extras_get", { p_users: [m.id] })) || [])[0], box = D.getElementById("vn143Extras");
      if (!box) { box = K.el("div", "vn143-sub"); box.id = "vn143Extras"; pn.parentNode.insertBefore(box, pn.nextSibling); }
      box.innerHTML = d ? (d.mood_text || d.mood_emoji ? esc((d.mood_emoji || "") + " " + (d.mood_text || "")) + "<br>" : "") + (d.music_title ? "🎵 " + esc(d.music_title) : "") : "";
    } catch (e) {}
  }
  K.extrasFor = async function (id) { try { return ((await rpc("vn143_extras_get", { p_users: [id] })) || [])[0] || null; } catch (e) { return null; } };
  K.hubAdd({ g: "Music and listening", k: "pm", t: "Profile music and mood", s: "A song and a mood on your profile", open: function () { X.profileMusic(); } });

  /* ================= Close friends + story audience + story polls ================= */
  X.closeOpen = guard(async function () {
    var p = panel("vn143Cf", "Close friends"), fl = await K.friends(true), set = {};
    ((await rpc("vn143_close_list")) || []).forEach(function (r) { set[r.friend_id] = 1; });
    function draw() { p.set('<p class="vn143-sub">Stories set to “Close friends” are seen only by these people. They are not told who is on the list.</p>' + rows(fl.map(function (f) { return { a: "tg", id: f.id, av: avatar(f), t: esc(f.display_name || f.username), s: "@" + esc(f.username), end: set[f.id] ? "💚 on" : "off" }; }))); }
    p.on(async function (a, n) { if (a !== "tg") return; var id = n.dataset.id, nv = !set[id]; await rpc("vn143_close_set", { p_friend: id, p_on: nv }); if (nv) set[id] = 1; else delete set[id]; draw(); });
    draw();
  });
  K.hubAdd({ g: "People", k: "cf", t: "Close friends", s: "Choose who sees your close-friends stories", open: function () { X.closeOpen(); } });

  var PEND = { audience: "all", poll: null };
  function mountStoryBar() {
    var cap = D.getElementById("vnsCap"); if (!cap || D.getElementById("vn143StoryBar")) return;
    PEND = { audience: pref("x_storyAudience", "all") === "close" ? "close" : "all", poll: null };
    var bar = K.el("div", "vn143-storybar"); bar.id = "vn143StoryBar";
    function paint() { bar.innerHTML = '<button type="button" data-s="aud" class="' + (PEND.audience === "close" ? "on" : "") + '">' + (PEND.audience === "close" ? "💚 Close friends" : "🌍 Everyone") + "</button>" + (on(pref("x_storyPollOn", true)) ? '<button type="button" data-s="poll" class="' + (PEND.poll ? "on" : "") + '">' + (PEND.poll ? "📊 Poll ✓" : "📊 Add poll") + "</button>" : ""); }
    bar.addEventListener("click", async function (e) {
      var b = e.target.closest("button[data-s]"); if (!b) return; e.preventDefault(); e.stopPropagation();
      if (b.dataset.s === "aud") PEND.audience = PEND.audience === "close" ? "all" : "close";
      else if (PEND.poll) PEND.poll = null; else { var q = (await ask("Poll question", "")); if (q) { var o = []; for (var i = 1; i <= 4; i++) { var v = (await ask("Option " + i + (i > 2 ? " (leave empty to finish)" : ""), "")); if (!v) { if (i > 2) break; else { o = []; break; } } o.push(v); } if (o.length >= 2) PEND.poll = { q: q, o: o }; else toast("A poll needs a question and 2 options"); } }
      paint();
    });
    paint(); cap.parentNode.insertBefore(bar, cap.nextSibling);
  }
  function patchStoryInsert() {
    var c = sb(); if (!c || c.__v143from) return; c.__v143from = true;
    var of = c.from.bind(c);
    c.from = function (t) {
      var b = of(t);
      if (t === "stories" && b && typeof b.insert === "function") {
        var oi = b.insert.bind(b);
        b.insert = function (row, o) {
          var wantClose = PEND.audience === "close" && row && !Array.isArray(row), wantPoll = !!PEND.poll;
          if (wantClose) row = Object.assign({}, row, { audience: "close" });
          var q = oi(row, o);
          if ((wantClose || wantPoll) && q && typeof q.then === "function") {
            var th = q.then.bind(q);
            q.then = function (ok, ko) {
              return th(function (res) {
                try {
                  if (res && res.error) { if (wantClose) toast("Close-friends stories need database update 047"); }
                  else if (wantPoll) { var poll = PEND.poll; PEND.poll = null; var m = me(); of("stories").select("id").eq("user_id", m.id).order("created_at", { ascending: false }).limit(1).then(function (r) { var s = r.data && r.data[0]; if (s) rpc("vn143_story_poll_create", { p_story: s.id, p_q: poll.q, p_opts: poll.o }).catch(fail); }); }
                } catch (e) {}
                return ok ? ok(res) : res;
              }, ko);
            };
          }
          return q;
        };
      }
      return b;
    };
  }
  /* poll overlay in the story viewer: the viewer does not expose the story id, so match the picture/video address to stories I can see */
  var SIDX = { at: 0, map: {} }, POLLS = {};
  async function storyIndex() {
    if (Date.now() - SIDX.at < 30000) return SIDX.map;
    var c = sb(); if (!c) return {};
    try { var r = await c.from("stories").select("id,media_url").gt("expires_at", new Date().toISOString()).limit(300), m = {}; (r.data || []).forEach(function (s) { if (s.media_url) m[s.media_url] = s.id; }); SIDX = { at: Date.now(), map: m }; var d = await rpc("vn143_story_poll_get", { p_stories: Object.keys(m).map(function (k) { return m[k]; }).slice(0, 60) }); POLLS = d || {}; } catch (e) { SIDX.at = Date.now(); }
    return SIDX.map;
  }
  async function paintPoll() {
    var v = D.getElementById("vnsViewer"); if (!v || !on(pref("x_storyPollOn", true))) return;
    var media = v.querySelector(".vst-stage img, .vst-stage video"), old = v.querySelector(".vn143-poll");
    var src = media && (media.getAttribute("data-src") || media.currentSrc || media.src) || "";
    var map = await storyIndex(), id = map[src]; if (!id) { var k = Object.keys(map).filter(function (u) { return src && (src.indexOf(u) > -1 || u.indexOf(src.split("?")[0]) > -1); })[0]; id = k && map[k]; }
    var poll = id && POLLS[id];
    if (!poll) { if (old) old.remove(); return; }
    if (old && old.dataset.sid === id) return; if (old) old.remove();
    var box = K.el("div", "vn143-poll"); box.dataset.sid = id; draw();
    function draw() {
      var tot = poll.c.reduce(function (a, b) { return a + b; }, 0), voted = poll.mine !== null && poll.mine !== undefined;
      box.innerHTML = "<b>" + esc(poll.q) + "</b>" + poll.o.map(function (o, i) { var pc = tot ? Math.round(poll.c[i] * 100 / tot) : 0; return '<button type="button" data-o="' + i + '">' + (voted || poll.owner ? '<i style="width:' + pc + '%"></i>' : "") + "<span><span>" + esc(o) + (voted && poll.mine === i ? " ✓" : "") + "</span>" + (voted || poll.owner ? "<span>" + pc + "%</span>" : "") + "</span></button>"; }).join("") + (poll.owner && poll.voters && poll.voters.length ? '<small style="opacity:.8">' + poll.voters.slice(0, 8).map(function (x) { return esc(x.n) + " → " + esc(poll.o[x.o] || ""); }).join(" · ") + "</small>" : "") + (tot ? '<small style="opacity:.7;display:block;margin-top:4px">' + tot + " vote" + (tot > 1 ? "s" : "") + "</small>" : "");
    }
    box.addEventListener("click", function (e) { var b = e.target.closest("button[data-o]"); if (!b) return; e.stopPropagation(); if (poll.owner) return; rpc("vn143_story_poll_vote", { p_story: id, p_opt: +b.dataset.o }).then(function (r) { if (r) { poll = r; POLLS[id] = r; draw(); } }).catch(fail); });
    box.addEventListener("pointerdown", function (e) { e.stopPropagation(); }); box.addEventListener("touchstart", function (e) { e.stopPropagation(); }, { passive: true });
    v.appendChild(box); box.style.position = "absolute"; box.style.left = "0"; box.style.right = "0"; box.style.bottom = "calc(84px + env(safe-area-inset-bottom))"; box.style.zIndex = "6";
  }
  function watchStories() {
    patchStoryInsert();
    var t = 0; new MutationObserver(function () { clearTimeout(t); t = setTimeout(function () { mountStoryBar(); if (D.getElementById("vnsViewer")) paintPoll(); }, 120); }).observe(D.body, { childList: true, subtree: true });
  }

  /* ================= Events, RSVP and scheduled calls ================= */
  function icsOf(e) {
    var d = function (t) { return new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, ""); };
    return "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//VNmessenger//EN\r\nBEGIN:VEVENT\r\nUID:" + e.id + "@vnmessenger\r\nDTSTAMP:" + d(Date.now()) + "\r\nDTSTART:" + d(e.starts_at) + "\r\nDTEND:" + d(new Date(e.starts_at).getTime() + 3600000) + "\r\nSUMMARY:" + String(e.title).replace(/[\r\n,;]/g, " ") + "\r\nLOCATION:" + String(e.place || "").replace(/[\r\n,;]/g, " ") + "\r\nEND:VEVENT\r\nEND:VCALENDAR";
  }
  function downloadIcs(e) { var a = K.el("a"); a.href = URL.createObjectURL(new Blob([icsOf(e)], { type: "text/calendar" })); a.download = "event.ics"; D.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  function localInput(h) { var d = new Date(Date.now() + h * 3600000); d.setMinutes(0, 0, 0); var z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 16); }
  X.eventNew = guard(async function (kind, cv) {
    cv = cv || conv(); if (!cv) { toast("Open a chat first"); return; }
    var isCall = kind === "call", p = panel("vn143EvN", isCall ? "Schedule a call" : "Plan an event");
    p.set('<input class="vn143-in" data-f="t" maxlength="80" placeholder="' + (isCall ? "What is the call about?" : "Event name") + '"><input class="vn143-in" data-f="at" type="datetime-local" value="' + localInput(3) + '">' +
      (isCall ? '<div class="vn143-tabs"><button type="button" data-a="v" class="on">Voice</button><button type="button" data-a="vd">Video</button></div>' : '<input class="vn143-in" data-f="pl" maxlength="120" placeholder="Where? (optional)"><textarea class="vn143-in" data-f="d" maxlength="500" placeholder="Details (optional)"></textarea>') +
      '<select class="vn143-in" data-f="rm"><option value="0">No reminder</option><option value="10">Remind 10 min before</option><option value="15" selected>Remind 15 min before</option><option value="60">Remind 1 hour before</option><option value="1440">Remind 1 day before</option></select><div class="vn139-row"><button type="button" class="pri" data-a="go">Create and send to chat</button></div>');
    var ct = "voice", f = function (k) { return p.body.querySelector('[data-f="' + k + '"]'); };
    p.body.querySelector('[data-f="rm"]').value = String(pref("x_eventRemind", 15));
    p.on(async function (a, n) {
      if (a === "v" || a === "vd") { ct = a === "vd" ? "video" : "voice"; p.body.querySelectorAll(".vn143-tabs button").forEach(function (b) { b.classList.toggle("on", b === n); }); return; }
      if (a !== "go") return;
      var t = f("t").value.trim(), at = f("at").value; if (!t || !at) { toast("Add a name and a time"); return; }
      var iso = new Date(at).toISOString(), r = await rpc("vn143_event_create", { p_conv: cv.id, p_kind: isCall ? "call" : "event", p_title: t, p_details: !isCall && f("d") ? f("d").value : null, p_place: !isCall && f("pl") ? f("pl").value : null, p_start: iso, p_call_type: isCall ? ct : null, p_remind: +f("rm").value });
      var m = me(); await sb().from("messages").insert({ conversation_id: cv.id, sender_id: m.id, content: "[vn-ev]" + JSON.stringify({ i: r.id, t: t, at: iso, k: isCall ? "call" : "event", ct: isCall ? ct : null, pl: !isCall && f("pl") ? f("pl").value : "" }), message_type: "text" });
      p.close(); toast(isCall ? "Call scheduled" : "Event created"); EV.at = 0; loadEvents();
    });
  });
  var EV = { at: 0, list: [] };
  async function loadEvents(force) {
    if (!force && Date.now() - EV.at < 300000) return EV.list;
    try { EV = { at: Date.now(), list: (await rpc("vn143_event_list", { p_conv: null })) || [] }; } catch (e) { EV.at = Date.now(); }
    return EV.list;
  }
  function goToCall(e) {
    try { Promise.resolve(typeof openConversation === "function" ? openConversation(e.conversation_id) : null).then(function () { setTimeout(function () { try { if (typeof startCall === "function") startCall(e.call_type === "video" ? "video" : "voice"); else toast("Open the chat and tap the call button"); } catch (er) { toast("Open the chat and tap the call button"); } }, 600); }); } catch (er) { toast("Open the chat and start the call"); }
  }
  X.eventsOpen = guard(async function (cid) {
    var p = panel("vn143Ev", "Events and calls"), list;
    async function draw() {
      list = (await loadEvents(true)).filter(function (e) { return !cid || e.conversation_id === cid; });
      var up = list.filter(function (e) { return !e.cancelled; });
      p.set('<p class="vn143-sub">Plans from all your chats. Your answer is visible to the people in that chat.</p>' + rows(up.map(function (e) { return { id: e.id, t: (e.kind === "call" ? "📞 " : "📅 ") + esc(e.title), s: when(e.starts_at) + (e.place ? " · " + esc(e.place) : "") + "<br>" + e.going + " going · " + e.maybe + " maybe" + (e.mine ? " · you: " + e.mine : ""), end: '<div style="display:flex;flex-direction:column;gap:6px">' + btn("go", "Going", e.mine === "going" ? "pri" : "", e.id) + btn("mb", "Maybe", e.mine === "maybe" ? "pri" : "", e.id) + btn("no", "Can't", e.mine === "no" ? "bad" : "", e.id) + "</div>" }; })) +
        (up.length ? '<div class="vn139-row"><button type="button" data-a="who">Who is coming?</button><button type="button" data-a="ics">Add to calendar</button></div>' : "") + (cid ? '<div class="vn139-row"><button type="button" data-a="n-ev">Plan an event</button><button type="button" data-a="n-call">Schedule a call</button></div>' : ""));
      p.cur = up;
    }
    var sel = null;
    p.on(async function (a, n) {
      if (a === "n-ev" || a === "n-call") { p.close(); X.eventNew(a === "n-call" ? "call" : "event"); return; }
      if (n && n.dataset.id) sel = n.dataset.id; var e = (p.cur || []).filter(function (x) { return x.id === sel; })[0] || (p.cur || [])[0];
      if (a === "go" || a === "mb" || a === "no") { await rpc("vn143_event_rsvp", { p_event: n.dataset.id, p_status: a === "go" ? "going" : a === "mb" ? "maybe" : "no" }); await draw(); return; }
      if (a === "ics" && e) { downloadIcs(e); return; }
      if (a === "who" && e) { var w = (await rpc("vn143_event_who", { p_event: e.id })) || []; (await W.vnAlert(e.title + "\n\n" + (w.length ? w.map(function (x) { return x.name + " — " + x.status; }).join("\n") : "No answers yet"))); }
    });
    await draw();
  });
  K.hubAdd({ g: "Plans", k: "events", t: "Events and calls", s: "Invites with RSVP and scheduled calls", open: function () { X.eventsOpen(); } });
  K.chatTools.push({ k: "ev", t: "Plan an event", s: "Invite this chat, people answer Going / Maybe / Can't", open: function (cv) { X.eventNew("event", cv); } });
  K.chatTools.push({ k: "call", t: "Schedule a call", s: "Pick a time, everyone gets a reminder", open: function (cv) { X.eventNew("call", cv); } });
  K.chatTools.push({ k: "evl", t: "Events in this chat", s: "See and answer plans", open: function (cv) { X.eventsOpen(cv.id); } });

  /* cards inside the chat for the special messages */
  function cardFor(text) {
    if (typeof text !== "string") return null;
    if (text.indexOf("[vn-ev]") === 0) { try { var j = JSON.parse(text.slice(7)); if (!j.i) return null; var call = j.k === "call"; return { html: '<div class="vn143-card"><b>' + (call ? "📞 " : "📅 ") + esc(j.t) + "</b><small>" + when(j.at) + (j.pl ? " · " + esc(j.pl) : "") + (call ? " · " + (j.ct === "video" ? "video" : "voice") + " call" : "") + "</small>" + '<button class="vn143-btn pri" data-c="go">Going</button><button class="vn143-btn" data-c="mb">Maybe</button><button class="vn143-btn" data-c="no">Can’t</button>' + (call ? '<button class="vn143-btn" data-c="join">Join call</button>' : "") + '<button class="vn143-btn" data-c="ics">Calendar</button></div>', j: j, t: "ev" }; } catch (e) { return null; } }
    if (text.indexOf("[vn-pl]") === 0) { try { var q = JSON.parse(text.slice(7)); return { html: '<div class="vn143-card"><b>🎵 ' + esc(q.n) + "</b><small>Shared playlist</small>" + '<button class="vn143-btn pri" data-c="open">Open</button></div>', j: q, t: "pl" }; } catch (e) { return null; } }
    return null;
  }
  K.cardFor = cardFor; K.cardHandlers = K.cardHandlers || {};
  function renderCards(root) {
    (root || D).querySelectorAll(".message-text").forEach(function (n) {
      if (n.dataset.v143) return; var t = n.textContent || ""; if (t.charAt(0) !== "[") return;
      var c = cardFor(t) || (K.cardMore && K.cardMore(t)); if (!c) return; n.dataset.v143 = "1"; n.innerHTML = c.html;
      n.addEventListener("click", guard(async function (e) {
        var b = e.target.closest("[data-c]"); if (!b) return; e.stopPropagation(); var a = b.dataset.c;
        if (c.t === "ev") {
          if (a === "go" || a === "mb" || a === "no") { await rpc("vn143_event_rsvp", { p_event: c.j.i, p_status: a === "go" ? "going" : a === "mb" ? "maybe" : "no" }); toast("Saved: " + (a === "go" ? "Going" : a === "mb" ? "Maybe" : "Can’t go")); EV.at = 0; }
          else if (a === "ics") downloadIcs({ id: c.j.i, title: c.j.t, starts_at: c.j.at, place: c.j.pl });
          else if (a === "join") goToCall({ conversation_id: (conv() || {}).id, call_type: c.j.ct });
        } else if (c.t === "pl") plView(c.j.i);
        else if (K.cardClick) K.cardClick(c, a);
      }));
    });
  }
  /* reminders: a check every 30 s while the app is open (the phone must have the app alive; there is no server push for this yet) */
  var FIRED = jget("vn143_evfired", {});
  function remind() {
    if (D.hidden && !on(pref("x_eventBg", true))) return;
    var now = Date.now();
    (EV.list || []).forEach(function (e) {
      if (e.cancelled || e.mine === "no") return; var t = new Date(e.starts_at).getTime(), lead = (e.remind_min || 0) * 60000;
      var kind = now >= t && now < t + 300000 ? "now" : lead && now >= t - lead && now < t ? "soon" : "", key = e.id + ":" + kind;
      if (!kind || FIRED[key]) return; FIRED[key] = now; jset("vn143_evfired", FIRED);
      var msg = (e.kind === "call" ? "📞 " : "📅 ") + e.title + (kind === "now" ? " is starting now" : " starts " + when(e.starts_at));
      if (on(pref("x_eventToast", true))) toast(msg);
      try { if (typeof Notification !== "undefined" && Notification.permission === "granted" && navigator.serviceWorker) navigator.serviceWorker.ready.then(function (r) { r.showNotification("VNmessenger", { body: msg, tag: "vn143-ev-" + e.id, data: { url: "/" } }); }); } catch (er) {}
    });
    Object.keys(FIRED).forEach(function (k) { if (now - FIRED[k] > 7 * 86400000) delete FIRED[k]; });
  }

  /* ================= Anniversaries (private, on this device) ================= */
  function annivList() { return jget("vn143_anniv", []); }
  X.annivOpen = guard(async function () {
    var p = panel("vn143An", "Anniversaries");
    function draw() {
      var l = annivList(), y = new Date().getFullYear();
      p.set('<p class="vn143-sub">Private reminders saved on this device. You get a notice on the day, and ahead if you chose so in Settings.</p>' + rows(l.map(function (a) { var yrs = a.y ? y - a.y : null; return { id: a.id, t: esc(a.t), s: a.m + "/" + a.d + (a.y ? " · " + yrs + " year" + (yrs === 1 ? "" : "s") + " this year" : ""), end: btn("rm", "✕", "bad", a.id) }; })) + '<div class="vn139-row"><button type="button" class="pri" data-a="new">Add one</button></div>');
    }
    p.on(async function (a, n) {
      if (a === "rm") { jset("vn143_anniv", annivList().filter(function (x) { return x.id !== n.dataset.id; })); draw(); return; }
      if (a === "new") { var t = (await ask("What is it? (e.g. Our anniversary)", "")); if (!t) return; var d = (await ask("Date as DD/MM/YYYY (year optional: DD/MM)", "")); var m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(String(d || "").trim()); if (!m || +m[1] < 1 || +m[1] > 31 || +m[2] < 1 || +m[2] > 12) { toast("Use DD/MM/YYYY"); return; } var l = annivList(); l.push({ id: String(Date.now()), t: t, d: +m[1], m: +m[2], y: m[3] ? +m[3] : 0 }); jset("vn143_anniv", l); draw(); }
    });
    draw();
  });
  function annivCheck() {
    if (!on(pref("x_annivOn", true))) return; var l = annivList(); if (!l.length) return;
    var today = new Date(), key = today.toDateString(); if (ls("vn143_annivday") === key) return; ls("vn143_annivday", key);
    var lead = +pref("x_annivDays", 1) || 0;
    l.forEach(function (a) {
      var next = new Date(today.getFullYear(), a.m - 1, a.d); if (next < new Date(today.getFullYear(), today.getMonth(), today.getDate())) next.setFullYear(next.getFullYear() + 1);
      var diff = Math.round((next - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000), yrs = a.y ? next.getFullYear() - a.y : 0;
      if (diff === 0) toast("🎉 Today: " + a.t + (yrs ? " (" + yrs + " years)" : "")); else if (lead && diff <= lead) toast("🗓 " + (diff === 1 ? "Tomorrow" : "In " + diff + " days") + ": " + a.t);
    });
  }
  K.hubAdd({ g: "Plans", k: "anniv", t: "Anniversary reminders", s: "Never forget a date that matters", open: function () { X.annivOpen(); } });

  /* ================= People you may know ================= */
  X.pymkOpen = guard(async function () {
    var p = panel("vn143Pk", "People you may know"), list = (await rpc("vn143_pymk", { p_limit: 20 })) || [];
    function draw() { p.set('<p class="vn143-sub">Friends of your friends.</p>' + rows(list.map(function (u) { return { id: u.user_id, av: avatar(u), t: esc(u.display_name || u.username) + badge(u.verified), s: "@" + esc(u.username) + " · " + u.mutual + " mutual friend" + (u.mutual > 1 ? "s" : ""), end: btn("add", "Add", "pri", u.user_id) + btn("hide", "✕", "", u.user_id) }; }))); }
    var hid = jget("vn143_pymk_hide", []); list = list.filter(function (u) { return hid.indexOf(u.user_id) < 0; });
    p.on(async function (a, n) {
      var u = list.filter(function (x) { return x.user_id === n.dataset.id; })[0]; if (!u) return;
      if (a === "hide") { hid.push(u.user_id); jset("vn143_pymk_hide", hid.slice(-200)); list = list.filter(function (x) { return x !== u; }); draw(); return; }
      if (a === "add") { var r = await sb().rpc("vn_send_friend_request", { p_username: u.username }); toast(r.error ? "Could not send the request" : "Friend request sent"); list = list.filter(function (x) { return x !== u; }); draw(); }
    });
    draw();
  });
  K.hubAdd({ g: "People", k: "pymk", t: "People you may know", s: "Friends of your friends", open: function () { X.pymkOpen(); } });

  /* ================= Game leaderboard + friend challenge ================= */
  X.leaderboardOpen = guard(async function () {
    var names = {}; try { (W.VNColosseum.list() || []).forEach(function (g) { names[g.id] = g.name; }); } catch (e) {}
    var p = panel("vn143Lb", "Game leaderboard"), game = null;
    async function draw() {
      var d = (await rpc("vn143_col_leaderboard", { p_game: game })) || [], mid = (me() || {}).id;
      p.set('<p class="vn143-sub">You and your friends, most wins first.</p><select class="vn143-in" data-g="1"><option value="">All games</option>' + Object.keys(names).map(function (k) { return '<option value="' + k + '"' + (k === game ? " selected" : "") + ">" + esc(names[k]) + "</option>"; }).join("") + "</select>" +
        rows(d.map(function (r, i) { return { id: r.user_id, t: (i < 3 ? ["🥇", "🥈", "🥉"][i] + " " : i + 1 + ". ") + esc(r.name) + (r.user_id === mid ? " (you)" : ""), s: r.won + " wins · " + r.played + " played · " + (r.win_rate || 0) + "%", end: r.user_id === mid ? "" : btn("ch", "Challenge", "pri", r.user_id) }; })));
      p.body.querySelector("[data-g]").addEventListener("change", function (e) { game = e.target.value || null; draw().catch(fail); });
    }
    p.on(function (a) { if (a === "ch") { p.close(); try { W.VNColosseum.open(); toast("Pick a game, then send the request to your friend"); } catch (e) { toast("Open VN Colosseum to challenge"); } } });
    await draw();
  });
  K.hubAdd({ g: "Fun", k: "lb", t: "Game leaderboard", s: "Wins among your friends, challenge anyone", open: function () { X.leaderboardOpen(); } });

  /* ================= Year in review (this account, this year) ================= */
  X.yearReview = guard(async function () {
    var c = sb(), m = me(); if (!c || !m) return; var y = new Date().getFullYear(), from = y + "-01-01T00:00:00Z", p = panel("vn143Yr", "Your " + y + " on VNmessenger");
    p.set('<p class="vn143-sub">Counting…</p>');
    var sent = await c.from("messages").select("conversation_id,created_at,message_type", { count: "exact" }).eq("sender_id", m.id).gte("created_at", from).order("created_at", { ascending: false }).limit(5000);
    var data = sent.data || [], total = sent.count != null ? sent.count : data.length, byConv = {}, byMonth = new Array(12).fill(0), media = 0;
    data.forEach(function (r) { byConv[r.conversation_id] = (byConv[r.conversation_id] || 0) + 1; byMonth[new Date(r.created_at).getMonth()]++; if (r.message_type && r.message_type !== "text") media++; });
    var topId = Object.keys(byConv).sort(function (a, b) { return byConv[b] - byConv[a]; })[0], topName = "";
    if (topId) { try { var items = typeof lastLoadedConversationItems !== "undefined" ? lastLoadedConversationItems : []; var it = items.filter(function (x) { return x.conversation && x.conversation.id === topId; })[0]; topName = it ? ((it.other && (it.other.display_name || it.other.username)) || it.conversation.name || "") : ""; } catch (e) {} }
    var bm = byMonth.indexOf(Math.max.apply(null, byMonth)), months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    var calls = 0, stories = 0, won = 0, played = 0;
    try { var r1 = await c.from("stories").select("id", { count: "exact", head: true }).eq("user_id", m.id).gte("created_at", from); stories = r1.count || 0; } catch (e) {}
    try { var lb = (await rpc("vn143_col_leaderboard", { p_game: null })) || []; var mine = lb.filter(function (r) { return r.user_id === m.id; })[0]; if (mine) { won = mine.won; played = mine.played; } } catch (e) {}
    var slides = [["💬", total + " messages", "sent this year" + (total >= 5000 ? " (counted from the latest 5000)" : "")], ["📆", months[bm], "was your busiest month (" + byMonth[bm] + " messages)"], ["⭐", topName || "Your top chat", topId ? byConv[topId] + " messages together" : "Send a few messages first"], ["📷", media + " media", "photos, voice notes and files you sent"], ["📖", stories + " stories", "shared with your people"], ["🎮", won + " wins", played + " games played in VN Colosseum"]], i = 0;
    function draw() { var s = slides[i]; p.set('<div class="vn143-slide"><b>' + s[0] + "</b><b style=\"font-size:26px\">" + esc(s[1]) + "</b><span>" + esc(s[2]) + '</span></div><div class="vn139-row"><button type="button" data-a="pv">‹</button><button type="button" class="pri" data-a="nx">' + (i === slides.length - 1 ? "Start over" : "Next ›") + "</button></div>"); }
    p.on(function (a) { if (a === "nx") i = (i + 1) % slides.length; else i = (i + slides.length - 1) % slides.length; draw(); }); draw();
  });
  K.hubAdd({ g: "Fun", k: "yr", t: "Year in review", s: "Your year in messages, chats and games", open: function () { X.yearReview(); } });

  /* ================= Chat gallery (media, links, files) ================= */
  X.galleryOpen = guard(async function (cv) {
    cv = cv || conv(); if (!cv) { toast("Open a chat first"); return; }
    var p = panel("vn143Gal", "Media, links and files"), tab = "media", c = sb();
    async function draw() {
      var tabs = '<div class="vn143-tabs"><button type="button" data-a="media" class="' + (tab === "media" ? "on" : "") + '">Media</button><button type="button" data-a="links" class="' + (tab === "links" ? "on" : "") + '">Links</button><button type="button" data-a="files" class="' + (tab === "files" ? "on" : "") + '">Files</button></div>', html = "";
      if (tab === "media") {
        var r = await c.from("messages").select("id,message_type,attachment_url,attachment_name").eq("conversation_id", cv.id).eq("is_deleted", false).in("message_type", ["image", "video"]).not("attachment_url", "is", null).order("created_at", { ascending: false }).limit(90);
        html = (r.data || []).length ? '<div class="vn143-grid">' + r.data.map(function (m) { return '<a href="' + esc(m.attachment_url) + '" target="_blank" rel="noopener noreferrer">' + (m.message_type === "video" ? '<video preload="metadata" muted src="' + esc(m.attachment_url) + '#t=0.1"></video>' : '<img loading="lazy" alt="" src="' + esc(m.attachment_url) + '">') + "</a>"; }).join("") + "</div>" : '<p class="vn143-sub">No photos or videos yet.</p>';
      } else if (tab === "links") {
        var r2 = await c.from("messages").select("id,content,created_at").eq("conversation_id", cv.id).eq("is_deleted", false).ilike("content", "%http%").order("created_at", { ascending: false }).limit(120), L = [];
        (r2.data || []).forEach(function (m) { (String(m.content || "").match(/https?:\/\/[^\s<>"]+/g) || []).forEach(function (u) { L.push({ u: u, at: m.created_at }); }); });
        html = rows(L.slice(0, 80).map(function (l) { var h = ""; try { h = new URL(l.u).host; } catch (e) {} return { t: '<a href="' + esc(l.u) + '" target="_blank" rel="noopener noreferrer">' + esc(h || l.u) + "</a>", s: esc(l.u.slice(0, 80)) + " · " + ago(l.at) }; }));
      } else {
        var r3 = await c.from("messages").select("id,attachment_url,attachment_name,attachment_size,created_at,message_type").eq("conversation_id", cv.id).eq("is_deleted", false).not("attachment_url", "is", null).not("message_type", "in", "(image,video)").order("created_at", { ascending: false }).limit(80);
        html = rows((r3.data || []).map(function (m) { return { t: '<a href="' + esc(m.attachment_url) + '" target="_blank" rel="noopener noreferrer">' + esc(m.attachment_name || "File") + "</a>", s: (m.attachment_size ? Math.round(m.attachment_size / 1024) + " KB · " : "") + ago(m.created_at) }; }));
      }
      p.set(tabs + html);
    }
    p.on(function (a) { if (a === "media" || a === "links" || a === "files") { tab = a; draw().catch(fail); } });
    await draw();
  });
  K.chatTools.push({ k: "gal", t: "Media, links and files", s: "Everything shared in this chat", open: function (cv) { X.galleryOpen(cv); } });

  /* ================= Search by meaning (AI picks related words, then the normal message search runs) ================= */
  X.semSearch = guard(async function () {
    if (!on(pref("x_semSearch", true))) { toast("Turn on “Search by meaning” in Settings"); return; }
    var q = (await ask("Describe what you are looking for (e.g. “the place we planned to eat on Friday”)", "")); if (!q) return;
    var p = panel("vn143Sem", "Search by meaning"); p.set('<p class="vn143-sub">Thinking…</p>');
    var words = [];
    try { if (typeof callAI === "function") { var t = await callAI("List 8 short words or phrases (any language, include Hinglish/Telugu/Tamil/Hindi forms in Latin letters if likely) that could appear in a chat message about: \"" + q.replace(/"/g, "'") + "\". Output ONLY a comma separated list.", { temperature: 0.3 }); words = String(typeof t === "string" ? t : (t && t.text) || "").split(/[,\n]/).map(function (s) { return s.replace(/[%_(),"]/g, " ").trim(); }).filter(function (s) { return s.length > 1 && s.length < 30; }).slice(0, 8); } } catch (e) {}
    var base = q.replace(/[%_(),"]/g, " ").split(/\s+/).filter(function (s) { return s.length > 3; }).slice(0, 4); words = words.concat(base).filter(function (v, i, a) { return a.indexOf(v) === i; });
    if (!words.length) { p.set('<p class="vn143-sub">The AI helper is not available right now. Try normal search.</p>'); return; }
    var r = await sb().from("messages").select("id,conversation_id,content,created_at,sender_id").eq("is_deleted", false).or(words.map(function (w) { return "content.ilike.%" + w + "%"; }).join(",")).order("created_at", { ascending: false }).limit(60);
    var score = (r.data || []).map(function (m) { var l = String(m.content || "").toLowerCase(), s = words.filter(function (w) { return l.indexOf(w.toLowerCase()) > -1; }).length; return { m: m, s: s }; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 25);
    p.set('<p class="vn143-sub">Looked for: ' + esc(words.join(", ")) + "</p>" + rows(score.map(function (x) { return { a: "go", id: x.m.conversation_id, t: esc(String(x.m.content || "").slice(0, 90)), s: when(x.m.created_at) + " · " + x.s + " matching word" + (x.s > 1 ? "s" : "") }; })));
    p.on(function (a, n) { if (a === "go") { p.close(); try { openConversation(n.dataset.id); } catch (e) {} } });
  });
  K.hubAdd({ g: "Tools", k: "sem", t: "Search by meaning", s: "Describe it, find the message", open: function () { X.semSearch(); } });

  /* ---------- boot ---------- */
  function boot() {
    watchStories(); startListeningWatch(); loadEvents().then(function () { remind(); }); K.every(function () { loadEvents(); remind(); }, 30000); setTimeout(annivCheck, 3000); setTimeout(paintProfile, 3500);
    var t = 0, mo = new MutationObserver(function () { clearTimeout(t); t = setTimeout(function () { renderCards(D.getElementById("messages")); }, 60); });
    var m = D.getElementById("messages"); if (m) mo.observe(m, { childList: true, subtree: true });
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
})();
