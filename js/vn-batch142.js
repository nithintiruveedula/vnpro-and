/* vn-batch142.js — v142 batch 4: Shareable themes, Sticker maker, Audio trim+fade, Expense splitter, Shared lists, Labs (feature flags).
   Everything runs on this device. */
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
  function pickFile(accept, cb) { var i = el("input"); i.type = "file"; i.accept = accept; i.style.display = "none"; D.body.appendChild(i); i.addEventListener("change", function () { var f = i.files && i.files[0]; i.remove(); if (f) cb(f); }); i.click(); }
  async function deliver(blob, name) {
    var file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    var a = el("a"); a.href = URL.createObjectURL(blob); a.download = name; D.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000); toast("Saved " + name);
  }
  function spec(sec) { return (W.VN135SPEC || []).filter(function (e) { return e.kind !== "act" && (!sec || e.sec === sec); }); }

  /* ================= Shareable themes ================= */
  function themeKeys() { return spec("appearance"); }
  function b64e(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function b64d(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return decodeURIComponent(escape(atob(s))); }
  function themeCode() {
    var o = {}; themeKeys().forEach(function (e) { var v = pref(e.key, e.def_); if (v !== undefined) o[e.key] = v; });
    var extra = String(pref("x_themeName", "")); return "VNT1." + b64e(JSON.stringify({ n: extra, p: o }));
  }
  function applyTheme(code) {
    var m = String(code || "").trim().match(/^VNT1\.([A-Za-z0-9_-]+)$/); if (!m) return 0;
    var d; try { d = JSON.parse(b64d(m[1])); } catch (e) { return 0; } if (!d || typeof d.p !== "object") return 0;
    var n = 0; themeKeys().forEach(function (e) {
      if (!(e.key in d.p)) return; var v = d.p[e.key];
      if (e.kind === "sw" ? typeof v !== "boolean" : !(e.opts || []).some(function (o) { return o[0] === String(v); })) return;
      try { W.VNX.set(e.key, v); n++; } catch (er) {}
    }); return n;
  }
  X.themeShare = async function () { var c = themeCode(); try { if (navigator.share) { await navigator.share({ title: "My VNmessenger look", text: c }); return; } } catch (e) { if (e && e.name === "AbortError") return; } try { await navigator.clipboard.writeText(c); toast("Theme code copied"); } catch (e) { (await W.vnPrompt("Copy this theme code", c)); } };
  X.themeApply = async function () { var c = (await W.vnPrompt("Paste a theme code (starts with VNT1.)", "")); if (!c) return; if (on(pref("x_themeConfirm", true)) && !(await W.vnConfirm("Replace your current look with this theme?"))) return; var n = applyTheme(c); toast(n ? "Applied " + n + " settings" : "That is not a valid theme code"); };
  X.themeCopy = async function () { try { await navigator.clipboard.writeText(themeCode()); toast("Theme code copied"); } catch (e) { (await W.vnPrompt("Copy this theme code", themeCode())); } };
  X.themeReset = async function () { if (!(await W.vnConfirm("Reset all look settings to the defaults?", { danger: true, confirmText: "Reset" }))) return; themeKeys().forEach(function (e) { try { W.VNX.set(e.key, e.def_); } catch (er) {} }); toast("Look reset"); };
  W.VNTheme = { code: themeCode, apply: applyTheme };

  /* ================= Sticker maker ================= */
  X.stickerOpen = function () { pickFile("image/*", async function (f) {
    var bm; try { bm = await createImageBitmap(f); } catch (e) { toast("Could not open that image"); return; }
    var N = 512, shape = String(pref("x_stickerShape", "rounded")), border = String(pref("x_stickerBorder", "white")), fmt = String(pref("x_stickerFormat", "webp"));
    var c = el("canvas"); c.width = c.height = N; var g = c.getContext("2d"), pad = border === "none" ? 0 : 14;
    g.save(); g.beginPath();
    if (shape === "circle") g.arc(N / 2, N / 2, N / 2 - pad, 0, Math.PI * 2); else if (shape === "square") g.rect(pad, pad, N - pad * 2, N - pad * 2); else { var r = 90, x = pad, y = pad, w = N - pad * 2; g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + w, r); g.arcTo(x + w, y + w, x, y + w, r); g.arcTo(x, y + w, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
    g.clip(); var s = Math.max(N / bm.width, N / bm.height), dw = bm.width * s, dh = bm.height * s; g.drawImage(bm, (N - dw) / 2, (N - dh) / 2, dw, dh); g.restore();
    if (border !== "none") { g.lineWidth = 12; g.strokeStyle = border === "black" ? "#000" : "#fff"; g.beginPath();
      if (shape === "circle") g.arc(N / 2, N / 2, N / 2 - pad, 0, Math.PI * 2); else if (shape === "square") g.rect(pad, pad, N - pad * 2, N - pad * 2); else { var r2 = 90, w2 = N - pad * 2; g.moveTo(pad + r2, pad); g.arcTo(pad + w2, pad, pad + w2, pad + w2, r2); g.arcTo(pad + w2, pad + w2, pad, pad + w2, r2); g.arcTo(pad, pad + w2, pad, pad, r2); g.arcTo(pad, pad, pad + w2, pad, r2); g.closePath(); } g.stroke(); }
    if (on(pref("x_stickerText", false))) { var t = (await W.vnPrompt("Caption (optional)", "")); if (t) { g.font = "800 54px sans-serif"; g.textAlign = "center"; g.lineWidth = 10; g.strokeStyle = "#000"; g.fillStyle = "#fff"; g.strokeText(t.slice(0, 18), N / 2, N - 50); g.fillText(t.slice(0, 18), N / 2, N - 50); } }
    var type = fmt === "png" ? "image/png" : "image/webp", blob = await new Promise(function (res) { c.toBlob(res, type, 0.92); }); if (!blob || blob.type !== type) blob = await new Promise(function (res) { c.toBlob(res, "image/png"); });
    var b = sheet("vn142Sticker", '<h3>Sticker ready</h3><p style="text-align:center"><img alt="sticker" style="width:160px;height:160px;border-radius:16px;background:repeating-conic-gradient(#8883 0 25%,transparent 0 50%) 50%/16px 16px" src="' + c.toDataURL("image/png") + '"></p><div class="vn139-row"><button type="button" data-close="1">Close</button><button type="button" class="pri" data-a="go">Share / save</button></div>');
    b.querySelector("[data-a=go]").onclick = function () { b.remove(); deliver(blob, "sticker-" + Date.now() + (blob.type === "image/png" ? ".png" : ".webp")); };
  }); };

  /* ================= Audio trim + fade (WAV out) ================= */
  function wavOf(buf, from, to, fadeIn, fadeOut, rate, mono, norm) {
    var ch = mono ? 1 : Math.min(2, buf.numberOfChannels), sr = buf.sampleRate, ratio = sr / rate, n0 = Math.floor(from * sr), n1 = Math.floor(to * sr), outLen = Math.max(1, Math.floor((n1 - n0) / ratio)), data = [];
    var peak = 0, c, i;
    for (c = 0; c < ch; c++) {
      var src = buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)), o = new Float32Array(outLen);
      for (i = 0; i < outLen; i++) { var v = mono && buf.numberOfChannels > 1 ? (buf.getChannelData(0)[n0 + Math.floor(i * ratio)] + buf.getChannelData(1)[n0 + Math.floor(i * ratio)]) / 2 : src[n0 + Math.floor(i * ratio)] || 0; var t = i / rate, tail = outLen / rate - t; if (fadeIn > 0 && t < fadeIn) v *= t / fadeIn; if (fadeOut > 0 && tail < fadeOut) v *= tail / fadeOut; o[i] = v; var a = Math.abs(v); if (a > peak) peak = a; }
      data.push(o);
    }
    var gain = norm && peak > 0.01 ? 0.95 / peak : 1, bytes = outLen * ch * 2, ab = new ArrayBuffer(44 + bytes), dv = new DataView(ab);
    function ws(off, s) { for (var k = 0; k < s.length; k++) dv.setUint8(off + k, s.charCodeAt(k)); }
    ws(0, "RIFF"); dv.setUint32(4, 36 + bytes, true); ws(8, "WAVEfmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, rate, true); dv.setUint32(28, rate * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true); ws(36, "data"); dv.setUint32(40, bytes, true);
    var p = 44; for (i = 0; i < outLen; i++) for (c = 0; c < ch; c++) { var x = Math.max(-1, Math.min(1, data[c][i] * gain)); dv.setInt16(p, x < 0 ? x * 32768 : x * 32767, true); p += 2; }
    return new Blob([ab], { type: "audio/wav" });
  }
  W.VNAudioEdit = { wavOf: wavOf };
  X.audioOpen = function () { pickFile("audio/*,video/*", async function (f) {
    var AC = W.AudioContext || W.webkitAudioContext, ctx = new AC(), buf; toast("Reading audio…");
    try { buf = await ctx.decodeAudioData(await f.arrayBuffer()); } catch (e) { toast("Could not read that audio"); return; }
    var dur = buf.duration, fi = +pref("x_audioFadeIn", 0) || 0, fo = +pref("x_audioFadeOut", 2) || 0, rate = +pref("x_audioRate", 44100) || 44100, src = null;
    var b = sheet("vn142Audio", "<h3>Trim audio</h3><p>" + esc(f.name.slice(0, 40)) + " · " + dur.toFixed(1) + " s</p><label class=\"vn142-lab\">Start <b data-v=\"a\">0.0</b> s<input data-r=\"a\" type=\"range\" min=\"0\" max=\"" + dur + "\" step=\"0.1\" value=\"0\"></label><label class=\"vn142-lab\">End <b data-v=\"b\">" + dur.toFixed(1) + "</b> s<input data-r=\"b\" type=\"range\" min=\"0\" max=\"" + dur + "\" step=\"0.1\" value=\"" + dur + "\"></label><div class=\"vn139-row\"><button type=\"button\" data-a=\"play\">Preview</button><button type=\"button\" class=\"pri\" data-a=\"save\">Save</button></div><div class=\"vn139-row\"><button type=\"button\" data-close=\"1\">Close</button></div>");
    var ra = b.querySelector("[data-r=a]"), rb = b.querySelector("[data-r=b]");
    function sync() { if (+rb.value < +ra.value + 0.2) rb.value = Math.min(dur, +ra.value + 0.2); b.querySelector("[data-v=a]").textContent = (+ra.value).toFixed(1); b.querySelector("[data-v=b]").textContent = (+rb.value).toFixed(1); }
    ra.oninput = rb.oninput = sync;
    function stop() { try { src && src.stop(); } catch (e) {} src = null; }
    b.addEventListener("click", function (e) {
      var a = e.target.closest("[data-a]"); if (e.target === b || e.target.closest("[data-close]")) { stop(); ctx.close(); return; } if (!a) return;
      if (a.dataset.a === "play") { if (src) { stop(); return; } src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.onended = function () { src = null; }; src.start(0, +ra.value, +rb.value - +ra.value); }
      if (a.dataset.a === "save") { stop(); var blob = wavOf(buf, +ra.value, +rb.value, fi, fo, rate, on(pref("x_audioMono", false)), on(pref("x_audioNormalize", true))); b.remove(); ctx.close(); deliver(blob, f.name.replace(/\.[^.]+$/, "") + "-trim.wav"); }
    });
  }); };

  /* ================= Expense splitter ================= */
  function money(n) { var cur = String(pref("x_splitCurrency", "₹")), r = String(pref("x_splitRound", "cents")) === "whole"; return cur + (r ? Math.round(n) : n.toFixed(2)); }
  function settle(lines) {
    var people = [], total = 0;
    lines.split(/\n+/).forEach(function (l) { var m = l.trim().match(/^(.+?)[\s:=,]+(-?\d+(?:\.\d+)?)$/); if (m) { people.push({ n: m[1].trim(), paid: +m[2] }); total += +m[2]; } else if (l.trim()) people.push({ n: l.trim(), paid: 0 }); });
    if (people.length < 2) return null;
    var share = total / people.length, bal = people.map(function (p) { return { n: p.n, b: p.paid - share }; }), out = [];
    var cr = bal.filter(function (x) { return x.b > 0.005; }).sort(function (a, b) { return b.b - a.b; }), de = bal.filter(function (x) { return x.b < -0.005; }).sort(function (a, b) { return a.b - b.b; });
    var i = 0, j = 0; while (i < de.length && j < cr.length) { var amt = Math.min(-de[i].b, cr[j].b); out.push({ from: de[i].n, to: cr[j].n, amt: amt }); de[i].b += amt; cr[j].b -= amt; if (Math.abs(de[i].b) < 0.005) i++; if (cr[j].b < 0.005) j++; }
    return { total: total, share: share, n: people.length, pays: out };
  }
  function splitText(r, title) {
    var long = String(pref("x_splitFormat", "short")) === "long", t = (title || "Trip split") + "\nTotal " + money(r.total) + " · " + r.n + " people · " + money(r.share) + " each\n";
    t += r.pays.length ? r.pays.map(function (p) { return p.from + " pays " + p.to + " " + money(p.amt); }).join("\n") : "Everyone is settled.";
    return long ? t + "\n(Equal split; amounts rounded for display.)" : t;
  }
  W.VNSplit = { settle: settle };
  X.splitOpen = function () {
    var last = ls("vn142_split_draft") || "Anu 1200\nRavi 300\nMeera 0";
    var b = sheet("vn142Split", '<h3>Split expenses</h3><p>One person per line: name and the amount they paid.</p><textarea class="vn142-ta" rows="6">' + esc(last) + '</textarea><div class="vn142-out"></div><div class="vn139-row"><button type="button" data-close="1">Close</button><button type="button" data-a="copy">Copy</button><button type="button" class="pri" data-a="calc">Calculate</button></div>');
    var ta = b.querySelector("textarea"), out = b.querySelector(".vn142-out"), res = null;
    function calc() { ls("vn142_split_draft", ta.value); res = settle(ta.value); out.innerHTML = res ? "<ul class=\"vn140-list\"><li><b>" + money(res.total) + " total</b><span>" + money(res.share) + " each, " + res.n + " people</span></li>" + (res.pays.length ? res.pays.map(function (p) { return "<li><b>" + esc(p.from) + " pays " + esc(p.to) + "</b><span>" + money(p.amt) + "</span></li>"; }).join("") : "<li><b>All settled</b></li>") + "</ul>" : "<p>Add at least two people.</p>"; }
    b.addEventListener("click", function (e) { var a = e.target.closest("[data-a]"); if (!a) return; if (a.dataset.a === "calc") calc(); if (a.dataset.a === "copy") { calc(); if (!res) return; var t = splitText(res); if (navigator.share) navigator.share({ text: t }).catch(function () {}); else { try { navigator.clipboard.writeText(t); toast("Copied"); } catch (er) {} } if (on(pref("x_splitSave", true))) { var h = jget("vn142_split_hist", []); h.unshift({ at: Date.now(), t: t }); jset("vn142_split_hist", h.slice(0, 20)); } } });
    calc();
  };
  X.splitHistory = function () { var h = jget("vn142_split_hist", []); sheet("vn142SplitH", "<h3>Past splits</h3><ul class=\"vn140-list\">" + (h.length ? h.map(function (x) { return "<li><b style=\"white-space:pre-wrap\">" + esc(x.t) + "</b><span>" + new Date(x.at).toLocaleDateString() + "</span></li>"; }).join("") : "<li><span>None yet</span></li>") + '</ul><div class="vn139-row"><button type="button" data-close="1">Close</button></div>'); };
  X.splitClear = function () { ls("vn142_split_hist", null); ls("vn142_split_draft", null); toast("Split history cleared"); };

  /* ================= Shared lists (checklists you can send) ================= */
  function lists() { return jget("vn142_lists", []); }
  function listText(l) { return l.name + "\n" + l.items.map(function (i) { return (i.d ? "☑ " : "☐ ") + i.t; }).join("\n"); }
  function listsUI(openId) {
    var a = lists(), cur = a.filter(function (l) { return l.id === openId; })[0];
    var inner = cur ? "<h3>" + esc(cur.name) + '</h3><ul class="vn140-list vn142-check">' + cur.items.map(function (i, k) { if (i.d && String(pref("x_listDone", "show")) === "hide") return ""; return '<li data-k="' + k + '" class="' + (i.d ? "done" : "") + '"><b>' + (i.d ? "☑ " : "☐ ") + esc(i.t) + "</b></li>"; }).join("") + '</ul><div class="vn139-row"><input class="vn142-in" placeholder="Add an item" maxlength="80"><button type="button" class="pri" data-a="add">Add</button></div><div class="vn139-row"><button type="button" data-a="back">Lists</button><button type="button" data-a="send">Share</button><button type="button" data-a="del">Delete</button></div>'
      : "<h3>Lists</h3><ul class=\"vn140-list\">" + (a.length ? a.map(function (l) { return '<li data-id="' + l.id + '" class="vn142-open"><b>' + esc(l.name) + "</b><span>" + l.items.filter(function (i) { return i.d; }).length + "/" + l.items.length + " done</span></li>"; }).join("") : "<li><span>No lists yet</span></li>") + '</ul><div class="vn139-row"><button type="button" data-close="1">Close</button><button type="button" class="pri" data-a="new">New list</button></div>';
    var b = sheet("vn142Lists", inner);
    b.addEventListener("click", async function (e) {
      var li = e.target.closest("li"), act = e.target.closest("[data-a]"), all = lists(), l = all.filter(function (x) { return x.id === openId; })[0];
      if (li && li.classList.contains("vn142-open")) { b.remove(); listsUI(+li.dataset.id); return; }
      if (li && li.dataset.k != null && l) { l.items[+li.dataset.k].d = !l.items[+li.dataset.k].d; jset("vn142_lists", all); if (on(pref("x_listSort", false))) l.items.sort(function (x, y) { return x.d - y.d; }), jset("vn142_lists", all); b.remove(); listsUI(openId); return; }
      if (!act) return; var k = act.dataset.a;
      if (k === "new") { var n = (await W.vnPrompt("List name (Groceries, Trip, To do…)", "Groceries")); if (!n) return; var id = Date.now(); all.push({ id: id, name: n.slice(0, 40), items: [] }); jset("vn142_lists", all); b.remove(); listsUI(id); }
      if (k === "add" && l) { var inp = b.querySelector(".vn142-in"), t = inp.value.trim(); if (!t) return; l.items.push({ t: t.slice(0, 80), d: false }); jset("vn142_lists", all); b.remove(); listsUI(openId); }
      if (k === "back") { b.remove(); listsUI(); }
      if (k === "del" && l && (await W.vnConfirm("Delete this list?", { danger: true, confirmText: "Delete" }))) { jset("vn142_lists", all.filter(function (x) { return x.id !== openId; })); b.remove(); listsUI(); }
      if (k === "send" && l) { var t2 = listText(l); if (navigator.share) navigator.share({ text: t2 }).catch(function () {}); else { try { navigator.clipboard.writeText(t2); toast("List copied. Paste it in a chat"); } catch (er) {} } }
    });
  }
  X.listOpen = function () { listsUI(); };
  X.listClear = async function () { if ((await W.vnConfirm("Delete all lists?", { danger: true, confirmText: "Delete" }))) { ls("vn142_lists", null); toast("Lists deleted"); } };
  W.VNLists = { text: listText };

  /* ================= Labs (feature flags) ================= */
  var LABS = ["x_scrollMusic", "x_ytSearchAuto", "x_scrollVideo", "x_reelsMinimal", "x_schedOn", "x_lockOn", "x_quietOn", "x_linkRemember"];
  X.labsOpen = function () {
    var items = spec().filter(function (e) { return LABS.indexOf(e.key) > -1 && e.kind === "sw"; });
    var b = sheet("vn142Labs", "<h3>Labs</h3><p>Newer features. Switch off anything that misbehaves.</p><ul class=\"vn140-list\">" + items.map(function (e) { var v = on(pref(e.key, e.def_)); return '<li data-key="' + e.key + '" class="vn142-flag"><b>' + esc(e.title) + "</b><span>" + esc(e.sub) + " · <u>" + (v ? "On" : "Off") + "</u></span></li>"; }).join("") + '</ul><div class="vn139-row"><button type="button" data-close="1">Close</button></div>');
    b.addEventListener("click", function (e) { var li = e.target.closest(".vn142-flag"); if (!li) return; var k = li.dataset.key; try { W.VNX.set(k, !on(pref(k, false))); } catch (er) {} li.querySelector("u").textContent = on(pref(k, false)) ? "On" : "Off"; });
  };
  X.labsReset = async function () { if (!(await W.vnConfirm("Switch every Labs feature back to its default?", { danger: true, confirmText: "Reset" }))) return; spec().forEach(function (e) { if (LABS.indexOf(e.key) > -1) try { W.VNX.set(e.key, e.def_); } catch (er) {} }); toast("Labs reset"); };
  /* safe mode: three launches in a row that log errors in the first 10 s switch the risky Labs items off */
  function safeMode() {
    if (!on(pref("x_labsSafe", true))) return;
    var bad = +ls("vn142_bad") || 0, t0 = Date.now(), had = false;
    W.addEventListener("error", function () { if (Date.now() - t0 < 10000 && !had) { had = true; ls("vn142_bad", String((+ls("vn142_bad") || 0) + 1)); } });
    setTimeout(function () { if (!had) ls("vn142_bad", "0"); }, 12000);
    if (bad >= (+pref("x_labsSafeTries", 3) || 3)) { LABS.forEach(function (k) { try { var e = spec().filter(function (x) { return x.key === k; })[0]; if (e && /^x_(scrollMusic|scrollVideo)$/.test(k)) W.VNX.set(k, false); } catch (er) {} }); ls("vn142_bad", "0"); if (on(pref("x_labsSafeToast", true))) toast("The app crashed repeatedly, so some new features were switched off (Settings > Labs)"); }
  }
  function boot() { safeMode(); }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
})();
