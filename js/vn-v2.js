/* =========================================================
   VNmessenger accessible Friends / VNHub tabs.
   - Synced tab and panel states for pointer, keyboard and legacy programmatic clicks.
   - Uses the existing IDs, classes and data-pane contract relied on by features.
========================================================= */
(function () {
    "use strict";
    const groups = document.querySelectorAll('.vn-segment[role="tablist"]');
    groups.forEach(group => {
        const tabs = Array.from(group.querySelectorAll('[role="tab"][data-pane]'));
        if (!tabs.length) return;
        const panelFor = tab => document.getElementById(tab.dataset.pane);
        function activate(tab, moveFocus) {
            tabs.forEach(item => {
                const selected = item === tab;
                item.classList.toggle('active', selected);
                item.setAttribute('aria-selected', selected ? 'true' : 'false');
                item.tabIndex = selected ? 0 : -1;
                const panel = panelFor(item);
                if (panel) {
                    panel.classList.toggle('active', selected);
                    panel.setAttribute('aria-hidden', selected ? 'false' : 'true');
                }
            });
            if (moveFocus) tab.focus();
        }
        tabs.forEach((tab, index) => {
            tab.addEventListener('click', () => activate(tab, false));
            tab.addEventListener('keydown', event => {
                let next = index;
                if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
                else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
                else if (event.key === 'Home') next = 0;
                else if (event.key === 'End') next = tabs.length - 1;
                else return;
                event.preventDefault();
                activate(tabs[next], true);
            });
        });
        // Some legacy features alter .active directly. Mirror those changes into ARIA state.
        if (typeof MutationObserver === 'function') {
            let syncing = false;
            new MutationObserver(records => {
                if (syncing || !records.some(r => r.attributeName === 'class')) return;
                const active = tabs.find(tab => tab.classList.contains('active')) || tabs.find(tab => tab.getAttribute('aria-selected') === 'true') || tabs[0];
                syncing = true;
                activate(active, false);
                syncing = false;
            }).observe(group, { subtree: true, attributes: true, attributeFilter: ['class'] });
        }
        const selected = tabs.find(tab => tab.getAttribute('aria-selected') === 'true' || tab.classList.contains('active')) || tabs[0];
        activate(selected, false);
    });
})();

/* ---------- v2 additions: compose, AI chips, call label ---------- */
(function ()
{
    "use strict";

    const goTab = tab =>
        document.querySelector('.nav-item[data-tab="' + tab + '"]')?.click();

    document.getElementById("chatsComposeBtn")
        ?.addEventListener("click", () =>
        {
            goTab("peoplePage");
            setTimeout(() => document.getElementById("contactUsername")?.focus(), 250);
        });

    /* AI prompt chips fill the real input and let the existing code send it */
    const aiInput = document.getElementById("aiInput");

    document.querySelectorAll("#vnAiChips button").forEach(btn =>
        btn.addEventListener("click", () =>
        {
            if (!aiInput) return;
            aiInput.value = btn.dataset.fill || "";
            aiInput.dispatchEvent(new Event("input", { bubbles: true }));
            aiInput.focus();
            aiInput.setSelectionRange(aiInput.value.length, aiInput.value.length);
        }));

    /* "Voice Call" / "Video Call" / "Incoming Call" label above the name */
    const view = document.getElementById("callView");
    const info = document.getElementById("callInfo");

    function syncCallKind()
    {
        if (!view || !info) return;
        const incoming = !document.getElementById("callIncomingActions")
            ?.classList.contains("hidden");
        const video = !document.getElementById("remoteVideo")
            ?.classList.contains("hidden-video");
        info.dataset.kind = incoming ? "Incoming Call"
            : video ? "Video Call" : "Voice Call";
    }

    if (view && "MutationObserver" in window)
    {
        new MutationObserver(syncCallKind).observe(view,
            { subtree: true, attributes: true, attributeFilter: ["class"] });
        syncCallKind();
    }
})();
