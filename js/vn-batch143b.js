/* vn-batch143b.js — v143 part 3: device and media tools.
   Live location · voicemail · voice room with hand-raise · voice effects + background blur + live captions · crossfade · podcast and audiobook shelf ·
   cast · voice commands · per-person notification sounds · auto-translate · per-chat lock and screenshot shield · Android channels bridge. */
(function () {
  "use strict";
  var K = window.VN143; if (!K || K.b) return; K.b = true;
  var W = K.W, D = K.D, X = K.X, pref = K.pref, ls = K.ls, jget = K.jget, jset = K.jset, toast = K.toast, esc = K.esc, on = K.on, sb = K.sb, me = K.me, conv = K.conv, rpc = K.rpc, fail = K.fail, guard = K.guard,
    panel = K.panel, rows = K.rows, btn = K.btn, ask = K.ask, when = K.when, ago = K.ago;
  function note(t, cv) { var m = me(); return sb().from("messages").insert({ conversation_id: cv, sender_id: m.id, content: t, message_type: "text" }); }

  /* ================= Live location ================= */
  var LOC = { conv: null, watch: 0, last: 0, until: 0, hint: null };
  function tileXY(lat, lng, z) { var n = Math.pow(2, z), r = lat * Math.PI / 180; return { x: (lng + 180) / 360 * n, y: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n }; }
  function mapHtml(list, z, mid) {
    if (!list.length) return '<p class="vn143-sub">Nobody is sharing right now.</p>';
    var c = tileXY(list[0].lat, list[0].lng, z), W0 = 400, H0 = 260, cx = Math.floor(c.x), cy = Math.floor(c.y), tiles = "", n = Math.pow(2, z);
    for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) { var tx = ((cx + dx) % n + n) % n, ty = cy + dy; if (ty < 0 || ty >= n) continue; tiles += '<img alt="" loading="lazy" referrerpolicy="origin" src="https://tile.openstreetmap.org/' + z + "/" + tx + "/" + ty + '.png" style="left:calc(50% + ' + ((cx + dx - c.x) * 256).toFixed(1) + "px);top:calc(50% + " + ((cy + dy - c.y) * 256).toFixed(1) + 'px)">'; }
    var pins = list.map(function (p) { var q = tileXY(p.lat, p.lng, z); return '<div class="vn143-pin" style="left:calc(50% + ' + ((q.x - c.x) * 256).toFixed(1) + "px);top:calc(50% + " + ((q.y - c.y) * 256).toFixed(1) + 'px)"><span>' + esc(p.user_id === mid ? "You" : p.name) + "</span></div>"; }).join("");
    return '<div class="vn143-map" aria-label="Map">' + tiles + pins + '</div><div class="vn143-attr">© OpenStreetMap contributors</div>';
  }
  X.locView = guard(async function (convId) {
    var z = 15, p = panel("vn143LocV", "Live location"), timer = 0, unsub = null, mid = (me() || {}).id;
    async function draw() {
      var d = (await rpc("vn143_loc_get", { p_conv: convId })) || [];
      p.set(mapHtml(d, z, mid) + (d.length ? '<ul class="vn143-list">' + d.map(function (l) { return "<li><div class=\"vn143-tx\"><b>" + esc(l.user_id === mid ? "You" : l.name) + "</b><span>Updated " + ago(l.updated_at) + " · until " + new Date(l.expires_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + (l.speed > 0.5 ? " · " + Math.round(l.speed * 3.6) + " km/h" : "") + '</span></div><div class="vn143-end"><a class="vn143-btn" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps?q=' + l.lat + "," + l.lng + '">Open in Maps</a></div></li>'; }).join("") + "</ul>" : "") +
        '<div class="vn139-row"><button type="button" data-a="zo">−</button><button type="button" data-a="zi">+</button>' + (LOC.conv === convId ? '<button type="button" class="pri" data-a="stop">Stop sharing</button>' : '<button type="button" class="pri" data-a="mine">Share mine</button>') + "</div>");
    }
    p.on(async function (a) { if (a === "zi") z = Math.min(18, z + 1); else if (a === "zo") z = Math.max(10, z - 1); else if (a === "stop") { await locStop(); } else if (a === "mine") { p.close(); X.locOpen(); return; } await draw(); });
    p.onclose = function () { K.unevery(timer); if (unsub) unsub(); };
    await draw(); timer = K.every(function () { if (p.alive()) draw().catch(function () {}); }, 6000); unsub = K.hintSub("loc-" + convId, function () { if (p.alive()) draw().catch(function () {}); });
  });
  async function locStop() {
    if (LOC.watch) { try { navigator.geolocation.clearWatch(LOC.watch); } catch (e) {} } var c = LOC.conv; LOC = { conv: null, watch: 0, last: 0, until: 0 }; ls("vn143_locact", null); paintLocPill();
    if (c) { try { await rpc("vn143_loc_stop", { p_conv: c }); K.hintSend("loc-" + c, { s: 1 }); } catch (e) {} }
  }
  function paintLocPill() {
    var o = D.getElementById("vn143LocPill"); if (!LOC.conv) { if (o) o.remove(); return; } if (o) return;
    var b = K.el("button", "vn143-btn pri", "📍 Sharing location · Stop"); b.id = "vn143LocPill"; b.type = "button"; b.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);top:calc(8px + env(safe-area-inset-top));z-index:var(--z-top);box-shadow:0 2px 10px rgba(0,0,0,.4)"; b.addEventListener("click", function () { locStop(); toast("Stopped sharing"); }); D.body.appendChild(b);
  }
  function locWatch(convId, until) {
    if (!navigator.geolocation) return;
    var every = (+pref("x_locEvery", 5) || 5) * 1000;
    LOC.conv = convId; LOC.until = until; ls("vn143_locact", JSON.stringify({ c: convId, u: until })); paintLocPill();
    LOC.watch = navigator.geolocation.watchPosition(function (pos) {
      if (Date.now() > LOC.until) { locStop(); return; } if (Date.now() - LOC.last < every) return; LOC.last = Date.now();
      var c = pos.coords; rpc("vn143_loc_update", { p_conv: convId, p_lat: c.latitude, p_lng: c.longitude, p_acc: c.accuracy || null, p_heading: c.heading == null || isNaN(c.heading) ? null : c.heading, p_speed: c.speed == null || isNaN(c.speed) ? null : c.speed }).then(function (r) { if (r && r.ok === false && Date.now() > LOC.until) locStop(); K.hintSend("loc-" + convId, {}); }).catch(function () {});
    }, function (err) { toast(err && err.code === 1 ? "Location permission was denied" : "Could not read your location"); locStop(); }, { enableHighAccuracy: on(pref("x_locHighAcc", true)), maximumAge: 4000, timeout: 20000 });
  }
  X.locOpen = guard(async function (cv) {
    cv = cv || conv(); if (!cv) { toast("Open a chat first"); return; }
    if (!navigator.geolocation) { toast("This device cannot share location"); return; }
    var p = panel("vn143Loc", "Share live location");
    p.set('<p class="vn143-sub">People in this chat see where you are on a map and it moves while you travel. It stops by itself. <b>It updates only while VNmessenger stays open</b> on this device.</p><div class="vn139-row"><button type="button" data-a="15">15 minutes</button><button type="button" data-a="60">1 hour</button><button type="button" data-a="480">8 hours</button></div>' + (LOC.conv === cv.id ? '<div class="vn139-row"><button type="button" data-a="stop">Stop sharing</button></div>' : "") + '<div class="vn139-row"><button type="button" data-a="view">See the map</button></div>');
    p.on(async function (a) {
      if (a === "view") { p.close(); X.locView(cv.id); return; } if (a === "stop") { await locStop(); p.close(); return; }
      var mins = +a; p.set('<p class="vn143-sub">Getting your position…</p>');
      var pos = await new Promise(function (res, rej) { navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 20000 }); }).catch(function () { return null; });
      if (!pos) { p.close(); toast("Could not get your location. Check the permission"); return; }
      await locStop(); var r = await rpc("vn143_loc_start", { p_conv: cv.id, p_minutes: mins, p_lat: pos.coords.latitude, p_lng: pos.coords.longitude });
      var m = me(); await note("[vn-loc]" + JSON.stringify({ c: cv.id, u: m.id, n: m.display_name || m.username, e: r.expires_at }), cv.id); locWatch(cv.id, new Date(r.expires_at).getTime()); p.close(); toast("Sharing live location");
    });
  });
  K.chatTools.push({ k: "loc", t: "Share live location", s: "A moving map that stops by itself", open: function (cv) { X.locOpen(cv); } });
  K.hubAdd({ g: "Tools", k: "loc", t: "Live location", s: "Open a chat, then ⋮ → More tools", open: function () { toast("Open a chat, then ⋮ → More tools → Share live location"); } });

  /* ================= Voicemail ================= */
  var VMX = { rec: null };
  X.voicemailRecord = guard(async function (cv) {
    cv = cv || conv(); if (!cv) { toast("Open a chat first"); return; }
    if (!navigator.mediaDevices || typeof MediaRecorder === "undefined") { toast("This browser cannot record audio"); return; }
    var max = +pref("x_vmMax", 60) || 60, p = panel("vn143Vm", "Leave a voicemail"), chunks = [], mr, t0 = 0, tick = 0, blob = null, stream;
    p.set('<p class="vn143-sub">Up to ' + max + ' seconds. They can play it from the chat or the Voicemail list.</p><div class="vn143-slide" style="min-height:120px"><b id="vn143VmT">0:00</b><span id="vn143VmS">Ready</span></div><div class="vn139-row"><button type="button" class="pri" data-a="rec">● Record</button></div>');
    var tEl = function () { return p.body.querySelector("#vn143VmT"); }, sEl = function () { return p.body.querySelector("#vn143VmS"); };
    function stopAll() { K.unevery(tick); try { if (mr && mr.state !== "inactive") mr.stop(); } catch (e) {} try { stream && stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} }
    p.onclose = stopAll;
    p.on(async function (a) {
      if (a === "rec") {
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { toast("Microphone permission needed"); return; }
        var mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].filter(function (m) { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m); })[0] || ""; mr = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : { audioBitsPerSecond: 24000 });
        mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        mr.onstop = function () { blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" }); K.unevery(tick); try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} if (!p.alive()) return; sEl().textContent = "Recorded " + Math.round((Date.now() - t0) / 1000) + " s"; p.body.querySelector(".vn139-row").innerHTML = '<button type="button" data-a="redo">Record again</button><button type="button" class="pri" data-a="send">Send</button>'; var au = K.el("audio"); au.controls = true; au.src = URL.createObjectURL(blob); au.style.cssText = "width:100%;margin-top:8px"; p.body.appendChild(au); };
        mr.start(); t0 = Date.now(); sEl().textContent = "Recording…"; p.body.querySelector(".vn139-row").innerHTML = '<button type="button" class="pri" data-a="stop">■ Stop</button>';
        tick = K.every(function () { var s = Math.floor((Date.now() - t0) / 1000); if (tEl()) tEl().textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); if (s >= max) { try { mr.stop(); } catch (e) {} } }, 250); return;
      }
      if (a === "stop") { try { mr.stop(); } catch (e) {} return; }
      if (a === "redo") { p.close(); X.voicemailRecord(cv); return; }
      if (a === "send" && blob) { var ext = /mp4/.test(blob.type) ? "m4a" : "webm"; sEl().textContent = "Sending…"; var ok = typeof uploadFileToConversation === "function" ? await uploadFileToConversation(cv.id, new File([blob], "voicemail_" + Date.now() + "." + ext, { type: blob.type })) : false; p.close(); toast(ok ? "Voicemail sent" : "Could not send the voicemail"); }
    });
  });
  X.voicemailInbox = guard(async function () {
    var m = me(), c = sb(), p = panel("vn143VmI", "Voicemail"), r = await c.from("messages").select("id,sender_id,conversation_id,attachment_url,created_at").ilike("attachment_name", "voicemail\\_%").neq("sender_id", m.id).eq("is_deleted", false).order("created_at", { ascending: false }).limit(30), list = r.data || [], names = {};
    var ids = list.map(function (x) { return x.sender_id; }).filter(function (v, i, a) { return a.indexOf(v) === i; }); if (ids.length) { var pr = await c.from("profiles").select("id,username,display_name").in("id", ids); (pr.data || []).forEach(function (u) { names[u.id] = u.display_name || u.username; }); }
    var heard = jget("vn143_vmheard", {});
    p.set(list.length ? '<ul class="vn143-list">' + list.map(function (v) { return '<li style="flex-direction:column;align-items:stretch"><div class="vn143-tx"><b>' + (heard[v.id] ? "" : "● ") + esc(names[v.sender_id] || "Someone") + "</b><span>" + ago(v.created_at) + '</span></div><audio controls preload="none" src="' + esc(v.attachment_url) + '" data-id="' + esc(v.id) + '" style="width:100%"></audio></li>'; }).join("") + "</ul>" : '<p class="vn143-sub">No voicemails yet.</p>');
    p.body.addEventListener("play", function (e) { var id = e.target && e.target.dataset && e.target.dataset.id; if (id) { heard[id] = 1; jset("vn143_vmheard", heard); } }, true);
  });
  K.chatTools.push({ k: "vm", t: "Leave a voicemail", s: "Record a short voice message, marked as voicemail", open: function (cv) { X.voicemailRecord(cv); } });
  K.hubAdd({ g: "Tools", k: "vm", t: "Voicemail", s: "Messages left after missed calls", open: function () { X.voicemailInbox(); } });
  /* offer a voicemail when a call is not answered (the app shows “<name> didn't answer.”) */
  (function () {
    var o = W.showToast; if (typeof o !== "function" || o.__v143) return;
    var f = function (msg) {
      var r = o.apply(this, arguments);
      try { if (typeof msg === "string" && /didn.t answer\.?$/i.test(msg) && on(pref("x_vmOffer", true))) { var cid = typeof callState !== "undefined" ? callState.conversationId : null; var cv = conv(); if (cid || cv) setTimeout(async function () { if ((await W.vnConfirm(msg + "\n\nLeave a voicemail?"))) X.voicemailRecord(cid ? { id: cid } : cv); }, 900); } } catch (e) {}
      return r;
    }; f.__v143 = true; try { W.showToast = f; } catch (e) {}
  })();

  /* ================= Voice room with hand-raise (up to 8 people, voice only) ================= */
  var VR = null;
  function iceCfg() { try { return { iceServers: (W.VNTogether && W.VNTogether.iceServers && W.VNTogether.iceServers()) || (typeof ICE_SERVERS !== "undefined" ? ICE_SERVERS : [{ urls: "stun:stun.l.google.com:19302" }]) }; } catch (e) { return { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] }; } }
  X.voiceRoom = guard(async function (cv) {
    cv = cv || conv(); if (!cv) { toast("Open a chat first"); return; } if (VR) { VR.show(); return; }
    var m = me(), c = sb(), stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { toast("Microphone permission needed"); return; }
    var pcs = {}, audios = {}, st = { hand: false, muted: on(pref("x_vrMuteJoin", true)), stage: on(pref("x_vrStage", false)), speakers: [] }, joinedAt = Date.now(), p = panel("vn143Vr", "Voice room"), mid = m.id;
    var ch = c.channel("vn143vr-" + cv.id, { config: { presence: { key: mid }, broadcast: { self: false } } });
    function parts() { var s = ch.presenceState(), out = []; Object.keys(s).forEach(function (k) { var v = s[k][s[k].length - 1]; if (v) out.push(Object.assign({ id: k }, v)); }); return out.sort(function (a, b) { return a.t - b.t; }); }
    function host() { var l = parts(); return l.length ? l[0].id : mid; }
    function canSpeak() { var h = host(), hs = parts().filter(function (x) { return x.id === h; })[0] || st; return !hs.stage || mid === h || (hs.speakers || []).indexOf(mid) > -1; }
    function track() { return Object.assign({ name: m.display_name || m.username, hand: st.hand, t: joinedAt }, mid === host() ? { stage: st.stage, speakers: st.speakers } : {}); }
    function apply() { stream.getAudioTracks().forEach(function (t) { t.enabled = !st.muted && canSpeak(); }); }
    function sig(to, kind, data) { ch.send({ type: "broadcast", event: "sig", payload: { to: to, from: mid, kind: kind, data: data } }); }
    function pcFor(id) {
      if (pcs[id]) return pcs[id]; var pc = new RTCPeerConnection(iceCfg()); pcs[id] = pc;
      stream.getTracks().forEach(function (t) { pc.addTrack(t, stream); });
      pc.onicecandidate = function (e) { if (e.candidate) sig(id, "ice", e.candidate); };
      pc.ontrack = function (e) { var a = audios[id] || (audios[id] = new Audio()); a.autoplay = true; a.srcObject = e.streams[0]; a.play().catch(function () {}); };
      pc.onconnectionstatechange = function () { if (/failed|closed/.test(pc.connectionState)) { try { pc.close(); } catch (er) {} delete pcs[id]; } };
      return pc;
    }
    async function connect(id) { if (mid < id && !pcs[id] && Object.keys(pcs).length < 7) { var pc = pcFor(id), o = await pc.createOffer(); await pc.setLocalDescription(o); sig(id, "offer", o); } }
    ch.on("broadcast", { event: "sig" }, async function (e) {
      var d = e.payload || {}; if (d.to !== mid) return;
      try {
        if (d.kind === "offer") { var pc = pcFor(d.from); await pc.setRemoteDescription(d.data); var an = await pc.createAnswer(); await pc.setLocalDescription(an); sig(d.from, "answer", an); }
        else if (d.kind === "answer" && pcs[d.from]) await pcs[d.from].setRemoteDescription(d.data);
        else if (d.kind === "ice" && pcs[d.from]) await pcs[d.from].addIceCandidate(d.data);
      } catch (er) {}
    });
    ch.on("presence", { event: "sync" }, function () { parts().forEach(function (x) { if (x.id !== mid) connect(x.id); }); Object.keys(pcs).forEach(function (id) { if (!parts().some(function (x) { return x.id === id; })) { try { pcs[id].close(); } catch (e) {} delete pcs[id]; if (audios[id]) { audios[id].srcObject = null; delete audios[id]; } } }); apply(); draw(); });
    function draw() {
      if (!p.alive()) return; var l = parts(), h = host(), isHost = mid === h, hs = l.filter(function (x) { return x.id === h; })[0] || {};
      p.set('<p class="vn143-sub">' + l.length + " in the room" + (hs.stage ? " · stage mode: only speakers are heard" : "") + (!canSpeak() ? " · you are a listener, raise your hand" : "") + '</p><div class="vn143-hand">' + l.map(function (x) { var sp = !hs.stage || x.id === h || (hs.speakers || []).indexOf(x.id) > -1; return '<div class="p' + (sp ? " speak" : "") + '" ' + (isHost && x.id !== mid ? 'data-a="spk" data-id="' + esc(x.id) + '"' : "") + ">" + (x.hand ? "✋ " : "") + esc(x.id === mid ? "You" : x.name) + (x.id === h ? " · host" : "") + "</div>"; }).join("") + "</div>" +
        '<div class="vn139-row"><button type="button" data-a="mute">' + (st.muted ? "🔇 Unmute" : "🎙 Mute") + '</button><button type="button" data-a="hand" class="' + (st.hand ? "pri" : "") + '">✋ ' + (st.hand ? "Lower hand" : "Raise hand") + "</button></div>" + (isHost ? '<div class="vn139-row"><button type="button" data-a="stage">' + (st.stage ? "Turn stage mode off" : "Turn stage mode on") + '</button></div><p class="vn143-sub">Host: tap a person to let them speak or move them back to listening.</p>' : "") + '<div class="vn139-row"><button type="button" class="bad" data-a="leave">Leave room</button></div>');
    }
    function leave() { try { ch.untrack(); c.removeChannel(ch); } catch (e) {} Object.keys(pcs).forEach(function (id) { try { pcs[id].close(); } catch (e) {} }); Object.keys(audios).forEach(function (id) { audios[id].srcObject = null; }); try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} VR = null; }
    p.onclose = function () { VR && (VR.hidden = true); }; VR = { show: function () { VR.hidden = false; X.voiceRoomPanel && X.voiceRoomPanel(); } };
    p.on(async function (a, n) {
      if (a === "mute") { st.muted = !st.muted; apply(); } else if (a === "hand") { st.hand = !st.hand; await ch.track(track()); }
      else if (a === "stage") { st.stage = !st.stage; st.speakers = st.speakers.filter(function () { return true; }); await ch.track(track()); apply(); }
      else if (a === "spk") { var id = n.dataset.id, i = st.speakers.indexOf(id); if (i > -1) st.speakers.splice(i, 1); else st.speakers.push(id); await ch.track(track()); }
      else if (a === "leave") { leave(); p.close(); return; }
      draw();
    });
    ch.subscribe(async function (s) { if (s === "SUBSCRIBED") { await ch.track(track()); apply(); draw(); if (parts().length <= 1) { try { await note("[vn-vr]" + JSON.stringify({ c: cv.id, h: m.display_name || m.username }), cv.id); } catch (e) {} } } });
  });
  X.voiceRoomPanel = function () { toast("You are in a voice room. Open the chat and tap Join again to bring it back"); };
  K.chatTools.push({ k: "vr", t: "Start or join voice room", s: "Talk together. Raise your hand to speak in stage mode", open: function (cv) { X.voiceRoom(cv); } });

  /* ================= Voice effects, background blur, live captions (hooked into getUserMedia) ================= */
  var FXKEEP = [];
  function pitchShift(ctx, ratio) {
    var Wn = 0.09, N = Math.round(ctx.sampleRate * Wn), ramp = ctx.createBuffer(1, N, ctx.sampleRate), win = ctx.createBuffer(1, N, ctx.sampleRate), rd = ramp.getChannelData(0), wd = win.getChannelData(0);
    for (var i = 0; i < N; i++) { rd[i] = ratio < 1 ? (i / N) * Wn * (1 - ratio) : (1 - i / N) * Wn * (ratio - 1); wd[i] = 1 - Math.abs(2 * i / N - 1); }
    var input = ctx.createGain(), output = ctx.createGain();
    [0, Wn / 2].forEach(function (off) {
      var d = ctx.createDelay(1), g = ctx.createGain(), mod = ctx.createBufferSource(), gm = ctx.createBufferSource(); d.delayTime.value = 0; g.gain.value = 0;
      mod.buffer = ramp; mod.loop = true; mod.connect(d.delayTime); gm.buffer = win; gm.loop = true; gm.connect(g.gain);
      input.connect(d); d.connect(g); g.connect(output); mod.start(0, off); gm.start(0, off); FXKEEP.push(mod, gm);
    });
    return { input: input, output: output };
  }
  function applyFx(stream, fx) {
    try {
      var AC = W.AudioContext || W.webkitAudioContext; if (!AC || !stream.getAudioTracks().length) return stream;
      var ctx = new AC(), src = ctx.createMediaStreamSource(stream), dest = ctx.createMediaStreamDestination(), last = src;
      if (fx === "robot") { var g = ctx.createGain(); g.gain.value = 0; var o = ctx.createOscillator(); o.frequency.value = 55; o.type = "sine"; o.connect(g.gain); o.start(); src.connect(g); g.connect(dest); FXKEEP.push(o); }
      else if (fx === "deep" || fx === "chipmunk") { var ps = pitchShift(ctx, fx === "deep" ? 0.75 : 1.5); src.connect(ps.input); ps.output.connect(dest); }
      else if (fx === "echo") { var dl = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain(); dl.delayTime.value = 0.23; fb.gain.value = 0.35; wet.gain.value = 0.45; src.connect(dest); src.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(dest); }
      else if (fx === "radio") { var hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), ws = ctx.createWaveShaper(), cu = new Float32Array(256); hp.type = "highpass"; hp.frequency.value = 600; lp.type = "lowpass"; lp.frequency.value = 3200; for (var i = 0; i < 256; i++) { var x = i / 128 - 1; cu[i] = Math.tanh(3 * x); } ws.curve = cu; src.connect(hp); hp.connect(lp); lp.connect(ws); ws.connect(dest); }
      else { src.connect(dest); }
      var t = dest.stream.getAudioTracks()[0], os = t.stop.bind(t); t.stop = function () { os(); try { stream.getTracks().forEach(function (x) { x.stop(); }); } catch (e) {} try { ctx.close(); } catch (e) {} };
      if (ctx.state === "suspended") ctx.resume().catch(function () {});
      return new MediaStream([t].concat(stream.getVideoTracks()));
    } catch (e) { return stream; }
  }
  (function hookGum() {
    var md = navigator.mediaDevices; if (!md || !md.getUserMedia || md.getUserMedia.__v143) return;
    var og = md.getUserMedia.bind(md);
    var f = async function (c) {
      var fx = pref("x_voiceFx", "off"), blur = on(pref("x_bgBlur", false)), s = await og(c);
      if (c && c.video && blur) { s.getVideoTracks().forEach(function (t) { try { var caps = t.getCapabilities ? t.getCapabilities() : {}; if (caps.backgroundBlur && caps.backgroundBlur.indexOf(true) > -1) t.applyConstraints({ advanced: [{ backgroundBlur: true }] }).catch(function () {}); else if (!W.__vn143blurNote) { W.__vn143blurNote = 1; toast("Background blur is not supported by this browser. Chrome on Android or desktop with the system effect may offer it"); } } catch (e) {} }); }
      if (c && c.audio && fx && fx !== "off" && !(c.video === undefined && W.__vn143noFx)) s = applyFx(s, fx);
      return s;
    }; f.__v143 = true; md.getUserMedia = f;
  })();
  X.fxTest = guard(async function () {
    var fx = pref("x_voiceFx", "off"); if (fx === "off") { toast("Pick an effect first in Settings"); return; }
    var s = await navigator.mediaDevices.getUserMedia({ audio: true }), mr = new MediaRecorder(s), ch = []; mr.ondataavailable = function (e) { ch.push(e.data); };
    mr.onstop = function () { s.getTracks().forEach(function (t) { t.stop(); }); var a = new Audio(URL.createObjectURL(new Blob(ch, { type: mr.mimeType }))); a.play().catch(function () {}); toast("Playing your voice with the “" + fx + "” effect"); };
    toast("Say something for 3 seconds…"); mr.start(); setTimeout(function () { try { mr.stop(); } catch (e) {} }, 3000);
  });
  /* live captions: each person's own speech is recognised on their device and sent over a tiny channel to the other person */
  var CAP = { id: null, ch: null, rec: null, el: null, lines: {} };
  function capShow(who, text) { CAP.lines[who] = text; if (!CAP.el) { CAP.el = K.el("div", "vn143-cap"); D.body.appendChild(CAP.el); } CAP.el.innerHTML = Object.keys(CAP.lines).slice(-2).map(function (k) { return "<span>" + esc(k) + ": " + esc(CAP.lines[k]) + "</span>"; }).join("<br>"); clearTimeout(CAP.t); CAP.t = setTimeout(function () { CAP.lines = {}; if (CAP.el) CAP.el.innerHTML = ""; }, 5000); }
  function capStop() { try { CAP.rec && (CAP.rec.onend = null, CAP.rec.stop()); } catch (e) {} try { CAP.ch && sb().removeChannel(CAP.ch); } catch (e) {} if (CAP.el) { CAP.el.remove(); CAP.el = null; } CAP.id = null; CAP.ch = null; CAP.rec = null; CAP.lines = {}; }
  function capStart() {
    var SR = W.SpeechRecognition || W.webkitSpeechRecognition; if (!SR) { if (!W.__vn143capNote) { W.__vn143capNote = 1; toast("Live captions are not supported in this browser"); } return; }
    var cid = callState.callId, m = me(), name = m.display_name || m.username; CAP.id = cid; CAP.ch = sb().channel("vn143cap-" + cid, { config: { broadcast: { self: false } } });
    CAP.ch.on("broadcast", { event: "c" }, function (e) { var d = e.payload || {}; if (d.t) capShow(d.n || "Them", d.t); }).subscribe();
    var r = new SR(); r.continuous = true; r.interimResults = true; r.lang = pref("x_capLang", "en-IN"); CAP.rec = r;
    r.onresult = function (e) { var t = ""; for (var i = e.resultIndex; i < e.results.length; i++) t += e.results[i][0].transcript; t = t.trim(); if (!t) return; capShow("You", t); try { CAP.ch.send({ type: "broadcast", event: "c", payload: { n: name, t: t.slice(-160) } }); } catch (er) {} };
    r.onend = function () { if (CAP.id === cid && callState.status === "active") { try { r.start(); } catch (er) {} } }; r.onerror = function () {};
    try { r.start(); } catch (e) {}
  }
  K.every(function () {
    try { var live = callState.status === "active" && on(pref("x_liveCaps", false)); if (live && CAP.id !== callState.callId) { capStop(); capStart(); } else if (!live && CAP.id) capStop(); } catch (e) {}
  }, 1500);

  /* ================= Crossfade between songs ================= */
  var XF = { busy: false, ghost: null };
  function xfTick() {
    var secs = +pref("x_crossfade", 0); if (!secs || !W.VNMusic || XF.busy) return;
    try {
      var el = W.VNMusic.curEl && W.VNMusic.curEl(); if (!el || !el.src || el.paused || !isFinite(el.duration) || el.duration < secs * 3) return;
      var rem = el.duration - el.currentTime; if (rem > secs + 0.2 || rem < 0.4) return; var E = W.VNMusic.E; if (!E || !E.q || E.q.length < 2) return;
      XF.busy = true; var vol = el.volume, g = new Audio(el.src); g.volume = vol; g.currentTime = el.currentTime; XF.ghost = g;
      var go = g.play(); if (go && go.catch) go.catch(function () { XF.busy = false; });
      W.VNMusic.next();
      var t0 = Date.now(), tid = 0, step = function () {
        var k = Math.min(1, (Date.now() - t0) / (secs * 1000)), ne = W.VNMusic.curEl && W.VNMusic.curEl();
        try { g.volume = Math.max(0, vol * (1 - k)); } catch (e) {}
        if (ne && ne !== g && k < 1 && !ne.paused) { try { ne.volume = Math.min(vol, vol * k); } catch (e) {} }
        if (k >= 1) { try { g.pause(); g.src = ""; } catch (e) {} if (ne) { try { ne.volume = vol; } catch (e) {} } XF.busy = false; XF.ghost = null; }
      if (k < 1) tid = setTimeout(step, 80); };
      step();
      setTimeout(function () { XF.busy = false; }, secs * 1000 + 3000);
    } catch (e) { XF.busy = false; }
  }
  K.every(xfTick, 250);

  /* ================= Podcast and audiobook shelf (public sources: Apple podcast search, rss2json, Internet Archive LibriVox) ================= */
  var SH = { audio: null, cur: null };
  function shelf() { return jget("vn143_shelf", []); }
  function posOf() { return jget("vn143_shpos", {}); }
  function ensureAudio() {
    if (SH.audio) return SH.audio; var a = new Audio(); a.preload = "metadata"; SH.audio = a;
    a.addEventListener("timeupdate", function () { if (!SH.cur) return; var p = posOf(); if (a.currentTime > 5 && on(pref("x_shelfResume", true))) { p[SH.cur.url] = Math.floor(a.currentTime); var ks = Object.keys(p); if (ks.length > 200) delete p[ks[0]]; jset("vn143_shpos", p); } });
    a.addEventListener("ended", function () { if (SH.cur && SH.cur.next) playEp(SH.cur.next()); });
    return a;
  }
  function playEp(ep) {
    if (!ep) return; var a = ensureAudio(); try { W.VNMusic && W.VNMusic.pause && W.VNMusic.pause(); } catch (e) {}
    SH.cur = ep; a.src = ep.url; a.playbackRate = +pref("x_shelfSpeed", 1) || 1; var pos = on(pref("x_shelfResume", true)) ? posOf()[ep.url] : 0;
    a.addEventListener("loadedmetadata", function once() { a.removeEventListener("loadedmetadata", once); if (pos) try { a.currentTime = pos; } catch (e) {} }); a.play().catch(function () { toast("Tap play to start"); });
    try { if (navigator.mediaSession) { navigator.mediaSession.metadata = new MediaMetadata({ title: ep.title, artist: ep.sub || "", artwork: ep.art ? [{ src: ep.art }] : [] }); var sk = +pref("x_shelfSkip", 15) || 15; navigator.mediaSession.setActionHandler("seekbackward", function () { a.currentTime = Math.max(0, a.currentTime - sk); }); navigator.mediaSession.setActionHandler("seekforward", function () { a.currentTime += sk; }); navigator.mediaSession.setActionHandler("play", function () { a.play(); }); navigator.mediaSession.setActionHandler("pause", function () { a.pause(); }); } } catch (e) {}
  }
  async function jfetch(u) { var r = await fetch(u); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }
  async function searchPods(q) { var j = await jfetch("https://itunes.apple.com/search?media=podcast&limit=15&term=" + encodeURIComponent(q)); return (j.results || []).filter(function (x) { return x.feedUrl; }).map(function (x) { return { kind: "pod", title: x.collectionName, sub: x.artistName, art: x.artworkUrl100 || "", feed: x.feedUrl }; }); }
  async function podEpisodes(feed) { var j = await jfetch("https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(feed)); return (j.items || []).map(function (i) { var u = (i.enclosure && i.enclosure.link) || ""; return { title: i.title, sub: String(i.pubDate || "").slice(0, 10), url: u.replace(/^http:/, "https:"), art: i.thumbnail || (j.feed && j.feed.image) || "" }; }).filter(function (e) { return e.url; }); }
  async function searchBooks(q) { var j = await jfetch("https://archive.org/advancedsearch.php?q=" + encodeURIComponent("collection:librivoxaudio AND title:(" + q.replace(/[()":]/g, " ") + ")") + "&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&rows=15&output=json"); return ((j.response && j.response.docs) || []).map(function (d) { return { kind: "book", title: d.title, sub: [].concat(d.creator || [])[0] || "", art: "https://archive.org/services/img/" + d.identifier, id: d.identifier }; }); }
  async function bookChapters(id) { var j = await jfetch("https://archive.org/metadata/" + encodeURIComponent(id)), f = (j.files || []).filter(function (x) { return /64Kbps MP3|VBR MP3/i.test(x.format || "") && /\.mp3$/i.test(x.name); }); var pref64 = f.filter(function (x) { return /64Kbps/i.test(x.format); }); if (pref64.length) f = pref64; return f.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true }); }).map(function (x, i) { return { title: x.title || "Chapter " + (i + 1), sub: x.length ? Math.round(x.length / 60) + " min" : "", url: "https://archive.org/download/" + encodeURIComponent(id) + "/" + encodeURIComponent(x.name), art: "https://archive.org/services/img/" + id }; }); }
  X.shelfOpen = guard(async function (tab) {
    var p = panel("vn143Sh", "Podcasts and audiobooks"), q = "", res = [], eps = null, head = null;
    function player() { var a = SH.audio; if (!SH.cur || !a) return ""; var sk = +pref("x_shelfSkip", 15) || 15; return '<div class="vn143-player"><b>' + esc(SH.cur.title) + '</b><div class="vn143-sub" style="margin:0">' + esc(SH.cur.sub || "") + '</div><input type="range" min="0" max="1000" value="0" data-r="1" aria-label="Seek"><div class="row"><button type="button" data-a="b">−' + sk + '</button><button type="button" data-a="pp">⏯</button><button type="button" data-a="f">+' + sk + '</button><button type="button" data-a="sp">' + (a.playbackRate || 1) + '×</button><button type="button" data-a="cast">Cast</button></div></div>'; }
    function draw() {
      var tabs = '<div class="vn143-tabs"><button type="button" data-a="t-shelf" class="' + (tab === "shelf" || !tab ? "on" : "") + '">My shelf</button><button type="button" data-a="t-pod" class="' + (tab === "pod" ? "on" : "") + '">Podcasts</button><button type="button" data-a="t-book" class="' + (tab === "book" ? "on" : "") + '">Audiobooks</button></div>', html = "";
      if (eps) html = '<div class="vn139-row" style="margin-top:0"><button type="button" data-a="back">‹ Back</button>' + (head && !shelf().some(function (s) { return (s.feed || s.id) === (head.feed || head.id); }) ? '<button type="button" class="pri" data-a="save">+ Add to shelf</button>' : "") + "</div>" + rows(eps.slice(0, 80).map(function (e, i) { return { a: "ep", id: String(i), t: esc(e.title), s: esc(e.sub || "") + (posOf()[e.url] ? " · resume at " + Math.floor(posOf()[e.url] / 60) + " min" : "") }; }));
      else if (tab === "pod" || tab === "book") html = '<input class="vn143-in" data-q="1" placeholder="' + (tab === "pod" ? "Search podcasts" : "Search free audiobooks (LibriVox)") + '" value="' + esc(q) + '">' + rows(res.map(function (r, i) { return { a: "open", id: String(i), t: esc(r.title), s: esc(r.sub) }; }));
      else html = rows(shelf().map(function (s, i) { return { a: "sopen", id: String(i), t: esc(s.title), s: (s.kind === "pod" ? "Podcast" : "Audiobook") + " · " + esc(s.sub || ""), end: btn("srm", "✕", "bad", String(i)) }; })) + (shelf().length ? "" : '<p class="vn143-sub">Your shelf is empty. Search a podcast or an audiobook and add it.</p>');
      p.set(tabs + html + player());
      var inp = p.body.querySelector("[data-q]"); if (inp) inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { q = inp.value.trim(); if (q.length < 2) return; p.body.insertAdjacentHTML("beforeend", '<p class="vn143-sub">Searching…</p>'); (tab === "pod" ? searchPods(q) : searchBooks(q)).then(function (r) { res = r; draw(); }).catch(function () { toast("Search is not available right now"); draw(); }); } });
      var rg = p.body.querySelector("[data-r]"); if (rg && SH.audio) { rg.oninput = function () { if (isFinite(SH.audio.duration)) SH.audio.currentTime = SH.audio.duration * rg.value / 1000; }; }
    }
    var tmr = K.every(function () { if (!p.alive()) { K.unevery(tmr); return; } var rg = p.body.querySelector("[data-r]"), a = SH.audio; if (rg && a && isFinite(a.duration) && D.activeElement !== rg) rg.value = Math.round(a.currentTime / a.duration * 1000); }, 1000);
    p.on(async function (a, n) {
      if (a === "t-shelf" || a === "t-pod" || a === "t-book") { tab = a.slice(2); eps = null; res = []; draw(); return; }
      if (a === "back") { eps = null; draw(); return; }
      var au = ensureAudio();
      if (a === "pp") { au.paused ? au.play() : au.pause(); return; } if (a === "b") { au.currentTime = Math.max(0, au.currentTime - (+pref("x_shelfSkip", 15) || 15)); return; } if (a === "f") { au.currentTime += (+pref("x_shelfSkip", 15) || 15); return; }
      if (a === "sp") { var sp = [0.8, 1, 1.25, 1.5, 2], nx = sp[(sp.indexOf(au.playbackRate) + 1) % sp.length] || 1; au.playbackRate = nx; try { W.VNX.set("x_shelfSpeed", String(nx)); } catch (e) {} draw(); return; }
      if (a === "cast") { X.castOpen(); return; }
      if (a === "save") { var l = shelf(); l.push(head); jset("vn143_shelf", l); toast("Added to your shelf"); draw(); return; }
      if (a === "srm") { var l2 = shelf(); l2.splice(+n.dataset.id, 1); jset("vn143_shelf", l2); draw(); return; }
      if (a === "ep") { var list = eps, i = +n.dataset.id; playEp({ title: list[i].title, sub: (head && head.title) || "", url: list[i].url, art: list[i].art, next: function () { return list[i + 1] ? (i++, { title: list[i].title, sub: (head && head.title) || "", url: list[i].url, art: list[i].art, next: arguments.callee }) : null; } }); draw(); return; }
      if (a === "open" || a === "sopen") { head = a === "open" ? res[+n.dataset.id] : shelf()[+n.dataset.id]; p.body.insertAdjacentHTML("beforeend", '<p class="vn143-sub">Loading…</p>'); try { eps = head.kind === "pod" ? await podEpisodes(head.feed) : await bookChapters(head.id); if (head.kind === "book") eps.reverse().reverse(); } catch (e) { toast("Could not load that"); eps = null; } draw(); }
    });
    draw();
  });
  K.hubAdd({ g: "Music and listening", k: "shelf", t: "Podcasts and audiobooks", s: "A shelf that remembers where you stopped", open: function () { X.shelfOpen("shelf"); } });

  /* ================= Cast to a speaker or TV ================= */
  X.castOpen = guard(async function () {
    var el = (SH.audio && !SH.audio.paused && SH.audio) || (W.VNMusic && W.VNMusic.curEl && W.VNMusic.curEl()) || SH.audio || D.querySelector("video");
    if (!el || !el.src) { toast("Play something first (a song, podcast or video), then tap Cast"); return; }
    if (el.remote && typeof el.remote.prompt === "function") { try { await el.remote.prompt(); } catch (e) { if (e && e.name === "NotFoundError") toast("No speaker or TV found on this network"); else if (e && e.name !== "NotAllowedError") toast("Casting is not available for this source"); } return; }
    if (typeof el.webkitShowPlaybackTargetPicker === "function") { el.webkitShowPlaybackTargetPicker(); return; }
    toast("This browser cannot cast from the page. In Chrome or Edge open ⋮ → Cast");
  });
  X.castHint = function () { toast("Songs from YouTube play inside YouTube's player: use its own cast button. Local songs, podcasts and audiobooks can be cast here"); };
  K.hubAdd({ g: "Music and listening", k: "cast", t: "Cast to speaker or TV", s: "Chromecast and AirPlay targets near you", open: function () { X.castOpen(); } });

  /* ================= Voice commands ================= */
  function chatsByName(n) { try { var items = typeof lastLoadedConversationItems !== "undefined" ? lastLoadedConversationItems : []; n = n.toLowerCase().trim(); return items.filter(function (it) { var t = String((it.other && (it.other.display_name || it.other.username)) || (it.conversation && it.conversation.name) || "").toLowerCase(); return t && (t === n || t.indexOf(n) > -1); })[0] || null; } catch (e) { return null; } }
  function tab(name) { var m = { chats: "chatsPage", messages: "chatsPage", people: "peoplePage", friends: "peoplePage", profile: "profilePage", me: "profilePage", assistant: "aiPage", ai: "aiPage" }[name]; var b = m && D.querySelector('[data-tab="' + m + '"]'); if (b) { b.click(); return true; } return false; }
  async function runCmd(t) {
    t = String(t || "").toLowerCase().replace(/[.,!?]/g, "").trim(); var m, M = W.VNMusic;
    if ((m = /^(open|go to|show)( my)? (chats|messages|people|friends|profile|me|assistant|ai)$/.exec(t))) return tab(m[3]) ? "Opening " + m[3] : "Could not find " + m[3];
    if ((m = /^(play|put on) (.+)$/.exec(t))) { var ok = await K.playByName(m[2], ""); return ok ? "Playing " + m[2] : "Could not find that song"; }
    if (/^(pause|stop)( music| the music)?$/.test(t)) { M && M.pause(); return "Paused"; } if (/^(resume|continue|play)( music)?$/.test(t)) { M && M.play(); return "Playing"; }
    if (/^(next|skip)( song)?$/.test(t)) { M && M.next(); return "Next song"; } if (/^(previous|back)( song)?$/.test(t)) { M && M.prev(); return "Previous song"; }
    if ((m = /^(volume|turn it) (up|down)$/.exec(t))) { try { var v = (M.P && M.P.vol != null ? M.P.vol : 0.7) + (m[2] === "up" ? 0.15 : -0.15); M.setVol(Math.max(0, Math.min(1, v))); } catch (e) {} return "Volume " + m[2]; }
    if ((m = /^(video call|call|voice call|open chat with|message|text) (.+)$/.exec(t))) { var it = chatsByName(m[2]); if (!it) return "I could not find " + m[2] + " in your chats"; if (on(pref("x_voiceConfirm", true)) && /call/.test(m[1]) && !(await W.vnConfirm((/video/.test(m[1]) ? "Video call " : "Call ") + m[2] + "?"))) return "Cancelled"; await openConversation(it.conversation.id); if (/call/.test(m[1])) setTimeout(function () { startCall(/video/.test(m[1]) ? "video" : "voice"); }, 700); return "Opening " + m[2]; }
    if (/share (my )?(live )?location/.test(t)) { X.locOpen(); return "Location sharing"; } if (/(new|plan|create) (an )?event/.test(t)) { X.eventNew("event"); return "New event"; } if (/(schedule|plan) (a )?call/.test(t)) { X.eventNew("call"); return "Schedule a call"; }
    if (/^(open )?(requests|message requests)$/.test(t)) { X.requestsOpen(); return "Requests"; } if (/^(open )?channels$/.test(t)) { X.channelsOpen("mine"); return "Channels"; } if (/^(open )?(settings|more)$/.test(t)) { X.hub143(); return "More"; }
    return "I did not understand “" + t + "”. Try: play <song>, call <name>, open chats, next song, share location";
  }
  X.voiceCmd = guard(async function () {
    var SR = W.SpeechRecognition || W.webkitSpeechRecognition; if (!SR) { toast("Voice commands need Chrome, Edge or Safari with speech recognition"); return; }
    var p = panel("vn143Vc", "Voice command"); p.set('<div class="vn143-slide" style="min-height:140px"><b>🎙</b><span id="vn143VcS">Listening… say “play Kesariya”, “call Amma”, “open chats”</span></div><div class="vn139-row"><button type="button" data-a="again">Listen again</button></div>');
    var r;
    function listen() {
      try { r && r.abort(); } catch (e) {} r = new SR(); r.lang = pref("x_voiceLang", "en-IN"); r.interimResults = true; r.maxAlternatives = 1; var s = function () { return p.body.querySelector("#vn143VcS"); };
      r.onresult = async function (e) { var t = e.results[e.results.length - 1][0].transcript; if (s()) s().textContent = "“" + t + "”"; if (e.results[e.results.length - 1].isFinal) { var out = await runCmd(t); if (s()) s().textContent = "“" + t + "” → " + out; } };
      r.onerror = function (e) { if (s()) s().textContent = e.error === "not-allowed" ? "Microphone permission was denied" : "Could not hear you. Tap Listen again"; };
      try { r.start(); } catch (e) {}
    }
    p.on(function (a) { if (a === "again") listen(); }); p.onclose = function () { try { r && r.abort(); } catch (e) {} }; listen();
  });
  K.hubAdd({ g: "Tools", k: "voice", t: "Voice commands", s: "Say: play a song, call someone, open a tab", open: function () { X.voiceCmd(); } });

  /* ================= Per-person notification sounds ================= */
  var TONES = { chime: [[880, 90], [1175, 140]], bell: [[1319, 200, "sine"], [988, 220, "sine"]], drop: [[1000, 60], [500, 120]], pop: [[400, 50, "triangle"], [800, 70, "triangle"]], beep: [[760, 80, "square"], [760, 80, "square"]], marimba: [[523, 90, "triangle"], [659, 90, "triangle"], [784, 130, "triangle"]], low: [[330, 150, "sine"]] };
  function playCustom(name) {
    var seq = TONES[name]; if (!seq) return; var AC = W.AudioContext || W.webkitAudioContext; if (!AC) return;
    try { var ctx = new AC(), t = ctx.currentTime, vol = { low: 0.05, med: 0.1, high: 0.2 }[pref("x_soundVol", "med")] || 0.1; seq.forEach(function (n) { var o = ctx.createOscillator(), g = ctx.createGain(); o.type = n[2] || "sine"; o.frequency.value = n[0]; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + n[1] / 1000); o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + n[1] / 1000 + 0.02); t += n[1] / 1000 * 0.9; }); setTimeout(function () { try { ctx.close(); } catch (e) {} }, 1500); } catch (e) {}
  }
  var SND = { last: { c: null, t: 0 } };
  (function hookSound() {
    var o = W.playReceivedSound; if (typeof o !== "function" || o.__v143) return;
    var f = function () {
      var self = this, args = arguments; if (!on(pref("x_sound143", true))) return o.apply(self, args);
      setTimeout(function () { var map = jget("vn143_snd", {}), l = SND.last, tone = l.c && Date.now() - l.t < 2500 ? map[l.c] : null; if (tone === "silent") return; if (tone && TONES[tone]) playCustom(tone); else o.apply(self, args); }, 70);
    }; f.__v143 = true; try { W.playReceivedSound = f; } catch (e) {}
    var c = sb(); if (c && c.channel) { try { c.channel("vn143-in-" + Math.random().toString(36).slice(2, 7)).on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, function (p) { var m = me(); if (p && p.new && m && p.new.sender_id !== m.id) SND.last = { c: p.new.conversation_id, t: Date.now() }; }).subscribe(); } catch (e) {} }
  })();
  X.soundOpen = guard(async function (cv) {
    cv = cv || conv(); if (!cv) { toast("Open a chat first"); return; }
    var map = jget("vn143_snd", {}), p = panel("vn143Snd", "Notification sound");
    function draw() { var cur = map[cv.id] || ""; p.set('<p class="vn143-sub">Plays inside the app when this chat sends you a message. System notifications use your phone’s own sound.</p>' + rows([{ a: "s", id: "", t: "Default" + (cur === "" ? " ✓" : "") }, { a: "s", id: "silent", t: "Silent" + (cur === "silent" ? " ✓" : "") }].concat(Object.keys(TONES).map(function (k) { return { a: "s", id: k, t: k.charAt(0).toUpperCase() + k.slice(1) + (cur === k ? " ✓" : "") }; })))); }
    p.on(function (a, n) { if (a !== "s") return; var k = n.dataset.id; if (k) map[cv.id] = k; else delete map[cv.id]; jset("vn143_snd", map); if (k && k !== "silent") playCustom(k); draw(); }); draw();
  });
  K.chatTools.push({ k: "snd", t: "Notification sound", s: function (cv) { var v = jget("vn143_snd", {})[cv.id]; return v ? "Now: " + v : "Pick a sound for this person"; }, open: function (cv) { X.soundOpen(cv); } });

  /* ================= Auto-translate incoming messages ================= */
  var TR = { cache: {}, q: [], busy: false, det: null, tr: {} };
  function scriptLang(t) { if (/[ऀ-ॿ]/.test(t)) return "hi"; if (/[ఀ-౿]/.test(t)) return "te"; if (/[஀-௿]/.test(t)) return "ta"; if (/[ঀ-৿]/.test(t)) return "bn"; if (/[؀-ۿ]/.test(t)) return "ar"; if (/[Ѐ-ӿ]/.test(t)) return "ru"; if (/[一-鿿]/.test(t)) return "zh"; if (/[぀-ヿ]/.test(t)) return "ja"; if (/[가-힯]/.test(t)) return "ko"; return "en"; }
  async function translateText(text, target) {
    var key = target + "|" + text; if (TR.cache[key] !== undefined) return TR.cache[key];
    var src = scriptLang(text); try { if (W.LanguageDetector && src === "en") { TR.det = TR.det || await W.LanguageDetector.create(); var d = await TR.det.detect(text); if (d && d[0] && d[0].confidence > 0.6) src = d[0].detectedLanguage; } } catch (e) {}
    if (src === target) { TR.cache[key] = null; return null; }
    var out = null;
    try { if (W.Translator) { var k2 = src + ">" + target; TR.tr[k2] = TR.tr[k2] || await W.Translator.create({ sourceLanguage: src, targetLanguage: target }); out = await TR.tr[k2].translate(text); } } catch (e) { out = null; }
    if (!out) { try { var j = await fetch("https://api.mymemory.translated.net/get?q=" + encodeURIComponent(text.slice(0, 450)) + "&langpair=" + src + "|" + target).then(function (r) { return r.json(); }); out = j && j.responseData && j.responseData.translatedText; if (out && /MYMEMORY WARNING|INVALID/i.test(out)) out = null; } catch (e) { out = null; } }
    if (out && out.trim().toLowerCase() === text.trim().toLowerCase()) out = null; TR.cache[key] = out || null; return out;
  }
  function trLang(cv) { var m = jget("vn143_tr", {}); return cv && m[cv.id] ? m[cv.id] : ""; }
  async function trPump() {
    if (TR.busy) return; TR.busy = true;
    while (TR.q.length) { var it = TR.q.shift(), cv = conv(), tg = trLang(cv); if (!tg) { TR.q = []; break; } var o = await translateText(it.text, tg); if (o && it.node.isConnected) { var s = K.el("span", "vn143-tr"); s.textContent = (on(pref("x_trShowOrig", true)) ? "🌐 " : "") + o; it.node.appendChild(s); } }
    TR.busy = false;
  }
  function trScan() {
    var cv = conv(); if (!cv || !trLang(cv)) return;
    D.querySelectorAll("#messages .message-row.theirs .message-text").forEach(function (n) { if (n.dataset.v143tr) return; n.dataset.v143tr = "1"; var t = (n.textContent || "").trim(); if (!t || t.charAt(0) === "[" || t.length > 600 || /^https?:\/\//.test(t)) return; TR.q.push({ node: n, text: t }); }); trPump();
  }
  X.translateOpen = guard(async function (cv) {
    cv = cv || conv(); if (!cv) { toast("Open a chat first"); return; }
    var map = jget("vn143_tr", {}), langs = { en: "English", hi: "Hindi", te: "Telugu", ta: "Tamil", bn: "Bengali", mr: "Marathi", gu: "Gujarati", kn: "Kannada", ml: "Malayalam", ur: "Urdu", es: "Spanish", fr: "French", de: "German", ar: "Arabic", pt: "Portuguese", ru: "Russian", ja: "Japanese", zh: "Chinese" }, p = panel("vn143Tr", "Auto-translate");
    function draw() { p.set('<p class="vn143-sub">Messages you receive in this chat are translated under the original. Text goes to the translation service only while this is on (on-device in Chrome when available).</p>' + rows([{ a: "l", id: "", t: "Off" + (!map[cv.id] ? " ✓" : "") }].concat(Object.keys(langs).map(function (k) { return { a: "l", id: k, t: "Translate to " + langs[k] + (map[cv.id] === k ? " ✓" : "") }; })))); }
    p.on(function (a, n) { if (a !== "l") return; var k = n.dataset.id; if (k) map[cv.id] = k; else delete map[cv.id]; jset("vn143_tr", map); D.querySelectorAll("#messages [data-v143tr]").forEach(function (x) { x.removeAttribute("data-v143tr"); var s = x.querySelector(".vn143-tr"); if (s) s.remove(); }); trScan(); draw(); }); draw();
  });
  K.chatTools.push({ k: "tr", t: function (cv) { return trLang(cv) ? "Auto-translate: " + trLang(cv) : "Auto-translate"; }, s: "Show incoming messages in your language", open: function (cv) { X.translateOpen(cv); } });

  /* ================= Per-chat lock + screenshot shield ================= */
  var LK = { open: {}, shown: null };
  async function hashPin(pin, salt) { var k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]), b = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 120000, hash: "SHA-256" }, k, 256); return Array.prototype.map.call(new Uint8Array(b), function (x) { return x.toString(16).padStart(2, "0"); }).join(""); }
  function locks() { return jget("vn143_locks", {}); }
  X.lockOpen = guard(async function (cv) {
    cv = cv || conv(); if (!cv) { toast("Open a chat first"); return; }
    var L = locks(), has = !!L[cv.id], prot = jget("vn143_shield", {}), p = panel("vn143Lk", "Lock and privacy");
    function draw() { p.set('<p class="vn143-sub">The lock hides this chat behind a PIN on this device and blurs its preview in the chat list. It is a privacy screen, not encryption. A web page cannot block screenshots; in the Android app the shield turns screenshots off for this chat.</p>' + rows([{ a: "pin", t: has ? "Change PIN" : "Set a PIN", s: "4 to 8 digits" }].concat(has ? [{ a: "rm", t: "Remove lock" }] : []).concat([{ a: "shield", t: "Screenshot shield: " + (prot[cv.id] ? "on" : "off"), s: "Blurs this chat when the app is hidden or a screenshot key is pressed" }]))); }
    p.on(async function (a) {
      if (a === "pin") { var v = (await ask("New PIN (4 to 8 digits)", "")); if (!v) return; if (!/^\d{4,8}$/.test(v)) { toast("Use 4 to 8 digits"); return; } var salt = Math.random().toString(36).slice(2), h = await hashPin(v, salt); L[cv.id] = { s: salt, h: h }; jset("vn143_locks", L); has = true; LK.open[cv.id] = Date.now(); toast("Chat locked with your PIN"); }
      else if (a === "rm") { var v2 = (await ask("Enter your PIN to remove the lock", "")); if (!v2) return; if (await hashPin(v2, L[cv.id].s) !== L[cv.id].h) { toast("Wrong PIN"); return; } delete L[cv.id]; jset("vn143_locks", L); has = false; toast("Lock removed"); }
      else if (a === "shield") { prot[cv.id] = !prot[cv.id]; if (!prot[cv.id]) delete prot[cv.id]; jset("vn143_shield", prot); nativeSecure(); }
      lkPaint(); draw();
    }); draw();
  });
  function nativeSecure() { try { var cv = conv(), on_ = !!(cv && jget("vn143_shield", {})[cv.id]); var P = W.Capacitor && W.Capacitor.Plugins && W.Capacitor.Plugins.VNSecure; if (P && P.set) P.set({ on: on_ }); } catch (e) {} }
  function lkPaint() {
    var L = locks(), items = typeof lastLoadedConversationItems !== "undefined" ? lastLoadedConversationItems : []; if (!on(pref("x_lockBlurList", true))) return;
    D.querySelectorAll("#chatList [data-conversation]").forEach(function (li) { li.classList.toggle("vn143-blur", !!L[li.getAttribute("data-conversation")]); });
  }
  function lkCheck() {
    var cv = conv(), L = locks(), host = D.getElementById("messages") && D.getElementById("messages").parentNode, ov = D.getElementById("vn143Lock");
    if (!cv || !L[cv.id]) { if (ov) ov.remove(); LK.shown = null; return; }
    var grace = +pref("x_lockAuto", 0) * 1000, un = LK.open[cv.id]; if (un && (grace === 0 ? true : Date.now() - un < grace) && LK.cur === cv.id) { if (ov) ov.remove(); return; }
    if (un && grace > 0 && Date.now() - un < grace) { if (ov) ov.remove(); LK.cur = cv.id; return; }
    if (ov || !host) return; LK.cur = null; LK.open[cv.id] = 0;
    if (getComputedStyle(host).position === "static") host.style.position = "relative";
    ov = K.el("div", "vn143-lock", "<b style=\"font-size:20px\">🔒 This chat is locked</b><span>Enter your PIN</span><input type=\"password\" inputmode=\"numeric\" maxlength=\"8\" autocomplete=\"off\" aria-label=\"PIN\"><button type=\"button\" class=\"vn143-btn\" data-b=\"1\">Back to chats</button>"); ov.id = "vn143Lock"; host.appendChild(ov);
    var inp = ov.querySelector("input"); inp.focus();
    inp.addEventListener("input", async function () { if (inp.value.length < 4) return; if (await hashPin(inp.value, L[cv.id].s) === L[cv.id].h) { LK.open[cv.id] = Date.now(); LK.cur = cv.id; ov.remove(); } else if (inp.value.length >= 8 || inp.value.length === 4 && false) { inp.value = ""; toast("Wrong PIN"); } });
    inp.addEventListener("keydown", async function (e) { if (e.key === "Enter") { if (await hashPin(inp.value, L[cv.id].s) === L[cv.id].h) { LK.open[cv.id] = Date.now(); LK.cur = cv.id; ov.remove(); } else { inp.value = ""; toast("Wrong PIN"); } } });
    ov.querySelector("[data-b]").addEventListener("click", function () { var b = D.getElementById("backChat"); if (b) b.click(); ov.remove(); });
  }
  function shield(hide) { var cv = conv(); if (!cv || !jget("vn143_shield", {})[cv.id]) return; var m = D.getElementById("messages"); if (m) m.style.filter = hide ? "blur(18px)" : ""; }
  D.addEventListener("visibilitychange", function () { shield(D.hidden); }); W.addEventListener("blur", function () { shield(true); }); W.addEventListener("focus", function () { shield(false); });
  D.addEventListener("keyup", function (e) { if (e.key === "PrintScreen") { shield(true); try { navigator.clipboard.writeText(""); } catch (er) {} setTimeout(function () { shield(false); }, 1500); } });
  K.every(function () { lkCheck(); lkPaint(); nativeSecure(); }, 500);
  K.chatTools.push({ k: "lock", t: "Lock and screenshot shield", s: "PIN for this chat, hide its preview", open: function (cv) { X.lockOpen(cv); } });

  /* ================= Android notification channels (bridge to the native plugin) ================= */
  X.channelsNative = guard(async function () {
    var P = W.Capacitor && W.Capacitor.Plugins && W.Capacitor.Plugins.VNChannels;
    if (!P) { toast("Notification channels exist only in the Android app (see native/android)"); return; }
    try { await P.ensure(); await P.openSettings({ channel: "messages" }); } catch (e) { toast("Could not open the channel settings"); }
  });
  (function nativeInit() { try { var P = W.Capacitor && W.Capacitor.Plugins && W.Capacitor.Plugins.VNChannels; if (P && P.ensure) P.ensure(); } catch (e) {} })();

  /* cards for live location and voice room (drawn by part 2's observer) */
  K.cardMore = function (t) {
    if (t.indexOf("[vn-loc]") === 0) { try { var j = JSON.parse(t.slice(8)); return { t: "loc", j: j, html: '<div class="vn143-card"><b>📍 ' + esc(j.n || "Someone") + " is sharing live location</b><small>" + (j.e && new Date(j.e) < new Date() ? "Ended" : "Until " + new Date(j.e).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })) + '</small><button class="vn143-btn pri" data-c="view">View map</button></div>' }; } catch (e) { return null; } }
    if (t.indexOf("[vn-vr]") === 0) { try { var v = JSON.parse(t.slice(7)); return { t: "vr", j: v, html: '<div class="vn143-card"><b>🎙 ' + esc(v.h || "Someone") + " started a voice room</b><small>Tap to join. Raise your hand to speak.</small>" + '<button class="vn143-btn pri" data-c="join">Join</button></div>' }; } catch (e) { return null; } }
    return null;
  };
  K.cardClick = function (c, a) { if (c.t === "loc" && a === "view") X.locView(c.j.c); else if (c.t === "vr" && a === "join") X.voiceRoom({ id: c.j.c }); };

  /* resume a live-location session after a reload while it is still valid */
  setTimeout(function () { try { var s = JSON.parse(ls("vn143_locact") || "null"); if (s && s.u > Date.now() && navigator.geolocation) locWatch(s.c, s.u); else ls("vn143_locact", null); } catch (e) {} }, 2500);
  var mo = new MutationObserver(function () { clearTimeout(mo.t); mo.t = setTimeout(trScan, 150); });
  function bootB() { var m = D.getElementById("messages"); if (m) mo.observe(m, { childList: true, subtree: true }); }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", bootB); else bootB();
})();
