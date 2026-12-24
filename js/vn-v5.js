/* =========================================================
   VNmessenger UI v5: chat themes (Instagram-style)
   A theme = bubble colour gradient + matching wallpaper.
   Stored per chat; "Use for all chats" makes it the default.
   Falls back silently if anything it hooks is missing.
========================================================= */
(function ()
{
    "use strict";

    const $ = id => document.getElementById(id);

    const THEMES = [
        { key: "blue",     name: "Blue",     a: "#2E9BFF", b: "#2F6BFF", c: "#4B4BF0", wp: "linear-gradient(160deg,#EAF4FF 0%,#D5E8FF 100%)", tint: "#EAF4FF" },
        { key: "love",     name: "Love",     a: "#FF5E7E", b: "#F0386B", c: "#C9288B", wp: "linear-gradient(160deg,#FFE3EA 0%,#FFC9D8 100%)", tint: "#FFE3EA" },
        { key: "sunset",   name: "Sunset",   a: "#FFA43C", b: "#FF6A3D", c: "#E8325A", wp: "linear-gradient(160deg,#FFEBD3 0%,#FFC9A8 100%)", tint: "#FFEBD3" },
        { key: "grape",    name: "Grape",    a: "#A06BFF", b: "#7B4BFF", c: "#5A35E0", wp: "linear-gradient(160deg,#EFE6FF 0%,#D7C6FF 100%)", tint: "#EFE6FF" },
        { key: "forest",   name: "Forest",   a: "#3DD68C", b: "#1FAE6B", c: "#0E8A63", wp: "linear-gradient(160deg,#E2F8EC 0%,#BDEBD3 100%)", tint: "#E2F8EC" },
        { key: "teal",     name: "Lagoon",   a: "#2EE0D0", b: "#12B5C9", c: "#1387D6", wp: "linear-gradient(160deg,#DDF8F6 0%,#B7E9F2 100%)", tint: "#DDF8F6" },
        { key: "gold",     name: "Gold",     a: "#F5B93A", b: "#E39014", c: "#C2620B", wp: "linear-gradient(160deg,#FFF3D6 0%,#FFE0A3 100%)", tint: "#FFF3D6" },
        { key: "candy",    name: "Candy",    a: "#FF7AC8", b: "#C86BFF", c: "#6B7BFF", wp: "linear-gradient(160deg,#FFE6F6 0%,#E3E0FF 100%)", tint: "#FFE6F6" },
        { key: "midnight", name: "Midnight", a: "#3A5BFF", b: "#2B3DB8", c: "#1A1F6B", wp: "linear-gradient(160deg,#0B1030 0%,#18205A 100%)", tint: "#0B1030" },
        { key: "mono",     name: "Mono",     a: "#4A4A4A", b: "#2B2B2B", c: "#111111", wp: "linear-gradient(180deg,#F4F4F4 0%,#E2E2E2 100%)", tint: "#F4F4F4" },
        { key: "insta",    name: "Insta",    a: "#F9A12E", b: "#EE2A7B", c: "#6228D7", wp: "linear-gradient(160deg,#FFF0DC 0%,#FBD9EC 55%,#E4DAFF 100%)", tint: "#FBE6F1" },
        { key: "aurora",   name: "Aurora",   a: "#5EF2C7", b: "#4C8DFF", c: "#9B5CFF", wp: "linear-gradient(160deg,#E4FFF6 0%,#E1ECFF 55%,#EEE3FF 100%)", tint: "#E4F4FF" },
        { key: "ember",    name: "Ember",    a: "#FF9A3D", b: "#F0432B", c: "#A61E4D", wp: "linear-gradient(160deg,#2A0F12 0%,#4A1620 100%)", tint: "#2A0F12" },
        { key: "rosegold", name: "Rose Gold", a: "#F7C1AE", b: "#E58B94", c: "#B76E8B", wp: "linear-gradient(160deg,#FFF1EC 0%,#F9DDE2 100%)", tint: "#FFF1EC" },
        { key: "deepsea",  name: "Deep Sea", a: "#00C6FB", b: "#0089E8", c: "#005BEA", wp: "linear-gradient(160deg,#04182F 0%,#07305A 100%)", tint: "#04182F" },
        { key: "neon",     name: "Neon",     a: "#00F5A0", b: "#00D9F5", c: "#7B61FF", wp: "linear-gradient(160deg,#0A0F1F 0%,#161033 100%)", tint: "#0A0F1F" },
        { key: "cherry",   name: "Cherry",   a: "#FF5F6D", b: "#E8174B", c: "#9C0F48", wp: "linear-gradient(160deg,#FFE8EC 0%,#FFD0DA 100%)", tint: "#FFE8EC" },
        { key: "slate",    name: "Slate",    a: "#7C8CA5", b: "#5B6B85", c: "#3A475E", wp: "linear-gradient(180deg,#EEF1F6 0%,#DCE2EC 100%)", tint: "#EEF1F6" }
    ];

    const grad = t => "linear-gradient(135deg," + t.a + " 0%," + t.b + " 55%," + t.c + " 100%)";
    const byKey = k => THEMES.find(t => t.key === k);
    const wpName = t => "VN " + t.name;

    const cur = () => (typeof currentConversation !== "undefined" ? currentConversation : null);
    const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* blocked */ } };
    const del = k => { try { localStorage.removeItem(k); } catch (e) { /* blocked */ } };

    /* wallpaper presets the themes use */
    if (typeof WALLPAPER_PRESETS !== "undefined" && Array.isArray(WALLPAPER_PRESETS))
        THEMES.forEach(t =>
        {
            if (!WALLPAPER_PRESETS.some(w => w.name === wpName(t)))
                WALLPAPER_PRESETS.push({ name: wpName(t), tint: t.tint, image: t.wp });
        });

    function applyLook(id)
    {
        const el = $("messages");

        if (!el || !id) return;

        const key = get("vnm_chat_bubble_" + id) || get("vnm_chat_bubble_default");
        const t = key && byKey(key);

        if (t) el.style.setProperty("--vn-bubble-mine", grad(t));
        else el.style.removeProperty("--vn-bubble-mine");

        const dim = get("vnm_wp_dim_" + id) || get("vnm_wp_dim_default");

        if (dim !== null && dim !== "") el.style.setProperty("--wp-dim", String(Number(dim) / 100));
        else el.style.removeProperty("--wp-dim");
    }

    /* applyWallpaper is called whenever a chat opens: piggy-back on it */
    if (typeof window.applyWallpaper === "function")
    {
        const original = window.applyWallpaper;

        window.applyWallpaper = function (id)
        {
            const r = original.apply(this, arguments);
            try { applyLook(id); } catch (e) { /* ignore */ }
            return r;
        };
    }

    /* ---------- picker ---------- */
    const modal = $("chatWallpaperModal");
    const swatches = $("chatWallpaperSwatches");

    if (!modal || !swatches || modal.querySelector(".vn-themes")) return;

    const wrap = document.createElement("div");
    wrap.className = "vn-themes";

    const h = document.createElement("h4");
    h.textContent = "Theme";
    wrap.appendChild(h);

    const row = document.createElement("div");
    row.className = "vn-theme-row";
    wrap.appendChild(row);

    const refresh = () =>
    {
        const c = cur();
        const key = c && (get("vnm_chat_bubble_" + c.id) || get("vnm_chat_bubble_default"));

        row.querySelectorAll(".vn-theme").forEach(b => b.classList.toggle("on", b.dataset.key === key));

        const range = wrap.querySelector("input[type=range]");

        if (range && c)
        {
            const d = get("vnm_wp_dim_" + c.id) || get("vnm_wp_dim_default");
            range.value = d !== null && d !== "" ? d : "0";
        }
    };

    THEMES.forEach(t =>
    {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "vn-theme";
        b.dataset.key = t.key;
        b.setAttribute("aria-label", t.name + " theme");

        const dot = document.createElement("i");
        dot.style.background = grad(t);
        const label = document.createElement("span");
        label.textContent = t.name;
        b.append(dot, label);

        b.addEventListener("click", () =>
        {
            const c = cur();

            if (!c) return;

            set("vnm_chat_bubble_" + c.id, t.key);
            set("vnm_chat_wallpaper_" + c.id, wpName(t));

            if (typeof applyWallpaper === "function") applyWallpaper(c.id);
            if (typeof renderWallpaperSwatches === "function") renderWallpaperSwatches();

            refresh();
        });

        row.appendChild(b);
    });

    const dim = document.createElement("label");
    dim.className = "vn-dim";
    dim.append(document.createTextNode("Dim wallpaper"));

    const range = document.createElement("input");
    range.type = "range";
    range.min = "0";
    range.max = "60";
    range.step = "5";
    range.value = "0";
    range.addEventListener("input", () =>
    {
        const c = cur();

        if (!c) return;

        set("vnm_wp_dim_" + c.id, range.value);
        applyLook(c.id);
    });
    dim.appendChild(range);
    wrap.appendChild(dim);

    swatches.insertAdjacentElement("beforebegin", wrap);

    /* make "Use for all chats" / "Reset all chats" cover themes too */
    modal.addEventListener("click", e =>
    {
        const btn = e.target.closest && e.target.closest(".vn-wp-actions button");

        if (!btn) return;

        const c = cur();

        if (btn === btn.parentNode.firstChild && c)
        {
            const b = get("vnm_chat_bubble_" + c.id);
            const d = get("vnm_wp_dim_" + c.id);

            if (b) set("vnm_chat_bubble_default", b);
            if (d !== null) set("vnm_wp_dim_default", d);
        }
        else
        {
            Object.keys(localStorage)
                .filter(k => k.indexOf("vnm_chat_bubble_") === 0 || k.indexOf("vnm_wp_dim_") === 0)
                .forEach(del);

            if (c) applyLook(c.id);
            refresh();
        }
    });

    const open = $("chatWallpaperOption");

    if (open) open.addEventListener("click", () => setTimeout(refresh, 0));

    new MutationObserver(refresh).observe(modal, { attributes: true, attributeFilter: ["class"] });
    window.VNChatLook = { apply: applyLook };
})();
