/* =========================================================
   VNmessenger UI v3
   - tab pages slide in the direction of travel
   - bottom-nav indicator follows the active tab
   - first paint of the chat list rises in once
   - exposes the current layout ("stack" phone / "split" wide)
   Presentation only: no messaging or call logic lives here.
========================================================= */
(function ()
{
    "use strict";

    const nav = document.querySelector(".bottom-nav");
    const items = Array.from(document.querySelectorAll(".nav-item"));
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const EASE = "cubic-bezier(.22,1,.36,1)";

    if (!nav || !items.length) return;

    const activeIndex = () => items.findIndex(x => x.classList.contains("active"));

    const setIndicator = i =>
    {
        if (i >= 0) nav.style.setProperty("--nav-i", String(i));
    };

    setIndicator(activeIndex());

    /*
     * Capture phase: runs before app.js flips the "active" classes, so we
     * still know which page is leaving. Both pages are animated with the
     * Web Animations API (opacity + transform only, so it stays on the
     * compositor and is smooth on low-end phones).
     */
    nav.addEventListener("click", event =>
    {
        const button = event.target.closest(".nav-item");
        if (!button) return;

        const to = items.indexOf(button);
        const from = activeIndex();
        if (to < 0 || to === from) return;

        setIndicator(to);

        if (reduceMotion.matches || !Element.prototype.animate) return;

        const entering = document.getElementById(button.dataset.tab);
        const leaving = document.querySelector(".tab-page.active");
        const dir = to > from ? 1 : -1;
        const wide = window.matchMedia("(min-width:760px)").matches;
        const shift = wide ? 0 : 8;
        const lift = wide ? 10 : 0;

        if (entering)
            entering.animate(
                [
                    { opacity: 0, transform: `translate3d(${dir * shift}%,${lift}px,0)` },
                    { opacity: 1, transform: "none" }
                ],
                { duration: 190, easing: EASE }
            );

        if (leaving && leaving !== entering)
            leaving.animate(
                [
                    { opacity: 1, transform: "none" },
                    { opacity: 0, transform: `translate3d(${-dir * shift}%,0,0)` }
                ],
                { duration: 110, easing: EASE }
            );
    }, true);

    /* the chat list rises in once, on its first real render */
    const list = document.getElementById("chatList");

    if (list && "MutationObserver" in window && !reduceMotion.matches)
    {
        const watcher = new MutationObserver(() =>
        {
            if (!list.querySelector(".list-item")) return;

            watcher.disconnect();
            list.classList.add("vn-enter");
            setTimeout(() => list.classList.remove("vn-enter"), 900);
        });

        watcher.observe(list, { childList: true });
    }

    /* "stack" on phones, "split" when the rail + two panes are showing */
    const wideQuery = window.matchMedia("(min-width:760px)");
    const syncLayout = () =>
    {
        document.documentElement.dataset.layout = wideQuery.matches ? "split" : "stack";
    };

    syncLayout();

    if (wideQuery.addEventListener) wideQuery.addEventListener("change", syncLayout);
    else if (wideQuery.addListener) wideQuery.addListener(syncLayout);
})();
