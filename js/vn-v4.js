/* =========================================================
   VNmessenger UI v4  (presentation + interaction layer)

   Adds, without touching the database or app logic:
   - lite mode for low-RAM / slow devices
   - message grouping, day dividers, avatar gutter, "Seen"
   - long-press menu (reactions + actions), double-tap to like
   - tap a message to show its time
   - in-app banner + notification prompt + test notification
   - deep link from a notification (?c=<conversation id>)
   - more chat wallpapers, "use for all chats"
   Everything degrades silently: if a hook is missing the app
   behaves exactly as before.
========================================================= */
(function ()
{
    "use strict";

    const $ = id => document.getElementById(id);
    const root = document.documentElement;
    const reduce = window.matchMedia
        && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    /* ---------------------------------------------------------
       1. LITE MODE
    --------------------------------------------------------- */
    (function liteMode()
    {
        let forced = null;

        try { forced = localStorage.getItem("vn_lite"); } catch (e) { /* storage blocked */ }

        const conn = navigator.connection || {};
        const memory = navigator.deviceMemory || 4;
        const cores = navigator.hardwareConcurrency || 4;

        const auto =
            memory <= 2 ||
            cores <= 2 ||
            conn.saveData === true ||
            /(^|-)2g$/.test(conn.effectiveType || "") ||
            reduce;

        const lite = forced === "on" ? true : forced === "off" ? false : auto;

        root.classList.toggle("vn-lite", lite);

        document.addEventListener("visibilitychange", () =>
            root.classList.toggle("vn-hidden", document.visibilityState === "hidden"));
    })();

    /* body.chat-open mirrors #chatView.show (replaces :has() on old browsers) */
    const chatView = $("chatView");

    if (chatView && "MutationObserver" in window)
    {
        const sync = () => document.body.classList.toggle(
            "chat-open", chatView.classList.contains("show"));

        new MutationObserver(sync).observe(chatView, { attributes: true, attributeFilter: ["class"] });
        sync();
    }

    /* ---------------------------------------------------------
       2. helpers over app globals (all guarded)
    --------------------------------------------------------- */
    const msgs = () => (typeof currentMessages !== "undefined" ? currentMessages : []);
    const me = () => (typeof currentProfile !== "undefined" ? currentProfile : null);
    const other = () => (typeof currentOtherUser !== "undefined" ? currentOtherUser : null);
    const conv = () => (typeof currentConversation !== "undefined" ? currentConversation : null);

    function dayKey(d)
    {
        return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate();
    }

    function dayLabel(d)
    {
        const now = new Date();
        const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        const diff = dayKey(now) - dayKey(d);

        if (diff === 0) return "Today " + time;
        if (diff === 1) return "Yesterday " + time;

        const days = (now - d) / 864e5;

        if (days < 6)
            return d.toLocaleDateString([], { weekday: "short" }) + " " + time;

        return d.toLocaleDateString([], { day: "numeric", month: "short",
            year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" }) + " " + time;
    }

    const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f|\s){1,6}$/u;

    function isEmojiOnly(text)
    {
        try { return !!text && text.length <= 24 && EMOJI_ONLY.test(text.trim()); }
        catch (e) { return false; }
    }

    /* ---------------------------------------------------------
       3. decorate: grouping, day dividers, avatars, seen label
    --------------------------------------------------------- */
    const box = $("messages");
    let decorateQueued = false;

    function decorate()
    {
        decorateQueued = false;

        if (!box || !me()) return;

        const byId = new Map();
        msgs().forEach(m => byId.set(String(m.id), m));

        const rows = Array.prototype.filter.call(box.children,
            el => el.classList && el.classList.contains("message-row"));

        const entries = rows.map(row => ({ row, m: byId.get(row.dataset.messageId) }));

        const direct = !conv() || !conv().type || conv().type === "direct";

        let prev = null;

        for (let i = 0; i < entries.length; i++)
        {
            const { row, m } = entries[i];

            if (!m) { prev = null; continue; }

            const next = entries[i + 1] && entries[i + 1].m;
            const d = new Date(m.created_at || Date.now());

            const near = (a, b) => a && b
                && a.sender_id === b.sender_id
                && Math.abs(new Date(a.created_at) - new Date(b.created_at)) < 5 * 60000
                && dayKey(new Date(a.created_at)) === dayKey(new Date(b.created_at));

            const joinsPrev = near(prev, m);
            const joinsNext = near(m, next);

            const cls = joinsPrev ? (joinsNext ? "vn-g-mid" : "vn-g-last")
                                  : (joinsNext ? "vn-g-first" : "vn-g-single");

            if (!row.classList.contains(cls))
            {
                row.classList.remove("vn-g-first", "vn-g-mid", "vn-g-last", "vn-g-single");
                row.classList.add(cls);
            }

            /* day / time divider */
            const gap = prev ? d - new Date(prev.created_at) : Infinity;
            const needsDay = !prev || dayKey(d) !== dayKey(new Date(prev.created_at)) || gap >= 60 * 60000;

            const before = row.previousElementSibling;
            const hasDay = before && before.classList.contains("vn-day");

            if (needsDay && !hasDay)
            {
                const div = document.createElement("div");
                div.className = "vn-day";
                div.textContent = dayLabel(d);
                box.insertBefore(div, row);
            }
            else if (!needsDay && hasDay)
                before.remove();
            else if (needsDay && hasDay && before.dataset.t !== String(+d))
                before.textContent = dayLabel(d);

            if (needsDay)
            {
                const div = row.previousElementSibling;
                if (div && div.classList.contains("vn-day")) div.dataset.t = String(+d);
            }

            /* avatar beside the last message of their group */
            const wantAvatar = direct && row.classList.contains("theirs")
                && (cls === "vn-g-last" || cls === "vn-g-single");
            const av = row.querySelector(":scope > .vn-av");

            if (wantAvatar && !av)
            {
                const o = other() || {};
                const el = document.createElement("span");
                el.className = "vn-av";

                if (o.avatar_url)
                {
                    const img = document.createElement("img");
                    img.alt = "";
                    img.loading = "lazy";
                    img.decoding = "async";
                    img.src = o.avatar_url;
                    el.appendChild(img);
                }
                else
                {
                    const w = String(o.display_name || o.username || "?").trim().split(/\s+/);
                    el.textContent = ((w[0] || "?")[0] + (w.length > 1 ? w[w.length - 1][0] : "")).toUpperCase();
                }

                row.insertBefore(el, row.firstChild);
            }
            else if (!wantAvatar && av)
                av.remove();

            /* emoji-only message: no bubble */
            const bubble = row.querySelector(".bubble");
            const text = row.querySelector(".message-text");

            if (bubble && text)
                bubble.classList.toggle("vn-emoji-only",
                    !m.attachment_url && !m.reply_to_id && isEmojiOnly(m.content));

            prev = m;
        }

        updateSeen();
    }

    function queueDecorate()
    {
        if (decorateQueued) return;
        decorateQueued = true;
        (window.requestAnimationFrame || setTimeout)(decorate);
    }

    function updateSeen()
    {
        if (!box || !me()) return;

        const old = box.querySelector(".vn-seen");

        const list = msgs().filter(m => !String(m.id).startsWith("local-"));
        const last = list[list.length - 1];

        if (!last || last.sender_id !== me().id || last.is_deleted)
        {
            if (old) old.remove();
            return;
        }

        const row = box.querySelector('.message-row[data-message-id="' + last.id + '"]');

        if (!row) return;

        const has = set => set && Array.from(set).some(id => id !== me().id);
        const text =
            has(typeof readsByMessage !== "undefined" && readsByMessage[last.id]) ? "Seen" :
            has(typeof deliveriesByMessage !== "undefined" && deliveriesByMessage[last.id]) ? "Delivered" :
            "Sent";

        if (old && old.previousElementSibling === row)
        {
            if (old.textContent !== text) old.textContent = text;
            return;
        }

        if (old) old.remove();

        const el = document.createElement("div");
        el.className = "vn-seen";
        el.textContent = text;
        row.after(el);
    }

    if (box && "MutationObserver" in window)
    {
        new MutationObserver(records =>
        {
            for (const r of records)
                for (const n of r.addedNodes)
                    if (n.nodeType === 1 && n.classList.contains("message-row"))
                        return queueDecorate();
        }).observe(box, { childList: true });

        /* v75 P6: seen marker updates on new messages (observer above) and when the tab becomes visible; no timer */
        document.addEventListener("visibilitychange", () =>
        {
            if (document.visibilityState === "visible" && chatView && chatView.classList.contains("show"))
                updateSeen();
        });
    }

    /* chat list: bold unread rows without needing :has() */
    const list = $("chatList");

    if (list && "MutationObserver" in window)
    {
        let q = false;
        new MutationObserver(() =>
        {
            if (q) return;
            q = true;
            (window.requestAnimationFrame || setTimeout)(() =>
            {
                q = false;
                list.querySelectorAll(".list-item").forEach(li =>
                    li.classList.toggle("vn-unread", !!li.querySelector(".unread-dot")));
            });
        }).observe(list, { childList: true, subtree: true });
    }

    /* ---------------------------------------------------------
       4. composer: camera-style attach button, Send/mic switch
    --------------------------------------------------------- */
    const input = $("messageInput");
    const composer = document.querySelector("#chatView .composer");

    if (input && composer)
    {
        const syncText = () =>
            composer.classList.toggle("vn-has-text", input.value.trim().length > 0);

        input.addEventListener("input", syncText, { passive: true });

        /* the app clears the field programmatically after sending */
        try
        {
            const d = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");

            Object.defineProperty(input, "value", {
                configurable: true,
                get() { return d.get.call(this); },
                set(v) { d.set.call(this, v); syncText(); }
            });
        }
        catch (e) { /* fall back to input events only */ }

        syncText();

        const attach = $("attachBtn");

        if (attach)
        {
            attach.title = "Photo or file";
            attach.setAttribute("aria-label", "Photo or file");
            attach.innerHTML =
                '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>';
        }

        const send = $("sendBtn");

        if (send && !send.querySelector(".vn-send-label"))
        {
            const label = document.createElement("span");
            label.className = "vn-send-label";
            label.textContent = "Send";
            send.appendChild(label);
        }
    }

    /* ---------------------------------------------------------
       5. gestures: tap = time, double-tap = like, long-press = menu
    --------------------------------------------------------- */
    const HEART = "\u2764\uFE0F";
    const QUICK = [HEART, "\uD83D\uDE02", "\uD83D\uDE2E", "\uD83D\uDE22", "\uD83D\uDE21", "\uD83D\uDC4D"];

    const messageOf = row => msgs().find(m => String(m.id) === row.dataset.messageId);

    const reactedByMe = (m, emoji) =>
    {
        try
        {
            const set = reactionsByMessage[m.id] && reactionsByMessage[m.id][emoji];
            return !!set && set.has(me().id);
        }
        catch (e) { return false; }
    };

    function react(m, emoji, allowRemove)
    {
        if (!m || typeof addReaction !== "function") return;

        if (reactedByMe(m, emoji))
        {
            if (allowRemove && typeof removeReaction === "function") removeReaction(m, emoji);
            return;
        }

        addReaction(m, emoji);
    }

    function burst(x, y)
    {
        if (reduce) return;

        const h = document.createElement("div");
        h.className = "vn-heart";
        h.textContent = HEART;
        h.style.left = x + "px";
        h.style.top = y + "px";
        document.body.appendChild(h);
        setTimeout(() => h.remove(), 900);
    }

    let pressTimer = 0;
    let pressStart = null;
    let suppressUntil = 0;
    let pressDown = false;      /* finger/pen still on the screen after the menu opened */
    let menuOpenedAt = 0;
    let hideHover = () => {};
    const DESKTOP = window.matchMedia ? window.matchMedia("(hover:hover) and (pointer:fine)") : { matches: false };
    let lastTap = { id: null, t: 0, x: 0, y: 0 };
    let singleTimer = 0;

    const interactive = el => el.closest(
        "button, a, input, textarea, video, audio, canvas, .reactions, .message-menu, .voice-player, .vn-av");

    function closeMenu()
    {
        const cm = document.querySelector(".vn-cm");

        if (!cm) return;

        cm.classList.remove("on");
        setTimeout(() => cm.remove(), reduce ? 0 : 200);
    }

    /* run a toolbar action after leaving selection mode (selection mode
       hides the composer / edit bar, which made Edit look dead) */
    function runAction(src)
    {
        closeMenu();

        setTimeout(() =>
        {
            try
            {
                if (window.VNUpgrade && window.VNUpgrade.selection && window.VNUpgrade.selection.active)
                    window.VNUpgrade.exitSelectionMode();
            }
            catch (e) { /* ignore */ }

            src.click();
        }, 30);
    }

    function listButton(label, onClick, cls)
    {
        const b = document.createElement("button");
        b.type = "button";
        if (cls) b.className = cls;
        const span = document.createElement("span");
        span.textContent = label;
        b.appendChild(span);
        b.addEventListener("click", e => { e.stopPropagation(); onClick(); });
        return b;
    }

    function showMore(cm, actions, m)
    {
        const U = window.VNUpgrade || {};

        const main = () =>
        {
            actions.textContent = "";

            const save = listButton("Save", () =>
            {
                closeMenu();
                if (save.dataset.saved === "1" && U.unsaveMessage) U.unsaveMessage(m.id);
                else if (U.saveMessage) U.saveMessage(m);
            });
            actions.appendChild(save);

            if (U.isMessageSaved)
                U.isMessageSaved(m.id).then(v =>
                {
                    if (v) { save.dataset.saved = "1"; save.firstChild.textContent = "Unsave"; }
                }).catch(() => {});

            actions.appendChild(listButton("Remind me", async () =>
            {
                closeMenu();
                if (!U.pickReminderTime) return;
                const when = await U.pickReminderTime();
                if (when && U.setReminder) U.setReminder(m, when);
            }));

            if (U.AI_MESSAGE_ACTIONS && U.aiMessageAction)
                actions.appendChild(listButton("AI actions \u203A", ai));
        };

        const ai = () =>
        {
            actions.textContent = "";
            actions.appendChild(listButton("\u2039 Back", main));

            U.AI_MESSAGE_ACTIONS.forEach(entry =>
                actions.appendChild(listButton(entry.label, async () =>
                {
                    closeMenu();
                    if (typeof showToast === "function") showToast("Asking AI\u2026");
                    const result = await U.aiMessageAction(entry.action, m);
                    if (result && U.showAiResultModal) U.showAiResultModal(entry.label, result);
                })));
        };

        main();
    }

    window.VN_MENU_LONGPRESS = true;

    function openMenu(row)
    {
        /* Android also fires "contextmenu" ~100ms after our own timer; a
           second open used to tear the first one down and flicker. */
        const live = document.querySelector(".vn-cm.on");
        if (live && live.__row === row && Date.now() - menuOpenedAt < 1500) return;

        closeMenu();
        hideHover();
        menuOpenedAt = Date.now();

        const m = messageOf(row);
        const bubble = row.querySelector(".bubble");

        if (!m || !bubble) return;

        if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) { /* ignore */ }

        /* v51: no scrolling of the list while the finger is down (that cancelled the press for messages near the top);
           the layout below shifts the bubble, reaction bar and list into the clear area instead */
        const r = bubble.getBoundingClientRect();

        const vw = window.innerWidth, vh = window.innerHeight;
        const mine = row.classList.contains("mine");

        const cm = document.createElement("div");
        cm.className = "vn-cm";
        cm.__row = row;

        const dim = document.createElement("div");
        dim.className = "vn-cm-dim";
        dim.addEventListener("click", () =>
        {
            /* The finger that opened the menu lands its release (and the
               synthetic click) on this overlay. That must never close it,
               however long the user kept holding. */
            if (pressDown || Date.now() < suppressUntil) return;
            closeMenu();
        });
        dim.addEventListener("contextmenu", e => { e.preventDefault(); closeMenu(); });
        cm.appendChild(dim);

        /* clone of the bubble so the original layout never moves */
        const clone = document.createElement("div");
        clone.className = "vn-cm-clone " + (mine ? "mine" : "theirs");
        const cb = bubble.cloneNode(true);
        clone.appendChild(cb);
        clone.style.left = r.left + "px";
        clone.style.top = r.top + "px";
        clone.style.width = r.width + "px";
        cm.appendChild(clone);

        /* reactions */
        const bar = document.createElement("div");
        bar.className = "vn-cm-bar";

        QUICK.forEach(emoji =>
        {
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = emoji;
            b.setAttribute("aria-label", "React " + emoji);
            if (reactedByMe(m, emoji)) b.className = "mine";
            b.addEventListener("click", () => { react(m, emoji, true); closeMenu(); });
            bar.appendChild(b);
        });

        cm.appendChild(bar);

        /* actions mirror the (hidden) toolbar the app already builds */
        const actions = document.createElement("div");
        actions.className = "vn-cm-list";

        const seenTitles = Object.create(null);

        row.querySelectorAll(".message-menu button").forEach(src =>
        {
            const title = src.getAttribute("title") || src.getAttribute("aria-label");

            if (!title || /^react$/i.test(title)) return;

            /* v97: one row per action (several modules add the same button to the hidden toolbar) */
            const shown = /^unsend/i.test(title) ? "Unsend" : title;
            const dupKey = shown.toLowerCase().replace(/^(un)?(star|pin)\b.*$/, "$2");
            if (seenTitles[dupKey]) return;
            seenTitles[dupKey] = 1;

            const b = document.createElement("button");
            b.type = "button";
            if (src.classList.contains("danger")) b.className = "danger";

            const span = document.createElement("span");
            span.textContent = shown;
            b.appendChild(span);

            const icon = src.querySelector("svg");
            if (icon) b.appendChild(icon.cloneNode(true));

            b.addEventListener("click", e =>
            {
                e.stopPropagation();

                /* "More" opens a sub-list inside this menu (the old popover
                   was anchored to a hidden button and sat under the menu) */
                if (/^more$/i.test(title)) { showMore(cm, actions, m, mine, r); return; }

                runAction(src);
            });
            actions.appendChild(b);
        });

        /* Select: enters multi-select mode only when asked for */
        if (window.VNUpgrade && typeof window.VNUpgrade.enterSelectionMode === "function")
        {
            const sel = document.createElement("button");
            sel.type = "button";
            const ss = document.createElement("span");
            ss.textContent = "Select";
            sel.appendChild(ss);
            sel.addEventListener("click", e =>
            {
                e.stopPropagation();
                closeMenu();
                setTimeout(() => window.VNUpgrade.enterSelectionMode(m.id), 30);
            });
            actions.appendChild(sel);
        }

        /* AI helpers (catch-up, summary, replies, tone) -- moved here from the message box */
        const VP = window.VNPro;

        if (VP && typeof VP.aiChatActions === "function" && (!VP.prefs || VP.prefs().aiTools !== false))
        {
            const mainNodes = Array.prototype.slice.call(actions.children);

            const showAiList = () =>
            {
                actions.textContent = "";
                actions.appendChild(listButton("\u2039 Back", () =>
                {
                    actions.textContent = "";
                    mainNodes.forEach(n => actions.appendChild(n));
                }));

                VP.aiChatActions(m).forEach(entry =>
                {
                    const b = listButton(entry.label, () => { closeMenu(); setTimeout(entry.run, 60); });

                    if (entry.sub)
                    {
                        const small = document.createElement("small");
                        small.textContent = entry.sub;
                        b.firstChild.appendChild(small);
                    }

                    actions.appendChild(b);
                });
            };

            const aiEntry = listButton("\u2728 AI \u203A", showAiList);
            aiEntry.classList.add("vn-cm-ai");
            actions.appendChild(aiEntry);
            mainNodes.push(aiEntry);
        }

        cm.appendChild(actions);
        document.body.appendChild(cm);

        /* layout: bar above, bubble, list below; keep everything on screen.
           v39.2: a long action list scrolls, a tall bubble is cropped, and the
           safe areas are respected so no action ends up off-screen. */
        const barH = 54, gap = 8;
        const top0 = Math.max(0, parseInt(getComputedStyle(root).getPropertyValue("--sat")) || 0) + 8;
        const sab = Math.max(0, parseInt(getComputedStyle(root).getPropertyValue("--sab")) || 0);
        const usable = vh - top0 - sab - 12;
        let listH = actions.scrollHeight || actions.offsetHeight || 0;
        const maxList = Math.max(120, Math.floor((usable - barH - gap * 3) * 0.6));
        if (listH > maxList) { actions.style.maxHeight = maxList + "px"; actions.style.overflowY = "auto"; listH = maxList; }
        let bubbleH = r.height;
        const maxBubble = Math.max(64, usable - barH - gap * 3 - listH);
        if (bubbleH > maxBubble) { bubbleH = maxBubble; clone.style.maxHeight = maxBubble + "px"; clone.style.overflow = "hidden"; clone.style.borderRadius = "18px"; }
        const total = barH + gap + bubbleH + gap + listH;

        let shift = 0;
        const wantTop = r.top - barH - gap;
        if (wantTop < top0) shift = top0 - wantTop;
        const bottomEdge = r.top + shift + bubbleH + gap + listH;
        if (bottomEdge > vh - sab - 12) shift -= bottomEdge - (vh - sab - 12);
        if (r.top + shift - barH - gap < top0) shift = top0 - (r.top - barH - gap);
        if (total > usable) shift = top0 + barH + gap - r.top;

        const cy = r.top + shift;
        clone.style.transform = "translateY(" + shift + "px)";

        const barW = QUICK.length * 44 + 16;
        const barLeft = mine ? Math.min(vw - barW - 12, Math.max(12, r.right - barW))
                             : Math.max(12, Math.min(r.left, vw - barW - 12));

        bar.style.left = barLeft + "px";
        bar.style.top = (cy - barH - gap) + "px";
        bar.style.transformOrigin = (mine ? "right" : "left") + " bottom";

        const listW = Math.min(260, Math.max(210, actions.offsetWidth));
        actions.style.left = (mine ? Math.max(12, r.right - listW) : Math.min(r.left, vw - listW - 12)) + "px";
        actions.style.top = (cy + bubbleH + gap) + "px";
        actions.style.transformOrigin = (mine ? "right" : "left") + " top";

        requestAnimationFrame(() => cm.classList.add("on"));
    }

    if (box)
    {
        box.addEventListener("pointerdown", e =>
        {
            /* Desktop: no press-and-hold. Hover "..." button / right-click
               open the menu instead. Touch and pen keep long-press. */
            if (e.pointerType === "mouse") return;

            const bubble = e.target.closest(".bubble");

            if (!bubble || interactive(e.target)) return;

            const row = bubble.closest(".message-row");

            pressStart = { x: e.clientX, y: e.clientY };
            clearTimeout(pressTimer);
            pressTimer = setTimeout(() =>
            {
                pressTimer = 0;
                pressDown = true;
                suppressUntil = Date.now() + 1500;
                let live = row;
                if (!live.isConnected && row.dataset.messageId)
                    live = box.querySelector('.message-row[data-message-id="' + row.dataset.messageId + '"]') || row;
                openMenu(live);
            }, 420);
        }, { passive: true });

        const cancelPress = () => { clearTimeout(pressTimer); pressStart = null; };

        /* Finger lifted (or the browser took the gesture): the menu stays
           open; just keep the release click from dismissing it. */
        const liftFinger = () =>
        {
            cancelPress();

            if (pressDown)
            {
                pressDown = false;
                suppressUntil = Date.now() + 450;
            }
        };

        document.addEventListener("pointerup", liftFinger, { capture: true, passive: true });
        document.addEventListener("pointercancel", liftFinger, { capture: true, passive: true });
        document.addEventListener("touchend", liftFinger, { capture: true, passive: true });
        document.addEventListener("touchcancel", liftFinger, { capture: true, passive: true });

        /* No native text selection / callout competing with the menu */
        box.addEventListener("selectstart", e =>
        {
            if (!DESKTOP.matches && e.target.closest && e.target.closest(".bubble")) e.preventDefault();
        });

        box.addEventListener("pointermove", e =>
        {
            if (pressStart && Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) > 9)
                cancelPress();
        }, { passive: true });

        box.addEventListener("pointerup", cancelPress, { passive: true });
        box.addEventListener("pointercancel", cancelPress, { passive: true });
        /* v51: a scroll event must NOT cancel the press. Near the top of a chat the app loads older messages and the
           browser re-anchors the list, which fires scroll events with the finger perfectly still. A real drag is
           already caught by pointermove (>9px) and pointercancel. */

        box.addEventListener("contextmenu", e =>
        {
            const bubble = e.target.closest(".bubble");

            if (!bubble) return;

            e.preventDefault();
            openMenu(bubble.closest(".message-row"));
        });

        /* ---- desktop: hover "..." button beside each message ---- */
        const hv = document.createElement("button");
        hv.type = "button";
        hv.className = "vn-hover-more";
        hv.setAttribute("aria-label", "Message options");
        hv.title = "Message options";
        hv.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">' +
            '<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
        document.body.appendChild(hv);

        let hvRow = null;
        let hvHide = 0;

        hideHover = () =>
        {
            clearTimeout(hvHide);
            hv.classList.remove("on");
            hvRow = null;
        };

        const showHover = row =>
        {
            const bubble = row.querySelector(".bubble");

            if (!bubble || !row.dataset.messageId) return hideHover();
            if (document.body.classList.contains("selection-mode")) return hideHover();

            clearTimeout(hvHide);
            hvRow = row;

            const r = bubble.getBoundingClientRect();
            const b = box.getBoundingClientRect();
            const mine = row.classList.contains("mine");
            const size = 30;
            let left = mine ? r.left - size - 6 : r.right + 6;

            left = Math.max(b.left + 4, Math.min(left, b.right - size - 4));

            hv.style.left = left + "px";
            hv.style.top = Math.max(b.top + 2, Math.min(r.top + (r.height - size) / 2, b.bottom - size - 2)) + "px";
            hv.classList.add("on");
        };

        const hoverLater = () =>
        {
            clearTimeout(hvHide);
            hvHide = setTimeout(hideHover, 220);
        };

        box.addEventListener("mousemove", e =>
        {
            if (!DESKTOP.matches) return;

            const row = e.target.closest(".message-row");

            if (row && row !== hvRow) showHover(row);
            else if (row) clearTimeout(hvHide);
            else hoverLater();
        }, { passive: true });

        box.addEventListener("mouseleave", hoverLater);
        box.addEventListener("scroll", hideHover, { passive: true });
        hv.addEventListener("mouseenter", () => clearTimeout(hvHide));
        hv.addEventListener("mouseleave", hoverLater);

        hv.addEventListener("click", e =>
        {
            e.stopPropagation();
            if (hvRow) openMenu(hvRow);
        });

        box.addEventListener("click", e =>
        {
            if (Date.now() < suppressUntil) return;
            if (document.body.classList.contains("selection-mode")) return;

            const bubble = e.target.closest(".bubble");

            if (!bubble || interactive(e.target)) return;

            const row = bubble.closest(".message-row");
            const id = row.dataset.messageId;
            const now = Date.now();

            if (lastTap.id === id && now - lastTap.t < 320
                && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40)
            {
                clearTimeout(singleTimer);
                lastTap = { id: null, t: 0, x: 0, y: 0 };

                const m = messageOf(row);

                if (m && !m.is_deleted)
                {
                    burst(e.clientX, e.clientY);
                    react(m, HEART, false);
                }

                return;
            }

            lastTap = { id, t: now, x: e.clientX, y: e.clientY };

            clearTimeout(singleTimer);
            singleTimer = setTimeout(() => row.classList.toggle("vn-meta"), 260);
        });
    }

    document.addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); });

    /* ---------------------------------------------------------
       6. notifications: banner, prompt, test, deep link
    --------------------------------------------------------- */
    let bannerTimer = 0;
    let unseen = 0;
    const baseTitle = document.title;

    window.vnShowBanner = function (info)
    {
        document.querySelectorAll(".vn-banner").forEach(b => b.remove());

        const el = document.createElement("div");
        el.className = "vn-banner";
        el.setAttribute("role", "status");

        const img = document.createElement("img");
        img.src = "icons/icon-64.png";
        img.alt = "";

        const wrap = document.createElement("div");
        const t = document.createElement("b");
        const s = document.createElement("span");
        t.textContent = info.title || "VNmessenger";
        s.textContent = info.body || "New message";
        wrap.append(t, s);
        el.append(img, wrap);

        const dismiss = () =>
        {
            el.classList.remove("on");
            setTimeout(() => el.remove(), 450);
        };

        el.addEventListener("click", () =>
        {
            dismiss();

            if (info.conversationId && typeof openConversation === "function")
                openConversation(info.conversationId);
        });

        let sx = 0;
        el.addEventListener("touchstart", ev => { sx = ev.touches[0].clientX; }, { passive: true });
        el.addEventListener("touchend", ev =>
        {
            if (Math.abs(ev.changedTouches[0].clientX - sx) > 60) dismiss();
        }, { passive: true });

        document.body.appendChild(el);
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("on")));

        clearTimeout(bannerTimer);
        bannerTimer = setTimeout(dismiss, 4500);

        if (navigator.vibrate) try { navigator.vibrate(30); } catch (e) { /* ignore */ }
    };

    /* tab title shows a count while the app is hidden */
    window.vnTitleBadge = function ()
    {
        if (document.visibilityState === "visible") return;
        unseen++;
        document.title = "(" + unseen + ") " + baseTitle;
    };

    document.addEventListener("visibilitychange", () =>
    {
        if (document.visibilityState === "visible")
        {
            unseen = 0;
            document.title = baseTitle;
        }
    });

    /* soft permission prompt, shown once the person is using the app */
    function promptNotifications()
    {
        if (!("Notification" in window)) return;

        const standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches)
            || navigator.standalone === true;
        const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
            || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

        let snoozed = 0;
        try { snoozed = +localStorage.getItem("vn_notif_snooze") || 0; } catch (e) { /* ignore */ }

        if (Date.now() < snoozed) return;

        let title, text, go;

        if (ios && !standalone)
        {
            title = "Get message alerts on iPhone";
            text = "Tap Share, then Add to Home Screen, and open VNmessenger from there. iOS only allows notifications for installed apps.";
            go = null;
        }
        else if (Notification.permission === "default")
        {
            title = "Never miss a message";
            text = "Turn on notifications to get new messages and calls, even when VNmessenger is closed.";
            go = () => (typeof requestBrowserNotificationPermission === "function"
                ? requestBrowserNotificationPermission() : Notification.requestPermission());
        }
        else return;

        const sheet = document.createElement("div");
        sheet.className = "vn-sheet";
        sheet.setAttribute("role", "dialog");

        const h = document.createElement("h4"); h.textContent = title;
        const p = document.createElement("p"); p.textContent = text;
        const row = document.createElement("div"); row.className = "row";

        const later = document.createElement("button");
        later.textContent = go ? "Not now" : "Got it";

        const close = days =>
        {
            try { localStorage.setItem("vn_notif_snooze", String(Date.now() + days * 864e5)); } catch (e) { /* ignore */ }
            sheet.classList.remove("on");
            setTimeout(() => sheet.remove(), 500);
        };

        later.addEventListener("click", () => close(7));
        row.appendChild(later);

        if (go)
        {
            const yes = document.createElement("button");
            yes.className = "go";
            yes.textContent = "Turn on";
            yes.addEventListener("click", () => { go(); close(30); });
            row.appendChild(yes);
        }

        sheet.append(h, p, row);
        document.body.appendChild(sheet);
        requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add("on")));
    }

    /* "Send test notification" next to the enable button in Settings */
    function addTestButton()
    {
        const btn = $("enableNotificationsBtn");

        if (!btn || $("vnTestNotifBtn")) return;

        const test = document.createElement("button");
        test.id = "vnTestNotifBtn";
        test.type = "button";
        test.className = btn.className;
        test.style.marginTop = "8px";
        test.textContent = "Send a test notification";

        test.addEventListener("click", async () =>
        {
            if (!("Notification" in window) || Notification.permission !== "granted")
            {
                if (typeof showToast === "function")
                    showToast("Turn on notifications first.");
                return;
            }

            try
            {
                const reg = await navigator.serviceWorker.getRegistration();

                if (!reg) throw new Error("no service worker");

                await reg.showNotification("VNmessenger", {
                    body: "Notifications are working on this device.",
                    icon: "/icons/icon-192.png",
                    badge: "/icons/badge-72.png",
                    tag: "vn-test"
                });

                if (typeof showToast === "function")
                    showToast("Test sent. Lock or switch away to see it.");
            }
            catch (e)
            {
                if (typeof showToast === "function")
                    showToast("Could not show a notification here.");
            }
        });

        btn.insertAdjacentElement("afterend", test);
    }

    /* open the chat a notification was tapped for (cold start) */
    function deepLink()
    {
        let id = null;

        try { id = new URLSearchParams(location.search).get("c"); } catch (e) { return; }

        if (!id) return;

        let tries = 0;

        const t = setInterval(() =>
        {
            tries++;

            const ready = typeof lastLoadedConversationItems !== "undefined"
                && lastLoadedConversationItems.length
                && typeof openConversation === "function";

            if (ready || tries > 150)
            {
                clearInterval(t);

                if (ready) openConversation(id);

                try { history.replaceState(null, "", location.pathname); } catch (e) { /* ignore */ }
            }
        }, 100);
    }

    /* re-check the push subscription whenever the network returns */
    window.addEventListener("online", () =>
    {
        if (typeof ensurePushSubscriptionHealthy === "function")
            ensurePushSubscriptionHealthy();
    });

    /* run the prompt/test-button wiring once the person is signed in */
    let wired = false;

    const watch = setInterval(() =>
    {
        if (!me()) return;
        if (wired) return;

        wired = true;
        clearInterval(watch);

        addTestButton();
        deepLink();
        setTimeout(promptNotifications, 9000);
    }, 400);

    /* ---------------------------------------------------------
       7. wallpapers
    --------------------------------------------------------- */
    if (typeof WALLPAPER_PRESETS !== "undefined" && Array.isArray(WALLPAPER_PRESETS))
    {
        const add = (name, tint, image) =>
        {
            if (!WALLPAPER_PRESETS.some(w => w.name === name))
                WALLPAPER_PRESETS.push({ name, tint, image });
        };

        add("Classic", "#F3F9FF", "linear-gradient(180deg,#F3F9FF 0%,#E4F1FF 100%)");
        add("Sky", "#CFE8FF", "linear-gradient(160deg,#9AD0FF 0%,#E9F5FF 100%)");
        add("Azure", "#0A5CFF", "linear-gradient(160deg,#29A9FF 0%,#0F6BFF 55%,#4B3DF0 100%)");
        add("Deep Blue", "#0A1F4D", "linear-gradient(160deg,#0A1F4D 0%,#0F3C99 100%)");
        add("Noir", "#000000", "linear-gradient(180deg,#000000 0%,#1B1B1B 100%)");
        add("Slate", "#2A323B", "linear-gradient(160deg,#485563 0%,#29323C 100%)");
        add("Mint", "#E4FBE8", "linear-gradient(160deg,#D4FC79 0%,#96E6A1 100%)");
        add("Peach", "#FFE7D6", "linear-gradient(160deg,#FFECD2 0%,#FCB69F 100%)");
        add("Grape", "#E9DDF7", "linear-gradient(160deg,#A18CD1 0%,#FBC2EB 100%)");
        add("Love", "#FFDDE1", "linear-gradient(160deg,#FF9A9E 0%,#FAD0C4 100%)");
        add("Paper", "#FAFAFA",
            "radial-gradient(circle at 15% 25%,rgba(0,0,0,.06) 1.5px,transparent 1.5px)," +
            "radial-gradient(circle at 65% 65%,rgba(0,0,0,.06) 1.5px,transparent 1.5px)");
    }

    const wpModal = $("chatWallpaperModal");

    if (wpModal && !wpModal.querySelector(".vn-wp-actions"))
    {
        const bar = document.createElement("div");
        bar.className = "vn-wp-actions";

        const all = document.createElement("button");
        all.type = "button";
        all.textContent = "Use for all chats";

        all.addEventListener("click", () =>
        {
            try
            {
                const c = conv();
                const v = c && localStorage.getItem("vnm_chat_wallpaper_" + c.id);

                if (!v) { if (typeof showToast === "function") showToast("Pick a wallpaper first."); return; }

                localStorage.setItem("vnm_chat_wallpaper_default", v);
                if (typeof showToast === "function") showToast("Wallpaper applied to all chats.");
            }
            catch (e) { /* storage blocked */ }
        });

        const reset = document.createElement("button");
        reset.type = "button";
        reset.textContent = "Reset all chats";

        reset.addEventListener("click", () =>
        {
            try
            {
                Object.keys(localStorage)
                    .filter(k => k.indexOf("vnm_chat_wallpaper_") === 0)
                    .forEach(k => localStorage.removeItem(k));

                if (typeof applyWallpaper === "function" && conv()) applyWallpaper(conv().id);
                if (typeof showToast === "function") showToast("Wallpapers reset.");
            }
            catch (e) { /* storage blocked */ }
        });

        bar.append(all, reset);

        const swatches = $("chatWallpaperSwatches");
        if (swatches) swatches.insertAdjacentElement("afterend", bar);
    }
})();
