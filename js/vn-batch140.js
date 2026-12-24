/* vn-batch140.js — v140 batch 2: Quiet hours, Usage dashboard, Diagnostics, Car mode, Error log, Reminders.
   Device-local only. Options come from tools/gen-extras135.py; actions register on window.VN135X. */
(function () {
  "use strict";
  var W = window, D = document, X = (W.VN135X = W.VN135X || {});
  function pref(k, d) { try { var v = W.VNX && W.VNX.get(k); return v === undefined || v === null ? d : v; } catch (e) { return d; } }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; }
  function jget(k, d) { try { return JSON.parse(ls(k)) || d; } catch (e) { return d; } }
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
  function mb(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; }

  /* ================= Quiet hours (in-app alerts; server push is not filtered) ================= */
  function minutes(s) { var p = String(s).split(":"); return (+p[0] || 0) * 60 + (+p[1] || 0); }
  function quietNow() {
    if (!on(pref("x_quietOn", false))) return false;
    var d = new Date(), day = d.getDay(), days = String(pref("x_quietDays", "all"));
    if (days === "weekdays" && (day === 0 || day === 6)) return false;
    if (days === "weekends" && day > 0 && day < 6) return false;
    var n = d.getHours() * 60 + d.getMinutes(), a = minutes(pref("x_quietFrom", "22:00")), b = minutes(pref("x_quietTo", "07:00"));
    return a === b ? false : a < b ? n >= a && n < b : n >= a || n < b;
  }
  W.VNQuiet = {
    active: function (msg) {
      if (!quietNow()) return false;
      var t = String((msg && (msg.message_type || msg.type)) || "");
      if (on(pref("x_quietCalls", true)) && /call/i.test(t)) return false;
      return true;
    },
    now: quietNow
  };

  /* ================= Usage dashboard ================= */
  async function usage() {
    var o = { used: 0, quota: 0, caches: [], ls: 0 };
    try { var e = await navigator.storage.estimate(); o.used = e.usage || 0; o.quota = e.quota || 0; } catch (e2) {}
    try { var names = await caches.keys(); for (var i = 0; i < names.length; i++) { var c = await caches.open(names[i]), ks = await c.keys(); o.caches.push({ name: names[i], n: ks.length, shell: /shell/.test(names[i]) }); } } catch (e3) {}
    try { for (var k in localStorage) if (Object.prototype.hasOwnProperty.call(localStorage, k)) o.ls += (k.length + (localStorage[k] || "").length) * 2; } catch (e4) {}
    return o;
  }
  async function cleanCaches() {
    var n = 0; try { var names = await caches.keys(); for (var i = 0; i < names.length; i++) if (!/shell/.test(names[i])) { await caches.delete(names[i]); n++; } } catch (e) {}
    return n;
  }
  X.usageClean = async function () { var n = await cleanCaches(); toast(n ? "Cleared " + n + " cache" + (n > 1 ? "s" : "") : "Nothing to clear"); };
  X.usageOpen = async function () {
    var u = await usage(), pct = u.quota ? Math.min(100, Math.round(u.used / u.quota * 100)) : 0;
    var b = sheet("vn140Usage", "<h3>Storage</h3><div class=\"vn140-bar\"><i style=\"width:" + pct + '%"></i></div><p class="vn140-big">' + mb(u.used) + " <small>of " + mb(u.quota) + "</small></p><ul class=\"vn140-list\">" +
      u.caches.map(function (c) { return "<li><b>" + esc(c.name) + "</b><span>" + c.n + " files" + (c.shell ? " (app)" : "") + "</span></li>"; }).join("") +
      "<li><b>Settings and local data</b><span>" + mb(u.ls) + "</span></li></ul>" +
      '<div class="vn139-row"><button type="button" data-close="1">Close</button><button type="button" class="pri" data-a="clean">Clear media cache</button></div>');
    b.querySelector("[data-a=clean]").onclick = async function () { var n = await cleanCaches(); toast(n ? "Cleared " + n + " cache(s)" : "Nothing to clear"); b.remove(); };
  };
  async function usageWatch() {
    var lim = String(pref("x_usageLimit", "off")); if (lim === "off") return;
    var cap = { "200": 200, "500": 500, "1000": 1000 }[lim] * 1048576, u = await usage(); if (!cap || u.used < cap) return;
    if (on(pref("x_usageAuto", false))) { var n = await cleanCaches(); if (n) { toast("Storage was over the limit: cleared the media cache"); return; } }
    if (on(pref("x_usageWarn", true))) toast("App storage is " + mb(u.used) + ". Settings > Storage to clean up");
  }

  /* ================= Diagnostics ================= */
  async function perm(name) { try { var r = await navigator.permissions.query({ name: name }); return r.state; } catch (e) { return "unknown"; } }
  async function runDiag() {
    var R = [];
    function add(ok, label, fix) { R.push({ ok: ok, label: label, fix: ok ? "" : fix }); }
    add(navigator.onLine, "Network", "You are offline. Check Wi-Fi or mobile data.");
    try { var reg = await navigator.serviceWorker.getRegistration(); add(!!reg, "Service worker (offline + push)", "Reload the app once, or reinstall it."); var sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null; add(!!sub, "Push subscription", "Turn on notifications in Settings > Notifications."); } catch (e) { add(false, "Service worker", "This browser has no service worker."); }
    var np = W.Notification ? Notification.permission : "unsupported"; add(np === "granted", "Notification permission (" + np + ")", "Allow notifications for this site in the browser settings.");
    var mic = await perm("microphone"); add(mic !== "denied", "Microphone (" + mic + ")", "Allow the microphone for this site to record and call.");
    var cam = await perm("camera"); add(cam !== "denied", "Camera (" + cam + ")", "Allow the camera for this site for video calls.");
    try { add(!!(await navigator.storage.persisted()), "Storage kept by the browser", "Install the app to the home screen so the browser keeps your data."); } catch (e) { add(true, "Storage", ""); }
    add(!!(W.VNPresence && W.VNPresence.synced()), "Live online status", "Reconnect to the internet; the status falls back to a slower check meanwhile.");
    add(W.isSecureContext, "Secure connection (https)", "Open the app from its https address.");
    return R;
  }
  function diagText(R) {
    var t = "VNmessenger diagnostics " + new Date().toISOString() + "\n" + R.map(function (r) { return (r.ok ? "[ok] " : "[!!] ") + r.label + (r.ok ? "" : " - " + r.fix); }).join("\n");
    if (on(pref("x_diagUA", true))) t += "\n" + navigator.userAgent + "\n" + (W.screen ? W.screen.width + "x" + W.screen.height : "") + " dpr " + W.devicePixelRatio;
    return t;
  }
  X.diagRun = async function () {
    var R = await runDiag(), bad = R.filter(function (r) { return !r.ok; }).length;
    var b = sheet("vn140Diag", "<h3>Something wrong?</h3><p>" + (bad ? bad + " thing" + (bad > 1 ? "s need" : " needs") + " attention" : "All checks passed") + "</p><ul class=\"vn140-list\">" +
      R.map(function (r) { return "<li class=\"" + (r.ok ? "ok" : "bad") + "\"><b>" + (r.ok ? "✓ " : "! ") + esc(r.label) + "</b>" + (r.ok ? "" : "<span>" + esc(r.fix) + "</span>") + "</li>"; }).join("") +
      '</ul><div class="vn139-row"><button type="button" data-close="1">Close</button><button type="button" class="pri" data-a="copy">Copy report</button></div>');
    b.querySelector("[data-a=copy]").onclick = function () { try { navigator.clipboard.writeText(diagText(R)); toast("Report copied"); } catch (e) { toast("Could not copy"); } };
  };
  X.diagCopy = async function () { var R = await runDiag(); try { await navigator.clipboard.writeText(diagText(R)); toast("Report copied"); } catch (e) { toast("Could not copy"); } };
  async function diagStart() {
    var m = String(pref("x_diagStart", "off")); if (m === "off") return;
    var last = +ls("vn140_diag_at") || 0; if (m === "daily" && Date.now() - last < 864e5) return;
    ls("vn140_diag_at", String(Date.now()));
    var bad = (await runDiag()).filter(function (r) { return !r.ok; }).length; if (bad) toast(bad + " problem" + (bad > 1 ? "s" : "") + " found. Settings > About > Run diagnostics");
  }

  /* ================= Car mode ================= */
  var carWake = null, carTimer = 0;
  X.carOpen = function () {
    var M = W.VNMusic; if (!M) { toast("Open the Music tab first"); return; }
    var size = String(pref("x_carSize", "xl")), dim = on(pref("x_carDim", true)), clock = on(pref("x_carClock", true));
    var b = el("div", "vn140-car " + size + (dim ? " dim" : "")); b.id = "vn140Car";
    b.innerHTML = '<button type="button" class="vn140-x" data-a="x" aria-label="Close">✕</button>' + (clock ? '<div class="vn140-clock"></div>' : "") +
      '<div class="vn140-song"><b></b><small></small></div><div class="vn140-ctl"><button type="button" data-a="prev" aria-label="Previous">⏮</button><button type="button" class="pp" data-a="pp" aria-label="Play or pause">⏯</button><button type="button" data-a="next" aria-label="Next">⏭</button></div>';
    D.body.appendChild(b);
    function paint() {
      var c = null; try { c = M.cur(); } catch (e) {}
      b.querySelector(".vn140-song b").textContent = c ? (c.title || c.name || "Playing") : "Nothing playing";
      b.querySelector(".vn140-song small").textContent = c ? (c.artist || c.channel || "") : "Pick a song in Music";
      var ck = b.querySelector(".vn140-clock"); if (ck) ck.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      b.classList.toggle("play", !!(M.playing && M.playing()));
    }
    function loop() { if (!D.getElementById("vn140Car")) return; paint(); carTimer = setTimeout(loop, 1000); }
    function close() { clearTimeout(carTimer); b.remove(); try { carWake && carWake.release(); } catch (e) {} carWake = null; }
    b.addEventListener("click", function (e) {
      var t = e.target.closest("button"); if (!t) return; var a = t.dataset.a;
      if (a === "x") close(); else if (a === "pp") M.toggle(); else if (a === "next") M.next(); else if (a === "prev") M.prev();
      try { navigator.vibrate && navigator.vibrate(10); } catch (e2) {} paint();
    });
    if (on(pref("x_carAwake", true)) && navigator.wakeLock) navigator.wakeLock.request("screen").then(function (w) { carWake = w; }, function () {});
    loop();
  };

  /* ================= Error log (stays on this device) ================= */
  function logErr(kind, msg, where) {
    if (!on(pref("x_errLogOn", true))) return;
    var max = +pref("x_errLogMax", 50) || 50, a = jget("vn140_err", []);
    a.push({ t: Date.now(), k: kind, m: String(msg).slice(0, 300), w: String(where || "").slice(0, 120) }); if (a.length > max) a = a.slice(-max);
    ls("vn140_err", JSON.stringify(a));
    if (on(pref("x_errLogToast", false))) toast("Error logged");
  }
  W.addEventListener("error", function (e) { logErr("error", e.message, (e.filename || "").split("/").pop() + ":" + e.lineno); });
  W.addEventListener("unhandledrejection", function (e) { logErr("promise", (e.reason && (e.reason.message || e.reason)) || "rejected"); });
  function errText() { return jget("vn140_err", []).map(function (r) { return new Date(r.t).toISOString() + " [" + r.k + "] " + r.m + (r.w ? " @ " + r.w : ""); }).join("\n") || "No errors recorded."; }
  X.errLogOpen = function () {
    var b = sheet("vn140Err", "<h3>Error log</h3><pre class=\"vn140-pre\">" + esc(errText()) + '</pre><div class="vn139-row"><button type="button" data-close="1">Close</button><button type="button" class="pri" data-a="copy">Copy</button></div>');
    b.querySelector("[data-a=copy]").onclick = function () { try { navigator.clipboard.writeText(errText()); toast("Copied"); } catch (e) {} };
  };
  X.errLogCopy = function () { try { navigator.clipboard.writeText(errText()); toast("Copied"); } catch (e) { toast("Could not copy"); } };
  X.errLogClear = function () { ls("vn140_err", null); toast("Error log cleared"); };

  /* ================= Reminders ================= */
  var remT = 0;
  function parseWhen(s) {
    s = String(s).trim().toLowerCase(); var m;
    if ((m = s.match(/^(\d+)\s*(m|min|mins|minutes?)?$/))) return Date.now() + (+m[1]) * 60000;
    if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?)$/))) return Date.now() + (+m[1]) * 3600000;
    if ((m = s.match(/^(tomorrow\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/))) {
      var d = new Date(), h = +m[2]; if (m[4] === "pm" && h < 12) h += 12; if (m[4] === "am" && h === 12) h = 0;
      d.setHours(h, +m[3] || 0, 0, 0); if (m[1] || d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); return d.getTime();
    }
    return 0;
  }
  function remList() { return jget("vn140_rem", []); }
  X.remindAdd = async function (preset) {
    var text = typeof preset === "string" ? preset : (await W.vnPrompt("Remind me about…", "")); if (!text) return;
    var w = (await W.vnPrompt("When? e.g. 30 (minutes), 2h, 6pm, tomorrow 9am", "30")); if (w === null) return;
    var at = parseWhen(w); if (!at) { toast("Could not understand that time"); return; }
    var a = remList(); a.push({ id: Date.now(), at: at, text: String(text).slice(0, 140) }); ls("vn140_rem", JSON.stringify(a)); toast("Reminder set for " + new Date(at).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" }));
    remSchedule();
  };
  X.remindList = function () {
    var a = remList().sort(function (x, y) { return x.at - y.at; });
    var b = sheet("vn140Rem", "<h3>Reminders</h3><ul class=\"vn140-list\">" + (a.length ? a.map(function (r) { return "<li><b>" + esc(r.text) + "</b><span>" + new Date(r.at).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" }) + ' <button type="button" class="vn140-del" data-id="' + r.id + '">Delete</button></span></li>'; }).join("") : "<li><span>No reminders</span></li>") +
      '</ul><div class="vn139-row"><button type="button" data-close="1">Close</button><button type="button" class="pri" data-a="add">Add</button></div>');
    b.addEventListener("click", function (e) {
      var d = e.target.closest(".vn140-del"); if (d) { ls("vn140_rem", JSON.stringify(remList().filter(function (r) { return String(r.id) !== d.dataset.id; }))); b.remove(); X.remindList(); }
      if (e.target.closest("[data-a=add]")) { b.remove(); X.remindAdd(); }
    });
  };
  X.remindClear = function () { ls("vn140_rem", null); toast("All reminders deleted"); };
  async function remFire(r) {
    var snooze = +pref("x_remindSnooze", 10) || 10;
    try { if (on(pref("x_remindVibrate", true)) && navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) {}
    try {
      var reg = W.Notification && Notification.permission === "granted" && navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null;
      if (reg && reg.showNotification) await reg.showNotification("Reminder", { body: r.text, tag: "vn-rem-" + r.id, icon: "/icons/icon-192.png", requireInteraction: true });
      else toast("Reminder: " + r.text);
    } catch (e) { toast("Reminder: " + r.text); }
    var a = remList().filter(function (x) { return x.id !== r.id; });
    if (on(pref("x_remindRepeat", false))) a.push({ id: r.id, at: Date.now() + snooze * 60000, text: r.text });
    ls("vn140_rem", JSON.stringify(a));
  }
  function remSchedule() {
    clearTimeout(remT); if (!on(pref("x_remindOn", true))) return;
    var a = remList(), now = Date.now(), due = a.filter(function (r) { return r.at <= now; });
    if (due.length) { due.forEach(remFire); remT = setTimeout(remSchedule, 1500); return; }
    var next = a.reduce(function (m, r) { return Math.min(m, r.at); }, Infinity);
    remT = setTimeout(remSchedule, Math.max(1000, Math.min(next - now, 30000)));
  }

  function boot() { setTimeout(usageWatch, 8000); setTimeout(diagStart, 12000); remSchedule(); }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
})();
