/* VNmessenger v13 — pins the chat wallpaper to a fixed full-size layer (#chatView) */
(function () {
  "use strict";
  var VARS = ["--chat-wallpaper", "--wallpaper-tint", "--wp-dim"];

  function sync() {
    var cv = document.getElementById("chatView"), m = document.getElementById("messages");
    if (!cv || !m) return;
    var has = false;
    VARS.forEach(function (v) {
      var val = m.style.getPropertyValue(v);
      if (val) { cv.style.setProperty(v, val); if (v === "--chat-wallpaper") has = true; }
      else cv.style.removeProperty(v);
    });
    cv.classList.toggle("vn-has-wp", has);
  }

  function hook() {
    if (typeof window.applyWallpaper !== "function" || window.applyWallpaper.__vn13) return false;
    var orig = window.applyWallpaper;
    window.applyWallpaper = function () {
      var r = orig.apply(this, arguments);
      try { sync(); } catch (e) {}
      return r;
    };
    window.applyWallpaper.__vn13 = true;
    return true;
  }
  hook();
  /* dim slider / theme picker write --wp-dim straight onto #messages: follow it */
  var m = document.getElementById("messages");
  if (m && window.MutationObserver) new MutationObserver(sync).observe(m, { attributes: true, attributeFilter: ["style"] });
  sync();

  /* =====================================================================
     AI tab extras: share an answer into a chat, voice input, pinned chats
     (all on-device: no new requests, no database)
  ===================================================================== */
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  /* ---- 1. "Send to chat" on every AI answer (reuses the Share-to-VNmessenger picker) ---- */
  function wrapActions() {
    if (typeof window.buildAiMessageActions !== "function" || window.buildAiMessageActions.__vn13) return;
    var orig = window.buildAiMessageActions;
    window.buildAiMessageActions = function (message) {
      var row = orig.apply(this, arguments);
      try {
        if (message && !message.error && row) {
          var b = document.createElement("button");
          b.type = "button"; b.className = "ai-icon-btn"; b.title = "Send this answer to a chat";
          b.setAttribute("aria-label", "Send to chat");
          b.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>';
          b.onclick = function () {
            var text = "";
            try { text = aiPlainTextForMessage(message) || ""; } catch (e) {}
            text = String(text).trim();
            if (!text) return;
            try {
              pendingSharePayload = { title: "", text: text.length > 3800 ? text.slice(0, 3800) + "…" : text, url: "", files: [] };
              openShareTargetModal();
            } catch (e) { try { showToast("Open a chat list first, then try again."); } catch (_) {} }
          };
          row.appendChild(b);
        }
      } catch (e) {}
      return row;
    };
    window.buildAiMessageActions.__vn13 = true;
  }

  /* ---- 2. Voice input (Web Speech API; hidden where unsupported) ---- */
  function addMic() {
    var input = document.getElementById("aiInput"), send = document.getElementById("aiSendBtn");
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!input || !send || !SR || document.getElementById("vn13Mic")) return;
    var mic = document.createElement("button");
    mic.type = "button"; mic.id = "vn13Mic"; mic.className = "vn13-mic"; mic.title = "Speak"; mic.setAttribute("aria-label", "Voice input");
    mic.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg>';
    send.parentNode.insertBefore(mic, send);
    var rec = null, base = "";
    function stop() { try { rec && rec.stop(); } catch (e) {} }
    mic.addEventListener("click", function () {
      if (rec) { stop(); return; }
      rec = new SR();
      rec.lang = lsGet("vn13_voice_lang", navigator.language || "en-US");
      rec.interimResults = true; rec.continuous = false;
      base = input.value ? input.value.replace(/\s+$/, "") + " " : "";
      rec.onresult = function (e) {
        var t = "";
        for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
        input.value = base + t;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      rec.onerror = function (e) {
        if (e && (e.error === "not-allowed" || e.error === "service-not-allowed")) { try { showToast("Allow the microphone to use voice input."); } catch (_) {} }
      };
      rec.onend = function () { mic.classList.remove("on"); rec = null; try { input.focus(); } catch (e) {} };
      try { rec.start(); mic.classList.add("on"); } catch (e) { rec = null; }
    });
  }

  /* ---- 3. Pinned AI chats (pins live in localStorage; pinned rows float to the top of History) ---- */
  function pins() { try { return JSON.parse(lsGet("vn13_ai_pins", "[]")) || []; } catch (e) { return []; } }
  function wrapHistory() {
    if (typeof window.renderAiHistoryList !== "function" || window.renderAiHistoryList.__vn13) return;
    var orig = window.renderAiHistoryList;
    window.renderAiHistoryList = function () {
      var r = orig.apply(this, arguments);
      try {
        var list = document.getElementById("aiHistoryList");
        if (!list || typeof aiChats === "undefined") return r;
        var chats = Object.values(aiChats).sort(function (a, b) { return new Date(b.updatedAt) - new Date(a.updatedAt); });
        var rows = Array.prototype.slice.call(list.querySelectorAll(".ai-history-row"));
        if (rows.length !== chats.length) return r;
        var p = pins(), pinned = [];
        rows.forEach(function (row, i) {
          var id = chats[i].id, on = p.indexOf(id) >= 0;
          var star = document.createElement("span");
          star.className = "vn13-pin" + (on ? " on" : ""); star.textContent = on ? "★" : "☆";
          star.title = on ? "Unpin" : "Pin to top"; star.setAttribute("role", "button");
          star.onclick = function (ev) {
            ev.stopPropagation();
            var q = pins(), k = q.indexOf(id);
            if (k >= 0) q.splice(k, 1); else q.push(id);
            lsSet("vn13_ai_pins", JSON.stringify(q));
            window.renderAiHistoryList();
          };
          row.insertBefore(star, row.firstChild);
          if (on) pinned.push(row);
        });
        pinned.reverse().forEach(function (row) { list.insertBefore(row, list.firstChild); });
      } catch (e) {}
      return r;
    };
    window.renderAiHistoryList.__vn13 = true;
  }

  wrapActions(); wrapHistory(); addMic();

  /* =====================================================================
     Mood per chat: each conversation can have its own ambience (or none).
     Stored on this device only; the global mood applies where nothing is set.
  ===================================================================== */
  function convId() { try { return currentConversation && currentConversation.id; } catch (e) { return null; } }
  function applyChatMood() {
    var vn = window.VN12; if (!vn || !vn.setMoodOverride) return;
    var cv = document.getElementById("chatView"), id = convId();
    var k = cv && cv.classList.contains("show") && id ? lsGet("vn13_chat_mood_" + id, "") : "";
    try { vn.setMoodOverride(k || null); } catch (e) {}
  }
  function moodPicker() {
    var id = convId(), vn = window.VN12; if (!id || !vn || !vn.moods) return;
    var cur = lsGet("vn13_chat_mood_" + id, "");
    var ov = document.createElement("div"); ov.className = "vn13-ov";
    var items = [{ k: "", n: "Same as app", e: "↺" }, { k: "off", n: "No mood", e: "∅" }].concat(vn.moods());
    ov.innerHTML = '<div class="vn13-card" role="dialog" aria-label="Chat mood"><h3>Mood for this chat</h3><div class="vn13-grid">' +
      items.map(function (m) { return '<button type="button" data-k="' + m.k + '" class="' + (cur === m.k ? "on" : "") + '"><span style="' + (m.a ? "background:linear-gradient(135deg," + m.a + "," + m.c + ")" : "") + '">' + m.e + "</span>" + m.n + "</button>"; }).join("") +
      '</div><button type="button" class="vn13-x">Close</button></div>';
    document.body.appendChild(ov);
    function close() { ov.remove(); }
    ov.addEventListener("click", function (ev) {
      var b = ev.target.closest && ev.target.closest("button[data-k]");
      if (b) { var k = b.getAttribute("data-k"); if (k) lsSet("vn13_chat_mood_" + id, k); else { try { localStorage.removeItem("vn13_chat_mood_" + id); } catch (e) {} } applyChatMood(); close(); return; }
      if (ev.target === ov || (ev.target.classList && ev.target.classList.contains("vn13-x"))) close();
    });
  }
  function addMoodMenu() {
    var wp = document.getElementById("chatWallpaperOption");
    if (!wp || document.getElementById("chatMoodOption")) return;
    var b = document.createElement("button"); b.type = "button"; b.id = "chatMoodOption";
    b.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2"></path><path d="M9 9h.01M15 9h.01"></path></svg> Chat mood';
    b.addEventListener("click", function () { try { closeChatDropdown(); } catch (e) {} moodPicker(); });
    wp.parentNode.insertBefore(b, wp.nextSibling);
  }
  var cvEl = document.getElementById("chatView");
  if (cvEl && window.MutationObserver) new MutationObserver(function () { setTimeout(applyChatMood, 30); }).observe(cvEl, { attributes: true, attributeFilter: ["class"] });
  addMoodMenu();
  window.VN13 = { applyChatMood: applyChatMood };

  /* =====================================================================
     AI tab: attach a photo (downscaled on-device, sent with the next question)
  ===================================================================== */
  function addAttach() {
    var input = document.getElementById("aiInput"), send = document.getElementById("aiSendBtn");
    if (!input || !send || document.getElementById("vn13Attach")) return;
    var file = document.createElement("input"); file.type = "file"; file.accept = "image/*"; file.hidden = true;
    var btn = document.createElement("button");
    btn.type = "button"; btn.id = "vn13Attach"; btn.className = "vn13-mic"; btn.title = "Attach a photo"; btn.setAttribute("aria-label", "Attach a photo");
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>';
    var chip = document.createElement("div"); chip.className = "vn13-imgchip"; chip.hidden = true;
    var composer = send.parentNode;
    composer.insertBefore(btn, composer.firstChild); composer.appendChild(file);
    composer.parentNode.insertBefore(chip, composer);
    function clear() { try { aiPendingImage = null; } catch (e) {} chip.hidden = true; chip.innerHTML = ""; }
    btn.addEventListener("click", function () { file.click(); });
    file.addEventListener("change", function () {
      var f = file.files && file.files[0]; file.value = ""; if (!f || !/^image\//.test(f.type)) return;
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var sc = Math.min(1, 1024 / Math.max(img.width, img.height)), c = document.createElement("canvas");
          c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          var url = c.toDataURL("image/jpeg", 0.8);
          try { aiPendingImage = { mime: "image/jpeg", data: url.split(",")[1], thumb: url }; } catch (e) { return; }
          chip.innerHTML = '<img alt="" src="' + url + '"><span>Photo attached</span><button type="button" aria-label="Remove photo">\u2715</button>';
          chip.hidden = false;
          chip.querySelector("button").onclick = clear;
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(f);
    });
    document.addEventListener("vn:ai-image-sent", function () { chip.hidden = true; chip.innerHTML = ""; });
  }
  addAttach();
})();
