/* =========================================================
   VNmessenger — Service Worker
   Handles incoming Web Push events and notification clicks,
   plus app-shell caching so the PWA can install and open
   offline. Must be served from the site root (same scope as
   the app) so it can control the whole origin.
========================================================= */

const CACHE_NAME = "vnmessenger-shell-v224";
const CDN_CACHE = "vnmessenger-cdn-v1";
const RECHECK_MS = 6 * 60 * 60 * 1000;   /* v81: how old a cached css/js file may get before one background re-check */
const REFRESHING = new Map();            /* v81: one in-flight re-check per file */

const SHELL_ASSETS = [
    "/index.html",
    "/manifest.json",
    "/css/vn-bundle.css",
    "/icons/logo.svg",
    "/icons/icon-192.png",
    "/js/vn-perf.js",
    "/js/vn-smooth.js",
    "/js/vn-context.js",
    "/js/vn-reel-rec.js",
    "/js/vn-reels-feed.js",
    "/js/vn-whatsapp.js",
    "/js/vn-reels.js",
    "/js/vn-turbo.js",
    "/js/vn-v81.js",
    "/js/vn-v120.js",
    "/js/vn-catalog.js",
    "/js/vn-pro-reco.js",
    "/data/catalog.json",
    "/data/songs.json",
    "/js/vn-recover.js",
    "/js/vn-back.js",
    "/js/vn-v34.js",
    "/js/vn-boot-guard.js",
    "/js/ui.js",
    "/js/app.js",
    "/js/upgrade.js",
    "/js/vn-v56.js",
    "/js/vn-v57.js",
    "/js/vn-v2.js",
    "/js/vn-v3.js",
    "/js/vn-v4.js",
    "/js/vn-v5.js",
    "/js/vn-v6.js",
    "/js/vn-stable.js",
    "/js/vn-features.js",
    "/js/vn-v40.js",
    "/js/vn-i18n.js",
    "/js/vn-v61.js",
    "/js/vn-v62.js",
    "/js/vn-v63-c.js",
    "/js/vn-v63.js",
    "/js/vn-v63-install.js",
    "/js/vn-v63-media.js",
    "/js/vn-v63-reliability.js",
    "/js/vn-v64.js",
    "/js/vn-v63-passkey.js",
    "/js/vn-v47-ios.js",
    "/js/vn-v49-experience.js",
    "/js/vn-v42.js",
    "/js/vn-bubble-style.js",
    "/js/vn-together.js",
    "/js/vn-call-log.js",
    "/js/vn-v39.js",
    "/js/vn-standards.js",
    "/js/vn-settings.js",
    "/js/vn-pro.js",
    "/js/vn-pro-ui.js",
    "/js/vn-smart.js",
    "/js/vn-v43-fx.js",
    "/js/vn-v12.js",
    "/js/vn-chat-pack.js",
    "/js/vn-v13.js",
    "/js/vn-v14.js",
    "/js/vn-v15.js",
    "/js/vn-stories.js",
    "/js/vn-v27.js",
    "/js/vn-v28.js",
    "/js/vn-sync.js",
    "/js/vn-ytm.js",
    "/js/vn-ytm-native.js",
    "/js/vn-saavn.js",
    "/js/vn-vibe155.js",
    "/js/vn-music-core.js",
    "/js/vn-play-guard.js",
    "/js/vn-nothing.js",
    "/js/vn-extras135.js",
    "/js/vn-taste.js",
    "/js/vn-instagram.js",
    "/js/vn-greet.js",
    "/js/vn-music-reco.js",
    "/js/vn-music-ui.js",
    "/js/vn-scroll-queue.js",
    "/js/vn-music135.js",
    "/js/vn-cover-theme.js",
    "/js/vn-presence137.js",
    "/js/vn-batch139.js",
    "/js/vn-batch140.js",
    "/js/vn-batch141.js",
    "/js/vn-batch142.js",
    "/js/vn-batch143.js",
    "/js/vn-batch143c.js",
    "/js/vn-batch143b.js",
    "/js/vn-android-fcm.js",
    "/js/vn-android-media.js",
    "/js/vn-voice-status.js",
    "/js/vn-music-stats.js",
    "/js/vn-achievements146.js",
    "/js/vn-call-wa.js",
    "/js/vn-home144.js",
    "/js/vn-v30.js",
    "/js/vn-v31.js",
    "/js/vn-v35.js",
    "/js/vn-v36.js",
    "/js/vn-face.js",
    "/js/vn-jarvis-core.js",
    "/js/vn-jarvis.js",
    "/js/vn-ai-gateway.js",
    "/js/vn-glass.js",
    "/js/vn-v41-ai.js",
    "/js/vn-v41-notif.js",
    "/js/vn-v44.js",
    "/js/vn-v50.js",
    "/js/vn-v51.js",
    "/js/vn-v54.js",
    "/js/vn-v58.js",
    "/js/vn-v60.js",
    "/js/vn-conn-strip.js",
    "/js/vn-yt-login.js",
    "/js/vn-chat-sync.js",
    "/js/vn-v80.js",
    "/js/vn-colosseum.js",
    "/js/vn-colosseum-engines.js",
    "/js/vn-colosseum-boards.js",
    "/js/vn-colosseum-style.js",
    "/js/vn-chat-extras.js",
    "/js/vn-support.js",
    "/js/vn-data-meter.js",
    "/js/vn-selftest.js",
    "/js/vn-profiles.js",
    "/js/vn-apologies.js",
    "/js/vn-popup-touch.js",
    "/js/vn-theme-schedule.js",
    "/js/vn-lazy-done.js",
    "/share-target.html",
    "/terms.html",
    "/privacy.html",
    "/icons/icon-512.png",
    "/icons/icon-512-maskable.png",
    "/icons/badge-72.png"
];

/*
 * Custom offline fallback page. This is a last resort -- normal
 * offline use is served from the cached /index.html itself (the
 * whole app, JS included, since this is a single-file PWA), so
 * this only ever shows if that cache entry is somehow missing
 * (e.g. the very first install was interrupted before caching
 * finished).
 */
const OFFLINE_FALLBACK_URL = "/__offline.html";

const OFFLINE_FALLBACK_HTML = `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>VNmessenger — Offline</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
background:#0f172a;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
text-align:center;padding:24px;box-sizing:border-box;}
.card{max-width:340px;}
.icon{width:72px;height:72px;border-radius:20px;background:#42a5f5;display:flex;
align-items:center;justify-content:center;margin:0 auto 20px;font-size:32px;}
h1{font-size:20px;margin:0 0 8px;}
p{color:#94a3b8;font-size:14px;line-height:1.5;margin:0 0 20px;}
button{background:#42a5f5;color:#fff;border:none;border-radius:12px;padding:12px 24px;
font-size:15px;font-weight:600;cursor:pointer;}
</style></head>
<body>
<div class="card">
<div class="icon">💬</div>
<h1>You're offline</h1>
<p>VNmessenger can't reach the network right now. Check your connection and try again.</p>
<button onclick="location.reload()">Retry</button>
</div>
</body></html>`;

/* ---------------------------------------------------------
   Config the SW needs on its own for push (pushsubscriptionchange
   can fire with NO page open at all, so this can't rely on
   messages from the app — it needs its own copy).
--------------------------------------------------------- */
const SUPABASE_URL = "https://eyhmbqrttibondhfncgr.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_BmKedcj_AgwHuITGfdW0Rw_p6ZEjKOh";
const VAPID_PUBLIC_KEY =
    "BMaZPEXgaWZhR8sbP0d6Xe51LAUsiUiCvCuP75L-G17_ZWcRueEf5SxihaedX2_TpIsgi4XQMsXjb-j6KjBx1Bw";

/* ---------------------------------------------------------
   Tiny IndexedDB key/value store so the SW still knows which
   user it's subscribing on behalf of even after it's been
   killed and woken back up by the browser.
--------------------------------------------------------- */
function idbOpen() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open("vnm-sw-store", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("kv");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function idbGet(key) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
        const tx = db.transaction("kv", "readonly");
        const req = tx.objectStore("kv").get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
    });
}

/* ---------------------------------------------------------
   Web Share Target support. The OS "Share" sheet (Share a
   link/photo/video "to VNmessenger", the same way WhatsApp
   shows up there) POSTs the shared content directly to
   /share-target.html. There's no real backend to receive that
   POST -- this is a static, frontend-only app -- so it's
   intercepted here instead, and the payload is stashed for the
   app to pick up on launch.

   Deliberately opens the SAME IndexedDB database the main app
   already uses for its client cache ("vnm-client-cache"/"kv",
   see clientDBGet/clientDBSet in js/app.js) rather than the
   vnm-sw-store DB above, so the app can read the shared payload
   straight back with the helpers it already has, under the key
   "pending-share".
--------------------------------------------------------- */
function shareTargetDBOpen() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open("vnm-client-cache", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("kv");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function handleShareTarget(event) {
    try {
        const formData = await event.request.formData();

        const title = formData.get("title") || "";
        const text = formData.get("text") || "";
        const url = formData.get("url") || "";
        const files = formData
            .getAll("media")
            .filter((f) => f && typeof f === "object" && f.size > 0);

        const db = await shareTargetDBOpen();

        await new Promise((resolve, reject) => {
            const tx = db.transaction("kv", "readwrite");
            tx.objectStore("kv").put(
                { title, text, url, files, receivedAt: Date.now() },
                "pending-share"
            );
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error);
        });
    } catch (error) {
        console.error("share-target: failed to stash shared payload", error);
    }

    // 303 so the browser follows up with a GET (a POST->POST redirect
    // would just re-trigger a share-target style request).
    return Response.redirect("/index.html?share-target=1", 303);
}

async function idbSet(key, value) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
        const tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
}

/* Upsert/replace a push_subscriptions row directly via PostgREST.
   The table's RLS is open (matches how the app already writes to
   it from the client with only the anon key), so this works from
   inside the SW with no user session available. */
async function saveSubscriptionToBackend(userId, subscription, oldEndpoint) {
    if (!userId || !subscription) return;

    const json = subscription.toJSON();

    const payload = JSON.stringify({
        user_id: userId,
        endpoint: json.endpoint,
        p256dh: json.keys?.p256dh,
        auth: json.keys?.auth
    });
    let saved = false;
    let lastError = null;
    // Don't silently treat a failed PostgREST write as a healthy subscription.
    // A short retry covers transient mobile-network failures without a refresh loop.
    for (let attempt = 0; attempt < 2 && !saved; attempt++) {
        try {
            const response = await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?on_conflict=endpoint`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "apikey": SUPABASE_ANON_KEY,
                    "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
                    "Prefer": "resolution=merge-duplicates"
                },
                body: payload
            });
            if (!response.ok) throw new Error(`Subscription sync HTTP ${response.status}`);
            saved = true;
        } catch (error) {
            lastError = error;
            if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 350));
        }
    }
    if (!saved) throw lastError || new Error("Subscription sync failed");

    if (oldEndpoint && oldEndpoint !== json.endpoint) {
        await fetch(
            `${SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(oldEndpoint)}`,
            {
                method: "DELETE",
                headers: {
                    "apikey": SUPABASE_ANON_KEY,
                    "Authorization": `Bearer ${SUPABASE_ANON_KEY}`
                }
            }
        ).catch(() => {});
    }
}

/* =========================================================
   BACKGROUND SYNC — flush queued offline messages
========================================================= */

async function flushOutbox() {
    const outbox = (await idbGet("outboxMessages").catch(() => null)) || [];

    if (!outbox.length) return;

    const remaining = [];

    for (const item of outbox) {
        try {
            const res = await fetch(`${SUPABASE_URL}/rest/v1/messages`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "apikey": SUPABASE_ANON_KEY,
                    "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
                    "Prefer": "return=minimal"
                },
                body: JSON.stringify(item.payload)
            });

            // 409 = already delivered by the page; other 4xx (except
            // auth) can never succeed, so don't retry them forever.
            // The signed-in page also flushes this queue itself.
            if (!res.ok && res.status !== 409 && (res.status >= 500 || res.status === 401 || res.status === 403 || res.status === 429)) remaining.push(item);
        } catch (error) {
            // Still offline / request failed -- keep it queued.
            remaining.push(item);
        }
    }

    await idbSet("outboxMessages", remaining);

    if (remaining.length < outbox.length) {
        const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        clients.forEach((c) => c.postMessage({ type: "OUTBOX_FLUSHED", remaining: remaining.length }));
    }
}

self.addEventListener("sync", (event) => {
    if (event.tag === "flush-outbox") {
        event.waitUntil(flushOutbox());
    }
});

self.addEventListener("message", (event) => {
    if (event.data?.type === "QUEUE_OUTBOX_MESSAGE") {
        event.waitUntil(
            (async () => {
                const outbox = (await idbGet("outboxMessages").catch(() => null)) || [];
                const p = event.data.payload || {};
                /* never queue the same message twice (page retry + SW retry) */
                if (!(p.id && outbox.some((o) => o.payload && o.payload.id === p.id))) {
                    outbox.push({ payload: p, queuedAt: Date.now() });
                    await idbSet("outboxMessages", outbox.slice(-200));
                }
            })()
        );
    }

    if (event.data?.type === "FLUSH_OUTBOX_NOW") {
        event.waitUntil(flushOutbox());
    }

    /* v81: the page asks once it is idle after launch: cache whatever this release is still missing (3 at a time). */
    if (event.data?.type === "PRECACHE_MISSING" && !vnWeakNet()) {
        event.waitUntil(
            (async () => {
                const todo = await missingShellAssets();
                if (!todo.length) return;
                const cache = await caches.open(CACHE_NAME);
                await cacheMany(cache, todo, 3);
            })().catch(() => {})
        );
    }
});

/* v81: network quality as the service worker can see it. Slow or Data-Saver connections get fewer background requests. */
function vnWeakNet() {
    try {
        const c = self.navigator && self.navigator.connection;
        return !!c && (c.saveData === true || /^(slow-2g|2g)$/.test(c.effectiveType || ""));
    } catch (e) { return false; }
}

/* v81: caches `urls` with at most `limit` requests in flight, in the order given (the first screen's files come first),
   and tries each failed file once more. Returns the list that still failed. 95 parallel requests starve each other on a weak connection. */
/* v117: some hosts (Vercel) answer /index.html with a redirect to /. A redirected Response must never be handed to a page
   navigation (the browser shows ERR_FAILED), so it is rebuilt as a plain 200 copy before it is cached or served. */
async function plainCopy(res) {
    if (!res || !res.redirected) return res;
    const body = await res.clone().blob();
    return new Response(body, { status: res.status || 200, statusText: res.statusText || "OK", headers: res.headers });
}

async function addShell(cache, url) {
    /* the app page is fetched as "/" (never redirects) but stored under "/index.html" */
    const res = await fetch(url === "/index.html" ? "/" : url);
    if (!res || !res.ok) throw new Error("shell fetch failed: " + url);
    await cache.put(url, await plainCopy(res));
}

async function cacheMany(cache, urls, limit) {
    const queue = urls.slice(), failed = [];
    async function worker() {
        while (queue.length) {
            const url = queue.shift();
            try { await addShell(cache, url); }
            catch (e) {
                try { await new Promise((r) => setTimeout(r, 400)); await addShell(cache, url); }
                catch (e2) { failed.push(url); }
            }
        }
    }
    await Promise.all(Array.from({ length: Math.max(1, limit) }, worker));
    return failed;
}

/* v81: every shell file that is not in this release's cache yet (an install that was cut short, or a file that failed once) */
async function missingShellAssets() {
    const cache = await caches.open(CACHE_NAME);
    const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
    return SHELL_ASSETS.filter((u) => !have.has(u));
}

self.addEventListener("install", (event) => {

    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) =>
            // Best-effort: don't fail install if one asset 404s.
            cacheMany(cache, SHELL_ASSETS, 6).then(() =>
                cache.put(
                    OFFLINE_FALLBACK_URL,
                    new Response(OFFLINE_FALLBACK_HTML, {
                        headers: { "Content-Type": "text/html" }
                    })
                )
            )
        ).then(() => self.skipWaiting()) /* v61: the new release is fully cached first, then takes over at once */
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        (async () => {
            const names = await caches.keys();

            await Promise.all(
                names
                    .filter((name) => name !== CACHE_NAME && name !== "vnmessenger-fonts-v1" && name !== CDN_CACHE)
                    .map((name) => caches.delete(name))
            );

            await self.clients.claim();
        })()
    );
});

self.addEventListener("fetch", (event) => {
    const { request } = event;

    // Web Share Target (see handleShareTarget above): the OS share
    // sheet POSTs here directly, intercept it before anything else.
    if (
        request.method === "POST" &&
        new URL(request.url).pathname === "/share-target.html"
    ) {
        event.respondWith(handleShareTarget(event));
        return;
    }

    // Only handle same-origin GETs for the app shell itself.
    // Everything else (Supabase REST, Realtime websockets,
    // Storage, third-party embeds) passes straight through
    // untouched -- this must never intercept API traffic.
    if (request.method !== "GET") return;

    const url = new URL(request.url);

    /* Google Fonts the user picked in Appearance: cache them on first use so
       the chosen font keeps working offline afterwards (cache-first; the font
       files are immutable). Everything else cross-origin still passes through. */
    if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
        event.respondWith(
            (async () => {
                const cache = await caches.open("vnmessenger-fonts-v1");
                const hit = await cache.match(request);
                if (hit) return hit;
                try {
                    const res = await fetch(request);
                    if (res && (res.ok || res.type === "opaque")) cache.put(request, res.clone());
                    return res;
                } catch (e) {
                    return Response.error();
                }
            })()
        );
        return;
    }

    /* v61: the pinned Supabase library is immutable (exact version in the URL). Serving it from the device removes the slowest
       network wait on every launch; the first launch fetches it as before. */
    if (url.hostname === "cdn.jsdelivr.net" && /\/npm\/@supabase\/supabase-js@\d+\.\d+\.\d+/.test(url.pathname)) {
        event.respondWith(
            (async () => {
                const cache = await caches.open(CDN_CACHE);
                const hit = await cache.match(request, { ignoreVary: true });
                if (hit) return hit;
                try {
                    const res = await fetch(request);
                    if (res && (res.ok || res.type === "opaque")) cache.put(request, res.clone());
                    return res;
                } catch (e) { return Response.error(); }
            })()
        );
        return;
    }

    if (url.origin !== self.location.origin) return;
    /* v119: the song proxies (/api/saavn, /api/dl) and any ranged request (audio seeking) go straight to the network. A download link opened as a
       navigation must not end up in the app-shell cache as a multi-megabyte song. */
    if (url.pathname.indexOf("/api/") === 0 || url.pathname.indexOf("/sv/") === 0 || request.headers.has("range")) return;

    /* v61/v81: css/js come from the device at once (stale-while-revalidate, now age-gated). Every release gets a new CACHE_NAME and is fully pre-cached before it
       activates (see install), so the cached copy IS this release. v81: the background re-check now runs only when the
       cached copy is older than 6 hours (Date header), one at a time per file, never on Data Saver / 2G, and never while
       offline - it used to send about 95 requests on every launch. A file that is not cached yet waits up to 30 s (was 8 s)
       because it is needed to start. */
    if (/^\/(css|js)\//.test(url.pathname)) {
        event.respondWith(
            (async () => {
                const cache = await caches.open(CACHE_NAME);
                const hit = await cache.match(request, { ignoreSearch: true });
                const key = url.pathname;
                const fetchFresh = async (ms) => {
                    if (REFRESHING.has(key)) return REFRESHING.get(key);
                    const job = (async () => {
                        const ctl = new AbortController();
                        const timer = setTimeout(() => ctl.abort(), ms);
                        try {
                            const fresh = await fetch(request, { signal: ctl.signal, cache: "no-cache" });
                            if (fresh && fresh.ok) { await cache.put(request, fresh.clone()); return fresh; }
                        } catch (e) {}
                        finally { clearTimeout(timer); REFRESHING.delete(key); }
                        return null;
                    })();
                    REFRESHING.set(key, job);
                    return job;
                };
                if (hit) {
                    const when = Date.parse(hit.headers.get("date") || "") || 0;
                    const stale = !when || Date.now() - when > RECHECK_MS;
                    if (stale && !vnWeakNet() && self.navigator.onLine !== false) event.waitUntil(fetchFresh(8000));
                    return hit;
                }
                return (await fetchFresh(30000)) || Response.error();
            })()
        );
        return;
    }

    if (/^\/icons\//.test(url.pathname)) {
        event.respondWith(
            (async () => {
                const cache = await caches.open(CACHE_NAME);
                const cached = await cache.match(request);
                const refresh = fetch(request)
                    .then((fresh) => { if (fresh && fresh.ok) cache.put(request, fresh.clone()); return fresh; })
                    .catch(() => null);
                if (cached) { event.waitUntil(refresh); return cached; }
                return (await refresh) || Response.error();
            })()
        );
        return;
    }

    /* Only the app page itself may be stored as the offline app shell. Other pages
       (privacy.html, terms.html, 404 ...) are cached under their own address, so
       opening one of them can never replace the app shell. */
    const isAppNav =
        request.mode === "navigate" &&
        (url.pathname === "/" || url.pathname === "/index.html");

    const isShellAsset =
        SHELL_ASSETS.includes(url.pathname) ||
        request.mode === "navigate";

    if (!isShellAsset) return;

    /* v61: opening the app (start_url, or reopening the installed PWA) shows the cached shell immediately and
       refreshes it in the background, instead of waiting for the network before the first pixel. */
    if (isAppNav) {
        event.respondWith(
            (async () => {
                const cache = await caches.open(CACHE_NAME);
                let hit = await cache.match("/index.html");
                if (hit && hit.redirected) hit = await plainCopy(hit);
                const refresh = (async () => {
                    try {
                        const ctl = new AbortController();
                        const timer = setTimeout(() => ctl.abort(), 8000);
                        const fresh = await fetch("/", { signal: ctl.signal, cache: "no-cache" });
                        clearTimeout(timer);
                        if (fresh && fresh.ok) {
                            const clean = await plainCopy(fresh);
                            await cache.put("/index.html", clean.clone());
                            return clean;
                        }
                    } catch (e) {}
                    return null;
                })();
                if (hit) { event.waitUntil(refresh); return hit; }
                const fresh = await refresh;
                if (fresh) return fresh;
                try { return await fetch(request); } catch (e) {}
                const off = await caches.match(OFFLINE_FALLBACK_URL);
                return off || Response.error();
            })()
        );
        return;
    }

    event.respondWith(
        (async () => {
            try {
                const fresh = await fetch(request);

                /* Only a healthy, non-redirected answer may replace the cached
                   shell: caching a 404/500 or an error page here would make the
                   offline copy (and every later offline open) broken. */
                if (fresh && fresh.ok && !fresh.redirected) {
                    const copy = fresh.clone();
                    event.waitUntil(
                        caches.open(CACHE_NAME)
                            .then((cache) => cache.put(
                                isAppNav ? "/index.html" : request,
                                copy
                            ))
                            .catch(() => {})
                    );
                }

                return fresh;
            } catch (error) {
                const cached =
                    (await caches.match(request)) ||
                    (await caches.match("/index.html"));

                if (cached) return cached;

                if (request.mode === "navigate") {
                    const offlinePage = await caches.match(OFFLINE_FALLBACK_URL);
                    if (offlinePage) return offlinePage;
                }

                throw error;
            }
        })()
    );
});

/* The browser can silently rotate or expire a push subscription
   (token refresh, storage pressure, etc.) at any time — including
   while the app/browser is fully closed. Without handling this
   event, the DB keeps the dead endpoint forever and every future
   push to that device fails silently. This is the main hidden
   cause of "notifications used to work, now they don't". */
self.addEventListener("pushsubscriptionchange", (event) => {
    event.waitUntil(
        (async () => {
            try {
                const userId = await idbGet("userId");

                const newSubscription =
                    event.newSubscription ||
                    (await self.registration.pushManager.subscribe({
                        userVisibleOnly: true,
                        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
                    }));

                await saveSubscriptionToBackend(
                    userId,
                    newSubscription,
                    event.oldSubscription?.endpoint || null
                );
            } catch (error) {
                console.error("pushsubscriptionchange handling failed:", error);
            }
        })()
    );
});

self.addEventListener("message", (event) => {
    if (event.data?.type === "SET_USER_ID" && event.data.userId) {
        event.waitUntil(idbSet("userId", event.data.userId));
    }

    if (event.data?.type === "CLEAR_USER_ID") {
        event.waitUntil(idbSet("userId", null));
    }

    if (event.data?.type === "SET_MUTED_CHATS") {
        event.waitUntil(idbSet("mutedChats", event.data.conversationIds || []));
    }

    if (event.data?.type === "SET_MUTE_WHILE_OPEN") {
        event.waitUntil(idbSet("muteWhileOpen", event.data.value !== false));
    }

    if (event.data?.type === "SET_HIDE_PREVIEW") {
        event.waitUntil(idbSet("hidePreview", event.data.value === true));
    }

    if (event.data?.type === "SKIP_WAITING") {
        self.skipWaiting();
    }
});

self.addEventListener("push", (event) => {
    let payload = {};

    try {
        payload = event.data ? event.data.json() : {};
    } catch (error) {
        payload = { title: "VNmessenger", body: event.data ? event.data.text() : "New message" };
    }

    /* v32: every push MUST end with a visible notification (or a deliberate silent
       drop). Before, one failed IndexedDB read threw before showNotification, so the
       alert was lost and Chrome showed its generic "site updated" notice instead,
       which also counts against the site and can get push revoked. */
    event.waitUntil(
        handlePush(payload).catch(async () => {
            try {
                await self.registration.showNotification(payload.title || "VNmessenger", {
                    body: payload.body || "You have a new message.",
                    icon: "/icons/icon-192.png",
                    badge: "/icons/badge-72.png",
                    tag: payload.tag || "vnmessenger-fallback",
                    data: { conversation_id: payload.conversation_id || null, message_id: payload.message_id || null, url: payload.url || "/" }
                });
            } catch (e) { /* nothing more we can do */ }
        })
    );
});

async function handlePush(payload) {
    /* read everything we need at once instead of one IndexedDB round trip after another */
    const [windowClients, muteWhileOpen, mutedList, hidePreview] = await Promise.all([
        self.clients.matchAll({ type: "window", includeUncontrolled: true }).catch(() => []),
        idbGet("muteWhileOpen").catch(() => null),
        payload.isCall || !payload.conversation_id ? Promise.resolve([]) : idbGet("mutedChats").catch(() => []),
        payload.isCall ? Promise.resolve(false) : idbGet("hidePreview").catch(() => false)
    ]);

    /* App open and focused: the page shows its own in-app alert, so no OS notification
       (otherwise every message would alert twice). */
    if (windowClients.some((c) => c.focused) && muteWhileOpen !== false) return;

    if (!payload.isCall && payload.conversation_id && (mutedList || []).includes(payload.conversation_id)) {
        /* A push must show *something*; show a silent one and drop it right away. */
        await self.registration.showNotification("VNmessenger", { silent: true, tag: "vn-silent" });
        (await self.registration.getNotifications({ tag: "vn-silent" })).forEach((n) => n.close());
        return;
    }

    if (!payload.isCall && hidePreview === true) {
        payload = { ...payload, title: "VNmessenger", body: "You have a new message.", image: undefined, avatar_url: undefined };
    }

    const tag = payload.tag || (payload.conversation_id ? `vnmessenger-${payload.conversation_id}` : undefined);
    let body = payload.body || "You have a new message.";
    let count = 1;
    let alreadyShown = false;

    /* Several messages from one chat while the phone was unattended collapse into ONE
       notification ("3 new messages · latest text") instead of a stack of alerts. */
    if (tag && !payload.isCall) {
        try {
            const same = await self.registration.getNotifications({ tag });
            const d = same[0] && same[0].data;
            /* the open page may already have shown this very message (realtime path):
               refresh it silently instead of buzzing twice */
            if (d && payload.message_id && d.message_id === payload.message_id) {
                alreadyShown = true;
                count = Number(d.count) || 1;
            } else {
                const prev = d && Number(d.count);
                if (prev) count = prev + 1;
            }
        } catch (e) { /* keep count = 1 */ }
        if (count > 1) body = `${count} new messages \u00B7 ${payload.body || "You have a new message."}`;
    }

    const options = {
        body,
        icon: payload.avatar_url || payload.icon || "/icons/icon-192.png",
        badge: payload.badge || "/icons/badge-72.png",
        tag,
        /* renotify without a tag makes showNotification() throw a TypeError */
        renotify: Boolean(tag) && !alreadyShown,
        timestamp: Date.now(),
        data: {
            conversation_id: payload.conversation_id || null,
            message_id: payload.message_id || null,
            call_id: payload.call_id || null,
            is_call: Boolean(payload.isCall),
            url: payload.url || "/",
            count
        }
    };

    /* calls: a repeat ring must not be silently swallowed by an older one */
    if (payload.isCall && tag) options.renotify = true;

    // Rich "message card": a large image preview for photo messages.
    if (payload.image) options.image = payload.image;

    if (payload.isCall) {
        options.requireInteraction = true;
        options.vibrate = [400, 200, 400, 200, 400];
        options.actions = [
            { action: "open-call", title: "Open call" },
            { action: "decline-call", title: "Decline" }
        ];
    } else if (payload.conversation_id) {
        options.vibrate = [120, 60, 120];
        options.actions = [
            { action: "open-chat", title: "Reply" },
            { action: "mark-read", title: "Mark as read" }
        ];
    }

    await self.registration.showNotification(payload.title || "VNmessenger", options);

    /* icon badge = number of conversations with an unread alert; the
       page replaces it with the exact unread count when it opens */
    try {
        const open = await self.registration.getNotifications();
        if (self.navigator && self.navigator.setAppBadge) await self.navigator.setAppBadge(open.length || 1);
    } catch (error) { /* badge API unavailable */ }
}

/* Installed Chrome apps wake the worker now and then: make sure a push
   subscription still exists and the server still has it. */
async function healPushSubscription() {
    const userId = await idbGet("userId");
    if (!userId) return;

    let subscription = await self.registration.pushManager.getSubscription();

    if (!subscription) {
        subscription = await self.registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
        });
    }

    await saveSubscriptionToBackend(userId, subscription, null);
}

self.addEventListener("periodicsync", (event) => {
    if (event.tag === "vn-heal-push") event.waitUntil(healPushSubscription().catch(() => {}));
});

/* Insert a message_reads row directly via PostgREST, same pattern
   as saveSubscriptionToBackend -- lets "Mark as read" work from the
   notification action even with the app fully closed. */
async function markMessageReadFromSW(messageId, userId) {
    if (!messageId || !userId) return;

    await fetch(`${SUPABASE_URL}/rest/v1/message_reads?on_conflict=message_id,user_id`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "apikey": SUPABASE_ANON_KEY,
            "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
            "Prefer": "resolution=merge-duplicates"
        },
        body: JSON.stringify({ message_id: messageId, user_id: userId })
    }).catch(() => {});
}

self.addEventListener("notificationclick", (event) => {
    /* v134: music notifications ("Music paused" / backup "Now playing"): hand the action to the app window */
    if (event.notification.data && event.notification.data.vnMusic) {
        event.notification.close();
        const act = event.action || "open";
        event.waitUntil((async () => {
            const cs = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter((c) => new URL(c.url).origin === self.location.origin);
            const c = cs.find((x) => x.visibilityState === "visible") || cs[0];
            if (c) {
                c.postMessage({ type: "MUSIC_ACTION", action: act === "open" ? "resume" : act });
                if (act === "open" || act === "resume") { try { await c.focus(); } catch (_) {} }
            } else if (self.clients.openWindow) {
                await self.clients.openWindow("/?music=1");
            }
        })());
        return;
    }
    const conversationId = event.notification.data?.conversation_id;
    const messageId = event.notification.data?.message_id;
    const callId = event.notification.data?.call_id;
    const isCall = event.notification.data?.is_call;
    const targetUrl = event.notification.data?.url || "/";
    const action = event.action;

    if (action === "mark-read") {
        event.notification.close();

        event.waitUntil(
            (async () => {
                const userId = await idbGet("userId");
                await markMessageReadFromSW(messageId, userId);
            })()
        );

        return;
    }

    event.notification.close();

    event.waitUntil(
        (async () => {
            const allClients = await self.clients.matchAll({
                type: "window",
                includeUncontrolled: true
            });

            /* Prefer a window that is already focused/visible, then any
               window of this app, so the tap lands where the user is. */
            const appClients = allClients.filter(
                (c) => new URL(c.url).origin === self.location.origin
            );

            const client =
                appClients.find((c) => c.focused) ||
                appClients.find((c) => c.visibilityState === "visible") ||
                appClients[0];

            const message = isCall
                ? {
                    type: action === "decline-call" ? "DECLINE_CALL" : "OPEN_CALL",
                    callId,
                    conversationId
                }
                : conversationId
                    ? { type: "OPEN_CONVERSATION", conversationId }
                    : null;

            if (client) {
                try { await client.focus(); } catch (e) { /* not focusable */ }
                if (message) client.postMessage(message);
                return;
            }

            /* Cold start: nobody is running to receive a postMessage, so
               carry the target in the URL. The app opens it as soon as
               the chat list is ready. */
            let url = targetUrl;

            if (conversationId && !isCall) {
                url = "/?c=" + encodeURIComponent(conversationId);
            } else if (isCall && callId) {
                url = "/?call=" + encodeURIComponent(callId);
                if (action === "decline-call") url += "&decline=1";
            }

            if (self.clients.openWindow) {
                await self.clients.openWindow(url);
            }
        })()
    );
});
