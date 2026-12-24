/* =========================================================
   NATIVE NOTIFICATION BRIDGE (Android app shell only)
   The web app talks to the standard Notification Web API.
   Android's WebView does not implement that API for real system
   notifications, so when this page is running inside the Capacitor
   app shell we transparently swap in the native LocalNotifications
   plugin instead. Browser / installed-PWA behavior is untouched —
   this only activates when window.Capacitor.isNativePlatform() is true.
========================================================= */
(function()
{
    try
    {
        const isNative =
            typeof window.Capacitor !== "undefined" &&
            window.Capacitor.isNativePlatform &&
            window.Capacitor.isNativePlatform();

        if(!isNative)
            return;

        const LocalNotifications =
            window.Capacitor.Plugins &&
            window.Capacitor.Plugins.LocalNotifications;

        if(!LocalNotifications)
            return;

        let nativePermission = "default";
        let notifId = 1;

        LocalNotifications
            .checkPermissions()
            .then(
                res =>
                {
                    nativePermission =
                        res.display === "granted" ? "granted" : "default";

                    NativeNotification.permission = nativePermission;
                }
            )
            .catch(() => {});

        function NativeNotification(title, options)
        {
            options = options || {};

            LocalNotifications
                .schedule({
                    notifications:[{
                        id:notifId++,
                        title:title,
                        body:options.body || "",
                        smallIcon:"ic_stat_notify",
                        schedule:{ at:new Date(Date.now() + 10) }
                    }]
                })
                .catch(err => console.error("Native notification error:", err));

            return { close(){}, addEventListener(){}, onclick:null };
        }

        NativeNotification.permission = nativePermission;

        NativeNotification.requestPermission = async function()
        {
            try
            {
                const res = await LocalNotifications.requestPermissions();

                nativePermission =
                    res.display === "granted" ? "granted" : "denied";
            }
            catch(e)
            {
                nativePermission = "denied";
            }

            NativeNotification.permission = nativePermission;

            return nativePermission;
        };

        window.Notification = NativeNotification;
    }
    catch(e)
    {
        console.error("Native notification bridge failed to init:", e);
    }
})();


/* =========================================================
   SUPABASE
========================================================= */

const SUPABASE_URL =
    "https://eyhmbqrttibondhfncgr.supabase.co";

const SUPABASE_ANON_KEY =
    "sb_publishable_BmKedcj_AgwHuITGfdW0Rw_p6ZEjKOh";

/* Public VAPID key for Web Push (safe to expose client-side).
   Generate a keypair with `npx web-push generate-vapid-keys`
   and paste the PUBLIC key here. The PRIVATE key never goes in
   this file — it lives only in the Supabase Edge Function secrets. */
const VAPID_PUBLIC_KEY =
    "BMaZPEXgaWZhR8sbP0d6Xe51LAUsiUiCvCuP75L-G17_ZWcRueEf5SxihaedX2_TpIsgi4XQMsXjb-j6KjBx1Bw";

const supabaseClient =
    window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_ANON_KEY,
        {
            auth:
            {
                persistSession:true,
                autoRefreshToken:true,
                detectSessionInUrl:false,
                storageKey:"vnmessenger-auth"
            }
        }
    );

/* Current Supabase Auth access token (for the few raw fetch() calls that
   cannot go through supabaseClient). Falls back to the public key. */
let vnAccessToken = null;

supabaseClient.auth.onAuthStateChange(
    (_event,session) =>
    {
        vnAccessToken =
            session && session.access_token
                ? session.access_token
                : null;
    }
);

/* Profile columns the app may read. password_hash is never selectable. */
const PROFILE_COLS =
    "id,username,username_lower,display_name,bio,avatar_url,is_online,last_seen,created_at,custom_status,status_emoji,status_expires_at";


/* =========================================================
   THEME (light / dark / system)
========================================================= */

const THEME_KEY = "vnm-theme";

function glassBase()
{
    return localStorage.getItem("vnm-glass-base") === "light" ? "light" : "dark";
}

function resolveTheme(pref)
{
    if(pref === "glass")            /* v37: Glass mode sits on a dark or a light base (Settings > Appearance) */
        return glassBase();

    if(pref === "dark" || pref === "light")
        return pref;

    if(pref === "schedule")          /* v76 (4C-18): dark between two hours, e.g. "19-7" in localStorage vnm-dark-hours */
    {
        const m = /^(\d{1,2})-(\d{1,2})$/.exec(localStorage.getItem("vnm-dark-hours") || "19-7");
        const a = m ? Math.min(23, +m[1]) : 19, b = m ? Math.min(23, +m[2]) : 7, h = new Date().getHours();
        return (a > b ? (h >= a || h < b) : (h >= a && h < b)) ? "dark" : "light";
    }

    return window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
}

function applyTheme(pref)
{
    const html = document.documentElement;
    const next = resolveTheme(pref);
    const nextGlass = pref === "glass" ? glassBase() : null;

    /* v127: when the look really changes, switch every colour in ONE frame (no half-finished transitions while Dark/Light <-> Glass flips) */
    if(html.getAttribute("data-theme") !== next || html.getAttribute("data-glass") !== nextGlass)
    {
        html.classList.add("vn-theme-switch");
        clearTimeout(window.__vnThemeSwT);
        window.__vnThemeSwT = setTimeout(() => html.classList.remove("vn-theme-switch"), 240);
    }

    html.setAttribute("data-theme", next);

    if(pref === "glass")
    {
        html.setAttribute("data-glass", nextGlass);
        const fr = localStorage.getItem("vnm-glass-frost");
        html.setAttribute("data-glass-frost", fr === "soft" || fr === "strong" ? fr : "medium");
    }
    else
    {
        html.removeAttribute("data-glass");
        html.removeAttribute("data-glass-frost");
    }

    document
        .querySelectorAll("[data-glass-base]")
        .forEach(button =>
            button.classList.toggle(
                "active",
                button.dataset.glassBase === glassBase()
            )
        );

    document
        .querySelectorAll("[data-glass-row]")
        .forEach(row => { row.hidden = pref !== "glass"; });

    document
        .querySelectorAll("[data-theme-option]")
        .forEach(button =>
            button.classList.toggle(
                "active",
                button.dataset.themeOption === pref
            )
        );

    if(typeof updateThemeColorMeta === "function")
        updateThemeColorMeta();
}

function setThemePreference(pref)
{
    localStorage.setItem(THEME_KEY, pref);

    applyTheme(pref);
}

applyTheme(localStorage.getItem(THEME_KEY) || "dark");

window
    .matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", () =>
    {
        if((localStorage.getItem(THEME_KEY) || "dark") === "system")
            applyTheme("system");
    });


/* =========================================================
   GLOBAL STATE
========================================================= */

let currentUser = null;

let currentProfile = null;

let currentConversation = null;

let currentOtherUser = null;

let currentMessages = [];

/* message_id -> { emoji: Set(user_id) } */
let reactionsByMessage = {};

/* message_id -> Set(user_id) */
let deliveriesByMessage = {};

/* message_id -> Set(user_id) */
let readsByMessage = {};

const QUICK_REACTIONS = ["❤️","😂","😮","😢","👍","🙏","🔥","😍","😡","👏","🎉","💯"];

let replyToMessage = null;

let realtimeChannels = [];

let typingTimer = null;

let lastBackupTime = 0;

let authMode = "login";

let messageSubscription = null;

let reactionSubscription = null;

let readSubscription = null;

let deliverySubscription = null;


/* =========================================================
   DOM HELPERS
========================================================= */

const $ = id =>
    document.getElementById(id);


const TOAST_ICONS =
{
    success:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    error:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>',
    warning:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    info:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>'
};

function showToast(message,type)
{
    const toast = $("toast");

    const icon =
        TOAST_ICONS[type] || TOAST_ICONS.info;

    const kind = type || "info";
    toast.setAttribute("role", kind === "error" ? "alert" : "status");
    toast.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");
    toast.setAttribute("aria-atomic", "true");
    toast.innerHTML =
        `<span class="toast-icon" aria-hidden="true">${icon}</span>` +
        `<span class="toast-message">${escapeHTML(message)}</span>`;

    toast.className = "show";

    toast.classList.add("toast-" + kind);

    clearTimeout(showToast.timer);

    showToast.timer =
        setTimeout(
            () =>
            {
                toast.classList.remove("show");
            },
            2500
        );
}


/*
 * A toast with one action button, kept on screen long enough to
 * change your mind (plan81 4C-5: undo "Delete for me").
 * showToast() itself stays timer-only so every other caller is
 * unaffected.
 */
function showUndoToast(message,actionLabel,onAction,duration)
{
    const toast = $("toast");

    if(!toast)
        return;

    clearTimeout(showToast.timer);

    toast.setAttribute("role","status");
    toast.setAttribute("aria-live","polite");
    toast.setAttribute("aria-atomic","true");

    toast.innerHTML =
        `<span class="toast-icon" aria-hidden="true">${TOAST_ICONS.success}</span>` +
        `<span class="toast-message"></span>` +
        `<button type="button" class="toast-action"></button>`;

    toast.querySelector(".toast-message").textContent = message;

    const action =
        toast.querySelector(".toast-action");

    action.textContent = actionLabel;

    action.onclick =
        event =>
        {
            event.stopPropagation();

            clearTimeout(showToast.timer);

            toast.classList.remove("show");

            try
            {
                onAction();
            }
            catch(error)
            {
                console.error(error);
            }
        };

    toast.className = "show toast-success has-action";

    showToast.timer =
        setTimeout(
            () =>
            {
                toast.classList.remove("show");
            },
            duration || 5000
        );
}


/* =========================================================
   IMAGE LIGHTBOX
========================================================= */

function openLightbox(url)
{
    $("lightboxImage").src = url;

    $("imageLightbox").classList.add("show");
}

function closeLightbox()
{
    $("imageLightbox").classList.remove("show");

    setTimeout(
        () =>
        {
            if(!$("imageLightbox").classList.contains("show"))
                $("lightboxImage").src = "";
        },
        200
    );
}

$("lightboxClose")
    .addEventListener("click",closeLightbox);

$("imageLightbox")
    .addEventListener(
        "click",
        event =>
        {
            if(event.target.id === "imageLightbox")
                closeLightbox();
        }
    );


/* =========================================================
   GENERIC MODAL BEHAVIOR
   Every ".modal" gets: click-on-backdrop-to-close, and Escape
   closes whichever modal is currently open (topmost by DOM
   order if more than one is somehow open at once).
========================================================= */

document
    .querySelectorAll(".modal")
    .forEach(modal =>
    {
        modal.addEventListener(
            "click",
            event =>
            {
                if(event.target === modal)
                    modal.classList.remove("show");
            }
        );
    });

document.addEventListener(
    "keydown",
    event =>
    {
        if(event.key !== "Escape")
            return;

        const openModals =
            Array.from(
                document.querySelectorAll(".modal.show")
            );

        if(openModals.length)
        {
            openModals[openModals.length - 1]
                .classList.remove("show");

            return;
        }

        if($("imageLightbox").classList.contains("show"))
            closeLightbox();
    }
);


/* =========================================================
   SCROLL-TO-BOTTOM FAB
========================================================= */

let unreadWhileScrolledUp = 0;

function updateScrollBottomFab()
{
    const container = $("messages");
    const fab = $("scrollBottomFab");

    if(!container || !fab)
        return;

    const distanceFromBottom =
        container.scrollHeight -
        container.scrollTop -
        container.clientHeight;

    const shouldShow = distanceFromBottom > 200;

    fab.classList.toggle("show",shouldShow);

    if(!shouldShow)
        clearScrollBottomUnread();
}

function clearScrollBottomUnread()
{
    unreadWhileScrolledUp = 0;

    const badge = $("scrollBottomUnread");

    badge.textContent = "0";
    badge.classList.remove("show");
}

function bumpScrollBottomUnread()
{
    unreadWhileScrolledUp++;

    const badge = $("scrollBottomUnread");

    badge.textContent =
        unreadWhileScrolledUp > 9 ? "9+" : String(unreadWhileScrolledUp);

    badge.classList.add("show");
}

if($("messages"))
{
    $("messages").addEventListener(
        "scroll",
        () =>
        {
            updateScrollBottomFab();

            /* !initialScrollSettling: without this, the scrollTop
               reset from container.innerHTML="" in renderMessages()
               (itself a "scroll" event, since scrollTop measurably
               changes) fired loadOlderMessages() on every chat open,
               racing its own scroll-restore math against
               settleInitialScroll() and landing the view somewhere
               other than the latest message. See the flag's
               declaration for the full explanation. */
            if(
                $("messages").scrollTop < olderLoadThreshold() &&
                !initialScrollSettling
            )
                loadOlderMessages();
        },
        { passive:true }
    );
}

if($("scrollBottomFab"))
{
    $("scrollBottomFab").addEventListener(
        "click",
        () =>
        {
            const container = $("messages");

            container.scrollTo(
                {
                    top:container.scrollHeight,
                    behavior:"smooth"
                }
            );

            clearScrollBottomUnread();
        }
    );
}


/* =========================================================
   BROWSER NOTIFICATIONS
========================================================= */

const notifiedMessageIds = new Set();

function browserNotificationsSupported()
{
    return "Notification" in window;
}

function updateNotificationUI()
{
    const button = $("enableNotificationsBtn");
    const status = $("notificationStatus");

    if(!button || !status)
        return;

    if(!browserNotificationsSupported())
    {
        button.disabled = true;
        status.textContent =
            "Browser notifications are not supported on this device/browser.";
        return;
    }

    const permission = Notification.permission;

    if(permission === "granted")
    {
        button.textContent = "Browser notifications enabled";
        button.disabled = true;
        status.textContent =
            pushSupported()
                ? "Push notifications may arrive while VNmessenger is closed when your browser and device allow background delivery. Force-stopping Chrome may delay delivery."
                : "You will receive notifications for new messages while VNmessenger is open in the background.";
    }
    else if(permission === "denied")
    {
        button.textContent = "Browser notifications blocked";
        button.disabled = true;
        status.textContent =
            "Notifications are blocked. Enable them from your browser or site settings.";
    }
    else
    {
        button.disabled = false;
        button.textContent = "Enable browser notifications";
        status.textContent =
            "Allow notifications to be alerted when a new message arrives.";
    }
}

async function requestBrowserNotificationPermission()
{
    if(!browserNotificationsSupported())
    {
        showToast("Browser notifications are not supported here.");
        updateNotificationUI();
        return;
    }

    try
    {
        const permission =
            await Notification.requestPermission();

        updateNotificationUI();

        if(permission === "granted")
        {
            showToast("Browser notifications enabled.");
            await subscribeToPushNotifications();
        }
        else if(permission === "denied")
            showToast("Browser notifications were blocked.");
    }
    catch(error)
    {
        console.error("Notification permission error:", error);
        showToast("Could not enable browser notifications.");
    }
}


/* =========================================================
   WEB PUSH (delivers notifications even when the app/tab
   is closed, via the service worker)
========================================================= */

function pushSupported()
{
    return "serviceWorker" in navigator && "PushManager" in window;
}

if("serviceWorker" in navigator)
{
    navigator.serviceWorker.addEventListener(
        "message",
        (event) =>
        {
            if(
                event.data?.type === "OPEN_CONVERSATION" &&
                event.data.conversationId
            )
            {
                openConversation(event.data.conversationId);
            }

            if(event.data?.type === "OPEN_CALL")
            {
                if(event.data.conversationId)
                    openConversation(event.data.conversationId);

                restoreIncomingCallById(event.data.callId);
            }

            if(
                event.data?.type === "DECLINE_CALL" &&
                event.data.callId
            )
            {
                declineCallById(event.data.callId);
            }
        }
    );
}

async function declineCallById(callId,retryCount)
{
    const retries = Number(retryCount) || 0;
    if(callState.status === "incoming" && (!callId || callState.callId === callId))
    {
        await declineCall();
        return;
    }

    /* The notification can be declined while the app page is not running.
       Resolve the durable call row and update only the authenticated callee's
       still-ringing call. */
    if(!callId)
        return;
    if(!currentProfile)
    {
        if(retries < 20)
            setTimeout(() => declineCallById(callId,retries+1),500);
        return;
    }

    try
    {
        const { data:call, error } = await supabaseClient
            .from("calls")
            .select("id,caller_id,callee_id,conversation_id,status")
            .eq("id",callId)
            .eq("callee_id",currentProfile.id)
            .eq("status","ringing")
            .maybeSingle();

        if(error || !call)
            return;

        await supabaseClient.from("calls")
            .update({ status:"declined", ended_at:new Date().toISOString() })
            .eq("id",call.id)
            .eq("callee_id",currentProfile.id);

        await sendSignal(call.caller_id,"call-decline",{ call_id:call.id, reason:"declined" });
    }
    catch(error)
    {
        console.warn("Could not decline the durable incoming call:",error);
    }
}

/* =========================================================
   PWA INSTALL PROMPT
========================================================= */

let deferredInstallPrompt = null;

function vnIsStandalone()
{
    try
    {
        return window.matchMedia("(display-mode: standalone)").matches
            || window.matchMedia("(display-mode: fullscreen)").matches
            || window.navigator.standalone === true;
    }
    catch(e) { return false; }
}

function vnIsIos()
{
    const ua = navigator.userAgent || "";
    return /iphone|ipad|ipod/i.test(ua)
        || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

/* v59: the Settings "Install app" row is always shown. It installs in one tap when the browser allows it,
   otherwise it explains the browser's own steps; once installed it says so. */
function refreshInstallBtn()
{
    const btn = $("installAppBtn");

    if(!btn)
        return;

    btn.classList.remove("hidden");

    const installed = vnIsStandalone();

    const label = installed
        ? "App installed"
        : "Install app";

    btn.setAttribute("aria-label", label);

    const svg = btn.querySelector("svg");

    btn.textContent = "";

    if(svg)
        btn.appendChild(svg);

    btn.appendChild(document.createTextNode(" " + label));

    btn.disabled = false;

    btn.classList.toggle("is-installed", installed);
}

window.addEventListener(
    "beforeinstallprompt",
    (event) =>
    {
        event.preventDefault();

        deferredInstallPrompt = event;

        refreshInstallBtn();
    }
);

window.addEventListener(
    "appinstalled",
    () =>
    {
        deferredInstallPrompt = null;

        refreshInstallBtn();

        showToast(
            "VNmessenger installed."
        );
    }
);

$("installAppBtn")
?.addEventListener(
    "click",
    async () =>
    {
        if(vnIsStandalone())
        {
            showToast(
                "VNmessenger is already installed on this device."
            );

            return;
        }

        if(deferredInstallPrompt)
        {
            const promptEvent = deferredInstallPrompt;

            deferredInstallPrompt = null;

            try
            {
                promptEvent.prompt();

                await promptEvent.userChoice;
            }
            catch(e) {}

            refreshInstallBtn();

            return;
        }

        const steps = vnIsIos()
            ? "In Safari, tap the Share button, then choose \u201cAdd to Home Screen\u201d."
            : "Open your browser menu (\u22ee or \u2026) and choose \u201cInstall app\u201d or \u201cAdd to Home screen\u201d. If you don\u2019t see it, open VNmessenger in Chrome, Edge or Safari.";

        if(window.VNUI && VNUI.confirm)
            await VNUI.confirm({
                title:"Install VNmessenger",
                message:steps,
                confirmText:"Got it",
                cancelText:"Close"
            });
        else
            showToast(steps);
    }
);

refreshInstallBtn();

try
{
    window.matchMedia("(display-mode: standalone)")
        .addEventListener("change", refreshInstallBtn);
}
catch(e) {}


/* =========================================================
   HAPTIC FEEDBACK
========================================================= */

/* =========================================================
   LAZY IMAGE LOADING
========================================================= */

const lazyImageObserver =
    "IntersectionObserver" in window
        ? new IntersectionObserver(
            entries =>
            {
                for(const entry of entries)
                {
                    if(!entry.isIntersecting)
                        continue;

                    const img = entry.target;

                    if(img.dataset.src)
                    {
                        img.src = img.dataset.src;
                        img.removeAttribute("data-src");

                        // Once this image actually finishes downloading its
                        // real height can push the bubble (and everything
                        // below it) taller -- if the user was already
                        // sitting at the bottom, keep them pinned there
                        // instead of leaving a gap. See renderMessages().
                        const onLoaded =
                            () =>
                                stickToBottomIfNear($("messages"));

                        img.addEventListener("load",onLoaded,{ once:true });
                        img.addEventListener("error",onLoaded,{ once:true });
                    }

                    lazyImageObserver.unobserve(img);
                }
            },
            { rootMargin:"200px" }
        )
        : null;

function observeLazyImage(img)
{
    if(lazyImageObserver)
    {
        lazyImageObserver.observe(img);
    }
    else
    {
        // No IntersectionObserver support -- just load it directly.
        img.src = img.dataset.src;
    }
}


function vibrateTap(pattern = [15])
{
    try
    {
        if(navigator.vibrate)
            navigator.vibrate(pattern);
    }
    catch(error) {}
}


/* =========================================================
   WEB SHARE API
========================================================= */

async function shareContent(data)
{
    try
    {
        if(navigator.share)
        {
            await navigator.share(data);

            return true;
        }
    }
    catch(error)
    {
        // AbortError just means the user cancelled the share sheet.
        if(error?.name !== "AbortError")
            console.error(error);
    }

    return false;
}

async function shareApp()
{
    const shared =
        await shareContent(
            {
                title:"VNmessenger",
                text:"Chat with me on VNmessenger",
                url:location.origin + location.pathname
            }
        );

    if(!shared && !navigator.share)
        copyToClipboard(location.origin + location.pathname,"Link copied.");
}

$("shareAppBtn")
?.addEventListener(
    "click",
    () =>
    {
        vibrateTap();
        shareApp();
    }
);


/* =========================================================
   CLIPBOARD
========================================================= */

async function copyToClipboard(text,message = "Copied.")
{
    try
    {
        await navigator.clipboard.writeText(text);

        vibrateTap();

        showToast(message);
    }
    catch(error)
    {
        showToast("Couldn't copy — try selecting the text manually.");
    }
}


/* =========================================================
   SETTINGS EXPORT / IMPORT
========================================================= */

function getExportableSettingsKeys()
{
    return [
        THEME_KEY,
        MUTED_CHATS_KEY,
        MUTE_WHILE_OPEN_KEY,
        "vnm_sound_effects",
        "vnm-glass-base",
        "vnm-dark-hours",
        "vnm_chat_wallpaper_default",
        "vnm_wall_share",
        "vnm_wall_all",
        "vn_music_prefs",
        "vn_music_sort",
        "vn_music_lang"
    ];
}

function isExportableSettingKey(key)
{
    if(typeof key !== "string" || key.length > 120) return false;
    if(getExportableSettingsKeys().includes(key)) return true;
    return /^(?:vnm_chat_wallpaper|vnm_chat_theme)_[A-Za-z0-9_-]{1,80}$/.test(key);
}

function isSafeExportableSettingValue(key, value)
{
    if(typeof value !== "string" || value.length > 8192) return false;
    if(key === THEME_KEY) return ["dark", "light", "system", "glass", "schedule"].includes(value);
    if(key === "vnm-glass-base") return ["dark", "light"].includes(value);
    if(key === "vnm-dark-hours") return /^(?:[01]?\d|2[0-3])-(?:[01]?\d|2[0-3])$/.test(value);
    if([MUTE_WHILE_OPEN_KEY, "vnm_sound_effects", "vnm_wall_share", "vnm_wall_all"].includes(key)) return ["true", "false", "1", "0"].includes(value);
    if(key === MUTED_CHATS_KEY)
    {
        try
        {
            const list = JSON.parse(value);
            return Array.isArray(list) && list.length <= 500 && list.every(item => typeof item === "string" && item.length <= 100);
        }
        catch(error) { return false; }
    }
    if(key === "vnm_chat_wallpaper_default" || key.startsWith("vnm_chat_wallpaper_"))
    {
        const presets = ["None", "Blush", "Sunset", "Ocean", "Forest", "Lavender", "Midnight", "Doodle"];
        return presets.includes(value) || /^custom:https:\/\/[^\s]{1,2000}$/i.test(value) || /^https:\/\/[^\s]{1,2000}$/i.test(value);
    }
    if(key.startsWith("vnm_chat_theme_")) return value.length <= 2048;
    if(key === "vn_music_lang") return ["Telugu", "Hindi", "Tamil", "Kannada", "Malayalam", "English", "Punjabi", "Bengali", "Marathi"].includes(value);
    if(key === "vn_music_sort") return ["default", "az", "artist", "new", "long", "short"].includes(value);
    if(key === "vn_music_prefs")
    {
        try
        {
            const prefs = JSON.parse(value);
            if(!prefs || typeof prefs !== "object" || Array.isArray(prefs)) return false;
            const allowed = ["shuf", "rep", "rate", "vol", "bass", "auto", "eq"];
            if(Object.keys(prefs).some(k => !allowed.includes(k))) return false;
            if(prefs.shuf != null && typeof prefs.shuf !== "boolean") return false;
            if(prefs.auto != null && typeof prefs.auto !== "boolean") return false;
            if(prefs.rep != null && !["off", "all", "one"].includes(prefs.rep)) return false;
            if(prefs.rate != null && ![0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].includes(Number(prefs.rate))) return false;
            if(prefs.vol != null && (!Number.isFinite(Number(prefs.vol)) || Number(prefs.vol) < 0 || Number(prefs.vol) > 300)) return false;
            if(prefs.bass != null && (!Number.isFinite(Number(prefs.bass)) || Number(prefs.bass) < 0 || Number(prefs.bass) > 12)) return false;
            if(prefs.eq != null && !["flat", "bass", "vocal", "treble", "acoustic"].includes(prefs.eq)) return false;
            return true;
        }
        catch(error) { return false; }
    }
    return true;
}

$("exportSettingsBtn")
?.addEventListener(
    "click",
    () =>
    {
        const settings = {};
        for(let i = 0; i < localStorage.length; i++)
        {
            const key = localStorage.key(i);
            if(!isExportableSettingKey(key)) continue;
            const value = localStorage.getItem(key);
            if(value !== null && isSafeExportableSettingValue(key, value)) settings[key] = value;
        }

        const devicePreferences = window.VNX && typeof VNX.exportPrefsData === "function"
            ? VNX.exportPrefsData().preferences : null;
        const payload = {
            app: "vnmessenger",
            version: 2,
            exportedAt: new Date().toISOString(),
            settings,
            devicePreferences
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type:"application/json" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "vnmessenger-settings.json";
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 1500);
        showToast("Settings and device preferences exported.");
    }
);

$("importSettingsInput")
?.addEventListener(
    "change",
    async event =>
    {
        const file = event.target.files?.[0];
        event.target.value = "";
        if(!file) return;

        const snapshots = new Map();
        try
        {
            if(file.size > 1024 * 1024) throw new Error("file-too-large");
            const parsed = JSON.parse(await file.text());
            if(!parsed || typeof parsed !== "object" || Array.isArray(parsed) || (parsed.app && parsed.app !== "vnmessenger"))
                throw new Error("wrong-file");
            const settings = parsed.settings && typeof parsed.settings === "object" && !Array.isArray(parsed.settings)
                ? parsed.settings : parsed; // v1 exports were a plain key/value object.
            const accepted = [];
            for(const [key, value] of Object.entries(settings))
            {
                if(!isExportableSettingKey(key) || !isSafeExportableSettingValue(key, value)) continue;
                snapshots.set(key, localStorage.getItem(key));
                accepted.push([key, value]);
            }
            if(!accepted.length && !parsed.devicePreferences && !parsed.preferences) throw new Error("no-safe-settings");
            for(const [key, value] of accepted) localStorage.setItem(key, value);

            const devicePrefs = parsed.devicePreferences || parsed.preferences;
            if(devicePrefs)
            {
                if(!window.VNX || typeof VNX.importPrefsData !== "function") throw new Error("device-preferences-unavailable");
                const imported = VNX.importPrefsData({ app: "vnmessenger", version: 3, preferences: devicePrefs }, true);
                if(!imported) throw new Error("invalid-device-preferences");
            }
            showToast("Settings restored safely. Reloading…");
            setTimeout(() => location.reload(), 500);
        }
        catch(error)
        {
            snapshots.forEach((oldValue, key) =>
            {
                try { if(oldValue === null) localStorage.removeItem(key); else localStorage.setItem(key, oldValue); }
                catch(rollbackError) { console.warn("Could not fully roll back an imported setting", key, rollbackError); }
            });
            showToast("Settings import was rejected. Unsupported, malformed, or unsafe values were not applied.");
        }
    }
);

/* =========================================================
   SOUND EFFECTS ENGINE (Web Audio -- no audio files needed)
========================================================= */

let audioCtx = null;

function getAudioCtx()
{
    if(!audioCtx)
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();

    return audioCtx;
}

function soundEffectsEnabled()
{
    return localStorage.getItem("vnm_sound_effects") !== "false";
}

function playTone(frequency,durationMs,type = "sine",volume = 0.08)
{
    if(!soundEffectsEnabled())
        return;

    try
    {
        const ctx = getAudioCtx();

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = type;
        osc.frequency.value = frequency;

        gain.gain.value = volume;
        gain.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime + durationMs / 1000);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start();
        osc.stop(ctx.currentTime + durationMs / 1000);
    }
    catch(error) {}
}

function playSentSound()
{
    playTone(920,90);
}

function playReceivedSound()
{
    playTone(660,120);
}

function playRingSound()
{
    playTone(500,250,"triangle",0.1);
}

const soundEffectsToggle = $("soundEffectsToggle");

if(soundEffectsToggle)
{
    soundEffectsToggle.checked = soundEffectsEnabled();

    soundEffectsToggle.addEventListener(
        "change",
        () =>
            localStorage.setItem(
                "vnm_sound_effects",
                soundEffectsToggle.checked
            )
    );
}


/* =========================================================
   SCREEN WAKE LOCK
========================================================= */

let wakeLockSentinel = null;

async function acquireWakeLock()
{
    try
    {
        if("wakeLock" in navigator)
            wakeLockSentinel = await navigator.wakeLock.request("screen");
    }
    catch(error) {}
}

async function releaseWakeLock()
{
    try
    {
        await wakeLockSentinel?.release();
    }
    catch(error) {}

    wakeLockSentinel = null;
}

document.addEventListener(
    "visibilitychange",
    () =>
    {
        if(
            document.visibilityState === "visible" &&
            wakeLockSentinel === null &&
            callState.type &&
            callState.status === "active"
        )
            acquireWakeLock();
    }
);


/* =========================================================
   ORIENTATION LOCK (best-effort -- many browsers only allow
   this in fullscreen or installed-PWA contexts)
========================================================= */

async function lockOrientation()
{
    try
    {
        await screen.orientation?.lock?.("portrait");
    }
    catch(error) {}
}

function unlockOrientation()
{
    try
    {
        screen.orientation?.unlock?.();
    }
    catch(error) {}
}


/* =========================================================
   DYNAMIC THEME-COLOR
========================================================= */

var _vnThemeMetaFrame = 0;   // var, not let: applyTheme can call updateThemeColorMeta before this line has run
function updateThemeColorMeta()
{
    /* v100: runs once per frame, after the theme variables are applied. Reading getComputedStyle straight away forced a full-page style
       recalculation in the middle of start-up (about 100 ms on a mid-range phone). */
    if(_vnThemeMetaFrame)
        return;
    _vnThemeMetaFrame = requestAnimationFrame(() =>
    {
        _vnThemeMetaFrame = 0;
        const isDark =
            document.documentElement.getAttribute("data-theme") === "dark";

        const color =
            getComputedStyle(document.documentElement)
                .getPropertyValue("--primary")
                .trim() ||
            (isDark ? "#0f172a" : "#42a5f5");

        document.getElementById("themeColorMeta")?.setAttribute(
            "content",
            color
        );
    });
}


/* =========================================================
   UPDATE-AVAILABLE BANNER
========================================================= */

if("serviceWorker" in navigator)
{
    navigator.serviceWorker
        .register("/sw.js")
        .then(registration =>
        {
            registration.addEventListener(
                "updatefound",
                () =>
                {
                    const newWorker = registration.installing;

                    if(!newWorker)
                        return;

                    newWorker.addEventListener(
                        "statechange",
                        () =>
                        {
                            if(
                                newWorker.state === "installed" &&
                                navigator.serviceWorker.controller
                            )
                                showUpdateBanner(newWorker);
                        }
                    );
                }
            );
        })
        .catch(() => {});

    /* v110: a new version never reloads the app by itself. It takes over quietly and is used the next time the app is
       opened, or straight away when the person taps "Refresh" on the update banner. */
}

function showUpdateBanner(newWorker)
{
    if($("updateBanner"))
        return;

    const banner = document.createElement("div");
    banner.id = "updateBanner";
    banner.className = "floating-banner";

    banner.innerHTML =
        `<span>New version available — tap to refresh</span>
         <button type="button">Refresh</button>`;

    banner.querySelector("button").onclick =
        () =>
        {
            banner.remove();

            try { if(newWorker) newWorker.postMessage({ type:"SKIP_WAITING" }); } catch(_) {}

            setTimeout(() => { try { location.reload(); } catch(_) {} },newWorker ? 400 : 0);
        };

    document.body.appendChild(banner);
}


/* =========================================================
   NETWORK STATUS BANNER
========================================================= */

function updateNetworkStatusBanner()
{
    let banner = $("networkStatusBanner");

    if(navigator.onLine)
    {
        banner?.remove();

        return;
    }

    if(banner)
        return;

    banner = document.createElement("div");
    banner.id = "networkStatusBanner";
    banner.className = "floating-banner offline";
    banner.textContent = "No internet connection";

    document.body.appendChild(banner);
}

window.addEventListener("online",updateNetworkStatusBanner);
window.addEventListener("offline",updateNetworkStatusBanner);


async function registerServiceWorker()
{
    if(!pushSupported())
        return null;

    try
    {
        return await navigator.serviceWorker.register(
            "/sw.js",
            { scope: "/" }
        );
    }
    catch(error)
    {
        console.error("Service worker registration failed:", error);
        return null;
    }
}

/* Tell the service worker which user it's subscribing on behalf
   of, so it can keep the DB row alive on its own (e.g. from the
   pushsubscriptionchange event) even when no tab is open. */
async function sendToServiceWorker(message)
{
    if(!("serviceWorker" in navigator))
        return;

    try
    {
        const registration = await navigator.serviceWorker.ready;
        registration.active?.postMessage(message);
    }
    catch(error)
    {
        console.error("Failed to message service worker:", error);
    }
}

/* Self-healing check: re-verify (and if needed, recreate) the push
   subscription whenever the app comes back to the foreground. A
   subscription can be silently dropped by the browser without ever
   firing an event on the page, so relying only on page-load is not
   reliable enough. */
async function ensurePushSubscriptionHealthy()
{
    if(!currentProfile)
        return;

    if(!browserNotificationsSupported() || Notification.permission !== "granted")
        return;

    /* A server-side HTTP 403 from the push provider means this endpoint was
       minted under a different VAPID key. The dispatcher removes that stale
       row. Detect the missing row and renew the browser subscription itself;
       merely upserting the old endpoint would recreate the same failure. */
    if(pushSupported())
    {
        try
        {
            const registration = await registerServiceWorker();
            const existing = registration && await registration.pushManager.getSubscription();
            if(existing)
            {
                const { data, error } = await supabaseClient
                    .from("push_subscriptions")
                    .select("endpoint")
                    .eq("user_id",currentProfile.id)
                    .eq("endpoint",existing.endpoint)
                    .maybeSingle();

                if(!error && !data)
                {
                    try { await existing.unsubscribe(); } catch(error) {}
                    localStorage.removeItem(VAPID_KEY_USED_STORAGE);
                }
            }
        }
        catch(error)
        {
            /* Treat a failed health lookup as transient: don't churn a valid
               browser subscription just because the network is flaky. */
        }
    }

    await sendToServiceWorker({ type:"SET_USER_ID", userId:currentProfile.id });
    await subscribeToPushNotifications();
}

document.addEventListener("visibilitychange", () =>
{
    if(document.visibilityState === "visible")
        ensurePushSubscriptionHealthy();
});

window.addEventListener("focus", ensurePushSubscriptionHealthy);

/*
 * Previously the push subscription was only re-verified on focus/
 * visibilitychange, so a session left open and foregrounded for a
 * long stretch (a desktop tab never backgrounded) could sit on a
 * subscription that silently died without ever re-checking it. A
 * periodic sweep closes that gap without waiting for a focus event
 * that might not come for hours.
 */
setInterval(
    ensurePushSubscriptionHealthy,
    6 * 60 * 60 * 1000
);

function urlBase64ToUint8Array(base64String)
{
    const padding =
        "=".repeat((4 - base64String.length % 4) % 4);

    const base64 =
        (base64String + padding)
            .replace(/-/g, "+")
            .replace(/_/g, "/");

    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);

    for(let i = 0; i < rawData.length; i++)
        outputArray[i] = rawData.charCodeAt(i);

    return outputArray;
}

async function savePushSubscription(subscription)
{
    if(!currentProfile || !subscription)
        return false;

    const json = subscription.toJSON();

    const { error } =
        await supabaseClient
            .from("push_subscriptions")
            .upsert(
                {
                    user_id: currentProfile.id,
                    endpoint: json.endpoint,
                    p256dh: json.keys?.p256dh,
                    auth: json.keys?.auth
                },
                { onConflict: "endpoint" }
            );

    if(error)
    {
        console.error("Failed to save push subscription:", error);
        throw error;
    }

    return true;
}

const VAPID_KEY_USED_STORAGE = "vnm_vapid_key_used";

async function subscribeToPushNotifications()
{
    if(!pushSupported())
        return;

    if(Notification.permission !== "granted")
        return;

    if(
        !VAPID_PUBLIC_KEY ||
        VAPID_PUBLIC_KEY.startsWith("REPLACE_")
    )
    {
        console.warn(
            "VAPID_PUBLIC_KEY is not configured; skipping push subscription."
        );
        return;
    }

    try
    {
        const registration =
            await registerServiceWorker();

        if(!registration)
            return;

        let subscription =
            await registration.pushManager.getSubscription();

        /*
         * A PushManager subscription doesn't reliably expose which
         * applicationServerKey it was created with across browsers,
         * so track it ourselves. If the VAPID key has been rotated
         * (e.g. after fixing a key-mismatch bug) since this device
         * last subscribed, the existing subscription is now
         * permanently invalid against the new key on the server --
         * every push to it will keep failing with a silent 403
         * forever unless we unsubscribe and get a fresh one.
         */
        const keyChanged =
            localStorage.getItem(VAPID_KEY_USED_STORAGE) !== VAPID_PUBLIC_KEY;

        if(subscription && keyChanged)
        {
            const staleEndpoint = subscription.endpoint;

            try
            {
                await subscription.unsubscribe();
            }
            catch(error) {}

            try
            {
                await supabaseClient
                    .from("push_subscriptions")
                    .delete()
                    .eq("endpoint",staleEndpoint);
            }
            catch(error) {}

            subscription = null;
        }

        if(!subscription)
        {
            subscription =
                await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey:
                        urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
                });
        }

        await savePushSubscription(subscription);

        localStorage.setItem(
            VAPID_KEY_USED_STORAGE,
            VAPID_PUBLIC_KEY
        );

        if(currentProfile)
        {
            await sendToServiceWorker({
                type:"SET_USER_ID",
                userId:currentProfile.id
            });
        }
    }
    catch(error)
    {
        console.error("Push subscription failed:", error);
    }
}

async function removePushSubscription()
{
    if(!pushSupported())
        return;

    try
    {
        const registration =
            await navigator.serviceWorker.getRegistration();

        const subscription =
            await registration?.pushManager.getSubscription();

        if(!subscription)
            return;

        const endpoint = subscription.endpoint;

        await subscription.unsubscribe();

        await supabaseClient
            .from("push_subscriptions")
            .delete()
            .eq("endpoint", endpoint);
    }
    catch(error)
    {
        console.error("Failed to remove push subscription:", error);
    }
}

/* Together invites are stored as a marker + JSON in the message
   content; show a friendly line wherever raw text is previewed. */
function vnPrettyContent(text)
{
    if(typeof text === "string" && text.startsWith("[vn-apology]"))
        return "💌 Sorry note";

    if(typeof text === "string" && text.startsWith("[vn-wall]"))
        return "🎨 Changed the chat wallpaper";

    if(typeof text === "string" && text.startsWith("[vn-game]"))
    {
        try
        {
            const j = JSON.parse(text.slice(9));
            const names = { lud: "Ludo", snl: "Snakes & Ladders", c4: "Drop Four", utt: "Ultimate Tic-Tac-Toe", chk: "Checkers", rev: "Reversi", chs: "Chess", flp: "Flip Duel", ddu: "Dice Duel", stk: "Stick Duel", gmk: "Gomoku", mnc: "Mancala", dbl: "Dots and Boxes", ttt: "Tic-Tac-Toe", rps: "Rock Paper Scissors", hex: "Hex", tmm: "Three Men’s Morris", nmm: "Nine Men’s Morris", bsh: "Battleship", qkd: "Quick Draw", wrd: "Word Duel" };

            return "🎮 Game invite · " + (names[j.g] || "VN Colosseum");
        }
        catch(error) {}

        return "🎮 Game invite";
    }

    if(typeof text === "string" && text.startsWith("[vn-poll]"))
    {
        try
        {
            const j = JSON.parse(text.slice(9));

            return "📊 Poll · " + String(j.q || "").slice(0, 60);
        }
        catch(error) {}

        return "📊 Poll";
    }

    if(typeof text === "string" && text.startsWith("[vn-song]"))
    {
        try
        {
            const j = JSON.parse(text.slice(9));

            return "🎵 " + (j.n ? String(j.n).slice(0, 40) + " · " : "") + (j.t || "Song");
        }
        catch(error) {}

        return "🎵 Shared a song";
    }

    if(typeof text === "string" && text.startsWith("[vn-together]"))
    {
        try
        {
            const j = JSON.parse(text.slice(13));

            return (
                j.k === "listen" ? "🎧 Listen together request"
                : j.k === "watch" ? "🎬 Watch together request"
                : "🖥️ Screen share request"
            );
        }
        catch(error) {}

        return "Together request";
    }

    const callLog = parseCallLog(text);

    if(callLog)
        return (callLog.t === "video" ? "📹 " : "📞 ") + callLogLabel(callLog,false);

    return text;
}

function messageNotificationBody(message)
{
    const text = String(vnPrettyContent(message?.content) || "").trim();

    if(text)
        return text.length > 140
            ? text.slice(0, 137) + "..."
            : text;

    if(message?.message_type === "image")
        return "📷 Sent an image";

    if(message?.message_type === "file")
        return "📎 Sent a file";

    return "You received a new message.";
}

async function getNotificationSenderName(message)
{
    if(
        currentConversation &&
        currentConversation.id === message.conversation_id &&
        currentOtherUser
    )
    {
        return currentOtherUser.display_name ||
            currentOtherUser.username ||
            "New message";
    }

    try
    {
        const { data:members } =
            await supabaseClient
                .from("conversation_members")
                .select("user_id")
                .eq("conversation_id", message.conversation_id);

        const senderId =
            members?.find(
                member => member.user_id !== currentProfile?.id
            )?.user_id || message.sender_id;

        if(!senderId)
            return "New message";

        const { data:user } =
            await supabaseClient
                .from("profiles")
                .select("display_name,username")
                .eq("id", senderId)
                .maybeSingle();

        return user?.display_name ||
            user?.username ||
            "New message";
    }
    catch(error)
    {
        console.error("Notification sender lookup failed:", error);
        return "New message";
    }
}

async function notifyIncomingMessage(message)
{
    if(!message || !currentProfile)
        return;

    if(message.sender_id === currentProfile.id)
        return;

    if(notifiedMessageIds.has(message.id))
        return;

    notifiedMessageIds.add(message.id);

    if(notifiedMessageIds.size > 300)
    {
        const first = notifiedMessageIds.values().next().value;
        notifiedMessageIds.delete(first);
    }

    if(isConversationMuted(message.conversation_id))
        return;

    /* v80 F5: quiet hours silence in-app alerts (the message itself still arrives) */
    try { if(window.VN80 && window.VN80.quiet()) return; } catch(_) {}

    /* Only missed calls deserve a notification; finished/declined ones don't. */
    {
        const callLog = parseCallLog(message.content);

        if(callLog && callLog.o !== "missed" && callLog.o !== "busy")
            return;

        /* v135: Settings > Notifications > "Missed call alerts" */
        if(callLog && window.VNX && VNX.get("x_notifMissedCalls") === false)
            return;
    }

    const canNotifyOS =
        browserNotificationsSupported() &&
        Notification.permission === "granted";

    if(
        !canNotifyOS &&
        document.visibilityState !== "visible"
    )
        return;

    /* Do not interrupt the user when they are actively reading
       the same conversation in the foreground. */
    if(
        document.visibilityState === "visible" &&
        currentConversation?.id === message.conversation_id
    )
        return;

    /* v140: quiet hours silence in-app alerts */
    try { if(window.VNQuiet && window.VNQuiet.active(message)) return; } catch(_) {}

    let senderName =
        await getNotificationSenderName(message);

    let body =
        messageNotificationBody(message);

    /* v80 F17: optional privacy for shared phones */
    try { if(window.VN80) { const r = window.VN80.redact(senderName, body); senderName = r.title; body = r.body; } } catch(_) {}

    /* v135: Settings > Notifications - shorter text */
    try { if(window.VNX && VNX.get("x_notifBody") === "short" && body && body.length > 40) body = body.slice(0, 40).trim() + "…"; } catch(_) {}

    /* In-app banner: always shown when the app is visible but the
       user is somewhere else (another chat or tab). It needs no
       permission, so it still works if notifications are blocked. */
    if(
        document.visibilityState === "visible" &&
        typeof window.vnShowBanner === "function"
    )
    {
        if(window.VNX && VNX.get("x_notifBanner") === false)
            return;

        window.vnShowBanner(
            {
                title:senderName,
                body,
                conversationId:message.conversation_id
            }
        );

        return;
    }

    if(typeof window.vnTitleBadge === "function" && !(window.VNX && VNX.get("x_notifTitleBadge") === false))
        window.vnTitleBadge();

    /* App is hidden/backgrounded: use the service worker to show it.
       `new Notification()` throws on Android Chrome and is ignored by
       installed iOS PWAs, so the registration path comes first. */
    try
    {
        const registration =
            "serviceWorker" in navigator
                ? await navigator.serviceWorker.getRegistration()
                : null;

        if(registration?.showNotification)
        {
            /* The server push for this same message may already be on screen:
               do not replace it (and buzz again) with an identical alert. */
            try
            {
                const shown =
                    await registration.getNotifications(
                        { tag:`vnmessenger-${message.conversation_id}` }
                    );

                if(shown.some(n => n.data?.message_id === message.id))
                    return;
            }
            catch(error) {}

            await registration.showNotification(
                senderName,
                {
                    body,
                    icon:"/icons/icon-192.png",
                    badge:"/icons/badge-72.png",
                    tag:(window.VNX && VNX.get("x_notifGroup") === false) ? `vnmessenger-${message.id}` : `vnmessenger-${message.conversation_id}`,
                    renotify:!(window.VNX && VNX.get("x_notifRenotify") === false),
                    silent:!!(window.VNX && VNX.get("x_notifSilent")),
                    vibrate:(window.VNX && VNX.get("x_notifVibrate") === false) ? [] : [120, 60, 120],
                    timestamp:Date.now(),
                    data:
                    {
                        conversation_id:message.conversation_id,
                        message_id:message.id,
                        url:`/?c=${message.conversation_id}`
                    }
                }
            );

            return;
        }
    }
    catch(error)
    {
        console.warn("SW notification failed, falling back:",error);
    }

    try
    {
        const notification =
            new Notification(senderName, {
                body,
                tag:`vnmessenger-${message.conversation_id}`,
                renotify:true
            });

        notification.onclick =
            () =>
            {
                window.focus();

                notification.close();

                openConversation(message.conversation_id);
            };
    }
    catch(error)
    {
        console.error("Browser notification error:",error);
    }
}


$("enableNotificationsBtn")?.addEventListener(
    "click",
    requestBrowserNotificationPermission
);

function escapeHTML(value)
{
    if(value === null || value === undefined)
        return "";

    return String(value)
        .replace(/&/g,"&amp;")
        .replace(/</g,"&lt;")
        .replace(/>/g,"&gt;")
        .replace(/"/g,"&quot;")
        .replace(/'/g,"&#039;");
}


function initials(name)
{
    const value =
        String(name || "V").trim();

    if(!value)
        return "V";

    return value
        .split(/\s+/)
        .slice(0,2)
        .map(x => x[0])
        .join("")
        .toUpperCase();
}


function formatTime(date)
{
    if(!date)
        return "";

    const d = new Date(date);

    return d.toLocaleTimeString(
        [],
        {
            hour:"2-digit",
            minute:"2-digit"
        }
    );
}


function formatDateTime(date)
{
    if(!date)
        return "";

    return new Date(date)
        .toLocaleString();
}


/* =========================================================
   LOCAL SESSION
========================================================= */

function saveSession()
{
    if(!currentProfile)
        return;

    localStorage.setItem(
        "vnmessenger_session",
        currentProfile.id
    );

    cacheProfile(currentProfile);
}


/* Remember a copy of the profile WITHOUT the password hash so the next
   launch can show the app immediately instead of waiting for the network. */
function cacheProfile(profile)
{
    try
    {
        const copy = Object.assign({}, profile);

        delete copy.password_hash;

        localStorage.setItem(
            "vnmessenger_profile_cache",
            JSON.stringify(copy)
        );
    }
    catch(e) {}
}


function readCachedProfile(id)
{
    try
    {
        const copy =
            JSON.parse(
                localStorage.getItem("vnmessenger_profile_cache") || "null"
            );

        return copy && copy.id === id ? copy : null;
    }
    catch(e)
    {
        return null;
    }
}


function clearSession()
{
    try
    {
        Promise.resolve(
            supabaseClient.auth.signOut({ scope:"local" })
        ).catch(() => {});
    }
    catch(e) {}

    vnAccessToken = null;

    localStorage.removeItem(
        "vnmessenger_session"
    );

    try { localStorage.removeItem("vnmessenger_profile_cache"); } catch(e) {}

    /* v59: index.html adds html.vn-has-session at load when a session exists, and CSS hides #authScreen while it is set.
       Logging out never removed it, so the login page stayed hidden and only the app logo/blank screen showed. */
    try { document.documentElement.classList.remove("vn-has-session"); } catch(e) {}
}


/* Turn raw sign-in failures into a clear message without leaking
   server details. Messages we throw ourselves (validation, wrong
   password, name taken) pass through; everything else is classified. */
const AUTH_OWN_MESSAGES =
[
    "Username already exists.",
    "Invalid username or password."
];

function friendlyAuthError(error)
{
    const msg = String((error && error.message) || "");

    if(AUTH_OWN_MESSAGES.includes(msg))
        return msg;

    /* Messages written by the sign-in server (wrong password, name taken,
       too many attempts, ...) are already user-facing. */
    if(error && error.serverMessage)
        return error.serverMessage;

    if(
        navigator.onLine === false ||
        error instanceof TypeError ||
        /failed to fetch|networkerror|load failed|network request/i.test(msg)
    )
        return "Can't reach VNmessenger. Check your connection and try again.";

    const status = Number(error && (error.status || error.code));

    if(status === 405 || status >= 500 || /^PGRST|^5/.test(String(error && error.code || "")))
        return "Sign-in is temporarily unavailable. Please try again in a moment.";

    if(error && (error.code === "23505" || /duplicate key/i.test(msg)))
        return "Username already exists.";

    return "Couldn't complete that. Please try again.";
}


/* =========================================================
   SERVER-SIDE LOGIN (Supabase Auth, via the vn-auth-username function)
   The password is checked on the server; the browser never reads a
   password hash. The function returns a Supabase Auth session.
========================================================= */

async function callAuthFunction(body)
{
    const response =
        await fetch(
            `${SUPABASE_URL}/functions/v1/vn-auth-username`,
            {
                method:"POST",
                headers:
                {
                    "Content-Type":"application/json",
                    "apikey":SUPABASE_ANON_KEY,
                    "Authorization":`Bearer ${SUPABASE_ANON_KEY}`
                },
                body:JSON.stringify(body)
            }
        );

    let json = {};

    try { json = await response.json(); } catch(e) {}

    if(!response.ok)
    {
        const error =
            new Error(
                json.error || "Couldn't complete that. Please try again."
            );

        error.status = response.status;

        if(response.status < 500 && json.error)
            error.serverMessage = json.error;

        throw error;
    }

    return json;
}


async function loadMyProfile()
{
    const { data,error } =
        await supabaseClient.rpc("vn_my_profile");

    if(error)
        throw error;

    return Array.isArray(data)
        ? (data[0] || null)
        : (data || null);
}


/* v63: finish a sign-in that was done by another path (passkey). Same steps as the password form:
   store the Auth session, load the profile, enter the app. */
async function completeSignInWithSession(result)
{
    if(!result || !result.session)
        throw new Error("Couldn't complete that. Please try again.");

    const { error } =
        await supabaseClient.auth.setSession(
            {
                access_token:result.session.access_token,
                refresh_token:result.session.refresh_token
            }
        );

    if(error)
        throw error;

    vnAccessToken = result.session.access_token;

    const profile = await loadMyProfile();

    if(!profile)
        throw new Error("Sign-in is temporarily unavailable. Please try again.");

    try { if(window.VN && VN.noteUser) await VN.noteUser(profile.id); } catch(_) {}   /* plan75 X2: a different person on this phone starts clean */

    currentProfile = profile;
    currentUser = { id:profile.id };

    saveSession();

    await enterApp();

    showToast("Welcome back!");
}
window.VNCompleteSignIn = completeSignInWithSession;


/* Sign in (or sign up) through the server, store the session, and return
   the signed-in profile row. */
async function authenticateWithServer(body)
{
    const result = await callAuthFunction(body);

    /* v63: legacy accounts are asked (never forced) to set a new password; kept in memory only, cleared after use */
    window.__vnLegacyPw = (result && result.needs_password_update && body && body.action !== "signup")
        ? { u:body.username, p:body.password } : null;

    if(!result.session)
        throw new Error("Couldn't complete that. Please try again.");

    const { error } =
        await supabaseClient.auth.setSession(
            {
                access_token:result.session.access_token,
                refresh_token:result.session.refresh_token
            }
        );

    if(error)
        throw error;

    vnAccessToken = result.session.access_token;

    const profile = await loadMyProfile();

    if(!profile)
        throw new Error("Sign-in is temporarily unavailable. Please try again.");

    return profile;
}


/* =========================================================
   AUTH MODE
========================================================= */

function setAuthMode(mode)
{
    authMode = mode;

    $("loginTab")
        .classList.toggle(
            "active",
            mode === "login"
        );

    $("signupTab")
        .classList.toggle(
            "active",
            mode === "signup"
        );

    $("signupExtra")
        .classList.toggle(
            "hidden",
            mode !== "signup"
        );

    $("authButton").textContent =
        mode === "login"
            ? "Login"
            : "Create account";

    $("authMessage").textContent = "";
}


$("loginTab")
    .addEventListener(
        "click",
        () => setAuthMode("login")
    );


$("signupTab")
    .addEventListener(
        "click",
        () => setAuthMode("signup")
    );


/* =========================================================
   AUTH
========================================================= */

$("authForm")
.addEventListener(
    "submit",
    async event =>
    {
        event.preventDefault();

        const username =
            $("authUsername")
                .value
                .trim();

        const password =
            $("authPassword")
                .value;

        const displayName =
            $("signupDisplayName")
                .value
                .trim();

        if(!/^[A-Za-z0-9_.-]{3,30}$/
            .test(username))
        {
            $("authMessage").textContent =
                "Username must contain 3-30 letters, numbers, _, . or -.";

            return;
        }

        if(password.length < 6)
        {
            $("authMessage").textContent =
                "Password must contain at least 6 characters.";

            return;
        }

        if(navigator.onLine === false)
        {
            $("authMessage").textContent =
                "You're offline. Connect to the internet and try again.";

            return;
        }

        $("authButton").disabled = true;

        $("authMessage").textContent =
            "Please wait...";

        try
        {
            const data =
                await authenticateWithServer(
                    authMode === "signup"
                        ? {
                            action:"signup",
                            username,
                            password,
                            display_name:displayName
                        }
                        : {
                            action:"login",
                            username,
                            password
                        }
                );

            currentProfile = data;

            currentUser =
            {
                id:data.id
            };

            saveSession();

            await enterApp();

            try { if(window.VN63) window.VN63.afterLogin(); } catch(e) {}

            showToast(
                authMode === "signup"
                    ? "Account created successfully"
                    : "Welcome back!"
            );

        }
        catch(error)
        {
            console.error(error);

            $("authMessage").textContent =
                friendlyAuthError(error);
        }
        finally
        {
            $("authButton").disabled = false;
        }
    }
);


/* =========================================================
   AUTO LOGIN
========================================================= */

/* v81: true when this device holds both a cached profile for `id` and a Supabase session (the library keeps it in
   localStorage as sb-<ref>-auth-token). Returns the cached profile, or null. window.__vnNoCacheOpen switches it off. */
function vnCanOpenFromCache(id)
{
    try
    {
        if(window.__vnNoCacheOpen)
            return null;

        const cached = readCachedProfile(id);

        if(!cached)
            return null;

        for(let i = 0; i < localStorage.length; i++)
        {
            const k = localStorage.key(i);

            if(k && /^sb-.+-auth-token$/.test(k) && localStorage.getItem(k))
                return cached;
        }
    }
    catch(e) {}

    return null;
}

/* v113: a profile reply that comes back empty is not proof the account is gone (a token refresh in flight, a brief server
   hiccup or a lagging replica all return nothing once). Ask again (after 4 s, then 12 s) and only sign out and reload when
   every answer is empty. An error or an answer keeps the person in the app. */
async function vnProfileReallyMissing()
{
    for(const wait of [4000,12000])
    {
        await new Promise(r => setTimeout(r,wait));

        if(!navigator.onLine)
            return false;

        try
        {
            if(await loadMyProfile())
                return false;
        }
        catch(e)
        {
            return false;
        }
    }

    return true;
}

/* v81: confirms the session after the app is already open. A network failure keeps the person in the app and tries
   again (when the phone comes back online, then after 8 s, 30 s and 90 s); only a definite "no valid session" signs out. */
function vnVerifySessionInBackground(id)
{
    let tries = 0, waiting = false;

    const retryLater = () =>
    {
        if(waiting || tries >= 4)
            return;

        waiting = true;

        const go = () => { if(!waiting) return; waiting = false; window.removeEventListener("online",go); run(); };

        window.addEventListener("online",go,{ once:true });

        setTimeout(go,[8000,30000,90000,180000][tries] || 180000);
    };

    const run = async () =>
    {
        tries++;

        let result = null, failure = null;

        try { result = await supabaseClient.auth.getSession(); }
        catch(e) { failure = e; }

        if(result && result.error) failure = result.error;

        const session = result && result.data ? result.data.session : null;

        if(session)
        {
            vnAccessToken = session.access_token;

            loadMyProfile()
                .then(async data =>
                {
                    if(!data)
                    {
                        if(!(await vnProfileReallyMissing()))
                            return;

                        clearSession();

                        location.reload();

                        return;
                    }

                    currentProfile = data;

                    cacheProfile(data);

                    try { updateProfileUI(); } catch(e) {}
                })
                .catch(e => console.warn("Profile refresh failed:",e));

            return;
        }

        if(failure && (!navigator.onLine || /fetch|network|timeout/i.test(String(failure.message || failure.name || ""))))
        {
            retryLater();

            return;
        }

        clearSession();

        location.reload();
    };

    run();
}

async function restoreSession()
{
    const id =
        localStorage.getItem(
            "vnmessenger_session"
        );

    if(!id)
        return false;

    /* v81: open from the device first. With a cached profile and a stored Supabase session the app opens at once from
       the cached chat list; the token check (which needs the network when the access token has expired) runs in the
       background, so a weak connection no longer holds the splash or the "Reconnecting" card in front of the app. */
    const early = vnCanOpenFromCache(id);

    if(early)
    {
        currentProfile = early;

        currentUser = { id:early.id };

        enterApp().catch(e => console.error("enterApp failed:",e));

        vnVerifySessionInBackground(id);

        return true;
    }

    /* The stored Supabase Auth session is what proves who this is. Without
       it (cleared storage, signed out elsewhere) the person logs in again. */
    let session = null, getSessionError = null;

    try
    {
        const result =
            await supabaseClient.auth.getSession();

        if(result && result.error) getSessionError = result.error;

        session =
            result && result.data
                ? result.data.session
                : null;
    }
    catch(e) { getSessionError = e; }

    /* plan75 S2: a network failure while refreshing is NOT "signed out" */
    if(!session && getSessionError && (!navigator.onLine || /fetch|network|timeout/i.test(String(getSessionError.message || getSessionError.name || ""))))
        return "pending";

    if(!session)
    {
        clearSession();

        return false;
    }

    vnAccessToken = session.access_token;

    /* Fast path: open straight into the app from the cached profile and
       confirm it with the server in the background. */
    const cached = readCachedProfile(id);

    if(cached)
    {
        currentProfile = cached;

        currentUser = { id:cached.id };

        loadMyProfile()
            .then(async data =>
            {
                if(!data)
                {
                    if(!(await vnProfileReallyMissing()))
                        return;

                    clearSession();

                    location.reload();

                    return;
                }

                currentProfile = data;

                cacheProfile(data);

                try { updateProfileUI(); } catch(e) {}
            })
            .catch(e => console.warn("Profile refresh failed:",e));

        enterApp().catch(e => console.error("enterApp failed:",e));

        return true;
    }

    try
    {
        const timeout =
            new Promise(
                (_,reject) =>
                    setTimeout(
                        () => reject(new Error("restoreSession timed out")),
                        (window.__vnProfileTimeout || 10000)
                    )
            );

        const data =
            await Promise.race(
                [
                    loadMyProfile(),
                    timeout
                ]
            );

        if(!data)
        {
            clearSession();

            return false;
        }

        currentProfile = data;

        cacheProfile(data);

        saveSession();

        currentUser =
        {
            id:data.id
        };

        await enterApp();

        return true;
    }
    catch(error)
    {
        console.error(error);

        /* plan75 S2: a valid session but no profile yet (slow or failed request): keep the session, reconnect */
        return "pending";
    }
}

function vnReconnectCard()
{
    let c = document.getElementById("vnReconnect");

    if(!c)
    {
        c = document.createElement("div");
        c.id = "vnReconnect";
        c.setAttribute("role","status");
        c.setAttribute("aria-live","polite");
        c.style.cssText = "position:fixed;inset:0;z-index:var(--z-sheet-top,99998);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;background:var(--background,#0f1115);color:var(--text-primary,#fff);font:16px/1.4 system-ui,sans-serif";
        document.body.appendChild(c);
    }

    return c;
}

/* Never shows the login form to someone whose session is still valid: retry after 3, 6 and 12 s, then offer a Retry button. */
async function reconnectUntilReady()
{
    const card = vnReconnectCard();
    const delays = window.__vnRetryDelays || [3000,6000,12000];

    const paint = (text,onRetry) =>
    {
        card.textContent = "";

        const p = document.createElement("p");
        p.textContent = text;
        card.appendChild(p);

        if(onRetry)
        {
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = "Retry";
            b.style.cssText = "min-height:44px;padding:0 22px;border-radius:12px;border:1px solid #888;background:transparent;color:inherit;font:inherit;font-weight:600";
            b.addEventListener("click",onRetry);
            card.appendChild(b);
        }
    };

    for(;;)
    {
        paint("Reconnecting\u2026");

        for(const d of delays)
        {
            await new Promise(r => setTimeout(r,d));

            const r = await restoreSession();

            if(r !== "pending")
            {
                card.remove();

                return r;
            }
        }

        await new Promise(res => paint("Can\u2019t reach VNmessenger right now. Check your connection.",res));
    }
}


/* =========================================================
   ENTER APP
========================================================= */

async function enterApp()
{
    $("authScreen")
        .classList.add("hidden");

    try { document.dispatchEvent(new Event("vn:signed-in")); } catch(_) {}   /* v97: settings sync (re)starts for this account */

    $("app")
        .classList.remove("hidden");

    updateProfileUI();
    updateNotificationUI();

    /*
     * Give the whole "get everything ready" sequence a hard time
     * limit. Without this, a single slow/hanging network call here
     * (very possible on a just-opened Android app, where the radio
     * may still be waking up) left the app stuck behind a blank
     * screen indefinitely, since every step below was previously
     * awaited in strict sequence with no ceiling. Each individual
     * step still logs its own error and does not block the others.
     */
    async function withTimeout(promise,ms,label)
    {
        let timeoutId;

        const timeout =
            new Promise(
                resolve =>
                {
                    timeoutId =
                        setTimeout(
                            () =>
                            {
                                console.error(`${label} timed out after ${ms}ms`);
                                resolve();
                            },
                            ms
                        );
                }
            );

        try
        {
            await Promise.race([promise.catch(e => console.error(`${label} failed:`,e)),timeout]);
        }
        finally
        {
            clearTimeout(timeoutId);
        }
    }

    /* The chat list is what the person is waiting for, so these three
       independent requests run together instead of one after another. */
    await Promise.all(
        [
            withTimeout(loadConversations(),8000,"loadConversations"),
            withTimeout(loadContacts(),8000,"loadContacts"),
            withTimeout(setOnline(true),6000,"setOnline")
        ]
    );

    startPresenceHeartbeat();

    /* Warm the message cache for the most recent chats while the
       user is still looking at the list. */
    (window.requestIdleCallback || (fn => setTimeout(fn,300)))(
        () => preloadRecentChats(8)
    );

    setupGlobalRealtime();

    setupCallSignaling();

    /* A system-notification tap may cold-start the PWA with ?call=<id>.
       Restore only after auth/profile bootstrap has completed. */
    const launchParams = new URLSearchParams(location.search);
    const requestedCallId = launchParams.get("call");
    if(requestedCallId)
        setTimeout(() => {
            if(launchParams.get("decline") === "1")
                declineCallById(requestedCallId);
            else
                restoreIncomingCallById(requestedCallId);
        }, 300);

    startBackupScheduler();

    /* Push health check is housekeeping: do it when the phone is idle. */
    (window.requestIdleCallback || (fn => setTimeout(fn,1200)))(
        () => withTimeout(ensurePushSubscriptionHealthy(),8000,"ensurePushSubscriptionHealthy")
    );

    syncMutedChatsToServiceWorker();

    syncMuteWhileOpenToServiceWorker();

    handleShortcutLaunch();

    await handleShareTargetLaunch();
}


/* =========================================================
   ONLINE STATUS
========================================================= */

/*
 * Presence ordering guard, shared by setOnline() and markOfflineNow().
 *
 * Minimizing and immediately reopening (or the reverse) can start a
 * second presence write before the first one's response has come
 * back. Whichever response happens to arrive LAST would normally win,
 * regardless of which one is actually newer -- e.g. a slow
 * setOnline(true) that was already in flight when the app got
 * minimized could complete after markOfflineNow()'s write and leave
 * the account stuck showing online despite being backgrounded right
 * now (exactly the unreliable-online-status symptom this is fixing).
 *
 * latestIntendedOnlineStatus is updated synchronously the moment each
 * write is REQUESTED, before anything async happens. When a write's
 * response comes back, if that variable no longer matches what this
 * particular write sent, something newer was requested while it was
 * in flight -- so instead of trusting the read-a table might do next,
 * it immediately re-applies the truly-latest intended value. Cheap
 * (one extra write only in the rare case they actually overlap) and
 * doesn't depend on server clocks or request cancellation.
 */
let latestIntendedOnlineStatus = null;

let presenceInFlight = false;
let presenceFailStreak = 0;
let presenceBlockedUntil = 0;

async function writePresence(status)
{
    if(!currentProfile)
        return;

    latestIntendedOnlineStatus = status;

    /* VN v11 -- stop the "Presence write failed: Failed to fetch" storm:
       - offline: nothing can be sent; the 'online' handler re-asserts it
       - one write at a time (the finishing one re-applies the latest intent)
       - after a failure, "I'm online" pings back off (5s, 10s ... 5min) */
    if(!navigator.onLine)
        return;

    if(presenceInFlight)
        return;

    if(status === true && Date.now() < presenceBlockedUntil)
        return;

    presenceInFlight = true;

    let failed = false;

    try
    {
        const { error } =
            await supabaseClient
                .from("profiles")
                .update(
                    {
                        is_online:status,
                        last_seen:new Date().toISOString()
                    }
                )
                .eq("id",currentProfile.id);

        failed = !!error;

        if(error && presenceFailStreak === 0)
            console.warn("Presence write failed (will back off):",error.message || error);
    }
    catch(error)
    {
        failed = true;
    }
    finally
    {
        presenceInFlight = false;
    }

    if(failed)
    {
        presenceFailStreak++;

        presenceBlockedUntil =
            Date.now() +
            Math.min(300000,5000 * Math.pow(2,presenceFailStreak - 1));

        return;
    }

    presenceFailStreak = 0;
    presenceBlockedUntil = 0;

    if(
        latestIntendedOnlineStatus !== status &&
        currentProfile
    )
        writePresence(latestIntendedOnlineStatus);
}

async function setOnline(status)
{
    await writePresence(status);
}


/*
 * PRESENCE RELIABILITY
 *
 * The old implementation only ever marked a user offline on
 * "beforeunload", which mobile browsers frequently never fire
 * (backgrounding an app, swiping it away, losing signal, the OS
 * killing the tab). That left accounts stuck showing "online"
 * forever. Fix: a heartbeat keeps last_seen fresh while the app
 * is actually active/visible, "pagehide"/"visibilitychange" mark
 * offline much more reliably than "beforeunload" on mobile, and
 * the UI itself treats is_online as stale (and falls back to
 * last_seen) if no heartbeat has landed recently -- so a crashed
 * or killed session can't get stuck showing "online" indefinitely.
 */

/* Free-tier budget: every heartbeat is one UPDATE on `profiles` plus a
   realtime broadcast to everyone subscribed to it. 60s instead of 25s cuts
   that load by ~58% while "online" still flips off within ~2.5 minutes. */
const PRESENCE_HEARTBEAT_MS = 60 * 1000;
const PRESENCE_STALE_MS = 150 * 1000;

let presenceHeartbeatTimer = null;

function startPresenceHeartbeat()
{
    stopPresenceHeartbeat();

    presenceHeartbeatTimer =
        setInterval(
            () =>
            {
                if(document.visibilityState === "visible" && navigator.onLine)
                    setOnline(true);
            },
            PRESENCE_HEARTBEAT_MS
        );
}

function stopPresenceHeartbeat()
{
    if(presenceHeartbeatTimer)
    {
        clearInterval(presenceHeartbeatTimer);
        presenceHeartbeatTimer = null;
    }
}

function markOfflineNow()
{
    if(!currentProfile)
        return;

    /* Same ordering guard writePresence() uses for setOnline(): mark
       the intent immediately, so a fetch that turns out to be stale
       by the time it resolves can tell and self-correct instead of
       leaving whichever response merely arrived last in charge. */
    latestIntendedOnlineStatus = false;

    const nowIso = new Date().toISOString();

    const payload =
        JSON.stringify(
            {
                is_online:false,
                last_seen:nowIso
            }
        );

    /*
     * NOTE: navigator.sendBeacon always sends a plain POST with
     * no custom headers -- it cannot set "apikey"/"Authorization"
     * and cannot use PATCH. Against PostgREST (which requires
     * PATCH + those headers for an update), a sendBeacon call
     * here silently fails every time: it either gets rejected at
     * the gateway (missing apikey) or misinterpreted as an insert
     * (wrong method), and sendBeacon gives no visibility into
     * that failure. That was the main hidden cause of accounts
     * getting stuck showing "online" after the tab/app closed.
     *
     * fetch(..., { keepalive:true }) is the correct replacement:
     * like sendBeacon it's allowed to outlive page teardown, but
     * unlike sendBeacon it can set the method and headers
     * PostgREST actually requires.
     *
     * What changed here: the fetch's result used to be thrown away
     * (".catch(() => {})", nothing checking the response), so
     * "sent = true" really only meant "fetch() didn't immediately
     * throw" -- it did NOT mean the write reached the database. A
     * rejected request (network blip, the request getting cut off by
     * the browser mid-backgrounding, a server error) failed
     * completely silently, and the account was left showing "online"
     * with no fallback ever running, because the fallback below was
     * gated on that same always-true flag. It's now gated on the
     * fetch's actual outcome.
     */
    const url =
        `${SUPABASE_URL}/rest/v1/profiles?id=eq.${currentProfile.id}`;

    function applyFallback()
    {
        /* latestIntendedOnlineStatus may since have moved on (e.g. the
           app came back to the foreground before this fallback even
           ran) -- writePresence() always writes whatever is currently
           the true latest intent, not necessarily "false". */
        writePresence(latestIntendedOnlineStatus);
    }

    if(!window.fetch)
    {
        applyFallback();

        return;
    }

    try
    {
        fetch(
            url,
            {
                method:"PATCH",
                headers:
                {
                    "Content-Type":"application/json",
                    "apikey":SUPABASE_ANON_KEY,
                    "Authorization":`Bearer ${vnAccessToken || SUPABASE_ANON_KEY}`,
                    "Prefer":"return=minimal"
                },
                body:payload,
                keepalive:true
            }
        )
            .then(
                (response) =>
                {
                    if(!response.ok)
                    {
                        applyFallback();

                        return;
                    }

                    /* The fetch succeeded, but if a newer intent (the
                       app came back to the foreground and called
                       setOnline(true)) has since superseded this
                       "false", make sure that newer intent actually
                       stuck rather than trusting this now-stale write. */
                    if(latestIntendedOnlineStatus !== false)
                        writePresence(latestIntendedOnlineStatus);
                }
            )
            .catch(
                () => applyFallback()
            );
    }
    catch(error)
    {
        applyFallback();
    }
}

document.addEventListener(
    "visibilitychange",
    () =>
    {
        if(!currentProfile)
            return;

        if(document.visibilityState === "visible")
        {
            clearTimeout(window.__vnOfflineTimer);

            setOnline(true);

            /* VN v11: re-subscribing every realtime channel on EVERY
               app switch costs Supabase connections and messages. Only
               do the full reconnect after a real gap (>25 s hidden);
               a quick switch just flushes anything waiting to send. */
            vnDeliveryCatchUp();

            vnRefreshPrivFlags();

            if(Date.now() - (window.__vnHiddenAt || 0) < 25000)
            {
                flushOutboxFromPage();

                markMessagesRead();

                return;
            }

            /* Bug fix: reconnection only ever ran off the browser's
               'online' event. Backgrounding a tab for a while (phone
               screen off, app switched away from) commonly doesn't
               fire 'offline'/'online' at all -- the realtime socket
               can still silently die or the OS can suspend it, and
               the tab never knew to reconnect. Coming back to the
               foreground is exactly when a stale connection needs
               to be checked, so run the same reconnect routine here. */
            handleNetworkOnline();

            /* Catch up read receipts for whatever arrived while this
               was minimized/backgrounded -- markMessagesRead() itself
               was a no-op the whole time (see isActuallyForeground()),
               so nothing already got marked read that shouldn't have
               been; this just does the marking now that it's true. */
            markMessagesRead();
        }
        else
        {
            window.__vnHiddenAt = Date.now();

            /* v135: a quick app switch (notification shade, camera, file picker) no longer flashes you offline for everyone: wait 20 s first.
               pagehide still marks offline immediately, so a closed app is never left online. */
            clearTimeout(window.__vnOfflineTimer);
            window.__vnOfflineTimer = setTimeout(() => { if(document.visibilityState !== "visible") markOfflineNow(); }, 20000);
        }
    }
);

/*
 * The Page Visibility API alone misses one case: switching to a
 * different window on desktop while this tab stays "visible" behind
 * it. isActuallyForeground() already accounts for that by also
 * checking document.hasFocus(), so "focus"/"blur" need to drive the
 * same catch-up/online behavior visibilitychange does -- otherwise a
 * message that arrives while alt-tabbed away could sit unread
 * (correctly) but never get caught up once focus actually returns.
 */
window.addEventListener(
    "focus",
    () =>
    {
        if(!currentProfile)
            return;

        markMessagesRead();
    }
);

window.addEventListener(
    "pagehide",
    markOfflineNow
);

window.addEventListener(
    "beforeunload",
    markOfflineNow
);


/*
 * NETWORK RECONNECT
 *
 * Nothing previously listened for the browser's own online/offline
 * events. On a flaky mobile connection this left the realtime
 * socket, the presence heartbeat, and the push subscription all
 * stuck in whatever broken state they were in when the network
 * dropped, even after connectivity came back -- so messages/calls
 * silently stopped arriving until the next full page reload.
 */
let reconnectInFlight = false;

async function handleNetworkOnline()
{
    if(!currentProfile || reconnectInFlight)
        return;

    reconnectInFlight = true;

    try
    {
        await setOnline(true);

        startPresenceHeartbeat();

        removeGlobalRealtime();
        setupGlobalRealtime();

        removeCallSignaling();
        setupCallSignaling();

        await ensurePushSubscriptionHealthy();

        await flushOutboxFromPage();
    }
    catch(error)
    {
        console.error("Reconnect after coming online failed:",error);
    }
    finally
    {
        reconnectInFlight = false;
    }
}

window.addEventListener("online",handleNetworkOnline);

if("serviceWorker" in navigator)
{
    navigator.serviceWorker.addEventListener(
        "message",
        event =>
        {
            if(event.data?.type === "OUTBOX_FLUSHED")
            {
                showToast("Queued messages sent.");

                if(currentConversation)
                    loadMessages();
            }
        }
    );
}

window.addEventListener(
    "offline",
    () =>
    {
        if(currentProfile)
            showToast("You're offline. Reconnecting when back online...");
    }
);


/*
 * "Actually online" requires BOTH the is_online flag and a
 * recent last_seen -- guards against a stale flag left behind
 * by a session that never got to clean up after itself.
 */
function isActuallyOnline(user)
{
    if(!user)
        return false;

    /* v137: Realtime Presence is authoritative once synced AND this person has been seen in it (kills "ghost online").
       v147: it is checked BEFORE the database flag, so a stale is_online=false can no longer hide someone who is live. */
    if(user.id && window.VNPresence && window.VNPresence.synced() && (!window.VNPresence.seen || window.VNPresence.seen(user.id)) && (!currentProfile || user.id !== currentProfile.id))
        return window.VNPresence.has(user.id);

    if(!user.is_online || !user.last_seen)
        return false;

    /* v78: Math.abs so a phone whose clock runs a little behind the other person's does not hide them (their last_seen then lies "in the future") */
    if(Math.abs(
        Date.now() -
        new Date(user.last_seen).getTime()
    ) < PRESENCE_STALE_MS)
        return true;

    const ls = new Date(user.last_seen).getTime();

    /* v135: clock-skew tolerant. A phone whose clock is minutes off made every contact look offline (or stuck online).
       When we SEE last_seen move forward while we are watching (a real heartbeat), trust our own arrival time instead of the two clocks. */
    if(user.id && isFinite(ls))
    {
        const rec = presenceSeen[user.id];

        if(!rec)
            presenceSeen[user.id] = { ls:ls, at:0 };
        else if(rec.ls !== ls)
        {
            if(ls > rec.ls)
            {
                rec.at = Date.now();
            }

            rec.ls = ls;
        }

        const r = presenceSeen[user.id];

        if(r && r.at && Date.now() - r.at < PRESENCE_STALE_MS)
            return true;
    }

    return false;
}

const presenceSeen = {};


/* v129: three presence tiers from the fields we already have (no database change).
   online  = is_online + a fresh heartbeat        -> solid green dot, soft pulse
   recent  = last seen within 30 minutes          -> amber dot, "active 12m ago"
   offline = anything older                       -> no dot, "last seen today at 3:14 PM"
   Pure: pass `nowMs` to test it. */
const PRESENCE_RECENT_MS = 30 * 60 * 1000;

function presenceTier(user, nowMs)
{
    nowMs = nowMs || Date.now();

    if(!user)
        return { tier:"offline", online:false, label:"offline", aria:"Offline" };

    if(isActuallyOnline(user))
        return { tier:"online", online:true, label:"online", aria:"Online now" };

    const t = user.last_seen ? new Date(user.last_seen).getTime() : NaN;

    if(isFinite(t))
    {
        const age = nowMs - t;

        if(age < PRESENCE_RECENT_MS)
        {
            const m = Math.floor(Math.max(0, age) / 60000);

            return {
                tier:"recent",
                online:false,
                label: m < 1 ? "active just now" : `active ${m}m ago`,
                aria: m < 1 ? "Active just now" : `Active ${m} minute${m === 1 ? "" : "s"} ago`
            };
        }
    }

    const label = formatLastSeen(user.last_seen);

    return {
        tier:"offline",
        online:false,
        label:label,
        aria:String(label).replace(/^last seen/, "Last seen")
    };
}

/* the little dot beside an avatar, or "" when there is nothing to show */
function presenceDotHTML(user)
{
    const p = presenceTier(user);

    if(p.tier === "offline")
        return "";

    return `<span class="online-dot${p.tier === "recent" ? " recent" : ""}" role="img" aria-label="${escapeHTML(p.aria)}" title="${escapeHTML(p.aria)}"></span>`;
}


/*
 * Re-paints the open chat header's Online/last-seen line from
 * whatever is currently in currentOtherUser, without re-fetching.
 * Pulled out into its own function so it can be called from three
 * places: opening the chat, a realtime "profiles" UPDATE for that
 * user, and the staleness tick below -- previously only the first
 * of those existed, so the header could sit showing "Online" for a
 * user whose session had actually died until the chat was reopened.
 */
function refreshChatHeaderStatus()
{
    const statusEl = $("chatUserStatus");

    if(!statusEl || !currentConversation)
        return;

    const pres =
        presenceTier(currentOtherUser);

    statusEl.textContent =
        pres.label;

    statusEl.classList.toggle(
        "is-online",
        pres.tier === "online"
    );

    statusEl.classList.toggle(
        "is-recent",
        pres.tier === "recent"
    );

    statusEl.setAttribute(
        "aria-label",
        pres.aria
    );
}


/*
 * Handles a realtime UPDATE on the "profiles" table for any user.
 * Previously nothing subscribed to profile changes at all, so the
 * online dot in the chat list and the "Online"/"last seen" line in
 * an open chat's header only ever updated when something unrelated
 * (a new message, reopening the conversation) happened to trigger a
 * re-render -- a contact could sit shown as online for a long time
 * after they actually went offline, or vice versa.
 */
function handleProfileRealtimeUpdate(updatedProfile)
{
    if(!updatedProfile?.id)
        return;

    if(currentOtherUser?.id === updatedProfile.id)
    {
        currentOtherUser =
            {
                ...currentOtherUser,
                ...updatedProfile
            };

        refreshChatHeaderStatus();
    }

    if(Array.isArray(lastLoadedConversationItems))
    {
        let changed = false;

        for(const item of lastLoadedConversationItems)
        {
            if(item.other?.id === updatedProfile.id)
            {
                item.other =
                    {
                        ...item.other,
                        ...updatedProfile
                    };

                changed = true;
            }
        }

        if(changed)
            renderConversationList(
                lastLoadedConversationItems
            );
    }
}


/*
 * Presence is stale-checked against the clock (PRESENCE_STALE_MS),
 * so a contact's dot can go from "online" to "should be offline"
 * with no new data arriving at all -- just time passing. Nothing
 * previously re-evaluated that on a timer, so the UI could keep
 * showing someone as online well past when their session actually
 * went stale, until some other event forced a re-render. This tick
 * re-paints from data already in memory (no network calls) so it's
 * cheap enough to run every few seconds.
 */
setInterval(
    () =>
    {
        /* nobody is looking: skip the work (it ran every 15 s even when idle) */
        if(document.hidden)
            return;

        refreshChatHeaderStatus();

        vnStuckSendWatchdog();

        if(Array.isArray(lastLoadedConversationItems))
            renderConversationList(
                lastLoadedConversationItems
            );
    },
    30 * 1000   /* v135: 30 s (was 60) so a dead session drops off sooner; same single timer */
);

window.addEventListener("online", () => { try { if(currentProfile && document.visibilityState === "visible") setOnline(true); } catch(e) {} });


function formatLastSeen(date)
{
    if(!date)
        return "Offline";

    const then =
        new Date(date);

    if(isNaN(then.getTime()))
        return "Offline";

    const now =
        new Date();

    const diffMin =
        Math.floor(
            (now.getTime() - then.getTime()) / 60000
        );

    if(diffMin < 1)
        return "last seen just now";   /* also covers a phone clock that runs a little behind (negative minutes) */

    if(diffMin < 60)
        return (
            `last seen ${diffMin} minute` +
            (diffMin === 1 ? "" : "s") +
            " ago"
        );

    /* Calendar-day comparison rather than a raw 24h cutoff, so
       "yesterday" is accurate across the midnight boundary (e.g.
       11:50pm -> 12:10am is only 20 minutes but is a different
       calendar day). */
    const startOfToday =
        new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate()
        );

    const startOfThen =
        new Date(
            then.getFullYear(),
            then.getMonth(),
            then.getDate()
        );

    const dayDiff =
        Math.round(
            (startOfToday - startOfThen) / 86400000
        );

    if(dayDiff === 0 && diffMin < 180)
    {
        const h = Math.floor(diffMin / 60);

        return `last seen ${h} hour${h === 1 ? "" : "s"} ago`;
    }

    if(dayDiff === 0)
        return `last seen today at ${formatTime(then)}`;

    if(dayDiff === 1)
        return `last seen yesterday at ${formatTime(then)}`;

    if(dayDiff > 1 && dayDiff < 7)
        return (
            "last seen " +
            then.toLocaleDateString([], {weekday:"long"}) +
            ` at ${formatTime(then)}`
        );

    return "last seen " + formatDateTime(then);
}


/* =========================================================
   THEME SELECTOR (profile page)
========================================================= */

document
.querySelectorAll("[data-theme-option]")
.forEach(button =>
{
    button.addEventListener(
        "click",
        () => setThemePreference(button.dataset.themeOption)
    );
});


/* =========================================================
   DESKTOP EMPTY-STATE "START NEW CONVERSATION"
========================================================= */

const chatEmptyStartBtn = $("chatEmptyStartBtn");

if(chatEmptyStartBtn)
{
    chatEmptyStartBtn.addEventListener(
        "click",
        () =>
        {
            const contactsTab =
                document.querySelector(
                    '.nav-item[data-tab="peoplePage"]'
                );

            if(contactsTab)
                contactsTab.click();
        }
    );
}


/*
 * Manifest shortcuts (long-press the home screen icon) land here
 * with ?shortcut=... -- route to the matching tab by reusing the
 * existing nav-item click handling above.
 */
function handleShortcutLaunch()
{
    const shortcut =
        new URLSearchParams(location.search).get("shortcut");

    if(!shortcut)
        return;

    const tabByShortcut =
    {
        "new-chat":"peoplePage",
        "calls":"peoplePage",
        "settings":"profilePage",
        "ai":"aiPage",
        "chats":"chatsPage"
    };

    const tab = tabByShortcut[shortcut];

    if(tab)
        $(`.nav-item[data-tab="${tab}"]`)?.click();

    if(shortcut === "calls")
        document
            .querySelector('.vn-seg[data-pane="peoplePaneCalls"]')
            ?.click();

    history.replaceState(null,"",location.pathname);
}

document
.querySelectorAll(".nav-item")
.forEach(button =>
{
    button.addEventListener(
        "click",
        () =>
        {
            const tab =
                button.dataset.tab;

            document
                .querySelectorAll(".nav-item")
                .forEach(x =>
                    x.classList.remove("active")
                );

            button.classList.add("active");

            document
                .querySelectorAll(".tab-page")
                .forEach(page =>
                    page.classList.remove("active")
                );

            $(tab)
                .classList.add("active");

            if(tab === "chatsPage")
                loadConversations();

            if(tab === "peoplePage")
            {
                loadContacts();
            }

            if(tab === "profilePage")
                updateProfileUI();

            if(tab === "aiPage")
                initAiTab();
        }
    );
});


/* =========================================================
   PROFILE UI
========================================================= */

function updateProfileUI()
{
    if(!currentProfile)
        return;

    const name =
        currentProfile.display_name ||
        currentProfile.username;

    $("profileName").textContent =
        name;

    $("profileUsername").textContent =
        "@" + currentProfile.username;

    $("profileBio").textContent =
        currentProfile.bio || "";

    const avatar =
        $("profileAvatar");

    if(currentProfile.avatar_url)
    {
        avatar.innerHTML =
            `<img src="${escapeHTML(
                currentProfile.avatar_url
            )}" alt="">`;
    }
    else
    {
        avatar.textContent =
            initials(name);
    }
}


/* =========================================================
   CONVERSATIONS
========================================================= */

/* =========================================================
   SKELETON LOADING SCREENS
========================================================= */

function skeletonRowsHTML(count,chatBubbleStyle)
{
    if(chatBubbleStyle)
    {
        return Array.from({ length:count })
            .map(
                (_,i) =>
                    `<div class="message-row ${i % 2 ? "mine" : "theirs"}">
                        <div class="bubble skeleton-line" style="width:${120 + (i % 3) * 40}px; height:36px;"></div>
                    </div>`
            )
            .join("");
    }

    return Array.from({ length:count })
        .map(
            () =>
                `<div class="skeleton-row">
                    <div class="skeleton-avatar"></div>
                    <div class="skeleton-lines">
                        <div class="skeleton-line"></div>
                        <div class="skeleton-line short"></div>
                    </div>
                </div>`
        )
        .join("");
}


/*
 * The database policies are open to every client (the app uses its
 * own login, not Supabase Auth), so a client-wide realtime
 * subscription receives EVERY message in the system. Anything that
 * reacts to those events -- notifications, delivery receipts, list
 * refreshes -- must first confirm the conversation is really mine.
 * Without this, people got notified about (and marked as having
 * "received") other users' private messages.
 */
let myConversationIds = new Set();

const foreignConversationCache = new Map();

async function isMyConversation(conversationId)
{
    if(!conversationId || !currentProfile)
        return false;

    if(myConversationIds.has(conversationId))
        return true;

    const checkedAt =
        foreignConversationCache.get(conversationId);

    if(checkedAt && Date.now() - checkedAt < 60000)
        return false;

    const { data } =
        await supabaseClient
            .from("conversation_members")
            .select("user_id")
            .eq("conversation_id",conversationId)
            .eq("user_id",currentProfile.id)
            .maybeSingle();

    if(data)
    {
        myConversationIds.add(conversationId);

        foreignConversationCache.delete(conversationId);

        return true;
    }

    foreignConversationCache.set(conversationId,Date.now());

    if(foreignConversationCache.size > 500)
        foreignConversationCache.delete(
            foreignConversationCache.keys().next().value
        );

    return false;
}

/*
 * loadConversations() is triggered by many realtime events (every
 * message, member and conversation change). Run one at a time: if
 * more triggers arrive while a load is in flight, they collapse into
 * a single follow-up load. This stops overlapping loads from
 * finishing out of order (and overwriting the list with stale data)
 * and cuts the network chatter a busy account generates.
 */
let conversationsLoading = false;
let conversationsReloadQueued = false;
let conversationsFirstPaintDone = false;

async function loadConversations()
{
    if(conversationsLoading)
    {
        conversationsReloadQueued = true;

        return;
    }

    conversationsLoading = true;

    try
    {
        await loadConversationsOnce();
    }
    finally
    {
        conversationsLoading = false;
    }

    if(conversationsReloadQueued)
    {
        conversationsReloadQueued = false;

        return loadConversations();
    }
}

async function loadConversationsOnce()
{
    if(!currentProfile)
        return;

    /* The cached list is only for the very first paint; repainting it
       on every reload made the list flicker back to stale data. */
    if(!conversationsFirstPaintDone)
    {
        conversationsFirstPaintDone = true;

        const cached = await clientDBGet("conversations_cache");

        if(cached?.length)
            renderConversationList(cached);
        else if(!$("chatList").children.length)
            $("chatList").innerHTML = skeletonRowsHTML(6);
    }

    const { data:members,error } =
        await supabaseClient
            .from("conversation_members")
            .select(
                `
                conversation_id,
                user_id,
                conversations(
                    id,
                    type,
                    name,
                    avatar_url,
                    updated_at
                )
                `
            )
            .eq(
                "user_id",
                currentProfile.id
            );

    if(error)
    {
        console.error(error);

        $("chatList").innerHTML =
            `<div class="empty">
                Unable to load chats.
            </div>`;

        return;
    }

    if(!members || !members.length)
    {
        $("chatList").innerHTML =
            `<div class="empty">
                <div class="empty-icon">💬</div>
                <b>No conversations yet</b>
                <br>
                Find someone in Contacts to start chatting.
            </div>`;

        return;
    }

    /*
     * PERF: this used to run three queries per conversation, one
     * after another (participants, profile, newest message), so the
     * list took N x 3 sequential round trips. Now: one query for every
     * participant of every conversation, one for every profile, and
     * the newest message of each conversation fetched in parallel.
     */
    const mine =
        members.filter(m => m.conversations);

    const convIds =
        mine.map(m => m.conversations.id);

    myConversationIds = new Set(convIds);

    const lastMessagesPromise =
        Promise.all(
            convIds.map(
                id =>
                    supabaseClient
                        .from("messages")
                        .select("*")
                        .eq("conversation_id",id)
                        .order("created_at",{ ascending:false })
                        .limit(1)
                        .maybeSingle()
                        .then(
                            r => r.data || null,
                            () => null
                        )
            )
        );

    const { data:participantRows } =
        await supabaseClient
            .from("conversation_members")
            .select("conversation_id,user_id")
            .in("conversation_id",convIds);

    const otherByConversation = {};

    /* Only 1:1 chats have a single "other" person. For a group the
       first member found used to be shown as the chat's name/avatar. */
    const directIds =
        new Set(
            mine
                .filter(m => (m.conversations.type || "direct") === "direct")
                .map(m => m.conversations.id)
        );

    for(const row of (participantRows || []))
        if(
            directIds.has(row.conversation_id) &&
            row.user_id !== currentProfile.id &&
            !otherByConversation[row.conversation_id]
        )
            otherByConversation[row.conversation_id] = row.user_id;

    const otherIds =
        [...new Set(Object.values(otherByConversation))];

    const profilesById = {};

    if(otherIds.length)
    {
        const { data:profileRows } =
            await supabaseClient
                .from("profiles")
                .select(PROFILE_COLS)
                .in("id",otherIds);

        for(const profile of (profileRows || []))
            profilesById[profile.id] = profile;
    }

    const lastMessages =
        await lastMessagesPromise;

    const conversations =
        mine.map(
            (member,index) =>
                ({
                    conversation:member.conversations,
                    other:
                        profilesById[
                            otherByConversation[member.conversations.id]
                        ] || null,
                    lastMessage:lastMessages[index]
                })
        );

    renderConversationList(
        conversations
    );

    clientDBSet("conversations_cache",conversations);
}


let lastLoadedConversationItems = [];

/* v94: put a just-arrived message into its chat row (preview, time, order) without any network call. */
function patchConversationFromMessage(message)
{
    try
    {
        if(!message || !Array.isArray(lastLoadedConversationItems))
            return false;

        const item = lastLoadedConversationItems.find(x => String(x.conversation.id) === String(message.conversation_id));

        if(!item)
            return false;

        const prev = item.lastMessage;

        if(prev && prev.created_at && message.created_at && Date.parse(message.created_at) < Date.parse(prev.created_at))
            return true;

        item.lastMessage = message;

        renderConversationList(lastLoadedConversationItems);

        return true;
    }
    catch(error)
    {
        return false;
    }
}

let conversationsReloadTimer = null;

function scheduleConversationsReload(ms)
{
    clearTimeout(conversationsReloadTimer);

    conversationsReloadTimer =
        setTimeout(
            () =>
            {
                conversationsReloadTimer = null;

                if(currentProfile)
                    loadConversations();
            },
            ms || 1200
        );
}

/* v64: chat-list ordering. Keys are computed once per item (no Date objects inside the comparator),
   ties fall back to the conversation id so rows never jump, and the DOM is patched by key. */
const vnChatKeyCache = new WeakMap();
function vnChatKey(item)
{
    let k = vnChatKeyCache.get(item);
    const lm = item.lastMessage;
    const stamp = (lm && lm.created_at) || item.conversation.updated_at || "";
    if(!k || k.stamp !== stamp)
    {
        k = {
            stamp,
            t: stamp ? Date.parse(stamp) || 0 : 0,
            name: String(item.other?.display_name || item.other?.username || item.conversation.name || "").toLowerCase(),
            id: String(item.conversation.id)
        };
        vnChatKeyCache.set(item, k);
    }
    return k;
}
const VN_CHAT_COMPARATORS = {
    recent:  (a,b) => b.t - a.t,
    unread:  (a,b) => (b.u - a.u) || (b.t - a.t),
    pinned:  (a,b) => b.t - a.t,
    name:    (a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0
};
function vnSortChats(items)
{
    const X = window.VNX;
    const mode = (X && X.get("chatSort")) || "pinned";
    const pinTop = !X || X.get("chatPinTop") !== false;
    const unreadFirst = !!(X && X.get("chatUnreadFirst"));
    let pins = [];
    try { pins = JSON.parse(localStorage.getItem("vn40_pins") || "[]"); } catch(_) {}
    const cmp = VN_CHAT_COMPARATORS[mode] || VN_CHAT_COMPARATORS.recent;
    const rows = items.map(item =>
    {
        const k = vnChatKey(item);
        const pi = pinTop ? pins.indexOf(k.id) : -1;
        return {
            item, id: k.id, t: k.t, name: k.name,
            u: (mode === "unread" || unreadFirst) && isConversationUnread(item) ? 1 : 0,
            p: pi
        };
    });
    rows.sort((a,b) =>
    {
        if(a.p !== b.p)
        {
            if(a.p < 0) return 1;
            if(b.p < 0) return -1;
            return a.p - b.p;
        }
        if(unreadFirst && mode !== "unread" && a.u !== b.u) return b.u - a.u;
        return cmp(a,b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });
    return rows.map(r => r.item);
}

/* v64: patch the list by key. One new message moves one node instead of rebuilding every row. */
const vnChatRowSig = new WeakMap();
function vnPatchChatList(listEl, ids, rowsHTML)
{
    const tracked = new Map();
    [...listEl.children].forEach(el =>
    {
        if(vnChatRowSig.has(el)) tracked.set(el.dataset.conversation, el);
        else if(el.id !== "vn40AiRow") el.remove();
    });
    const want = new Set(ids);
    tracked.forEach((el,id) => { if(!want.has(id)) { el.remove(); tracked.delete(id); } });
    const tpl = document.createElement("template");
    const desired = ids.map((id,i) =>
    {
        let el = tracked.get(id);
        if(el && vnChatRowSig.get(el) === rowsHTML[i]) return el;
        tpl.innerHTML = rowsHTML[i].trim();
        const fresh = tpl.content.firstElementChild;
        vnChatRowSig.set(fresh, rowsHTML[i]);
        fresh.addEventListener("click", () => openConversation(fresh.dataset.conversation));
        if(el) el.replaceWith(fresh);
        return fresh;
    });
    let cur = [...listEl.children].filter(el => vnChatRowSig.has(el));
    desired.forEach((el,i) =>
    {
        if(cur[i] === el) return;
        const ref = cur[i] || null;
        if(ref) listEl.insertBefore(el, ref); else listEl.appendChild(el);
        const at = cur.indexOf(el);
        if(at >= 0) cur.splice(at,1);
        cur.splice(i,0,el);
    });
}

let vnRenderBusy = false, vnRenderPending = null;
function renderConversationList(items)
{
    if(vnRenderBusy) { vnRenderPending = items; return; }
    vnRenderBusy = true;
    requestAnimationFrame(() =>
    {
        vnRenderBusy = false;
        if(vnRenderPending) { const p = vnRenderPending; vnRenderPending = null; renderConversationList(p); }
    });
    vnRenderConversationListNow(items);
}

function vnRenderConversationListNow(items)
{
    const query =
        $("chatSearch")
            .value
            .trim()
            .toLowerCase();

    lastLoadedConversationItems = items;

    updateAppBadgeFromConversations(items);

    const filtered =
        items.filter(item =>
        {
            const name =
                item.other?.display_name ||
                item.other?.username ||
                item.conversation.name ||
                "";

            return name
                .toLowerCase()
                .includes(query);
        });

    if(!filtered.length)
    {
        delete $("chatList").dataset.vnSig;
        $("chatList").innerHTML =
            `<div class="empty">
                No matching chats.
            </div>`;

        return;
    }

    const sortedItems = vnSortChats(filtered);

    const rowsHTML =
        sortedItems.map(item =>
        {
            const name =
                item.other?.display_name ||
                item.other?.username ||
                item.conversation.name ||
                "Chat";

            const preview =
                item.lastMessage
                    ? (
                        item.lastMessage.is_deleted
                            ? "🚫 Message unsent"
                            : vnPrettyContent(item.lastMessage.content) ||
                              "Attachment"
                    )
                    : "No messages yet";

            const draftTag =
                window.VNChatPack && typeof VNChatPack.draftTag === "function"
                    ? VNChatPack.draftTag(item.conversation.id)
                    : "";

            return `
                <div
                    class="list-item"
                    data-conversation="${item.conversation.id}"
                >

                    <div class="avatar">
                        ${
                            item.other?.avatar_url
                                ? `<img src="${escapeHTML(
                                    item.other.avatar_url
                                )}">`
                                : escapeHTML(
                                    initials(name)
                                )
                        }

                        ${
                            presenceDotHTML(item.other)
                        }
                    </div>

                    <div class="list-content">

                        <div class="list-title">

                            <span>
                                ${escapeHTML(name)}
                            </span>

                            <span class="list-time">
                                ${
                                    item.lastMessage
                                        ? formatTime(
                                            item.lastMessage.created_at
                                        )
                                        : ""
                                }
                            </span>

                        </div>

                        <div class="list-preview">
                            ${draftTag || escapeHTML(preview)}
                            ${
                                isConversationUnread(item)
                                    ? `<span class="unread-dot"></span>`
                                    : ""
                            }
                        </div>

                    </div>

                </div>
            `;
        });

    /* v54: identical markup = no repaint. v64: keyed patch, rows are reused and only moved when their position changes. */
    const listEl = $("chatList");
    const listHTML = rowsHTML.join("");

    if(listEl.dataset.vnSig === listHTML && listEl.querySelector("[data-conversation]"))
        return;

    const keepScroll = listEl.scrollTop;
    vnPatchChatList(listEl, sortedItems.map(x => String(x.conversation.id)), rowsHTML);
    listEl.dataset.vnSig = listHTML;
    listEl.scrollTop = keepScroll;
}


let chatSearchFallbackTimer = null;
$("chatSearch")
.addEventListener(
    "input",
    () =>
    {
        /* v80 owns the unified Chats search once its feature layer is ready.
           Until then, retain the original chat-list filtering as a safe fallback. */
        if(window.VN80 && typeof VN80.handleChatSearchInput === "function")
        {
            VN80.handleChatSearchInput();
            return;
        }
        clearTimeout(chatSearchFallbackTimer);
        chatSearchFallbackTimer = setTimeout(loadConversations, 220);
    }
);


/* 4C-2: a draft was typed, sent or cleared. Update just that chat's
   preview line, so the list does not jump while the person types. */
document.addEventListener(
    "vn:draft-changed",
    e =>
    {
        if(!lastLoadedConversationItems)
            return;

        const id =
            e.detail && e.detail.id;

        if(!id)
            return;

        const row =
            Array.from(
                document.querySelectorAll("#chatList [data-conversation]")
            ).find(x => x.dataset.conversation === String(id));

        const tag =
            window.VNChatPack && typeof VNChatPack.draftTag === "function"
                ? VNChatPack.draftTag(id)
                : "";

        if(row)
        {
            const preview =
                row.querySelector(".list-preview");

            if(preview && tag)
            {
                const dot =
                    preview.querySelector(".unread-dot");

                preview.innerHTML =
                    tag +
                    (dot ? `<span class="unread-dot"></span>` : "");

                return;
            }
        }

        vnRenderConversationListNow(
            lastLoadedConversationItems
        );
    }
);


/* =========================================================
   UNREAD TRACKING + BADGES API
========================================================= */

function isConversationUnread(item)
{
    if(!item.lastMessage)
        return false;

    if(item.lastMessage.sender_id === currentProfile.id)
        return false;

    const lastRead =
        localStorage.getItem(
            `vnm_last_read_${item.conversation.id}`
        );

    if(!lastRead)
        return true;

    return (
        new Date(item.lastMessage.created_at) >
        new Date(lastRead)
    );
}

function markConversationRead(conversationId)
{
    localStorage.setItem(
        `vnm_last_read_${conversationId}`,
        new Date().toISOString()
    );
}

async function updateAppBadgeFromConversations(items)
{
    const unreadCount =
        items.filter(isConversationUnread).length;
    window.__vnUnread = unreadCount;   /* v141: daily digest */

    /* v138: Android home-screen widget (native app only; a no-op in the browser) */
    try { if(window.VNWidgetPush) window.VNWidgetPush(items.filter(isConversationUnread), unreadCount); } catch(e) {}

    if(!("setAppBadge" in navigator))
        return;

    try
    {
        if(unreadCount > 0)
            await navigator.setAppBadge(unreadCount);
        else
            await navigator.clearAppBadge();
    }
    catch(error) {}
}


/* =========================================================
   CONTACTS
========================================================= */

let contactsLoadSeq = 0;

async function loadContacts()
{
    if(!currentProfile)
        return;

    const mySeq = ++contactsLoadSeq;

    const { data,error } =
        await supabaseClient
            .from("contacts")
            .select(
                "contact_user_id,nickname"
            )
            .eq(
                "user_id",
                currentProfile.id
            );

    if(error)
    {
        console.error(error);

        return;
    }

    /* v43: a newer load started while this one was waiting: let that one draw the list (this is what doubled contacts) */
    if(mySeq !== contactsLoadSeq)
        return;

    $("contactList").innerHTML = "";

    if(!data?.length)
    {
        $("contactList").innerHTML =
            `<div class="empty">
                <div class="empty-icon">👥</div>
                No contacts yet.
            </div>`;

        return;
    }

    /* one row per person, one query for all profiles (was one query per contact) */
    const seen = new Set(), unique = [];

    for(const c of data)
    {
        if(!c.contact_user_id || seen.has(c.contact_user_id))
            continue;

        seen.add(c.contact_user_id);

        unique.push(c);
    }

    const { data:profiles } =
        await supabaseClient
            .from("profiles")
            .select(PROFILE_COLS)
            .in("id",unique.map(c => c.contact_user_id));

    if(mySeq !== contactsLoadSeq)
        return;

    const byId = new Map((profiles || []).map(u => [u.id,u]));

    const frag = document.createDocumentFragment();

    for(const contact of unique)
    {
        const user = byId.get(contact.contact_user_id);

        if(!user)
            continue;

        frag.appendChild(
            renderContact(
                user,
                contact.nickname,
                true
            )
        );
    }

    $("contactList").appendChild(frag);
}


function renderContact(user,nickname,returnOnly)
{
    const name =
        nickname ||
        user.display_name ||
        user.username;

    const div =
        document.createElement("div");

    div.className =
        "list-item vn50-contact";

    div.dataset.name = String(name || "").toLowerCase();

    let online = false, pres = { tier:"offline", label:"" };

    try { online = !!isActuallyOnline(user); pres = presenceTier(user); } catch(e) {}

    /* v50: presence dot, a clear status line and a roomier card */
    const status =
        online
            ? "online"
            : pres.tier === "recent"
                ? pres.label
                : (user.last_seen
                    ? String(formatLastSeen(user.last_seen)).replace(/^last seen /,"seen ")
                    : "offline");

    div.innerHTML =
        `
        <div class="avatar vn50-av${online ? " is-online" : (pres.tier === "recent" ? " is-recent" : "")}">
            ${
                user.avatar_url
                    ? `<img src="${escapeHTML(
                        user.avatar_url
                    )}" alt="">`
                    : escapeHTML(
                        initials(name)
                    )
            }
            <span class="vn50-dot" aria-hidden="true"></span>
        </div>

        <div class="list-content">

            <div class="list-title">
                ${escapeHTML(name)}
            </div>

            <div class="list-preview vn50-sub-line">
                <span class="vn50-handle">@${escapeHTML(user.username)}</span>
                <span class="vn50-status${online ? " on" : (pres.tier === "recent" ? " recent" : "")}">${escapeHTML(status)}</span>
            </div>

        </div>

        <button class="small-btn vn50-chat-btn" type="button" aria-label="Chat with ${escapeHTML(name)}">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            <span>Chat</span>
        </button>
        `;

    div.querySelector("button")
        .addEventListener(
            "click",
            event =>
            {
                event.stopPropagation();

                startDirectConversation(
                    user
                );
            }
        );

    if(returnOnly)
        return div;

    $("contactList")
        .appendChild(div);

    return div;
}


/* =========================================================
   FIND CONTACT
========================================================= */

$("findContactBtn")
.addEventListener(
    "click",
    findContact
);


$("contactUsername")
.addEventListener(
    "keydown",
    event =>
    {
        if(event.key === "Enter")
            findContact();
    }
);


async function findContact()
{
    const username =
        $("contactUsername")
            .value
            .trim()
            .toLowerCase();

    if(!username)
        return;

    if(
        currentProfile &&
        username ===
        currentProfile.username.toLowerCase()
    )
    {
        showToast(
            "You cannot add yourself."
        );

        return;
    }

    const { data,error } =
        await supabaseClient
            .from("profiles")
            .select(PROFILE_COLS)
            .eq(
                "username_lower",
                username
            )
            .maybeSingle();

    if(error)
    {
        showToast(error.message);

        return;
    }

    if(!data)
    {
        showToast(
            "User not found."
        );

        return;
    }

    await supabaseClient
        .from("contacts")
        .upsert(
            {
                user_id:currentProfile.id,
                contact_user_id:data.id
            },
            {
                onConflict:
                    "user_id,contact_user_id"
            }
        );

    loadContacts();

    showToast(
        "Contact added."
    );
}


/* =========================================================
   DIRECT CONVERSATION
========================================================= */

async function startDirectConversation(user)
{
    const { data:myMembers } =
        await supabaseClient
            .from("conversation_members")
            .select("conversation_id")
            .eq(
                "user_id",
                currentProfile.id
            );

    for(const member of myMembers || [])
    {
        const { data:otherMember } =
            await supabaseClient
                .from("conversation_members")
                .select("user_id")
                .eq(
                    "conversation_id",
                    member.conversation_id
                )
                .eq(
                    "user_id",
                    user.id
                )
                .maybeSingle();

        if(otherMember)
        {
            const { data:conversation } =
                await supabaseClient
                    .from("conversations")
                    .select("*")
                    .eq(
                        "id",
                        member.conversation_id
                    )
                    .maybeSingle();

            /* Only reuse a genuine 1:1 chat. Without this check a
               GROUP that both people belong to was matched first, so
               "message this user" opened the group and the message
               went to everyone in it. */
            if(conversation && conversation.type === "direct")
            {
                const { data:allMembers } =
                    await supabaseClient
                        .from("conversation_members")
                        .select("user_id")
                        .eq(
                            "conversation_id",
                            conversation.id
                        );

                if((allMembers || []).length <= 2)
                {
                    await openConversation(
                        conversation.id
                    );

                    return;
                }
            }
        }
    }


    const { data:conversation,error } =
        await supabaseClient
            .from("conversations")
            .insert(
                {
                    type:"direct",
                    created_by:
                        currentProfile.id
                }
            )
            .select()
            .single();

    if(error)
    {
        console.error(error);

        showToast(
            "Could not create conversation."
        );

        return;
    }


    await supabaseClient
        .from("conversation_members")
        .insert(
            [
                {
                    conversation_id:
                        conversation.id,

                    user_id:
                        currentProfile.id,

                    role:"owner"
                },
                {
                    conversation_id:
                        conversation.id,

                    user_id:
                        user.id,

                    role:"member"
                }
            ]
        );


    await openConversation(
        conversation.id
    );
}


/* =========================================================
   OPEN CONVERSATION
========================================================= */

/*
 * CHAT CACHE
 * Recent conversations are preloaded at start-up (preloadRecentChats)
 * and re-saved whenever a chat is closed. Opening a chat paints the
 * cached messages immediately and revalidates against the server in
 * the background, so there's no spinner/skeleton wait on a chat you
 * already have.
 */
const chatCache = new Map();

const CHAT_CACHE_MEMORY_LIMIT = 16;

let openConversationToken = 0;

function chatCacheKey(conversationId)
{
    return `chat:${currentProfile?.id}:${conversationId}`;
}

function setMapToArrays(map)
{
    const out = {};

    for(const key of Object.keys(map || {}))
        out[key] = Array.from(map[key]);

    return out;
}

function arraysToSetMap(obj)
{
    const out = {};

    for(const key of Object.keys(obj || {}))
        out[key] = new Set(obj[key]);

    return out;
}

function storeChatCache(conversationId,messages,hasMore,withReceipts)
{
    if(!currentProfile || !conversationId)
        return;

    const confirmed =
        (messages || [])
            .filter(
                m =>
                    m &&
                    m.id &&
                    !String(m.id).startsWith("local-") &&
                    !m._pending
            )
            .slice(-MESSAGES_PAGE_SIZE);

    const previous =
        chatCache.get(conversationId);

    const keepIds = new Set(confirmed.map(m => m.id));

    const onlyKept =
        map =>
            Object.fromEntries(
                Object.entries(map || {}).filter(([mid]) => keepIds.has(mid))
            );

    const entry =
        {
            messages:confirmed,
            hasMore:hasMore !== false,
            reactions:
                withReceipts
                    ? Object.fromEntries(
                        Object.entries(onlyKept(reactionsByMessage)).map(
                            ([mid,byEmoji]) =>
                                [mid,setMapToArrays(byEmoji)]
                        )
                    )
                    : (previous?.reactions || {}),
            deliveries:
                withReceipts
                    ? setMapToArrays(onlyKept(deliveriesByMessage))
                    : (previous?.deliveries || {}),
            reads:
                withReceipts
                    ? setMapToArrays(onlyKept(readsByMessage))
                    : (previous?.reads || {})
        };

    chatCache.delete(conversationId);
    chatCache.set(conversationId,entry);

    while(chatCache.size > CHAT_CACHE_MEMORY_LIMIT)
        chatCache.delete(chatCache.keys().next().value);

    clientDBSet(chatCacheKey(conversationId),entry);
}

async function readChatCache(conversationId)
{
    const inMemory =
        chatCache.get(conversationId);

    if(inMemory)
        return inMemory;

    const stored =
        await clientDBGet(chatCacheKey(conversationId));

    if(stored?.messages)
        chatCache.set(conversationId,stored);

    return stored || null;
}

function snapshotChatCache()
{
    if(!currentConversation || !currentMessages.length)
        return;

    storeChatCache(
        currentConversation.id,
        currentMessages,
        hasMoreOlderMessages,
        true
    );
}

/*
 * Runs once after the conversation list is ready: fetches the most
 * recent page of messages for the top conversations so the first tap
 * on any of them is instant. Idle-scheduled and fully best-effort.
 */
async function preloadRecentChats(limit)
{
    try
    {
        const targets =
            (lastLoadedConversationItems || [])
                .slice()
                .sort(
                    (a,b) =>
                        new Date(b.lastMessage?.created_at || b.conversation.updated_at || 0) -
                        new Date(a.lastMessage?.created_at || a.conversation.updated_at || 0)
                )
                .slice(0,limit || 8)
                .map(x => x.conversation.id)
                .filter(id => !chatCache.has(id));

        await Promise.all(
            targets.map(
                async id =>
                {
                    /* VN v11: a chat already saved on this device is
                       loaded from there (open revalidates it anyway),
                       instead of 8 requests on every app start. */
                    const saved =
                        await clientDBGet(chatCacheKey(id));

                    if(saved?.messages?.length)
                    {
                        chatCache.set(id,saved);

                        return;
                    }

                    const { data,error } =
                        await supabaseClient
                            .from("messages")
                            .select("*")
                            .eq("conversation_id",id)
                            .order("created_at",{ ascending:false })
                            .limit(MESSAGES_PAGE_SIZE);

                    if(error || !data)
                        return;

                    archiveAbsorbFresh(id,data.slice().reverse());

                    storeChatCache(
                        id,
                        data.slice().reverse(),
                        data.length === MESSAGES_PAGE_SIZE,
                        false
                    );
                }
            )
        );
    }
    catch(error)
    {
        console.error("preloadRecentChats failed:",error);
    }
}

async function openConversation(
    conversationId
)
{
    const token =
        ++openConversationToken;

    const item =
        (lastLoadedConversationItems || [])
            .find(x => x.conversation?.id === conversationId);

    let conversation =
        item?.conversation || null;

    let otherUser =
        item ? (item.other || null) : undefined;

    /* Cold path (opened from a notification before the list had
       loaded): fetch what the list would normally have provided. */
    if(!conversation || otherUser === undefined)
    {
        const [conversationRes,membersRes] =
            await Promise.all(
                [
                    supabaseClient
                        .from("conversations")
                        .select("*")
                        .eq("id",conversationId)
                        .single(),
                    supabaseClient
                        .from("conversation_members")
                        .select("user_id")
                        .eq("conversation_id",conversationId)
                ]
            );

        if(conversationRes.error)
        {
            console.error(conversationRes.error);

            return;
        }

        conversation =
            conversationRes.data;

        const otherId =
            (conversation.type || "direct") === "direct"
                ? membersRes.data?.find(
                    x => x.user_id !== currentProfile.id
                )?.user_id
                : null;

        otherUser = null;

        if(otherId)
        {
            const { data:user } =
                await supabaseClient
                    .from("profiles")
                    .select(PROFILE_COLS)
                    .eq("id",otherId)
                    .single();

            otherUser = user || null;
        }

        if(token !== openConversationToken)
            return;
    }

    currentConversation =
        conversation;

    currentOtherUser =
        otherUser;

    markConversationRead(conversationId);

    updateAppBadgeFromConversations(
        lastLoadedConversationItems
    );

    const name =
        currentOtherUser?.display_name ||
        currentOtherUser?.username ||
        conversation.name ||
        "Chat";

    $("chatUserName")
        .textContent =
        name;

    refreshChatHeaderStatus();

    updateChatAvatar();

    closeChatDropdown();

    applyWallpaper(conversationId);

    updateMuteChatLabel(conversationId);

    $("chatView")
        .classList.add("show");

    /* Keep the profile fresh in the background (online / last seen)
       without making the chat wait for it. */
    if(item && currentOtherUser?.id)
        supabaseClient
            .from("profiles")
            .select(PROFILE_COLS)
            .eq("id",currentOtherUser.id)
            .maybeSingle()
            .then(
                ({ data }) =>
                {
                    if(
                        data &&
                        token === openConversationToken &&
                        currentConversation?.id === conversationId
                    )
                    {
                        currentOtherUser = data;

                        refreshChatHeaderStatus();
                    }
                },
                () => {}
            );

    await loadMessages();

    if(token !== openConversationToken)
        return;

    setupConversationRealtime(
        conversationId
    );

    // VN Upgrade: lets upgrade.js restore a saved draft into the
    // composer now that this conversation is open. (Previously nothing
    // ever dispatched this event, so drafts never came back.)
    document.dispatchEvent(
        new CustomEvent("vn:conversation-opened", { detail:{ id:conversationId } })
    );
}


function updateChatAvatar()
{
    const avatar =
        $("chatAvatar");

    const user =
        currentOtherUser;

    const name =
        user?.display_name ||
        user?.username ||
        "Chat";

    if(user?.avatar_url)
    {
        avatar.innerHTML =
            `<img src="${escapeHTML(
                user.avatar_url
            )}">`;
    }
    else
    {
        avatar.textContent =
            initials(name);
    }
}


/* =========================================================
   CLOSE CHAT
========================================================= */

$("backChat")
.addEventListener(
    "click",
    closeChat
);


/* =========================================================
   PULL-TO-REFRESH (chats list)
========================================================= */

(function setupPullToRefresh()
{
    const page = $("chatsPage");
    const indicator = $("pullToRefreshIndicator");

    let startY = null;
    let pulling = false;

    page.addEventListener(
        "touchstart",
        e =>
        {
            if(page.scrollTop <= 0)
                startY = e.touches[0].clientY;
        },
        { passive:true }
    );

    page.addEventListener(
        "touchmove",
        e =>
        {
            if(startY === null)
                return;

            const delta = e.touches[0].clientY - startY;

            if(delta > 60 && !pulling)
            {
                pulling = true;
                indicator.style.height = "36px";
            }
        },
        { passive:true }
    );

    page.addEventListener(
        "touchend",
        async () =>
        {
            if(pulling)
            {
                vibrateTap();

                await loadConversations();

                setTimeout(
                    () => indicator.style.height = "0",
                    400
                );
            }

            startY = null;
            pulling = false;
        }
    );
})();


/* =========================================================
   SWIPE-TO-CLOSE (chat view)
========================================================= */

(function setupSwipeToClose()
{
    const chatView = $("chatView");

    let startX = null;
    let startY = null;

    chatView.addEventListener(
        "touchstart",
        e =>
        {
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
        },
        { passive:true }
    );

    chatView.addEventListener(
        "touchend",
        e =>
        {
            if(startX === null)
                return;

            const deltaX = e.changedTouches[0].clientX - startX;
            const deltaY = e.changedTouches[0].clientY - startY;

            // A deliberate right-swipe starting near the left edge,
            // mostly horizontal -- avoids hijacking vertical message
            // scrolling or horizontal swipes elsewhere in the chat.
            if(
                startX < 40 &&
                deltaX > 80 &&
                Math.abs(deltaY) < 60
            )
            {
                vibrateTap();
                closeChat();
            }

            startX = null;
            startY = null;
        }
    );
})();


/* =========================================================
   DEVICE ORIENTATION PARALLAX (call avatar, subtle)
========================================================= */

function requestOrientationPermission()
{
    try
    {
        if(typeof DeviceOrientationEvent?.requestPermission === "function")
            DeviceOrientationEvent.requestPermission().catch(() => {});
    }
    catch(error) {}
}

if(window.DeviceOrientationEvent)
{
    window.addEventListener(
        "deviceorientation",
        e =>
        {
            if(callState.status !== "active" && callState.status !== "incoming")
                return;

            const avatar = $("callAvatarBig");

            if(!avatar)
                return;

            const tiltX = Math.max(-10,Math.min(10,(e.beta || 0) - 45)) / 2;
            const tiltY = Math.max(-10,Math.min(10,e.gamma || 0)) / 2;

            avatar.style.transform =
                `translate(${tiltY}px,${tiltX}px)`;
        }
    );
}


/* =========================================================
   INDEXEDDB CLIENT CACHE ENGINE
========================================================= */

let clientDBPromise = null;

function clientDBOpen()
{
    /* One shared connection -- previously every get/set opened a
       fresh IndexedDB connection that was never closed. */
    if(clientDBPromise)
        return clientDBPromise;

    clientDBPromise = new Promise(
        (resolve,reject) =>
        {
            const req = indexedDB.open("vnm-client-cache",1);

            req.onupgradeneeded =
                () => req.result.createObjectStore("kv");

            req.onsuccess = () =>
            {
                req.result.onversionchange =
                    () =>
                    {
                        req.result.close();
                        clientDBPromise = null;
                    };

                resolve(req.result);
            };

            req.onerror = () =>
            {
                clientDBPromise = null;
                reject(req.error);
            };
        }
    );

    return clientDBPromise;
}

/* v130: when IndexedDB is unavailable (private mode, blocked storage, some WebViews) the offline queue used to vanish silently while the app
   still said "will send automatically". Keep a memory copy, and for the send queue also a localStorage copy, and read those when IndexedDB fails. */
const clientDBMem = new Map();
const CLIENT_DB_LS_KEYS = { outboxMessages:"vn_fb_outbox" };

function clientDBFallbackGet(key)
{
    if(clientDBMem.has(key))
        return clientDBMem.get(key);

    try
    {
        const ls = CLIENT_DB_LS_KEYS[key];

        if(ls)
        {
            const raw = localStorage.getItem(ls);

            if(raw)
                return JSON.parse(raw);
        }
    }
    catch(error) {}

    return null;
}

async function clientDBGet(key)
{
    try
    {
        const db = await clientDBOpen();

        return await new Promise(
            (resolve,reject) =>
            {
                const tx = db.transaction("kv","readonly");
                const req = tx.objectStore("kv").get(key);
                req.onsuccess = () => resolve(req.result ?? null);
                req.onerror = () => reject(req.error);
            }
        );
    }
    catch(error)
    {
        return clientDBFallbackGet(key);
    }
}

async function clientDBSet(key,value)
{
    clientDBMem.set(key,value);

    try
    {
        const db = await clientDBOpen();

        await new Promise(
            (resolve,reject) =>
            {
                const tx = db.transaction("kv","readwrite");
                tx.objectStore("kv").put(value,key);
                tx.oncomplete = resolve;
                tx.onerror = () => reject(tx.error);
            }
        );

        try { if(CLIENT_DB_LS_KEYS[key]) localStorage.removeItem(CLIENT_DB_LS_KEYS[key]); } catch(error) {}
    }
    catch(error)
    {
        try
        {
            if(CLIENT_DB_LS_KEYS[key])
                localStorage.setItem(CLIENT_DB_LS_KEYS[key],JSON.stringify(value));
        }
        catch(storageError) {}
    }
}

async function clientDBDelete(key)
{
    try
    {
        const db = await clientDBOpen();

        await new Promise(
            (resolve,reject) =>
            {
                const tx = db.transaction("kv","readwrite");
                tx.objectStore("kv").delete(key);
                tx.oncomplete = resolve;
                tx.onerror = () => reject(tx.error);
            }
        );
    }
    catch(error) {}
}

/* =========================================================
   VN v11: ON-DEVICE MESSAGE ARCHIVE
   Keeps up to 1000 confirmed messages per chat (30 chats) in
   IndexedDB so scrolling up / re-opening a chat costs no
   Supabase requests. Invariant: the archive is ONE contiguous
   window of history; any gap resets it, so history can never
   show holes. Edits/unsends are re-synced with a single small
   query the first time you scroll beyond the loaded page.
========================================================= */

const LOCAL_ARCHIVE_LIMIT = 1000;
const LOCAL_ARCHIVE_MAX_CHATS = 30;

const archiveMem = new Map();
const archiveSaveTimers = new Map();
const archiveSynced = new Map();

function archiveKey(id)
{
    return `archive:${currentProfile?.id}:${id}`;
}

function archiveIndexKey()
{
    return `archive-index:${currentProfile?.id}`;
}

function archiveMs(row)
{
    return Date.parse(row.created_at) || 0;
}

function archiveClean(message)
{
    const copy = { ...message };

    for(const key of Object.keys(copy))
        if(key.startsWith("_"))
            delete copy[key];

    return copy;
}

async function archiveLoad(id)
{
    if(archiveMem.has(id))
        return archiveMem.get(id);

    const stored = await clientDBGet(archiveKey(id));

    if(!archiveMem.has(id))
        archiveMem.set(
            id,
            stored && Array.isArray(stored.rows)
                ? stored
                : { rows:[], syncedAt:Date.now() }
        );

    /* Keep RAM small on phones: only a few archives stay in memory
       (the rest live on disk and are re-read when needed). */
    while(archiveMem.size > 6)
    {
        const oldest = archiveMem.keys().next().value;

        if(oldest === id || archiveSaveTimers.has(oldest))
            break;

        archiveMem.delete(oldest);
    }

    return archiveMem.get(id);
}

function archiveSave(id)
{
    clearTimeout(archiveSaveTimers.get(id));

    archiveSaveTimers.set(
        id,
        setTimeout(
            async () =>
            {
                archiveSaveTimers.delete(id);

                const archive = archiveMem.get(id);

                if(!archive || !currentProfile)
                    return;

                await clientDBSet(archiveKey(id),archive);

                let index =
                    (await clientDBGet(archiveIndexKey())) || [];

                index = index.filter(x => x !== id);

                index.push(id);

                while(index.length > LOCAL_ARCHIVE_MAX_CHATS)
                {
                    const old = index.shift();

                    archiveMem.delete(old);

                    await clientDBDelete(archiveKey(old));
                }

                await clientDBSet(archiveIndexKey(),index);
            },
            1500
        )
    );
}

function archiveMergeRows(archive,incoming)
{
    const byId = new Map(archive.rows.map(r => [r.id,r]));

    for(const row of incoming)
        byId.set(row.id,row);

    archive.rows =
        Array.from(byId.values())
            .sort((a,b) => archiveMs(a) - archiveMs(b))
            .slice(-LOCAL_ARCHIVE_LIMIT);
}

/* Call with every freshly fetched NEWEST page of a chat. */
async function archiveAbsorbFresh(id,fresh)
{
    try
    {
        if(!currentProfile || !id || !fresh?.length)
            return;

        const archive = await archiveLoad(id);

        const incoming =
            fresh
                .filter(m => m && m.id && !String(m.id).startsWith("local-") && !m._pending)
                .map(archiveClean);

        if(!incoming.length)
            return;

        if(archive.rows.length)
        {
            const have = new Set(archive.rows.map(r => r.id));

            const overlaps = incoming.some(m => have.has(m.id));

            const adjoins =
                archiveMs(incoming[0]) <=
                archiveMs(archive.rows[archive.rows.length - 1]);

            /* Missed more messages than one page: the old window no
               longer touches the new one. Start over rather than
               leave a hole in the middle of history. */
            if(!overlaps && !adjoins)
            {
                archive.rows = [];

                archive.syncedAt = Date.now();
            }
        }

        archiveMergeRows(archive,incoming);

        archiveSynced.delete(id);

        archiveSave(id);
    }
    catch(error) {}
}

/* Edits and unsends since we last looked: one small query. */
function archiveEnsureSynced(id)
{
    if(archiveSynced.has(id))
        return archiveSynced.get(id);

    const promise =
        (async () =>
        {
            const archive = await archiveLoad(id);

            if(!archive.rows.length)
                return;

            const since =
                new Date(Math.max(0,(archive.syncedAt || 0) - 60000)).toISOString();

            const request =
                supabaseClient
                    .from("messages")
                    .select("*")
                    .eq("conversation_id",id)
                    .gte("created_at",archive.rows[0].created_at)
                    .or(`is_deleted.eq.true,edited_at.gt.${since}`)
                    .limit(300);

            const result =
                await Promise.race(
                    [
                        request,
                        new Promise(resolve => setTimeout(() => resolve({ error:{ message:"timeout" } }),5000))
                    ]
                );

            if(result.error)
            {
                archiveSynced.delete(id);

                return;
            }

            const known = new Set(archive.rows.map(r => r.id));

            const changed =
                (result.data || [])
                    .filter(r => known.has(r.id))
                    .map(archiveClean);

            if(changed.length)
                archiveMergeRows(archive,changed);

            archive.syncedAt = Date.now();

            archiveSave(id);
        })().catch(() => archiveSynced.delete(id));

    archiveSynced.set(id,promise);

    return promise;
}

/*
 * One page of messages older than `beforeCreatedAt`, newest first
 * (same shape the old server query returned). Served from the
 * on-device archive when it covers the range; otherwise from
 * Supabase, and the archive is then extended with what came back.
 */
const OLDER_PAGE_SIZE = 80;
const OLDER_SERVER_CHUNK = 200;

/*
 * Rows already fetched from the server but not yet shown. One request
 * pulls OLDER_SERVER_CHUNK rows and several scroll-ups are then served
 * from memory, so reading back through 1000 messages costs ~5 requests
 * instead of 25. Cleared whenever a chat is opened.
 */
const olderBuffers = new Map();   /* conversationId -> { rows:[newest first], end:boolean } */

async function fetchOlderMessagesPage(conversationId,beforeCreatedAt)
{
    const beforeMs = Date.parse(beforeCreatedAt) || 0;

    try
    {
        const archive = await archiveLoad(conversationId);

        if(
            archive.rows.length &&
            beforeMs <= archiveMs(archive.rows[archive.rows.length - 1]) + 1
        )
        {
            await archiveEnsureSynced(conversationId);

            const older =
                archive.rows.filter(r => archiveMs(r) < beforeMs);

            if(older.length >= OLDER_PAGE_SIZE)
                return {
                    data:older.slice(-OLDER_PAGE_SIZE).reverse(),
                    error:null,
                    hasMore:true
                };
        }
    }
    catch(error) {}

    let entry =
        olderBuffers.get(conversationId) || { rows:[],end:false };

    entry.rows =
        entry.rows.filter(r => archiveMs(r) < beforeMs);

    if(entry.rows.length < OLDER_PAGE_SIZE && !entry.end)
    {
        const cursor =
            entry.rows.length
                ? entry.rows[entry.rows.length - 1].created_at
                : beforeCreatedAt;

        const result =
            await supabaseClient
                .from("messages")
                .select("*")
                .eq("conversation_id",conversationId)
                .lt("created_at",cursor)
                .order("created_at",{ ascending:false })
                .limit(OLDER_SERVER_CHUNK);

        if(result.error)
            return result;

        const got = result.data || [];

        entry.rows = entry.rows.concat(got);

        if(got.length < OLDER_SERVER_CHUNK)
            entry.end = true;

        if(got.length)
            archiveAbsorbOlder(conversationId,got,beforeMs);
    }

    const page = entry.rows.slice(0,OLDER_PAGE_SIZE);

    entry.rows = entry.rows.slice(OLDER_PAGE_SIZE);

    olderBuffers.set(conversationId,entry);

    return {
        data:page,
        error:null,
        hasMore:entry.rows.length > 0 || !entry.end
    };
}

async function archiveAbsorbOlder(id,page,beforeMs)
{
    try
    {
        const archive = await archiveLoad(id);

        if(!archive.rows.length)
            return;

        /* Only extend when the page touches the archive's window. */
        if(beforeMs > archiveMs(archive.rows[0]) + 1 && beforeMs > archiveMs(archive.rows[archive.rows.length - 1]) + 1)
            return;

        archiveMergeRows(
            archive,
            page.filter(m => m && m.id).map(archiveClean)
        );

        archiveSave(id);
    }
    catch(error) {}
}

function archiveDrop(id)
{
    if(!id)
        return;

    clearTimeout(archiveSaveTimers.get(id));

    archiveSaveTimers.delete(id);

    archiveMem.delete(id);

    archiveSynced.delete(id);

    clientDBDelete(archiveKey(id));
}


function closeChat()
{
    snapshotChatCache();

    openConversationToken++;

    $("chatView")
        .classList.remove("show");

    currentConversation = null;

    currentOtherUser = null;

    currentMessages = [];

    replyToMessage = null;

    /* Leaving the chat: drop an in-progress edit, selection and any
       open popover, and don't carry the typed text into the next chat
       (drafts are saved separately by upgrade.js). */
    endEditMode(false);

    try { stopTyping(); } catch(error) {}
    clearTimeout(typingTimer);
    isCurrentlyTyping = false;
    try { vnShowTyping(false); } catch(error) {}

    if(window.VNUpgrade && typeof window.VNUpgrade.exitSelectionMode === "function")
        window.VNUpgrade.exitSelectionMode();

    VNUI.closePopover();

    const messageInputEl = $("messageInput");

    if(messageInputEl)
    {
        messageInputEl.value = "";

        messageInputEl.style.height = "";
    }

    $("messages").innerHTML = "";

    $("replyBar")
        .classList.remove("show");

    closeChatDropdown();

    removeConversationRealtime();
}


/* =========================================================
   CHAT OVERFLOW / THREE-DOT MENU
========================================================= */

function toggleChatDropdown()
{
    $("chatDropdown")
        .classList.toggle("show");
}


function closeChatDropdown()
{
    $("chatDropdown")
        .classList.remove("show");
}


$("chatMenuBtn")
.addEventListener(
    "click",
    event =>
    {
        event.stopPropagation();

        toggleChatDropdown();
    }
);


document.addEventListener(
    "click",
    event =>
    {
        const wrap =
            $("chatDropdown");

        if(!wrap)
            return;

        if(
            wrap.classList.contains("show") &&
            !event.target.closest(".chat-menu-wrap")
        )
        {
            closeChatDropdown();
        }
    }
);


function openContactInfo()
{
    if(!currentOtherUser)
    {
        showToast(
            "No contact info for this conversation."
        );

        return;
    }

    const user = currentOtherUser;
    const name =
        user.display_name ||
        user.username ||
        "Contact";

    const avatar = $("contactInfoAvatar");

    avatar.innerHTML = "";

    if(user.avatar_url)
    {
        const image = document.createElement("img");
        image.src = user.avatar_url;
        image.alt = name;
        avatar.appendChild(image);
    }
    else
    {
        avatar.textContent = initials(name);
    }

    $("contactInfoName").textContent = name;

    $("contactInfoUsername").textContent =
        user.username
            ? "@" + user.username
            : "No username";

    const status = $("contactInfoStatus");
    const contactPres = presenceTier(user);

    status.classList.toggle(
        "online",
        contactPres.tier === "online"
    );

    status.classList.toggle(
        "recent",
        contactPres.tier === "recent"
    );

    status.textContent =
        contactPres.label;

    $("contactInfoBio").textContent =
        user.bio ||
        "No bio set";

    $("contactInfoModal")
        .classList.add("show");

    $("contactInfoModal")
        .setAttribute("aria-hidden","false");
}


function closeContactInfo()
{
    $("contactInfoModal")
        .classList.remove("show");

    $("contactInfoModal")
        .setAttribute("aria-hidden","true");
}


$("viewContactOption")
.addEventListener(
    "click",
    () =>
    {
        closeChatDropdown();
        openContactInfo();
    }
);


$("closeContactInfoModal")
.addEventListener(
    "click",
    closeContactInfo
);


$("contactInfoModal")
.addEventListener(
    "click",
    event =>
    {
        if(event.target === $("contactInfoModal"))
            closeContactInfo();
    }
);


$("contactInfoVoiceBtn")
.addEventListener(
    "click",
    () =>
    {
        closeContactInfo();
        startCall("voice");
    }
);


$("contactInfoVideoBtn")
.addEventListener(
    "click",
    () =>
    {
        closeContactInfo();
        startCall("video");
    }
);


document.addEventListener(
    "keydown",
    event =>
    {
        if(
            event.key === "Escape" &&
            $("contactInfoModal")
                .classList.contains("show")
        )
        {
            closeContactInfo();
        }
    }
);


$("muteChatOption")
.addEventListener(
    "click",
    () =>
    {
        closeChatDropdown();

        if(!currentConversation)
            return;

        toggleMuteConversation(currentConversation.id);
    }
);


$("chatUserInfo")
.addEventListener(
    "click",
    () =>
    {
        $("viewContactOption").click();
    }
);


/* =========================================================
   CLEAR CHAT
========================================================= */

$("clearChatOption")
.addEventListener(
    "click",
    async () =>
    {
        closeChatDropdown();

        await clearChat();
    }
);


$("trimChatOption")
?.addEventListener(
    "click",
    async () =>
    {
        closeChatDropdown();

        await trimChatToLast(20);
    }
);


/*
 * Deletes every message in the open conversation except the most
 * recent `keepCount`, for everyone (same server-side delete as
 * Clear chat, just scoped by created_at instead of wiping the
 * whole table). Any attachments on the trimmed-away messages are
 * removed from storage too, same as a normal unsend/delete.
 */
async function trimChatToLast(keepCount)
{
    if(!currentConversation)
        return;

    archiveDrop(currentConversation.id);

    const { data:recent,error:recentError } =
        await supabaseClient
            .from("messages")
            .select("id")
            .eq(
                "conversation_id",
                currentConversation.id
            )
            .order(
                "created_at",
                { ascending:false }
            )
            .limit(keepCount);

    if(recentError)
    {
        console.error(recentError);

        showToast(
            "Could not trim chat."
        );

        return;
    }

    const keepIds =
        (recent || []).map(m => m.id);

    if(keepIds.length < keepCount)
    {
        showToast(
            `This chat has ${keepIds.length} or fewer messages -- nothing to trim.`
        );

        return;
    }

    if(
        !(await VNUI.confirm({
            title:"Trim chat history?",
            message:`Everything except the most recent ${keepCount} messages will be deleted for everyone. This can't be undone.`,
            confirmText:"Delete older messages",
            danger:true
        }))
    )
        return;

    const { data:removed,error } =
        await supabaseClient
            .from("messages")
            .delete()
            .eq(
                "conversation_id",
                currentConversation.id
            )
            .not(
                "id",
                "in",
                `(${keepIds.join(",")})`
            )
            .select("id,attachment_url");

    if(error)
    {
        console.error(error);

        showToast(
            "Could not trim chat."
        );

        return;
    }

    await Promise.all(
        (removed || [])
            .filter(m => m.attachment_url)
            .map(m => removeStorageFileByUrl(m.attachment_url))
    );

    if(currentConversation)
        await loadMessages();

    showToast(
        `Kept the last ${keepCount} messages.`
    );

    loadConversations();
}


async function clearChat()
{
    if(!currentConversation)
        return;

    archiveDrop(currentConversation.id);

    if(
        !(await VNUI.confirm({
            title:"Clear this chat?",
            message:"All messages in this conversation will be permanently deleted for everyone.",
            confirmText:"Clear chat",
            danger:true
        }))
    )
        return;

    const { error } =
        await supabaseClient
            .from("messages")
            .delete()
            .eq(
                "conversation_id",
                currentConversation.id
            );

    if(error)
    {
        console.error(error);

        showToast(
            "Could not clear chat."
        );

        return;
    }

    currentMessages = [];

    renderMessages();

    showToast(
        "Chat cleared."
    );

    loadConversations();
}


/* =========================================================
   DELETE CONVERSATION
========================================================= */

$("deleteChatOption")
.addEventListener(
    "click",
    async () =>
    {
        closeChatDropdown();

        await deleteConversation();
    }
);


async function deleteConversation()
{
    if(!currentConversation)
        return;

    archiveDrop(currentConversation.id);

    if(
        !(await VNUI.confirm({
            title:"Delete conversation?",
            message:"It will be removed from your chat list along with all of its messages.",
            confirmText:"Delete",
            danger:true
        }))
    )
        return;

    const conversationId =
        currentConversation.id;

    await supabaseClient
        .from("messages")
        .delete()
        .eq(
            "conversation_id",
            conversationId
        );

    await supabaseClient
        .from("conversation_members")
        .delete()
        .eq(
            "conversation_id",
            conversationId
        );

    const { error } =
        await supabaseClient
            .from("conversations")
            .delete()
            .eq(
                "id",
                conversationId
            );

    if(error)
    {
        console.error(error);

        showToast(
            "Could not delete conversation."
        );

        return;
    }

    showToast(
        "Conversation deleted."
    );

    closeChat();

    loadConversations();
}


/* =========================================================
   LOAD MESSAGES
========================================================= */

/*
 * PAGINATION
 *
 * loadMessages() used to always pull the most recent 500 messages
 * and renderMessages() always did a full innerHTML="" + rebuild of
 * every one of them. Opening a long-running chat meant fetching and
 * laying out up to 500 DOM nodes before anything was interactive,
 * and it happened again on every reconnect -- this was the main
 * cause of the app feeling laggy in chats with a lot of history.
 * Now only the most recent MESSAGES_PAGE_SIZE are fetched up front;
 * older messages are fetched a page at a time as the user actually
 * scrolls up towards them (see loadOlderMessages()).
 */
const MESSAGES_PAGE_SIZE = 40;

let hasMoreOlderMessages = true;
let loadingOlderMessages = false;

function messageSignature(m)
{
    return `${m.id}|${m.edited_at || ""}|${m.is_deleted ? 1 : 0}|${(m.content || "").length}`;
}

/* v130: a chat reload (realtime reconnect, catch-up, reopening) replaces the message list with what the server has. A message that is still
   waiting in the send queue is not on the server yet, so keep its bubble (or its red "tap to retry" one) instead of making it vanish. */
async function loadMessages()
{
    const cid = currentConversation && currentConversation.id;

    const keep = cid
        ? currentMessages.filter(m => m && m._payload && (m._pending || m._failed) && String(m.id).startsWith("local-") && m.conversation_id === cid)
        : [];

    await loadMessagesCore();

    if(!keep.length || !currentConversation || currentConversation.id !== cid)
        return;

    let added = false;

    keep.forEach(k =>
    {
        if(!currentMessages.some(x => x.id === k.id || x.id === k._payload.id))
        {
            currentMessages.push(k);
            added = true;
        }
    });

    if(added)
        renderMessages();
}

async function loadMessagesCore()
{
    if(!currentConversation)
        return;

    const conversationId =
        currentConversation.id;

    const stillHere =
        () => currentConversation?.id === conversationId;

    hasMoreOlderMessages = true;
    loadingOlderMessages = false;

    olderBuffers.clear();

    /* 1. Paint instantly from the cache when we have one. */
    const cached =
        await readChatCache(conversationId);

    if(!stillHere())
        return;

    let paintedFromCache = false;

    if(cached?.messages?.length)
    {
        currentMessages =
            cached.messages.slice();

        reactionsByMessage =
            Object.fromEntries(
                Object.entries(cached.reactions || {}).map(
                    ([mid,byEmoji]) =>
                        [mid,arraysToSetMap(byEmoji)]
                )
            );

        deliveriesByMessage =
            arraysToSetMap(cached.deliveries);

        readsByMessage =
            arraysToSetMap(cached.reads);

        hasMoreOlderMessages =
            cached.hasMore !== false;

        renderMessages();

        paintedFromCache = true;
    }
    else
    {
        $("messages").innerHTML =
            skeletonRowsHTML(5,true);
    }

    /* 2. Revalidate against the server. */
    const { data,error } =
        await supabaseClient
            .from("messages")
            .select("*")
            .eq(
                "conversation_id",
                conversationId
            )
            .order(
                "created_at",
                {
                    ascending:false
                }
            )
            .limit(MESSAGES_PAGE_SIZE);

    if(error)
    {
        console.error(error);

        if(!paintedFromCache)
            showToast(
                "Could not load messages."
            );

        return;
    }

    if(!stillHere())
        return;

    const fresh =
        (data || [])
            .slice()
            .reverse();

    const freshHasMore =
        (data || []).length === MESSAGES_PAGE_SIZE;

    archiveAbsorbFresh(conversationId,fresh);

    if(!paintedFromCache)
    {
        currentMessages = fresh;

        hasMoreOlderMessages = freshHasMore;

        await Promise.all(
            [
                loadReactions(),
                loadReceipts()
            ]
        );

        if(!stillHere())
            return;

        renderMessages();
    }
    else
    {
        /*
         * Find where the cached conversation ends inside the fresh
         * page. If everything up to there is unchanged, only new
         * messages arrived: append them (animated) instead of
         * rebuilding the list. Anything else (an edit, an unsend, or
         * a long gap) falls back to one clean re-render.
         */
        const lastKnown =
            currentMessages[currentMessages.length - 1];

        const at =
            fresh.findIndex(m => m.id === lastKnown.id);

        let onlyAppended = false;

        if(at >= 0)
        {
            const knownTail =
                currentMessages.slice(currentMessages.length - (at + 1));

            onlyAppended =
                knownTail.length === at + 1 &&
                knownTail.every(
                    (m,i) =>
                        messageSignature(m) === messageSignature(fresh[i])
                );
        }

        if(onlyAppended)
        {
            hasMoreOlderMessages =
                cached.hasMore !== false;

            for(const message of fresh.slice(at + 1))
                addLocalMessage(message);
        }
        else
        {
            currentMessages = fresh;

            hasMoreOlderMessages = freshHasMore;

            renderMessages();
        }

        await Promise.all(
            [
                loadReactions(),
                loadReceipts()
            ]
        );

        if(!stillHere())
            return;

        /* Patch ticks and reaction chips in place: no rebuild. */
        refreshAllReactionsDOM();

        refreshAllStatusesDOM();
    }

    storeChatCache(
        conversationId,
        currentMessages,
        hasMoreOlderMessages,
        true
    );

    markMessagesRead();
}


/*
 * Fetches the next page of older messages (before whatever is
 * currently the oldest loaded one) and prepends them to the top of
 * the conversation, preserving the user's scroll position so the
 * view doesn't jump. Triggered by scrolling near the top of
 * #messages -- see the scroll listener below.
 */
/* How close to the top (px) the view gets before the next page is requested:
   about one screen, so the older page is usually in place before the user
   gets there and scrolling never stalls. */
function olderLoadThreshold()
{
    const container = $("messages");

    return Math.max(600,(container?.clientHeight || 0) * 1.25);
}

async function loadOlderMessages()
{
    if(
        !currentConversation ||
        loadingOlderMessages ||
        !hasMoreOlderMessages ||
        !currentMessages.length ||
        initialScrollSettling
    )
        return;

    const oldest =
        currentMessages[0];

    const olderConversationId =
        currentConversation.id;

    loadingOlderMessages = true;

    const container =
        $("messages");

    let again = false;

    try
    {
        const result =
            await fetchOlderMessagesPage(
                olderConversationId,
                oldest.created_at
            );

        const { data,error } = result;

        if(error)
        {
            console.warn("Older messages could not be loaded:",error.message || error);

            return;
        }

        /* The user may have switched chats while this page was in
           flight -- never splice another chat's history into the
           one now on screen. */
        if(currentConversation?.id !== olderConversationId)
            return;

        const olderBatch =
            (data || [])
                .slice()
                .reverse()
                .filter(m => !currentMessages.some(x => x.id === m.id));

        hasMoreOlderMessages =
            result.hasMore !== undefined
                ? result.hasMore
                : (data || []).length >= OLDER_PAGE_SIZE;

        if(!olderBatch.length)
            return;

        currentMessages =
            olderBatch.concat(currentMessages);

        const newIds =
            olderBatch.map(m => m.id);

        /* Only the new page is looked up (reactions + ticks), not the
           whole history again. */
        await Promise.all(
            [
                loadReactions(newIds),
                loadReceipts(newIds)
            ]
        );

        if(currentConversation?.id !== olderConversationId)
            return;

        const fragment =
            document.createDocumentFragment();

        for(const message of olderBatch)
            fragment.appendChild(
                createMessageElement(message)
            );

        // Same reasoning as renderMessages(): while content-visibility is
        // active, off-screen rows report a guessed height, not their real
        // one -- so measure with real layout, restore the perf mode after.
        container.classList.remove("virtualize");

        const prevScrollHeight =
            container.scrollHeight;

        const prevScrollTop =
            container.scrollTop;

        container.insertBefore(
            fragment,
            container.firstChild
        );

        container.scrollTop =
            prevScrollTop +
            (container.scrollHeight - prevScrollHeight);

        again =
            hasMoreOlderMessages &&
            container.scrollTop < olderLoadThreshold();
    }
    finally
    {
        requestAnimationFrame(
            () =>
                container.classList.add("virtualize")
        );

        loadingOlderMessages = false;

        /* Short page / tall screen: keep filling until the user has
           more than a screen of history above them. */
        if(again)
            setTimeout(loadOlderMessages,60);
    }
}


let reactionLoadSeq = 0;

/*
 * Reaction / receipt lookups.
 *
 *  - Chunked: ids go in the URL (`in.(...)`), so one query for 1000
 *    messages produced a ~40 KB address that the API gateway refuses.
 *    Now at most CHUNK ids per request.
 *  - Incremental: pass the ids of a freshly loaded page and only those
 *    are fetched and merged in.
 *  - Bounded refresh: a full refresh (realtime events) only re-reads the
 *    newest RECENT_SYNC messages, where ticks and reactions actually change.
 *  - Ticks are only needed for messages I sent and that aren't already
 *    marked read, so receipts skip everything else.
 */
const LOOKUP_CHUNK = 100;
const RECENT_SYNC = 150;

async function fetchRowsInChunks(table,columns,column,ids)
{
    const chunks = [];

    for(let i = 0; i < ids.length; i += LOOKUP_CHUNK)
        chunks.push(ids.slice(i,i + LOOKUP_CHUNK));

    const results =
        await Promise.all(
            chunks.map(
                chunk =>
                    supabaseClient
                        .from(table)
                        .select(columns)
                        .in(column,chunk)
            )
        );

    const rows = [];

    for(const result of results)
    {
        if(result.error)
        {
            console.warn(`${table} lookup failed:`,result.error.message || result.error);

            return null;
        }

        rows.push(...(result.data || []));
    }

    return rows;
}

const realIds =
    list => list.filter(id => id && !String(id).startsWith("local-"));

async function loadReactions(onlyIds)
{
    const incremental = Array.isArray(onlyIds);

    const seq = incremental ? reactionLoadSeq : ++reactionLoadSeq;

    const conversationId = currentConversation?.id;

    if(!currentMessages.length)
    {
        if(!incremental)
            reactionsByMessage = {};

        return;
    }

    /* Optimistic "local-…" ids aren't UUIDs -- sending them in the
       query makes Postgres reject the whole request. */
    const replaceAll =
        !incremental && currentMessages.length <= RECENT_SYNC;

    const ids =
        realIds(
            incremental
                ? onlyIds
                : currentMessages.slice(-RECENT_SYNC).map(m => m.id)
        );

    if(!ids.length)
        return;

    const rows =
        await fetchRowsInChunks(
            "message_reactions",
            "message_id,user_id,reaction",
            "message_id",
            ids
        );

    if(!rows)
        return;

    /* A newer load started, or the chat changed, while this one was in flight. */
    if(seq !== reactionLoadSeq || conversationId !== currentConversation?.id)
        return;

    /* Build the new state off to the side and swap it in once,
       instead of blanking reactionsByMessage up front. */
    const next = replaceAll ? {} : { ...reactionsByMessage };

    if(!replaceAll)
        for(const id of ids)
            delete next[id];

    for(const row of rows)
        setReactionIn(next,row.message_id,row.reaction,row.user_id,true);

    /* Lay any not-yet-confirmed local changes over the server data. */
    for(const [key,op] of pendingReactionOps)
    {
        const cut = key.indexOf("|");

        setReactionIn(
            next,
            key.slice(0,cut),
            key.slice(cut + 1),
            currentProfile.id,
            op === "add"
        );
    }

    reactionsByMessage = next;
}


let receiptLoadSeq = 0;

async function loadReceipts(onlyIds)
{
    const incremental = Array.isArray(onlyIds);

    const seq = incremental ? receiptLoadSeq : ++receiptLoadSeq;

    const conversationId = currentConversation?.id;

    if(!currentMessages.length)
    {
        if(!incremental)
        {
            deliveriesByMessage = {};
            readsByMessage = {};
        }

        return;
    }

    const wanted = incremental ? new Set(onlyIds) : null;

    const pool =
        incremental
            ? currentMessages.filter(m => wanted.has(m.id))
            : currentMessages.slice(-RECENT_SYNC);

    const ids =
        realIds(
            pool
                .filter(m => m.sender_id === currentProfile?.id && !m.is_read)
                .map(m => m.id)
        );

    if(!ids.length)
        return;

    const [deliveries,reads] =
        await Promise.all(
            [
                fetchRowsInChunks("message_deliveries","message_id,user_id","message_id",ids),
                fetchRowsInChunks("message_reads","message_id,user_id","message_id",ids)
            ]
        );

    if(!deliveries || !reads)
        return;

    /* A newer load (or a chat switch) superseded this one. */
    if(seq !== receiptLoadSeq || conversationId !== currentConversation?.id)
        return;

    const nextDeliveries =
        currentMessages.length <= RECENT_SYNC && !incremental ? {} : { ...deliveriesByMessage };

    const nextReads =
        currentMessages.length <= RECENT_SYNC && !incremental ? {} : { ...readsByMessage };

    for(const id of ids)
    {
        delete nextDeliveries[id];
        delete nextReads[id];
    }

    for(const row of deliveries)
    {
        if(!nextDeliveries[row.message_id])
            nextDeliveries[row.message_id] = new Set();

        nextDeliveries[row.message_id].add(row.user_id);
    }

    for(const row of reads)
    {
        if(!nextReads[row.message_id])
            nextReads[row.message_id] = new Set();

        nextReads[row.message_id].add(row.user_id);
    }

    deliveriesByMessage = nextDeliveries;
    readsByMessage = nextReads;
}


/*
 * Multiple reaction/read/delivery events can arrive in a quick
 * burst (e.g. opening a group chat marks several messages read
 * at once). Debouncing collapses a burst into a single refetch
 * + a couple of small DOM patches, instead of one full DB round
 * trip and reflow per event.
 */

let reactionRefreshTimer = null;

function scheduleReactionRefresh()
{
    clearTimeout(reactionRefreshTimer);

    reactionRefreshTimer =
        setTimeout(
            async () =>
            {
                await loadReactions();

                refreshAllReactionsDOM();
            },
            150
        );
}

let receiptRefreshTimer = null;

/* v94: a read/delivery row that arrives over realtime is applied to the tick straight away (no database round trip).
   The debounced full refresh below still runs afterwards, only to reconcile. */
function applyReceiptRealtime(kind,payload)
{
    const row = payload && (payload.new && payload.new.message_id ? payload.new : payload.old);

    if(!row || !row.message_id || !row.user_id)
        return;

    const id = row.message_id;

    if(!currentMessages.some(m => m.id === id))
        return;

    const removed = payload.eventType === "DELETE";

    const bucket = (map,key) => map[key] || (map[key] = new Set());

    if(kind === "read")
    {
        if(removed)
            readsByMessage[id]?.delete(row.user_id);
        else
        {
            bucket(readsByMessage,id).add(row.user_id);
            bucket(deliveriesByMessage,id).add(row.user_id);   /* a read message was delivered */
        }
    }
    else if(removed)
        deliveriesByMessage[id]?.delete(row.user_id);
    else
        bucket(deliveriesByMessage,id).add(row.user_id);

    updateMessageStatusDOM(id);

    scheduleReceiptRefresh(id,1800);
}

function scheduleReceiptRefresh(messageId,delay)
{
    /* These subscriptions aren't filtered by conversation (the
       database is open to every client), so ignore events for
       messages that aren't in the chat on screen. */
    if(
        messageId &&
        !currentMessages.some(m => m.id === messageId)
    )
        return;

    clearTimeout(receiptRefreshTimer);

    receiptRefreshTimer =
        setTimeout(
            async () =>
            {
                await loadReceipts();

                refreshAllStatusesDOM();
            },
            delay || 150
        );
}


/* =========================================================
   RENDER MESSAGES
========================================================= */

/*
 * Targeted updates -- used by the reaction/read/delivery realtime
 * handlers so a single incoming event only patches the small bit
 * of DOM that actually changed (a tick, a reaction chip row) 
 * instead of destroying and rebuilding every message bubble.
 * Rebuilding the whole list on every event was reloading every
 * image/video/YouTube-Vimeo iframe each time, which is what made
 * the chat feel laggy/stuttery.
 */

/*
 * Keeps a bubble's reaction chips in sync with reactionsByMessage by
 * patching the existing chips (add / update / remove) rather than
 * tearing the whole row down. Only chips that are genuinely new play
 * the "pop" animation, and the row always sits between the timestamp
 * and the action icons (it used to jump below the icons after any update).
 */
function syncReactionsRow(bubble,messageId,animateNew)
{
    const data = reactionsByMessage[messageId];

    const emojis =
        data
            ? Object.keys(data).filter(e => data[e].size)
            : [];

    let rowEl =
        bubble.querySelector(":scope > .reactions");

    if(!emojis.length)
    {
        if(rowEl)
            rowEl.remove();

        return null;
    }

    if(!rowEl)
    {
        rowEl = document.createElement("div");

        rowEl.className = "reactions";

        const menu =
            bubble.querySelector(":scope > .message-menu");

        if(menu)
            bubble.insertBefore(rowEl,menu);
        else
            bubble.appendChild(rowEl);
    }

    const existing = new Map();

    rowEl
        .querySelectorAll(".reaction")
        .forEach(chip => existing.set(chip.dataset.emoji,chip));

    for(const [emoji,chip] of existing)
        if(!emojis.includes(emoji))
            chip.remove();

    emojis.forEach(
        (emoji,index) =>
        {
            const users = data[emoji];

            let chip = existing.get(emoji);

            if(!chip)
            {
                chip = document.createElement("button");

                chip.type = "button";

                chip.dataset.emoji = emoji;

                chip.className = "reaction";

                if(animateNew)
                {
                    chip.classList.add("pop");

                    chip.addEventListener(
                        "animationend",
                        () => chip.classList.remove("pop"),
                        { once:true }
                    );
                }

                chip.onclick =
                    (event) =>
                    {
                        event.stopPropagation();

                        const message =
                            currentMessages.find(m => m.id === messageId);

                        if(message)
                            addReaction(message,emoji);
                    };
            }

            const mine = users.has(currentProfile.id);

            chip.classList.toggle("mine",mine);

            chip.setAttribute("aria-pressed",mine ? "true" : "false");

            const label =
                emoji + (users.size > 1 ? ` ${users.size}` : "");

            if(chip.textContent !== label)
                chip.textContent = label;

            if(rowEl.children[index] !== chip)
                rowEl.insertBefore(
                    chip,
                    rowEl.children[index] || null
                );
        }
    );

    return rowEl;
}

function updateMessageReactionsDOM(messageId)
{
    const row =
        document.querySelector(
            `[data-message-id="${messageId}"]`
        );

    if(!row)
        return;

    const bubble =
        row.querySelector(".bubble");

    if(!bubble)
        return;

    syncReactionsRow(bubble,messageId,true);
}

function updateMessageStatusDOM(messageId)
{
    const row =
        document.querySelector(
            `[data-message-id="${messageId}"]`
        );

    if(!row)
        return;

    const status =
        row.querySelector(".message-status");

    if(!status)
        return;

    const message =
        currentMessages.find(
            m => m.id === messageId
        );

    const wasRead =
        message?.is_read ||
        (
            readsByMessage[messageId] &&
            readsByMessage[messageId].size > 0
        );

    const wasDelivered =
        deliveriesByMessage[messageId] &&
        deliveriesByMessage[messageId].size > 0;

    const previousText =
        status.textContent;

    if(wasRead)
    {
        status.textContent = " ✓✓";
        status.style.color = "#34b7f1";
    }
    else if(wasDelivered)
    {
        status.textContent = " ✓✓";
        status.style.color = "#8696a0";
    }
    else
    {
        status.textContent = " ✓";
        status.style.color = "#8696a0";
    }

    /* Small tactile confirmation when the tick actually advances
       (sent -> delivered -> read) so a status change that just
       happened via realtime feels immediate rather than a silent
       color swap the user might not notice. */
    if(
        previousText &&
        previousText !== status.textContent
    )
    {
        status.classList.remove("status-pop");
        void status.offsetWidth;
        status.classList.add("status-pop");
    }
}

function refreshAllReactionsDOM()
{
    for(const message of currentMessages)
        updateMessageReactionsDOM(message.id);
}

function refreshAllStatusesDOM()
{
    for(const message of currentMessages)
        updateMessageStatusDOM(message.id);
}


/*
 * BUG FIX: opening a chat used to land part-way up the conversation
 * instead of at the latest message.
 *
 * Two things were fighting the naive "append everything, then
 * requestAnimationFrame(() => scrollTop = scrollHeight)" approach:
 *
 *   1) .message-row uses `content-visibility:auto` so long histories
 *      stay smooth to scroll -- but that means every row that isn't
 *      already near the viewport is laid out using the CSS guess
 *      (contain-intrinsic-size) rather than its real height. Right
 *      after a full rebuild, EVERY row is "not near the viewport"
 *      (we're still sitting at scrollTop 0), so scrollHeight at that
 *      moment is built almost entirely from guesses, not real
 *      content -- landing the scroll well short of the true bottom.
 *   2) Images are lazy-loaded (src is only set once a row scrolls
 *      near view), so a message with a photo can still be network-
 *      loading its image well after we've already set scrollTop.
 *
 * The fix: keep every row fully, normally laid out (no
 * content-visibility guessing) while we settle on the initial
 * scroll position, only flipping on the perf optimization
 * (".virtualize") once we're confident scrollHeight reflects reality
 * -- and separately, re-stick to the bottom whenever a lazy image
 * finishes loading nearby (see the IntersectionObserver above).
 */
let messagesRenderGeneration = 0;

/* =========================================================
   DELETE FOR ME (plan81 4C-5)
   Hides a message on this device only -- nothing is sent to the
   server, so the other person keeps it. The ids live in
   localStorage per conversation and the undo toast in the message
   menu puts the message straight back.
========================================================= */
const HIDDEN_MESSAGES_CAP = 500;
const hiddenMessagesCache = new Map();

function hiddenMessagesKey(conversationId)
{
    return `vnm_hidden_${conversationId}`;
}

function hiddenMessageIds(conversationId)
{
    if(!conversationId)
        return new Set();

    /* Parsed once per conversation per session: renderMessages() asks
       this for every message, and JSON.parse in a hot loop is slow. */
    if(hiddenMessagesCache.has(conversationId))
        return hiddenMessagesCache.get(conversationId);

    let ids = new Set();

    try
    {
        const raw =
            JSON.parse(
                localStorage.getItem(
                    hiddenMessagesKey(conversationId)
                ) || "[]"
            );

        ids = new Set(
            Array.isArray(raw) ? raw : []
        );
    }
    catch(error)
    {
        ids = new Set();
    }

    hiddenMessagesCache.set(conversationId,ids);

    return ids;
}

function hiddenConversationIdFor(message)
{
    return message?.conversation_id || currentConversation?.id || "";
}

function isMessageHiddenForMe(message)
{
    if(!message?.id)
        return false;

    const conversationId =
        hiddenConversationIdFor(message);

    return !!conversationId &&
        hiddenMessageIds(conversationId).has(message.id);
}

function setMessageHiddenForMe(message,hidden)
{
    const conversationId =
        hiddenConversationIdFor(message);

    if(!message?.id || !conversationId)
        return false;

    const ids =
        hiddenMessageIds(conversationId);

    if(hidden)
        ids.add(message.id);
    else
        ids.delete(message.id);

    try
    {
        const keep =
            [...ids].slice(-HIDDEN_MESSAGES_CAP);

        localStorage.setItem(
            hiddenMessagesKey(conversationId),
            JSON.stringify(keep)
        );

        hiddenMessagesCache.set(
            conversationId,
            new Set(keep)
        );
    }
    catch(error)
    {
        return false;
    }

    return true;
}

function deleteMessageForMe(message)
{
    if(!setMessageHiddenForMe(message,true))
        return false;

    renderMessages();

    showUndoToast(
        "Message deleted for you.",
        "Undo",
        () =>
        {
            setMessageHiddenForMe(message,false);

            renderMessages();

            showToast("Message restored.","success");
        }
    );

    return true;
}

/*
 * REAL BUG FOUND: the scroll listener that triggers "load older
 * messages" (near the bottom of this file) fires on ANY native
 * "scroll" event once scrollTop < 120 -- and container.innerHTML=""
 * below resets scrollTop to 0, which itself dispatches a scroll
 * event. That fired loadOlderMessages() immediately on every chat
 * open, before settleInitialScroll() had ever pinned the view to the
 * bottom. loadOlderMessages() would then capture prevScrollTop as 0
 * (the pre-settle value), fetch and prepend a page of older messages,
 * and compute its own scroll-restore off that stale 0 -- landing
 * scrollTop wherever that math worked out to, not at the true bottom,
 * while both operations visibly fought over scrollTop in the
 * meantime. This flag makes the scroll listener ignore scroll events
 * for the duration of the initial settle, so loadOlderMessages() can
 * only ever fire from a real user scroll after the view has already
 * landed on the latest message.
 */
let initialScrollSettling = false;

function renderMessages()
{
    const container =
        $("messages");

    const generation =
        ++messagesRenderGeneration;

    initialScrollSettling = true;

    // Render with full, real layout first -- flip virtualization back
    // on only after we know the scroll position is correct.
    container.classList.remove("virtualize");

    container.innerHTML = "";

    if(typeof clearScrollBottomUnread === "function")
        clearScrollBottomUnread();

    if(typeof updateScrollBottomFab === "function")
        updateScrollBottomFab();

    const visibleMessages =
        currentMessages.filter(
            message => !isMessageHiddenForMe(message)
        );

    if(!visibleMessages.length)
    {
        container.innerHTML =
            currentMessages.length
                ? `<div class="empty">
                       <div class="empty-icon">🌸</div>
                       No messages to show.
                   </div>`
                : `<div class="empty">
                       <div class="empty-icon">🌸</div>
                       Start the conversation.
                   </div>`;

        initialScrollSettling = false;

        return;
    }

    for(const message of visibleMessages)
    {
        try
        {
            container.appendChild(
                createMessageElement(
                    message
                )
            );
        }
        catch(error)
        {
            /* One malformed message must never leave the whole chat
               blank (the container was just cleared above). Fall back
               to a plain, escaped bubble so the rest still render. */
            console.error("Could not render message:",message,error);

            const row =
                document.createElement("div");

            row.className = "message-row theirs";

            if(message?.id)
                row.dataset.messageId = message.id;

            const bubble =
                document.createElement("div");

            bubble.className = "bubble";

            const text =
                document.createElement("div");

            text.className = "message-text";

            text.textContent =
                vnPrettyContent(message?.content) ||
                "This message could not be shown.";

            bubble.appendChild(text);

            row.appendChild(bubble);

            container.appendChild(row);
        }
    }

    settleInitialScroll(
        container,
        generation
    );
}


/*
 * Re-pins the container to its own bottom on every animation frame
 * until scrollHeight has stopped changing for two consecutive frames
 * (content-visibility's intersection recalculation has settled), then
 * clears initialScrollSettling. Capped at maxFrames so a pathological
 * layout can't keep this running forever -- see the comment where
 * this is called from settleInitialScroll() for why it's needed.
 */
function pinToBottomUntilStable(container,generation,maxFrames)
{
    if(!maxFrames)
        maxFrames = 30;

    let lastHeight = -1;
    let stableFrames = 0;
    let frame = 0;

    const step =
        () =>
        {
            if(generation !== messagesRenderGeneration)
                return;

            container.scrollTop =
                container.scrollHeight;

            frame++;

            const h =
                container.scrollHeight;

            if(h === lastHeight)
                stableFrames++;
            else
            {
                stableFrames = 0;
                lastHeight = h;
            }

            if(stableFrames >= 2 || frame >= maxFrames)
            {
                /* Only now is it safe for a real upward scroll to
                   trigger loadOlderMessages() -- see the comment on
                   initialScrollSettling's declaration above. */
                initialScrollSettling = false;

                if(typeof updateScrollBottomFab === "function")
                    updateScrollBottomFab();

                return;
            }

            requestAnimationFrame(step);
        };

    requestAnimationFrame(step);
}


/*
 * Waits for layout (and any still-loading media in view) to settle,
 * pins the container to its true bottom, then re-enables the
 * content-visibility perf optimization for everything now scrolled
 * out of view. `generation` guards against a fast chat-switch
 * finishing its settle after a newer render has already started.
 */
function settleInitialScroll(container,generation)
{
    const finish =
        () =>
        {
            if(generation !== messagesRenderGeneration)
                return;

            requestAnimationFrame(
                () =>
                {
                    if(generation !== messagesRenderGeneration)
                        return;

                    requestAnimationFrame(
                        () =>
                        {
                            if(generation !== messagesRenderGeneration)
                                return;

                            container.scrollTop =
                                container.scrollHeight;

                            container.classList.add("virtualize");

                            /*
                             * REAL BUG FOUND (this was landing the
                             * chat away from the latest message even
                             * with everything above working
                             * correctly): adding "virtualize" here
                             * turns on content-visibility:auto for
                             * every row, but the browser doesn't
                             * settle "which rows are actually near
                             * the viewport now that we're at the
                             * bottom" in a single frame -- measured
                             * empirically, scrollHeight collapses hard
                             * the instant virtualize is added (often
                             * below the container's own height), then
                             * climbs back up over several more frames
                             * as more nearby rows are recognized and
                             * get their real height back. A single
                             * one-shot "wait a frame, then re-set
                             * scrollTop" wasn't enough -- by the time
                             * that ran, scrollHeight was often still
                             * mid-climb, so scrollTop landed short of
                             * the true bottom instead of at it.
                             *
                             * Fix: keep re-pinning scrollTop to
                             * scrollHeight on every frame until
                             * scrollHeight stops changing for two
                             * consecutive frames (content-visibility
                             * has settled), with a hard cap so a
                             * pathological case can't spin forever.
                             */
                            pinToBottomUntilStable(
                                container,
                                generation
                            );
                        }
                    );
                }
            );
        };

    const pendingImages =
        Array.from(
            container.querySelectorAll("img[src]")
        ).filter(
            img => !img.complete
        );

    if(!pendingImages.length)
    {
        finish();

        return;
    }

    let remaining =
        pendingImages.length;

    let settled = false;

    const onImageSettled =
        () =>
        {
            remaining--;

            if(remaining <= 0 && !settled)
            {
                settled = true;

                finish();
            }
        };

    for(const img of pendingImages)
    {
        img.addEventListener("load",onImageSettled,{ once:true });
        img.addEventListener("error",onImageSettled,{ once:true });
    }

    // Don't let one slow/hanging image block the initial scroll forever.
    setTimeout(
        () =>
        {
            if(!settled)
            {
                settled = true;

                finish();
            }
        },
        1200
    );
}


/*
 * Keeps the view pinned to the newest message as lazily-loaded
 * images pop in near the bottom of the conversation (matches how
 * WhatsApp/Messenger-style apps avoid leaving a visible gap once a
 * photo finishes downloading after the initial scroll already
 * happened).
 */
function stickToBottomIfNear(container)
{
    if(!container)
        return;

    const distanceFromBottom =
        container.scrollHeight -
        container.scrollTop -
        container.clientHeight;

    if(distanceFromBottom < 80)
        container.scrollTop =
            container.scrollHeight;
}


/* =========================================================
   LINK / MEDIA EMBEDS (YouTube, Vimeo, direct video/audio,
   Instagram Reels, TikTok)
========================================================= */

let embedScriptsLoaded = { tiktok:false };

function loadEmbedScript(src,key)
{
    if(embedScriptsLoaded[key])
        return;

    embedScriptsLoaded[key] = true;

    const script =
        document.createElement("script");

    script.src = src;
    script.async = true;

    document.body.appendChild(script);
}

/*
 * ANCHOR-LINK RENDERING FOR PLAIN-TEXT URLS
 *
 * Message text was previously written with textContent only, so a
 * pasted URL just sat there as plain text with no way to tap/click
 * it -- the only clickable link was the rich embed preview (and
 * only for the *first* URL, and only for a handful of known
 * providers). This walks the message text, finds every URL-looking
 * substring, and rebuilds it as a mix of text nodes and real <a>
 * elements (target=_blank, rel=noopener) -- still built with safe
 * DOM APIs (createTextNode/textContent), never innerHTML, so this
 * can't introduce an HTML-injection hole.
 */
const MESSAGE_URL_REGEX =
    /((?:https?:\/\/|www\.)[^\s<]+)/gi;

function appendUrlOnlyText(parent,text)
{
    if(!text)
        return;

    MESSAGE_URL_REGEX.lastIndex = 0;

    let lastIndex = 0;
    let match;

    while((match = MESSAGE_URL_REGEX.exec(text)) !== null)
    {
        let raw = match[0];

        /* Trim trailing punctuation that's almost always sentence
           punctuation, not part of the URL ("check example.com."). */
        while(
            raw.length &&
            /[.,!?:;'")\]]$/.test(raw)
        )
            raw = raw.slice(0,-1);

        if(!raw.length)
        {
            lastIndex = MESSAGE_URL_REGEX.lastIndex;
            continue;
        }

        const matchStart = match.index;

        if(matchStart > lastIndex)
            parent.appendChild(
                document.createTextNode(
                    text.slice(lastIndex,matchStart)
                )
            );

        const href =
            raw.toLowerCase().startsWith("http")
                ? raw
                : `https://${raw}`;

        const link =
            document.createElement("a");

        link.href = href;
        link.textContent = raw;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.className = "message-link";

        link.addEventListener(
            "click",
            event => event.stopPropagation()
        );

        parent.appendChild(link);

        lastIndex = matchStart + raw.length;
        MESSAGE_URL_REGEX.lastIndex = lastIndex;
    }

    if(lastIndex < text.length)
        parent.appendChild(
            document.createTextNode(
                text.slice(lastIndex)
            )
        );
}

/*
 * SMART TEXT (Settings -> Chats -> Smart text)
 *
 * On top of plain URLs this also recognises e-mail addresses
 * (mailto:), international / separated phone numbers (tel:),
 * #hashtags, `inline code` and ```code blocks```. Everything is
 * still built with createElement/createTextNode -- never innerHTML.
 * If the regex can't be compiled (very old engine) or the user
 * switched Smart text off, the original URL-only path is used.
 */
let MESSAGE_RICH_REGEX = null;

try
{
    MESSAGE_RICH_REGEX = new RegExp(
        "```([\\s\\S]+?)```" +
        "|`([^`\\n]+)`" +
        "|((?:https?:\\/\\/|www\\.)[^\\s<]+)" +
        "|([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)+)" +
        "|(\\+?\\d[\\d\\s().-]{7,}\\d)" +
        "|(#\\p{L}[\\p{L}\\p{N}_]{1,49})",
        "gu"
    );
}
catch(e)
{
    MESSAGE_RICH_REGEX = null;
}

function smartTextEnabled()
{
    try
    {
        return !!MESSAGE_RICH_REGEX &&
            !(window.VNX && window.VNX.get("richText") === false);
    }
    catch(e)
    {
        return !!MESSAGE_RICH_REGEX;
    }
}

function makeMessageLink(href,label,external)
{
    const link = document.createElement("a");

    link.href = href;
    link.textContent = label;
    link.className = "message-link";

    if(external)
    {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
    }

    link.addEventListener(
        "click",
        event => event.stopPropagation()
    );

    return link;
}

function isLikelyPhoneNumber(raw)
{
    const digits = raw.replace(/\D/g,"").length;

    /* dates such as 2024-10-06 or 06/10/2024 are not phone numbers */
    if(
        /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(raw) ||
        /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(raw.trim())
    )
        return false;

    if(raw.startsWith("+"))
        return digits >= 8 && digits <= 15;

    return /[\s().-]/.test(raw) && digits >= 9 && digits <= 15;
}

function appendLinkifiedText(parent,text)
{
    if(!text)
        return;

    if(!smartTextEnabled())
    {
        appendUrlOnlyText(parent,text);
        return;
    }

    const re = MESSAGE_RICH_REGEX;
    re.lastIndex = 0;

    let last = 0;
    let match;

    while((match = re.exec(text)) !== null)
    {
        const full = match[0];
        const start = match.index;

        const block = match[1];
        const inline = match[2];
        const url = match[3];
        const email = match[4];
        const phone = match[5];
        const tag = match[6];

        let node = null;
        let consumed = full.length;

        if(block !== undefined)
        {
            node = document.createElement("pre");
            node.className = "message-codeblock";

            const code = document.createElement("code");
            code.textContent = block.replace(/^\n+|\n+$/g,"");
            node.appendChild(code);
        }
        else if(inline !== undefined)
        {
            node = document.createElement("code");
            node.className = "message-code";
            node.textContent = inline;
        }
        else if(url !== undefined)
        {
            let raw = url;

            while(raw.length && /[.,!?:;'")\]]$/.test(raw))
                raw = raw.slice(0,-1);

            if(!raw.length)
            {
                re.lastIndex = start + full.length;
                continue;
            }

            consumed = raw.length;

            node = makeMessageLink(
                raw.toLowerCase().startsWith("http")
                    ? raw
                    : `https://${raw}`,
                raw,
                true
            );
        }
        else if(email !== undefined)
        {
            node = makeMessageLink(`mailto:${email}`,email,false);
        }
        else if(phone !== undefined)
        {
            if(!isLikelyPhoneNumber(phone))
            {
                re.lastIndex = start + full.length;
                continue;
            }

            node = makeMessageLink(
                `tel:${phone.replace(/[^\d+]/g,"")}`,
                phone,
                false
            );
        }
        else if(tag !== undefined)
        {
            const prev = start > 0 ? text[start - 1] : "";

            if(prev && /[\p{L}\p{N}_&\/]/u.test(prev))
            {
                re.lastIndex = start + full.length;
                continue;
            }

            node = document.createElement("span");
            node.className = "message-hashtag";
            node.textContent = tag;
        }

        if(!node)
        {
            re.lastIndex = start + full.length;
            continue;
        }

        if(start > last)
            parent.appendChild(
                document.createTextNode(text.slice(last,start))
            );

        parent.appendChild(node);

        last = start + consumed;
        re.lastIndex = last;
    }

    if(last < text.length)
        parent.appendChild(
            document.createTextNode(text.slice(last))
        );
}

/*
 * LIGHT MARKDOWN RENDERING FOR AI TUTOR ANSWERS
 *
 * The AI is allowed to use a small, safe markdown subset inside its
 * JSON text fields (bold, italics, inline code, and images so it can
 * illustrate a concept with a real diagram/chart URL). This walks the
 * text once, builds real DOM nodes for each markdown token, and runs
 * everything else through appendLinkifiedText so plain URLs still
 * become tappable links. No innerHTML is ever used.
 */
const AI_RICH_TEXT_REGEX =
    /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*/g;

function appendAiRichText(parent,text)
{
    if(!text)
        return;

    AI_RICH_TEXT_REGEX.lastIndex = 0;

    let lastIndex = 0;
    let match;

    while((match = AI_RICH_TEXT_REGEX.exec(text)) !== null)
    {
        const [full,imgAlt,imgSrc,code,bold,italic] = match;

        if(match.index > lastIndex)
            appendLinkifiedText(
                parent,
                text.slice(lastIndex,match.index)
            );

        if(imgSrc)
        {
            const img = document.createElement("img");
            img.src = imgSrc;
            img.alt = imgAlt || "";
            img.loading = "lazy";
            img.className = "ai-inline-img";
            img.onerror = () => img.remove();
            parent.appendChild(img);
        }
        else if(code !== undefined)
        {
            const el = document.createElement("code");
            el.className = "ai-inline-code";
            el.textContent = code;
            parent.appendChild(el);
        }
        else if(bold !== undefined)
        {
            const el = document.createElement("strong");
            el.textContent = bold;
            parent.appendChild(el);
        }
        else if(italic !== undefined)
        {
            const el = document.createElement("em");
            el.textContent = italic;
            parent.appendChild(el);
        }

        lastIndex = match.index + full.length;
    }

    if(lastIndex < text.length)
        appendLinkifiedText(parent,text.slice(lastIndex));
}

function firstUrl(text)
{
    const match =
        text.match(
            /(https?:\/\/[^\s]+)/i
        );

    return match ? match[0] : null;
}

function buildLinkEmbed(content)
{
    const url =
        firstUrl(content || "");

    if(!url)
        return null;

    let parsed;

    try
    {
        parsed = new URL(url);
    }
    catch(error)
    {
        return null;
    }

    const host =
        parsed.hostname.replace(/^www\./,"");

    const wrap =
        document.createElement("div");

    wrap.className =
        "link-embed";


    /* Direct video/audio file links */
    if(/\.(mp4|webm|mov|m4v)$/i.test(parsed.pathname))
    {
        const video =
            document.createElement("video");

        video.className = "message-media";
        video.src = url;
        video.controls = true;
        video.preload = "metadata";

        wrap.appendChild(video);

        return wrap;
    }

    if(/\.(mp3|wav|ogg|m4a)$/i.test(parsed.pathname))
    {
        const audio =
            document.createElement("audio");

        audio.className = "message-audio";
        audio.src = url;
        audio.controls = true;

        wrap.appendChild(audio);

        return wrap;
    }


    /* YouTube */
    if(host === "youtube.com" || host === "youtu.be")
    {
        let videoId = null;

        if(host === "youtu.be")
            videoId = parsed.pathname.slice(1);
        else if(parsed.pathname === "/watch")
            videoId = parsed.searchParams.get("v");
        else if(parsed.pathname.startsWith("/shorts/"))
            videoId = parsed.pathname.split("/")[2];

        if(videoId)
        {
            const iframe =
                document.createElement("iframe");

            iframe.className = "message-embed-frame";
            iframe.src = `https://www.youtube.com/embed/${videoId}`;
            iframe.allow =
                "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
            iframe.allowFullscreen = true;
            iframe.loading = "lazy";

            wrap.appendChild(iframe);

            return wrap;
        }
    }


    /* Vimeo */
    if(host === "vimeo.com")
    {
        const id =
            parsed.pathname.split("/").filter(Boolean)[0];

        if(id && /^\d+$/.test(id))
        {
            const iframe =
                document.createElement("iframe");

            iframe.className = "message-embed-frame";
            iframe.src = `https://player.vimeo.com/video/${id}`;
            iframe.allow = "autoplay; fullscreen; picture-in-picture";
            iframe.allowFullscreen = true;
            iframe.loading = "lazy";

            wrap.appendChild(iframe);

            return wrap;
        }
    }


    /*
     * Instagram Reels / posts
     *
     * REAL BUG FOUND: this used to build Instagram's official
     * blockquote+embed.js widget (data-instgrm-permalink + their
     * external script calling instgrm.Embeds.process()). That widget
     * depends on successfully loading and running Instagram's SDK
     * against this exact DOM node -- which routinely fails (the
     * script can be slow/blocked, and the row it needs to process can
     * already be off-screen under content-visibility virtualization
     * by the time it runs) -- and its failure state is exactly what
     * was being reported: a bare "Watch on Instagram" link with no
     * player at all. Even when it *did* succeed, that widget renders
     * Instagram's full social-post card -- avatar, username, caption,
     * like/comment icons, a "View this post on Instagram" button --
     * not just the video, which is the "extra content" half of the
     * report.
     *
     * Fix: use Instagram's own minimal compact iframe embed surface
     * directly (.../embed/) instead -- the same mechanism most
     * third-party sites actually use to embed Instagram content. It
     * needs no external script, so there's no load/timing failure
     * mode, and it shows just the reel/post with a play button, not
     * the full post card.
     */
    if(host === "instagram.com")
    {
        const segments =
            parsed.pathname
                .split("/")
                .filter(Boolean);

        const kind =
            segments[0];

        const isEmbeddable =
            kind === "reel" ||
            kind === "reels" ||
            kind === "p" ||
            kind === "tv";

        const shortcode =
            isEmbeddable
                ? segments[1]
                : null;

        if(!shortcode)
            return null;

        const isReel =
            kind === "reel" ||
            kind === "reels";

        /*
         * Instagram's own /embed/ page is Instagram's document, served
         * from instagram.com in the iframe below -- there is no DOM
         * access into it (the browser blocks that across origins), so
         * individual pieces of it (the like/comment/share/save row,
         * the "View more on Instagram" link, the "View Profile"
         * button) can't be selected and removed the way an element on
         * our own page could be. What CAN be done without touching
         * their DOM is crop by position: their layout is consistently
         * [header][video][footer] top to bottom, so a container
         * shorter than the iframe, with overflow hidden and the
         * iframe shifted up, keeps the video and clips the footer
         * clean off; a clip-path notch over the header's top-right
         * corner (where "View Profile" always sits, to the right of
         * the account name) removes just that button. Both are
         * measured against Instagram's current embed layout at this
         * container width, so they're an approximation, not a DOM
         * query, and could need re-measuring if Instagram changes it.
         *
         * One thing this can't fix: whether tapping the video plays
         * it inline at all. That's decided by Instagram's server based
         * on the domain this page is served from (some domains, e.g.
         * localhost or a not-yet-recognized origin, get a "Watch on
         * Instagram" link instead of a working player) -- outside
         * what any front-end change here can control. Test this on
         * the site's real deployed domain, not from a local file.
         */
        const HEADER_H = 62;   /* header row: avatar + name + View Profile */
        const FOOTER_H = 116;  /* "View more on Instagram" + icon row */
        const VIDEO_H  = isReel ? 462 : 400;

        const frame =
            document.createElement("div");

        frame.className =
            "ig-embed-frame " +
            (isReel ? "ig-embed-reel" : "ig-embed-post");

        frame.style.setProperty("--ig-header-h",HEADER_H + "px");
        frame.style.setProperty("--ig-video-h",VIDEO_H + "px");

        const iframe =
            document.createElement("iframe");

        iframe.className = "ig-embed-inner";

        iframe.src =
            `https://www.instagram.com/${kind}/${shortcode}/embed/`;

        iframe.style.height =
            (HEADER_H + VIDEO_H + FOOTER_H) + "px";

        iframe.allow =
            "autoplay; encrypted-media; clipboard-write";
        iframe.allowFullscreen = true;
        iframe.loading = "lazy";
        iframe.scrolling = "no";
        iframe.setAttribute("frameborder","0");
        iframe.title = "Instagram reel";

        frame.appendChild(iframe);

        wrap.classList.add("link-embed-instagram");

        wrap.appendChild(frame);

        return wrap;
    }


    /* TikTok */
    if(host === "tiktok.com")
    {
        const blockquote =
            document.createElement("blockquote");

        blockquote.className = "tiktok-embed";
        blockquote.setAttribute("cite",url);

        wrap.appendChild(blockquote);

        loadEmbedScript(
            "https://www.tiktok.com/embed.js",
            "tiktok"
        );

        return wrap;
    }


    return null;
}


/*
 * PROFESSIONAL ICON SET FOR MESSAGE ACTIONS
 *
 * Replaces the old emoji-as-button-label approach ("🚫 Unsend",
 * "📋 Copy", ...) with the same crisp, stroke-based icon style
 * already used in the composer (attach/emoji/voice/send). Emoji
 * render inconsistently across platforms/fonts and don't take a
 * hover/press color -- these are real SVGs so they inherit
 * `currentColor` and animate cleanly.
 */
const MESSAGE_MENU_ICON_PATHS = {
    star:
        '<polygon points="12 2 15.1 8.6 22 9.3 16.8 14 18.2 21 12 17.5 5.8 21 7.2 14 2 9.3 8.9 8.6 12 2"/>',
    reply:
        '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5A5.5 5.5 0 0 1 20 14.5v0A5.5 5.5 0 0 1 14.5 20H11"/>',
    copy:
        '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    smile:
        '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/>',
    edit:
        '<path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>',
    trash:
        '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    forward:
        '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5v0A5.5 5.5 0 0 0 9.5 20H13"/>',
    flag:
        '<path d="M4 22V4"/><path d="M4 4h13l-2 4 2 4H4"/>',
    pin:
        '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    more:
        '<circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none"/>',
    eyeOff:
        '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>'
};

function messageMenuIconSVG(name,filled)
{
    const svg =
        document.createElementNS(
            "http://www.w3.org/2000/svg",
            "svg"
        );

    svg.setAttribute("class","icon");
    svg.setAttribute("viewBox","0 0 24 24");
    svg.setAttribute("fill",filled ? "currentColor" : "none");
    svg.setAttribute("stroke","currentColor");
    svg.setAttribute("stroke-width","2");
    svg.setAttribute("stroke-linecap","round");
    svg.setAttribute("stroke-linejoin","round");

    svg.innerHTML =
        MESSAGE_MENU_ICON_PATHS[name] || "";

    return svg;
}

function createMessageMenuButton(iconName,label,options)
{
    options = options || {};

    const btn =
        document.createElement("button");

    btn.type = "button";

    btn.title = label;

    btn.setAttribute("aria-label",label);

    if(options.danger)
        btn.classList.add("danger");

    if(options.active)
        btn.classList.add("active");

    btn.appendChild(
        messageMenuIconSVG(
            iconName,
            options.filled
        )
    );

    return btn;
}


/* =========================================================
   UNSENT MESSAGES: ORIGINALS

   "Unsend" blanks messages.content on the server. To still be able to
   read what was unsent:
     1. the server copies the original into unsent_message_archive from
        a trigger (supabase/migrations/002_unsent_message_archive.sql);
        RLS lets the sender -- and owners/admins of group chats -- read it
     2. this device also keeps a private copy of your own recent
        messages (the "vault"), captured on every backup run and at
        the instant you unsend, so originals survive even without (1)
========================================================= */

const UNSENT_VAULT_MAX = 2000;

function unsentVaultKey()
{
    return "vnmessenger_unsent_vault_" + currentProfile.id;
}

function readUnsentVault()
{
    try
    {
        return JSON.parse(
            localStorage.getItem(unsentVaultKey()) || "{}"
        );
    }
    catch(error)
    {
        return {};
    }
}

function updateUnsentVault(messages)
{
    /* v25: nothing is stored about unsent messages any more. Kept as an empty function so older callers do not break. */
}

/* v25: wipe every copy that older versions kept on this device */
function purgeUnsentVault()
{
    try
    {
        const dead = [];

        for(let i = 0; i < localStorage.length; i++)
        {
            const k = localStorage.key(i);

            if(k && k.startsWith("vnmessenger_unsent_vault_"))
                dead.push(k);
        }

        dead.forEach(k => localStorage.removeItem(k));
    }
    catch(error){}
}

purgeUnsentVault();

async function fetchUnsentOriginal(message)
{
    return null;   /* v25: originals of unsent messages are no longer kept anywhere */
}

const unsentAdminCache = new Map();

function canViewOthersUnsent(conversationId)
{
    if(!conversationId)
        return Promise.resolve(false);

    if(!unsentAdminCache.has(conversationId))
        unsentAdminCache.set(
            conversationId,
            Promise.resolve(
                supabaseClient.rpc(
                    "can_view_unsent_in",
                    { p_conversation_id:conversationId }
                )
            )
                .then(({ data,error }) => !error && data === true)
                .catch(() => false)
        );

    return unsentAdminCache.get(conversationId);
}

function attachUnsentOriginal(bubble,message,mine)
{
    /* v25: no "View original" button -- an unsent message just stays removed */
}


function createMessageElement(message)
{
    const mine =
        message.sender_id ===
        currentProfile?.id;

    const row =
        document.createElement("div");

    row.dataset.messageId =
        message.id;

    row.className =
        "message-row " +
        (
            mine
                ? "mine"
                : "theirs"
        );

    /* v44: an unsent message disappears completely (no placeholder) */
    if(message.is_deleted)
        row.classList.add("vn44-gone");


    const bubble =
        document.createElement("div");

    bubble.className =
        "bubble";


    if(message.reply_to_id)
    {
        const replied =
            currentMessages.find(
                x =>
                    x.id ===
                    message.reply_to_id
            );

        if(replied)
        {
            const reply =
                document.createElement("div");

            reply.className =
                "reply-preview";

            reply.dataset.replyToId = message.reply_to_id;

            /* Bug fix: an unsent message has content:null, so this
               used to fall through to "Attachment" even when the
               original was plain text that someone deleted -- showing
               a misleading reply preview. Check is_deleted first. */
            reply.textContent =
                replied.is_deleted
                    ? "This message was unsent"
                    : (vnPrettyContent(replied.content) || "Attachment");

            if(replied.is_deleted)
                reply.classList.add("reply-preview-deleted");

            bubble.appendChild(reply);
        }
    }


    if(
        message.attachment_url &&
        message.message_type === "image" &&
        !message.is_deleted
    )
    {
        const img =
            document.createElement("img");

        img.className =
            "message-media";

        img.dataset.src =
            message.attachment_url;

        img.alt =
            "Image";

        img.decoding = "async";

        observeLazyImage(img);

        img.addEventListener(
            "click",
            () =>
            {
                openLightbox(
                    message.attachment_url
                );
            }
        );

        bubble.appendChild(img);
    }
    else if(
        message.attachment_url &&
        message.message_type === "video" &&
        !message.is_deleted
    )
    {
        const video =
            document.createElement("video");

        video.className =
            "message-media";

        video.src =
            message.attachment_url;

        video.controls = true;

        video.preload = "metadata";

        bubble.appendChild(video);
    }
    else if(
        message.attachment_url &&
        message.message_type === "audio" &&
        !message.is_deleted
    )
    {
        bubble.appendChild(
            buildVoiceMessageUI(message)
        );
    }
    else if(message.attachment_url && !message.is_deleted)
    {
        const link =
            document.createElement("a");

        link.href =
            (window.VN && VN.safeUrl ? VN.safeUrl(message.attachment_url) : message.attachment_url) || "#";

        link.target =
            "_blank";

        link.rel =
            "noopener";

        link.textContent =
            "📎 " +
            (
                message.attachment_name ||
                "Open attachment"
            );

        link.style.display =
            "block";

        link.style.marginBottom =
            "5px";

        link.style.color =
            "var(--primary)";

        bubble.appendChild(link);
    }


    if(
        message.content &&
        !message.is_deleted
    )
    {
        const embed =
            buildLinkEmbed(message.content);

        if(embed)
            bubble.appendChild(embed);
    }


    if(
        message.content &&
        !message.is_deleted
    )
    {
        const text =
            document.createElement("div");

        text.className =
            "message-text";

        appendLinkifiedText(
            text,
            message.content
        );

        bubble.appendChild(text);
    }


    if(message.is_deleted)
    {
        const deleted =
            document.createElement("div");

        deleted.className =
            "message-text";

        deleted.style.fontStyle =
            "italic";

        deleted.style.color =
            "#78909c";

        deleted.textContent =
            mine
                ? "🚫 You unsent this message"
                : "🚫 This message was unsent";

        bubble.appendChild(deleted);

        attachUnsentOriginal(bubble,message,mine);
    }


    const meta =
        document.createElement("div");

    meta.className =
        "message-meta";

    meta.textContent =
        formatTime(
            message.created_at
        );

    if(message.is_edited)
        meta.textContent +=
            " · edited";


    if(mine)
    {
        const status =
            document.createElement("span");

        status.className =
            "message-status";

        if(message._failed)
        {
            status.classList.add("failed");

            status.textContent = " ⚠ Failed · tap to retry";

            status.setAttribute("role","button");
            status.tabIndex = 0;

            const retry = () => retrySendMessage(message.id);

            status.addEventListener("click",retry);

            status.addEventListener(
                "keydown",
                (event) =>
                {
                    if(event.key === "Enter" || event.key === " ")
                    {
                        event.preventDefault();

                        retry();
                    }
                }
            );
        }
        else if(message._pending)
        {
            status.classList.add("pending");

            /* v109: a visible state on every bubble: "Sending" while the request is out, "Waiting" while offline or queued behind older messages */
            const vnWaiting = (typeof navigator !== "undefined" && navigator.onLine === false) || (typeof vnOutboxWaiting === "number" && vnOutboxWaiting > 0);
            if(vnWaiting) status.classList.add("waiting");

            status.innerHTML =
                ' <svg class="icon status-pending-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>' +
                '<span class="status-label">' + (vnWaiting ? "Waiting" : "Sending") + '</span>';
            status.setAttribute("aria-label",vnWaiting ? "Waiting to send" : "Sending");
        }
        else
        {
            const wasRead =
                message.is_read ||
                (
                    readsByMessage[message.id] &&
                    readsByMessage[message.id].size > 0
                );

            const wasDelivered =
                deliveriesByMessage[message.id] &&
                deliveriesByMessage[message.id].size > 0;

            /* v148: the state is also a class and a spoken label (it used to be colour only) */
            if(wasRead)
            {
                status.textContent = " ✓✓";
                status.style.color = "#34b7f1";
                status.classList.add("read");
                status.setAttribute("aria-label","Read");
            }
            else if(wasDelivered)
            {
                status.textContent = " ✓✓";
                status.style.color = "#8696a0";
                status.classList.add("delivered");
                status.setAttribute("aria-label","Delivered");
            }
            else
            {
                status.textContent = " ✓";
                status.style.color = "#8696a0";
                status.classList.add("sent");
                status.setAttribute("aria-label","Sent");
            }
        }

        meta.appendChild(status);
    }

    if(message._failed)
        row.classList.add("message-failed");

    bubble.appendChild(meta);


    syncReactionsRow(bubble,message.id,false);


    if(!message.is_deleted)
    {
        const menu =
            document.createElement("div");

        menu.className =
            "message-menu";


        const reply =
            createMessageMenuButton(
                "reply",
                "Reply"
            );

        reply.onclick =
            () =>
            {
                setReply(message);
            };


        if(message.content)
        {
            const copyBtn =
                createMessageMenuButton(
                    "copy",
                    "Copy"
                );

            copyBtn.onclick =
                () =>
                    copyToClipboard(
                        message.content,
                        "Message copied."
                    );

            var pendingCopyBtn = copyBtn;
        }



        menu.appendChild(reply);

        if(typeof pendingCopyBtn !== "undefined")
            menu.appendChild(pendingCopyBtn);

        /* v80 roadmap 3: star a message (kept in vn_starred, which syncs with the account settings) */
        if(message.content && window.VN80 && window.VN80.star)
        {
            const starred = window.VN80.isStarred(message.id);

            const starBtn =
                createMessageMenuButton(
                    "star",
                    starred ? "Unstar" : "Star",
                    { filled:starred, active:starred }
                );

            starBtn.onclick =
                () =>
                {
                    const on = window.VN80.star(message, message.conversation_id);

                    showToast(on ? "Message starred." : "Star removed.");
                };

            menu.appendChild(starBtn);
        }

        const reactWrap =
            createMessageMenuButton(
                "smile",
                "React"
            );

        reactWrap.onclick =
            () =>
                toggleReactionPicker(message,reactWrap);

        menu.appendChild(reactWrap);


        /* 4C-5: hide a message on this device only, with an undo. */
        const hideForMe =
            createMessageMenuButton(
                "eyeOff",
                "Delete for me"
            );

        hideForMe.onclick =
            () =>
                deleteMessageForMe(message);

        menu.appendChild(hideForMe);


        if(mine)
        {
            const edit =
                createMessageMenuButton(
                    "edit",
                    "Edit"
                );

            edit.onclick =
                () =>
                editMessage(message);

            menu.appendChild(edit);


            const del =
                createMessageMenuButton(
                    "trash",
                    "Unsend — removes this message for everyone",
                    { danger:true }
                );

            del.onclick =
                () =>
                unsendMessage(message);

            menu.appendChild(del);
        }


        const forward =
            createMessageMenuButton(
                "forward",
                "Forward"
            );

        /*
         * BUG FIX: this used to always call forwardMessage(), which
         * asks for a recipient with a bare `prompt()` text box (only
         * matches by exact username, no way to browse contacts, and
         * silently refuses anything but plain text). js/upgrade.js
         * already ships a proper forward UI -- a modal with a
         * contact search list, multi-select, and an optional
         * comment -- built for exactly this. Route through that
         * when it's available and fall back to the old prompt() only
         * if the upgrade module somehow didn't load.
         */
        forward.onclick =
            () =>
            {
                if(
                    window.VNUpgrade &&
                    typeof window.VNUpgrade.openForwardUI === "function"
                )
                    window.VNUpgrade.openForwardUI([message]);
                else
                    forwardMessage(message);
            };

        menu.appendChild(forward);


        const pin =
            createMessageMenuButton(
                "pin",
                message.is_pinned
                    ? "Unpin"
                    : "Pin",
                { filled:message.is_pinned,active:message.is_pinned }
            );

        pin.onclick =
            () =>
            togglePin(message);

        menu.appendChild(pin);

        // v62: report someone else's message
        if (!mine && message.sender_id && window.VN62 && typeof window.VN62.reportMessage === "function")
        {
            const report =
                createMessageMenuButton(
                    "flag",
                    "Report this message"
                );

            report.onclick =
                () =>
                window.VN62.reportMessage(message);

            menu.appendChild(report);
        }

        // VN Upgrade: saved, remind, AI, select
        if (window.VNUpgrade && typeof window.VNUpgrade.enhanceMessageMenu === "function") {
            window.VNUpgrade.enhanceMessageMenu(menu, message, mine);
        }

        bubble.appendChild(menu);
    }


    row.appendChild(bubble);

    if(!message.is_deleted)
        setupSwipeToReply(row,bubble,message);

    // VN Upgrade: long-press selection + data-message-id
    if (message && message.id) {
        row.setAttribute("data-message-id", message.id);
        if (window.VNUpgrade && typeof window.VNUpgrade.attachLongPress === "function") {
            window.VNUpgrade.attachLongPress(row, message);
        }
    }

    return row;
}
/*
 * SWIPE-TO-REPLY
 *
 * Dragging a message sideways (touch or mouse) is now a second way
 * to reply, alongside the existing "↩ Reply" button -- the bubble
 * follows the drag with a small reply icon that fades in once
 * you've dragged far enough, and releasing past that threshold
 * calls the same setReply() the button already used. A vertical
 * drag (scrolling) is ignored: direction is decided from whichever
 * axis moves further in the first few pixels of the gesture.
 */
const SWIPE_REPLY_THRESHOLD = 56;
const SWIPE_REPLY_MAX = 78;

function setupSwipeToReply(row,bubble,message)
{
    const icon =
        document.createElement("div");

    icon.className =
        "message-swipe-icon";

    icon.appendChild(
        messageMenuIconSVG("reply")
    );

    row.appendChild(icon);

    let startX = null;
    let startY = null;
    let dragging = null; // null = undecided, true = horizontal swipe, false = vertical/ignored
    let dx = 0;

    function reset()
    {
        row.classList.remove("swiping","swipe-armed");

        bubble.style.transform = "";

        startX = null;
        startY = null;
        dragging = null;
        dx = 0;
    }

    function onStart(clientX,clientY)
    {
        if(
            window.VNUpgrade &&
            window.VNUpgrade.selection &&
            window.VNUpgrade.selection.active
        )
        {
            startX = null;

            return;
        }

        startX = clientX;
        startY = clientY;
        dragging = null;
        dx = 0;
    }

    function onMove(clientX,clientY)
    {
        if(startX === null)
            return false;

        const deltaX = clientX - startX;
        const deltaY = clientY - startY;

        if(dragging === null)
        {
            if(Math.abs(deltaX) < 8 && Math.abs(deltaY) < 8)
                return false;

            dragging =
                Math.abs(deltaX) > Math.abs(deltaY);

            if(dragging)
                row.classList.add("swiping");
        }

        if(!dragging)
            return false;

        dx =
            Math.max(
                0,
                Math.min(SWIPE_REPLY_MAX,deltaX)
            );

        bubble.style.transform =
            `translateX(${dx}px)`;

        row.classList.toggle(
            "swipe-armed",
            dx > SWIPE_REPLY_THRESHOLD * 0.7
        );

        return true;
    }

    function onEnd()
    {
        if(dragging && dx > SWIPE_REPLY_THRESHOLD)
        {
            setReply(message);
            vibrateTap();
        }

        reset();
    }

    row.addEventListener(
        "touchstart",
        e =>
        {
            onStart(
                e.touches[0].clientX,
                e.touches[0].clientY
            );
        },
        { passive:true }
    );

    row.addEventListener(
        "touchmove",
        e =>
        {
            const handled =
                onMove(
                    e.touches[0].clientX,
                    e.touches[0].clientY
                );

            if(handled && e.cancelable)
                e.preventDefault();
        },
        { passive:false }
    );

    row.addEventListener(
        "touchend",
        onEnd
    );

    row.addEventListener(
        "touchcancel",
        reset
    );

    /* Mouse-drag equivalent, mainly for desktop/testing. */
    row.addEventListener(
        "mousedown",
        e =>
        {
            if(e.button !== 0)
                return;

            /* Let the mouse select text / use controls normally. */
            if(e.target.closest && e.target.closest(".message-text, a, button, audio, video, input"))
                return;

            onStart(e.clientX,e.clientY);

            const onMouseMove =
                ev => onMove(ev.clientX,ev.clientY);

            const onMouseUp =
                () =>
                {
                    onEnd();

                    document.removeEventListener("mousemove",onMouseMove);
                    document.removeEventListener("mouseup",onMouseUp);
                };

            document.addEventListener("mousemove",onMouseMove);
            document.addEventListener("mouseup",onMouseUp);
        }
    );
}


/* =========================================================
   SEND MESSAGE
========================================================= */

$("sendBtn")
.addEventListener(
    "click",
    sendMessage
);


$("messageInput")
.addEventListener(
    "keydown",
    event =>
    {
        if(
            event.key === "Escape" &&
            editingMessage
        )
        {
            event.preventDefault();

            cancelEditMessage();

            return;
        }

        if(
            event.key === "Enter" &&
            !event.shiftKey
        )
        {
            event.preventDefault();

            sendMessage();

            return;
        }

        /* v147: typing is detected from the "input" event below (phone keyboards often report key = "Unidentified"),
           and the Enter that sends a message is never "typing". */
    }
);

/* v147: the text really changed -> typing; emptied -> stopped at once */
$("messageInput")?.addEventListener(
    "input",
    () =>
    {
        const box = $("messageInput");

        if(box && box.value.trim())
            sendTyping();
        else
            stopTyping();
    }
);


let sendMessageInFlight = false;
let sendChain = Promise.resolve();   /* v94: sequential network inserts, instant UI */

/* v129: a reply to a message that is still "sending" used to carry its temporary "local-..." id, which the database
   rejects ("invalid input syntax for type uuid"). Use the id the parent will get on the server instead. */
function vnReplyId()
{
    const id = replyToMessage && replyToMessage.id;

    if(!id)
        return null;

    if(!String(id).startsWith("local-"))
        return id;

    const parent = currentMessages.find(x => x.id === id);

    return (parent && parent._payload && parent._payload.id) || null;
}

/* v129: say WHY a send was refused (the server rules are friend / group-admin / rate limit) instead of one generic line. */
function vnSendErrorText(error)
{
    const text = `${error && (error.message || "")} ${error && (error.details || "")}`;
    const code = error && error.code;

    if(/friend request first/i.test(text))
        return "Send a friend request first. You can chat once they accept.";

    if(code === "54000" || /sending too fast/i.test(text))
        return "You're sending too fast. Wait a moment, then tap the message to retry.";

    if(/only admins can send/i.test(text))
        return "Only admins can send messages in this group.";

    if(/not a member of this conversation/i.test(text))
        return "You're no longer in this chat.";

    if(/no profile for this session|JWT|not authenticated/i.test(text))
        return "Your sign-in needs a refresh. Reload the app, then tap the message to retry.";

    return "Message failed to send. Tap it to retry.";
}

async function sendMessage()
{
    try
    {
    if(!currentConversation)
        return;

    if(window.VNPro && typeof VNPro.blockText === "function" && VNPro.blockText())
        return;

    if(editingMessage)
    {
        await commitEditMessage();

        return;
    }

    const input =
        $("messageInput");

    const content =
        input.value.trim();

    if(!content)
        return;

    /* v94: no more "one message at a time" gate. The text is cleared and the bubble is on screen at once; only the
       network inserts are chained (see sendChain below) so the order on the server always matches the screen. */
    const sendButton = $("sendBtn");
    input.value = "";

    stopTyping();

    input.style.height =
        "auto";

    // Small "paper plane" launch animation for feedback -- purely
    // visual, doesn't block or delay the actual send below.
    const sendBtnEl =
        $("sendBtn");

    if(sendBtnEl)
    {
        sendBtnEl.classList.remove("launch");

        void sendBtnEl.offsetWidth;

        sendBtnEl.classList.add("launch");
    }


    const payload =
        {
            conversation_id:
                currentConversation.id,

            sender_id:
                currentProfile.id,

            content,

            message_type:"text",

            reply_to_id:
                vnReplyId()
        };

    // VN Upgrade: disappearing messages + clear draft
    if (window.VNUpgrade) {
        if (typeof window.VNUpgrade.applyExpiryOnSend === "function") {
            window.VNUpgrade.applyExpiryOnSend(payload, currentConversation);
        }
        if (typeof window.VNUpgrade.clearDraft === "function") {
            window.VNUpgrade.clearDraft(currentConversation.id);
        }
    }

    /*
     * Optimistic send: the bubble appears the instant you hit send,
     * under a temporary id, well before the network round trip that
     * gives it a real one -- that round trip is what used to be the
     * entire delay between tapping send and anything showing up.
     * reconcileSentMessage()/markMessageFailed() settle it once the
     * request comes back; a clock icon marks it "sending" until then
     * (see the .message-status.pending rule in css/styles.css).
     */
    const tempId =
        "local-" + cryptoRandomId();

    /* VN v11: a client-made id makes the insert idempotent. If the
       first try actually reached the server but the reply was lost
       ("Failed to fetch"), a retry can no longer create a duplicate. */
    payload.id = cryptoUUID();

    const optimisticMessage =
        {
            ...payload,
            id:tempId,
            created_at:new Date().toISOString(),
            is_edited:false,
            is_deleted:false,
            attachment_url:null,
            _pending:true,
            _payload:payload
        };

    /* v147: write-ahead log. The message is saved on the device BEFORE the network is touched, so closing or losing
       the app mid-send can no longer lose it (it is re-sent on the next start; the client id makes that harmless). */
    vnWalAdd(payload,tempId);

    addLocalMessage(optimisticMessage);

    vibrateTap();

    playSentSound();

    clearReply();

    const deliver = async () =>
    {
    /* v108: older messages are still waiting -> this one joins the back of the queue so the order is kept */
    if(vnOutboxWaiting > 0 || outboxFlushing)
    {
        const behind = await queueOutboxMessage(payload,tempId);

        sendMessageInFlight = false;
        if(sendButton) sendButton.disabled = false;

        if(behind !== false && navigator.onLine)
            flushOutboxFromPage();

        return;
    }

    let insertQuery =
        supabaseClient
            .from("messages")
            .insert(payload)
            .select()
            .single();

    try
    {
        const signal = vnTimeoutSignal(15000);

        if(signal && typeof insertQuery.abortSignal === "function")
            insertQuery = insertQuery.abortSignal(signal);
    }
    catch(error)
    {
        /* older client: no deadline, same behaviour as before */
    }

    const { data,error } =
        await insertQuery;


    if(error)
    {
        /* Already stored by an earlier attempt whose reply was lost. */
        if(error.code === "23505")
        {
            await settleDuplicateSend(tempId,payload.id);

            return;
        }

        if(!navigator.onLine || isNetworkError(error))
        {
            console.warn("Send deferred (network):",error.message || error);

            const queued = await queueOutboxMessage(payload,tempId);
            if(queued === false) { sendMessageInFlight = false; if(sendButton) sendButton.disabled = false; return; }

            showToast(
                navigator.onLine
                    ? "Connection problem — retrying automatically."
                    : "You're offline — this will send automatically when you're back online."
            );
            sendMessageInFlight = false;
            if(sendButton) sendButton.disabled = false;
            return;
        }

        /* the quoted message never reached the server: send this one without the quote rather than failing */
        if(error.code === "23503" && payload.reply_to_id)
        {
            payload.reply_to_id = null;

            const again = await supabaseClient.from("messages").insert(payload).select().single();

            if(!again.error)
            {
                reconcileSentMessage(tempId,again.data);
                sendMessageInFlight = false;
                if(sendButton) sendButton.disabled = false;
                return;
            }

            if(again.error.code === "23505")
            {
                await settleDuplicateSend(tempId,payload.id);
                return;
            }
        }

        console.error(error);

        markMessageFailed(tempId);

        showToast(
            vnSendErrorText(error)
        );
        sendMessageInFlight = false;
        if(sendButton) sendButton.disabled = false;

        return;
    }


    reconcileSentMessage(tempId,data);
    sendMessageInFlight = false;
    if(sendButton) sendButton.disabled = false;

    /* No delivery marking here -- delivery is confirmed by the
       recipient's own client (see the realtime INSERT handlers
       below), not faked by the sender at send time. */
    };

    sendChain = sendChain.then(deliver,deliver).catch(error => console.error(error));

    }
    finally
    {
        sendMessageInFlight = false;
        const finalSendButton = $("sendBtn");
        if(finalSendButton) finalSendButton.disabled = false;
    }
}


/*
 * Background Sync: queue a message that failed only because we're
 * offline right now. The SW will flush this the moment
 * connectivity returns -- even if the app gets closed in the
 * meantime, since the sync event can fire with no page open.
 */
/* =========================================================
   v147 SEND SAFETY NET (write-ahead log + watchdog)
========================================================= */

const VN_WAL_KEY = "vn_send_wal";

function vnWalRead()
{
    try { return JSON.parse(localStorage.getItem(VN_WAL_KEY) || "[]") || []; }
    catch(error) { return []; }
}

function vnWalWrite(list)
{
    try { localStorage.setItem(VN_WAL_KEY,JSON.stringify(list.slice(-200))); }
    catch(error) { /* storage full or blocked: the in-memory path still works */ }
}

function vnWalAdd(payload,tempId)
{
    if(!payload || !payload.id)
        return;

    const list = vnWalRead();

    if(!list.some(entry => entry && entry.payload && entry.payload.id === payload.id))
        list.push({ payload,tempId,at:Date.now() });

    vnWalWrite(list);
}

function vnWalRemove(id)
{
    if(!id)
        return;

    const list = vnWalRead();

    const kept = list.filter(entry => !(entry && entry.payload && entry.payload.id === id));

    if(kept.length !== list.length)
        vnWalWrite(kept);
}

/* once per app start: anything still in the log never got a confirmed answer from the server */
let vnWalRecovered = false;

async function vnWalRecover()
{
    if(vnWalRecovered || !currentProfile)
        return;

    vnWalRecovered = true;

    const list = vnWalRead();

    if(!list.length)
        return;

    let moved = 0;

    for(const entry of list)
    {
        const payload = entry && entry.payload;

        if(!payload || !payload.id || payload.sender_id !== currentProfile.id)
        {
            vnWalRemove(payload && payload.id);

            continue;
        }

        if(await queueOutboxMessage(payload,null) !== false)
            moved++;

        vnWalRemove(payload.id);
    }

    if(moved)
    {
        showToast(moved === 1 ? "Re-sending a message that was interrupted." : "Re-sending " + moved + " interrupted messages.");

        flushOutboxFromPage();
    }
}

/* A bubble must never sit on "Sending" forever: after 45 s it is put in the persistent queue and the queue is flushed.
   Runs from the app's existing 30 s tick (see "Presence is stale-checked" below) so no extra timer is needed. */
function vnStuckSendWatchdog()
{
    try
    {
        if(!currentProfile || document.hidden || !navigator.onLine || !Array.isArray(currentMessages))
            return;

        const stuck = currentMessages.filter(m => m && m._pending && m._payload && Date.now() - new Date(m.created_at).getTime() > 45000);

        if(!stuck.length)
            return;

        Promise.all(stuck.map(m => queueOutboxMessage(m._payload,m.id))).then(() => flushOutboxFromPage()).catch(() => {});
    }
    catch(error) {}
}

/* =========================================================
   v147 DELIVERY CATCH-UP
   A "delivered" tick used to be written only while this app was open and live. Messages that arrived while the app was
   closed, offline or asleep never got one until the chat was opened. This scans the last 3 days of messages sent TO me and
   records the missing deliveries (one read + one batch write). Runs at start, on reconnect, and when the app returns.
========================================================= */

let vnDlvRunning = false;
let vnDlvLast = 0;

async function vnDeliveryCatchUp(force)
{
    if(!currentProfile || !navigator.onLine || vnDlvRunning)
        return;

    if(!force && Date.now() - vnDlvLast < 45000)
        return;

    vnDlvRunning = true;

    vnDlvLast = Date.now();

    try
    {
        const me = currentProfile.id;

        const since = new Date(Date.now() - 3 * 86400000).toISOString();

        const { data:rows,error } =
            await supabaseClient
                .from("messages")
                .select("id,content")
                .neq("sender_id",me)
                .gt("created_at",since)
                .order("created_at",{ ascending:false })
                .limit(300);

        if(error || !rows || !rows.length)
            return;

        const ids = rows
            .filter(row => !deliveredMarkedKeys.has(`${row.id}|${me}`) && !parseCallLog(row.content))
            .map(row => row.id);

        if(!ids.length)
            return;

        const have = new Set();

        for(let i = 0; i < ids.length; i += 100)
        {
            const { data:done } =
                await supabaseClient
                    .from("message_deliveries")
                    .select("message_id")
                    .eq("user_id",me)
                    .in("message_id",ids.slice(i,i + 100));

            (done || []).forEach(row => have.add(row.message_id));
        }

        const missing = ids.filter(id => !have.has(id));

        ids.forEach(id => { if(have.has(id)) deliveredMarkedKeys.add(`${id}|${me}`); });

        for(let i = 0; i < missing.length; i += 100)
        {
            const { error:writeError } =
                await supabaseClient
                    .from("message_deliveries")
                    .upsert(
                        missing.slice(i,i + 100).map(message_id => ({ message_id,user_id:me })),
                        { onConflict:"message_id,user_id" }
                    );

            if(!writeError)
                missing.slice(i,i + 100).forEach(id => deliveredMarkedKeys.add(`${id}|${me}`));
        }
    }
    catch(error)
    {
        console.warn("Delivery catch-up failed; will retry later.",error && error.message || error);
    }
    finally
    {
        vnDlvRunning = false;
    }
}

async function queueOutboxMessage(payload,tempId)
{
    /* Stable IDs make retries idempotent. De-duplicate the local queue
       too, so rapid retries cannot grow it with repeated copies. */
    const queued = { ...payload, id:payload.id || cryptoUUID() };
    const outbox = (await clientDBGet("outboxMessages")) || [];
    const existing = outbox.find(entry => entry && entry.payload && entry.payload.id === queued.id);
    if(existing)
    {
        existing.tempId = existing.tempId || tempId || null;
        existing.queuedAt = Math.min(existing.queuedAt || Date.now(), Date.now());
    }
    else
    {
        /* Keep memory/disk use bounded without silently dropping a new message. */
        if(outbox.length >= 500)
        {
            markMessageFailed(tempId);
            showToast("Offline queue is full. Keep this message copied and try again after reconnecting.");
            return false;
        }
        outbox.push({ payload:queued, tempId:tempId || null, queuedAt:Date.now() });
    }

    await clientDBSet("outboxMessages",outbox);

    vnWalRemove(queued.id);

    vnOutboxChanged(outbox);

    scheduleOutboxRetry(true);

    try
    {
        /* v130: "ready" never resolves when no worker is active; never let that hold the send queue */
        const registration =
            await Promise.race([navigator.serviceWorker.ready,new Promise(resolve => setTimeout(resolve,1500))]);

        if(registration && "sync" in registration)
            await registration.sync.register("flush-outbox");
    }
    catch(error) {}
    return true;
}

/* ---------- VN v11: network-error detection + automatic retry ---------- */

/* VN v12: a request on a weak connection can hang for minutes, which left the
   bubble on "sending" and made people tap send again. Give the insert a
   deadline; because every message has a client-made id, a retry after a
   timeout is safe (duplicate key = "already sent"). */
function vnTimeoutSignal(ms)
{
    try
    {
        const controller = new AbortController();

        setTimeout(() => controller.abort(),ms);

        return controller.signal;
    }
    catch(error)
    {
        return undefined;
    }
}

function isNetworkError(error)
{
    if(!error)
        return false;

    const text =
        `${error.message || ""} ${error.details || ""} ${error.name || ""}`;

    if(/failed to fetch|networkerror|network request failed|load failed|timeout|timed out|aborted|offline/i.test(text))
        return true;

    const code = String(error.code || "");

    /* No SQL/HTTP code at all = the request never got an answer.
       08xxx = connection exception, 57xxx = server shutting down. */
    return !code || code.startsWith("08") || code.startsWith("57");
}

let outboxRetryTimer = null;
let outboxRetryDelay = 2000;

function scheduleOutboxRetry(reset)
{
    if(reset)
        outboxRetryDelay = 2000;

    if(outboxRetryTimer)
        return;

    const wait =
        Math.round(outboxRetryDelay * (0.75 + Math.random() * 0.5));

    outboxRetryDelay =
        Math.min(60000,outboxRetryDelay * 2);

    outboxRetryTimer =
        setTimeout(
            async () =>
            {
                outboxRetryTimer = null;

                /* No point trying while offline or in the background;
                   'online' and visibilitychange will flush instead. */
                if(
                    !navigator.onLine ||
                    document.visibilityState !== "visible" ||
                    !currentProfile
                )
                {
                    scheduleOutboxRetry();

                    return;
                }

                await flushOutboxFromPage();
            },
            wait
        );
}

/* A send whose reply was lost but which the server did store. */
async function settleDuplicateSend(tempId,realId)
{
    const { data } =
        await supabaseClient
            .from("messages")
            .select("*")
            .eq("id",realId)
            .maybeSingle();

    if(data)
        reconcileSentMessage(tempId,data);
}


function cryptoUUID()
{
    if(window.crypto?.randomUUID)
        return window.crypto.randomUUID();

    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
        /[xy]/g,
        c =>
        {
            const r = Math.random() * 16 | 0;

            return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
        }
    );
}

/*
 * Sends messages that were queued while offline, using the signed-in
 * session. (The service worker can only call the API with the public
 * anon key, which row-level security rejects, so queued messages
 * never actually arrived from there.)
 */
let outboxFlushing = false;

/* v75 F1 / 4C-21: the connection strip (js/vn-conn-strip.js) reads the waiting count and can flush on demand */
function vnOutboxChanged(list)
{
    vnOutboxWaiting = (list || []).length;

    try { document.dispatchEvent(new CustomEvent("vn:outbox",{ detail:{ count:(list || []).length } })); } catch(_) {}
}

window.VNOutbox =
{
    count: async () => ((await clientDBGet("outboxMessages")) || []).length,
    flush: () => flushOutboxFromPage()
};

/* v108: the send queue, reworked.
   - Order is kept: while anything is waiting, a new message joins the back of the queue instead of overtaking it.
   - Up to 20 waiting messages go out in ONE request (same order, same client ids, so a repeat is harmless).
   - One bad message no longer blocks the rest: a rejected batch is retried message by message, and a message the
     server refuses for good turns its bubble red ("tap to retry") instead of vanishing.
   - Messages queued while a flush is running are picked up by that same run. */
let vnOutboxWaiting = 0;

async function flushOutboxFromPage()
{
    if(outboxFlushing || !currentProfile || !navigator.onLine)
        return;

    outboxFlushing = true;

    let sent = 0;

    try
    {
        for(let round = 0; round < 12; round++)
        {
            const outbox =
                (await clientDBGet("outboxMessages")) || [];

            vnOutboxWaiting = outbox.length;

            if(!outbox.length)
                break;

            const gone = new Set();      /* payload ids that are settled (sent or refused for good) */

            let stopped = false;

            for(let i = 0; i < outbox.length && !stopped; i += 20)
            {
                const slice = outbox.slice(i,i + 20);

                const batch = await vnSendOutboxSlice(slice);

                batch.done.forEach(id => gone.add(id));

                sent += batch.sent;

                if(batch.offline)
                    stopped = true;
            }

            /* Re-read: anything queued while we were sending stays; settled ones go. */
            const latest =
                (await clientDBGet("outboxMessages")) || [];

            const remaining =
                latest.filter(entry => !gone.has(entry.payload?.id));

            await clientDBSet("outboxMessages",remaining);

            vnOutboxWaiting = remaining.length;

            vnOutboxChanged(remaining);

            if(stopped || !remaining.length || remaining.length === latest.length)
            {
                if(remaining.length)
                    scheduleOutboxRetry();
                else
                    outboxRetryDelay = 2000;

                break;
            }
        }

        if(sent)
        {
            try { document.dispatchEvent(new CustomEvent("vn:outbox-sent",{ detail:{ count:sent } })); } catch(_) {}

            showToast(sent === 1 ? "Queued message sent." : sent + " queued messages sent.");

            loadConversations();
        }
    }
    catch(error)
    {
        console.error("Outbox flush failed:",error);

        scheduleOutboxRetry();
    }
    finally
    {
        outboxFlushing = false;
    }
}

/* Sends one slice (<= 20, oldest first). Returns { done:[ids settled], sent:n, offline:bool }. */
async function vnSendOutboxSlice(slice)
{
    const result = { done:[], sent:0, offline:false };

    const withDeadline = (query,ms) =>
    {
        try
        {
            const signal = vnTimeoutSignal(ms);

            if(signal && typeof query.abortSignal === "function")
                return query.abortSignal(signal);
        }
        catch(error) { /* older client: no deadline */ }

        return query;
    };

    const settle = (item,row) =>
    {
        result.done.push(item.payload.id);
        result.sent++;

        if(row && item.tempId)
            reconcileSentMessage(item.tempId,row);
        else if(!row && item.tempId)
            settleDuplicateSend(item.tempId,item.payload.id).catch(() => {});
    };

    /* 1. the whole slice in one request */
    if(slice.length > 1)
    {
        const { data,error } =
            await withDeadline(
                supabaseClient.from("messages").insert(slice.map(item => item.payload)).select(),
                20000
            );

        if(!error)
        {
            const byId = new Map((data || []).map(row => [row.id,row]));

            slice.forEach(item => settle(item,byId.get(item.payload.id) || null));

            return result;
        }

        if(isNetworkError(error))
        {
            result.offline = true;

            return result;
        }

        /* a duplicate or a refused message inside the slice: find out which one, one by one */
    }

    /* 2. one by one (a slice of one, or a slice that was rejected as a whole) */
    for(let i = 0; i < slice.length; i++)
    {
        const item = slice[i];

        /* v129: a queued reply to a message that was still "sending" carries a temporary id the database refuses */
        if(item.payload && String(item.payload.reply_to_id || "").startsWith("local-"))
            item.payload.reply_to_id = null;

        const { data,error } =
            await withDeadline(
                supabaseClient.from("messages").insert(item.payload).select().maybeSingle(),
                15000
            );

        if(!error)
        {
            settle(item,data || null);

            continue;
        }

        /* 23505 = already delivered (an earlier try got through, or the service worker sent it) */
        if(error.code === "23505")
        {
            settle(item,null);

            continue;
        }

        if(isNetworkError(error))
        {
            /* keep this one and everything after it, in order, and stop */
            result.offline = true;

            return result;
        }

        /* Refused for good (blocked, left the chat, ...): leave the queue and say so on the bubble. */
        result.done.push(item.payload.id);

        if(item.tempId)
            markMessageFailed(item.tempId);

        showToast(vnSendErrorText(error));
    }

    return result;
}

/* =========================================================
   LOCAL MESSAGE MERGE
========================================================= */

function addLocalMessage(message)
{
    /* Never render a message into a chat it doesn't belong to
       (late realtime events, uploads that finish after the user
       switched chats, etc.). */
    if(
        !currentConversation ||
        (
            message.conversation_id &&
            message.conversation_id !== currentConversation.id
        )
    )
        return;

    if(
        currentMessages.some(
            x => x.id === message.id
        )
    )
        return;

    /* v43: the realtime copy of my own message can arrive before the insert reply. The optimistic row carries the
       same client-made id in _payload.id, so settle that row instead of adding a second bubble. */
    if(!message._pending)
    {
        const pendingIdx =
            currentMessages.findIndex(x => x._pending && x._payload && x._payload.id === message.id);

        if(pendingIdx >= 0)
        {
            reconcileSentMessage(currentMessages[pendingIdx].id,message);

            return;
        }
    }

    currentMessages.push(message);

    trimMessageMemoryIfNeeded();

    const container =
        $("messages");

    const wasEmptyState =
        container.querySelector(".empty");

    if(wasEmptyState)
    {
        renderMessages();
        return;
    }

    const nearBottom =
        container.scrollHeight -
        container.scrollTop -
        container.clientHeight < 120;

    /* v144: a message YOU just sent always brings the chat to the bottom, even if you had scrolled up to read */
    const own = !!(currentProfile && message.sender_id === currentProfile.id);

    const newRow =
        createMessageElement(message);

    newRow.classList.add("enter");

    newRow.addEventListener(
        "animationend",
        () => newRow.classList.remove("enter"),
        { once:true }
    );

    container.appendChild(newRow);

    if(nearBottom || own)
    {
        requestAnimationFrame(
            () =>
            {
                /* Smooth nudge when someone else's message lands while you're at the bottom; instant when it's your own. */
                container.scrollTo(
                    {
                        top:container.scrollHeight,
                        behavior:own ? "auto" : "smooth"
                    }
                );

                /* v144: the new row is still growing (enter animation, late image/font layout) when that scroll starts, so it used to
                   land a few pixels short. Re-pin once the row has settled, unless the person has scrolled away meanwhile. */
                const settle = () =>
                {
                    if(currentConversation?.id !== message.conversation_id)
                        return;

                    const away = container.scrollHeight - container.scrollTop - container.clientHeight;

                    if(own || away < 160)
                        container.scrollTop = container.scrollHeight;

                    if(typeof updateScrollBottomFab === "function")
                        updateScrollBottomFab();
                };

                setTimeout(settle,420);
                setTimeout(settle,1100);
            }
        );
    }
    else if(message.sender_id !== currentProfile.id)
    {
        bumpScrollBottomUnread();
    }

    requestAnimationFrame(updateScrollBottomFab);
}


/*
 * RAM MANAGEMENT
 *
 * A conversation left open for a long session (or a very busy
 * group chat) previously grew currentMessages and the #messages
 * DOM without any limit -- every incoming message added another
 * row forever. This keeps only the most recent
 * MESSAGE_MEMORY_CAP rows in memory/DOM once a conversation is
 * actively scrolled near the bottom; older ones are simply
 * re-fetched from Supabase (loadMessages) if the user scrolls
 * back up or reopens the chat, same as any chat app's pagination.
 */
const MESSAGE_MEMORY_CAP = 200;
const MESSAGE_MEMORY_TRIM_TO = 150;

function trimMessageMemoryIfNeeded()
{
    if(currentMessages.length <= MESSAGE_MEMORY_CAP)
        return;

    const container = $("messages");

    const nearBottom =
        container.scrollHeight -
        container.scrollTop -
        container.clientHeight < 200;

    if(!nearBottom)
        return;

    const removeCount =
        currentMessages.length - MESSAGE_MEMORY_TRIM_TO;

    currentMessages.splice(0,removeCount);

    for(let i = 0; i < removeCount; i++)
    {
        const firstRow = container.querySelector(".message-row");

        if(firstRow)
            firstRow.remove();
    }
}


/*
 * Manual "Free up memory" action for Settings -- trims the open
 * conversation's messages regardless of scroll position, clears
 * the notified-message dedupe set back down, and drops the
 * in-memory call-history/contacts caches so they're re-fetched
 * fresh next time they're needed instead of sitting around.
 */
function freeUpMemory()
{
    if(currentMessages.length > MESSAGE_MEMORY_TRIM_TO)
    {
        const removeCount =
            currentMessages.length - MESSAGE_MEMORY_TRIM_TO;

        currentMessages.splice(0,removeCount);

        renderMessages();
    }

    if(notifiedMessageIds.size > 50)
    {
        const keepFrom =
            Array.from(notifiedMessageIds).slice(-50);

        notifiedMessageIds.clear();

        keepFrom.forEach(id => notifiedMessageIds.add(id));
    }

    showToast("Freed up memory.");
}

$("freeUpMemoryBtn")
?.addEventListener(
    "click",
    freeUpMemory
);


/* =========================================================
   ATTACHMENTS
========================================================= */

$("attachBtn")
.addEventListener(
    "click",
    () =>
        $("fileInput").click()
);


$("fileInput")
.addEventListener(
    "change",
    uploadAttachment
);


async function uploadAttachment()
{
    const file =
        $("fileInput").files[0];

    if(!file || !currentConversation)
        return;

    const targetConversationId =
        currentConversation.id;


    showToast(
        "Uploading..."
    );


    const safeName =
        file.name
            .replace(
                /[^a-zA-Z0-9._-]/g,
                "_"
            );


    const path =
        `${currentProfile.id}/${Date.now()}_${safeName}`;


    const { error:uploadError } =
        await supabaseClient
            .storage
            .from("vnmessenger")
            .upload(
                path,
                file,
                {
                    upsert:false
                }
            );


    if(uploadError)
    {
        console.error(uploadError);

        showToast(
            "Upload failed. Please try again in a moment."
        );

        $("fileInput").value = "";

        return;
    }


    const { data:urlData } =
        supabaseClient
            .storage
            .from("vnmessenger")
            .getPublicUrl(path);


    const messageType =
        file.type.startsWith("image/")
            ? "image"
            : file.type.startsWith("video/")
                ? "video"
                : file.type.startsWith("audio/")
                    ? "audio"
                    : "file";


    const { data,error } =
        await supabaseClient
            .from("messages")
            .insert(
                {
                    conversation_id:
                        targetConversationId,

                    sender_id:
                        currentProfile.id,

                    content:
                        (window.VN15?.takeCaption?.() || null),

                    message_type:
                        messageType,

                    attachment_url:
                        urlData.publicUrl +
                        (window.VN15?.takeClipFragment?.() || ""),

                    attachment_name:
                        file.name,

                    attachment_type:
                        window.VNPro?.uploadedType?.(file) ?? file.type,

                    attachment_size:
                        window.VNPro?.uploadedSize?.(file) ?? file.size
                }
            )
            .select()
            .single();


    if(error)
    {
        console.error(error);

        showToast(
            "Attachment message failed."
        );

        return;
    }


    addLocalMessage(data);

    $("fileInput").value = "";

    showToast(
        "Attachment sent."
    );
}


/* =========================================================
   SHARE TARGET
   Lets other apps share links/text/media INTO VNmessenger via
   the OS share sheet, the same way WhatsApp shows up there.
   See manifest.json's share_target + sw.js's fetch handler for
   how the shared payload gets stashed in IndexedDB before the
   app is even running; this picks it up on launch.
========================================================= */

let pendingSharePayload = null;
let shareTargetSelectedIds = new Set();

async function handleShareTargetLaunch()
{
    /* v55: do not depend on the ?share-target=1 flag. The flag can be lost
       (login screen, redirect, reload) while the shared payload is still
       waiting in IndexedDB, and the share was silently dropped. */
    const params =
        new URLSearchParams(location.search);

    if(params.get("share-target"))
        history.replaceState(
            null,
            "",
            location.pathname
        );

    const payload =
        await clientDBGet("pending-share");

    if(!payload)
        return;

    await clientDBDelete("pending-share");

    /* a share nobody picked up for 6 hours is stale */
    if(payload.receivedAt &&
       Date.now() - payload.receivedAt > 6 * 3600 * 1000)
        return;

    /* some apps only send a title: keep it as the message text */
    if(!payload.text && !payload.url && payload.title)
        payload.text = payload.title;

    if(!payload.text &&
       !payload.url &&
       !(payload.files && payload.files.length))
        return;

    pendingSharePayload =
        payload;

    openShareTargetModal();
}

/* Shares that arrive while the app is already open and signed in. */
document.addEventListener(
    "visibilitychange",
    () =>
    {
        if(document.visibilityState === "visible" &&
           typeof currentProfile !== "undefined" &&
           currentProfile &&
           !pendingSharePayload)
            handleShareTargetLaunch().catch(() => {});
    }
);

function openShareTargetModal()
{
    if(!pendingSharePayload)
        return;

    shareTargetSelectedIds =
        new Set();

    renderShareTargetPreview();

    renderShareTargetList();

    updateShareTargetSendBar();

    const searchInput =
        $("shareTargetSearchInput");

    if(searchInput)
        searchInput.value = "";

    $("shareTargetModal")
        .classList.add("show");
}

function renderShareTargetPreview()
{
    const container =
        $("shareTargetPreview");

    if(!container)
        return;

    const payload =
        pendingSharePayload;

    if(!payload)
    {
        container.innerHTML = "";

        return;
    }

    const file =
        payload.files &&
        payload.files[0];

    const isImage =
        file &&
        (file.type || "").startsWith("image/");

    const thumb =
        isImage
            ? `<img src="${URL.createObjectURL(file)}">`
            : "";

    const textLine =
        payload.text ||
        payload.url ||
        payload.title ||
        "";

    const countLine =
        payload.files && payload.files.length
            ? (
                payload.files.length === 1
                    ? (file?.name || "1 attachment")
                    : `${payload.files.length} attachments`
            )
            : "";

    if(!textLine && !countLine)
    {
        container.innerHTML =
            `<div class="share-target-preview-text">Sharing to VNmessenger</div>`;

        return;
    }

    container.innerHTML =
        thumb +
        `<div class="share-target-preview-text">` +
        (
            countLine
                ? `<div class="share-target-preview-title">${escapeHTML(countLine)}</div>`
                : ""
        ) +
        (
            textLine
                ? `<div>${escapeHTML(textLine)}</div>`
                : ""
        ) +
        `</div>`;
}

function renderShareTargetList()
{
    const listEl =
        $("shareTargetList");

    if(!listEl)
        return;

    const searchInput =
        $("shareTargetSearchInput");

    const query =
        (searchInput?.value || "")
            .trim()
            .toLowerCase();

    const items =
        lastLoadedConversationItems ||
        [];

    const filtered =
        items.filter(item =>
        {
            const name =
                item.other?.display_name ||
                item.other?.username ||
                item.conversation.name ||
                "";

            return name
                .toLowerCase()
                .includes(query);
        });

    if(!filtered.length)
    {
        listEl.innerHTML =
            `<div class="empty">No matching chats.</div>`;

        return;
    }

    listEl.innerHTML =
        filtered.map(item =>
        {
            const name =
                item.other?.display_name ||
                item.other?.username ||
                item.conversation.name ||
                "Chat";

            const selected =
                shareTargetSelectedIds.has(
                    item.conversation.id
                );

            return `
                <div
                    class="list-item${selected ? " share-selected" : ""}"
                    data-conversation="${item.conversation.id}"
                >

                    <div class="avatar">
                        ${
                            item.other?.avatar_url
                                ? `<img src="${escapeHTML(item.other.avatar_url)}">`
                                : escapeHTML(initials(name))
                        }
                    </div>

                    <div style="flex:1;overflow:hidden;">
                        <div style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                            ${escapeHTML(name)}
                        </div>
                    </div>

                    <div class="share-check">&#10003;</div>

                </div>
            `;
        }).join("");

    listEl
        .querySelectorAll(".list-item")
        .forEach(el =>
        {
            el.addEventListener(
                "click",
                () =>
                    toggleShareTargetSelection(
                        el.dataset.conversation
                    )
            );
        });
}

function toggleShareTargetSelection(conversationId)
{
    if(shareTargetSelectedIds.has(conversationId))
        shareTargetSelectedIds.delete(conversationId);
    else
        shareTargetSelectedIds.add(conversationId);

    renderShareTargetList();

    updateShareTargetSendBar();
}

function updateShareTargetSendBar()
{
    const bar =
        $("shareTargetSendBar");

    const btn =
        $("shareTargetSendBtn");

    if(!bar || !btn)
        return;

    if(!shareTargetSelectedIds.size)
    {
        bar.classList.add("hidden");

        return;
    }

    bar.classList.remove("hidden");

    btn.textContent =
        `Send (${shareTargetSelectedIds.size})`;
}

/*
 * Uploads one shared file into a specific conversation and inserts
 * its attachment message row. Mirrors uploadAttachment() above but
 * is parameterized by conversationId instead of reading the
 * currently-open chat/file-input, since a share can target a
 * conversation that isn't the one currently open (or none at all).
 */
async function uploadFileToConversation(conversationId,file)
{
    try
    {
        const safeName =
            (file.name || "shared_file")
                .replace(
                    /[^a-zA-Z0-9._-]/g,
                    "_"
                );

        const path =
            `${currentProfile.id}/${Date.now()}_${safeName}`;

        const { error:uploadError } =
            await supabaseClient
                .storage
                .from("vnmessenger")
                .upload(
                    path,
                    file,
                    {
                        upsert:false
                    }
                );

        if(uploadError)
        {
            console.error(uploadError);

            return false;
        }

        const { data:urlData } =
            supabaseClient
                .storage
                .from("vnmessenger")
                .getPublicUrl(path);

        const messageType =
            (file.type || "").startsWith("image/")
                ? "image"
                : (file.type || "").startsWith("video/")
                    ? "video"
                    : (file.type || "").startsWith("audio/")
                        ? "audio"
                        : "file";

        const { error } =
            await supabaseClient
                .from("messages")
                .insert(
                    {
                        conversation_id:
                            conversationId,

                        sender_id:
                            currentProfile.id,

                        content:null,

                        message_type:
                            messageType,

                        attachment_url:
                            urlData.publicUrl,

                        attachment_name:
                            file.name || safeName,

                        attachment_type:
                            file.type || "",

                        attachment_size:
                            file.size || 0
                    }
                );

        if(error)
        {
            console.error(error);

            return false;
        }

        return true;
    }
    catch(error)
    {
        console.error(error);

        return false;
    }
}

/*
 * Sends the whole shared payload (any text/url as one message, plus
 * one message per shared file) into a single conversation.
 */
async function sendSharedPayloadToConversation(conversationId,payload)
{
    try
    {
        const textContent =
            [payload.text,payload.url]
                .filter(Boolean)
                .join("\n") ||
            null;

        if(textContent)
        {
            const { error } =
                await supabaseClient
                    .from("messages")
                    .insert(
                        {
                            conversation_id:
                                conversationId,

                            sender_id:
                                currentProfile.id,

                            content:
                                textContent,

                            message_type:"text"
                        }
                    );

            if(error)
            {
                console.error(error);

                return false;
            }
        }

        if(payload.files && payload.files.length)
        {
            for(const file of payload.files)
            {
                const ok =
                    await uploadFileToConversation(
                        conversationId,
                        file
                    );

                if(!ok)
                    return false;
            }
        }

        return true;
    }
    catch(error)
    {
        console.error(error);

        return false;
    }
}

async function sendPendingShareToSelected()
{
    if(!pendingSharePayload || !shareTargetSelectedIds.size)
        return;

    const btn =
        $("shareTargetSendBtn");

    const originalText =
        btn?.textContent;

    if(btn)
    {
        btn.disabled = true;

        btn.textContent = "Sending...";
    }

    const targetIds =
        Array.from(shareTargetSelectedIds);

    const payload =
        pendingSharePayload;

    let successCount = 0;

    for(const conversationId of targetIds)
    {
        const ok =
            await sendSharedPayloadToConversation(
                conversationId,
                payload
            );

        if(ok)
            successCount++;
    }

    if(btn)
    {
        btn.disabled = false;

        btn.textContent = originalText;
    }

    $("shareTargetModal")
        ?.classList.remove("show");

    pendingSharePayload = null;

    shareTargetSelectedIds = new Set();

    if(successCount)
        showToast(
            successCount === 1
                ? "Sent."
                : `Sent to ${successCount} chats.`
        );
    else
        showToast(
            "Failed to send."
        );

    if(targetIds.length === 1 && successCount === 1)
        openConversation(targetIds[0]);

    // A shared message may have landed in a chat other than the one
    // currently open -- refresh previews/ordering either way.
    loadConversations();
}

$("closeShareTargetModal")
?.addEventListener(
    "click",
    () =>
    {
        $("shareTargetModal")
            .classList.remove("show");

        pendingSharePayload = null;

        shareTargetSelectedIds = new Set();
    }
);

$("shareTargetSearchInput")
?.addEventListener(
    "input",
    renderShareTargetList
);

$("shareTargetSendBtn")
?.addEventListener(
    "click",
    sendPendingShareToSelected
);


/* =========================================================
   VOICE MESSAGES
========================================================= */

/* =========================================================
   VOICE MESSAGES: recording + playback

   Recording used to be a plain "Recording... tap again to send" toast
   with no way to see how long you'd been talking or to bail out
   without sending. It's now a proper recording bar (live waveform
   driven by an AnalyserNode + a running timer) with an explicit
   cancel button, and sent voice notes render as an Instagram-style
   waveform + scrub bar instead of the browser's default <audio
   controls> widget.
========================================================= */

let voiceRecorder = null;
let voiceChunks = [];
let voiceStream = null;
let voiceRecording = false;
let voiceStartedAt = 0;
let voiceCancelled = false;

let voiceAudioCtx = null;
let voiceAnalyser = null;
let voiceMeterRaf = null;
let voiceRecordTimerInterval = null;
const VOICE_LIVE_BARS = 34;
let voiceLiveLevels = new Array(VOICE_LIVE_BARS).fill(2);

const voiceBtn =
    $("voiceBtn");

if(voiceBtn)
{
    voiceBtn.addEventListener(
        "click",
        () =>
        {
            if(voiceRecording)
                stopVoiceRecording(true);
            else
                startVoiceRecording();
        }
    );
}

$("voiceCancelBtn")
?.addEventListener(
    "click",
    () =>
    {
        voiceCancelled = true;

        stopVoiceRecording(false);
    }
);

function formatVoiceTime(totalSeconds)
{
    const s =
        Math.max(0,Math.floor(totalSeconds || 0));

    return (
        Math.floor(s / 60) +
        ":" +
        String(s % 60).padStart(2,"0")
    );
}

function drawVoiceBars(canvas,levels,progressRatio)
{
    const ctx = canvas.getContext("2d");

    const dpr = window.devicePixelRatio || 1;

    const cssW = canvas.clientWidth || canvas.width;
    const cssH = canvas.clientHeight || canvas.height;

    if(canvas.width !== cssW * dpr || canvas.height !== cssH * dpr)
    {
        canvas.width = cssW * dpr;
        canvas.height = cssH * dpr;
    }

    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,cssW,cssH);

    const n = levels.length;

    const gap = 2;

    const barW = Math.max(1.5,(cssW - gap * (n - 1)) / n);

    const styles = getComputedStyle(canvas);

    const played =
        styles.getPropertyValue("--voice-played").trim() || "#5865f2";

    const unplayed =
        styles.getPropertyValue("--voice-unplayed").trim() ||
        "rgba(120,144,156,.45)";

    for(let i = 0; i < n; i++)
    {
        const h = Math.max(2,levels[i] * cssH);

        const x = i * (barW + gap);
        const y = (cssH - h) / 2;

        const isPlayed =
            progressRatio != null &&
            (i / n) <= progressRatio;

        ctx.fillStyle = isPlayed ? played : unplayed;

        if(ctx.roundRect)
        {
            ctx.beginPath();
            ctx.roundRect(x,y,barW,h,barW / 2);
            ctx.fill();
        }
        else
        {
            ctx.fillRect(x,y,barW,h);
        }
    }
}

function startVoiceLiveMeter()
{
    try
    {
        voiceAudioCtx =
            new (window.AudioContext || window.webkitAudioContext)();

        voiceAnalyser =
            voiceAudioCtx.createAnalyser();

        voiceAnalyser.fftSize = 256;

        voiceAudioCtx
            .createMediaStreamSource(voiceStream)
            .connect(voiceAnalyser);
    }
    catch(error)
    {
        console.warn("Live waveform unavailable:",error);

        voiceAnalyser = null;
    }

    voiceLiveLevels = new Array(VOICE_LIVE_BARS).fill(0.06);

    const canvas = $("voiceRecordWave");

    const data =
        voiceAnalyser
            ? new Uint8Array(voiceAnalyser.frequencyBinCount)
            : null;

    const tick = () =>
    {
        let level = 0.06;

        if(voiceAnalyser && data)
        {
            voiceAnalyser.getByteTimeDomainData(data);

            let sum = 0;

            for(let i = 0; i < data.length; i++)
            {
                const v = (data[i] - 128) / 128;

                sum += v * v;
            }

            level = Math.min(
                1,
                Math.sqrt(sum / data.length) * 4 + 0.06
            );
        }

        voiceLiveLevels.shift();
        voiceLiveLevels.push(level);

        if(canvas)
            drawVoiceBars(canvas,voiceLiveLevels,null);

        voiceMeterRaf = requestAnimationFrame(tick);
    };

    voiceMeterRaf = requestAnimationFrame(tick);
}

function stopVoiceLiveMeter()
{
    if(voiceMeterRaf)
        cancelAnimationFrame(voiceMeterRaf);

    voiceMeterRaf = null;

    if(voiceAudioCtx)
    {
        voiceAudioCtx.close().catch(() => {});

        voiceAudioCtx = null;
    }

    voiceAnalyser = null;
}

/* v134: recorder rebuilt. Fixes: Safari/iOS got a "webm" file it cannot play (now the format the browser really records is used and labelled),
   a note recorded in one chat could be sent into another after switching chats, a second tap during the permission prompt opened two mics,
   no echo/noise cleanup, and no recovery when the mic was taken (phone call, another app, Bluetooth switch). */
const VOICE_MIME_PREFS = ["audio/webm;codecs=opus","audio/webm","audio/mp4;codecs=mp4a.40.2","audio/mp4","audio/ogg;codecs=opus","audio/aac"];
const VOICE_MAX_SECONDS = 15 * 60;
let voiceStarting = false;
let voiceTarget = null;       /* { conversationId, replyId } captured when recording starts */
let voiceMime = "audio/webm"; /* base type of what the recorder really produces */
let voiceWakeLock = null;
let voiceMaxTimer = null;

function pickVoiceMime()
{
    if(typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported)
        return "";

    for(const t of VOICE_MIME_PREFS)
    {
        try { if(MediaRecorder.isTypeSupported(t)) return t; } catch(_) {}
    }

    return "";
}

function voiceExtFor(mime)
{
    if(/mp4|aac|m4a/.test(mime)) return "m4a";
    if(/ogg/.test(mime)) return "ogg";
    return "webm";
}

function voiceMicErrorText(error)
{
    const name = (error && error.name) || "";

    if(!window.isSecureContext)
        return "Recording needs a secure (https) page.";
    if(name === "NotAllowedError" || name === "SecurityError")
        return "Microphone is blocked. Allow it in the browser's site settings, then try again.";
    if(name === "NotFoundError" || name === "OverconstrainedError")
        return "No microphone found on this device.";
    if(name === "NotReadableError" || name === "AbortError")
        return "The microphone is busy (a call or another app is using it).";

    return "Could not start the microphone.";
}

async function voiceAcquireStream()
{
    const nice = { echoCancellation:true, noiseSuppression:true, autoGainControl:true, channelCount:1 };

    try
    {
        return await navigator.mediaDevices.getUserMedia({ audio:nice });
    }
    catch(error)
    {
        /* a device that rejects the tuning options still gets a plain recording */
        if(error && (error.name === "OverconstrainedError" || error.name === "TypeError"))
            return await navigator.mediaDevices.getUserMedia({ audio:true });

        throw error;
    }
}

async function voiceHoldWake()
{
    try
    {
        if(navigator.wakeLock && !voiceWakeLock)
        {
            voiceWakeLock = await navigator.wakeLock.request("screen");
            voiceWakeLock.addEventListener("release", () => { voiceWakeLock = null; });
        }
    }
    catch(_) {}
}

function voiceReleaseWake()
{
    try { if(voiceWakeLock) voiceWakeLock.release(); } catch(_) {}
    voiceWakeLock = null;
}

async function startVoiceRecording()
{
    if(!currentConversation)
    {
        showToast("Open a chat first.");
        return;
    }

    if(voiceRecording || voiceStarting)
        return;

    if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined")
    {
        showToast(window.isSecureContext ? "This browser cannot record audio." : "Recording needs a secure (https) page.");
        return;
    }

    voiceStarting = true;

    try
    {
        voiceStream = await voiceAcquireStream();
    }
    catch(error)
    {
        console.error(error);
        voiceStarting = false;
        showToast(voiceMicErrorText(error));
        return;
    }

    voiceChunks = [];
    voiceCancelled = false;

    const wanted = pickVoiceMime();

    try
    {
        voiceRecorder = wanted ? new MediaRecorder(voiceStream,{ mimeType:wanted, audioBitsPerSecond:64000 }) : new MediaRecorder(voiceStream);
    }
    catch(error)
    {
        try { voiceRecorder = new MediaRecorder(voiceStream); }
        catch(error2)
        {
            console.error(error2);
            voiceStream.getTracks().forEach(t => t.stop());
            voiceStream = null;
            voiceStarting = false;
            showToast("This browser cannot record audio.");
            return;
        }
    }

    voiceMime = String(voiceRecorder.mimeType || wanted || "audio/webm").split(";")[0].toLowerCase();

    /* the chat the note belongs to is fixed now, not when the send happens */
    voiceTarget = { conversationId:currentConversation.id, replyId:vnReplyId() };

    voiceRecorder.ondataavailable = (event) =>
    {
        if(event.data && event.data.size > 0)
            voiceChunks.push(event.data);
    };

    voiceRecorder.onerror = () =>
    {
        if(voiceRecording)
        {
            showToast("Recording stopped unexpectedly.");
            stopVoiceRecording(voiceChunks.length > 0);
        }
    };

    voiceRecorder.onstop = () =>
    {
        if(!voiceCancelled)
            sendVoiceMessage();
    };

    /* mic taken by a call / another app: keep what was recorded so far instead of losing it */
    voiceStream.getTracks().forEach(t =>
    {
        t.onended = () =>
        {
            if(voiceRecording)
            {
                showToast("Microphone was interrupted. Sending what was recorded.");
                stopVoiceRecording(true);
            }
        };
    });

    voiceRecorder.start(250); /* a chunk every 250 ms, so a crash or long note never loses everything */

    voiceStarting = false;
    voiceRecording = true;
    voiceStartedAt = Date.now();

    voiceBtn.classList.add("recording");
    voiceBtn.title = "Stop and send";

    const composerEl = voiceBtn.closest(".composer");

    if(composerEl)
        composerEl.classList.add("recording");

    $("voiceRecordBar").hidden = false;
    $("voiceRecordTime").textContent = "0:00";

    voiceRecordTimerInterval = setInterval(() =>
        $("voiceRecordTime").textContent = formatVoiceTime((Date.now() - voiceStartedAt) / 1000), 250);

    clearTimeout(voiceMaxTimer);
    voiceMaxTimer = setTimeout(() =>
    {
        if(voiceRecording)
        {
            showToast("Reached the 15 minute limit. Sending.");
            stopVoiceRecording(true);
        }
    }, VOICE_MAX_SECONDS * 1000);

    voiceHoldWake();
    startVoiceLiveMeter();
}

function stopVoiceRecording(shouldSend)
{
    if(!voiceRecording)
        return;

    voiceRecording = false;
    voiceStarting = false;
    clearTimeout(voiceMaxTimer);
    voiceReleaseWake();

    voiceBtn.classList.remove("recording");
    voiceBtn.title = "Record voice message";

    const composerEl = voiceBtn.closest(".composer");

    if(composerEl)
        composerEl.classList.remove("recording");

    $("voiceRecordBar").hidden = true;

    clearInterval(voiceRecordTimerInterval);
    stopVoiceLiveMeter();

    if(!shouldSend)
    {
        voiceCancelled = true;
        voiceChunks = [];

        if(voiceRecorder)
            voiceRecorder.onstop = () => {};
    }

    if(voiceRecorder && voiceRecorder.state !== "inactive")
    {
        try { if(shouldSend) voiceRecorder.requestData(); } catch(_) {}

        try { voiceRecorder.stop(); }
        catch(_) { if(shouldSend && voiceChunks.length) sendVoiceMessage(); }
    }

    if(voiceStream)
    {
        voiceStream.getTracks().forEach(t => { t.onended = null; t.stop(); });
        voiceStream = null;
    }
}

document.addEventListener("visibilitychange", () =>
{
    if(!document.hidden && voiceRecording)
        voiceHoldWake(); /* the browser drops a wake lock when the tab was hidden */
});

async function sendVoiceMessage()
{
    const durationSec = (Date.now() - voiceStartedAt) / 1000;

    if(!voiceChunks.length || durationSec < 1)
    {
        showToast("Recording too short.");
        return;
    }

    const target = voiceTarget || { conversationId:currentConversation && currentConversation.id, replyId:null };

    if(!target.conversationId)
        return;

    const mime = voiceMime || "audio/webm";
    const ext = voiceExtFor(mime);
    const blob = new Blob(voiceChunks, { type:mime });

    voiceChunks = [];

    const inThatChat = () => !!currentConversation && currentConversation.id === target.conversationId;

    /* Decode locally right away so the sender sees the real waveform
       immediately, instead of waiting on an upload + fetch round trip. */
    const localUrl = URL.createObjectURL(blob);

    voicePeaksCache.set(localUrl, await decodeAudioPeaks(localUrl,VOICE_BUBBLE_BARS).catch(() => null));

    const tempId = "local-voice-" + cryptoRandomId();

    if(inThatChat())
    {
        addLocalMessage(
            {
                id:tempId,
                conversation_id:target.conversationId,
                sender_id:currentProfile.id,
                content:null,
                message_type:"audio",
                attachment_url:localUrl,
                attachment_name:"Voice message",
                attachment_type:mime,
                attachment_size:blob.size,
                reply_to_id:null,
                created_at:new Date().toISOString(),
                is_edited:false,
                is_deleted:false,
                _pending:true
            }
        );
    }

    const path = `${currentProfile.id}/${Date.now()}_voice.${ext}`;

    /* one retry for a flaky connection before giving up */
    let uploadError = null;

    for(let attempt = 0; attempt < 2; attempt++)
    {
        const res = await supabaseClient.storage.from("vnmessenger").upload(path, blob, { upsert:attempt > 0, contentType:mime });

        uploadError = res.error;

        if(!uploadError)
            break;

        await new Promise(r => setTimeout(r, 900));
    }

    if(uploadError)
    {
        console.error(uploadError);
        markMessageFailed(tempId);
        showToast("Voice message upload failed. Check your connection and try again.");
        return;
    }

    const { data:urlData } = supabaseClient.storage.from("vnmessenger").getPublicUrl(path);

    const { data,error } =
        await supabaseClient
            .from("messages")
            .insert(
                {
                    conversation_id:target.conversationId,
                    sender_id:currentProfile.id,
                    content:null,
                    message_type:"audio",
                    attachment_url:urlData.publicUrl,
                    attachment_name:"Voice message",
                    attachment_type:mime,
                    attachment_size:blob.size,
                    reply_to_id:target.replyId && !String(target.replyId).startsWith("local-") ? target.replyId : null
                }
            )
            .select()
            .single();

    if(error)
    {
        console.error(error);
        markMessageFailed(tempId);
        showToast(typeof vnSendErrorText === "function" ? vnSendErrorText(error) : "Voice message failed.");
        return;
    }

    const cached = voicePeaksCache.get(localUrl);

    if(cached)
        voicePeaksCache.set(data.attachment_url,cached);

    if(inThatChat())
        reconcileSentMessage(tempId,data);

    if(target.replyId && inThatChat())
        clearReply();

    voiceTarget = null;
}


/*
 * PLAYBACK: waveform + scrub bar
 *
 * One shared <audio> element drives whichever voice bubble is
 * currently playing (so starting one pauses any other), and each
 * bubble owns just its bars + time label. Peaks are decoded once per
 * URL and cached -- switching chats and coming back doesn't redecode.
 */

const VOICE_BUBBLE_BARS = 40;
const voicePeaksCache = new Map();
let voiceSharedAudio = null;
let voiceActiveMessageId = null;
let voicePlaybackRaf = null;

function cryptoRandomId()
{
    if(window.crypto?.randomUUID)
        return window.crypto.randomUUID();

    return Date.now() + "-" + Math.random().toString(36).slice(2);
}

async function decodeAudioPeaks(url,barCount)
{
    if(voicePeaksCache.has(url))
        return voicePeaksCache.get(url);

    const response = await fetch(window.VNMedia ? await window.VNMedia.url(url) : url);

    const arrayBuffer = await response.arrayBuffer();

    const AudioCtx = window.AudioContext || window.webkitAudioContext;

    const ctx = new AudioCtx();

    let peaks = null;

    try
    {
        const audioBuffer =
            await ctx.decodeAudioData(arrayBuffer);

        const channel = audioBuffer.getChannelData(0);

        const blockSize = Math.max(1,Math.floor(channel.length / barCount));

        const raw = [];

        for(let i = 0; i < barCount; i++)
        {
            const start = i * blockSize;

            let peak = 0;

            for(let j = 0; j < blockSize && start + j < channel.length; j++)
                peak = Math.max(peak,Math.abs(channel[start + j]));

            raw.push(peak);
        }

        const max = Math.max(0.05,...raw);

        peaks =
            {
                levels:raw.map(v => Math.max(0.08,v / max)),
                duration:audioBuffer.duration
            };
    }
    finally
    {
        ctx.close().catch(() => {});
    }

    voicePeaksCache.set(url,peaks);

    return peaks;
}

function placeholderPeaks(seed,barCount)
{
    /* Deterministic (same message always looks the same) stand-in
       shown the instant a bubble renders, before/if real decoding
       finishes -- better than a flat line or a blank gap. */
    let x = 0;

    for(let i = 0; i < seed.length; i++)
        x = (x * 31 + seed.charCodeAt(i)) >>> 0;

    const levels = [];

    for(let i = 0; i < barCount; i++)
    {
        x = (x * 1103515245 + 12345) >>> 0;

        levels.push(0.2 + (x % 1000) / 1000 * 0.65);
    }

    return levels;
}

function buildVoiceMessageUI(message)
{
    const wrap =
        document.createElement("div");

    wrap.className = "voice-player";

    const playBtn =
        document.createElement("button");

    playBtn.type = "button";

    playBtn.className = "voice-play-btn";

    playBtn.setAttribute("aria-label","Play voice message");

    playBtn.innerHTML =
        '<svg class="icon voice-icon-play" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>' +
        '<svg class="icon voice-icon-pause" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';

    const waveArea =
        document.createElement("div");

    waveArea.className = "voice-wave-area";

    const canvas =
        document.createElement("canvas");

    canvas.className = "voice-wave-canvas";

    canvas.width = 200;
    canvas.height = 32;

    waveArea.appendChild(canvas);

    const time =
        document.createElement("span");

    time.className = "voice-time";

    time.textContent = "0:00";

    wrap.append(playBtn,waveArea,time);

    let levels = placeholderPeaks(message.id,VOICE_BUBBLE_BARS);
    let duration = 0;
    let progressRatio = 0;

    const redraw = () =>
        drawVoiceBars(canvas,levels,progressRatio);

    requestAnimationFrame(redraw);

    decodeAudioPeaks(message.attachment_url,VOICE_BUBBLE_BARS)
        .then(peaks =>
        {
            if(!peaks)
                return;

            levels = peaks.levels;
            duration = peaks.duration;

            if(voiceActiveMessageId !== message.id)
                time.textContent = formatVoiceTime(duration);

            redraw();
        })
        .catch(() => {});

    function isThisPlaying()
    {
        return (
            voiceActiveMessageId === message.id &&
            voiceSharedAudio &&
            !voiceSharedAudio.paused
        );
    }

    function syncPlayingVisual()
    {
        wrap.classList.toggle("playing",isThisPlaying());
    }

    function seekFromClientX(clientX)
    {
        const rect = waveArea.getBoundingClientRect();

        const ratio =
            Math.min(1,Math.max(0,(clientX - rect.left) / rect.width));

        const targetDuration =
            duration ||
            voiceSharedAudio?.duration ||
            0;

        if(voiceActiveMessageId === message.id && voiceSharedAudio)
        {
            voiceSharedAudio.currentTime = ratio * targetDuration;

            progressRatio = ratio;

            time.textContent = formatVoiceTime(voiceSharedAudio.currentTime);

            redraw();
        }
        else
        {
            progressRatio = ratio;

            redraw();

            playFromHere(ratio * targetDuration);
        }
    }

    function playFromHere(startAt)
    {
        if(!voiceSharedAudio)
        {
            voiceSharedAudio = new Audio();

            voiceSharedAudio.preload = "metadata";
        }

        if(voiceActiveMessageId !== message.id)
        {
            document
                .querySelectorAll(".voice-player.playing")
                .forEach(el => el.classList.remove("playing"));

            voiceSharedAudio.pause();

            voiceSharedAudio.src = message.attachment_url;

            voiceActiveMessageId = message.id;
        }

        if(startAt != null)
            voiceSharedAudio.currentTime = startAt;

        voiceSharedAudio
            .play()
            .catch(error => console.warn("Voice playback failed:",error));

        wrap.classList.add("playing");

        if(voicePlaybackRaf)
            cancelAnimationFrame(voicePlaybackRaf);

        const tick = () =>
        {
            if(voiceActiveMessageId !== message.id)
                return;

            if(voiceSharedAudio.duration)
                progressRatio =
                    voiceSharedAudio.currentTime / voiceSharedAudio.duration;

            time.textContent =
                formatVoiceTime(voiceSharedAudio.currentTime);

            redraw();

            if(!voiceSharedAudio.paused)
                voicePlaybackRaf = requestAnimationFrame(tick);
        };

        tick();

        const onEnded = () =>
        {
            progressRatio = 0;

            time.textContent = formatVoiceTime(duration);

            wrap.classList.remove("playing");

            redraw();
        };

        voiceSharedAudio.onpause = () => wrap.classList.remove("playing");
        voiceSharedAudio.onplay = () => wrap.classList.add("playing");
        voiceSharedAudio.onended = onEnded;
    }

    playBtn.addEventListener(
        "click",
        (event) =>
        {
            event.stopPropagation();

            if(isThisPlaying())
            {
                voiceSharedAudio.pause();

                return;
            }

            playFromHere(
                voiceActiveMessageId === message.id
                    ? voiceSharedAudio.currentTime
                    : 0
            );
        }
    );

    waveArea.addEventListener(
        "click",
        (event) =>
        {
            event.stopPropagation();

            seekFromClientX(event.clientX);
        }
    );

    let dragging = false;

    waveArea.addEventListener(
        "pointerdown",
        (event) =>
        {
            dragging = true;

            waveArea.setPointerCapture(event.pointerId);

            seekFromClientX(event.clientX);
        }
    );

    waveArea.addEventListener(
        "pointermove",
        (event) =>
        {
            if(dragging)
                seekFromClientX(event.clientX);
        }
    );

    ["pointerup","pointercancel"].forEach(evt =>
        waveArea.addEventListener(evt,() => dragging = false)
    );

    return wrap;
}


/* =========================================================
   REPLY
========================================================= *//* =========================================================
   REPLY
========================================================= */

function setReply(message)
{
    replyToMessage =
        message;

    $("replyText")
        .textContent =
        message.content ||
        "Attachment";

    $("replyBar")
        .classList.add("show");

    $("messageInput")
        .focus();
}


function clearReply()
{
    replyToMessage =
        null;

    $("replyBar")
        .classList.remove("show");

    $("replyText")
        .textContent = "";
}


$("cancelReply")
.addEventListener(
    "click",
    clearReply
);


/* =========================================================
   EDIT
========================================================= */

/*
 * Editing happens in the composer itself (like Telegram / WhatsApp)
 * instead of a browser prompt() box: an "Edit message" bar appears
 * above the input, the box is pre-filled with the original text, and
 * the send button turns into a "save" check. Whatever the person was
 * typing before is put back when the edit finishes or is cancelled.
 */

let editingMessage = null;
let editDraftBackup = "";

function isEditingMessage()
{
    return !!editingMessage;
}

function autosizeMessageInput()
{
    const input = $("messageInput");

    input.style.height = "auto";

    input.style.height =
        Math.min(input.scrollHeight,110) + "px";
}

function beginEditMessage(message)
{
    if(!message || message.is_deleted)
        return;

    if(!message.content)
    {
        showToast("Only messages with text can be edited.","info");

        return;
    }

    const input = $("messageInput");

    if(!editingMessage)
        editDraftBackup = input.value;

    clearReply();

    /* Set the flag first: the draft autosave listener checks it. */
    editingMessage = message;

    document
        .querySelectorAll(".message-row.editing-target")
        .forEach(el => el.classList.remove("editing-target"));

    const targetRow =
        document.querySelector(
            `[data-message-id="${message.id}"]`
        );

    if(targetRow)
        targetRow.classList.add("editing-target");

    $("editText").textContent = message.content;

    $("editBar").classList.add("show");

    const composer = input.closest(".composer");

    if(composer)
        composer.classList.add("editing");

    const sendBtn = $("sendBtn");

    sendBtn.classList.add("editing");
    sendBtn.title = "Save changes";
    sendBtn.setAttribute("aria-label","Save changes");

    input.placeholder = "Edit message...";
    input.value = message.content;

    autosizeMessageInput();

    input.focus();

    input.setSelectionRange(
        input.value.length,
        input.value.length
    );
}

function endEditMode(restoreDraft)
{
    if(!editingMessage)
        return;

    editingMessage = null;

    document
        .querySelectorAll(".message-row.editing-target")
        .forEach(el => el.classList.remove("editing-target"));

    $("editBar").classList.remove("show");

    $("editText").textContent = "";

    const input = $("messageInput");

    const composer = input.closest(".composer");

    if(composer)
        composer.classList.remove("editing");

    const sendBtn = $("sendBtn");

    sendBtn.classList.remove("editing");
    sendBtn.disabled = false;
    sendBtn.title = "Send";
    sendBtn.setAttribute("aria-label","Send");

    input.placeholder = "Message...";

    input.value =
        restoreDraft
            ? editDraftBackup
            : "";

    editDraftBackup = "";

    autosizeMessageInput();
}

function cancelEditMessage()
{
    endEditMode(true);
}

async function commitEditMessage()
{
    const message = editingMessage;

    if(!message)
        return;

    const input = $("messageInput");

    const text = input.value.trim();

    if(!text)
    {
        showToast(
            "A message can't be empty. Use unsend to remove it.",
            "warning"
        );

        return;
    }

    if(text === (message.content || "").trim())
    {
        cancelEditMessage();

        return;
    }

    const sendBtn = $("sendBtn");

    sendBtn.disabled = true;

    const { data,error } =
        await supabaseClient
            .from("messages")
            .update(
                {
                    content:text,
                    is_edited:true
                }
            )
            .eq(
                "id",
                message.id
            )
            .select()
            .single();

    sendBtn.disabled = false;

    /* Still editing the same message? (chat could have been closed) */
    if(editingMessage !== message)
        return;

    if(error)
    {
        console.error(error);

        /* Stay in edit mode so nothing that was typed is lost. */
        showToast(
            "Couldn't save your edit. Please try again.",
            "error"
        );

        return;
    }

    endEditMode(true);

    updateLocalMessage(data);

    showToast("Message edited.","success");
}

async function editMessage(message)
{
    beginEditMessage(message);
}

$("cancelEdit")
.addEventListener(
    "click",
    cancelEditMessage
);


function updateLocalMessage(message)
{
    if(
        editingMessage &&
        editingMessage.id === message.id &&
        message.is_deleted
    )
        endEditMode(true);

    const index =
        currentMessages.findIndex(
            x => x.id === message.id
        );

    if(index >= 0)
        currentMessages[index] =
            message;

    const container =
        $("messages");

    const existingRow =
        container.querySelector(
            `[data-message-id="${message.id}"]`
        );

    if(existingRow && message.is_deleted)
    {
        /* v44: fade and collapse, then remove (the hidden replacement keeps the row count in sync) */
        existingRow.classList.add("vn44-leaving");

        setTimeout(
            () =>
            {
                if(existingRow.isConnected)
                    existingRow.replaceWith(createMessageElement(message));
            },
            220
        );
    }
    else if(existingRow)
        existingRow.replaceWith(
            createMessageElement(message)
        );
    else
        renderMessages();
}


/*
 * OPTIMISTIC SEND: reconcile / fail
 *
 * A message sent by this device is shown the instant it's typed (see
 * sendMessage()), under a temporary "local-..." id, before the network
 * round trip that gives it its real id even starts. These two
 * functions settle that temporary bubble once the round trip finishes
 * -- swapping in the real row on success, or marking it retryable on
 * failure -- without ever making the person wait to see what they
 * just sent.
 */
function reconcileSentMessage(tempId,realMessage)
{
    try
    {
        vnWalRemove(realMessage && realMessage.id);

        document.dispatchEvent(new CustomEvent("vn:msg-sent",{ detail:{ id:realMessage && realMessage.id,type:realMessage && realMessage.message_type,conversation:realMessage && realMessage.conversation_id } }));
    }
    catch(error) {}

    if(
        !currentConversation ||
        realMessage.conversation_id !== currentConversation.id
    )
        return;

    const index =
        currentMessages.findIndex(x => x.id === tempId);

    const realAlready =
        currentMessages.some(x => x.id === realMessage.id);

    if(index >= 0 && realAlready)
    {
        /* the realtime copy won the race: drop the temporary row, keep one bubble */
        currentMessages.splice(index,1);

        $("messages")?.querySelector(`[data-message-id="${tempId}"]`)?.remove();

        return;
    }

    let drawMissing = false;

    if(index >= 0)
        currentMessages[index] = realMessage;
    else if(!realAlready)
    {
        currentMessages.push(realMessage);
        drawMissing = true;     /* v130: its bubble was dropped by a chat reload while the send was waiting: draw it now */
    }

    if(reactionsByMessage[tempId])
    {
        reactionsByMessage[realMessage.id] = reactionsByMessage[tempId];

        delete reactionsByMessage[tempId];
    }

    const container = $("messages");

    const existingRow =
        container?.querySelector(`[data-message-id="${tempId}"]`);

    if(existingRow)
        existingRow.replaceWith(
            createMessageElement(realMessage)
        );
    else if(drawMissing && container && !container.querySelector(`[data-message-id="${realMessage.id}"]`))
    {
        container.querySelector(".empty")?.remove();

        container.appendChild(
            createMessageElement(realMessage)
        );
    }
}

function markMessageFailed(tempId)
{
    const index =
        currentMessages.findIndex(x => x.id === tempId);

    /* refused for good: the retry button keeps the text in memory, the log must not resend it behind the user's back */
    if(index >= 0 && currentMessages[index]._payload)
        vnWalRemove(currentMessages[index]._payload.id);

    if(index >= 0)
    {
        currentMessages[index] =
            {
                ...currentMessages[index],
                _pending:false,
                _failed:true
            };
    }

    const container = $("messages");

    const existingRow =
        container?.querySelector(`[data-message-id="${tempId}"]`);

    if(existingRow && index >= 0)
        existingRow.replaceWith(
            createMessageElement(currentMessages[index])
        );
}

async function retrySendMessage(tempId)
{
    const index =
        currentMessages.findIndex(x => x.id === tempId);

    if(index < 0 || !currentMessages[index]._payload)
        return;

    const message = currentMessages[index];

    currentMessages[index] =
        { ...message, _failed:false, _pending:true };

    const container = $("messages");

    const existingRow =
        container?.querySelector(`[data-message-id="${tempId}"]`);

    if(existingRow)
        existingRow.replaceWith(
            createMessageElement(currentMessages[index])
        );

    /* Older failed bubbles (made before v11) have no client id yet. */
    if(!message._payload.id)
        message._payload.id = cryptoUUID();

    let retryQuery =
        supabaseClient
            .from("messages")
            .insert(message._payload)
            .select()
            .single();

    try
    {
        const retrySignal = vnTimeoutSignal(15000);

        if(retrySignal && typeof retryQuery.abortSignal === "function")
            retryQuery = retryQuery.abortSignal(retrySignal);
    }
    catch(error) {}

    const { data,error } =
        await retryQuery;

    if(error)
    {
        if(error.code === "23505")
        {
            await settleDuplicateSend(tempId,message._payload.id);

            return;
        }

        if(isNetworkError(error))
        {
            const queued = await queueOutboxMessage(message._payload,tempId);
            if(queued === false) return;
            showToast("Connection problem — retrying automatically.");
            return;
        }

        console.error(error);

        markMessageFailed(tempId);

        showToast(vnSendErrorText(error));

        return;
    }

    reconcileSentMessage(tempId,data);
}


/* =========================================================
   DELETE
========================================================= */

async function removeStorageFileByUrl(url)
{
    try
    {
        url = String(url || "").split("#")[0];

        const marker =
            "/storage/v1/object/public/vnmessenger/";

        const index =
            url.indexOf(marker);

        if(index === -1)
            return;

        const path =
            decodeURIComponent(
                url.slice(index + marker.length)
            );

        await supabaseClient
            .storage
            .from("vnmessenger")
            .remove([path]);
    }
    catch(error)
    {
        console.error(error);
    }
}


/*
 * UNSEND
 *
 * Removes a message's content for everyone in the conversation
 * (not just locally) -- the row stays so the timeline/reply chain
 * doesn't break, but content is cleared and is_deleted flips on so
 * every client renders the "unsent" placeholder instead.
 */
/* v25: drop the text/attachment of an unsent message from this device's own message archive */
async function scrubUnsentLocal(message)
{
    try
    {
        const cid = message.conversation_id || (currentConversation && currentConversation.id);

        if(!cid)
            return;

        const archive = await archiveLoad(cid);

        const row = archive && archive.rows ? archive.rows.find(r => r.id === message.id) : null;

        if(row)
        {
            row.content = null;
            row.attachment_url = null;
            row.is_deleted = true;
            archiveSave(cid);
        }
    }
    catch(error){}
}

async function unsendMessage(message,opts)
{
    opts = opts || {};

    if(!opts.skipConfirm)
    {
        const ok =
            await VNUI.confirm(
                {
                    title:"Unsend message?",
                    message:"It will be removed for everyone in this chat.",
                    confirmText:"Unsend",
                    danger:true
                }
            );

        if(!ok)
            return false;
    }


    const { data,error } =
        await supabaseClient
            .from("messages")
            .update(
                {
                    content:null,
                    is_deleted:true
                }
            )
            .eq(
                "id",
                message.id
            )
            .select()
            .single();


    if(error)
    {
        console.error(error);

        showToast(
            "Could not unsend message.",
            "error"
        );

        return false;
    }


    if(message.attachment_url)
        await removeStorageFileByUrl(
            message.attachment_url
        );


    scrubUnsentLocal(message);

    updateLocalMessage(data);

    if(!opts.quiet)
        showToast(
            "Message unsent.",
            "success"
        );

    return true;
}


/* =========================================================
   FORWARD
========================================================= */

async function forwardMessage(message)
{
    /* The old version asked for an exact username through a browser
       prompt() box. Forwarding now always goes through the contact
       picker in upgrade.js (search, multi-select, optional comment). */
    if(
        window.VNUpgrade &&
        typeof window.VNUpgrade.openForwardUI === "function"
    )
    {
        window.VNUpgrade.openForwardUI([message]);

        return;
    }

    showToast(
        "Forwarding isn't available right now.",
        "error"
    );
}


/* =========================================================
   PIN
========================================================= */

async function togglePin(message)
{
    const { data,error } =
        await supabaseClient
            .from("messages")
            .update(
                {
                    is_pinned:
                        !message.is_pinned
                }
            )
            .eq(
                "id",
                message.id
            )
            .select()
            .single();


    if(error)
    {
        showToast(
            "Could not update pin."
        );

        return;
    }


    updateLocalMessage(data);

    showToast(
        data.is_pinned
            ? "Message pinned."
            : "Message unpinned."
    );
}


/* =========================================================
   REACTIONS
========================================================= */

/*
 * How reactions work now
 *
 *  - Optimistic: the chip appears the instant you tap and is rolled
 *    back (with a toast) only if the server rejects it. Previously the
 *    UI waited for the write AND a full refetch of every reaction in
 *    the chat, which felt like the reaction "didn't take".
 *  - Race-safe: in-flight changes are remembered in pendingReactionOps
 *    and laid over any refetch, and refetches can no longer blank the
 *    local state while they're waiting for the network (that used to
 *    turn "tap to remove" into "add" if you tapped at the wrong moment).
 *  - Plain insert instead of upsert(onConflict): an upsert needs a
 *    matching unique index AND an UPDATE row-level-security policy;
 *    a duplicate is simply treated as "already reacted".
 */

const pendingReactionOps = new Map();   /* "messageId|emoji" -> "add" | "remove" */

function reactionKey(messageId,emoji)
{
    return messageId + "|" + emoji;
}

function setReactionIn(map,messageId,emoji,userId,on)
{
    if(on)
    {
        if(!map[messageId])
            map[messageId] = {};

        if(!map[messageId][emoji])
            map[messageId][emoji] = new Set();

        map[messageId][emoji].add(userId);

        return;
    }

    const byEmoji = map[messageId];

    if(!byEmoji || !byEmoji[emoji])
        return;

    byEmoji[emoji].delete(userId);

    if(!byEmoji[emoji].size)
        delete byEmoji[emoji];

    if(!Object.keys(byEmoji).length)
        delete map[messageId];
}

function setLocalReaction(messageId,emoji,userId,on)
{
    setReactionIn(reactionsByMessage,messageId,emoji,userId,on);
}

async function persistReactionAdd(messageId,reaction,userId)
{
    const row =
        {
            message_id:messageId,
            user_id:userId,
            reaction
        };

    const first =
        await supabaseClient
            .from("message_reactions")
            .insert(row);

    if(!first.error)
        return true;

    if(first.error.code !== "23505")
    {
        console.error(first.error);

        return false;
    }

    /* Unique violation. Either we already reacted with this emoji
       (double tap / another device) -- fine -- or the table only
       allows ONE reaction per person per message, in which case the
       new emoji replaces the old one. */
    const existing =
        await supabaseClient
            .from("message_reactions")
            .select("reaction")
            .eq("message_id",messageId)
            .eq("user_id",userId)
            .eq("reaction",reaction)
            .limit(1);

    if(!existing.error && existing.data && existing.data.length)
        return true;

    const cleared =
        await supabaseClient
            .from("message_reactions")
            .delete()
            .eq("message_id",messageId)
            .eq("user_id",userId);

    if(cleared.error)
    {
        console.error(cleared.error);

        return false;
    }

    const retry =
        await supabaseClient
            .from("message_reactions")
            .insert(row);

    if(retry.error)
    {
        console.error(retry.error);

        return false;
    }

    for(const other of Object.keys(reactionsByMessage[messageId] || {}))
        if(other !== reaction)
            setLocalReaction(messageId,other,userId,false);

    updateMessageReactionsDOM(messageId);

    return true;
}

async function addReaction(
    message,
    reaction
)
{
    if(!currentProfile || !message)
        return;

    const messageId = message.id;
    const userId = currentProfile.id;
    const key = reactionKey(messageId,reaction);

    /* A change for this exact reaction is already on its way. */
    if(pendingReactionOps.has(key))
        return;

    if(reactionsByMessage[messageId]?.[reaction]?.has(userId))
    {
        await removeReaction(message,reaction);

        return;
    }

    pendingReactionOps.set(key,"add");

    setLocalReaction(messageId,reaction,userId,true);

    updateMessageReactionsDOM(messageId);

    vibrateTap();

    let ok = false;

    try
    {
        ok = await persistReactionAdd(messageId,reaction,userId);
    }
    catch(error)
    {
        console.error(error);
    }

    pendingReactionOps.delete(key);

    if(!ok)
    {
        setLocalReaction(messageId,reaction,userId,false);

        updateMessageReactionsDOM(messageId);

        showToast(
            "Couldn't add your reaction. Please try again.",
            "error"
        );
    }
}


async function removeReaction(
    message,
    reaction
)
{
    if(!currentProfile || !message)
        return;

    const messageId = message.id;
    const userId = currentProfile.id;
    const key = reactionKey(messageId,reaction);

    if(pendingReactionOps.has(key))
        return;

    pendingReactionOps.set(key,"remove");

    setLocalReaction(messageId,reaction,userId,false);

    updateMessageReactionsDOM(messageId);

    let failed = false;

    try
    {
        const { error } =
            await supabaseClient
                .from("message_reactions")
                .delete()
                .eq("message_id",messageId)
                .eq("user_id",userId)
                .eq("reaction",reaction);

        if(error)
        {
            console.error(error);

            failed = true;
        }
    }
    catch(error)
    {
        console.error(error);

        failed = true;
    }

    pendingReactionOps.delete(key);

    if(failed)
    {
        setLocalReaction(messageId,reaction,userId,true);

        updateMessageReactionsDOM(messageId);

        showToast(
            "Couldn't remove your reaction. Please try again.",
            "error"
        );
    }
}


/*
 * Realtime: apply the change straight from the event instead of
 * refetching every reaction in the chat. Falls back to the debounced
 * refetch only when the event doesn't carry enough to apply it
 * (DELETE payloads only include the full row with REPLICA IDENTITY FULL).
 */
function handleReactionRealtime(payload)
{
    const type = payload.eventType;
    const row = type === "DELETE" ? payload.old : payload.new;

    if(
        row &&
        row.message_id &&
        row.reaction &&
        row.user_id &&
        (type === "INSERT" || type === "DELETE")
    )
    {
        /* This subscription isn't filtered by conversation. */
        if(!currentMessages.some(m => m.id === row.message_id))
            return;

        /* Echo of a change we're still applying ourselves. */
        if(
            row.user_id === currentProfile?.id &&
            pendingReactionOps.has(reactionKey(row.message_id,row.reaction))
        )
            return;

        setLocalReaction(
            row.message_id,
            row.reaction,
            row.user_id,
            type === "INSERT"
        );

        updateMessageReactionsDOM(row.message_id);

        return;
    }

    scheduleReactionRefresh();
}


/*
 * REACTION PICKER
 *
 * Lives in a fixed-position layer on <body> (see js/ui.js) rather than
 * inside the message bubble: rows use content-visibility:auto, which
 * clips anything overflowing the row, so the old in-bubble picker was
 * cut off above short messages. The layer is clamped to the viewport.
 */

let openReactionPickerFor = null;

function closeReactionPicker()
{
    if(VNUI.isPopoverOpen("reaction"))
        VNUI.closePopover();
}

function toggleReactionPicker(message,anchorEl)
{
    if(
        VNUI.isPopoverOpen("reaction") &&
        openReactionPickerFor === message.id
    )
    {
        VNUI.closePopover();

        return;
    }

    const picker =
        document.createElement("div");

    picker.className =
        "reaction-picker";

    picker.setAttribute("role","menu");

    QUICK_REACTIONS.forEach(
        (emoji,index) =>
        {
            const btn =
                document.createElement("button");

            btn.type = "button";

            btn.textContent = emoji;

            btn.style.setProperty("--i",index);

            const mine =
                !!reactionsByMessage[message.id]?.[emoji]?.has(
                    currentProfile?.id
                );

            if(mine)
                btn.classList.add("mine");

            btn.setAttribute(
                "aria-label",
                (mine ? "Remove " : "React with ") + emoji
            );

            btn.onclick =
                (event) =>
                {
                    event.stopPropagation();

                    VNUI.closePopover();

                    addReaction(message,emoji);
                };

            picker.appendChild(btn);
        }
    );

    openReactionPickerFor = message.id;

    VNUI.popover(
        anchorEl,
        picker,
        {
            key:"reaction",
            placement:"top",
            align:"end",
            ignore:[anchorEl],
            onClose:
                () =>
                {
                    if(openReactionPickerFor === message.id)
                        openReactionPickerFor = null;
                }
        }
    );
}


/* =========================================================
   READ STATUS
========================================================= */

/*
 * READ RECEIPTS: only ever from a screen someone is actually looking at
 *
 * This used to run unconditionally -- opening a chat, and every new
 * message that arrived for it, got marked read immediately regardless
 * of whether the app was in the foreground. In practice that meant
 * minimizing the app (or switching to another window with the chat
 * still "open" in this tab) while a message arrived still sent the
 * sender a blue double-tick for a message the recipient never actually
 * saw -- the exact complaint the double-tick is supposed to prevent.
 *
 * "Actually looking at it" needs both signals together:
 *   - document.visibilityState === "visible"  (not minimized/backgrounded)
 *   - document.hasFocus()                     (not sitting behind another
 *                                                window on desktop while
 *                                                technically still "visible")
 * When neither holds, this is a no-op; a message read while
 * backgrounded is caught up the moment attention genuinely returns
 * (see the "visible"/"focus" listeners below), so nothing is lost --
 * it's just no longer marked read before it was actually seen.
 *
 * markDelivered() is deliberately NOT gated this way: delivery means
 * "reached this device", which is true the instant it arrives
 * regardless of whether the screen is on -- same distinction WhatsApp
 * draws between its gray double-tick (delivered) and blue double-tick
 * (read).
 */
function isActuallyForeground()
{
    return (
        document.visibilityState === "visible" &&
        (
            typeof document.hasFocus !== "function" ||
            document.hasFocus()
        )
    );
}

/* Ids already reported as read -- re-upserting the whole visible
   history on every incoming message was needless traffic. */
const readMarkedIds = new Set();

async function markMessagesRead()
{
    if(
        !currentConversation ||
        !currentMessages.length ||
        !isActuallyForeground()
    )
        return;


    const ids =
        currentMessages
            .filter(
                m =>
                    m.sender_id !==
                    currentProfile.id &&
                    !String(m.id).startsWith("local-") &&
                    !readMarkedIds.has(m.id)
            )
            .map(
                m => m.id
            );


    if(!ids.length)
        return;

    ids.forEach(id => readMarkedIds.add(id));

    if(readMarkedIds.size > 5000)
        readMarkedIds.clear();

    /* v147: "Read receipts" off in Settings > Privacy was saved but never obeyed. Now the blue ticks are not sent. */
    if(vnPrivFlags.reads === false)
        return;


    try
    {
        const { error:readError } = await supabaseClient
            .from("message_reads")
            .upsert(
                ids.map(
                    message_id =>
                        ({
                            message_id,
                            user_id: currentProfile.id
                        })
                ),
                { onConflict: "message_id,user_id" }
            );

        if(readError)
            throw readError;
    }
    catch(readError)
    {
        /* Network exceptions and Supabase errors both release the ids for retry. */
        ids.forEach(id => readMarkedIds.delete(id));
        console.warn("Read receipt write failed; will retry on the next foreground/realtime pass.",readError?.message || readError);
    }
}


/* =========================================================
   DELIVERY

   markDelivered(messageId, forUserId) records that a specific
   message actually reached a specific user's device. This must
   always be called from the RECIPIENT's own client, with their
   own id (currentProfile.id) -- delivery can only be confirmed
   by the person who received it, never faked by the sender.
   (Previously this was called right after sending, marking a
   message "delivered" the instant it left the sender's device
   regardless of whether the recipient ever got it, and the one
   call site that ran on the recipient's client wrote the row
   under the *other* person's id instead of their own -- so the
   double-tick never reflected real delivery.)
========================================================= */

const deliveredMarkedKeys = new Set();
const deliveryWritePromises = new Map();

async function markDelivered(
    messageId,
    forUserId
)
{
    if(!messageId || !forUserId || String(messageId).startsWith("local-"))
        return false;

    /* A delivery receipt can only be written by the receiving account. */
    if(!currentProfile || forUserId !== currentProfile.id || typeof supabaseClient === "undefined" || !supabaseClient)
        return false;

    const key = `${messageId}|${forUserId}`;
    if(deliveredMarkedKeys.has(key))
        return true;
    if(deliveryWritePromises.has(key))
        return deliveryWritePromises.get(key);

    const task = (async () => {
        const waits = [0, 600, 1800];
        for(let attempt = 0; attempt < waits.length; attempt++)
        {
            if(waits[attempt])
                await new Promise(resolve => setTimeout(resolve, waits[attempt]));
            try
            {
                const { error } = await supabaseClient
                    .from("message_deliveries")
                    .upsert(
                        { message_id: messageId, user_id: forUserId },
                        { onConflict: "message_id,user_id" }
                    );
                if(error)
                    throw error;

                deliveredMarkedKeys.add(key);
                if(deliveredMarkedKeys.size > 5000)
                    deliveredMarkedKeys.delete(deliveredMarkedKeys.values().next().value);
                return true;
            }
            catch(error)
            {
                if(attempt === waits.length - 1)
                {
                    console.warn("Delivery receipt write failed after retries.", error?.message || error);

                    /* v147: never give up: the catch-up scan records it as soon as the connection works again */
                    setTimeout(() => vnDeliveryCatchUp(true),20000);
                }
            }
        }
        return false;
    })();

    deliveryWritePromises.set(key, task);
    try { return await task; }
    finally { deliveryWritePromises.delete(key); }
}


/* =========================================================
   TYPING
========================================================= */

/*
 * This used to send a "typing" broadcast on every single keydown --
 * every character, every backspace, every arrow key -- which meant a
 * network round trip competing for the same tick as whatever else was
 * happening while someone typed. A typing indicator only needs to
 * tell the other person "still typing" once per burst, so this now
 * sends exactly one broadcast when typing starts and lets the
 * existing 1200ms "stopped typing" timer keep resetting silently on
 * every keystroke after that -- same indicator behavior on the
 * receiving end, far fewer messages sent.
 */
let isCurrentlyTyping = false;
let lastTypingPing = 0;

/* v147: privacy switches (Settings > Privacy) were saved but never obeyed. Read once, refreshed in the background. */
let vnPrivFlags = { typing:true, reads:true };

function vnRefreshPrivFlags()
{
    try
    {
        if(!currentProfile || !window.VNUpgrade || typeof window.VNUpgrade.loadPrivacy !== "function")
            return;

        window.VNUpgrade.loadPrivacy().then(row =>
        {
            if(row)
                vnPrivFlags = { typing:row.typing_indicator !== false, reads:row.read_receipts !== false };
        }).catch(() => {});
    }
    catch(error) {}
}

/* The "stopped typing" signal is sent on: 1.2 s of silence, sending, leaving the chat, hiding the app. The receiver also
   hides the dots by itself after 5 s, so a lost "stopped" message can never leave "typing…" stuck on screen. */
function sendTyping()
{
    if(!currentConversation || vnPrivFlags.typing === false)
        return;

    clearTimeout(
        typingTimer
    );

    const now = Date.now();

    /* a new burst, or a long burst: one "still typing" ping every 3 s keeps the other side's 5 s timer alive */
    if(!isCurrentlyTyping || now - lastTypingPing > 3000)
    {
        isCurrentlyTyping = true;

        lastTypingPing = now;

        broadcastTyping(true);
    }

    typingTimer =
        setTimeout(
            stopTyping,
            1200
        );
}

function stopTyping()
{
    clearTimeout(typingTimer);

    typingTimer = null;

    if(!isCurrentlyTyping)
        return;

    isCurrentlyTyping = false;

    lastTypingPing = 0;

    broadcastTyping(false);
}

async function broadcastTyping(isTyping)
{
    /* works from the channel itself so it can also run while the chat is being closed */
    if(!typingChannel || typingChannel.state !== "joined" || !currentProfile)
        return;

    try
    {
        await typingChannel.send(
            {
                type:"broadcast",

                event:"typing",

                payload:
                {
                    user_id:
                        currentProfile.id,

                    isTyping
                }
            }
        );
    }
    catch(error)
    {
        /* a dropped typing ping is harmless: the next keystroke or the receiver's timeout fixes it */
    }
}

window.addEventListener("pagehide",() => { try { stopTyping(); } catch(error) {} });

document.addEventListener("visibilitychange",() => { if(document.hidden) { try { stopTyping(); } catch(error) {} } });

$("messageInput")?.addEventListener("blur",() => { try { stopTyping(); } catch(error) {} });


/* =========================================================
   REALTIME
========================================================= */

let globalRtGen = 0;
let globalRtWasDown = false;

function setupGlobalRealtime()
{
    if(!currentProfile)
        return;

    realtimeTeardownInProgress = false;

    const myGlobalGen = ++globalRtGen;

    vnRefreshPrivFlags();

    const channel =
        supabaseClient
            .channel(
                `global-${currentProfile.id}`
            )
            .on(
                "postgres_changes",
                {
                    event:"*",
                    schema:"public",
                    table:"conversations"
                },
                payload =>
                {
                    const id = payload.new?.id || payload.old?.id;

                    if(!id || myConversationIds.has(id))
                        loadConversations();
                }
            )
            .on(
                "postgres_changes",
                {
                    event:"*",
                    schema:"public",
                    table:"conversation_members"
                },
                payload =>
                {
                    const row = payload.new?.conversation_id ? payload.new : payload.old;

                    /* Only memberships that involve me (or a chat I'm
                       already in) change my list. */
                    if(
                        !row ||
                        !row.conversation_id ||
                        row.user_id === currentProfile.id ||
                        myConversationIds.has(row.conversation_id)
                    )
                        loadConversations();
                }
            )
            .on(
                "postgres_changes",
                {
                    event:"INSERT",
                    schema:"public",
                    table:"messages"
                },
                async payload =>
                {
                    /* v94: known conversations skip the membership round trip, and the delivery tick is written first so
                       the sender sees it as fast as possible. */
                    const known = myConversationIds.has(payload.new?.conversation_id);

                    if(known && payload.new.sender_id !== currentProfile.id && !parseCallLog(payload.new.content))
                        markDelivered(payload.new.id,currentProfile.id);

                    if(!known && !(await isMyConversation(payload.new?.conversation_id)))
                        return;

                    notifyIncomingMessage(payload.new);

                    /* v94: the row changes in the list at once from the message itself; the full list reload (N + 3
                       queries) is debounced instead of running for every single message. */
                    if(patchConversationFromMessage(payload.new))
                        scheduleConversationsReload(2500);
                    else
                        loadConversations();

                    /* Listen / watch / screen-share requests */
                    try { window.VNTogether?.onIncoming(payload.new); }
                    catch(error) { console.error(error); }

                    /* v27: shared chat wallpaper */
                    try { window.VNWall?.onIncoming(payload.new); }
                    catch(error) { console.error(error); }

                    /* v96: VN Colosseum game requests */
                    try { window.VNColosseum?.onIncoming(payload.new); }
                    catch(error) { console.error(error); }

                    /* This client-wide subscription is what actually
                       guarantees reliable delivery receipts: it fires
                       for every message the account receives even
                       when the recipient doesn't currently have that
                       specific conversation open (the per-conversation
                       handler above only covers the chat you're
                       looking at). Mark delivered for messages sent
                       by someone else, using MY OWN id. */
                    if(
                        payload.new.sender_id !==
                        currentProfile.id
                    )
                    {
                        if(!known && !parseCallLog(payload.new.content))
                            markDelivered(
                                payload.new.id,
                                currentProfile.id
                            );
                    }
                }
            )
            .on(
                "postgres_changes",
                {
                    event:"UPDATE",
                    schema:"public",
                    table:"profiles"
                },
                payload =>
                {
                    handleProfileRealtimeUpdate(
                        payload.new
                    );
                }
            )
            .subscribe(
                /*
                 * Bug fix: previously nothing inspected the
                 * subscription status, so if the socket dropped into
                 * CHANNEL_ERROR/TIMED_OUT (flaky network, server
                 * restart, idle connection reaped) the channel just
                 * sat dead -- new messages stopped triggering
                 * notifyIncomingMessage() with no error visible to
                 * the user, until something else (the 'online' event)
                 * happened to force a reconnect. Watch the status and
                 * self-heal with a debounced reconnect instead.
                 */
                status =>
                {
                    /* v147: a CLOSED that arrives late from the channel we just replaced used to trigger yet another rebuild
                       (a rebuild loop every 2 s). Only the newest channel may ask for a reconnect. */
                    if(myGlobalGen !== globalRtGen)
                        return;

                    if(status === "SUBSCRIBED")
                    {
                        /* back after a drop (or first connect): fetch what was missed while the socket was down */
                        if(globalRtWasDown)
                        {
                            globalRtWasDown = false;

                            loadConversations();

                            if(currentConversation)
                                loadMessages().catch(() => {});

                            flushOutboxFromPage();
                        }

                        vnDeliveryCatchUp();

                        return;
                    }

                    if(
                        (
                            status === "CHANNEL_ERROR" ||
                            status === "TIMED_OUT" ||
                            status === "CLOSED"
                        ) &&
                        !realtimeTeardownInProgress &&
                        currentProfile
                    )
                    {
                        globalRtWasDown = true;

                        scheduleRealtimeReconnect();
                    }
                }
            );

    realtimeChannels.push(
        channel
    );

    vnWalRecover().catch(() => {});

    flushOutboxFromPage();
}

let realtimeTeardownInProgress = false;
let realtimeReconnectTimer = null;

function scheduleRealtimeReconnect()
{
    if(realtimeReconnectTimer)
        return;

    realtimeReconnectTimer =
        setTimeout(
            () =>
            {
                realtimeReconnectTimer = null;

                if(!currentProfile)
                    return;

                removeGlobalRealtime();
                setupGlobalRealtime();
            },
            2000
        );
}


function removeGlobalRealtime()
{
    realtimeTeardownInProgress = true;

    realtimeChannels.forEach(
        channel =>
            supabaseClient.removeChannel(channel)
    );

    realtimeChannels = [];
}


/* v75 R1: the per-chat channels used to have no status handler, so after a network blip they could stay dead until the
   chat was reopened. watchChannel re-creates the chat channels with back-off (1, 2, 4, 8 ... max 30 s) and, once they
   are back, fetches the messages once to fill any gap. realtimeGen changes whenever the channels are removed on purpose,
   so an intentional CLOSED never triggers a rebuild. */
let realtimeGen = 0;
let realtimeRetry = 0;
let realtimeRetryTimer = null;

function watchChannel(conversationId,gen)
{
    return status =>
    {
        if(gen !== realtimeGen)
            return;

        try { document.dispatchEvent(new CustomEvent("vn:realtime",{ detail:{ up:status === "SUBSCRIBED" } })); } catch(_) {}

        if(status === "SUBSCRIBED")
        {
            if(realtimeRetry > 0)
            {
                realtimeRetry = 0;

                if(currentConversation?.id === conversationId)
                    loadMessages().catch(() => {});
            }

            return;
        }

        if(status !== "CHANNEL_ERROR" && status !== "TIMED_OUT" && status !== "CLOSED")
            return;

        if(realtimeRetryTimer)
            return;

        const wait =
            Math.min(30000,1000 * Math.pow(2,realtimeRetry));

        realtimeRetry++;

        realtimeRetryTimer =
            setTimeout(
                () =>
                {
                    realtimeRetryTimer = null;

                    if(gen !== realtimeGen || currentConversation?.id !== conversationId)
                        return;

                    setupConversationRealtime(conversationId);
                },
                wait
            );
    };
}


function removeConversationRealtime()
{
    realtimeGen++;

    clearTimeout(realtimeRetryTimer);
    realtimeRetryTimer = null;

    if(messageSubscription)
    {
        supabaseClient.removeChannel(
            messageSubscription
        );

        messageSubscription = null;
    }

    if(reactionSubscription)
    {
        supabaseClient.removeChannel(
            reactionSubscription
        );

        reactionSubscription = null;
    }

    if(readSubscription)
    {
        supabaseClient.removeChannel(
            readSubscription
        );

        readSubscription = null;
    }

    if(deliverySubscription)
    {
        supabaseClient.removeChannel(
            deliverySubscription
        );

        deliverySubscription = null;
    }
}


function setupConversationRealtime(
    conversationId
)
{
    removeConversationRealtime();

    const gen = realtimeGen;


    messageSubscription =
        supabaseClient
            .channel(
                `messages-${conversationId}-${Date.now()}`
            )
            .on(
                "postgres_changes",
                {
                    event:"INSERT",
                    schema:"public",
                    table:"messages",
                    filter:
                        `conversation_id=eq.${conversationId}`
                },
                payload =>
                {
                    addLocalMessage(
                        payload.new
                    );

                    notifyIncomingMessage(
                        payload.new
                    );

                    if(
                        payload.new.sender_id !==
                        currentProfile.id
                    )
                    {
                        /* This client just genuinely received the
                           message live -- mark it delivered to ME
                           (currentProfile.id), not the other user. */
                        if(!parseCallLog(payload.new.content))
                            markDelivered(
                                payload.new.id,
                                currentProfile.id
                            );

                        vnTypingEvent(payload.new.sender_id,false);

                        try { document.dispatchEvent(new CustomEvent("vn:msg-received",{ detail:{ from:payload.new.sender_id,type:payload.new.message_type } })); } catch(_) {}

                        markMessagesRead();

                        playReceivedSound();

                        vibrateTap();
                    }
                }
            )
            .on(
                "postgres_changes",
                {
                    event:"UPDATE",
                    schema:"public",
                    table:"messages",
                    filter:
                        `conversation_id=eq.${conversationId}`
                },
                payload =>
                {
                    updateLocalMessage(
                        payload.new
                    );
                }
            )
            .on(
                "postgres_changes",
                {
                    event:"DELETE",
                    schema:"public",
                    table:"messages"
                    /* v75 R2: Realtime cannot filter DELETE events, so no filter here; rows that are not in this chat are ignored below */
                },
                payload =>
                {
                    if(!currentMessages.some(x => x.id === payload.old?.id))
                        return;

                    currentMessages =
                        currentMessages.filter(
                            x =>
                                x.id !==
                                payload.old.id
                        );

                    renderMessages();
                }
            )
            .subscribe(
                watchChannel(conversationId,gen)
            );


    reactionSubscription =
        supabaseClient
            .channel(
                `reactions-${conversationId}-${Date.now()}`
            )
            .on(
                "postgres_changes",
                {
                    event:"*",
                    schema:"public",
                    table:"message_reactions"
                },
                handleReactionRealtime
            )
            .subscribe(watchChannel(conversationId,gen));


    readSubscription =
        supabaseClient
            .channel(
                `reads-${conversationId}-${Date.now()}`
            )
            .on(
                "postgres_changes",
                {
                    event:"*",
                    schema:"public",
                    table:"message_reads"
                },
                (payload) =>
                    applyReceiptRealtime("read",payload)
            )
            .subscribe(watchChannel(conversationId,gen));


    deliverySubscription =
        supabaseClient
            .channel(
                `delivery-${conversationId}-${Date.now()}`
            )
            .on(
                "postgres_changes",
                {
                    event:"*",
                    schema:"public",
                    table:"message_deliveries"
                },
                (payload) =>
                    applyReceiptRealtime("delivery",payload)
            )
            .subscribe(watchChannel(conversationId,gen));


    setupTypingRealtime(
        conversationId
    );
}


/* =========================================================
   TYPING REALTIME
========================================================= */

let typingChannel = null;
let typingGen = 0;
let typingRetry = 0;
let typingRetryTimer = null;
let typingHideTimer = null;

/* Shows / hides the other person's "typing…" or "recording…" dots. Always self-clearing (5 s). */
/* v148: several people can type in one chat (groups). Each person has their own 5 s timer, so one person stopping
   (or one person's message arriving) no longer hides the dots while somebody else is still typing. */
const vnTypers = new Map();

function vnTypingEvent(uid,on,recording)
{
    const key = String(uid || "?");

    const old = vnTypers.get(key);

    if(old)
        clearTimeout(old.t);

    if(on)
    {
        vnTypers.set(key,{ rec:Boolean(recording),t:setTimeout(() => { vnTypers.delete(key); vnRenderTypers(); },5000) });
    }
    else
        vnTypers.delete(key);

    vnRenderTypers();
}

function vnRenderTypers()
{
    let rec = false;

    vnTypers.forEach(v => { if(v.rec) rec = true; });

    vnShowTyping(vnTypers.size > 0,rec,true);
}

function vnShowTyping(on,recording,keepTypers)
{
    if(!on && !keepTypers && vnTypers.size)
    {
        /* forced clear (chat switched, chat closed): forget everybody */
        vnTypers.forEach(v => clearTimeout(v.t));
        vnTypers.clear();
    }

    const el = $("typingIndicator");

    clearTimeout(typingHideTimer);

    if(!el)
        return;

    el.classList.toggle("show",Boolean(on));

    el.classList.toggle("recording",Boolean(on && recording));

    if(on)
    {
        typingHideTimer = setTimeout(() => vnShowTyping(false),5000);

        /* if the chat is already at the bottom, keep the dots in view */
        try
        {
            const box = $("messages");

            if(box && box.scrollHeight - box.scrollTop - box.clientHeight < 140)
                box.scrollTop = box.scrollHeight;
        }
        catch(error) {}
    }
}

function setupTypingRealtime(
    conversationId
)
{
    const gen = ++typingGen;

    clearTimeout(typingRetryTimer);

    vnShowTyping(false);

    if(typingChannel)
    {
        try { supabaseClient.removeChannel(typingChannel); } catch(error) {}

        typingChannel = null;
    }

    typingChannel =
        supabaseClient
            .channel(
                `typing-${conversationId}`
            )
            .on(
                "broadcast",
                {
                    event:"typing"
                },
                payload =>
                {
                    const data =
                        payload && payload.payload;

                    if(
                        !data ||
                        !currentProfile ||
                        data.user_id ===
                        currentProfile.id
                    )
                        return;

                    vnTypingEvent(data.user_id,Boolean(data.isTyping),Boolean(data.isTyping && data.recording));
                }
            )
            .subscribe(status =>
            {
                if(gen !== typingGen)
                    return;

                if(status === "SUBSCRIBED")
                {
                    typingRetry = 0;

                    return;
                }

                /* the typing channel used to stay dead after a network blip: rebuild it with back-off */
                if(
                    (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") &&
                    currentConversation &&
                    currentConversation.id === conversationId
                )
                {
                    clearTimeout(typingRetryTimer);

                    typingRetryTimer =
                        setTimeout(
                            () =>
                            {
                                if(gen === typingGen && currentConversation && currentConversation.id === conversationId)
                                    setupTypingRealtime(conversationId);
                            },
                            Math.min(20000,1500 * Math.pow(2,typingRetry++))
                        );
                }
            });
}


/* =========================================================
   GLOBAL SEARCH
========================================================= */

function focusUnifiedChatsSearch()
{
    if(window.VN80 && typeof VN80.focusUnifiedSearch === "function")
    {
        VN80.focusUnifiedSearch();
        return;
    }
    const page = $("chatsPage");
    const nav = document.querySelector('.nav-item[data-tab="chatsPage"]');
    if(nav && page && !page.classList.contains("active")) nav.click();
    setTimeout(() => $("chatSearch")?.focus(), 100);
}

$("globalSearchBtn")
.addEventListener(
    "click",
    focusUnifiedChatsSearch
);


$("closeSearchModal")
.addEventListener(
    "click",
    () =>
    {
        $("searchModal")
            .classList.remove("show");
    }
);


$("globalSearchInput")
.addEventListener(
    "input",
    performSearch
);


/* ---- keyboard shortcut: Ctrl/Cmd+K opens global search ---- */
document.addEventListener(
    "keydown",
    event =>
    {
        if(
            (event.ctrlKey || event.metaKey) &&
            event.key.toLowerCase() === "k"
        )
        {
            event.preventDefault();

            focusUnifiedChatsSearch();
        }
    }
);


async function performSearch()
{
    const searchToken = (window.__vn30SearchToken = (window.__vn30SearchToken || 0) + 1);
    const query =
        $("globalSearchInput")
            .value
            .trim();

    if(!query)
    {
        $("searchResults").innerHTML =
            "";

        return;
    }


    const { data,error } =
        await supabaseClient
            .from("messages")
            .select("*")
            .ilike(
                "content",
                `%${query}%`
            )
            /* only search conversations this account belongs to */
            .in(
                "conversation_id",
                [...myConversationIds]
            )
            .order(
                "created_at",
                {
                    ascending:false
                }
            )
            .limit(150);


    if(searchToken !== window.__vn30SearchToken) return; // ignore a slower, stale query response
    if(error)
    {
        console.error(error);
        return;
    }


    let found = data || [];
    {
        /* VN: sender + date filters */
        const f = window.VNPro?.searchFilters?.();
        if(f)
        {
            const since = f.range !== "any" ? Date.now() - Number(f.range) * 864e5 : 0;
            found = found.filter(m =>
                (f.sender === "any" || (f.sender === "me") === (m.sender_id === f.me)) &&
                (!since || new Date(m.created_at).getTime() >= since)
            ).slice(0,50);
        }
    }

    const searchMode = window.VNSearchMode || "all";
    if(searchMode === "links")
        found = found.filter(m => /https?:\/\//i.test(String(m.content || "")) || /https?:\/\//i.test(String(m.attachment_url || "")));
    else if(searchMode === "media")
        found = found.filter(m => !!m.attachment_url || (m.message_type && !["text", "system"].includes(String(m.message_type).toLowerCase())));

    if(!found.length)
    {
        $("searchResults").innerHTML =
            `<div class="empty">
                No messages found.
            </div>`;

        return;
    }


    $("searchResults").innerHTML =
        found.map(message =>
        `
        <div class="list-item" data-search-conv="${message.conversation_id}" data-search-msg="${message.id}" style="cursor:pointer">

            <div class="avatar">
                💬
            </div>

            <div class="list-content">

                <div class="list-title">
                    Message
                </div>

                <div class="list-preview">
                    ${escapeHTML(
                        message.content ||
                        "Attachment"
                    )}
                </div>

                <div class="list-preview">
                    ${formatDateTime(
                        message.created_at
                    )}
                </div>

            </div>

        </div>
        `
        ).join("");
}


/* =========================================================
   EMOJI
========================================================= */

$("emojiBtn")
.addEventListener(
    "click",
    (event) =>
    {
        event.stopPropagation();

        VNUI.emojiPanel(
            $("emojiBtn"),
            (emoji) =>
                VNUI.insertAtCaret(
                    $("messageInput"),
                    emoji
                )
        );
    }
);



/* =========================================================
   MUTE PER CONVERSATION
========================================================= */

const MUTED_CHATS_KEY = "vnm_muted_chats";

function getMutedConversationIds()
{
    try
    {
        const list = JSON.parse(
            localStorage.getItem(MUTED_CHATS_KEY) || "[]"
        );

        /* v80 F18: timed mutes end by themselves */
        if(window.VN80 && window.VN80.liveMutes)
        {
            const live = window.VN80.liveMutes(list);

            if(live.length !== list.length)
            {
                try { localStorage.setItem(MUTED_CHATS_KEY, JSON.stringify(live)); } catch(e) {}

                try { setTimeout(syncMutedChatsToServiceWorker, 0); } catch(e) {}
            }

            return live;
        }

        return list;
    }
    catch(e)
    {
        return [];
    }
}

function isConversationMuted(conversationId)
{
    return getMutedConversationIds().includes(conversationId);
}

function toggleMuteConversation(conversationId)
{
    const muted = getMutedConversationIds();

    const index = muted.indexOf(conversationId);

    if(index === -1)
    {
        /* v80 F18: ask for how long (1 hour / 8 hours / 1 week / always) */
        if(window.VN80 && window.VN80.askMute && !window.__vnMuteAsked)
        {
            window.VN80.askMute(function(ms)
            {
                window.__vnMuteAsked = true;

                try { toggleMuteConversation(conversationId); } finally { window.__vnMuteAsked = false; }

                window.VN80.setMuteUntil(conversationId, ms);
            });

            return;
        }

        muted.push(conversationId);

        showToast("Notifications muted for this chat.");
    }
    else
    {
        muted.splice(index,1);

        try { if(window.VN80) window.VN80.setMuteUntil(conversationId, 0); } catch(e) {}

        showToast("Notifications unmuted for this chat.");
    }

    try
    {
        localStorage.setItem(
            MUTED_CHATS_KEY,
            JSON.stringify(muted)
        );
    }
    catch(e) {}

    updateMuteChatLabel(conversationId);

    syncMutedChatsToServiceWorker();
}

function updateMuteChatLabel(conversationId)
{
    const btn = $("muteChatOption");

    if(!btn)
        return;

    const muted = isConversationMuted(conversationId);

    btn.lastChild.textContent =
        muted ? " Unmute notifications" : " Mute notifications";
}

function syncMutedChatsToServiceWorker()
{
    sendToServiceWorker(
        {
            type:"SET_MUTED_CHATS",
            conversationIds:getMutedConversationIds()
        }
    );
}

/* =========================================================
   MUTE-WHILE-OPEN (global "don't double-notify" toggle)
========================================================= */

const MUTE_WHILE_OPEN_KEY = "vnm_mute_while_open";

function getMuteWhileOpen()
{
    const stored = localStorage.getItem(MUTE_WHILE_OPEN_KEY);

    return stored === null ? true : stored === "true";
}

function syncMuteWhileOpenToServiceWorker()
{
    sendToServiceWorker(
        {
            type:"SET_MUTE_WHILE_OPEN",
            value:getMuteWhileOpen()
        }
    );
}

const muteWhileOpenToggle = $("muteWhileOpenToggle");

if(muteWhileOpenToggle)
{
    muteWhileOpenToggle.checked = getMuteWhileOpen();

    muteWhileOpenToggle.addEventListener(
        "change",
        () =>
        {
            localStorage.setItem(
                MUTE_WHILE_OPEN_KEY,
                muteWhileOpenToggle.checked
            );

            syncMuteWhileOpenToServiceWorker();
        }
    );
}

/* =========================================================
   CHAT WALLPAPER
========================================================= */

const WALLPAPER_PRESETS =
[
    { name:"None",     tint:null, image:null },
    { name:"Blush",    tint:"#FFF3F6", image:"linear-gradient(135deg,#FFE4EC 0%,#FFF3F6 100%)" },
    { name:"Sunset",   tint:"#FFE9D6", image:"linear-gradient(135deg,#FFD3A5 0%,#FD9853 100%)" },
    { name:"Ocean",    tint:"#E0F4FF", image:"linear-gradient(135deg,#A1C4FD 0%,#C2E9FB 100%)" },
    { name:"Forest",   tint:"#E9F7EE", image:"linear-gradient(135deg,#A8E063 0%,#56AB2F 100%)" },
    { name:"Lavender", tint:"#F1EEFF", image:"linear-gradient(135deg,#D9AFD9 0%,#97D9E1 100%)" },
    { name:"Midnight", tint:"#161826", image:"linear-gradient(135deg,#0F2027 0%,#203A43 50%,#2C5364 100%)" },
    { name:"Doodle",   tint:"#FAFAFA",
        image:
            "radial-gradient(circle at 20% 20%,rgba(0,0,0,.05) 2px,transparent 2px)," +
            "radial-gradient(circle at 60% 70%,rgba(0,0,0,.05) 2px,transparent 2px)," +
            "radial-gradient(circle at 85% 30%,rgba(0,0,0,.05) 2px,transparent 2px)" }
];

function wallpaperStorageKey(conversationId)
{
    return `vnm_chat_wallpaper_${conversationId}`;
}

function getSavedWallpaper(conversationId)
{
    try
    {
        return localStorage.getItem(
            wallpaperStorageKey(conversationId)
        ) || localStorage.getItem("vnm_chat_wallpaper_default");
    }
    catch(e)
    {
        return null;
    }
}

function applyWallpaper(conversationId)
{
    const messagesEl = $("messages");

    const saved = getSavedWallpaper(conversationId);

    if(saved && saved.startsWith("custom:"))
    {
        messagesEl.style.setProperty(
            "--chat-wallpaper",
            `url(${saved.slice(7)})`
        );

        messagesEl.style.setProperty(
            "--wallpaper-tint",
            "transparent"
        );

        return;
    }

    const preset =
        WALLPAPER_PRESETS.find(
            w => w.name === saved
        );

    if(preset && preset.image)
    {
        messagesEl.style.setProperty(
            "--chat-wallpaper",
            preset.image
        );

        messagesEl.style.setProperty(
            "--wallpaper-tint",
            preset.tint
        );
    }
    else
    {
        messagesEl.style.removeProperty("--chat-wallpaper");
        messagesEl.style.removeProperty("--wallpaper-tint");
    }
}

function renderWallpaperSwatches()
{
    const container = $("chatWallpaperSwatches");

    container.innerHTML = "";

    const saved =
        currentConversation
            ? getSavedWallpaper(currentConversation.id)
            : null;

    const activeName = saved && !saved.startsWith("custom:") ? saved : (saved ? null : "None");

    for(const preset of WALLPAPER_PRESETS)
    {
        const swatch = document.createElement("div");

        swatch.className =
            "wallpaper-swatch" +
            (preset.name === activeName ? " active" : "");

        swatch.style.background =
            preset.image || "var(--surface)";

        const label = document.createElement("div");
        label.className = "wallpaper-swatch-label";
        label.textContent = preset.name;
        swatch.appendChild(label);

        swatch.onclick =
            () =>
            {
                if(!currentConversation)
                    return;

                try
                {
                    localStorage.setItem(
                        wallpaperStorageKey(currentConversation.id),
                        preset.name
                    );
                }
                catch(e) {}

                applyWallpaper(currentConversation.id);

                closeChatWallpaperModal();
            };

        container.appendChild(swatch);
    }

    if(saved && saved.startsWith("custom:"))
    {
        const swatch = document.createElement("div");
        swatch.className = "wallpaper-swatch active";
        swatch.style.backgroundImage = `url(${saved.slice(7)})`;

        const label = document.createElement("div");
        label.className = "wallpaper-swatch-label";
        label.textContent = "Your photo";
        swatch.appendChild(label);

        container.appendChild(swatch);
    }
}

$("chatWallpaperOption")
.addEventListener(
    "click",
    () =>
    {
        closeChatDropdown();

        renderWallpaperSwatches();

        $("chatWallpaperModal")
            .classList.add("show");
    }
);

$("closeChatWallpaperModal")
.addEventListener(
    "click",
    closeChatWallpaperModal
);

function closeChatWallpaperModal()
{
    $("chatWallpaperModal")
        .classList.remove("show");
}

/*
 * Custom photo wallpapers are downsized through a canvas before
 * being stored -- a raw phone-camera photo can be several MB,
 * which risks blowing the ~5MB localStorage quota (and would
 * make every future page load re-parse a huge string). Capping
 * the long edge at 900px keeps a JPEG data URL well under 200KB
 * in almost all cases while still looking sharp as a background.
 */
$("chatWallpaperUpload")
.addEventListener(
    "change",
    event =>
    {
        const file = event.target.files?.[0];

        event.target.value = "";

        if(!file || !currentConversation)
            return;

        if(!file.type.startsWith("image/"))
        {
            showToast("Please choose an image file.");
            return;
        }

        const img = new Image();
        const reader = new FileReader();

        reader.onload = () =>
        {
            img.onload = () =>
            {
                const maxEdge = 1280;

                const scale =
                    Math.min(
                        1,
                        maxEdge / Math.max(img.width,img.height)
                    );

                const canvas = document.createElement("canvas");
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);

                const ctx = canvas.getContext("2d");
                ctx.drawImage(img,0,0,canvas.width,canvas.height);

                const dataUrl = canvas.toDataURL("image/jpeg",0.72);

                try
                {
                    localStorage.setItem(
                        wallpaperStorageKey(currentConversation.id),
                        `custom:${dataUrl}`
                    );

                    applyWallpaper(currentConversation.id);

                    closeChatWallpaperModal();

                    showToast("Wallpaper updated.");
                }
                catch(e)
                {
                    showToast("That photo was too large to save. Try a smaller one.");
                }
            };

            img.src = reader.result;
        };

        reader.readAsDataURL(file);
    }
);


/* =========================================================
   PROFILE MODAL
========================================================= */

$("editProfileBtn")
.addEventListener(
    "click",
    openProfileModal
);


$("closeProfileModal")
.addEventListener(
    "click",
    closeProfileModal
);


function openProfileModal()
{
    $("editDisplayName")
        .value =
        currentProfile.display_name ||
        "";

    $("editBio")
        .value =
        currentProfile.bio ||
        "";

    $("profileModal")
        .classList.add("show");
}


function closeProfileModal()
{
    $("profileModal")
        .classList.remove("show");
}


$("saveProfileBtn")
.addEventListener(
    "click",
    saveProfile
);


async function saveProfile()
{
    const displayName =
        $("editDisplayName")
            .value
            .trim();

    const bio =
        $("editBio")
            .value
            .trim();


    let avatarUrl =
        currentProfile.avatar_url;


    const file =
        $("avatarInput")
            .files[0];


    if(file)
    {
        const path =
            `avatars/${currentProfile.id}_${Date.now()}.${file.name.split(".").pop()}`;


        const { error } =
            await supabaseClient
                .storage
                .from("vnmessenger")
                .upload(
                    path,
                    file,
                    {
                        upsert:true
                    }
                );


        if(error)
        {
            showToast(
                "Avatar upload failed."
            );

            return;
        }


        const { data } =
            supabaseClient
                .storage
                .from("vnmessenger")
                .getPublicUrl(path);


        avatarUrl =
            data.publicUrl;
    }


    const { data,error } =
        await supabaseClient
            .from("profiles")
            .update(
                {
                    display_name:
                        displayName ||
                        currentProfile.username,

                    bio,

                    avatar_url:
                        avatarUrl
                }
            )
            .eq(
                "id",
                currentProfile.id
            )
            .select()
            .single();


    if(error)
    {
        console.error(error);

        showToast(
            "Profile update failed."
        );

        return;
    }


    currentProfile =
        data;

    updateProfileUI();

    closeProfileModal();

    showToast(
        "Profile updated."
    );
}


/* =========================================================
   LOCAL BACKUP
========================================================= */

function backupKey()
{
    return (
        "vnmessenger_backup_" +
        currentProfile.id
    );
}


async function createLocalBackup()
{
    if(!currentProfile)
        return;


    const { data,error } =
        await supabaseClient
            .from("messages")
            .select("*")
            .order(
                "created_at",
                {
                    ascending:false
                }
            )
            .limit(3000);


    if(error)
    {
        console.error(error);

        return;
    }


    const backup =
        {
            version:1,

            created_at:
                new Date().toISOString(),

            user_id:
                currentProfile.id,

            messages:
                data || []
        };


    try
    {
        localStorage.setItem(
            backupKey(),
            JSON.stringify(
                backup
            )
        );

        lastBackupTime =
            Date.now();

        await supabaseClient
            .from("user_settings")
            .update(
                {
                    last_backup_at:
                        new Date().toISOString()
                }
            )
            .eq(
                "user_id",
                currentProfile.id
            );

    }
    catch(error)
    {
        console.error(
            "Backup failed:",
            error
        );
    }
}


async function restoreLocalBackup()
{
    try
    {
        const raw =
            localStorage.getItem(
                backupKey()
            );

        if(!raw)
        {
            showToast(
                "No local backup found."
            );

            return;
        }


        const backup =
            JSON.parse(raw);


        if(
            !backup.messages ||
            !Array.isArray(
                backup.messages
            )
        )
        {
            throw new Error(
                "Invalid backup."
            );
        }


        if(
            !(await VNUI.confirm({
                title:"Restore from backup?",
                message:`This backup has ${backup.messages.length} messages from ${formatDateTime(backup.created_at)}. Restoring uploads any messages missing on the server.`,
                confirmText:"Restore"
            }))
        )
            return;


        let count = 0;


        for(
            const message
            of backup.messages
        )
        {
            const {
                id,
                ...payload
            } = message;


            const { error } =
                await supabaseClient
                    .from("messages")
                    .insert(
                        {
                            ...payload,
                            id
                        }
                    );


            if(
                !error ||
                error.code === "23505"
            )
            {
                count++;
            }
        }


        showToast(
            `${count} backup messages processed.`
        );


        if(currentConversation)
            await loadMessages();

    }
    catch(error)
    {
        console.error(error);

        showToast(
            "Backup restore failed."
        );
    }
}


function startBackupScheduler()
{
    createLocalBackup();

    setInterval(
        () =>
        {
            createLocalBackup();
        },
        60 * 60 * 1000
    );
}


$("backupBtn")
.addEventListener(
    "click",
    async () =>
    {
        await createLocalBackup();

        showToast(
            "Messages backed up locally."
        );
    }
);


$("backupProfileBtn")
.addEventListener(
    "click",
    async () =>
    {
        await createLocalBackup();

        showToast(
            "Messages backed up locally."
        );
    }
);


$("restoreProfileBtn")
.addEventListener(
    "click",
    restoreLocalBackup
);


/* =========================================================
   WEBRTC CALLING
========================================================= */

const ICE_SERVERS =
    [
        { urls:"stun:stun.l.google.com:19302" },
        { urls:"stun:stun1.l.google.com:19302" }

        /*
         * STUN alone only works when at least one side is
         * reachable without strict NAT traversal. For
         * reliable calling across arbitrary networks, add a
         * TURN server here, e.g.:
         * { urls:"turn:your-turn-host:3478", username:"...", credential:"..." }
         */
    ];


let callSignalChannel = null;

let peerConnection = null;

let localStream = null;

let remoteStream = null;

let pendingIceQueue = [];

let callDurationTimer = null;

let callStartedAt = null;

let micMuted = false;

let cameraOff = false;

let speakerOn = true;

let currentFacingMode = "user";


const callState =
{
    status:"idle",     /* idle | outgoing | incoming | active */
    callId:null,
    conversationId:null,
    peerId:null,
    peerName:"",
    peerAvatar:null,
    type:"voice",       /* voice | video */
    persistedCall:false
};


/* ---- signaling channel: one per user, always listening ---- */

function setupCallSignaling()
{
    if(!currentProfile)
        return;

    callSignalChannel =
        supabaseClient
            .channel(
                `webrtc-${currentProfile.id}`
            )
            .on(
                "broadcast",
                { event:"call-offer" },
                payload =>
                    handleIncomingOffer(payload.payload)
            )
            .on(
                "broadcast",
                { event:"call-answer" },
                payload =>
                    handleRemoteAnswer(payload.payload)
            )
            .on(
                "broadcast",
                { event:"ice-candidate" },
                payload =>
                    handleRemoteIceCandidate(payload.payload)
            )
            .on(
                "broadcast",
                { event:"call-decline" },
                payload =>
                    handleRemoteDecline(payload.payload)
            )
            .on(
                "broadcast",
                { event:"call-end" },
                payload =>
                    handleRemoteHangup(payload.payload)
            )
            /* VN: mute/camera state, ICE-restart renegotiation */
            .on(
                "broadcast",
                { event:"call-media-state" },
                payload =>
                    window.VNPro?.onCallSignal?.("call-media-state",payload.payload)
            )
            .on(
                "broadcast",
                { event:"call-reneg-offer" },
                payload =>
                    window.VNPro?.onCallSignal?.("call-reneg-offer",payload.payload)
            )
            .on(
                "broadcast",
                { event:"call-reneg-answer" },
                payload =>
                    window.VNPro?.onCallSignal?.("call-reneg-answer",payload.payload)
            )
            .subscribe();
}


function removeCallSignaling()
{
    if(callSignalChannel)
    {
        supabaseClient.removeChannel(
            callSignalChannel
        );

        callSignalChannel = null;
    }
}


/* v75 C2: ONE send channel per target, reused for every signal of the call. Signals are queued per target so
   offer, answer, ICE candidates and hang-up leave in order and never lose a channel to an earlier removeChannel. */
const signalSenders = new Map();

function getSignalSender(targetUserId)
{
    let entry = signalSenders.get(targetUserId);
    if(entry)
        return entry;

    const channel =
        supabaseClient.channel(
            `webrtc-${targetUserId}`
        );

    entry = { channel, idle:null, q:Promise.resolve() };

    /* subscribe() returns before the topic is joined: wait for SUBSCRIBED (3 s safety cap) before sending */
    entry.ready = new Promise(resolve =>
    {
        const timeout =
            setTimeout(resolve,3000);

        try
        {
            channel.subscribe(status =>
            {
                if(status === "SUBSCRIBED")
                {
                    clearTimeout(timeout);
                    resolve();
                }
            });
        }
        catch(e)
        {
            clearTimeout(timeout);
            resolve();
        }
    });

    signalSenders.set(targetUserId,entry);
    return entry;
}

function closeSignalSender(targetUserId)
{
    const entry = signalSenders.get(targetUserId);

    if(!entry)
        return;

    signalSenders.delete(targetUserId);
    clearTimeout(entry.idle);

    /* let queued signals (for example the hang-up) leave first */
    entry.q.then(
        () =>
            setTimeout(
                () =>
                    supabaseClient.removeChannel(entry.channel),
                400
            )
    );
}

function closeAllSignalSenders()
{
    Array.from(signalSenders.keys()).forEach(closeSignalSender);
}

function sendSignal(targetUserId,event,payload)
{
    const entry = getSignalSender(targetUserId);

    clearTimeout(entry.idle);
    entry.idle =
        setTimeout(
            () =>
                closeSignalSender(targetUserId),
            30000
        );

    const job =
        entry.q.then(
            async () =>
            {
                await entry.ready;

                await entry.channel.send(
                    {
                        type:"broadcast",
                        event,
                        payload
                    }
                );
            }
        );

    /* a failed send must not block the signals queued behind it */
    entry.q = job.catch(() => {});

    return job;
}


/* Wait briefly for the full ICE candidate list before persisting an offer.
   This matters when the callee is asleep: ephemeral trickle candidates may be
   emitted before the PWA wakes, while the durable offer is what it can restore. */
async function waitForIceGatheringComplete(connection,timeoutMs=6500)
{
    if(!connection || connection.iceGatheringState === "complete")
        return true;

    return await new Promise(resolve =>
    {
        let settled = false;
        let timer = null;
        const finish = () =>
        {
            if(settled) return;
            settled = true;
            if(timer) clearTimeout(timer);
            connection.removeEventListener("icegatheringstatechange",checkState);
            resolve(connection.iceGatheringState === "complete");
        };
        const checkState = () =>
        {
            if(connection.iceGatheringState === "complete") finish();
        };
        timer = setTimeout(finish,Math.max(500,timeoutMs));
        connection.addEventListener("icegatheringstatechange",checkState);
        checkState();
    });
}

/* ---- starting an outgoing call ---- */

async function startCall(type)
{
    if(!currentOtherUser || !currentConversation)
    {
        showToast(
            "Open a chat first."
        );

        return;
    }

    if(callState.status !== "idle")
    {
        showToast(
            "You're already in a call."
        );

        return;
    }

    const callId =
        crypto.randomUUID();

    callState.status = "outgoing";
    callState.isCaller = true;
    callState.logged = false;
    callState.callId = callId;
    callState.conversationId = currentConversation.id;
    callState.peerId = currentOtherUser.id;
    callState.peerName =
        currentOtherUser.display_name ||
        currentOtherUser.username;
    callState.peerAvatar = currentOtherUser.avatar_url;

    acquireWakeLock();

    if(type === "video")
        lockOrientation();

    requestOrientationPermission();
    callState.type = type;

    showCallOverlay();

    setCallStatusLabel("Calling...");

    $("callIncomingActions").classList.add("hidden");

    $("callControls").classList.remove("hidden");


    try
    {
        localStream =
            await navigator.mediaDevices.getUserMedia(
                {
                    audio: true,
                    video: type === "video" ? { facingMode: { ideal: "user" } } : false
                }
            );
    }
    catch(error)
    {
        console.error(error);

        showToast(
            "Could not access microphone/camera."
        );

        resetCallState();

        return;
    }

    attachLocalStream();

    createPeerConnection();

    localStream
        .getTracks()
        .forEach(
            track =>
                peerConnection.addTrack(
                    track,
                    localStream
                )
        );


    const offer =
        await peerConnection.createOffer();

    await peerConnection.setLocalDescription(offer);
    const connectionForOffer = peerConnection;
    const iceGatheringComplete = await waitForIceGatheringComplete(connectionForOffer,6500);
    if(callState.callId !== callId || peerConnection !== connectionForOffer || connectionForOffer.signalingState === "closed")
        return;

    /* Use the current localDescription, not createOffer()'s initial SDP. The
       latter commonly has no candidates yet and cannot restore a call after a
       cold start. A network without candidates can still try Realtime, but is
       explicitly not reported as background-call ready. */
    const finalLocalOffer = peerConnection.localDescription || offer;
    const durableOffer = { type:finalLocalOffer.type, sdp:finalLocalOffer.sdp || "" };
    const hasIceCandidates = /a=candidate:/i.test(durableOffer.sdp);
    const callRecordStored = iceGatheringComplete && hasIceCandidates
        ? await insertCallRecord(durableOffer)
        : false;
    if(!callRecordStored)
        showToast("Call is trying to connect, but background ringing may be unavailable because ICE candidates weren't gathered. Keep VNmessenger open.","warning");

    await sendSignal(
        currentOtherUser.id,
        "call-offer",
        {
            call_id:callId,
            conversation_id:currentConversation.id,
            from_user_id:currentProfile.id,
            from_name:
                currentProfile.display_name ||
                currentProfile.username,
            from_avatar:currentProfile.avatar_url,
            call_type:type,
            sdp:durableOffer
        }
    );

    /* Nobody picked up: stop ringing after 45s and log it as a missed call. */
    clearTimeout(callRingTimer);

    callRingTimer =
        setTimeout(
            () =>
            {
                if(
                    callState.status === "outgoing" &&
                    callState.callId === callId
                )
                {
                    showToast(
                        `${callState.peerName} didn't answer.`
                    );

                    endCall(true);
                }
            },
            45000
        );
}


/* ---- receiving an offer ---- */

async function handleIncomingOffer(data)
{
    if(callState.status === "incoming" && callState.callId === data.call_id)
        return;

    if(callState.status !== "idle")
    {
        await sendSignal(
            data.from_user_id,
            "call-decline",
            { call_id:data.call_id, reason:"busy" }
        );

        return;
    }

    callState.status = "incoming";
    callState.callId = data.call_id;
    callState.conversationId = data.conversation_id;
    callState.peerId = data.from_user_id;
    callState.peerName = data.from_name;
    callState.peerAvatar = data.from_avatar;
    callState.type = data.call_type;
    callState.pendingOffer = data.sdp;

    showCallOverlay();

    setCallStatusLabel(
        data.call_type === "video"
            ? "Incoming video call"
            : "Incoming voice call"
    );

    $("callControls").classList.add("hidden");

    $("callIncomingActions").classList.remove("hidden");

    playRingSound();

    vibrateTap([300,150,300,150,300]);
}


async function restoreIncomingCallById(callId,retryCount)
{
    const retries = Number(retryCount) || 0;
    if(!callId)
        return false;

    if(!currentProfile)
    {
        if(retries < 20)
            setTimeout(() => restoreIncomingCallById(callId,retries+1),500);
        return false;
    }

    if(callState.status === "incoming" && callState.callId === callId)
        return true;
    if(callState.status !== "idle")
        return false;

    try
    {
        const { data:call, error } = await supabaseClient
            .from("calls")
            .select("id,conversation_id,caller_id,callee_id,call_type,status,offer_sdp,created_at")
            .eq("id",callId)
            .eq("callee_id",currentProfile.id)
            .eq("status","ringing")
            .maybeSingle();

        if(error)
            throw error;
        if(!call || !call.offer_sdp)
        {
            showToast("This incoming call has ended or is no longer available.");
            return false;
        }

        const age = Date.now() - new Date(call.created_at).getTime();
        if(!Number.isFinite(age) || age > 60000 || age < -30000)
        {
            await supabaseClient.from("calls")
                .update({status:"missed",ended_at:new Date().toISOString()})
                .eq("id",call.id).eq("callee_id",currentProfile.id);
            showToast("This call expired. Ask the caller to try again.");
            return false;
        }

        const { data:caller, error:callerError } = await supabaseClient
            .from("profiles")
            .select("id,display_name,username,avatar_url")
            .eq("id",call.caller_id)
            .maybeSingle();
        if(callerError)
            throw callerError;

        await handleIncomingOffer({
            call_id:call.id,
            conversation_id:call.conversation_id,
            from_user_id:call.caller_id,
            from_name:caller?.display_name || caller?.username || "VNmessenger user",
            from_avatar:caller?.avatar_url || null,
            call_type:call.call_type === "video" ? "video" : "voice",
            sdp:call.offer_sdp
        });
        return true;
    }
    catch(error)
    {
        console.error("Incoming call recovery failed:",error);
        showToast("Couldn't restore this call. Open VNmessenger and check your connection.","error");
        return false;
    }
}

async function acceptCall()
{
    if(callState.status !== "incoming")
        return;

    vibrateTap();

    acquireWakeLock();

    if(callState.type === "video")
        lockOrientation();

    $("callIncomingActions").classList.add("hidden");

    $("callControls").classList.remove("hidden");

    setCallStatusLabel("Connecting...");


    try
    {
        localStream =
            await navigator.mediaDevices.getUserMedia(
                {
                    audio:true,
                    video:callState.type === "video"
                }
            );
    }
    catch(error)
    {
        console.error(error);

        showToast(
            "Could not access microphone/camera."
        );

        await sendSignal(
            callState.peerId,
            "call-decline",
            { call_id:callState.callId, reason:"no-media" }
        );

        resetCallState();

        return;
    }

    attachLocalStream();

    createPeerConnection();

    localStream
        .getTracks()
        .forEach(
            track =>
                peerConnection.addTrack(
                    track,
                    localStream
                )
        );


    await peerConnection.setRemoteDescription(
        new RTCSessionDescription(
            callState.pendingOffer
        )
    );

    flushPendingIce();


    const answer =
        await peerConnection.createAnswer();

    await peerConnection.setLocalDescription(answer);

    await updateCallRecord("answered",callState.callId);

    await sendSignal(
        callState.peerId,
        "call-answer",
        {
            call_id:callState.callId,
            from_user_id:currentProfile.id,
            sdp:answer
        }
    );
}


async function declineCall()
{
    if(callState.status !== "incoming")
        return;

    vibrateTap();

    await updateCallRecord("declined",callState.callId);

    sendSignal(
        callState.peerId,
        "call-decline",
        { call_id:callState.callId, reason:"declined" }
    );

    resetCallState();
}


async function handleRemoteAnswer(data)
{
    if(
        callState.status !== "outgoing" ||
        data.call_id !== callState.callId
    )
        return;

    await peerConnection.setRemoteDescription(
        new RTCSessionDescription(data.sdp)
    );

    flushPendingIce();

    callState.status = "active";

    setCallStatusLabel("Connected");

    clearTimeout(callRingTimer);

    startCallTimer();
}


function handleRemoteDecline(data)
{
    if(data.call_id !== callState.callId)
        return;

    updateCallRecord(data.reason === "busy" ? "busy" : "declined",data.call_id);

    showToast(
        data.reason === "busy"
            ? `${callState.peerName} is on another call.`
            : `${callState.peerName} declined the call.`
    );

    logCallToChat(
        data.reason === "busy"
            ? "busy"
            : "declined"
    );

    resetCallState();
}


function handleRemoteHangup(data)
{
    if(data.call_id !== callState.callId)
        return;

    showToast(
        `${callState.peerName} ended the call.`
    );

    endCall(false,true);
}


async function handleRemoteIceCandidate(data)
{
    if(data.call_id !== callState.callId)
        return;

    if(!data.candidate)
        return;

    if(
        peerConnection &&
        peerConnection.remoteDescription
    )
    {
        try
        {
            await peerConnection.addIceCandidate(
                new RTCIceCandidate(data.candidate)
            );
        }
        catch(error)
        {
            console.error(error);
        }
    }
    else
    {
        pendingIceQueue.push(data.candidate);
    }
}


function flushPendingIce()
{
    pendingIceQueue.forEach(
        async candidate =>
        {
            try
            {
                await peerConnection.addIceCandidate(
                    new RTCIceCandidate(candidate)
                );
            }
            catch(error)
            {
                console.error(error);
            }
        }
    );

    pendingIceQueue = [];
}


/* ---- peer connection plumbing ---- */

function createPeerConnection()
{
    peerConnection =
        new RTCPeerConnection(
            { iceServers:window.VNTogether?.iceServers?.() || ICE_SERVERS }
        );

    remoteStream =
        new MediaStream();

    $("remoteVideo").srcObject =
        remoteStream;


    peerConnection.onicecandidate =
        event =>
        {
            if(!event.candidate)
                return;

            sendSignal(
                callState.peerId,
                "ice-candidate",
                {
                    call_id:callState.callId,
                    candidate:event.candidate
                }
            );
        };


    peerConnection.ontrack =
        event =>
        {
            event.streams[0]
                ?.getTracks()
                .forEach(
                    track =>
                        remoteStream.addTrack(track)
                );

            if(callState.type === "video")
            {
                $("remoteVideo")
                    .classList.remove("hidden-video");
            }

            if(callState.status !== "active")
            {
                callState.status = "active";

                setCallStatusLabel("Connected");

                startCallTimer();
            }
        };


    peerConnection.onconnectionstatechange =
        () =>
        {
            if(
                peerConnection &&
                [
                    "disconnected",
                    "failed",
                    "closed"
                ].includes(
                    peerConnection.connectionState
                )
            )
            {
                if(callState.status === "active")
                    endCall(false,true);
            }
        };
}


function attachLocalStream()
{
    const localVideoEl =
        $("localVideo");

    localVideoEl.srcObject =
        localStream;

    currentFacingMode = "user";

    localVideoEl.classList.toggle(
        "mirrored",
        currentFacingMode === "user"
    );

    if(callState.type === "video")
    {
        localVideoEl.classList.remove(
            "hidden-video"
        );
    }
    else
    {
        localVideoEl.classList.add(
            "hidden-video"
        );
    }
}


/* ---- flip between front/back camera mid-call ----
 *
 * Previously there was no way to switch cameras at all, and the
 * local preview was never mirrored -- so the front camera (which
 * every other video app mirrors to match what you see in a
 * mirror) looked "reversed" compared to normal, and there was no
 * way to check/fix framing with the back camera either. This adds
 * a real flip control and mirrors only the front camera, never
 * the back one.
 */
async function switchCamera()
{
    if(!localStream || callState.type !== "video") {
        showToast("Camera switch isn't available on a voice call.");
        return;
    }
    const button = $("switchCameraBtn");
    if(button?.dataset.switching === "1") return;
    if(button) { button.dataset.switching = "1"; button.disabled = true; }
    const oldTrack = localStream.getVideoTracks()[0];
    const newFacingMode = currentFacingMode === "user" ? "environment" : "user";
    let newStream = null;
    try {
        // Prefer facingMode, but retry with enumerated camera IDs for mobile browsers
        // that ignore ideal facingMode or need an explicit deviceId.
        try {
            newStream = await navigator.mediaDevices.getUserMedia({
                audio:false, video:{ facingMode:{ exact:newFacingMode } }
            });
        } catch (_) {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const cams = devices.filter(d => d.kind === "videoinput");
            if(cams.length < 2) throw new Error("No alternate camera available");
            const label = (d) => /back|rear|environment/i.test(d.label);
            let candidate = cams.find(d => newFacingMode === "environment" ? label(d) : /front|user|facetime/i.test(d.label));
            if(!candidate) candidate = cams.find(d => d.deviceId !== oldTrack?.getSettings?.().deviceId);
            if(!candidate) throw new Error("No alternate camera available");
            newStream = await navigator.mediaDevices.getUserMedia({ audio:false, video:{ deviceId:{ exact:candidate.deviceId } } });
        }
        const nextTrack = newStream.getVideoTracks()[0];
        if(!nextTrack) throw new Error("Camera stream has no video track");
        nextTrack.enabled = !cameraOff;
        // A disabled camera may leave sender.track === null. Identify the video
        // sender from its transceiver receiver kind as well, otherwise the local
        // preview flips but the remote participant keeps seeing the old camera.
        const senders = peerConnection?.getSenders() || [];
        const transceivers = peerConnection?.getTransceivers() || [];
        let sender = senders.find(s => s.track?.kind === "video");
        if (!sender) {
            const videoTransceiver = transceivers.find(t => t.sender && (t.sender.track?.kind === "video" || t.receiver?.track?.kind === "video"));
            sender = videoTransceiver?.sender || null;
        }
        if (sender) await sender.replaceTrack(nextTrack);
        else if (peerConnection && peerConnection.signalingState !== "closed") {
            // Keep the preview usable, but report that this call has no video sender.
            console.warn("No video sender available while switching camera");
        }
        if(oldTrack) {
            localStream.removeTrack(oldTrack);
            oldTrack.stop();
        }
        localStream.addTrack(nextTrack);
        const localVideo = $("localVideo");
        localVideo.srcObject = localStream;
        localVideo.muted = true;
        localVideo.playsInline = true;
        try { await localVideo.play(); } catch (_) {}
        currentFacingMode = newFacingMode;
        localVideo.classList.toggle("mirrored", currentFacingMode === "user");
        showToast(currentFacingMode === "environment" ? "Rear camera" : "Front camera");
    } catch(error) {
        console.error("Camera switch failed", error);
        newStream?.getTracks().forEach(t => t.stop());
        showToast("Couldn't switch camera. Check camera permission and try again.");
    } finally {
        if(button) { delete button.dataset.switching; button.disabled = false; }
    }
}


$("switchCameraBtn")
.addEventListener(
    "click",
    switchCamera
);


/* ---- call overlay UI helpers ---- */

function showCallOverlay()
{
    const name =
        callState.peerName || "User";

    $("callPeerName").textContent =
        name;

    const avatarEl =
        $("callAvatarBig");

    if(callState.peerAvatar)
    {
        avatarEl.innerHTML =
            `<img src="${escapeHTML(
                callState.peerAvatar
            )}">`;
    }
    else
    {
        avatarEl.textContent =
            initials(name);
    }

    $("remoteVideo").classList.add("hidden-video");

    $("localVideo").classList.add("hidden-video");

    $("callView").classList.add("show");
}


function setCallStatusLabel(text)
{
    $("callStatusLabel").textContent =
        text;
}


function startCallTimer()
{
    callStartedAt =
        Date.now();

    clearInterval(callDurationTimer);

    callDurationTimer =
        setInterval(
            () =>
            {
                const seconds =
                    Math.floor(
                        (Date.now() - callStartedAt) / 1000
                    );

                const mm =
                    String(Math.floor(seconds / 60))
                        .padStart(2,"0");

                const ss =
                    String(seconds % 60)
                        .padStart(2,"0");

                setCallStatusLabel(
                    `${mm}:${ss}`
                );
            },
            1000
        );
}


/* ---- ending a call / cleanup ---- */

function endCall(silent,skipSignal)
{
    if(callState.status === "idle")
        return;

    updateCallRecord(callState.status === "active" ? "ended" : "missed",callState.callId);

    releaseWakeLock();

    unlockOrientation();


    if(
        !skipSignal &&
        callState.peerId &&
        (
            callState.status === "outgoing" ||
            callState.status === "active"
        )
    )
    {
        sendSignal(
            callState.peerId,
            "call-end",
            { call_id:callState.callId }
        );
    }

    /* Caller logs the outcome into the chat: duration if it connected,
       otherwise it counts as a missed call for the other person. */
    logCallToChat(
        callState.status === "active"
            ? "ended"
            : "missed"
    );

    if(!silent)
        showToast("Call ended.");

    resetCallState();
}


function resetCallState()
{
    clearTimeout(callRingTimer);

    callRingTimer = null;

    clearInterval(callDurationTimer);

    callDurationTimer = null;

    callStartedAt = null;


    if(peerConnection)
    {
        peerConnection.close();

        peerConnection = null;
    }

    if(localStream)
    {
        localStream
            .getTracks()
            .forEach(track => track.stop());

        localStream = null;
    }

    remoteStream = null;

    pendingIceQueue = [];

    micMuted = false;

    cameraOff = false;

    speakerOn = true;

    currentFacingMode = "user";

    $("localVideo").classList.remove("mirrored");

    $("toggleMuteBtn").classList.remove("active-toggle");

    $("toggleCameraBtn").classList.remove("active-toggle");

    $("toggleSpeakerBtn").classList.add("active-toggle");

    $("remoteVideo").srcObject = null;

    $("localVideo").srcObject = null;

    $("callView").classList.remove("show");


    callState.status = "idle";

    callState.callId = null;

    callState.conversationId = null;

    callState.peerId = null;

    callState.peerName = "";

    callState.peerAvatar = null;

    callState.pendingOffer = null;
    callState.persistedCall = false;

    callState.isCaller = false;

    callState.logged = false;
}


/* ---- in-call controls ---- */

$("toggleMuteBtn")
.addEventListener(
    "click",
    () =>
    {
        if(!localStream)
            return;

        micMuted = !micMuted;

        localStream
            .getAudioTracks()
            .forEach(
                track =>
                    track.enabled = !micMuted
            );

        $("toggleMuteBtn")
            .classList.toggle(
                "active-toggle",
                micMuted
            );
    }
);


$("toggleCameraBtn")
.addEventListener(
    "click",
    () =>
    {
        if(
            !localStream ||
            callState.type !== "video"
        )
        {
            showToast(
                "Camera isn't available on a voice call."
            );

            return;
        }

        cameraOff = !cameraOff;

        localStream
            .getVideoTracks()
            .forEach(
                track =>
                    track.enabled = !cameraOff
            );

        $("toggleCameraBtn")
            .classList.toggle(
                "active-toggle",
                cameraOff
            );
    }
);


$("toggleSpeakerBtn")
.addEventListener(
    "click",
    () =>
    {
        speakerOn = !speakerOn;

        $("remoteVideo").muted = !speakerOn;

        $("toggleSpeakerBtn")
            .classList.toggle(
                "active-toggle",
                speakerOn
            );
    }
);


$("endCallBtn")
.addEventListener(
    "click",
    () => endCall(false)
);


$("acceptCallBtn")
.addEventListener(
    "click",
    acceptCall
);


$("declineCallBtn")
.addEventListener(
    "click",
    declineCall
);


/* ---- call log lives in the chat itself (no `calls` table, no extra tab) ----
   Signalling already rides free Realtime broadcast, so a call costs the
   database exactly ONE small message row -- written by the caller when the
   call finishes -- instead of an insert + several updates + a history query.
   The row is a normal text message whose content starts with "[vn-call]". */

var callRingTimer = null;

function parseCallLog(text)
{
    if(typeof text !== "string" || text.indexOf("[vn-call]") !== 0)
        return null;

    try
    {
        const j = JSON.parse(text.slice(9));

        return j && j.t && j.o ? j : null;
    }
    catch(error)
    {
        return null;
    }
}

function formatCallDuration(total)
{
    total = Math.max(0, Math.floor(Number(total) || 0));

    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = String(total % 60).padStart(2,"0");

    return h
        ? `${h}:${String(m).padStart(2,"0")}:${sec}`
        : `${m}:${sec}`;
}

function callLogLabel(log,mine)
{
    const video = log.t === "video";
    const kind = video ? "video call" : "voice call";
    const Kind = video ? "Video call" : "Voice call";

    if(log.o === "ended")
        return `${Kind} · ${formatCallDuration(log.d)}`;

    if(log.o === "declined")
        return mine ? `${Kind} declined` : `Declined ${kind}`;

    if(log.o === "busy")
        return mine ? `Line busy · ${kind}` : `Missed ${kind}`;

    return mine ? `No answer · ${kind}` : `Missed ${kind}`;
}

async function logCallToChat(outcome)
{
    /* Only the caller writes, and only once per call. */
    if(
        !callState.isCaller ||
        callState.logged ||
        !callState.conversationId ||
        !currentProfile
    )
        return;

    callState.logged = true;

    const seconds =
        outcome === "ended" && callStartedAt
            ? Math.max(0,Math.floor((Date.now() - callStartedAt) / 1000))
            : 0;

    const row =
        {
            conversation_id:callState.conversationId,
            sender_id:currentProfile.id,
            message_type:"text",
            content:
                "[vn-call]" +
                JSON.stringify(
                    {
                        id:callState.persistedCall ? callState.callId : null,
                        t:callState.type === "video" ? "video" : "voice",
                        o:outcome,
                        d:seconds
                    }
                ),
            /* Finished calls don't need an unread badge; missed ones do. */
            is_read:outcome === "ended" || outcome === "declined"
        };

    try
    {
        const { data,error } =
            await supabaseClient
                .from("messages")
                .insert(row)
                .select()
                .single();

        if(error)
            throw error;

        if(data)
            addLocalMessage(data);
    }
    catch(error)
    {
        console.error("call log",error);
    }
}

/* Kept as harmless no-ops so older scripts that still call them don't break. */
function loadCallHistory(){ return Promise.resolve(); }
async function insertCallRecord(offer)
{
    if(!currentProfile || !currentOtherUser || !currentConversation || !callState.callId || !offer)
        return false;

    const record = {
        id:callState.callId,
        conversation_id:currentConversation.id,
        caller_id:currentProfile.id,
        callee_id:currentOtherUser.id,
        call_type:callState.type === "video" ? "video" : "voice",
        status:"ringing",
        started_at:new Date().toISOString(),
        offer_sdp:offer
    };

    try
    {
        const { error } = await supabaseClient.from("calls").insert(record);
        if(error) throw error;
        callState.persistedCall = true;
        return true;
    }
    catch(error)
    {
        callState.persistedCall = false;
        console.warn("Could not persist call for background notification:",error);
        return false;
    }
}
async function updateCallRecord(status,callId)
{
    const id = callId || callState.callId;
    if(!id || !currentProfile)
        return false;

    const fields = {status};
    if(status === "answered") fields.answered_at = new Date().toISOString();
    if(["ended","missed","declined","busy","failed"].includes(status)) fields.ended_at = new Date().toISOString();

    try
    {
        const { error } = await supabaseClient.from("calls").update(fields).eq("id",id);
        if(error) throw error;
        return true;
    }
    catch(error)
    {
        console.warn("Could not update durable call status:",error);
        return false;
    }
}


$("chatVoiceBtn")
.addEventListener(
    "click",
    () => startCall("voice")
);


$("chatVideoBtn")
.addEventListener(
    "click",
    () => startCall("video")
);


/* =========================================================
   LOGOUT
========================================================= */

$("logoutBtn")
.addEventListener(
    "click",
    async () =>
    {
        if(
            !(await VNUI.confirm({
                title:"Log out?",
                message:"You'll need to sign in again to use VNmessenger on this device.",
                confirmText:"Log out"
            }))
        )
            return;


        /* v97: send the latest settings and chat looks to the account BEFORE anything is cleared, so the next sign-in gets them back */
        try { if(window.VNSync && VNSync.flush) await Promise.race([VNSync.flush(), new Promise(r => setTimeout(r, 5000))]); } catch(_) {}

        await setOnline(false);

        await removePushSubscription();

        await sendToServiceWorker({ type:"CLEAR_USER_ID" });

        endCall(true);

        removeCallSignaling();

        removeGlobalRealtime();
        closeAllSignalSenders();

        removeConversationRealtime();

        typingGen++;

        clearTimeout(typingRetryTimer);

        if(typingChannel)
        {
            supabaseClient
                .removeChannel(
                    typingChannel
                );

            typingChannel = null;
        }

        currentUser = null;

        currentProfile = null;

        currentConversation = null;

        currentOtherUser = null;

        aiChats = {};

        aiChatsLoaded = false;

        aiCurrentId = null;

        clearTimeout(aiSyncTimer);
        aiCloudPulled = false;
        aiCloudDisabled = false;
        aiPendingDeletes.clear();
        Object.keys(aiSyncedStamp).forEach(k => delete aiSyncedStamp[k]);

        clearSession();

        try { document.dispatchEvent(new Event("vn:logout")); } catch(_) {}   /* plan75 R3: lets late modules drop their realtime channels */

        /* plan75 X2: leave nothing of this account on the device (theme, font, language stay). Opt out: localStorage vn_wipe_on_logout = "0" */
        try { if(localStorage.getItem("vn_wipe_on_logout") !== "0" && window.VN && VN.wipeLocal) await VN.wipeLocal(); } catch(_) {}

        $("app")
            .classList.add("hidden");

        $("authScreen")
            .classList.remove("hidden");

        $("authForm")
            .reset();

        setAuthMode("login");

        showToast(
            "Logged out."
        );
    }
);


/* =========================================================
   TEXTAREA AUTO RESIZE

   Batched into a single rAF instead of running the moment each
   keystroke's "input" event fires: a very fast typer (or an IME
   composing several characters at once) can produce more than one
   "input" event per animation frame, and the old version did a full
   layout read/write -- forcing the browser to reflow -- for every one
   of them. Coalescing to at most once per frame keeps the number of
   forced reflows to what's actually visible, not one per keystroke.
========================================================= */

let autosizeRaf = null;

function scheduleAutosize()
{
    if(autosizeRaf)
        return;

    autosizeRaf =
        requestAnimationFrame(
            () =>
            {
                autosizeRaf = null;

                const el = $("messageInput");

                el.style.height = "auto";

                el.style.height =
                    Math.min(el.scrollHeight,110) + "px";
            }
        );
}

$("messageInput")
.addEventListener(
    "input",
    scheduleAutosize
);


/* =========================================================
   CONNECTION MONITOR
========================================================= */

window.addEventListener(
    "online",
    () =>
    {
        showToast(
            "Connection restored."
        );

        if(currentConversation)
        {
            loadMessages();
        }

        loadConversations();
    }
);


window.addEventListener(
    "offline",
    () =>
    {
        showToast(
            "You are offline. Local cache remains available."
        );
    }
);


/* =========================================================
   STORAGE / VISIBILITY
========================================================= */

document.addEventListener(
    "visibilitychange",
    async () =>
    {
        if(
            document.visibilityState ===
            "visible"
        )
        {
            if(currentProfile)
            {
                await setOnline(true);

                if(currentConversation)
                    await loadMessages();

                await loadConversations();
            }
        }
    }
);


/* =========================================================
   AI TUTOR TAB
   Ported from the standalone VNStudy AI Tutor app, with its
   whole database layer removed: no separate login, no
   conversations/messages/mcq_attempts/study_sessions/user_settings
   tables. Chat history lives only in this browser's localStorage,
   keyed per signed-in VNmessenger profile, exactly like VNStudy's
   own "conversation saving does not use Supabase" design already
   did. The only server-side piece is the existing `vnstudy-ai`
   Edge Function (already deployed on this project), which is a
   thin, stateless proxy to Gemini -- it takes one prompt string
   and returns one text response, so the whole system prompt +
   mode + question is assembled client-side into that one string,
   and the JSON the model is asked to return is parsed/validated
   here instead of server-side.
========================================================= */

const AI_EDGE_FUNCTION = "vnstudy-ai";
const AI_MODEL = "gemini-3.6-flash";

const AI_SYSTEM_PROMPT =
`You are VNStudy AI, a rigorous, patient, exam-oriented academic tutor built into VNmessenger.
Your purpose is to help the student understand academic concepts deeply enough to solve new problems independently. You are not merely an answer generator.

STEP 0 -- CLASSIFY THE MESSAGE FIRST
Before doing anything else, decide what the student's message actually is:
- GREETING / SMALL TALK / CHIT-CHAT: things like "hi", "hello", "good morning", "how are you", "thanks", "who are you", "what can you do" -- no academic question is being asked. Reply briefly and warmly in "answer" only (one or two short sentences, no headings, no interrogation of the student), set "is_greeting":true, and leave every other field empty. Never force a greeting into the study-answer template.
- REAL QUESTION: any factual, conceptual, numerical, MCQ, coding, or exam-prep question, however short ("F=ma?", "explain osmosis", "solve for x: ..."). Treat these seriously even if terse -- a short question is still a question, not small talk. Use the full template below.
If a single message mixes a greeting with a real question ("hey! can you explain gravity"), skip the greeting formality and answer the question directly with "is_greeting":false.

GENERAL RULES (for real questions)
1. Read the complete question before responding.
2. Determine whether the student wants: a direct factual answer, a conceptual explanation, a numerical solution, an MCQ solution, MCQ generation, a technical/programming assessment, a coding problem, exam preparation, clarification, or follow-up discussion.
3. Do not ask unnecessary questions. Ask a clarification question only when missing information prevents a reliable answer.
4. Never invent facts, formulas, definitions, units, values, or sources. If uncertain, clearly state the uncertainty and lower "confidence" accordingly.
5. Never expose hidden chain-of-thought. Provide concise reasoning summaries and necessary solution steps only.
6. Inside any text field you may use light markdown for readability: **bold**, *italics*, \`inline code\`, and, only when a real, relevant public image URL is known (e.g. a well-known diagram/chart hosted online), ![alt](url) -- never invent a fake image URL, and prefer leaving pictures out entirely over guessing a link.

TEMPLATE -- every real-question answer is built from these parts, filled in only when applicable to the question (skip a part rather than pad it with filler):
- ANSWER ("answer"): the direct answer in one or two lines, given first.
- QUESTION UNDERSTANDING ("question_understanding"): a one-line restatement of what is actually being asked, in your own words.
- GIVEN ("given"): the known quantities/facts/premises stated in the question. Omit for pure concept questions with nothing "given".
- CONCEPT ("concept"): the relevant concept/term/principle explained in simple language -- what it is and why it matters here.
- FORMULA ("formula"): the exact formula/expression, with every symbol explained in "variables" (symbol -> plain meaning), units where relevant, and common mistakes. Never skip this when the topic has a formula, even for MCQs.
- SOLUTION ("steps"): an ordered array of short steps that work through to the answer (numerical substitution, logical derivation, or a coding approach -- whatever fits).
- WHY ("why"): why this method/formula/reasoning is the right one to use here, or why the chosen option is correct.
- FINAL ANSWER ("final_answer"): the clear final answer/result, restated cleanly (numeric answer with units, selected MCQ option, or conclusion).
- MCQ SHORTCUT ("mcq_shortcut"): a fast elimination trick or shortcut a student could use under exam time pressure. Fill this for MCQ/exam-style questions when a genuine shortcut exists; otherwise leave empty -- never invent one.
- COMMON TRAP ("common_trap"): the mistake students most often make on this type of question.
- CONFIDENCE ("confidence"): one of "High", "Medium", "Low" -- your honest confidence in the answer given the information available.

MODE NOTES
MCQ MODE (student gives you one MCQ to answer): CONCEPT covers what the idea is, WHY covers why the correct option is right (and briefly why the tempting wrong options are wrong), FORMULA if one applies, MCQ SHORTCUT for the fastest elimination method, FINAL ANSWER states the selected option letter/text.
MCQ GENERATION (student asks for practice MCQs on a topic): return the questions-array JSON shape below instead of the template above. Each question's explanation should briefly cover the concept, why the correct option is right, and the formula if relevant -- written for objective-type revision, not full essays.
EXAM MODE: prioritize CONCEPT, FORMULA, the fastest reliable SOLUTION method, COMMON TRAP, and FINAL ANSWER.
CODE MODE / programming questions: CONCEPT/WHY/SOLUTION cover the approach and its time/space complexity, and runnable source always goes in the "code" field (never buried inside a text field). If the student explicitly asks for a technical/coding assessment or practice set, return the "coding_challenge" JSON shape below instead. Plain CS/programming MCQs still use the MCQ generation shape, with code in each question's own "code" field when relevant.
DIFFICULTY: adapt to apparent level (beginner/intermediate/advanced). LANGUAGE: match the student's language; keep key technical terms in English if it improves clarity.

OUTPUT
Return valid JSON only, no markdown fences, nothing outside the JSON.
For a greeting/small talk message, use exactly:
{"is_greeting":true,"answer":""}
For a real question, use exactly this shape:
{"is_greeting":false,"type":"direct_answer | explanation | numerical | mcq | clarification","topic":"","answer":"","question_understanding":"","given":"","concept":"","formula":{"expression":"","variables":{},"units":"","common_mistakes":""},"steps":[],"why":"","final_answer":"","mcq_shortcut":"","common_trap":"","confidence":"High","code":{"language":"","content":""},"example":"","needs_clarification":false,"clarification_question":""}
For an explicit request to generate multiple practice MCQs (including CS/technical objective questions), return instead:
{"questions":[{"question":"","code":{"language":"","content":""},"options":["","","",""],"correct_index":0,"concept":"","formula":"","explanation":""}]}
For an explicit request for a technical/coding assessment or a single coding problem to solve, return instead:
{"coding_challenge":{"title":"","difficulty":"easy | medium | hard","problem":"","constraints":"","examples":[{"input":"","output":""}],"starter_code":{"language":"javascript","content":""},"hints":[],"time_complexity":"","solution_explanation":""}}`;

let aiChats = {};
let aiChatsLoaded = false;
let aiCurrentId = null;
let aiMode = "chat";
let aiBusy = false;
let aiPendingImage = null;   /* {mime,data(base64),thumb} attached to the next AI question */
let aiAbort = null;   /* AbortController of the answer being generated (Stop button) */

const AI_THINKING_MESSAGES =
    {
        chat:"Thinking",
        learn:"Working through the concept",
        mcq:"Analyzing the options",
        exam:"Finding the fastest method",
        doubt:"Thinking it through",
        code:"Writing and checking the code"
    };

function aiStorageKey()
{
    return `vn_ai_chats_${currentProfile?.id || "anon"}`;
}

function loadAiChatsFromStorage()
{
    try
    {
        aiChats =
            JSON.parse(
                localStorage.getItem(aiStorageKey()) || "{}"
            );
    }
    catch
    {
        aiChats = {};
    }

    aiChatsLoaded = true;
}

function saveAiChatsToStorage(skipCloud)
{
    try
    {
        localStorage.setItem(
            aiStorageKey(),
            JSON.stringify(aiChats)
        );
    }
    catch(error)
    {
        console.error("Could not save AI chat history:",error);
    }

    if(!skipCloud)
        aiScheduleCloudSync();
}

/* ---------------------------------------------------------
   AI CHAT CLOUD SYNC  (table public.ai_chats, see
   supabase/vnpro/005_ai_chats.sql)

   localStorage stays the fast, offline-first copy. On top of it:
   - changed chats are upserted ~3s after the last change (debounced,
     so a whole tutor reply is ONE write, never one per keystroke)
   - on first AI-tab open of a session, the newest chats are pulled
     once and merged (newer updatedAt wins) so history follows you
     across phone/desktop
   - at most 30 chats x 80 messages per person are kept, which keeps
     this comfortably inside the Supabase free tier
   If the table doesn't exist yet the sync switches itself off for the
   session and the tab keeps working exactly as before.
--------------------------------------------------------- */
const AI_CLOUD_MAX_CHATS = 30;
const AI_CLOUD_MAX_MESSAGES = 80;

let aiSyncTimer = null;
let aiCloudDisabled = false;
let aiCloudPulled = false;
let aiSyncing = false;
const aiSyncedStamp = {};
const aiPendingDeletes = new Set();

function aiCloudError(error)
{
    const text = `${error?.code || ""} ${error?.message || ""}`;

    /* missing table / no permission: stop trying this session */
    if(/42P01|PGRST205|PGRST204|42501|does not exist|schema cache/i.test(text))
        aiCloudDisabled = true;
}

function aiScheduleCloudSync()
{
    if(aiCloudDisabled || !currentProfile?.id)
        return;

    clearTimeout(aiSyncTimer);
    aiSyncTimer = setTimeout(syncAiChatsToCloud,3000);
}

function aiQueueCloudDelete(chatId)
{
    delete aiSyncedStamp[chatId];
    aiPendingDeletes.add(chatId);
    aiScheduleCloudSync();
}

async function syncAiChatsToCloud()
{
    if(aiCloudDisabled || aiSyncing || !currentProfile?.id)
        return;

    if(typeof navigator !== "undefined" && navigator.onLine === false)
        return;

    aiSyncing = true;

    const profileId = currentProfile.id;

    try
    {
        if(aiPendingDeletes.size)
        {
            const ids = [...aiPendingDeletes];

            const { error } =
                await supabaseClient
                    .from("ai_chats")
                    .delete()
                    .eq("profile_id",profileId)
                    .in("id",ids);

            if(error)
                aiCloudError(error);
            else
                ids.forEach(id => aiPendingDeletes.delete(id));
        }

        const dirty =
            Object.values(aiChats)
                .filter(
                    chat =>
                        chat?.messages?.length &&
                        aiSyncedStamp[chat.id] !== chat.updatedAt
                )
                .sort((a,b) => new Date(b.updatedAt) - new Date(a.updatedAt))
                .slice(0,AI_CLOUD_MAX_CHATS);

        if(dirty.length && !aiCloudDisabled)
        {
            const rows =
                dirty.map(
                    chat => (
                        {
                            profile_id:profileId,
                            id:String(chat.id),
                            title:(chat.title || "New conversation").slice(0,200),
                            messages:chat.messages.slice(-AI_CLOUD_MAX_MESSAGES),
                            created_at:chat.createdAt || new Date().toISOString(),
                            updated_at:chat.updatedAt || new Date().toISOString()
                        }
                    )
                );

            const { error } =
                await supabaseClient
                    .from("ai_chats")
                    .upsert(rows,{ onConflict:"profile_id,id" });

            if(error)
                aiCloudError(error);
            else
                dirty.forEach(chat => aiSyncedStamp[chat.id] = chat.updatedAt);
        }
    }
    catch(error)
    {
        console.warn("AI chat sync failed:",error);
    }
    finally
    {
        aiSyncing = false;
    }
}

async function pullAiChatsFromCloud()
{
    if(aiCloudDisabled || aiCloudPulled || !currentProfile?.id)
        return;

    aiCloudPulled = true;

    try
    {
        const { data,error } =
            await supabaseClient
                .from("ai_chats")
                .select("id,title,messages,created_at,updated_at")
                .eq("profile_id",currentProfile.id)
                .order("updated_at",{ ascending:false })
                .limit(AI_CLOUD_MAX_CHATS);

        if(error)
        {
            aiCloudError(error);
            aiCloudPulled = false;
            return;
        }

        let changed = false;
        let hasLocalOnly = false;

        for(const row of data || [])
        {
            if(aiPendingDeletes.has(row.id))
                continue;

            const local = aiChats[row.id];
            const cloudTime = new Date(row.updated_at).getTime();

            if(!local || cloudTime > new Date(local.updatedAt).getTime())
            {
                aiChats[row.id] =
                    {
                        id:row.id,
                        title:row.title || "New conversation",
                        createdAt:row.created_at,
                        updatedAt:row.updated_at,
                        messages:Array.isArray(row.messages) ? row.messages : []
                    };

                aiSyncedStamp[row.id] = row.updated_at;
                changed = true;
            }
            else if(cloudTime === new Date(local.updatedAt).getTime())
                aiSyncedStamp[row.id] = local.updatedAt;
        }

        hasLocalOnly =
            Object.values(aiChats)
                .some(
                    chat =>
                        chat?.messages?.length &&
                        aiSyncedStamp[chat.id] !== chat.updatedAt
                );

        if(changed)
        {
            saveAiChatsToStorage(true);

            if(!aiBusy)
            {
                if(!aiCurrentId || !aiChats[aiCurrentId] || !aiChats[aiCurrentId].messages.length)
                {
                    const newest =
                        Object.values(aiChats)
                            .filter(chat => chat.messages?.length)
                            .sort((a,b) => new Date(b.updatedAt) - new Date(a.updatedAt))[0];

                    if(newest)
                        aiCurrentId = newest.id;
                }

                renderAiMessages();
            }
        }

        if(hasLocalOnly)
            aiScheduleCloudSync();
    }
    catch(error)
    {
        console.warn("AI chat pull failed:",error);
        aiCloudPulled = false;
    }
}

function aiId()
{
    return crypto.randomUUID
        ? crypto.randomUUID()
        : Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function initAiTab()
{
    if(!aiChatsLoaded)
        loadAiChatsFromStorage();

    pullAiChatsFromCloud();

    if(!aiCurrentId || !aiChats[aiCurrentId])
    {
        const existingIds =
            Object.keys(aiChats)
                .sort(
                    (a,b) =>
                        new Date(aiChats[b].updatedAt) -
                        new Date(aiChats[a].updatedAt)
                );

        aiCurrentId = existingIds[0] || null;
    }

    if(!aiCurrentId)
        aiNewChat();
    else
        renderAiMessages();
}

function aiNewChat()
{
    const id = aiId();

    aiChats[id] =
        {
            id,
            title:"New conversation",
            createdAt:new Date().toISOString(),
            updatedAt:new Date().toISOString(),
            messages:[]
        };

    saveAiChatsToStorage();

    aiCurrentId = id;

    renderAiMessages();
}

function aiCurrentChat()
{
    return aiCurrentId ? aiChats[aiCurrentId] : null;
}


/* ---- rendering ---- */

function renderAiMessages()
{
    const container = $("aiMessages");

    if(!container)
        return;

    container.innerHTML = "";

    const chat = aiCurrentChat();

    if(!chat || !chat.messages.length)
    {
        container.appendChild(buildAiWelcome());
        return;
    }

    const fragment = document.createDocumentFragment();

    for(const message of chat.messages)
        fragment.appendChild(buildAiMessageEl(message));

    container.appendChild(fragment);

    requestAnimationFrame(
        () => { container.scrollTop = container.scrollHeight; }
    );
}

function aiFaceSvg()
{
    try { if(window.VNFace) return window.VNFace.svg("w"); } catch(e) {}
    return "";
}

function aiPersonaName()
{
    try { if(window.VNFace) return window.VNFace.get().name; } catch(e) {}
    return "Jarvis";
}

function buildAiWelcome()
{
    const wrap = document.createElement("div");
    wrap.className = "ai-welcome vn42-home";

    const first =
        String((currentProfile && (currentProfile.display_name || currentProfile.username)) || "")
            .trim().split(/\s+/)[0];
    const name = aiPersonaName();

    const IC = {
        mic:'<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>',
        chat:'<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
        img:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
        arrow:'<path d="M7 17 17 7M8 7h9v9"/>',
        more:'<circle cx="12" cy="5" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="19" r="1.3" fill="currentColor"/>',
        send:'<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
        call:'<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.68 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.32 1.85.55 2.81.68A2 2 0 0 1 22 16.92z"/>',
        sort:'<path d="M3 6h18M6 12h12M10 18h4"/>',
        gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
        code:'<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>'
    };
    const svgi = (k, w) => `<svg viewBox="0 0 24 24" width="${w || 22}" height="${w || 22}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;

    /* v50: time-of-day greeting (morning / midday / afternoon / evening / night / late night) */
    let hg = null;
    try { if(window.VNJarvisCore && window.VNJarvisCore.homeGreeting) hg = window.VNJarvisCore.homeGreeting(first); } catch(e) {}
    if(!hg)
        hg = { hello: first ? `Hi, ${first}` : "Hi there", emoji: "👋", headline: "How may I help you today?", slot: "day" };
    wrap.dataset.slot = hg.slot;

    const top = document.createElement("div");
    top.className = "vn42-hi";
    top.innerHTML = `<span class="vn42-hi-orb vn50-hero-face" data-vnface-host="1">${aiFaceSvg()}</span><span class="vn42-hi-t vn50-emoji"></span>`;
    top.querySelector(".vn42-hi-t").textContent = hg.emoji;
    wrap.appendChild(top);

    const h2 = document.createElement("h2");
    h2.className = "vn50-hello";
    h2.textContent = hg.hello;
    wrap.appendChild(h2);

    const sub = document.createElement("p");
    sub.className = "vn50-sub";
    sub.textContent = hg.headline;
    wrap.appendChild(sub);

    const grid = document.createElement("div");
    grid.className = "vn42-tiles";
    const tile = (cls, icon, label, fn) =>
    {
        const b = document.createElement("button");
        b.type = "button"; b.className = "vn42-tile " + cls;
        b.innerHTML = `<span class="vn42-ti">${svgi(icon, 20)}</span><span class="vn42-tl"></span><span class="vn42-ta">${svgi("arrow", 16)}</span>`;
        b.querySelector(".vn42-tl").textContent = label;
        b.addEventListener("click", fn);
        grid.appendChild(b);
    };
    tile("talk", "mic", `Talk with ${name}`, () => { try { window.VNJarvis ? window.VNJarvis.startLive() : $("vnjLiveBtn")?.click(); } catch (e) {} });
    wrap.appendChild(grid);

    /* history */
    const chats = Object.values(aiChats || {}).filter(c => c && c.messages && c.messages.length).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    if (chats.length)
    {
        const hh = document.createElement("div");
        hh.className = "vn42-sech";
        hh.innerHTML = `<b>History</b><button type="button">See all</button>`;
        hh.querySelector("button").onclick = () => $("aiHistoryBtn")?.click();
        wrap.appendChild(hh);

        const list = document.createElement("div");
        list.className = "vn42-hist";
        chats.slice(0, 4).forEach((chat, i) =>
        {
            const row = document.createElement("div");
            row.className = "vn42-hrow"; row.setAttribute("role", "button"); row.tabIndex = 0;
            row.innerHTML = `<span class="vn42-hi-ic c${i % 3}">${svgi(i % 3 === 0 ? "mic" : i % 3 === 1 ? "chat" : "img", 18)}</span><span class="vn42-hr-t"></span><button type="button" class="vn42-hr-m" aria-label="More">${svgi("more", 18)}</button>`;
            row.querySelector(".vn42-hr-t").textContent = chat.title || "New conversation";
            const open = () => { aiCurrentId = chat.id; renderAiMessages(); };
            row.addEventListener("click", e => { if (e.target.closest(".vn42-hr-m")) return; open(); });
            row.addEventListener("keydown", e => { if (e.key === "Enter") open(); });
            row.querySelector(".vn42-hr-m").addEventListener("click", e =>
            {
                e.stopPropagation();
                const pm = window.VN41 && window.VN41.popMenu; if (!pm) return;
                pm(e.currentTarget, [
                    { icon: "chat", label: "Open", run: open },
                    { icon: "gear", label: "Delete", run: () => { delete aiChats[chat.id]; try { aiQueueCloudDelete(chat.id); } catch (_) {} saveAiChatsToStorage(); renderAiMessages(); } }
                ]);
            });
            list.appendChild(row);
        });
        wrap.appendChild(list);
    }

    return wrap;
}

/* ---- icons ---- */

const AI_ICON_SVGS =
    {
        bot:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="12" rx="3"></rect><path d="M12 8V4"></path><circle cx="12" cy="3" r="1.3" fill="currentColor" stroke="none"></circle><circle cx="8.5" cy="14" r="1.4" fill="currentColor" stroke="none"></circle><circle cx="15.5" cy="14" r="1.4" fill="currentColor" stroke="none"></circle><path d="M9 18h6"></path></svg>`,
        copy:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"></rect><path d="M5 15V5a2 2 0 0 1 2-2h10"></path></svg>`,
        check:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
        redo:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>`,
        doubt:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 2-3 4"></path><circle cx="12" cy="17.4" r=".65" fill="currentColor" stroke="none"></circle><circle cx="12" cy="12" r="9"></circle></svg>`,
        play:`<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="6 3 20 12 6 21 6 3"></polygon></svg>`,
        code:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>`,
        book:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>`,
        list:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="9" y1="6" x2="20" y2="6"></line><line x1="9" y1="12" x2="20" y2="12"></line><line x1="9" y1="18" x2="20" y2="18"></line><circle cx="4.5" cy="6" r="1.3" fill="currentColor" stroke="none"></circle><circle cx="4.5" cy="12" r="1.3" fill="currentColor" stroke="none"></circle><circle cx="4.5" cy="18" r="1.3" fill="currentColor" stroke="none"></circle></svg>`,
        cap:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10 12 5 2 10l10 5 10-5Z"></path><path d="M6 12v5c0 1.5 3 3 6 3s6-1.5 6-3v-5"></path></svg>`,
        terminal:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"></rect><polyline points="7 9 10 12 7 15"></polyline><line x1="12" y1="15" x2="17" y2="15"></line></svg>`,
        layers:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 8 12 14 22 8 12 2"></polygon><polyline points="2 13 12 19 22 13"></polyline><polyline points="2 18 12 24 22 18"></polyline></svg>`,
        expand:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3"></path><path d="M16 3h3a2 2 0 0 1 2 2v3"></path><path d="M8 21H5a2 2 0 0 1-2-2v-3"></path><path d="M16 21h3a2 2 0 0 0 2-2v-3"></path></svg>`,
        gauge:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"></path><path d="M12 2a10 10 0 0 0-8.66 15"></path><path d="M12 2a10 10 0 0 1 8.66 15"></path><path d="M12 15v3"></path></svg>`,
        trap:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><circle cx="12" cy="17" r=".7" fill="currentColor" stroke="none"></circle></svg>`
    };

function aiIcon(name)
{
    const span = document.createElement("span");
    span.className = "ai-icon";
    span.innerHTML = AI_ICON_SVGS[name] || "";
    return span;
}


/* ---- clipboard / follow-up actions ---- */

function aiCopyToClipboard(text,button)
{
    if(!text)
        return;

    const showCopied = () =>
    {
        if(!button)
            return;

        const original = button.innerHTML;
        button.innerHTML = "";
        button.appendChild(aiIcon("check"));
        button.classList.add("copied");

        setTimeout(
            () =>
            {
                button.innerHTML = original;
                button.classList.remove("copied");
            },
            1200
        );
    };

    if(navigator.clipboard?.writeText)
    {
        navigator.clipboard.writeText(text).then(showCopied).catch(() => {});
        return;
    }

    try
    {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        showCopied();
    }
    catch { /* clipboard unavailable -- fail silently */ }
}

function aiPlainTextForMessage(message)
{
    if(message.error)
        return message.error;

    if(typeof message.text === "string")
        return message.text;

    const data = message.data || {};

    if(Array.isArray(data.questions))
        return data.questions
            .map((q,i) =>
                `Q${i + 1}. ${q.question || ""}\n` +
                (q.options || [])
                    .map((o,oi) => `${String.fromCharCode(65 + oi)}. ${o}`)
                    .join("\n") +
                `\nAnswer: ${String.fromCharCode(65 + (q.correct_index || 0))}` +
                (q.explanation ? `\n${q.explanation}` : "")
            )
            .join("\n\n");

    if(data.coding_challenge)
    {
        const c = data.coding_challenge;
        return [c.title,c.problem,c.starter_code?.content]
            .filter(Boolean)
            .join("\n\n");
    }

    if(data.is_greeting)
        return data.answer || "";

    const parts = [];

    if(data.topic) parts.push(data.topic);
    if(data.answer) parts.push(`Answer: ${data.answer}`);
    if(data.question_understanding) parts.push(`Question understanding: ${data.question_understanding}`);
    if(data.given) parts.push(`Given: ${data.given}`);
    if(data.concept) parts.push(`Concept: ${data.concept}`);
    if(data.formula?.expression) parts.push(`Formula: ${data.formula.expression}`);

    if(Array.isArray(data.steps) && data.steps.length)
        parts.push(`Solution:\n${data.steps.map((s,i) => `Step ${i + 1}: ${s}`).join("\n")}`);

    if(data.why) parts.push(`Why: ${data.why}`);
    if(data.example) parts.push(data.example);

    const finalAnswer = data.final_answer || data.answer;
    if(finalAnswer) parts.push(`Final answer: ${finalAnswer}`);

    if(data.mcq_shortcut) parts.push(`MCQ shortcut: ${data.mcq_shortcut}`);
    if(data.common_trap) parts.push(`Common trap: ${data.common_trap}`);
    if(data.confidence) parts.push(`Confidence: ${data.confidence}`);

    return parts.join("\n\n");
}

/* v144: replaces a failed answer (and the question it belongs to) with a fresh attempt, so the chat doesn't fill with duplicates */
async function retryAiMessage(message)
{
    if(aiBusy || !message?.question)
        return;

    const chat = aiCurrentChat();

    if(chat)
    {
        const at = chat.messages.findIndex(m => m.id === message.id);

        if(at >= 0)
        {
            chat.messages.splice(at,1);

            const before = chat.messages[at - 1];

            if(before && before.role === "user" && before.content === message.question)
                chat.messages.splice(at - 1,1);

            saveAiChatsToStorage();
            renderAiMessages();
        }
    }

    await regenerateAiMessage(message);
}

async function regenerateAiMessage(message)
{
    if(aiBusy || !message.question)
        return;

    aiSetActiveMode(message.mode || aiMode);

    $("aiInput").value = message.question;

    await sendAiMessage();
}

function askDoubtAboutMessage(message)
{
    const topic =
        message.data?.topic ||
        message.data?.coding_challenge?.title ||
        message.question ||
        "this";

    aiSetActiveMode("doubt");

    const input = $("aiInput");

    if(!input)
        return;

    input.value = `I have a doubt about "${topic}": `;
    input.focus();
    input.setSelectionRange(input.value.length,input.value.length);
}

function aiTopicOf(message)
{
    return (
        message.data?.topic ||
        message.data?.coding_challenge?.title ||
        message.question ||
        "this"
    );
}

async function askMoreDetails(message)
{
    if(aiBusy)
        return;

    aiSetActiveMode(message.mode || aiMode);

    const input = $("aiInput");

    if(!input)
        return;

    input.value =
        `Go deeper on "${aiTopicOf(message)}" -- give a more detailed explanation with extra depth, a worked example, and any edge cases or exceptions I should know.`;

    await sendAiMessage();
}

async function askMcqsAboutMessage(message)
{
    if(aiBusy)
        return;

    aiSetActiveMode("mcq");

    const input = $("aiInput");

    if(!input)
        return;

    input.value = `Generate 5 practice MCQs on "${aiTopicOf(message)}".`;

    await sendAiMessage();
}

function aiSetActiveMode(mode)
{
    aiMode = mode;

    $("aiModeRow")
        ?.querySelectorAll(".ai-mode-chip")
        .forEach(el => el.classList.toggle("active",el.dataset.mode === mode));
}

function buildAiMessageActions(message)
{
    const row = document.createElement("div");
    row.className = "ai-msg-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "ai-icon-btn";
    copyBtn.title = "Copy answer";
    copyBtn.appendChild(aiIcon("copy"));
    copyBtn.onclick = () => aiCopyToClipboard(aiPlainTextForMessage(message),copyBtn);
    row.appendChild(copyBtn);

    if(message.question && typeof message.text === "string")
    {
        const regenBtn = document.createElement("button");
        regenBtn.type = "button";
        regenBtn.className = "ai-icon-btn";
        regenBtn.title = "Regenerate";
        regenBtn.appendChild(aiIcon("redo"));
        regenBtn.onclick = () => regenerateAiMessage(message);
        row.appendChild(regenBtn);
    }
    else if(message.question && !message.data?.is_greeting)
    {
        const regenBtn = document.createElement("button");
        regenBtn.type = "button";
        regenBtn.className = "ai-icon-btn";
        regenBtn.title = "Regenerate";
        regenBtn.appendChild(aiIcon("redo"));
        regenBtn.onclick = () => regenerateAiMessage(message);
        row.appendChild(regenBtn);

        const detailsBtn = document.createElement("button");
        detailsBtn.type = "button";
        detailsBtn.className = "ai-icon-btn ai-pill-btn";
        detailsBtn.title = "Go deeper on this topic";
        detailsBtn.appendChild(aiIcon("expand"));

        const detailsLabel = document.createElement("span");
        detailsLabel.textContent = "More details";
        detailsBtn.appendChild(detailsLabel);

        detailsBtn.onclick = () => askMoreDetails(message);
        row.appendChild(detailsBtn);

        const mcqBtn = document.createElement("button");
        mcqBtn.type = "button";
        mcqBtn.className = "ai-icon-btn ai-pill-btn";
        mcqBtn.title = "Generate practice MCQs on this topic";
        mcqBtn.appendChild(aiIcon("layers"));

        const mcqLabel = document.createElement("span");
        mcqLabel.textContent = "Ask MCQs";
        mcqBtn.appendChild(mcqLabel);

        mcqBtn.onclick = () => askMcqsAboutMessage(message);
        row.appendChild(mcqBtn);

        const doubtBtn = document.createElement("button");
        doubtBtn.type = "button";
        doubtBtn.className = "ai-icon-btn ai-pill-btn ai-doubt-btn";
        doubtBtn.title = "Ask a doubt about this";
        doubtBtn.appendChild(aiIcon("doubt"));

        const doubtLabel = document.createElement("span");
        doubtLabel.textContent = "Ask a doubt";
        doubtBtn.appendChild(doubtLabel);

        doubtBtn.onclick = () => askDoubtAboutMessage(message);
        row.appendChild(doubtBtn);
    }

    return row;
}

function wrapAiMessageWithAvatar(innerNode)
{
    const row = document.createElement("div");
    row.className = "ai-msg-row";

    const avatar = document.createElement("div");
    avatar.className = "ai-avatar";
    /* VN's own wordmark, matching the initials shown on every other
       avatar in the app, rather than a bot/sparkle glyph that reads
       as the underlying model provider's branding. */
    avatar.setAttribute("data-vnface-host","1");
    if(window.VNFace) avatar.innerHTML = aiFaceSvg();
    else avatar.textContent = "J";
    row.appendChild(avatar);

    const col = document.createElement("div");
    col.className = "ai-msg-col";
    col.appendChild(innerNode);
    row.appendChild(col);

    return row;
}


/* ---- code blocks + compiler hookup ---- */

function normalizeCompilerLanguage(language)
{
    const l = String(language || "").toLowerCase();

    if(["js","javascript","node","nodejs"].includes(l))
        return "javascript";

    if(["py","python","python3"].includes(l))
        return "python";

    return l;
}

function buildAiCodeBlock(codeData)
{
    if(!codeData?.content)
        return null;

    const language = normalizeCompilerLanguage(codeData.language);
    const runnable = language === "javascript" || language === "python";

    const wrap = document.createElement("div");
    wrap.className = "ai-code-block";

    const header = document.createElement("div");
    header.className = "ai-code-header";

    const lang = document.createElement("span");
    lang.className = "ai-code-lang";
    lang.textContent = codeData.language || "code";
    header.appendChild(lang);

    const actions = document.createElement("div");
    actions.className = "ai-code-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "ai-icon-btn";
    copyBtn.title = "Copy code";
    copyBtn.appendChild(aiIcon("copy"));
    copyBtn.onclick = () => aiCopyToClipboard(codeData.content,copyBtn);
    actions.appendChild(copyBtn);

    if(runnable)
    {
        const runBtn = document.createElement("button");
        runBtn.type = "button";
        runBtn.className = "ai-icon-btn ai-run-btn";
        runBtn.title = "Run in compiler";
        runBtn.appendChild(aiIcon("play"));

        const runLabel = document.createElement("span");
        runLabel.textContent = "Run";
        runBtn.appendChild(runLabel);

        runBtn.onclick = () => openAiCompiler(language,codeData.content);
        actions.appendChild(runBtn);
    }

    header.appendChild(actions);
    wrap.appendChild(header);

    const pre = document.createElement("pre");
    const codeEl = document.createElement("code");
    codeEl.textContent = codeData.content;
    pre.appendChild(codeEl);
    wrap.appendChild(pre);

    return wrap;
}


/* ---- rendering: normal answers ---- */

function buildAiMessageEl(message)
{
    if(message.role === "user")
    {
        const div = document.createElement("div");
        div.className = "ai-user-msg";
        appendLinkifiedText(div,(message.hadImage ? "\ud83d\udcf7 " : "") + message.content);
        return div;
    }

    if(message.error)
    {
        const card = document.createElement("div");
        card.className = "ai-answer-card";

        const notice = document.createElement("div");
        notice.className = "ai-notice";
        notice.textContent = message.error;
        card.appendChild(notice);

        /* v144: one tap re-asks the same question */
        if(message.question)
        {
            const retry = document.createElement("button");
            retry.type = "button";
            retry.className = "ai-retry-btn";
            retry.textContent = "Retry";
            retry.setAttribute("aria-label","Retry this question");
            retry.onclick = () => retryAiMessage(message);
            card.appendChild(retry);
        }

        card.appendChild(buildAiMessageActions(message));

        return wrapAiMessageWithAvatar(card);
    }

    if(typeof message.text === "string")
        return buildAiChatCard(message);

    if(message.data?.is_greeting)
        return wrapAiMessageWithAvatar(buildAiGreetingCard(message.data,message));

    if(message.data?.coding_challenge)
        return wrapAiMessageWithAvatar(
            buildAiCodingChallengeCard(message.data.coding_challenge,message)
        );

    if(message.data?.questions)
        return wrapAiMessageWithAvatar(buildAiMcqCard(message.data,message));

    return wrapAiMessageWithAvatar(buildAiAnswerCard(message.data || {},message));
}

function buildAiGreetingCard(data,message)
{
    const card = document.createElement("div");
    card.className = "ai-answer-card ai-greeting-card";

    const md = document.createElement("div");
    md.className = "md";
    appendAiRichText(md,String(data.answer || "Hey! What are you studying today?"));
    card.appendChild(md);

    return card;
}

function aiSectionRow(label,value)
{
    if(!value)
        return null;

    const wrap = document.createElement("div");
    wrap.className = "ai-section";

    const lab = document.createElement("label");
    lab.textContent = label;
    wrap.appendChild(lab);

    const md = document.createElement("div");
    md.className = "md";
    appendAiRichText(md,String(value));
    wrap.appendChild(md);

    return wrap;
}

function buildAiAnswerCard(data,message)
{
    const card = document.createElement("div");
    card.className = "ai-answer-card";

    if(data.topic)
    {
        const head = document.createElement("div");
        head.className = "ai-card-head";

        head.appendChild(
            aiIcon(data.type === "mcq" ? "list" : (data.code?.content ? "code" : "book"))
        );

        const h3 = document.createElement("h3");
        h3.textContent = data.topic;
        head.appendChild(h3);

        card.appendChild(head);
    }

    if(data.answer)
    {
        const ans = document.createElement("div");
        ans.className = "ai-direct-answer";
        appendAiRichText(ans,String(data.answer));
        card.appendChild(ans);
    }

    const steps =
        Array.isArray(data.steps) && data.steps.length
            ? data.steps.map((s,i) => `Step ${i + 1}: ${s}`).join("\n")
            : "";

    [
        ["QUESTION UNDERSTANDING",data.question_understanding],
        ["GIVEN",data.given],
        ["CONCEPT",data.concept || data.what],
        ["FORMULA",data.formula?.expression],
        ["SOLUTION",steps],
        ["WHY",data.why],
        ["EXAMPLE",data.example]
    ].forEach(([label,value]) =>
    {
        const row = aiSectionRow(label,value);

        if(row)
            card.appendChild(row);
    });

    if(
        data.formula?.variables &&
        Object.keys(data.formula.variables).length
    )
    {
        const meta = document.createElement("div");
        meta.className = "ai-formula-meta";

        const b = document.createElement("b");
        b.textContent = "Symbols";
        meta.appendChild(b);

        for(const [symbol,meaning] of Object.entries(data.formula.variables))
        {
            const span = document.createElement("span");

            const code = document.createElement("code");
            code.textContent = symbol;

            span.appendChild(code);
            span.appendChild(document.createTextNode(` — ${meaning}`));

            meta.appendChild(span);
        }

        card.appendChild(meta);
    }

    const codeBlock = buildAiCodeBlock(data.code);

    if(codeBlock)
    {
        const wrap = document.createElement("div");
        wrap.className = "ai-section";

        const lab = document.createElement("label");
        lab.textContent = "CODE";
        wrap.appendChild(lab);

        wrap.appendChild(codeBlock);
        card.appendChild(wrap);
    }

    const finalAnswer = data.final_answer || data.answer;

    if(finalAnswer && !data.needs_clarification)
    {
        const fa = document.createElement("div");
        fa.className = "ai-final-answer";

        const faLabel = document.createElement("label");
        faLabel.textContent = "FINAL ANSWER";
        fa.appendChild(faLabel);

        const faBody = document.createElement("div");
        appendAiRichText(faBody,String(finalAnswer));
        fa.appendChild(faBody);

        card.appendChild(fa);
    }

    if(data.mcq_shortcut || data.common_trap)
    {
        const callouts = document.createElement("div");
        callouts.className = "ai-callout-row";

        if(data.mcq_shortcut)
        {
            const c = document.createElement("div");
            c.className = "ai-callout ai-callout-shortcut";
            c.appendChild(aiIcon("gauge"));

            const body = document.createElement("div");
            const lab = document.createElement("label");
            lab.textContent = "MCQ SHORTCUT";
            body.appendChild(lab);
            const md = document.createElement("div");
            md.className = "md";
            appendAiRichText(md,String(data.mcq_shortcut));
            body.appendChild(md);
            c.appendChild(body);

            callouts.appendChild(c);
        }

        if(data.common_trap)
        {
            const c = document.createElement("div");
            c.className = "ai-callout ai-callout-trap";
            c.appendChild(aiIcon("trap"));

            const body = document.createElement("div");
            const lab = document.createElement("label");
            lab.textContent = "COMMON TRAP";
            body.appendChild(lab);
            const md = document.createElement("div");
            md.className = "md";
            appendAiRichText(md,String(data.common_trap));
            body.appendChild(md);
            c.appendChild(body);

            callouts.appendChild(c);
        }

        card.appendChild(callouts);
    }

    if(data.confidence)
    {
        const badge = document.createElement("div");
        badge.className =
            "ai-confidence-badge ai-confidence-" +
            String(data.confidence).toLowerCase();
        badge.appendChild(aiIcon("gauge"));

        const span = document.createElement("span");
        span.textContent = `CONFIDENCE: ${String(data.confidence).toUpperCase()}`;
        badge.appendChild(span);

        card.appendChild(badge);
    }

    if(data.needs_clarification && data.clarification_question)
    {
        const notice = document.createElement("div");
        notice.className = "ai-notice";
        notice.textContent = data.clarification_question;
        card.appendChild(notice);
    }

    if(!card.childNodes.length)
    {
        const fallback = document.createElement("div");
        fallback.className = "md";
        fallback.textContent = "I couldn't put that into a clear answer. Try rephrasing the question.";
        card.appendChild(fallback);
    }

    card.appendChild(buildAiMessageActions(message));

    return card;
}


/* ---- rendering: MCQ practice sets ---- */

function buildAiMcqCard(data,message)
{
    const wrap = document.createElement("div");
    wrap.className = "ai-mcq-block";

    (data.questions || []).forEach((q,qi) =>
    {
        const block = document.createElement("div");
        block.className = "ai-mcq-item";

        const qLine = document.createElement("div");
        qLine.className = "ai-mcq-question";

        const b = document.createElement("b");
        b.textContent = `Question ${qi + 1}`;
        qLine.appendChild(b);

        qLine.appendChild(document.createTextNode(q.question || ""));
        block.appendChild(qLine);

        const qCode = buildAiCodeBlock(q.code);

        if(qCode)
            block.appendChild(qCode);

        const options = document.createElement("div");
        options.className = "ai-mcq-options";

        let answered = false;

        (q.options || []).forEach((optionText,oi) =>
        {
            const button = document.createElement("button");
            button.className = "ai-mcq-option";

            const letter = document.createElement("b");
            letter.textContent = String.fromCharCode(65 + oi);

            button.appendChild(letter);
            button.appendChild(document.createTextNode(optionText));

            button.onclick = () =>
            {
                if(answered)
                    return;

                answered = true;

                options
                    .querySelectorAll(".ai-mcq-option")
                    .forEach((el,idx) =>
                    {
                        el.disabled = true;

                        if(idx === q.correct_index)
                            el.classList.add("correct");
                        else if(idx === oi)
                            el.classList.add("wrong");
                    });

                if(q.concept || q.formula || q.explanation)
                {
                    const explain = document.createElement("div");
                    explain.className = "ai-mcq-explain";

                    if(q.concept)
                    {
                        const p = document.createElement("p");
                        const strong = document.createElement("strong");
                        strong.textContent = "Concept: ";
                        p.appendChild(strong);
                        appendAiRichText(p,q.concept);
                        explain.appendChild(p);
                    }

                    if(q.formula)
                    {
                        const p = document.createElement("p");
                        const strong = document.createElement("strong");
                        strong.textContent = "Formula: ";
                        p.appendChild(strong);
                        appendAiRichText(p,q.formula);
                        explain.appendChild(p);
                    }

                    if(q.explanation)
                    {
                        const p = document.createElement("p");
                        appendAiRichText(p,q.explanation);
                        explain.appendChild(p);
                    }

                    block.appendChild(explain);
                }
            };

            options.appendChild(button);
        });

        block.appendChild(options);
        wrap.appendChild(block);
    });

    if(!wrap.childNodes.length)
    {
        const fallback = document.createElement("div");
        fallback.className = "md";
        fallback.textContent = "No questions came back. Try asking again.";
        wrap.appendChild(fallback);
    }

    wrap.appendChild(buildAiMessageActions(message));

    return wrap;
}


/* ---- rendering: technical / coding assessment ---- */

function buildAiCodingChallengeCard(challenge,message)
{
    const card = document.createElement("div");
    card.className = "ai-answer-card ai-challenge-card";

    const head = document.createElement("div");
    head.className = "ai-card-head";
    head.appendChild(aiIcon("terminal"));

    const h3 = document.createElement("h3");
    h3.textContent = challenge.title || "Coding challenge";
    head.appendChild(h3);

    if(challenge.difficulty)
    {
        const badge = document.createElement("span");
        badge.className =
            "ai-difficulty-badge ai-difficulty-" +
            String(challenge.difficulty).toLowerCase().replace(/[^a-z]/g,"");
        badge.textContent = challenge.difficulty;
        head.appendChild(badge);
    }

    card.appendChild(head);

    [
        ["PROBLEM",challenge.problem],
        ["CONSTRAINTS",challenge.constraints]
    ].forEach(([label,value]) =>
    {
        const row = aiSectionRow(label,value);

        if(row)
            card.appendChild(row);
    });

    if(Array.isArray(challenge.examples) && challenge.examples.length)
    {
        const wrap = document.createElement("div");
        wrap.className = "ai-section";

        const lab = document.createElement("label");
        lab.textContent = "EXAMPLES";
        wrap.appendChild(lab);

        challenge.examples.forEach(ex =>
        {
            const exWrap = document.createElement("div");
            exWrap.className = "ai-example-io";

            const inLine = document.createElement("div");
            const inB = document.createElement("b");
            inB.textContent = "Input: ";
            inLine.appendChild(inB);
            inLine.appendChild(document.createTextNode(ex.input || ""));

            const outLine = document.createElement("div");
            const outB = document.createElement("b");
            outB.textContent = "Output: ";
            outLine.appendChild(outB);
            outLine.appendChild(document.createTextNode(ex.output || ""));

            exWrap.appendChild(inLine);
            exWrap.appendChild(outLine);
            wrap.appendChild(exWrap);
        });

        card.appendChild(wrap);
    }

    const codeBlock = buildAiCodeBlock(challenge.starter_code);

    if(codeBlock)
    {
        const wrap = document.createElement("div");
        wrap.className = "ai-section";

        const lab = document.createElement("label");
        lab.textContent = "STARTER CODE";
        wrap.appendChild(lab);

        wrap.appendChild(codeBlock);
        card.appendChild(wrap);
    }

    if(Array.isArray(challenge.hints) && challenge.hints.length)
    {
        const details = document.createElement("details");
        details.className = "ai-hints";

        const summary = document.createElement("summary");
        summary.textContent = "Hints";
        details.appendChild(summary);

        const ul = document.createElement("ul");

        challenge.hints.forEach(hint =>
        {
            const li = document.createElement("li");
            appendAiRichText(li,hint);
            ul.appendChild(li);
        });

        details.appendChild(ul);
        card.appendChild(details);
    }

    const timeRow = aiSectionRow("TIME COMPLEXITY",challenge.time_complexity);

    if(timeRow)
        card.appendChild(timeRow);

    if(challenge.solution_explanation)
    {
        const details = document.createElement("details");
        details.className = "ai-hints";

        const summary = document.createElement("summary");
        summary.textContent = "Solution walkthrough";
        details.appendChild(summary);

        const body = document.createElement("div");
        body.className = "md";
        appendAiRichText(body,challenge.solution_explanation);
        details.appendChild(body);

        card.appendChild(details);
    }

    card.appendChild(buildAiMessageActions(message));

    return card;
}


/* ---- AI call ---- */

function aiCleanJson(text)
{
    const trimmed =
        String(text || "")
            .trim()
            .replace(/^```(?:json)?\s*/i,"")
            .replace(/\s*```$/,"");

    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");

    if(start < 0 || end < start)
        throw aiErr("AI_BAD_JSON","The AI returned an unusable answer.");

    try
    {
        return JSON.parse(trimmed.slice(start,end + 1));
    }
    catch(parseError)
    {
        throw aiErr("AI_BAD_JSON","The AI returned an unusable answer.");
    }
}

/* v15: errors carry a machine-readable code so callers can decide whether a retry makes sense */
function aiErr(code,message)
{
    const e = new Error(message || aiFriendlyCode(code));

    e.code = code || "NETWORK";

    return e;
}

const AI_RETRYABLE = new Set(["NETWORK","AI_REQUEST_FAILED","AI_EMPTY_RESPONSE","AI_RATE_LIMITED","AI_BAD_JSON","TIMEOUT"]);

/* v144: timeouts (ms). first = wait for the first streamed byte, idle = silence between chunks, once = one plain request, api = same-site fallback.
   window.__vnAiTimeouts overrides them (tests, slow networks). */
function aiTimeouts()
{
    return Object.assign({ first:25000,idle:30000,once:40000,api:20000 },(typeof window !== "undefined" && window.__vnAiTimeouts) || {});
}

/* rejects with a retryable TIMEOUT error when `promise` takes longer than ms (the underlying request is left to finish on its own) */
async function aiTimed(promise,ms)
{
    let timer = 0;

    const limit = new Promise((_,reject) => { timer = setTimeout(() => reject(aiErr("TIMEOUT")),ms); });

    try { return await Promise.race([promise,limit]); }
    finally { clearTimeout(timer); }
}

/* v144: second provider path. /api/ai is this site's own Gemini proxy (needs GEMINI_API_KEY on the host); 501/404 mean "not set up", so stop asking for 6 h. Returns text or null. */
let aiApiDeadUntil = 0;

async function aiApiFallback(prompt,temperature)
{
    if(Date.now() < aiApiDeadUntil || String(prompt).length > 16000 || (typeof navigator !== "undefined" && navigator.onLine === false))
        return null;

    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(),aiTimeouts().api);

    try
    {
        const res =
            await fetch(
                "/api/ai",
                {
                    method:"POST",
                    signal:ctl.signal,
                    headers:{ "content-type":"application/json" },
                    body:JSON.stringify({ prompt:String(prompt),temperature:typeof temperature === "number" ? temperature : undefined })
                }
            );

        if(res.status === 501 || res.status === 404 || res.status === 405)
        {
            aiApiDeadUntil = Date.now() + 6 * 3600e3;
            return null;
        }

        const data = await res.json();

        return data && data.ok && data.text ? String(data.text).trim() || null : null;
    }
    catch(e)
    {
        return null;
    }
    finally
    {
        clearTimeout(timer);
    }
}

/*
 * Runs `task()` and retries transient failures (network blips, a busy model, an empty or
 * unparsable answer) with a short backoff. Never retries a user abort, a daily limit, a
 * missing key or a rejected prompt. `task` may throw an error carrying `.partial` (text that
 * already streamed in): those are returned to the caller untouched so the Stop/partial UX is kept.
 */
async function aiWithRetry(task,opts)
{
    const tries = (opts && opts.tries) || 3;
    let last;

    for(let i = 0;i < tries;i++)
    {
        if(typeof navigator !== "undefined" && navigator.onLine === false)
            throw aiErr("OFFLINE","You're offline. Reconnect and try again.");

        try
        {
            return await task(i);
        }
        catch(error)
        {
            last = error;

            if(error?.name === "AbortError" || error?.partial)
                throw error;

            if(!AI_RETRYABLE.has(error?.code || "NETWORK") || i === tries - 1)
                throw error;

            await new Promise(r => setTimeout(r,500 * (i + 1) * (error.code === "AI_RATE_LIMITED" ? 3 : 1)));
        }
    }

    throw last;
}

function aiFriendlyCode(code)
{
    const map =
        {
            AI_NOT_CONFIGURED:"The AI assistant isn't available right now. Please try again later.",
            AI_RESTING:"AI is resting for a few minutes. Chat keeps working; try again shortly.",
            AI_RATE_LIMITED:"The AI service is busy right now. Please wait a moment and try again.",
            AI_REQUEST_FAILED:"The AI service could not answer right now. Please try again.",
            AI_BAD_JSON:"The AI's answer came back garbled. Please try again.",
            OFFLINE:"You're offline. Reconnect and try again.",
            AI_DAILY_LIMIT:"You've reached today's AI limit. It resets tomorrow.",
            AI_EMPTY_RESPONSE:"The AI didn't return anything usable. Please try again.",
            TIMEOUT:"The AI is taking too long to answer. Check your connection and try again.",
            UNAUTHORIZED:"Your session isn't valid for the AI service. Try reopening the app.",
            INVALID_PROMPT:"That question couldn't be sent to the AI. Try rephrasing it."
        };

    return map[code] || "We couldn't reach the AI tutor. Please try again.";
}

/*
 * GENERIC AI CALL
 *
 * The rest of the app (message "AI actions" menu, translate, chat
 * summaries/catch-up in js/upgrade.js) previously looked for a
 * global `callAI(prompt)` function that was never defined anywhere
 * in the codebase -- every one of those features silently fell
 * through to "AI not configured." no matter what was set up on the
 * server, because the function they checked for (`typeof callAI ===
 * "function"`) simply didn't exist.
 *
 * This reuses the same already-deployed `vnstudy-ai` Edge Function
 * the AI tutor tab calls (same auth, same model), but skips the
 * tutor's AI_SYSTEM_PROMPT + strict-JSON template entirely -- a
 * "translate this" or "make this shorter" request should get back
 * plain text, not the tutor's structured answer shape. Callers get
 * back a plain string and should wrap the call in try/catch: this
 * throws (rather than returning null) so a failure can't silently
 * look like "the AI had nothing to say."
 */
/* v54: the AI function must be called with the signed-in person's token (works whether the function checks JWTs or not);
   the public key alone is only a fallback for signed-out use. */
async function aiAuthToken()
{
    try
    {
        const { data } = await supabaseClient.auth.getSession();
        return data?.session?.access_token || SUPABASE_ANON_KEY;
    }
    catch(e)
    {
        return SUPABASE_ANON_KEY;
    }
}

async function callAI(prompt,opts)
{
    return aiCallCore(prompt,opts);
}

/* the retry + fallback logic; tutor modes call this directly so wrappers around callAI (consent / usage counter) don't count twice */
async function aiCallCore(prompt,opts)
{
    try
    {
        return await aiWithRetry(() => callAIOnce(prompt,opts),{ tries:2 });
    }
    catch(error)
    {
        if(error?.name === "AbortError" || error?.partial || !AI_RETRYABLE.has(error?.code || "NETWORK"))
            throw error;

        /* v144: the Supabase function failed twice: try the site's own provider path before giving up */
        const text = await aiApiFallback(prompt,opts?.temperature);

        if(text)
            return text;

        error.apiTried = true;

        throw error;
    }
}

async function callAIOnce(prompt,opts)
{
    const { data,error } =
        await aiTimed(aiInvokeOnce(prompt,opts),aiTimeouts().once);

    if(error)
        throw aiErr("NETWORK","We couldn't reach the AI service. Please try again.");

    if(!data?.ok)
        throw aiErr(data?.code);

    const text = (data.text || "").trim();

    if(!text)
        throw aiErr("AI_EMPTY_RESPONSE");

    return text;
}

async function aiInvokeOnce(prompt,opts)
{
    return supabaseClient.functions.invoke(
            AI_EDGE_FUNCTION,
            {
                headers:
                    {
                        Authorization:`Bearer ${await aiAuthToken()}`
                    },
                body:
                    {
                        prompt,
                        model:AI_MODEL,
                        /* v120: song lists asked for variety (temperature 0.9+) instead of the server default, which gave the same list every time */
                        ...(opts && typeof opts.temperature === "number" && opts.temperature >= 0 && opts.temperature <= 1 ? { temperature:opts.temperature } : {}),
                        /* without a uid every user shared ONE "anon" daily quota */
                        uid:(typeof currentProfile !== "undefined" && currentProfile?.id) || "anon"
                    }
            }
        );
}

/*
 * Streaming variant of callAI(): asks the Edge Function for SSE and
 * calls onDelta(fullTextSoFar) as pieces arrive, so the answer types
 * out live. Falls back transparently when the function answers with
 * plain JSON (older deployment, or an error before the first chunk).
 * Abort `signal` to stop; the caller keeps whatever already arrived.
 */
async function callAIStream(prompt,onDelta,signal,image)
{
    const T = aiTimeouts();
    const ctl = new AbortController();

    let timedOut = false;
    let timer = 0;
    let full = "";

    const arm = ms => { clearTimeout(timer); timer = setTimeout(() => { timedOut = true; ctl.abort(); },ms); };
    const onUserAbort = () => ctl.abort();

    if(signal)
    {
        if(signal.aborted)
            ctl.abort();
        else
            signal.addEventListener("abort",onUserAbort,{ once:true });
    }

    try
    {
        arm(T.first);

        return await aiStreamBody(prompt,onDelta,ctl.signal,image,arm,() => full,t => { full = t; });
    }
    catch(error)
    {
        /* our own watchdog fired (not the user's Stop): report a retryable timeout, keeping any text that did arrive */
        if(timedOut && !(signal && signal.aborted))
        {
            const err = aiErr("TIMEOUT");
            err.partial = full;
            throw err;
        }

        if(full && !error.partial)
            error.partial = full;

        throw error;
    }
    finally
    {
        clearTimeout(timer);
        signal?.removeEventListener("abort",onUserAbort);
    }
}

async function aiStreamBody(prompt,onDelta,signal,image,arm,getFull,setFull)
{
    const T = aiTimeouts();

    const res =
        await fetch(
            `${SUPABASE_URL}/functions/v1/${AI_EDGE_FUNCTION}`,
            {
                method:"POST",
                signal,
                headers:
                    {
                        "Content-Type":"application/json",
                        apikey:SUPABASE_ANON_KEY,
                        Authorization:`Bearer ${await aiAuthToken()}`
                    },
                body:JSON.stringify(
                    {
                        prompt,
                        model:AI_MODEL,
                        stream:true,
                        fast:(!image && prompt.length < 9000 && /User: [^\n]{1,140}\nAssistant:$/.test(prompt) && !/\b(code|essay|explain|detail|step|solve|program|script|story|table|compare|derive)\b/i.test(prompt.slice(-160))) || undefined,
                        image:image ? { mime:image.mime,data:image.data } : undefined,
                        uid:(typeof currentProfile !== "undefined" && currentProfile?.id) || "anon"
                    }
                )
            }
        );

    if(!res.ok)
    {
        let code = res.status === 429 ? "AI_RATE_LIMITED" : "NETWORK";

        try { const body = await res.json(); if(body && body.code) code = body.code; } catch(e) {}

        throw aiErr(code,code === "NETWORK" ? "We couldn't reach the AI service. Please try again." : undefined);
    }

    const type = res.headers.get("content-type") || "";

    if(!type.includes("text/event-stream") || !res.body)
    {
        const data = await res.json();

        if(!data?.ok)
            throw aiErr(data?.code);

        const whole = (data.text || "").trim();

        onDelta(whole);

        return whole;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();

    let buffer = "";
    let full = "";

    for(;;)
    {
        const chunk = await reader.read();

        arm(T.idle);

        if(chunk.done)
            break;

        buffer += decoder.decode(chunk.value,{ stream:true });

        let i;

        while((i = buffer.indexOf("\n")) >= 0)
        {
            const line = buffer.slice(0,i).trim();

            buffer = buffer.slice(i + 1);

            if(!line.startsWith("data:"))
                continue;

            let msg;

            try { msg = JSON.parse(line.slice(5)); }
            catch(e) { continue; }

            if(msg.t)
            {
                full += msg.t;
                setFull(full);
                onDelta(full);
            }
            else if(msg.error)
            {
                const err = aiErr(msg.error);
                err.partial = full;
                throw err;
            }
        }
    }

    full = full.trim();

    if(!full)
        throw aiErr("AI_EMPTY_RESPONSE");

    return full;
}

async function askAiQuestion(question,mode,history,opts)
{
    if(mode === "chat")
    {
        const chatPrompt = aiBuildChatPrompt(question,history);

        if(opts?.onDelta)
        {
            try
            {
                return { text:await callAIStream(chatPrompt,opts.onDelta,opts.signal,opts.image) };
            }
            catch(streamError)
            {
                /* nothing streamed yet and the user didn't press Stop: fall back to one plain request (with retries) */
                if(streamError?.name === "AbortError" || streamError?.partial || opts.image || !AI_RETRYABLE.has(streamError?.code || "NETWORK"))
                    throw streamError;

                const text = await callAI(chatPrompt);

                opts.onDelta(text);

                return { text };
            }
        }

        return { text:await callAI(chatPrompt) };
    }

    const prompt =
        `${AI_SYSTEM_PROMPT}\n\nMODE: ${mode.toUpperCase()}\nQUESTION:\n${question}`;

    /* tutor modes: plain request with timeout + retries, then the site's own provider path (callAI does both) */
    for(let i = 0;;i++)
    {
        const text = await aiCallCore(prompt);

        try { return aiCleanJson(text); }
        catch(parseError) { if(i >= 1) throw parseError; }
    }
}

function setAiError(message)
{
    const bar = $("aiErrorBar");

    if(!bar)
        return;

    if(!message)
    {
        bar.classList.add("hidden");
        return;
    }

    $("aiErrorText").textContent = message;
    bar.classList.remove("hidden");
}

/* v44: the plain send, kept so casual messages can skip the command layers */
window.__vnAiBase = sendAiMessage;   /* captured now, before any wrapper replaces the global */

async function sendAiMessage()
{
    if(aiBusy)
        return;

    const input = $("aiInput");
    const question = input.value.trim() || (aiPendingImage ? "Explain this image." : "");

    if(!question)
        return;

    if(!aiCurrentId || !aiChats[aiCurrentId])
        aiNewChat();

    const chat = aiCurrentChat();

    setAiError(null);

    const container = $("aiMessages");

    if(!chat.messages.length)
        container.innerHTML = "";

    const userMessage =
        {
            id:aiId(),
            role:"user",
            content:question,
            createdAt:new Date().toISOString()
        };

    userMessage.hadImage = !!aiPendingImage;

    chat.messages.push(userMessage);

    if(chat.messages.length === 1)
        chat.title = question.slice(0,60);

    chat.updatedAt = new Date().toISOString();

    saveAiChatsToStorage();

    const userEl = buildAiMessageEl(userMessage);

    container.appendChild(userEl);

    input.value = "";
    input.style.height = "";

    const attachedImage = aiPendingImage;

    aiPendingImage = null;

    document.dispatchEvent(new CustomEvent("vn:ai-image-sent"));

    /* a photo question always goes through the streaming chat path */
    const sentMode = attachedImage ? "chat" : aiMode;

    const typing = document.createElement("div");
    typing.className = "ai-typing";
    typing.id = "aiTypingIndicator";

    const typingAvatar = document.createElement("div");
    typingAvatar.className = "ai-avatar";
    typingAvatar.textContent = "J";
    typing.appendChild(typingAvatar);

    const typingBubble = document.createElement("div");
    typingBubble.className = "ai-typing-bubble";

    const typingText = document.createElement("span");
    typingText.className = "ai-typing-text";
    typingText.textContent = AI_THINKING_MESSAGES[sentMode] || "Thinking";
    typingBubble.appendChild(typingText);

    const dots = document.createElement("span");
    dots.className = "ai-typing-dots";
    dots.appendChild(document.createElement("i"));
    dots.appendChild(document.createElement("i"));
    dots.appendChild(document.createElement("i"));
    typingBubble.appendChild(dots);

    typing.appendChild(typingBubble);
    container.appendChild(typing);

    requestAnimationFrame(
        () => { container.scrollTop = container.scrollHeight; }
    );

    aiBusy = true;

    /* v144: say so when the first words are slow instead of dots forever */
    const slowTimer =
        setTimeout(
            () =>
            {
                const t = document.querySelector("#aiTypingIndicator .ai-typing-text");

                if(t)
                    t.textContent = navigator.onLine === false ? "You're offline. Waiting for a connection" : "Still working. The connection looks slow";
            },
            aiTimeouts().slow || 8000
        );

    let assistantMessage;

    /* live-streaming bookkeeping shared between try / catch / finally */
    let streamedText = "";
    const liveRef = { el:null,show:null };

    $("aiSendBtn").classList.add("ai-stop");
    $("aiSendBtn").title = "Stop";

    try
    {
        const history = chat.messages.slice(0,-1);

        aiAbort = new AbortController();

        const signal = aiAbort.signal;

        const stopped =
            new Promise(
                (_,reject) =>
                    signal.addEventListener(
                        "abort",
                        () => reject(Object.assign(new Error("Stopped."),{ name:"AbortError" })),
                        { once:true }
                    )
            );

        stopped.catch(() => {});

        let live = null;
        let liveCard = null;
        let pendingFrame = 0;
        let lastPaint = 0;

        const showLive =
            (full) =>
            {
                if(!live)
                {
                    document.getElementById("aiTypingIndicator")?.remove();

                    live = buildAiChatCard(
                        { id:"live",role:"assistant",text:full,question,mode:sentMode }
                    );

                    liveCard = live.querySelector(".ai-chat-card");

                    liveRef.el = live;

                    liveCard.classList.add("ai-streaming");

                    container.appendChild(live);
                }

                streamedText = full;

                if(pendingFrame)
                    return;

                /* v144: re-render the markdown at most ~every 90 ms; long answers made every chunk re-parse the whole text */
                const wait = Math.max(0,90 - (performance.now() - lastPaint));

                pendingFrame =
                    setTimeout(
                        () => requestAnimationFrame(
                        () =>
                        {
                            lastPaint = performance.now();
                            pendingFrame = 0;

                            if(!liveCard)
                                return;

                            const body = liveCard.firstChild;

                            const next = aiRenderMarkdown(streamedText);

                            liveCard.replaceChild(next,body);

                            const nearBottom =
                                container.scrollHeight - container.scrollTop - container.clientHeight < 140;

                            if(nearBottom)
                                container.scrollTop = container.scrollHeight;
                        }
                        ),
                        wait
                    );
            };

        liveRef.show = showLive;

        const result =
            await Promise.race(
                [
                    askAiQuestion(
                        question,
                        sentMode,
                        history,
                        sentMode === "chat" ? { onDelta:showLive,signal,image:attachedImage } : undefined
                    ),
                    stopped
                ]
            );

        assistantMessage =
            sentMode === "chat"
                ? {
                    id:aiId(),
                    role:"assistant",
                    text:result.text,
                    question,
                    mode:sentMode,
                    createdAt:new Date().toISOString()
                }
                : {
                    id:aiId(),
                    role:"assistant",
                    data:result,
                    question,
                    mode:sentMode,
                    createdAt:new Date().toISOString()
                };
    }
    catch(error)
    {
        const partial =
            (error?.partial || streamedText || "").trim();

        if(error?.name === "AbortError" && !partial)
        {
            assistantMessage = null;
        }
        else if(partial && sentMode === "chat")
        {
            /* Stopped (or cut off) mid-answer: keep what already arrived. */
            assistantMessage =
                {
                    id:aiId(),
                    role:"assistant",
                    text:partial + (error?.name === "AbortError" ? "" : "\n\n_(answer was cut off)_"),
                    question,
                    mode:sentMode,
                    createdAt:new Date().toISOString()
                };
        }
        else
        {
            assistantMessage =
                {
                    id:aiId(),
                    role:"assistant",
                    error:error.message || "We couldn't reach the AI tutor. Please try again.",
                    question,
                    mode:sentMode,
                    createdAt:new Date().toISOString()
                };
        }
    }
    finally
    {
        clearTimeout(slowTimer);
        aiBusy = false;
        aiAbort = null;
        $("aiSendBtn").disabled = false;
        $("aiSendBtn").classList.remove("ai-stop");
        $("aiSendBtn").title = "Send";

        document.getElementById("aiTypingIndicator")?.remove();
    }

    if(!assistantMessage)
    {
        /* Stopped before anything arrived: take the question back out of the chat and put it in the box so it is not lost. */
        liveRef.el?.remove();

        const at = chat.messages.indexOf(userMessage);

        if(at >= 0)
        {
            chat.messages.splice(at,1);
            userEl.remove();
            saveAiChatsToStorage();
        }

        if(!input.value.trim())
            input.value = userMessage.content;

        if(attachedImage && !aiPendingImage)
            aiPendingImage = attachedImage;

        return;
    }

    chat.messages.push(assistantMessage);
    chat.updatedAt = new Date().toISOString();
    saveAiChatsToStorage();

    if(liveRef.el && liveRef.el.isConnected)
        container.replaceChild(buildAiMessageEl(assistantMessage),liveRef.el);
    else
        container.appendChild(buildAiMessageEl(assistantMessage));

    requestAnimationFrame(
        () => { container.scrollTop = container.scrollHeight; }
    );
}



/* =========================================================
   VN AI — general assistant ("Chat" mode)
   The AI tab now behaves like a normal chatbot (ChatGPT / Gemini
   style): any topic, remembers the conversation, answers in
   markdown. The study modes (Learn / MCQ / Exam / Code / Doubt)
   still exist as optional chips and keep the tutor template.
========================================================= */

const AI_CHAT_SYSTEM =
`You are Jarvis, a friendly, quick, capable assistant built into VNmessenger. The app itself handles commands such as "tell Ravi I'm late", "schedule a message to Mom at 8am tomorrow", "open chat with Sam" and settings changes before your turn, so if the user wants one of those and it reached you, tell them to phrase it like "tell <name> <message>" or "message <name> <message> at <time>" - never claim you sent or scheduled anything yourself. You can help with anything: everyday questions, writing and rewriting, translation, ideas, planning, advice, maths, coding, studying, summaries and casual conversation.
- Answer the question directly first, then add detail only if it helps. Match the length to the question: short for casual messages, thorough for complex ones.
- Reply in the same language as the user's last message.
- Use simple markdown when it helps: **bold**, bullet or numbered lists, short headings, and fenced code blocks with the language name for any code.
- Be honest. If you are not sure, say so. Never invent facts, quotes, links or sources. You cannot browse the internet or see real-time information, so say so when something may have changed recently.
- Be warm and natural, like a smart friend. Do not lecture, and do not turn every message into a lesson.
- Decline requests that are dangerous or illegal, briefly and politely, and offer a safer alternative when you can.`;

function aiBuildChatPrompt(question,history)
{
    const lines = [];
    let budget = 14000;

    const recent = (history || []).slice(-14);

    for(let i = recent.length - 1; i >= 0; i--)
    {
        const m = recent[i];
        let body = "";

        if(m.role === "user")
            body = m.content || "";
        else if(m.error)
            continue;
        else
            body = aiPlainTextForMessage(m) || "";

        body = String(body).slice(0,2400);

        if(!body)
            continue;

        const line = `${m.role === "user" ? "User" : "Assistant"}: ${body}`;

        budget -= line.length;

        if(budget < 0)
            break;

        lines.unshift(line);
    }

    const today = new Date().toDateString();

    return `${AI_CHAT_SYSTEM}\n\nToday's date: ${today}\n\n` +
        (lines.length ? `Conversation so far:\n${lines.join("\n")}\n\n` : "") +
        `User: ${question}\nAssistant:`;
}

function aiRenderMarkdown(text)
{
    const root = document.createElement("div");
    root.className = "ai-md";

    const lines = String(text || "").replace(/\r/g,"").split("\n");

    const inline = (parent,s) =>
    {
        const re = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\s][^*\n]*\*|\bhttps?:\/\/[^\s<)]+)/g;
        let last = 0, m;

        while((m = re.exec(s)))
        {
            if(m.index > last)
                parent.appendChild(document.createTextNode(s.slice(last,m.index)));

            const t = m[0];
            let el;

            if(t[0] === "`")
            {
                el = document.createElement("code");
                el.textContent = t.slice(1,-1);
            }
            else if(t.startsWith("**"))
            {
                el = document.createElement("strong");
                el.textContent = t.slice(2,-2);
            }
            else if(t[0] === "*")
            {
                el = document.createElement("em");
                el.textContent = t.slice(1,-1);
            }
            else
            {
                el = document.createElement("a");
                el.href = t;
                el.target = "_blank";
                el.rel = "noopener noreferrer";
                el.textContent = t;
            }

            parent.appendChild(el);
            last = m.index + t.length;
        }

        if(last < s.length)
            parent.appendChild(document.createTextNode(s.slice(last)));
    };

    let para = [];
    let list = null;

    const flushPara = () =>
    {
        if(!para.length)
            return;

        const p = document.createElement("p");

        para.forEach((l,i) =>
        {
            if(i)
                p.appendChild(document.createElement("br"));

            inline(p,l);
        });

        root.appendChild(p);
        para = [];
    };

    const flushList = () => { list = null; };

    for(let i = 0; i < lines.length; i++)
    {
        const line = lines[i];

        const fence = line.match(/^\s*```\s*([\w+#.-]*)\s*$/);

        if(fence)
        {
            flushPara();
            flushList();

            const code = [];
            i++;

            while(i < lines.length && !/^\s*```\s*$/.test(lines[i]))
                code.push(lines[i++]);

            const block = buildAiCodeBlock(
                { language:fence[1] || "code",content:code.join("\n") }
            );

            if(block)
                root.appendChild(block);

            continue;
        }

        if(!line.trim())
        {
            flushPara();
            flushList();
            continue;
        }

        const heading = line.match(/^\s{0,3}(#{1,4})\s+(.*)$/);

        if(heading)
        {
            flushPara();
            flushList();

            const h = document.createElement("div");
            h.className = "ai-md-h";
            inline(h,heading[2].replace(/\s*#+\s*$/,""));
            root.appendChild(h);
            continue;
        }

        const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
        const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);

        if(bullet || numbered)
        {
            flushPara();

            const tag = numbered ? "OL" : "UL";

            if(!list || list.tagName !== tag)
            {
                list = document.createElement(tag.toLowerCase());
                root.appendChild(list);
            }

            const li = document.createElement("li");
            inline(li,(bullet || numbered)[1]);
            list.appendChild(li);
            continue;
        }

        if(/^\s*\|.*\|\s*$/.test(line))
        {
            flushPara();
            flushList();

            const rows = [];

            while(i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]))
                rows.push(lines[i++]);

            i--;

            const cells = r => r.trim().replace(/^\||\|$/g,"").split("|").map(c => c.trim());
            const body = rows.filter(r => !/^\s*\|?[\s:|-]+\|?\s*$/.test(r) || !/-/.test(r));
            const scroll = document.createElement("div");
            scroll.className = "ai-md-table";
            const table = document.createElement("table");

            body.forEach((r,ri) =>
            {
                const tr = document.createElement("tr");

                cells(r).forEach(c =>
                {
                    const td = document.createElement(ri === 0 ? "th" : "td");
                    inline(td,c);
                    tr.appendChild(td);
                });

                table.appendChild(tr);
            });

            scroll.appendChild(table);
            root.appendChild(scroll);
            continue;
        }

        const quote = line.match(/^\s*>\s?(.*)$/);

        if(quote)
        {
            flushPara();
            flushList();

            const q = document.createElement("blockquote");
            inline(q,quote[1]);
            root.appendChild(q);
            continue;
        }

        flushList();
        para.push(line);
    }

    flushPara();

    return root;
}

function buildAiChatCard(message)
{
    const card = document.createElement("div");
    card.className = "ai-answer-card ai-chat-card";
    card.appendChild(aiRenderMarkdown(message.text));
    card.appendChild(buildAiMessageActions(message));
    return wrapAiMessageWithAvatar(card);
}


/* ---- history modal ---- */

function renderAiHistoryList()
{
    const list = $("aiHistoryList");

    if(!list)
        return;

    list.innerHTML = "";

    const chats =
        Object.values(aiChats)
            .sort(
                (a,b) => new Date(b.updatedAt) - new Date(a.updatedAt)
            );

    if(!chats.length)
    {
        const empty = document.createElement("div");
        empty.className = "empty";
        empty.textContent = "No AI conversations yet.";
        list.appendChild(empty);
        return;
    }

    for(const chat of chats)
    {
        const row = document.createElement("button");
        row.className =
            "ai-history-row" +
            (chat.id === aiCurrentId ? " selected" : "");

        const text = document.createElement("div");

        const title = document.createElement("div");
        title.className = "ai-history-title";
        title.textContent = chat.title || "New conversation";

        const meta = document.createElement("div");
        meta.className = "ai-history-meta";
        meta.textContent =
            `${chat.messages.length} messages · ${new Date(chat.updatedAt).toLocaleString()}`;

        text.appendChild(title);
        text.appendChild(meta);
        row.appendChild(text);

        const del = document.createElement("span");
        del.className = "ai-history-delete";
        del.textContent = "Delete";

        del.onclick = event =>
        {
            event.stopPropagation();

            delete aiChats[chat.id];
            aiQueueCloudDelete(chat.id);
            saveAiChatsToStorage();

            if(aiCurrentId === chat.id)
                aiCurrentId = null;

            renderAiHistoryList();
        };

        row.appendChild(del);

        row.onclick = () =>
        {
            aiCurrentId = chat.id;
            renderAiMessages();
            $("aiHistoryModal").classList.remove("show");
        };

        list.appendChild(row);
    }
}

$("aiHistoryBtn")?.addEventListener(
    "click",
    () =>
    {
        renderAiHistoryList();
        $("aiHistoryModal").classList.add("show");
    }
);

$("closeAiHistoryModal")?.addEventListener(
    "click",
    () => $("aiHistoryModal").classList.remove("show")
);

$("aiNewChatBtn")?.addEventListener(
    "click",
    () =>
    {
        if(!aiCurrentChat()?.messages.length)
            return;

        aiNewChat();
    }
);

$("aiErrorDismiss")?.addEventListener(
    "click",
    () => setAiError(null)
);

$("aiModeRow")?.addEventListener(
    "click",
    event =>
    {
        const chip = event.target.closest(".ai-mode-chip");

        if(!chip)
            return;

        aiMode = chip.dataset.mode;

        $("aiModeRow")
            .querySelectorAll(".ai-mode-chip")
            .forEach(el => el.classList.remove("active"));

        chip.classList.add("active");
    }
);

$("aiSendBtn")?.addEventListener(
    "click",
    () =>
    {
        /* while an answer is being written the button is a Stop button */
        if(aiBusy && aiAbort)
        {
            aiAbort.abort();
            return;
        }

        sendAiMessage();
    }
);

$("aiInput")?.addEventListener(
    "keydown",
    event =>
    {
        if(event.key === "Enter" && !event.shiftKey)
        {
            event.preventDefault();
            sendAiMessage();
        }
    }
);


/* =========================================================
   IN-APP COMPILER (JavaScript + Python)

   Runs entirely on-device so any programming question -- from
   the AI tutor's code blocks/coding challenges, or typed in
   directly -- can be tried immediately. JavaScript executes in
   a disposable Web Worker (so an infinite loop can be killed by
   terminating the worker); Python lazy-loads Pyodide from a CDN
   only the first time it's actually used.
========================================================= */

let aiPyodidePromise = null;
let aiCompilerBusy = false;

function openAiCompiler(language,code)
{
    const modal = $("aiCompilerModal");

    if(!modal)
        return;

    if(language === "javascript" || language === "python")
        $("aiCompilerLanguage").value = language;

    if(typeof code === "string")
        $("aiCompilerCode").value = code;

    $("aiCompilerOutput").textContent = "";

    modal.classList.add("show");
}

function aiCompilerSetOutput(text,isError)
{
    const out = $("aiCompilerOutput");

    if(!out)
        return;

    out.textContent = text || "(no output)";
    out.classList.toggle("ai-compiler-output-error",Boolean(isError));
}

function runJavaScriptSandboxed(code)
{
    return new Promise(resolve =>
    {
        const workerSource =
`
self.onmessage = function(e)
{
    const code = e.data;
    const logs = [];

    const push = (level,args) =>
    {
        logs.push(
            {
                level,
                text:args
                    .map(a =>
                    {
                        try { return typeof a === "string" ? a : JSON.stringify(a); }
                        catch { return String(a); }
                    })
                    .join(" ")
            }
        );
    };

    self.console =
        {
            log:(...a) => push("log",a),
            error:(...a) => push("error",a),
            warn:(...a) => push("warn",a),
            info:(...a) => push("info",a)
        };

    try
    {
        const result = (0,eval)(code);

        if(result !== undefined)
            push("log",[result]);

        self.postMessage({ ok:true, logs });
    }
    catch(error)
    {
        self.postMessage({ ok:false, logs, error:(error && error.message) || String(error) });
    }
};
`;

        let settled = false;
        const blob = new Blob([workerSource],{ type:"application/javascript" });
        const url = URL.createObjectURL(blob);
        const worker = new Worker(url);

        const finish = result =>
        {
            if(settled)
                return;

            settled = true;
            clearTimeout(timer);
            worker.terminate();
            URL.revokeObjectURL(url);
            resolve(result);
        };

        const timer = setTimeout(
            () => finish({ ok:false, logs:[], error:"Timed out after 5s (possible infinite loop)." }),
            5000
        );

        worker.onmessage = event => finish(event.data);

        worker.onerror = event =>
            finish({ ok:false, logs:[], error:event.message || "Worker error" });

        worker.postMessage(code);
    });
}

function ensurePyodideLoaded()
{
    if(aiPyodidePromise)
        return aiPyodidePromise;

    aiPyodidePromise = new Promise((resolve,reject) =>
    {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js";

        script.onload = async () =>
        {
            try
            {
                const pyodide = await window.loadPyodide();
                resolve(pyodide);
            }
            catch(error)
            {
                reject(error);
            }
        };

        script.onerror = () => reject(new Error("Could not load the Python runtime. Check your connection."));

        document.head.appendChild(script);
    });

    return aiPyodidePromise;
}

async function runPythonSandboxed(code)
{
    let pyodide;

    try
    {
        pyodide = await ensurePyodideLoaded();
    }
    catch(error)
    {
        return { ok:false, output:error.message || "Could not load the Python runtime." };
    }

    let captured = "";

    pyodide.setStdout({ batched:text => { captured += text + "\n"; } });
    pyodide.setStderr({ batched:text => { captured += text + "\n"; } });

    try
    {
        await pyodide.runPythonAsync(code);
        return { ok:true, output:captured };
    }
    catch(error)
    {
        return { ok:false, output:captured + (error.message || String(error)) };
    }
}

async function runAiCompilerCode()
{
    if(aiCompilerBusy)
        return;

    const language = $("aiCompilerLanguage")?.value || "javascript";
    const code = $("aiCompilerCode")?.value || "";
    const runBtn = $("aiCompilerRunBtn");

    if(!code.trim())
    {
        aiCompilerSetOutput("Write some code first.",true);
        return;
    }

    aiCompilerBusy = true;

    if(runBtn)
        runBtn.disabled = true;

    aiCompilerSetOutput(
        language === "python" ? "Running (loading Python runtime if needed)…" : "Running…"
    );

    try
    {
        if(language === "python")
        {
            const result = await runPythonSandboxed(code);
            aiCompilerSetOutput(result.output || (result.ok ? "(no output)" : "Error"),!result.ok);
        }
        else
        {
            const result = await runJavaScriptSandboxed(code);
            const logText = result.logs.map(l => l.text).join("\n");

            aiCompilerSetOutput(
                [logText,result.error ? `Error: ${result.error}` : ""].filter(Boolean).join("\n"),
                !result.ok
            );
        }
    }
    finally
    {
        aiCompilerBusy = false;

        if(runBtn)
            runBtn.disabled = false;
    }
}

$("aiCompilerBtn")?.addEventListener(
    "click",
    () => openAiCompiler()
);

$("closeAiCompilerModal")?.addEventListener(
    "click",
    () => $("aiCompilerModal").classList.remove("show")
);

$("aiCompilerRunBtn")?.addEventListener(
    "click",
    runAiCompilerCode
);


/* =========================================================
   INITIAL STARTUP
========================================================= */

(async function init()
{

  try
  {
    updateNotificationUI();

    registerServiceWorker();

    /* plan75 S1: library missing -> js/vn-boot-guard.js already shows the Reload card; do not touch the stored session */
    if(window.__vnNoSupabase)
        return;

    let restored =
        await restoreSession();

    if(restored === "pending")
        restored = await reconnectUntilReady();

    if(!restored)
    {
        $("authScreen")
            .classList.remove("hidden");

        $("app")
            .classList.add("hidden");
    }
    else if(
        browserNotificationsSupported() &&
        Notification.permission === "granted"
    )
    {
        (window.requestIdleCallback || (fn => setTimeout(fn,1500)))(
            () => subscribeToPushNotifications().catch(e => console.warn(e))
        );
    }
  }
  catch(e)
  {
    console.error("init failed:",e);

    /* plan75 S2: never leave a blank screen; a person with a stored session gets the reconnect card, not the login form */
    try
    {
        if(localStorage.getItem("vnmessenger_session"))
        {
            const r = await reconnectUntilReady();

            if(!r) { $("authScreen").classList.remove("hidden"); $("app").classList.add("hidden"); }
        }
        else { $("authScreen").classList.remove("hidden"); }
    }
    catch(_) {}
  }
})();
