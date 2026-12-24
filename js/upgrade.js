/* =========================================================
   VNmessenger Upgrade Module
   Features 1–35 (Supabase Free-tier compatible)
   Loaded after app.js — extends without removing existing behavior.
========================================================= */

(function (global) {
  "use strict";

  const U = (global.VNUpgrade = global.VNUpgrade || {});

  // ---------- helpers ----------
  // IMPORTANT: app.js declares its shared state (supabaseClient,
  // currentProfile, currentUser, currentMessages, currentConversation)
  // with `let`/`const` at the top level of a classic <script>. Those
  // bindings never become properties of `window`, even though app.js
  // and upgrade.js share the same global scope and can see each other's
  // bare identifiers directly. Looking them up as `window.xxx` (the
  // original approach) always returned undefined, which silently broke
  // every feature in this file that needs the logged-in user or the
  // Supabase client (saved messages, reminders, drafts, selection
  // actions, polls, groups, etc.). Reference the identifiers directly
  // instead, with the old `global.` lookup kept only as a fallback.
  function sc() {
    try {
      if (typeof supabaseClient !== "undefined" && supabaseClient) return supabaseClient;
    } catch (_) {}
    return global.supabaseClient || (typeof window !== "undefined" ? window.supabaseClient : null) || null;
  }

  function uid() {
    try {
      if (typeof currentProfile !== "undefined" && currentProfile && currentProfile.id) return currentProfile.id;
    } catch (_) {}
    try {
      if (typeof currentUser !== "undefined" && currentUser && currentUser.id) return currentUser.id;
    } catch (_) {}
    return (global.currentProfile && global.currentProfile.id) ||
      (global.currentUser && global.currentUser.id) ||
      null;
  }

  function getCurrentMessages() {
    try {
      if (typeof currentMessages !== "undefined") return currentMessages || [];
    } catch (_) {}
    return global.currentMessages || [];
  }

  function getCurrentProfile() {
    try {
      if (typeof currentProfile !== "undefined") return currentProfile;
    } catch (_) {}
    return global.currentProfile || null;
  }

  function getCurrentConversation() {
    try {
      if (typeof currentConversation !== "undefined") return currentConversation;
    } catch (_) {}
    return global.currentConversation || null;
  }

  function toast(msg) {
    if (typeof showToast === "function") showToast(msg);
  }

  function $(id) {
    return document.getElementById(id);
  }

  // ============================================================
  // 1. SAVED / STARRED MESSAGES
  // ============================================================
  U.saveMessage = async function (message) {
    const userId = uid();
    if (!userId || !message?.id) return false;
    const { error } = await sc()
      .from("saved_messages")
      .upsert(
        { user_id: userId, message_id: message.id },
        { onConflict: "user_id,message_id" }
      );
    if (error) {
      console.error(error);
      toast("Could not save message.");
      return false;
    }
    toast("Message saved.");
    return true;
  };

  U.unsaveMessage = async function (messageId) {
    const userId = uid();
    if (!userId || !messageId) return false;
    const { error } = await sc()
      .from("saved_messages")
      .delete()
      .eq("user_id", userId)
      .eq("message_id", messageId);
    if (error) {
      toast("Could not remove saved message.");
      return false;
    }
    toast("Removed from saved.");
    return true;
  };

  U.isMessageSaved = async function (messageId) {
    const userId = uid();
    if (!userId || !messageId) return false;
    const { data } = await sc()
      .from("saved_messages")
      .select("id")
      .eq("user_id", userId)
      .eq("message_id", messageId)
      .maybeSingle();
    return !!data;
  };

  U.loadSavedMessages = async function (opts = {}) {
    const userId = uid();
    if (!userId) return [];
    const limit = opts.limit || 40;
    const offset = opts.offset || 0;
    const q = (opts.query || "").trim();

    let query = sc()
      .from("saved_messages")
      .select(
        `
        id, created_at, message_id,
        messages (
          id, content, message_type, created_at, sender_id,
          attachment_url, attachment_name, attachment_type,
          conversation_id,
          profiles:sender_id ( display_name, username, avatar_url )
        )
      `
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    const { data, error } = await query;
    if (error) {
      console.error(error);
      return [];
    }
    let rows = data || [];
    if (q) {
      const lower = q.toLowerCase();
      rows = rows.filter((r) => {
        const m = r.messages;
        if (!m) return false;
        return (
          (m.content || "").toLowerCase().includes(lower) ||
          (m.profiles?.display_name || "").toLowerCase().includes(lower) ||
          (m.profiles?.username || "").toLowerCase().includes(lower)
        );
      });
    }
    return rows;
  };

  U.openSavedMessage = async function (savedRow) {
    const m = savedRow.messages;
    if (!m?.conversation_id) return;
    if (typeof openConversation === "function") {
      await openConversation(m.conversation_id);
    } else if (typeof openConversationById === "function") {
      await openConversationById(m.conversation_id);
    } else if (typeof openChat === "function") {
      await openChat(m.conversation_id);
    }
    // Scroll/highlight after messages load
    setTimeout(() => {
      const el = document.querySelector(`[data-message-id="${m.id}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("highlight-message");
        setTimeout(() => el.classList.remove("highlight-message"), 2500);
      }
    }, 600);
  };

  // ============================================================
  // 2. MULTI-MESSAGE SELECTION
  // ============================================================
  U.selection = {
    active: false,
    ids: new Set(),
  };

  const SEL_ICON_PATHS = {
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    reply: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5A5.5 5.5 0 0 1 20 14.5v0A5.5 5.5 0 0 1 14.5 20H11"/>',
    forward: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5v0A5.5 5.5 0 0 0 9.5 20H13"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    save: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
    pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    trash:
      '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  };

  function selIcon(name) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SEL_ICON_PATHS[name] || ""}</svg>`;
  }

  // The browser's own text selection (blue highlight + handles + the
  // Android/iOS copy toolbar) is what used to fight the custom
  // selection mode on a long press. Drop whatever it grabbed.
  function clearNativeSelection() {
    try {
      const sel = window.getSelection && window.getSelection();
      if (sel && sel.removeAllRanges) sel.removeAllRanges();
    } catch (_) {}
  }

  function selectedMessages() {
    return getCurrentMessages().filter((m) => U.selection.ids.has(m.id));
  }

  U.enterSelectionMode = function (firstMessageId) {
    if (typeof VNUI !== "undefined") VNUI.closePopover();
    clearNativeSelection();
    const input = $("messageInput");
    if (input && document.activeElement === input) input.blur();

    U.selection.active = true;
    U.selection.ids.clear();
    if (firstMessageId) U.selection.ids.add(firstMessageId);
    document.body.classList.add("selection-mode");
    U.renderSelectionBar();
    U.updateSelectionVisuals();
  };

  U.exitSelectionMode = function () {
    if (!U.selection.active) return;
    U.selection.active = false;
    U.selection.ids.clear();
    document.body.classList.remove("selection-mode");
    const bar = $("selectionBar");
    if (bar) {
      bar.classList.remove("show");
      bar.setAttribute("aria-hidden", "true");
    }
    document.querySelectorAll(".message-row.selected").forEach((el) => {
      el.classList.remove("selected");
    });
  };

  U.toggleSelectMessage = function (messageId) {
    if (!U.selection.active) return;
    if (U.selection.ids.has(messageId)) U.selection.ids.delete(messageId);
    else U.selection.ids.add(messageId);
    if (U.selection.ids.size === 0) U.exitSelectionMode();
    else {
      U.renderSelectionBar();
      U.updateSelectionVisuals();
    }
  };

  U.updateSelectionVisuals = function () {
    document.querySelectorAll(".message-row[data-message-id]").forEach((row) => {
      const id = row.getAttribute("data-message-id");
      row.classList.toggle("selected", U.selection.ids.has(id));
    });
  };

  // Built once and then only updated (count + enabled buttons) so the
  // bar doesn't flicker or lose its slide-in when the selection changes.
  function ensureSelectionBar() {
    let bar = $("selectionBar");
    if (bar) return bar;

    bar = document.createElement("div");
    bar.id = "selectionBar";
    bar.className = "selection-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Selected messages");

    const actions = [
      ["reply", "Reply", "reply"],
      ["forward", "Forward", "forward"],
      ["copy", "Copy", "copy"],
      ["save", "Save", "save"],
      ["pin", "Pin / unpin", "pin"],
      ["delete", "Unsend", "trash"],
    ];

    bar.innerHTML =
      `<button type="button" class="sel-close" id="selCancel" aria-label="Cancel selection">${selIcon("close")}</button>` +
      `<span class="sel-count" id="selCount" aria-live="polite"></span>` +
      `<div class="sel-actions">` +
      actions
        .map(
          ([act, label, icon]) =>
            `<button type="button" data-act="${act}" class="${act === "delete" ? "danger" : ""}" aria-label="${label}" title="${label}">${selIcon(icon)}</button>`
        )
        .join("") +
      `</div>`;

    document.body.appendChild(bar);
    bar.querySelector("#selCancel").onclick = () => U.exitSelectionMode();
    bar.querySelectorAll("[data-act]").forEach((btn) => {
      btn.onclick = () => U.runSelectionAction(btn.getAttribute("data-act"));
    });
    return bar;
  }

  U.renderSelectionBar = function () {
    const fresh = !$("selectionBar");
    const bar = ensureSelectionBar();
    const msgs = selectedMessages();
    const n = U.selection.ids.size;

    $("selCount").textContent = `${n} selected`;

    const setDisabled = (act, disabled) => {
      const btn = bar.querySelector(`[data-act="${act}"]`);
      if (btn) btn.disabled = disabled;
    };
    setDisabled("reply", n !== 1);
    setDisabled("copy", !msgs.some((m) => m.content));
    setDisabled("delete", !msgs.some((m) => m.sender_id === uid() && !m.is_deleted));

    bar.removeAttribute("aria-hidden");
    if (fresh) void bar.offsetWidth; // commit the hidden state so the slide-in runs
    bar.classList.add("show");
  };

  U.runSelectionAction = async function (act) {
    const msgs = selectedMessages();
    if (!msgs.length) return;

    if (act === "copy") {
      const text = msgs.map((m) => m.content || "").filter(Boolean).join("\n");
      if (!text) return;
      if (typeof copyToClipboard === "function") copyToClipboard(text, "Copied.");
      U.exitSelectionMode();
      return;
    }
    if (act === "save") {
      for (const m of msgs) await U.saveMessage(m);
      U.exitSelectionMode();
      return;
    }
    if (act === "reply") {
      if (msgs.length !== 1 || typeof setReply !== "function") return;
      setReply(msgs[0]);
      U.exitSelectionMode();
      return;
    }
    if (act === "forward") {
      U.openForwardUI(msgs);
      U.exitSelectionMode();
      return;
    }
    if (act === "pin") {
      for (const m of msgs) {
        if (typeof togglePin === "function") await togglePin(m);
        else await U.pinMessage(m);
      }
      U.exitSelectionMode();
      return;
    }
    if (act === "delete") {
      const mine = msgs.filter((m) => m.sender_id === uid() && !m.is_deleted);
      if (!mine.length) {
        toast("You can only unsend your own messages.");
        return;
      }
      const skipped = msgs.length - mine.length;
      const plural = mine.length === 1 ? "message" : "messages";
      const ok = await VNUI.confirm({
        title: `Unsend ${mine.length} ${plural}?`,
        message:
          skipped > 0
            ? `They'll be removed for everyone in this chat. The ${skipped} selected from others will be left as they are.`
            : "They'll be removed for everyone in this chat.",
        confirmText: "Unsend",
        danger: true,
      });
      if (!ok) return;
      let done = 0;
      for (const m of mine) {
        if (typeof unsendMessage === "function" && (await unsendMessage(m, { skipConfirm: true, quiet: true }))) done++;
      }
      U.exitSelectionMode();
      toast(done === 1 ? "Message unsent." : `${done} messages unsent.`);
    }
  };

  // Long-press support for mobile (WhatsApp-style):
  //  - hold ~420ms without moving your finger far -> selection mode
  //    with this message already checked
  //  - once in selection mode, a plain tap anywhere on a message
  //    toggles it (in the capture phase, so buttons/links/media inside
  //    the bubble don't ALSO fire)
  //
  // Bugs fixed here on top of the earlier tap-slop / synthetic-click work:
  //  1. Android fires "contextmenu" ~500ms into the same long press.
  //     The old handler toggled the message the timer had *just*
  //     selected straight back off (closing selection mode). It now
  //     ignores a contextmenu that follows a long press.
  //  2. The "swallow the next click" flag could go stale when no click
  //     followed the long press, eating the NEXT genuine tap. It's now
  //     cleared shortly after the finger lifts.
  //  3. The browser's native text selection (and the iOS link/image
  //     callout) is suppressed in CSS so it no longer competes.
  const LONG_PRESS_MS = 420;
  const LONG_PRESS_MOVE_TOLERANCE = 10; // px, matches typical tap-slop
  const LONG_PRESS_IGNORE = "button, audio, video, input, textarea, select, .message-menu, .reactions";

  U.attachLongPress = function (row, message) {
    if (!row || !message) return;

    // Rows are rebuilt on edits/re-renders; keep their checked state.
    if (U.selection.active && U.selection.ids.has(message.id)) row.classList.add("selected");

    let timer = null;
    let startX = 0;
    let startY = 0;
    let touching = false;
    let suppressClick = false;
    let suppressTimer = null;
    let lastFiredAt = 0;

    const clearTimer = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };

    const enterOrToggle = () => {
      clearNativeSelection();
      if (U.selection.active) U.toggleSelectMessage(message.id);
      else U.enterSelectionMode(message.id);
    };

    const fire = () => {
      timer = null;
      lastFiredAt = Date.now();
      suppressClick = true;
      enterOrToggle();
      if (navigator.vibrate) {
        try {
          navigator.vibrate(12);
        } catch (_) {}
      }
    };

    const start = (e) => {
      touching = true;
      if (U.selection.active) return;
      // The message menu (vn-v4.js) owns long-press now; selection starts
      // from its "Select" item instead of fighting it.
      if (window.VN_MENU_LONGPRESS) return;
      if (e.target.closest && e.target.closest(LONG_PRESS_IGNORE)) return;
      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      suppressClick = false;
      clearTimer();
      timer = setTimeout(fire, LONG_PRESS_MS);
    };

    const move = (e) => {
      if (!timer) return;
      const t = e.touches[0];
      if (Math.hypot(t.clientX - startX, t.clientY - startY) > LONG_PRESS_MOVE_TOLERANCE) clearTimer();
    };

    const end = () => {
      touching = false;
      clearTimer();
      if (suppressClick) {
        clearTimeout(suppressTimer);
        suppressTimer = setTimeout(() => {
          suppressClick = false;
        }, 400);
      }
    };

    row.addEventListener("touchstart", start, { passive: true });
    row.addEventListener("touchmove", move, { passive: true });
    row.addEventListener("touchend", end);
    row.addEventListener("touchcancel", () => {
      touching = false;
      suppressClick = false;
      clearTimer();
    });

    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      clearTimer();
      if (window.VN_MENU_LONGPRESS && !U.selection.active) return;
      // Same long press that already selected this message -> leave it.
      if (Date.now() - lastFiredAt < 900) return;
      if (touching) {
        lastFiredAt = Date.now();
        suppressClick = true;
      }
      enterOrToggle();
    });

    row.addEventListener(
      "click",
      (e) => {
        if (suppressClick) {
          suppressClick = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (U.selection.active) {
          e.preventDefault();
          e.stopPropagation();
          U.toggleSelectMessage(message.id);
        }
      },
      true
    );
  };

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && U.selection.active) U.exitSelectionMode();
  });

  // ============================================================
  // 3. ADVANCED MESSAGE SEARCH
  // ============================================================
  U.advancedSearch = async function (filters) {
    // filters: { text, senderId, conversationId, fromDate, toDate, types: [] }
    const userId = uid();
    if (!userId) return [];

    // Only search conversations the user belongs to
    const { data: memberships } = await sc()
      .from("conversation_members")
      .select("conversation_id")
      .eq("user_id", userId);

    const convIds = (memberships || []).map((m) => m.conversation_id);
    if (!convIds.length) return [];

    let q = sc()
      .from("messages")
      .select(
        `
        id, content, message_type, created_at, sender_id, conversation_id,
        attachment_url, attachment_name, attachment_type,
        profiles:sender_id ( display_name, username, avatar_url )
      `
      )
      .in("conversation_id", convIds)
      .order("created_at", { ascending: false })
      .limit(50);

    if (filters.conversationId) q = q.eq("conversation_id", filters.conversationId);
    if (filters.senderId) q = q.eq("sender_id", filters.senderId);
    if (filters.fromDate) q = q.gte("created_at", filters.fromDate);
    if (filters.toDate) q = q.lte("created_at", filters.toDate);
    if (filters.types?.length) q = q.in("message_type", filters.types);
    if (filters.text) {
      // Prefer FTS if available, else ilike
      q = q.or(`content.ilike.%${filters.text}%`);
    }

    const { data, error } = await q;
    if (error) {
      console.error(error);
      toast("Search failed.");
      return [];
    }
    return data || [];
  };

  // ============================================================
  // 4. MEDIA / LINKS / FILES CHAT INFO
  // ============================================================
  U.loadChatMedia = async function (conversationId, kind, page = 0) {
    const pageSize = 30;
    let types = [];
    if (kind === "images") types = ["image"];
    else if (kind === "videos") types = ["video"];
    else if (kind === "audio") types = ["audio"];
    else if (kind === "files") types = ["file", "document"];
    else if (kind === "links") {
      // text messages that look like URLs — filter client-side after fetch of text
      const { data } = await sc()
        .from("messages")
        .select("id, content, created_at, sender_id, conversation_id")
        .eq("conversation_id", conversationId)
        .eq("message_type", "text")
        .order("created_at", { ascending: false })
        .range(page * pageSize, (page + 1) * pageSize - 1);
      const urlRe = /https?:\/\/[^\s<>"']+/gi;
      return (data || [])
        .map((m) => {
          const urls = (m.content || "").match(urlRe);
          return urls ? { ...m, urls } : null;
        })
        .filter(Boolean);
    }

    let q = sc()
      .from("messages")
      .select(
        "id, content, message_type, created_at, sender_id, attachment_url, attachment_name, attachment_type, attachment_size"
      )
      .eq("conversation_id", conversationId)
      .not("attachment_url", "is", null)
      .order("created_at", { ascending: false })
      .range(page * pageSize, (page + 1) * pageSize - 1);

    if (types.length) q = q.in("message_type", types);

    const { data, error } = await q;
    if (error) {
      console.error(error);
      return [];
    }
    return data || [];
  };

  // ============================================================
  // Shared: find-or-create a direct conversation with a contact,
  // returning its id. app.js's own startDirectConversation() does
  // almost this, but it's built to *navigate the UI* to the chat (it
  // never returns anything) -- it can't be reused programmatically.
  // Forwarding needs an id back so it can insert messages into
  // possibly several conversations in a row without switching the
  // screen each time.
  // ============================================================
  U.getOrCreateDirectConversation = async function (contactId) {
    const userId = uid();
    if (!userId || !contactId) return null;

    const { data: myMembers } = await sc()
      .from("conversation_members")
      .select("conversation_id")
      .eq("user_id", userId);

    for (const m of myMembers || []) {
      const { data: other } = await sc()
        .from("conversation_members")
        .select("user_id")
        .eq("conversation_id", m.conversation_id)
        .eq("user_id", contactId)
        .maybeSingle();
      if (!other) continue;
      const { data: conv } = await sc()
        .from("conversations")
        .select("id, type")
        .eq("id", m.conversation_id)
        .maybeSingle();
      if (conv && conv.type === "direct") return conv.id;
    }

    const { data: conv, error } = await sc()
      .from("conversations")
      .insert({ type: "direct", created_by: userId })
      .select()
      .single();
    if (error || !conv) return null;

    await sc()
      .from("conversation_members")
      .insert([
        { conversation_id: conv.id, user_id: userId, role: "owner" },
        { conversation_id: conv.id, user_id: contactId, role: "member" },
      ]);

    return conv.id;
  };

  // ============================================================
  // 5. IMPROVED FORWARDING
  // ============================================================
  /* ----- v22: shared people picker (WhatsApp-style grid of round contact icons) -----
     Used by Forward and by the Reels share sheet. Contacts are read in two plain queries (contacts, then their
     profiles with .in()) so it does not depend on a foreign-key embed, and the list is cached for 30 s. */
  let peopleCache = { t: 0, uid: "", rows: null };
  U.loadPeople = async function (force) {
    const me = uid();
    if (!force && peopleCache.rows && peopleCache.uid === me && Date.now() - peopleCache.t < 30000) return peopleCache.rows;
    const c = await sc().from("contacts").select("contact_user_id,nickname").eq("user_id", me);
    if (c.error) throw c.error;
    const nick = new Map((c.data || []).map((r) => [r.contact_user_id, r.nickname]));
    const ids = [...nick.keys()];
    let rows = [];
    if (ids.length) {
      const pr = await sc().from("profiles").select("id,display_name,username,avatar_url").in("id", ids);
      if (pr.error) throw pr.error;
      rows = (pr.data || []).map((p) => ({
        id: p.id,
        name: (nick.get(p.id) || p.display_name || p.username || "?").trim(),
        username: p.username || "",
        avatar_url: p.avatar_url || "",
      }));
      rows.sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: "base" }));
    }
    peopleCache = { t: Date.now(), uid: me, rows };
    return rows;
  };

  U.contactPicker = function (opts) {
    opts = opts || {};
    const selected = new Map();
    const root = document.createElement("div");
    root.className = "vn-pick";
    root.innerHTML =
      '<div class="vn-pick-search"><input type="search" placeholder="Search contacts" autocomplete="off" spellcheck="false" aria-label="Search contacts"></div>' +
      '<div class="vn-pick-grid" role="group" aria-label="Contacts"></div>';
    const grid = root.querySelector(".vn-pick-grid");
    const input = root.querySelector("input");
    let all = [];

    const fire = () => { try { opts.onChange && opts.onChange(selected); } catch (_) {} };
    const note = (txt, retry) => {
      grid.innerHTML = "";
      const d = document.createElement("div");
      d.className = "vn-pick-note";
      d.textContent = txt;
      if (retry) {
        const b = document.createElement("button");
        b.type = "button"; b.textContent = "Try again";
        b.onclick = () => load(true);
        d.appendChild(b);
      }
      grid.appendChild(d);
    };
    const tile = (p) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "vn-pick-tile" + (selected.has(p.id) ? " on" : "");
      b.setAttribute("aria-pressed", selected.has(p.id) ? "true" : "false");
      const av = document.createElement("span");
      av.className = "vn-pick-av";
      const initial = Array.from(p.name)[0] || "?";
      if (p.avatar_url) {
        const im = document.createElement("img");
        im.alt = ""; im.loading = "lazy"; im.decoding = "async"; im.src = p.avatar_url;
        im.onerror = () => { im.remove(); av.textContent = initial.toUpperCase(); };
        av.appendChild(im);
      } else av.textContent = initial.toUpperCase();
      const tick = document.createElement("i");
      tick.className = "vn-pick-tick"; tick.textContent = "✓";
      av.appendChild(tick);
      const nm = document.createElement("span");
      nm.className = "vn-pick-name"; nm.textContent = p.name;
      b.append(av, nm);
      b.onclick = () => {
        if (selected.has(p.id)) selected.delete(p.id); else selected.set(p.id, p);
        b.classList.toggle("on", selected.has(p.id));
        b.setAttribute("aria-pressed", selected.has(p.id) ? "true" : "false");
        fire();
      };
      return b;
    };
    const paint = () => {
      const q = input.value.trim().toLowerCase();
      const rows = q ? all.filter((p) => p.name.toLowerCase().includes(q) || p.username.toLowerCase().includes(q)) : all;
      if (!all.length) return note("No contacts yet. Add people from the People tab, then share again.");
      if (!rows.length) return note("No contact matches “" + input.value.trim() + "”.");
      grid.innerHTML = "";
      const frag = document.createDocumentFragment();
      rows.forEach((p) => frag.appendChild(tile(p)));
      grid.appendChild(frag);
    };
    const load = async (force) => {
      note("Loading contacts…");
      try { all = await U.loadPeople(force); paint(); }
      catch (_) { note("Couldn’t load your contacts.", true); }
    };
    input.addEventListener("input", paint);
    load(false);

    return {
      el: root,
      selected,
      ids: () => [...selected.keys()],
      focusSearch: () => { try { input.focus(); } catch (_) {} },
    };
  };

  /* Send the same message(s) (+ optional comment) to several people. One person's failure never stops the others;
     rows go in one at a time so the order in the chat is kept. Returns { sent, failed }. */
  U.sendToPeople = async function (ids, messages, comment) {
    const list = (Array.isArray(messages) ? messages : [messages]).filter(Boolean);
    const me = uid();
    let sent = 0, failed = 0;
    await Promise.all(
      ids.map(async (contactId) => {
        try {
          const convId = await U.getOrCreateDirectConversation(contactId);
          if (!convId) throw new Error("no conversation");
          for (const m of list) {
            const { error } = await sc().from("messages").insert({
              conversation_id: convId,
              sender_id: me,
              content: m.content || "",
              message_type: m.message_type || "text",
              attachment_url: m.attachment_url || null,
              attachment_name: m.attachment_name || null,
              attachment_type: m.attachment_type || null,
              attachment_size: m.attachment_size || null,
            });
            if (error) throw error;
          }
          if (comment) {
            const { error } = await sc().from("messages").insert({ conversation_id: convId, sender_id: me, content: comment, message_type: "text" });
            if (error) throw error;
          }
          sent++;
        } catch (_) { failed++; }
      })
    );
    return { sent, failed };
  };

  U.openForwardUI = function (messages) {
    const list = (Array.isArray(messages) ? messages : [messages]).filter(Boolean);
    if (!list.length) return;
    const old = $("forwardModal");
    if (old) old.remove();

    const modal = document.createElement("div");
    modal.id = "forwardModal";
    modal.className = "modal vn-fwd";
    modal.innerHTML =
      '<div class="modal-card forward-card vn-fwd-card" role="dialog" aria-label="Forward to">' +
      '<div class="modal-header"><div class="modal-title">Forward to</div><button type="button" class="close" data-fwd="close" aria-label="Close">×</button></div>' +
      '<div class="vn-fwd-what"></div>' +
      '<div class="vn-fwd-slot"></div>' +
      '<div class="vn-fwd-foot"><input type="text" class="field-input vn-fwd-comment" maxlength="500" placeholder="Add a message (optional)" autocomplete="off">' +
      '<button type="button" class="primary-btn vn-fwd-send" disabled>Send</button></div></div>';
    document.body.appendChild(modal);
    void modal.offsetWidth;
    modal.classList.add("show");

    const first = list[0] || {};
    const preview = modal.querySelector(".vn-fwd-what");
    preview.textContent =
      list.length > 1 ? list.length + " messages" : (first.content && String(first.content).trim().slice(0, 90)) || (first.attachment_name ? "📎 " + first.attachment_name : first.message_type && first.message_type !== "text" ? "[" + first.message_type + "]" : "Message");

    const sendBtn = modal.querySelector(".vn-fwd-send");
    const comment = modal.querySelector(".vn-fwd-comment");
    const picker = U.contactPicker({
      onChange: (sel) => { sendBtn.disabled = !sel.size; sendBtn.textContent = sel.size ? "Send to " + sel.size : "Send"; },
    });
    modal.querySelector(".vn-fwd-slot").appendChild(picker.el);

    const close = () => {
      if (modal.dataset.closing) return;
      modal.dataset.closing = "1";
      modal.classList.remove("show");
      setTimeout(() => modal.remove(), 260);
    };
    modal.addEventListener("click", (e) => {
      if (e.target === modal || e.target.closest('[data-fwd="close"]')) close();
    });
    sendBtn.onclick = async () => {
      if (sendBtn.disabled) return;
      const ids = picker.ids();
      if (!ids.length) { toast("Select at least one person."); return; }
      sendBtn.disabled = true;
      sendBtn.textContent = "Sending…";
      const r = await U.sendToPeople(ids, list, comment.value.trim());
      if (r.sent && !r.failed) toast(r.sent === 1 ? "Forwarded." : "Forwarded to " + r.sent + " people.");
      else if (r.sent) toast("Forwarded to " + r.sent + ", failed for " + r.failed + ".");
      else { toast("Couldn’t forward. Check your connection and try again."); sendBtn.disabled = false; sendBtn.textContent = "Send to " + ids.length; return; }
      close();
    };
  };

  // ============================================================
  // 6. DISAPPEARING MESSAGES
  // ============================================================
  U.setDisappearing = async function (conversationId, seconds) {
    const allowed = [0, 86400, 604800, 2592000];
    if (!allowed.includes(seconds)) {
      toast("Invalid duration.");
      return false;
    }
    const { error } = await sc()
      .from("conversations")
      .update({ disappearing_seconds: seconds })
      .eq("id", conversationId);
    if (error) {
      toast("Could not update disappearing messages.");
      return false;
    }
    toast(seconds === 0 ? "Disappearing messages off." : `Messages disappear after ${seconds / 86400} day(s).`);
    return true;
  };

  U.applyExpiryOnSend = function (payload, conversation) {
    const sec = conversation?.disappearing_seconds || 0;
    if (sec > 0) {
      payload.expires_at = new Date(Date.now() + sec * 1000).toISOString();
    }
    return payload;
  };

  // ============================================================
  // 7. MESSAGE REMINDERS
  // ============================================================
  U.setReminder = async function (message, when) {
    const userId = uid();
    if (!userId || !message) return false;
    let remindAt;
    const now = new Date();
    if (when === "later_today") {
      remindAt = new Date(now);
      remindAt.setHours(now.getHours() + 3);
    } else if (when === "tomorrow") {
      remindAt = new Date(now);
      remindAt.setDate(remindAt.getDate() + 1);
      remindAt.setHours(9, 0, 0, 0);
    } else if (when instanceof Date) {
      remindAt = when;
    } else {
      toast("Invalid reminder time.");
      return false;
    }
    const { error } = await sc().from("message_reminders").insert({
      user_id: userId,
      message_id: message.id,
      conversation_id: message.conversation_id,
      remind_at: remindAt.toISOString(),
    });
    if (error) {
      console.error(error);
      toast("Could not set reminder.");
      return false;
    }
    toast("Reminder set.");
    return true;
  };

  U.loadReminders = async function () {
    const userId = uid();
    if (!userId) return [];
    const { data } = await sc()
      .from("message_reminders")
      .select(
        `
        id, remind_at, notified, message_id, conversation_id,
        messages ( id, content, message_type, created_at )
      `
      )
      .eq("user_id", userId)
      .order("remind_at", { ascending: true });
    return data || [];
  };

  // Client-side check for due reminders (notification architecture reuse)
  U.checkDueReminders = async function () {
    const userId = uid();
    if (!userId) return;
    const now = new Date().toISOString();
    const { data, error } = await sc()
      .from("message_reminders")
      .select("id, message_id, conversation_id, messages(content)")
      .eq("user_id", userId)
      .eq("notified", false)
      .lte("remind_at", now)
      .limit(10);
    if (error) {
      console.error("[VN Upgrade] checkDueReminders", error);
      return;
    }
    if (!data?.length) return;
    for (const r of data) {
      const body = (r.messages?.content || "Reminder").slice(0, 120);
      // Prefer a real OS notification when we're allowed to show one --
      // but never silently drop a due reminder just because permission
      // was never granted (previously that was the *only* delivery path,
      // so on most devices/tabs reminders fired with nothing visible).
      if (typeof Notification !== "undefined") {
        if (Notification.permission === "default") {
          try { await Notification.requestPermission(); } catch (_) {}
        }
        if (Notification.permission === "granted") {
          try {
            new Notification("Message reminder", {
              body,
              data: { conversationId: r.conversation_id, messageId: r.message_id },
            });
          } catch (_) {}
        }
      }
      // Always also surface it in-app, so a reminder is never missed
      // just because the tab is focused or permission was denied.
      toast(`⏰ Reminder: ${body}`);
      await sc().from("message_reminders").update({ notified: true }).eq("id", r.id);
    }
  };

  // ============================================================
  // 8. DRAFT MESSAGES
  // ============================================================
  const DRAFT_KEY = "vn_drafts";
  U.getLocalDrafts = function () {
    try {
      return JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}");
    } catch {
      return {};
    }
  };

  // setLocalDraft used to re-parse and re-stringify the WHOLE drafts
  // object (every conversation's draft, not just this one) on every
  // single keystroke -- that's real main-thread work repeated per
  // character, and it only grows as more chats accumulate drafts,
  // which was very likely a chunk of "typing feels delayed". The
  // in-memory copy below is now the source of truth during a typing
  // burst; it's only flushed to localStorage a short moment after
  // typing pauses (or immediately when something needs it right now,
  // e.g. sending the message or leaving the chat).
  let localDraftsCache = null;
  let localDraftsDirty = false;
  let localDraftFlushTimer = null;
  let localDraftEventTimer = null;

  /* 4C-2: tell the chat list a draft changed, at most a few times a
     second, so the "Draft: …" line updates without rebuilding the
     whole list on every keystroke. */
  function announceDraftChange(conversationId) {
    if (localDraftEventTimer) return;
    localDraftEventTimer = setTimeout(() => {
      localDraftEventTimer = null;
      try { document.dispatchEvent(new CustomEvent("vn:draft-changed", { detail: { id: conversationId } })); } catch (_) {}
    }, 150);
  }

  function loadLocalDraftsCache() {
    if (localDraftsCache) return localDraftsCache;
    try {
      localDraftsCache = JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}");
    } catch {
      localDraftsCache = {};
    }
    return localDraftsCache;
  }

  function flushLocalDrafts() {
    if (!localDraftsDirty) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(loadLocalDraftsCache()));
    } catch (_) {}
    localDraftsDirty = false;
  }

  U.getLocalDrafts = function () {
    return { ...loadLocalDraftsCache() };
  };

  U.setLocalDraft = function (conversationId, text) {
    const all = loadLocalDraftsCache();
    if (!text) delete all[conversationId];
    else all[conversationId] = { text, updated: Date.now() };
    localDraftsDirty = true;

    clearTimeout(localDraftFlushTimer);
    localDraftFlushTimer = setTimeout(flushLocalDrafts, 400);
    announceDraftChange(conversationId);
  };

  // Flush whatever's pending before the page can go away, so a draft
  // never gets lost to the 400ms debounce window above.
  window.addEventListener("pagehide", flushLocalDrafts);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushLocalDrafts();
  });

  U.getLocalDraft = function (conversationId) {
    return (loadLocalDraftsCache()[conversationId] || {}).text || "";
  };

  let draftSyncTimer = null;
  U.scheduleDraftSync = function (conversationId, text) {
    U.setLocalDraft(conversationId, text);
    if (draftSyncTimer) clearTimeout(draftSyncTimer);
    draftSyncTimer = setTimeout(() => U.syncDraftToServer(conversationId, text), 2500);
  };

  U.syncDraftToServer = async function (conversationId, text) {
    const userId = uid();
    if (!userId || !conversationId) return;
    if (!text) {
      await sc()
        .from("message_drafts")
        .delete()
        .eq("user_id", userId)
        .eq("conversation_id", conversationId);
      return;
    }
    await sc().from("message_drafts").upsert(
      {
        user_id: userId,
        conversation_id: conversationId,
        content: text,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,conversation_id" }
    );
  };

  U.clearDraft = async function (conversationId) {
    U.setLocalDraft(conversationId, "");
    const userId = uid();
    if (userId) {
      await sc()
        .from("message_drafts")
        .delete()
        .eq("user_id", userId)
        .eq("conversation_id", conversationId);
    }
  };

  // ============================================================
  // 9. SCHEDULED MESSAGES
  // ============================================================
  U.scheduleMessage = async function (conversationId, payload, scheduledAt) {
    const userId = uid();
    if (!userId) return false;
    const { error } = await sc().from("scheduled_messages").insert({
      user_id: userId,
      conversation_id: conversationId,
      content: payload.content || "",
      message_type: payload.message_type || "text",
      attachment_url: payload.attachment_url || null,
      attachment_name: payload.attachment_name || null,
      attachment_type: payload.attachment_type || null,
      attachment_size: payload.attachment_size || null,
      scheduled_at: scheduledAt.toISOString(),
    });
    if (error) {
      console.error(error);
      toast("Could not schedule message.");
      return false;
    }
    toast("Message scheduled.");
    return true;
  };

  U.loadScheduled = async function () {
    const userId = uid();
    if (!userId) return [];
    const { data } = await sc()
      .from("scheduled_messages")
      .select("*")
      .eq("user_id", userId)
      .eq("sent", false)
      .eq("cancelled", false)
      .order("scheduled_at", { ascending: true });
    return data || [];
  };

  U.cancelScheduled = async function (id) {
    const { error } = await sc()
      .from("scheduled_messages")
      .update({ cancelled: true })
      .eq("id", id)
      .eq("user_id", uid());
    if (error) toast("Could not cancel.");
    else toast("Scheduled message cancelled.");
  };

  // ============================================================
  // 10. POLLS
  // ============================================================
  U.createPoll = async function (conversationId, question, options, { multiple = false, anonymous = false } = {}) {
    const userId = uid();
    if (!userId || options.length < 2 || options.length > 10) {
      toast("Poll needs 2–10 options.");
      return null;
    }
    // Create message first for timeline
    const { data: msg, error: msgErr } = await sc()
      .from("messages")
      .insert({
        conversation_id: conversationId,
        sender_id: userId,
        content: question,
        message_type: "poll",
      })
      .select()
      .single();
    if (msgErr) {
      toast("Could not create poll message.");
      return null;
    }
    const { data: poll, error } = await sc()
      .from("polls")
      .insert({
        conversation_id: conversationId,
        message_id: msg.id,
        created_by: userId,
        question,
        is_multiple: multiple,
        is_anonymous: anonymous,
      })
      .select()
      .single();
    if (error) {
      console.error(error);
      toast("Could not create poll.");
      return null;
    }
    const opts = options.map((t, i) => ({
      poll_id: poll.id,
      option_text: t,
      sort_order: i,
    }));
    await sc().from("poll_options").insert(opts);
    return poll;
  };

  U.votePoll = async function (pollId, optionId, isMultiple) {
    const userId = uid();
    if (!isMultiple) {
      // Remove previous votes for this poll
      await sc().from("poll_votes").delete().eq("poll_id", pollId).eq("user_id", userId);
    }
    const { error } = await sc().from("poll_votes").upsert(
      { poll_id: pollId, option_id: optionId, user_id: userId },
      { onConflict: "poll_id,option_id,user_id" }
    );
    if (error) {
      toast("Vote failed.");
      return false;
    }
    return true;
  };

  U.getPollResults = async function (pollId) {
    const { data: options } = await sc()
      .from("poll_options")
      .select("id, option_text, sort_order")
      .eq("poll_id", pollId)
      .order("sort_order");
    const { data: votes } = await sc()
      .from("poll_votes")
      .select("option_id, user_id")
      .eq("poll_id", pollId);
    const counts = {};
    (votes || []).forEach((v) => {
      counts[v.option_id] = (counts[v.option_id] || 0) + 1;
    });
    return { options: options || [], counts, total: (votes || []).length };
  };

  U.closePoll = async function (pollId) {
    await sc()
      .from("polls")
      .update({ is_closed: true, closed_at: new Date().toISOString() })
      .eq("id", pollId)
      .eq("created_by", uid());
  };

  // ============================================================
  // 13. USER STATUS
  // ============================================================
  U.setCustomStatus = async function (text, emoji, expiresInMinutes) {
    const userId = uid();
    if (!userId) return;
    let expires = null;
    if (expiresInMinutes) {
      expires = new Date(Date.now() + expiresInMinutes * 60000).toISOString();
    }
    await sc()
      .from("profiles")
      .update({
        custom_status: text || null,
        status_emoji: emoji || null,
        status_expires_at: expires,
      })
      .eq("id", userId);
    toast("Status updated.");
  };

  // ============================================================
  // 14–15. FOLDERS & ARCHIVE
  // ============================================================
  U.ensureDefaultFolders = async function () {
    const userId = uid();
    if (!userId) return;
    const { data } = await sc().from("chat_folders").select("id").eq("user_id", userId).limit(1);
    if (data?.length) return;
    const defaults = [
      { name: "All", is_system: true, sort_order: 0 },
      { name: "Unread", is_system: true, sort_order: 1 },
      { name: "Personal", is_system: true, sort_order: 2 },
      { name: "Archived", is_system: true, sort_order: 3 },
    ].map((f) => ({ ...f, user_id: userId }));
    await sc().from("chat_folders").insert(defaults);
  };

  U.archiveChat = async function (conversationId) {
    await sc().from("archived_chats").upsert({
      user_id: uid(),
      conversation_id: conversationId,
    });
    toast("Chat archived.");
  };

  U.unarchiveChat = async function (conversationId) {
    await sc()
      .from("archived_chats")
      .delete()
      .eq("user_id", uid())
      .eq("conversation_id", conversationId);
    toast("Chat unarchived.");
  };

  U.loadArchivedIds = async function () {
    const { data } = await sc()
      .from("archived_chats")
      .select("conversation_id")
      .eq("user_id", uid());
    return new Set((data || []).map((r) => r.conversation_id));
  };

  // ============================================================
  // 16. LINK PREVIEWS (client-side safe detection + optional EF)
  // ============================================================
  U.extractUrls = function (text) {
    if (!text) return [];
    const re = /https?:\/\/[^\s<>"']+/gi;
    return text.match(re) || [];
  };

  U.getLinkPreview = async function (url) {
    /* v80 F19: previews off = no database or network lookup, just the domain */
    try { if (window.VNX && VNX.get('linkPreviews') === false) return { url, domain: new URL(url).hostname, title: new URL(url).hostname, description: null, image_url: null }; } catch (_) {}
    const hash = btoa(unescape(encodeURIComponent(url))).slice(0, 64);
    const { data: cached } = await sc()
      .from("link_previews")
      .select("*")
      .eq("url_hash", hash)
      .maybeSingle();
    if (cached) return cached;
    // Lightweight client-only fallback (no server secrets)
    try {
      const domain = new URL(url).hostname;
      return { url, domain, title: domain, description: null, image_url: null };
    } catch {
      return null;
    }
  };

  // ============================================================
  // 17. CONTACT QR CODE
  // ============================================================
  U.generateProfileQRData = function () {
    const p = getCurrentProfile();
    if (!p) return null;
    // Safe: public username only
    return `vnmessenger://u/${encodeURIComponent(p.username || p.id)}`;
  };

  U.renderProfileQR = async function (container) {
    if (!container) return;
    const data = U.generateProfileQRData();
    if (!data) return;
    // Use a public QR API or canvas; prefer pure client
    // Simple SVG QR would need a lib; use image from free service only for demo
    // Better: draw via canvas if qrcode lib present, else text fallback
    container.innerHTML = `
      <div class="qr-fallback">
        <p>Scan to add contact</p>
        <code>${data}</code>
        <p class="muted">Username: @${(getCurrentProfile() && getCurrentProfile().username) || ""}</p>
      </div>
    `;
  };

  // ============================================================
  // 18. VN NOTES (self chat)
  // ============================================================
  U.ensureNotesConversation = async function () {
    const userId = uid();
    if (!userId) return null;
    const { data: existing } = await sc()
      .from("conversations")
      .select("id")
      .eq("is_self_notes", true)
      .eq("created_by", userId)
      .maybeSingle();
    if (existing) return existing.id;

    const { data: conv, error } = await sc()
      .from("conversations")
      .insert({
        type: "direct",
        name: "VN Notes",
        is_self_notes: true,
        created_by: userId,
      })
      .select()
      .single();
    if (error) {
      console.error(error);
      return null;
    }
    await sc().from("conversation_members").insert({
      conversation_id: conv.id,
      user_id: userId,
      role: "owner",
    });
    return conv.id;
  };

  // ============================================================
  // 19. CHAT STORAGE MANAGER
  // ============================================================
  U.getStorageStats = async function () {
    const userId = uid();
    // Sum attachment_size for messages sent by user (metadata only)
    const { data } = await sc()
      .from("messages")
      .select("attachment_size, attachment_type, message_type")
      .eq("sender_id", userId)
      .not("attachment_url", "is", null);
    const stats = { total: 0, images: 0, videos: 0, audio: 0, documents: 0, other: 0 };
    (data || []).forEach((m) => {
      const size = Number(m.attachment_size) || 0;
      stats.total += size;
      const t = (m.message_type || m.attachment_type || "").toLowerCase();
      if (t.includes("image")) stats.images += size;
      else if (t.includes("video")) stats.videos += size;
      else if (t.includes("audio")) stats.audio += size;
      else if (t.includes("file") || t.includes("document") || t.includes("pdf")) stats.documents += size;
      else stats.other += size;
    });
    return stats;
  };

  // ============================================================
  // 20. SESSION MANAGEMENT (best-effort with current auth)
  // ============================================================
  U.listSessions = async function () {
    // Supabase JS v2 does not expose full session list on free client;
    // show current session info only.
    const session = (await sc().auth.getSession()).data?.session;
    if (!session) return [];
    return [
      {
        id: "current",
        device: navigator.userAgent.slice(0, 80),
        last_active: new Date().toISOString(),
        is_current: true,
      },
    ];
  };

  U.signOutOthers = async function () {
    // Not fully supported without admin API; sign out current only option
    toast("Sign out other sessions requires project admin configuration.");
  };

  // ============================================================
  // 21. PRIVACY SETTINGS
  // ============================================================
  let privCache = null, privFor = null;
  U.loadPrivacy = async function () {
    const userId = uid();
    if (privCache && privFor === userId) return Object.assign({}, privCache);      // v108: read once per app open, saves keep the copy current
    const { data } = await sc()
      .from("privacy_settings")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (data) { privCache = data; privFor = userId; return Object.assign({}, data); }
    const defaults = {
      user_id: userId,
      last_seen_visibility: "everyone",
      online_visibility: "everyone",
      read_receipts: true,
      typing_indicator: true,
      profile_visibility: "everyone",
      notification_preview: true,
      disappearing_default: 0,
    };
    await sc().from("privacy_settings").upsert(defaults);
    privCache = defaults; privFor = userId;
    return Object.assign({}, defaults);
  };

  U.savePrivacy = async function (patch) {
    const userId = uid();
    await sc()
      .from("privacy_settings")
      .upsert({ user_id: userId, ...patch, updated_at: new Date().toISOString() });
    if (privCache && privFor === userId) privCache = Object.assign({}, privCache, patch);
    toast("Privacy settings saved.");
  };

  // ============================================================
  // 22. BLOCK / REPORT
  // ============================================================
  U.blockUser = async function (blockedId) {
    const { error } = await sc().from("blocked_users").upsert({
      blocker_id: uid(),
      blocked_id: blockedId,
    });
    if (error) toast("Could not block.");
    else toast("User blocked.");
  };

  U.unblockUser = async function (blockedId) {
    await sc()
      .from("blocked_users")
      .delete()
      .eq("blocker_id", uid())
      .eq("blocked_id", blockedId);
    toast("User unblocked.");
  };

  U.loadBlocked = async function () {
    const { data } = await sc()
      .from("blocked_users")
      .select("blocked_id, created_at, profiles:blocked_id(display_name, username, avatar_url)")
      .eq("blocker_id", uid());
    return data || [];
  };

  U.reportUser = async function (reportedId, reason, messageId) {
    // v62: goes through the server function (checks the message, rate-limits, writes the report)
    const { error } = await sc().rpc("vn_report", {
      p_reported: reportedId,
      p_reason: reason || null,
      p_message: messageId || null,
    });
    if (error) { toast(error.code === "54000" ? "Too many reports today." : "Could not send the report."); return; }
    toast("Report submitted.");
  };

  // ============================================================
  // 23–27. AI + TRANSLATION (use existing AI path; no keys in frontend)
  // ============================================================
  // js/app.js now defines a real global `callAI(prompt)` (a thin
  // wrapper around the already-deployed `vnstudy-ai` Edge Function).
  // It THROWS on failure rather than returning null/undefined, so
  // every caller below awaits it inside try/catch and surfaces
  // err.message as a toast instead of letting a rejected promise
  // disappear silently (which is what happened before -- a failed
  // call here just looked like "AI said nothing").
  U.translateMessage = async function (text, targetLang) {
    if (typeof callAI !== "function") {
      toast("Translation requires AI configuration.");
      return null;
    }
    try {
      return await callAI(
        `Translate the following to ${targetLang}. Return only the translation:\n\n${text}`
      );
    } catch (err) {
      toast(err?.message || "Translation failed.");
      return null;
    }
  };

  U.AI_MESSAGE_ACTIONS = [
    { action: "explain", label: "Explain", prompt: (t) => `Explain this message briefly:\n${t}` },
    { action: "summarize", label: "Summarize", prompt: (t) => `Summarize in 1-2 sentences:\n${t}` },
    { action: "translate", label: "Translate to English", prompt: (t) => `Translate to English:\n${t}` },
    { action: "rewrite", label: "Rewrite more clearly", prompt: (t) => `Rewrite more clearly:\n${t}` },
    { action: "shorter", label: "Make shorter", prompt: (t) => `Make shorter:\n${t}` },
    { action: "polite", label: "Make more polite", prompt: (t) => `Rewrite more politely:\n${t}` },
    { action: "reply", label: "Suggest a reply", prompt: (t) => `Suggest a short reply to:\n${t}` },
  ];

  U.aiMessageAction = async function (action, message) {
    const text = message?.content || "";
    if (!text) return null;
    const entry =
      U.AI_MESSAGE_ACTIONS.find((a) => a.action === action) ||
      U.AI_MESSAGE_ACTIONS[0];
    if (typeof callAI !== "function") {
      toast("AI not configured.");
      return null;
    }
    try {
      return await callAI(entry.prompt(text));
    } catch (err) {
      toast(err?.message || "AI request failed.");
      return null;
    }
  };

  U.summarizeConversation = async function (messages, rangeLabel) {
    const slice = messages.slice(-(rangeLabel === 50 ? 50 : 20));
    const body = slice
      .map((m) => `${m.sender_id === uid() ? "Me" : "Them"}: ${m.content || "[media]"}`)
      .join("\n");
    const prompt = `Summarize this chat. Include: main topics, important messages, questions, action items.\n\n${body}`;
    if (typeof callAI !== "function") return null;
    try {
      return await callAI(prompt);
    } catch (err) {
      toast(err?.message || "Summary failed.");
      return null;
    }
  };

  U.aiCatchUp = async function (unreadMessages) {
    const body = unreadMessages
      .map((m) => `${m.sender_id === uid() ? "Me" : "Them"}: ${m.content || "[media]"}`)
      .join("\n");
    const prompt = `Catch me up on these unread messages. List important points, questions directed at me, and action items.\n\n${body}`;
    if (typeof callAI !== "function") return null;
    try {
      return await callAI(prompt);
    } catch (err) {
      toast(err?.message || "Catch-up failed.");
      return null;
    }
  };

  // ============================================================
  // 28–29. EXPORT
  // ============================================================
  U.exportConversation = async function (conversationId, format) {
    const { data } = await sc()
      .from("messages")
      .select("id, content, message_type, created_at, sender_id, profiles:sender_id(display_name, username)")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });
    const rows = data || [];
    if (format === "json") {
      const blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
      U.downloadBlob(blob, `chat-${conversationId}.json`);
    } else {
      const lines = rows.map(
        (m) =>
          `[${m.created_at}] ${m.profiles?.display_name || m.profiles?.username || m.sender_id}: ${m.content || "[" + m.message_type + "]"}`
      );
      const blob = new Blob([lines.join("\n")], { type: "text/plain" });
      U.downloadBlob(blob, `chat-${conversationId}.txt`);
    }
  };

  U.exportMyData = async function () {
    const userId = uid();
    const [profile, saved, privacy, settings] = await Promise.all([
      sc().from("profiles").select("id,username,display_name,bio,avatar_url,created_at,custom_status,status_emoji").eq("id", userId).single(),
      sc().from("saved_messages").select("*, messages(*)").eq("user_id", userId),
      sc().from("privacy_settings").select("*").eq("user_id", userId).maybeSingle(),
      sc().from("user_settings").select("*").eq("user_id", userId).maybeSingle(),
    ]);
    const payload = {
      exported_at: new Date().toISOString(),
      profile: profile.data,
      saved_messages: saved.data,
      privacy: privacy.data,
      settings: settings.data,
    };
    // Strip secrets if any leaked into profile
    if (payload.profile) {
      delete payload.profile.password;
      delete payload.profile.access_token;
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    U.downloadBlob(blob, "vn-messenger-my-data.json");
  };

  U.downloadBlob = function (blob, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // ============================================================
  // PIN helper
  // ============================================================
  U.pinMessage = async function (message) {
    await sc().from("pinned_messages").upsert({
      conversation_id: message.conversation_id,
      message_id: message.id,
      pinned_by: uid(),
    });
  };

  // ============================================================
  // HOOK: extend message menu
  // ============================================================
  // Previously this appended four *unstyled* plain-text <button>
  // elements ("Save", "Remind", "AI", "Select") straight into the
  // same row as the app's real menu -- which is a row of matching
  // circular icon buttons (reply/copy/react/edit/delete/forward/pin).
  // Browser-default text buttons dropped into that row looked broken
  // and permanently cluttered every single message.
  //
  // "Select" is gone entirely now: long-press already enters selection
  // mode WhatsApp-style, so a persistent Select button under every
  // message was redundant with that.
  //
  // Save / Remind / AI are still here, just folded into one small
  // icon button ("more") that matches the existing style and opens a
  // compact dropdown -- so the per-message row stays exactly as clean
  // as it was before this module existed, with one extra icon instead
  // of three stray text labels.
  U.enhanceMessageMenu = function (menu, message, mine) {
    if (!menu || !message || message.is_deleted) return;

    const moreBtn = createMessageMenuButton("more", "More");
    const wrap = document.createElement("span");
    wrap.className = "vn-more-anchor";
    wrap.appendChild(moreBtn);

    moreBtn.onclick = (event) => {
      event.stopPropagation();
      U.toggleMoreMenu(wrap, message);
    };

    menu.appendChild(wrap);
  };

  // Result of an "AI actions" pick is shown in a proper modal instead
  // of a browser alert() -- alert() blocks the whole tab, can't be
  // styled, truncates awkwardly on mobile, and offers no way to copy
  // the text back out.
  U.showAiResultModal = function (title, text) {
    let modal = $("aiActionResultModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "aiActionResultModal";
      modal.className = "modal";
      modal.innerHTML = `
        <div class="modal-card ai-result-card">
          <div class="modal-header">
            <div class="modal-title" id="aiActionResultTitle"></div>
            <button type="button" class="close" id="aiActionResultClose">×</button>
          </div>
          <div class="ai-result-body" id="aiActionResultBody"></div>
          <button type="button" class="primary-btn" id="aiActionResultCopy">Copy</button>
        </div>
      `;
      document.body.appendChild(modal);
      modal.addEventListener("click", (e) => {
        if (e.target === modal) modal.classList.remove("show");
      });
      modal.querySelector("#aiActionResultClose").onclick = () =>
        modal.classList.remove("show");
    }
    modal.querySelector("#aiActionResultTitle").textContent = title;
    modal.querySelector("#aiActionResultBody").textContent = text;
    modal.querySelector("#aiActionResultCopy").onclick = () => {
      if (typeof copyToClipboard === "function") copyToClipboard(text, "Copied.");
      else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast("Copied."));
    };
    void modal.offsetWidth; // commit hidden state so the open transition runs
    modal.classList.add("show");
  };

  // "Remind me" used to be a prompt() box that wanted you to type
  // "later_today", "tomorrow" or an ISO date. It's a bottom sheet now.
  const pad2 = (n) => String(n).padStart(2, "0");
  const toLocalInputValue = (d) =>
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const fmtTime = (d) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  // Resolves to "later_today" | "tomorrow" | Date | null (dismissed).
  U.pickReminderTime = function () {
    return VNUI.sheet({
      title: "Remind me",
      render(body, done) {
        const now = new Date();
        const inThree = new Date(now.getTime() + 3 * 3600 * 1000);
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(9, 0, 0, 0);

        const addOption = (label, sub, value) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "vn-sheet-item";
          const l = document.createElement("span");
          l.className = "vn-sheet-item-label";
          l.textContent = label;
          const sm = document.createElement("span");
          sm.className = "vn-sheet-item-sub";
          sm.textContent = sub;
          btn.append(l, sm);
          btn.onclick = () => done(value);
          body.appendChild(btn);
        };
        addOption("Later today", `In 3 hours · ${fmtTime(inThree)}`, "later_today");
        addOption("Tomorrow morning", `${fmtTime(tomorrow)}`, "tomorrow");

        const custom = document.createElement("div");
        custom.className = "vn-sheet-custom";
        const label = document.createElement("label");
        label.textContent = "Pick date & time";
        const input = document.createElement("input");
        input.type = "datetime-local";
        input.min = toLocalInputValue(now);
        input.value = toLocalInputValue(new Date(now.getTime() + 3600 * 1000));
        label.appendChild(document.createElement("br"));
        const err = document.createElement("div");
        err.className = "vn-sheet-error";
        err.setAttribute("role", "alert");
        const set = document.createElement("button");
        set.type = "button";
        set.className = "vn-btn vn-btn-primary";
        set.textContent = "Set reminder";
        set.onclick = () => {
          const d = new Date(input.value);
          if (isNaN(d.getTime()) || d.getTime() <= Date.now()) {
            err.textContent = "Choose a time in the future.";
            return;
          }
          done(d);
        };
        custom.append(label, input, err, set);
        body.appendChild(custom);
      },
    });
  };

  // The dropdown lives in a body-level popover (js/ui.js): the old
  // absolutely-positioned child of the bubble was clipped by the row's
  // paint containment and had to be hand-flipped to stay on screen.
  // It also now opens instantly -- the saved/unsaved state used to be
  // fetched *before* anything was shown.
  U.toggleMoreMenu = function (anchor, message) {
    const key = "more:" + message.id;
    if (VNUI.isPopoverOpen(key)) {
      VNUI.closePopover();
      return;
    }

    const dropdown = document.createElement("div");
    dropdown.className = "vn-more-menu";
    dropdown.setAttribute("role", "menu");

    const addItem = (label, onClick, extraClass) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "vn-more-menu-item" + (extraClass ? " " + extraClass : "");
      btn.setAttribute("role", "menuitem");
      btn.textContent = label;
      btn.onclick = (e) => {
        e.stopPropagation();
        onClick();
      };
      dropdown.appendChild(btn);
      return btn;
    };

    let renderAiMenu;

    const renderMainMenu = () => {
      dropdown.innerHTML = "";

      let saved = false;
      const saveBtn = addItem("Save", () => {
        VNUI.closePopover();
        saved ? U.unsaveMessage(message.id) : U.saveMessage(message);
      });
      U.isMessageSaved(message.id)
        .then((v) => {
          saved = !!v;
          if (saveBtn.isConnected) saveBtn.textContent = saved ? "Unsave" : "Save";
        })
        .catch(() => {});

      addItem("Remind me", async () => {
        VNUI.closePopover();
        const when = await U.pickReminderTime();
        if (when) U.setReminder(message, when);
      });

      addItem("AI actions ›", () => renderAiMenu());

      VNUI.repositionPopover();
    };

    renderAiMenu = () => {
      dropdown.innerHTML = "";

      addItem("‹ Back", () => renderMainMenu(), "vn-more-menu-back");

      for (const entry of U.AI_MESSAGE_ACTIONS) {
        addItem(entry.label, async () => {
          VNUI.closePopover();
          toast("Asking AI…");
          const result = await U.aiMessageAction(entry.action, message);
          if (result) U.showAiResultModal(entry.label, result);
        });
      }

      VNUI.repositionPopover();
    };

    renderMainMenu();

    VNUI.popover(anchor, dropdown, {
      key,
      placement: "top",
      align: "end",
      ignore: [anchor],
    });
  };

  // ============================================================
  // BOOT: periodic lightweight checks (no continuous EF)
  // ============================================================
  U.boot = function () {
    // Draft restore when opening composer
    document.addEventListener("vn:conversation-opened", (e) => {
      U.exitSelectionMode();
      const id = e.detail?.id;
      if (!id) return;
      const draft = U.getLocalDraft(id);
      const input = $("messageInput") || document.querySelector("#composerInput, textarea.message-input, #msgInput");
      if (input && draft && !input.value) input.value = draft;
    });

    // Auto-save drafts
    const input = $("messageInput") || document.querySelector("textarea.message-input, #composerInput");
    if (input) {
      input.addEventListener("input", () => {
        // While editing a sent message the box holds *that* text, not a draft.
        if (typeof isEditingMessage === "function" && isEditingMessage()) return;
        const conv = getCurrentConversation();
        if (conv?.id) U.scheduleDraftSync(conv.id, input.value);
      });
    }

    // Reminder poll every 2 minutes (lightweight), plus an immediate
    // check shortly after boot so a reminder that came due while the
    // app was closed shows up as soon as it's reopened, not up to two
    // minutes later.
    setTimeout(() => U.checkDueReminders(), 4000);
    setInterval(() => U.checkDueReminders(), 120000);

    // Default folders once
    setTimeout(() => U.ensureDefaultFolders(), 3000);

  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setTimeout(U.boot, 500));
  } else {
    setTimeout(U.boot, 500);
  }
})(typeof window !== "undefined" ? window : globalThis);
