/* vn-batch141.js — v141 batch 3: Scheduled messages, Saved notes, Birthdays, Daily digest, Document scanner.
   Local to this device. Scheduled messages are sent only while the app is open. */
(function () {
  "use strict";
  var W = window, D = document, X = (W.VN135X = W.VN135X || {});
  function pref(k, d) { try { var v = W.VNX && W.VNX.get(k); return v === undefined || v === null ? d : v; } catch (e) { return d; } }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; }
  function jget(k, d) { try { return JSON.parse(ls(k)) || d; } catch (e) { return d; } }
  function jset(k, v) { ls(k, JSON.stringify(v)); }
  function toast(m) { try { if (typeof showToast === "function") showToast(m); } catch (e) {} }
  function el(t, c, h) { var e = D.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function on(v) { return v === true || v === "on"; }
  function sheet(id, inner) {
    var o = D.getElementById(id); if (o) o.remove();
    var b = el("div", "vn139-back"); b.id = id; b.innerHTML = '<div class="vn139-box" role="dialog" aria-modal="true">' + inner + "</div>";
    b.addEventListener("click", function (e) { if (e.target === b || (e.target.closest && e.target.closest("[data-close]"))) b.remove(); });
    D.body.appendChild(b); return b;
  }
  function when(ts) { return new Date(ts).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
  function atHour(h, plusDays) { var d = new Date(); d.setDate(d.getDate() + (plusDays || 0)); d.setHours(h, 0, 0, 0); if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); return d.getTime(); }

  /* ================= Scheduled messages ================= */
  var schT = 0, pressT = 0, swallow = false;
  function sched() { return jget("vn141_sched", []); }
  function schedAdd(at) {
    var inp = D.getElementById("messageInput"), text = inp && inp.value.trim();
    if (!text) { toast("Type a message first"); return; }
    if (typeof currentConversation === "undefined" || !currentConversation || typeof currentProfile === "undefined" || !currentProfile) return;
    var a = sched(); a.push({ id: Date.now(), cid: currentConversation.id, uid: currentProfile.id, text: text.slice(0, 4000), at: at });
    jset("vn141_sched", a); inp.value = ""; inp.dispatchEvent(new Event("input", { bubbles: true }));
    if (on(pref("x_schedConfirm", true))) toast("Scheduled for " + when(at) + " (the app must be open)");
    schedTick();
  }
  function schedMenu() {
    var def = String(pref("x_schedDefault", "tonight"));
    var opts = [["hour", "In 1 hour", Date.now() + 36e5], ["tonight", "Tonight 9 pm", atHour(21)], ["morning", "Tomorrow 9 am", atHour(9, 1)], ["custom", "Pick a time…", 0]];
    var b = sheet("vn141Sched", "<h3>Send later</h3><ul class=\"vn140-list vn141-pick\">" + opts.map(function (o) { return '<li data-k="' + o[0] + '"' + (o[0] === def ? ' class="def"' : "") + "><b>" + o[1] + "</b>" + (o[2] ? "<span>" + when(o[2]) + "</span>" : "") + "</li>"; }).join("") + '</ul><div class="vn139-row"><button type="button" data-close="1">Cancel</button></div>');
    b.addEventListener("click", async function (e) {
      var li = e.target.closest("li[data-k]"); if (!li) return; var k = li.dataset.k;
      if (k === "custom") { var v = (await W.vnPrompt("Send at… e.g. 6pm, 14:30, 2h, tomorrow 9am", "6pm")); if (!v) return; var t = parseWhen(v); if (!t) { toast("Could not understand that time"); return; } b.remove(); schedAdd(t); return; }
      b.remove(); schedAdd(opts.filter(function (o) { return o[0] === k; })[0][2]);
    });
  }
  function parseWhen(s) {
    s = String(s).trim().toLowerCase(); var m;
    if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?)$/))) return Date.now() + (+m[1]) * 36e5;
    if ((m = s.match(/^(\d+)\s*(m|min|mins|minutes?)$/))) return Date.now() + (+m[1]) * 6e4;
    if ((m = s.match(/^(tomorrow\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/))) {
      var d = new Date(), h = +m[2]; if (m[4] === "pm" && h < 12) h += 12; if (m[4] === "am" && h === 12) h = 0;
      d.setHours(h, +m[3] || 0, 0, 0); if (m[1] || d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); return d.getTime();
    }
    return 0;
  }
  async function schedSend(r) {
    try {
      var c = typeof supabaseClient !== "undefined" ? supabaseClient : W.supabaseClient;
      var res = await c.from("messages").insert({ conversation_id: r.cid, sender_id: r.uid, content: r.text, message_type: "text" });
      if (res && res.error) throw res.error;
      jset("vn141_sched", sched().filter(function (x) { return x.id !== r.id; })); toast("Scheduled message sent");
    } catch (e) { r.tries = (r.tries || 0) + 1; r.at = Date.now() + 60000; if (r.tries > 5) { jset("vn141_sched", sched().filter(function (x) { return x.id !== r.id; })); toast("A scheduled message could not be sent"); } else jset("vn141_sched", sched().map(function (x) { return x.id === r.id ? r : x; })); }
  }
  function schedTick() {
    clearTimeout(schT); if (!on(pref("x_schedOn", true))) return;
    var a = sched(), now = Date.now(), due = a.filter(function (r) { return r.at <= now; });
    if (due.length && navigator.onLine) { Promise.all(due.map(schedSend)).then(function () { schT = setTimeout(schedTick, 2000); }); return; }
    var next = a.reduce(function (m, r) { return Math.min(m, r.at); }, Infinity);
    schT = setTimeout(schedTick, Math.max(1500, Math.min(next - now, 30000)));
  }
  function hookSend() {
    var b = D.getElementById("sendBtn"); if (!b || b.__vn141) return; b.__vn141 = 1;
    b.addEventListener("pointerdown", function () {
      if (!on(pref("x_schedOn", true))) return; clearTimeout(pressT);
      pressT = setTimeout(function () { var i = D.getElementById("messageInput"); if (i && i.value.trim()) { swallow = true; try { navigator.vibrate && navigator.vibrate(15); } catch (e) {} schedMenu(); } }, 550);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { b.addEventListener(n, function () { clearTimeout(pressT); }); });
    b.addEventListener("click", function (e) { if (swallow) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  }
  X.schedList = function () {
    var a = sched().sort(function (x, y) { return x.at - y.at; });
    var b = sheet("vn141List", "<h3>Scheduled messages</h3><ul class=\"vn140-list\">" + (a.length ? a.map(function (r) { return "<li><b>" + esc(r.text.slice(0, 80)) + "</b><span>" + when(r.at) + ' <button type="button" class="vn140-del" data-id="' + r.id + '">Delete</button></span></li>'; }).join("") : "<li><span>Nothing scheduled. Type a message, then press and hold the send button.</span></li>") + '</ul><div class="vn139-row"><button type="button" data-close="1">Close</button></div>');
    b.addEventListener("click", function (e) { var d = e.target.closest(".vn140-del"); if (d) { jset("vn141_sched", sched().filter(function (r) { return String(r.id) !== d.dataset.id; })); b.remove(); X.schedList(); } });
  };
  X.schedClear = function () { ls("vn141_sched", null); toast("Scheduled messages deleted"); };

  /* ================= Saved notes ================= */
  function notes() { return jget("vn141_notes", []); }
  X.notesAdd = async function (preset) { var t = typeof preset === "string" ? preset : (await W.vnPrompt("Save a note, link or idea", "")); if (!t) return; var a = notes(); a.unshift({ id: Date.now(), t: String(t).slice(0, 2000), at: Date.now() }); jset("vn141_notes", a.slice(0, 500)); toast("Saved"); };
  X.notesOpen = function () {
    var a = notes(); if (String(pref("x_notesSort", "new")) === "old") a = a.slice().reverse();
    var b = sheet("vn141Notes", "<h3>Saved notes</h3><ul class=\"vn140-list\">" + (a.length ? a.map(function (n) { return "<li><b>" + esc(n.t.slice(0, 300)).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>') + "</b><span>" + when(n.at) + ' <button type="button" class="vn140-del" data-a="copy" data-id="' + n.id + '">Copy</button><button type="button" class="vn140-del" data-id="' + n.id + '">Delete</button></span></li>'; }).join("") : "<li><span>No notes yet.</span></li>") + '</ul><div class="vn139-row"><button type="button" data-close="1">Close</button><button type="button" class="pri" data-a="add">Add note</button></div>');
    b.addEventListener("click", function (e) {
      var d = e.target.closest(".vn140-del"), n; if (d && d.dataset.a === "copy") { n = notes().filter(function (x) { return String(x.id) === d.dataset.id; })[0]; try { navigator.clipboard.writeText(n.t); toast("Copied"); } catch (er) {} return; }
      if (d) { jset("vn141_notes", notes().filter(function (x) { return String(x.id) !== d.dataset.id; })); b.remove(); X.notesOpen(); }
      if (e.target.closest("[data-a=add]")) { b.remove(); X.notesAdd(); if (on(pref("x_notesReopen", true))) X.notesOpen(); }
    });
  };
  X.notesClear = async function () { if ((await W.vnConfirm("Delete all saved notes?", { danger: true, confirmText: "Delete" }))) { ls("vn141_notes", null); toast("Notes deleted"); } };
  X.notesCopyAll = function () { try { navigator.clipboard.writeText(notes().map(function (n) { return n.t; }).join("\n\n")); toast("All notes copied"); } catch (e) { toast("Could not copy"); } };

  /* ================= Birthdays ================= */
  function bdays() { return jget("vn141_bday", []); }
  X.bdayAdd = async function () {
    var n = (await W.vnPrompt("Whose birthday?", "")); if (!n) return; var d = (await W.vnPrompt("Date as day/month, e.g. 14/3", "")); if (!d) return;
    var m = d.match(/^(\d{1,2})[\/\-.](\d{1,2})$/); if (!m || +m[1] > 31 || +m[2] > 12 || +m[1] < 1 || +m[2] < 1) { toast("Use day/month, like 14/3"); return; }
    var a = bdays(); a.push({ id: Date.now(), n: n.slice(0, 40), d: +m[1], m: +m[2] }); jset("vn141_bday", a); toast("Birthday saved");
  };
  X.bdayList = function () {
    var a = bdays().sort(function (x, y) { return daysUntil(x) - daysUntil(y); });
    var b = sheet("vn141Bday", "<h3>Birthdays</h3><ul class=\"vn140-list\">" + (a.length ? a.map(function (r) { var u = daysUntil(r); return "<li><b>" + esc(r.n) + "</b><span>" + r.d + "/" + r.m + " · " + (u === 0 ? "today" : u === 1 ? "tomorrow" : "in " + u + " days") + ' <button type="button" class="vn140-del" data-id="' + r.id + '">Delete</button></span></li>'; }).join("") : "<li><span>No birthdays saved.</span></li>") + '</ul><div class="vn139-row"><button type="button" data-close="1">Close</button><button type="button" class="pri" data-a="add">Add</button></div>');
    b.addEventListener("click", function (e) { var d = e.target.closest(".vn140-del"); if (d) { jset("vn141_bday", bdays().filter(function (r) { return String(r.id) !== d.dataset.id; })); b.remove(); X.bdayList(); } if (e.target.closest("[data-a=add]")) { b.remove(); X.bdayAdd(); } });
  };
  function daysUntil(r) { var n = new Date(); n.setHours(0, 0, 0, 0); var t = new Date(n.getFullYear(), r.m - 1, r.d); if (t < n) t.setFullYear(n.getFullYear() + 1); return Math.round((t - n) / 864e5); }
  function bdayDue() {
    if (!on(pref("x_bdayOn", true))) return [];
    var ahead = +pref("x_bdayAhead", 0) || 0;
    return bdays().filter(function (r) { var u = daysUntil(r); return u === 0 || (ahead && u === ahead); });
  }
  async function bdayNotify() {
    var due = bdayDue(); if (!due.length) return; var key = "vn141_bday_seen", today = new Date().toDateString();
    if (ls(key) === today) return; if (new Date().getHours() < (+pref("x_bdayHour", 9) || 9)) return; ls(key, today);
    var txt = due.map(function (r) { return daysUntil(r) === 0 ? r.n + "’s birthday is today" : r.n + "’s birthday is " + (daysUntil(r) === 1 ? "tomorrow" : "in " + daysUntil(r) + " days"); }).join(". ");
    try { var reg = W.Notification && Notification.permission === "granted" && navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null; if (reg && reg.showNotification) { await reg.showNotification("Birthday 🎂", { body: txt, tag: "vn-bday", icon: "/icons/icon-192.png" }); return; } } catch (e) {}
    toast("🎂 " + txt);
  }

  /* ================= Daily digest ================= */
  function digestText() {
    var parts = [], un = W.__vnUnread || 0;
    if (on(pref("x_digestUnread", true))) parts.push(un ? un + " chat" + (un > 1 ? "s" : "") + " with unread messages" : "No unread chats");
    if (on(pref("x_digestBday", true))) { var b = bdays().filter(function (r) { return daysUntil(r) === 0; }); if (b.length) parts.push("Birthday today: " + b.map(function (r) { return r.n; }).join(", ")); }
    var rem = jget("vn140_rem", []).filter(function (r) { var d = new Date(r.at), n = new Date(); return d.toDateString() === n.toDateString(); }); if (rem.length && on(pref("x_digestRem", true))) parts.push(rem.length + " reminder" + (rem.length > 1 ? "s" : "") + " today");
    var sc = sched(); if (sc.length) parts.push(sc.length + " scheduled message" + (sc.length > 1 ? "s" : ""));
    return parts;
  }
  X.digestNow = function () {
    var h = new Date().getHours(), hi = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening", p = digestText();
    sheet("vn141Digest", "<h3>" + hi + "</h3><ul class=\"vn140-list\">" + (p.length ? p : ["Nothing to show"]).map(function (x) { return "<li><b>" + esc(x) + "</b></li>"; }).join("") + '</ul><div class="vn139-row"><button type="button" class="pri" data-close="1">Got it</button></div>');
  };
  function digestAuto() {
    var m = String(pref("x_digestWhen", "off")); if (m === "off" || navigator.webdriver) return;
    var today = new Date().toDateString(), h = new Date().getHours();
    if (ls("vn141_digest_seen") === today) return; if (m === "morning" && (h < 5 || h > 11)) return; if (m === "evening" && h < 17) return;
    ls("vn141_digest_seen", today); X.digestNow();
  }

  /* ================= Document scanner ================= */
  var SC = [];
  function drawPage(img, mode, maxSide) {
    var s = Math.min(1, maxSide / Math.max(img.width, img.height)), w = Math.round(img.width * s), h = Math.round(img.height * s);
    var c = D.createElement("canvas"); c.width = w; c.height = h; var g = c.getContext("2d"); g.drawImage(img, 0, 0, w, h);
    if (mode !== "colour") {
      var d = g.getImageData(0, 0, w, h), px = d.data, i, l, sum = 0;
      for (i = 0; i < px.length; i += 4) { l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; px[i] = px[i + 1] = px[i + 2] = l; sum += l; }
      var mean = sum / (px.length / 4), lo = Math.max(0, mean - 70);
      for (i = 0; i < px.length; i += 4) {
        var v = px[i]; if (mode === "bw") v = v < mean * 0.82 ? 0 : 255; else v = Math.max(0, Math.min(255, (v - lo) * (255 / Math.max(60, 255 - lo)) * 1.05));   /* "grey" = whiten the paper, keep ink */
        px[i] = px[i + 1] = px[i + 2] = v;
      }
      g.putImageData(d, 0, 0);
    }
    return c;
  }
  function blobOf(c, q) { return new Promise(function (r) { c.toBlob(r, "image/jpeg", q); }); }
  async function makePdf(pages, a4) {
    var enc = new TextEncoder(), chunks = [], offs = [], len = 0;
    function put(x) { var u = typeof x === "string" ? enc.encode(x) : x; chunks.push(u); len += u.length; }
    function obj(n, body) { offs[n] = len; put(n + " 0 obj\n"); put(body); put("\nendobj\n"); }
    put("%PDF-1.4\n"); var n = pages.length, kids = [];
    for (var i = 0; i < n; i++) kids.push((3 + i * 3) + " 0 R");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>"); obj(2, "<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + n + " >>");
    for (i = 0; i < n; i++) {
      var p = pages[i], pw = a4 ? 595 : Math.round(p.w * 0.75), ph = a4 ? 842 : Math.round(p.h * 0.75), dw = pw, dh = ph, ox = 0, oy = 0;
      if (a4) { var sc = Math.min(pw / p.w, ph / p.h); dw = p.w * sc; dh = p.h * sc; ox = (pw - dw) / 2; oy = (ph - dh) / 2; }
      var pg = 3 + i * 3, ct = pg + 1, im = pg + 2, stream = "q " + dw.toFixed(1) + " 0 0 " + dh.toFixed(1) + " " + ox.toFixed(1) + " " + oy.toFixed(1) + " cm /Im0 Do Q";
      obj(pg, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + pw + " " + ph + "] /Contents " + ct + " 0 R /Resources << /XObject << /Im0 " + im + " 0 R >> >> >>");
      obj(ct, "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream");
      offs[im] = len; put(im + " 0 obj\n<< /Type /XObject /Subtype /Image /Width " + p.w + " /Height " + p.h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + p.bytes.length + " >>\nstream\n"); put(p.bytes); put("\nendstream\nendobj\n");
    }
    var total = 3 + n * 3, xr = len; put("xref\n0 " + total + "\n0000000000 65535 f \n");
    for (i = 1; i < total; i++) put(("0000000000" + offs[i]).slice(-10) + " 00000 n \n");
    put("trailer\n<< /Size " + total + " /Root 1 0 R >>\nstartxref\n" + xr + "\n%%EOF"); return new Blob(chunks, { type: "application/pdf" });
  }
  async function scanFinish() {
    if (!SC.length) return; var mode = String(pref("x_scanMode", "grey")), q = { low: 0.6, mid: 0.8, high: 0.92 }[String(pref("x_scanQuality", "mid"))] || 0.8, a4 = String(pref("x_scanSize", "a4")) === "a4", pages = [];
    toast("Making PDF…");
    for (var i = 0; i < SC.length; i++) { var c = drawPage(SC[i], mode, 2000), bl = await blobOf(c, q); pages.push({ w: c.width, h: c.height, bytes: new Uint8Array(await bl.arrayBuffer()) }); }
    var pdf = await makePdf(pages, a4), name = "scan-" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-") + ".pdf", file = new File([pdf], name, { type: "application/pdf" });
    SC = [];
    if (on(pref("x_scanShare", true)) && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    var a = el("a"); a.href = URL.createObjectURL(pdf); a.download = name; D.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000); toast("PDF saved");
  }
  X.scanOpen = function () {
    SC = []; var inp = el("input"); inp.type = "file"; inp.accept = "image/*"; inp.multiple = true; inp.setAttribute("capture", "environment"); inp.style.display = "none"; D.body.appendChild(inp);
    inp.addEventListener("change", async function () {
      var fs = Array.prototype.slice.call(inp.files || []); inp.remove(); if (!fs.length) return;
      for (var i = 0; i < fs.length; i++) { try { var bm = await createImageBitmap(fs[i]); SC.push(bm); } catch (e) {} }
      var b = sheet("vn141Scan", "<h3>Scan to PDF</h3><p>" + SC.length + " page" + (SC.length > 1 ? "s" : "") + " ready</p><div class=\"vn139-row\"><button type=\"button\" data-a=\"more\">Add pages</button><button type=\"button\" class=\"pri\" data-a=\"pdf\">Make PDF</button></div><div class=\"vn139-row\"><button type=\"button\" data-close=\"1\">Cancel</button></div>");
      b.addEventListener("click", function (e) {
        var a = e.target.closest("[data-a]"); if (!a) return;
        if (a.dataset.a === "pdf") { b.remove(); scanFinish(); }
        if (a.dataset.a === "more") { var keep = SC; b.remove(); var i2 = el("input"); i2.type = "file"; i2.accept = "image/*"; i2.multiple = true; i2.setAttribute("capture", "environment"); i2.style.display = "none"; D.body.appendChild(i2); i2.addEventListener("change", async function () { var f2 = Array.prototype.slice.call(i2.files || []); i2.remove(); for (var j = 0; j < f2.length; j++) { try { keep.push(await createImageBitmap(f2[j])); } catch (er) {} } SC = keep; X.__scanAgain(); }); i2.click(); }
      });
    });
    D.body.appendChild(inp); inp.click();
  };
  X.__scanAgain = function () {
    var b = sheet("vn141Scan", "<h3>Scan to PDF</h3><p>" + SC.length + " pages ready</p><div class=\"vn139-row\"><button type=\"button\" class=\"pri\" data-a=\"pdf\">Make PDF</button></div><div class=\"vn139-row\"><button type=\"button\" data-close=\"1\">Cancel</button></div>");
    b.addEventListener("click", function (e) { if (e.target.closest("[data-a=pdf]")) { b.remove(); scanFinish(); } });
  };
  W.VNScan = { makePdf: makePdf, drawPage: drawPage };

  function boot() { hookSend(); setTimeout(hookSend, 3000); setTimeout(hookSend, 8000); schedTick(); setTimeout(bdayNotify, 6000); setTimeout(digestAuto, 7000); }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
})();
