/* =========================================================
   VNmessenger v6: media boxes, in-app browser, notification health

   1. Link media boxes: a light "poster" is drawn first (no iframe, no
      player script). The real player is created only when tapped, only
      one plays at a time, and it is unloaded again when scrolled far away.
   2. Full screen: native Fullscreen API where it exists, a built-in
      full-screen viewer where it does not (iPhone).
   3. Links open in the system's in-app browser when installed / in the
      APK, or in a built-in viewer in a normal browser tab.
   4. Notification health check + self-repair + correct sender names.
   Everything degrades silently: if a hook is missing the app behaves as before.
========================================================= */
(function ()
{
    "use strict";

    const $ = id => document.getElementById(id);
    const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* blocked */ } };

    function el(tag, cls, text)
    {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    }

    /* fixed, trusted icon markup only (never user text) */
    const ICONS = {
        play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
        full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
        close: '<path d="M6 6l12 12M18 6L6 18"/>',
        ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
        copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
        reload: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
        share: '<path d="M12 3v12M8 7l4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
        lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'
    };

    function icon(name)
    {
        const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        s.setAttribute("viewBox", "0 0 24 24");
        s.setAttribute("fill", "none");
        s.setAttribute("stroke", "currentColor");
        s.setAttribute("stroke-width", "2");
        s.setAttribute("stroke-linecap", "round");
        s.setAttribute("stroke-linejoin", "round");
        s.setAttribute("aria-hidden", "true");
        s.innerHTML = ICONS[name] || "";
        return s;
    }

    function iconBtn(name, label, onClick, cls)
    {
        const b = el("button", "vn6-ib" + (cls ? " " + cls : ""));
        b.type = "button";
        b.setAttribute("aria-label", label);
        b.title = label;
        b.appendChild(icon(name));
        b.addEventListener("click", e => { e.stopPropagation(); onClick(e); });
        return b;
    }

    const standalone = () =>
        (window.matchMedia && matchMedia("(display-mode: standalone)").matches)
        || navigator.standalone === true
        || (document.referrer || "").indexOf("android-app://") === 0;

    /* ---------------------------------------------------------
       URL classification
    --------------------------------------------------------- */
    function firstUrl(text)
    {
        const m = String(text || "").match(/https?:\/\/[^\s<]+/i);
        return m ? m[0].replace(/[.,!?:;'")\]]+$/, "") : null;
    }

    function parseTime(v)
    {
        if (!v) return 0;
        if (/^\d+$/.test(v)) return +v;
        const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(v);
        return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
    }

    function classify(url)
    {
        let u;

        try { u = new URL(url); } catch (e) { return null; }

        if (!/^https?:$/.test(u.protocol)) return null;

        const host = u.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, "");
        const path = u.pathname;
        const base = { url: u.href, u, host };

        if (/\.(mp4|webm|mov|m4v|ogv)$/i.test(path)) return Object.assign(base, { kind: "video", label: "Video" });
        if (/\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(path)) return Object.assign(base, { kind: "audio", label: "Audio" });
        if (/\.(png|jpe?g|gif|webp|avif|svg)$/i.test(path)) return Object.assign(base, { kind: "image", label: "Image" });

        if (host === "youtube.com" || host === "youtu.be" || host === "youtube-nocookie.com")
        {
            const seg = path.split("/").filter(Boolean);
            let id = null;

            if (host === "youtu.be") id = seg[0];
            else if (path === "/watch") id = u.searchParams.get("v");
            else if (["shorts", "embed", "live", "v"].indexOf(seg[0]) >= 0) id = seg[1];

            if (id && /^[\w-]{6,15}$/.test(id))
                return Object.assign(base, {
                    kind: "youtube", id, label: "YouTube",
                    portrait: seg[0] === "shorts",
                    start: parseTime(u.searchParams.get("t") || u.searchParams.get("start"))
                });
        }

        if (host === "vimeo.com" || host === "player.vimeo.com")
        {
            const id = path.split("/").filter(Boolean).filter(s => /^\d+$/.test(s)).pop();
            if (id) return Object.assign(base, { kind: "vimeo", id, label: "Vimeo" });
        }

        if (host === "open.spotify.com")
        {
            const m = /^\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]+)/.exec(path);
            if (m) return Object.assign(base, { kind: "spotify", type: m[1], id: m[2], label: "Spotify" });
        }

        if (host === "instagram.com" && /^\/(p|reel|reels|tv)\/[\w-]+/.test(path))
            return Object.assign(base, { kind: "instagram", label: "Instagram", portrait: /^\/(reel|reels)\//.test(path) });

        if (host === "tiktok.com" && /\/video\/\d+/.test(path))
            return Object.assign(base, { kind: "tiktok", label: "TikTok", portrait: true });

        return Object.assign(base, { kind: "link", label: host });
    }

    function playerSrc(c)
    {
        if (c.kind === "youtube")
            return "https://www.youtube-nocookie.com/embed/" + c.id +
                "?autoplay=1&playsinline=1&rel=0&modestbranding=1" + (c.start ? "&start=" + c.start : "");
        if (c.kind === "vimeo") return "https://player.vimeo.com/video/" + c.id + "?autoplay=1";
        if (c.kind === "spotify") return "https://open.spotify.com/embed/" + c.type + "/" + c.id;
        return null;
    }

    function makeFrame(src, title)
    {
        const f = document.createElement("iframe");
        f.className = "vn6-frame";
        f.src = src;
        f.title = title || "Embedded media";
        f.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write";
        f.allowFullscreen = true;
        f.referrerPolicy = "strict-origin-when-cross-origin";
        return f;
    }

    /* ---------------------------------------------------------
       full screen
    --------------------------------------------------------- */
    const canNativeFull = n => !!(n.requestFullscreen || n.webkitRequestFullscreen);

    function lockLandscape(on)
    {
        try
        {
            if (!screen.orientation) return;
            if (on && screen.orientation.lock) screen.orientation.lock("landscape").catch(() => {});
            else if (!on && screen.orientation.unlock) screen.orientation.unlock();
        }
        catch (e) { /* unsupported */ }
    }

    ["fullscreenchange", "webkitfullscreenchange"].forEach(ev =>
        document.addEventListener(ev, () =>
        {
            if (!(document.fullscreenElement || document.webkitFullscreenElement)) lockLandscape(false);
        }));

    function goFullscreen(box)
    {
        const c = box._c;

        if (c.kind === "instagram") { openViewer(c); return; }

        activate(box);

        const stage = box.querySelector(".vn6-stage");
        const video = stage.querySelector("video");

        /* iPhone: only the <video> element itself can go full screen */
        if (video && video.webkitEnterFullscreen && !document.fullscreenEnabled)
        {
            try { video.webkitEnterFullscreen(); return; } catch (e) { /* fall through */ }
        }

        if (canNativeFull(stage) && (document.fullscreenEnabled || document.webkitFullscreenEnabled))
        {
            const rq = stage.requestFullscreen || stage.webkitRequestFullscreen;

            Promise.resolve(rq.call(stage))
                .then(() => { if (!c.portrait) lockLandscape(true); })
                .catch(() => openViewer(c));

            return;
        }

        openViewer(c);
    }

    /* ---------------------------------------------------------
       built-in viewer (full screen fallback + player for text links)
    --------------------------------------------------------- */
    let overlay = null;
    let overlayHistory = false;

    function closeOverlay(fromPop)
    {
        if (!overlay) return;

        const o = overlay;
        overlay = null;
        document.documentElement.classList.remove("vn6-lock");
        o.classList.remove("on");
        setTimeout(() => o.remove(), 180);

        if (overlayHistory && !fromPop) { try { VNBack.pop("viewer"); } catch (e) { /* ignore */ } }
        overlayHistory = false;
    }

    function mountOverlay(node)
    {
        closeOverlay(true);          /* replace in place: keeps the single "viewer" layer (no pop+push race) */
        overlay = node;
        document.body.appendChild(node);
        document.documentElement.classList.add("vn6-lock");
        requestAnimationFrame(() => node.classList.add("on"));

        try { VNBack.push("viewer", () => closeOverlay(true)); overlayHistory = true; } catch (e) { overlayHistory = false; }
    }

    document.addEventListener("keydown", e => { if (e.key === "Escape" && overlay) closeOverlay(); });

    function openViewer(c)
    {
        const wrap = el("div", "vn6-viewer");
        wrap.setAttribute("role", "dialog");
        wrap.setAttribute("aria-modal", "true");

        const bar = el("div", "vn6-vbar");
        bar.append(
            iconBtn("close", "Close", () => closeOverlay()),
            el("div", "vn6-vtitle", c.label || c.host),
            iconBtn("ext", "Open in browser", () => openNative(c.url))
        );

        const body = el("div", "vn6-vbody");

        if (c.kind === "video")
        {
            const v = el("video", "vn6-video");
            v.src = c.url; v.controls = true; v.autoplay = true; v.playsInline = true;
            body.appendChild(v);
        }
        else if (c.kind === "image")
        {
            const i = el("img", "vn6-img");
            i.src = c.url; i.alt = "";
            body.appendChild(i);
        }
        else if (c.kind === "instagram")
        {
            const seg = c.u.pathname.split("/").filter(Boolean);
            const f = makeFrame("https://www.instagram.com/" + (seg[0] === "reels" ? "reel" : seg[0]) + "/" + seg[1] + "/embed/", "Instagram");
            f.classList.add("vn6-ig");
            f.setAttribute("scrolling", "yes");
            body.appendChild(f);
        }
        else
        {
            const src = playerSrc(c);
            if (src) body.appendChild(makeFrame(src, c.label));
        }

        wrap.append(bar, body);
        mountOverlay(wrap);
    }

    /* ---------------------------------------------------------
       in-app browser
    --------------------------------------------------------- */
    const NO_FRAME = ["google.com", "youtube.com", "facebook.com", "fb.com", "instagram.com", "x.com",
        "twitter.com", "linkedin.com", "whatsapp.com", "wa.me", "t.me", "telegram.org", "github.com",
        "reddit.com", "amazon.com", "netflix.com", "tiktok.com", "pinterest.com", "paypal.com",
        "discord.com", "snapchat.com", "bing.com", "yahoo.com", "apple.com", "microsoft.com",
        "dropbox.com", "zoom.us", "twitch.tv", "spotify.com", "openai.com", "chatgpt.com", "claude.ai",
        "slack.com", "notion.so", "figma.com", "medium.com", "ebay.com", "stripe.com", "canva.com"];

    const refusesFrames = host => NO_FRAME.some(d => host === d || host.endsWith("." + d));

    function openNative(url)
    {
        url = (window.VN && VN.safeUrl) ? VN.safeUrl(url) : url;   /* plan75 X1: http(s) only */
        if (!url) return;
        try
        {
            const B = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;

            if (B && B.open) { B.open({ url }); return; }
        }
        catch (e) { /* fall back */ }

        const w = window.open(url, "_blank", "noopener,noreferrer");

        if (!w) location.href = url;
    }

    function openBrowser(c)
    {
        const wrap = el("div", "vn6-viewer vn6-browser");
        wrap.setAttribute("role", "dialog");
        wrap.setAttribute("aria-modal", "true");

        const body = el("div", "vn6-vbody");
        let frame = null;

        const load = () =>
        {
            if (frame) { const s = frame.src; frame.src = "about:blank"; setTimeout(() => { frame.src = s; }, 30); }
        };

        const copy = () =>
        {
            const done = () => { if (typeof showToast === "function") showToast("Link copied."); };

            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(c.url).then(done).catch(() => {});
        };

        const bar = el("div", "vn6-vbar");
        const title = el("div", "vn6-vtitle");
        title.append(icon("lock"), document.createTextNode(" " + c.host));

        bar.append(iconBtn("close", "Close", () => closeOverlay()), title);

        if (!refusesFrames(c.host)) bar.appendChild(iconBtn("reload", "Reload", load));

        bar.appendChild(iconBtn("copy", "Copy link", copy));

        bar.appendChild(iconBtn("share", "Share", () => {
            const fb = () => { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(c.url).then(() => { if (typeof toast === "function") toast("Link copied."); }).catch(() => {}); };
            if (navigator.share) navigator.share({ title: c.host, url: c.url }).catch(e => { if (!e || e.name !== "AbortError") fb(); }); else fb();
        }));

        bar.appendChild(iconBtn("ext", "Open in browser", () => openNative(c.url)));

        if (refusesFrames(c.host))
        {
            const card = el("div", "vn6-nof");
            const av = el("div", "vn6-av", c.host.charAt(0).toUpperCase());
            const h = el("h3", "", c.host);
            const p = el("p", "", "This site doesn\u2019t allow being shown inside other apps.");
            const go = el("button", "vn6-go", "Open in browser");
            go.type = "button";
            go.addEventListener("click", () => { openNative(c.url); closeOverlay(); });
            card.append(av, h, p, go);
            body.appendChild(card);
        }
        else
        {
            frame = el("iframe", "vn6-frame vn6-page");
            frame.src = c.url;
            frame.title = c.host;
            frame.allow = "fullscreen; autoplay; picture-in-picture; clipboard-write";
            frame.allowFullscreen = true;
            frame.referrerPolicy = "no-referrer";
            frame.setAttribute("sandbox",
                "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation");
            body.appendChild(frame);

            const hint = el("div", "vn6-hint");
            hint.append(document.createTextNode("Page blank or not loading? "));
            const a = el("button", "", "Open in browser");
            a.type = "button";
            a.addEventListener("click", () => openNative(c.url));
            hint.appendChild(a);
            body.appendChild(hint);
        }

        wrap.append(bar, body);
        mountOverlay(wrap);
    }

    /* link behaviour: auto = system in-app browser when installed/APK, built-in viewer otherwise */
    function openLink(url)
    {
        const c = classify(url);

        if (!c) return false;

        if (c.kind === "image" && typeof openLightbox === "function") { openLightbox(c.url); return true; }

        if (["video", "youtube", "vimeo", "spotify", "instagram"].indexOf(c.kind) >= 0) { openViewer(c); return true; }

        const mode = get("vn_link_mode") || "auto";

        if (mode === "native" || (mode === "auto" && standalone())) openNative(c.url);
        else openBrowser(c);

        return true;
    }

    window.vnOpenLink = openLink;

    document.addEventListener("click", e =>
    {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (document.body.classList.contains("selection-mode")) return;

        const a = e.target.closest && e.target.closest("a.message-link");

        if (!a || !a.closest("#messages")) return;

        if (openLink(a.href))
        {
            e.preventDefault();
            e.stopPropagation();
        }
    }, true);

    /* ---------------------------------------------------------
       media boxes
    --------------------------------------------------------- */
    let activeBox = null;
    const unloader = "IntersectionObserver" in window
        ? new IntersectionObserver(entries =>
        {
            entries.forEach(en =>
            {
                if (!en.isIntersecting && en.target._active
                    && !(document.fullscreenElement || document.webkitFullscreenElement) && !overlay)
                    deactivate(en.target);
            });
        }, { rootMargin: "100% 0px 100% 0px" })
        : null;

    function activate(box)
    {
        if (box._active) return;

        if (activeBox && activeBox !== box) deactivate(activeBox);

        const c = box._c;
        const stage = box.querySelector(".vn6-stage");
        let player = null;

        if (c.kind === "video")
        {
            player = el("video", "vn6-video");
            player.src = c.url; player.controls = true; player.autoplay = true;
            player.playsInline = true; player.preload = "auto";
        }
        else if (c.kind === "audio")
        {
            player = el("audio", "vn6-audio");
            player.src = c.url; player.controls = true; player.autoplay = true;
        }
        else if (c.kind === "instagram")
        {
            /* v121: Instagram's /embed/ page needs >= 326px width and its own header/footer; the old 260px crop clipped the
               music line, left a black notch and half a footer. Show it full-size in the viewer instead. */
            openViewer(c);
            return;
        }
        else if (c.kind === "tiktok")
        {
            /* reuse the app's own embed for these (they need provider scripts) */
            try
            {
                const orig = window.__vnOrigBuildLinkEmbed;
                const built = orig ? orig(c.url) : null;
                if (built) { player = built; player.classList.add("vn6-native"); }
            }
            catch (e) { player = null; }

            if (!player) { openNative(c.url); return; }
        }
        else
        {
            const src = playerSrc(c);
            if (!src) { openNative(c.url); return; }
            player = makeFrame(src, c.label);
        }

        stage.textContent = "";
        stage.appendChild(player);
        if (c.kind === "youtube" && c.portrait) box.classList.add("vn6-portrait");
        box.classList.add("playing");
        box._active = true;
        activeBox = box;
        if (unloader) unloader.observe(box);
    }

    function deactivate(box)
    {
        if (!box._active) return;

        box._active = false;
        box.classList.remove("playing");
        if (box._c && box._c.kind === "youtube") box.classList.remove("vn6-portrait");

        const stage = box.querySelector(".vn6-stage");
        stage.textContent = "";
        box._poster.forEach(n => stage.appendChild(n));

        if (activeBox === box) activeBox = null;
        if (unloader) unloader.unobserve(box);
    }

    function buildBox(c)
    {
        const box = el("div", "vn6-box vn6-" + c.kind + (c.portrait && c.kind !== "youtube" ? " vn6-portrait" : ""));
        box._c = c;

        const stage = el("div", "vn6-stage");
        const poster = [];

        if (c.kind === "youtube")
        {
            const img = el("img", "vn6-thumb");
            img.loading = "lazy";
            img.decoding = "async";
            img.alt = "";
            img.referrerPolicy = "no-referrer";
            img.src = "https://i.ytimg.com/vi/" + c.id + "/hqdefault.jpg";
            img.onerror = () => img.remove();
            poster.push(img);
        }

        const tint = el("div", "vn6-tint");
        poster.push(tint);

        const label = el("div", "vn6-chip", c.label);
        poster.push(label);

        const play = el("button", "vn6-play");
        play.type = "button";
        play.setAttribute("aria-label", "Play " + c.label);
        play.appendChild(icon("play"));
        play.addEventListener("click", e => { e.stopPropagation(); activate(box); });
        poster.push(play);

        box._poster = poster;
        poster.forEach(n => stage.appendChild(n));
        box.appendChild(stage);

        const foot = el("div", "vn6-foot");
        foot.appendChild(el("span", "vn6-host", c.host));

        if (["youtube", "vimeo", "video", "instagram", "tiktok"].indexOf(c.kind) >= 0)
            foot.appendChild(iconBtn("full", "Full screen", () => goFullscreen(box)));

        foot.appendChild(iconBtn("ext", "Open", () => openNative(c.url)));
        box.appendChild(foot);

        return box;
    }

    function buildLinkCard(c)
    {
        const card = el("button", "vn6-card");
        card.type = "button";
        card.appendChild(el("span", "vn6-av", c.host.charAt(0).toUpperCase()));

        const t = el("span", "vn6-ct");
        t.appendChild(el("b", "", c.host));
        const path = (c.u.pathname + c.u.search).replace(/\/$/, "");
        t.appendChild(el("small", "", path.length > 1 ? decodeURIComponentSafe(path).slice(0, 60) : "Tap to open"));
        card.appendChild(t);
        card.appendChild(icon("ext"));
        card.addEventListener("click", e => { e.stopPropagation(); openLink(c.url); });

        const wrap = el("div", "link-embed vn6-wrap");
        wrap.appendChild(card);
        return wrap;
    }

    function decodeURIComponentSafe(s)
    {
        try { return decodeURIComponent(s); } catch (e) { return s; }
    }

    function buildEmbed(content)
    {
        const url = firstUrl(content);

        if (!url) return null;

        const c = classify(url);

        if (!c) return null;

        if (c.kind === "image")
        {
            const wrap = el("div", "link-embed vn6-wrap");
            const img = el("img", "vn6-inline-img");
            img.loading = "lazy";
            img.decoding = "async";
            img.alt = "";
            img.referrerPolicy = "no-referrer";
            img.src = c.url;
            img.onerror = () => wrap.replaceWith(buildLinkCard(Object.assign(c, { kind: "link" })));
            img.addEventListener("click", e =>
            {
                e.stopPropagation();
                if (typeof openLightbox === "function") openLightbox(c.url);
            });
            wrap.appendChild(img);
            return wrap;
        }

        if (c.kind === "audio")
        {
            const wrap = el("div", "link-embed vn6-wrap");
            const a = el("audio", "message-audio");
            a.src = c.url; a.controls = true; a.preload = "none";
            wrap.appendChild(a);
            return wrap;
        }

        if (c.kind === "link") return buildLinkCard(c);

        const wrap = el("div", "link-embed vn6-wrap");
        wrap.appendChild(buildBox(c));
        return wrap;
    }

    if (typeof window.buildLinkEmbed === "function")
    {
        window.__vnOrigBuildLinkEmbed = window.buildLinkEmbed;

        window.buildLinkEmbed = function (content)
        {
            try { return buildEmbed(content); }
            catch (e)
            {
                try { return window.__vnOrigBuildLinkEmbed(content); } catch (err) { return null; }
            }
        };
    }

    /* ---------------------------------------------------------
       notification reliability
    --------------------------------------------------------- */

    /* the old lookup showed the OTHER member of the chat, which in a group is
       often not the sender; use the real sender (cached) */
    const nameCache = new Map();

    if (typeof window.getNotificationSenderName === "function")
    {
        const origName = window.getNotificationSenderName;

        window.getNotificationSenderName = async function (message)
        {
            try
            {
                const id = message && message.sender_id;

                if (id && nameCache.has(id)) return nameCache.get(id);

                if (id && typeof supabaseClient !== "undefined")
                {
                    const { data } = await supabaseClient
                        .from("profiles").select("display_name,username").eq("id", id).maybeSingle();

                    const n = data && (data.display_name || data.username);

                    if (n) { nameCache.set(id, n); return n; }
                }
            }
            catch (e) { /* fall back */ }

            return origName.apply(this, arguments);
        };
    }

    const profileId = () => (typeof currentProfile !== "undefined" && currentProfile ? currentProfile.id : null);

    async function health()
    {
        const out = {
            supported: "Notification" in window && "serviceWorker" in navigator && "PushManager" in window,
            permission: "Notification" in window ? Notification.permission : "unsupported",
            worker: false, subscribed: false, saved: null,
            vapid: typeof VAPID_PUBLIC_KEY !== "undefined" && !!VAPID_PUBLIC_KEY && String(VAPID_PUBLIC_KEY).indexOf("REPLACE_") !== 0,
            ios: /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
            installed: standalone(), online: navigator.onLine
        };

        if (!out.supported) return out;

        try
        {
            const reg = await navigator.serviceWorker.getRegistration();
            out.worker = !!(reg && (reg.active || reg.waiting));

            const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
            out.subscribed = !!sub;

            if (sub && profileId() && typeof supabaseClient !== "undefined")
            {
                const { data, error } = await supabaseClient
                    .from("push_subscriptions").select("endpoint")
                    .eq("endpoint", sub.endpoint).eq("user_id", profileId()).maybeSingle();

                out.saved = error ? null : !!data;
                out._sub = sub;
            }
        }
        catch (e) { /* leave defaults */ }

        return out;
    }

    let healing = false;
    let lastHeal = 0;

    async function heal(force)
    {
        if (healing || !profileId()) return;
        if (!force && Date.now() - lastHeal < 5 * 60 * 1000) return;
        if (!("Notification" in window) || Notification.permission !== "granted") return;

        healing = true;
        lastHeal = Date.now();

        try
        {
            if (typeof ensurePushSubscriptionHealthy === "function") await ensurePushSubscriptionHealthy();

            const h = await health();

            /* subscription exists in the browser but the server row is gone */
            if (h.subscribed && h.saved === false && h._sub && typeof savePushSubscription === "function")
                await savePushSubscription(h._sub);

            /* nothing subscribed at all: build a fresh one */
            if (!h.subscribed && typeof subscribeToPushNotifications === "function")
                await subscribeToPushNotifications();
        }
        catch (e) { /* try again next time */ }

        healing = false;
    }

    window.vnNotifyHealth = health;
    window.vnNotifyHeal = heal;

    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") heal(false); });
    window.addEventListener("online", () => heal(true));
    window.addEventListener("pageshow", e => { if (e.persisted) heal(false); });

    if ("serviceWorker" in navigator)
        navigator.serviceWorker.addEventListener("controllerchange", () => heal(true));

    setInterval(() => heal(false), 30 * 60 * 1000);
    setTimeout(() => heal(false), 6000);

    /* Chrome installed apps can wake the worker now and then to re-check */
    (async function periodic()
    {
        try
        {
            const reg = await navigator.serviceWorker.ready;

            if (reg.periodicSync && Notification.permission === "granted")
                await reg.periodicSync.register("vn-heal-push", { minInterval: 12 * 60 * 60 * 1000 });
        }
        catch (e) { /* unsupported or not allowed */ }
    })();

    /* opening a chat clears its notifications from the tray */
    let lastCleared = null;

    async function clearTray()
    {
        const c = typeof currentConversation !== "undefined" ? currentConversation : null;

        if (!c || !document.body.classList.contains("chat-open") || document.visibilityState !== "visible") return;
        if (lastCleared === c.id) return;

        lastCleared = c.id;

        try
        {
            const reg = await navigator.serviceWorker.getRegistration();
            const list = reg ? await reg.getNotifications({ tag: "vnmessenger-" + c.id }) : [];
            list.forEach(n => n.close());
        }
        catch (e) { /* unsupported */ }
    }

    new MutationObserver(() =>
    {
        if (!document.body.classList.contains("chat-open")) lastCleared = null;
        clearTray();
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

    setInterval(() => { if (!document.hidden) clearTray(); }, 8000);

    /* ---------------------------------------------------------
       settings: notification health + link mode
    --------------------------------------------------------- */
    function addSettings()
    {
        const status = $("notificationStatus");

        if (!status || $("vn6Health")) return;

        const box = el("div", "vn6-health");
        box.id = "vn6Health";

        const list = el("ul", "vn6-hlist");
        const actions = el("div", "vn6-hact");

        const check = el("button", "vn6-hbtn", "Check notifications");
        check.type = "button";
        const fix = el("button", "vn6-hbtn vn6-hfix", "Repair");
        fix.type = "button";

        const row = (ok, text, tip) =>
        {
            const li = el("li", ok === true ? "ok" : ok === false ? "bad" : "na");
            li.appendChild(el("b", "", text));
            if (tip) li.appendChild(el("small", "", tip));
            list.appendChild(li);
        };

        const render = async () =>
        {
            list.textContent = "";
            const h = await health();

            row(h.supported, "Supported on this device", h.supported ? "" : "Use a current Chrome, Edge, Firefox or Safari 16.4+.");
            row(h.permission === "granted", "Permission allowed",
                h.permission === "denied" ? "Blocked: allow notifications for this site in the browser/app settings."
                    : h.permission === "default" ? "Tap \u201cEnable browser notifications\u201d above." : "");
            row(h.worker, "Background service ready");
            row(h.vapid, "Push key configured", h.vapid ? "" : "VAPID_PUBLIC_KEY is missing in app.js and sw.js.");
            row(h.subscribed, "This device is subscribed");
            row(h.saved, "Server knows this device", h.saved === false ? "Press Repair." : h.saved === null ? "Sign in, then check again." : "");

            if (h.ios && !h.installed)
                row(false, "Installed to Home Screen", "iPhone only delivers alerts to installed apps: Share, then Add to Home Screen.");

            row(h.online, "Online");
        };

        check.addEventListener("click", render);

        fix.addEventListener("click", async () =>
        {
            fix.disabled = true;
            fix.textContent = "Repairing\u2026";

            try
            {
                if (Notification.permission !== "granted" && typeof requestBrowserNotificationPermission === "function")
                    await requestBrowserNotificationPermission();

                if (Notification.permission === "granted")
                {
                    const reg = await navigator.serviceWorker.getRegistration();
                    const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;

                    if (sub) { try { await sub.unsubscribe(); } catch (e) { /* ignore */ } }

                    await heal(true);
                }
            }
            catch (e) { /* reported by the re-check */ }

            fix.disabled = false;
            fix.textContent = "Repair";
            await render();

            if (typeof showToast === "function") showToast("Notifications re-checked.");
        });

        actions.append(check, fix);
        box.append(list, actions);

        const anchor = $("vnTestNotifBtn") || status;
        anchor.insertAdjacentElement("afterend", box);

        /* link behaviour */
        if (!$("vn6LinkMode"))
        {
            const lab = el("label", "vn6-linkmode");
            lab.appendChild(el("span", "", "Open links"));
            const sel = el("select");
            sel.id = "vn6LinkMode";
            [["auto", "Automatic"], ["inapp", "Built-in viewer"], ["native", "System browser"]].forEach(o =>
            {
                const op = el("option", "", o[1]);
                op.value = o[0];
                sel.appendChild(op);
            });
            sel.value = get("vn_link_mode") || "auto";
            sel.addEventListener("change", () => set("vn_link_mode", sel.value));
            lab.appendChild(sel);
            box.insertAdjacentElement("afterend", lab);
        }

        render();
    }

    const settingsWatch = new MutationObserver(() =>
    {
        if (!$("notificationStatus")) return;
        if (!$("vn6Health")) addSettings();
        if ($("vn6Health")) settingsWatch.disconnect();
    });
    settingsWatch.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => settingsWatch.disconnect(), 15000);   /* v44: it used to watch every DOM change for the whole session */
    addSettings();
})();
