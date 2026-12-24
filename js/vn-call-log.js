/* =========================================================
   VNmessenger — call log inside the chat (Instagram-style)
   Calls are no longer saved in a separate table / tab. When a call
   finishes, the caller's app writes ONE small message ("[vn-call]{...}")
   and every chat shows it as a centred card: "Voice call · 2:31",
   "Missed video call", "Declined voice call". Tap a card to call back.
   Falls back silently to a plain message if anything here is missing.
========================================================= */
(function ()
{
    "use strict";

    if (typeof window.createMessageElement !== "function" ||
        typeof parseCallLog !== "function")
        return;

    const ICON = {
        voice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.68 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.32 1.85.55 2.81.68A2 2 0 0 1 22 16.92z"/></svg>',
        video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>'
    };

    const previous = window.createMessageElement;

    window.createMessageElement = function (message)
    {
        const row = previous.apply(this, arguments);

        try
        {
            const log = !message.is_deleted && parseCallLog(message.content);

            if (log)
                decorate(row, message, log);
        }
        catch (error)
        {
            console.error("[call-log] render", error);
        }

        return row;
    };

    function decorate(row, message, log)
    {
        const text = row.querySelector(".message-text");

        if (!text)
            return;

        const mine = message.sender_id === (currentProfile && currentProfile.id);
        const bad = log.o === "missed" || log.o === "busy";
        const kind = log.t === "video" ? "video" : "voice";

        row.classList.add("vn-call-row", "vn-call-" + (bad && !mine ? "missed" : log.o));

        const card = document.createElement("button");
        card.type = "button";
        card.className = "vn-call-card";
        card.setAttribute("aria-label", callLogLabel(log, mine) + ". Tap to call back");

        const ic = document.createElement("span");
        ic.className = "vn-call-ic";
        ic.innerHTML = ICON[kind];

        const tx = document.createElement("span");
        tx.className = "vn-call-tx";

        const title = document.createElement("b");
        title.textContent = callLogLabel(log, mine);

        const sub = document.createElement("small");
        sub.textContent =
            (typeof formatTime === "function" ? formatTime(message.created_at) : "") +
            " · Tap to call back";

        tx.append(title, sub);
        card.append(ic, tx);

        card.addEventListener("click", function (event)
        {
            event.stopPropagation();

            if (typeof startCall === "function")
                startCall(kind);
        });

        text.replaceChildren(card);

        row.querySelectorAll(".link-embed, .message-meta").forEach(n => n.remove());
    }
})();
