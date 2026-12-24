/* vn-presence137.js — live presence over Supabase Realtime Presence (v147: single, self-healing owner of the "vn-presence" channel).
   The DB columns (is_online/last_seen) can lie for minutes after a tab is killed ("ghost online"). A Realtime Presence channel
   drops a user the moment their socket closes, so once the channel is synced and has SEEN a person, "absent" means offline.
   Before sync / when realtime fails, the heartbeat columns are the fallback.

   v147 fixes:
   - vn-v51.js used to open a SECOND channel on the same topic; two channels on one topic fight each other (flapping dots).
     vn-v51 now only listens to this module.
   - rebuilds the channel with back-off after CLOSED / CHANNEL_ERROR / TIMED_OUT (it used to stay on the slow fallback for good)
   - re-announces itself every 25 s, so a dropped "track" can never leave you invisible
   - leaves the channel 20 s after the app goes to the background (same moment the database flag says offline) and rejoins on return
   - repaints the chat header, chat list and People dots the moment someone joins or leaves (nothing listened before) */
(function () {
  "use strict";
  if (window.VNPresence && window.VNPresence.__v147) return;
  var ch = null, joined = false, synced = false, ids = {}, seenIds = {}, me = null, tries = 0, listeners = [];
  var rejoinT = 0, rejoinN = 0, hideT = 0, notifyT = 0, beatT = 0, lastSync = 0;

  function sb() { try { return typeof supabaseClient !== "undefined" ? supabaseClient : window.supabaseClient; } catch (e) { return window.supabaseClient; } }
  function prof() { try { return typeof currentProfile !== "undefined" ? currentProfile : null; } catch (e) { return null; } }

  function readState() {
    var st, n = {};
    try { st = ch.presenceState(); } catch (e) { return false; }
    Object.keys(st || {}).forEach(function (k) {
      n[k] = 1; seenIds[k] = 1;
      (st[k] || []).forEach(function (m) { if (m && m.uid) { n[m.uid] = 1; seenIds[m.uid] = 1; } });
    });
    ids = n;
    return true;
  }

  function repaintUI() {
    /* when vn-v51 is loaded it repaints from our onChange; this is the fallback for safe mode */
    if (window.VN51) return;
    try { if (typeof refreshChatHeaderStatus === "function") refreshChatHeaderStatus(); } catch (e) {}
    try { if (typeof lastLoadedConversationItems !== "undefined" && Array.isArray(lastLoadedConversationItems) && typeof renderConversationList === "function") renderConversationList(lastLoadedConversationItems); } catch (e) {}
  }

  function paint() {
    try {
      document.querySelectorAll("[data-presence-uid]").forEach(function (el) {
        el.setAttribute("data-live", ids[el.getAttribute("data-presence-uid")] ? "on" : "off");
      });
    } catch (e) {}
  }

  function notify() {
    clearTimeout(notifyT);
    notifyT = setTimeout(function () {
      paint();
      listeners.forEach(function (f) { try { f(ids); } catch (e) {} });
      repaintUI();
      try { document.dispatchEvent(new CustomEvent("vn:presence", { detail: { synced: synced } })); } catch (e) {}
    }, 100);
  }

  function track() {
    if (!ch || !joined || !me) return;
    try { ch.track({ uid: me, at: Date.now(), vis: document.hidden ? 0 : 1 }); } catch (e) {}
  }

  function teardown() {
    var c = sb();
    try { if (ch && c && c.removeChannel) c.removeChannel(ch); } catch (e) {}
    ch = null; joined = false;
  }

  function scheduleRejoin() {
    clearTimeout(rejoinT);
    if (document.hidden) return;
    rejoinT = setTimeout(function () {
      if (joined || document.hidden) { rejoinN = 0; return; }
      rejoinN++;
      teardown();
      start();
      if (rejoinN < 8) scheduleRejoin();      /* 2, 4, 8, 16, 30, 30 ... seconds */
    }, Math.min(30000, 2000 * Math.pow(2, rejoinN)));
  }

  function start() {
    var p = prof(), c = sb();
    if (!p || !p.id || !c || typeof c.channel !== "function") {
      if (tries++ < 60) setTimeout(start, 1500);
      return;
    }
    if (ch) return;
    me = p.id;
    try {
      ch = c.channel("vn-presence", { config: { presence: { key: me } } });
      ch.on("presence", { event: "sync" }, function () { if (readState()) { synced = true; lastSync = Date.now(); notify(); } })
        .on("presence", { event: "join" }, function (e) { if (e && e.key) { ids[e.key] = 1; seenIds[e.key] = 1; } notify(); })
        .on("presence", { event: "leave" }, function (e) { if (e && e.key) delete ids[e.key]; notify(); })
        .subscribe(function (status) {
          if (status === "SUBSCRIBED") { joined = true; rejoinN = 0; track(); }
          else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            joined = false; synced = false; notify(); scheduleRejoin();
          }
        });
    } catch (e) { ch = null; if (tries++ < 60) setTimeout(start, 3000); }
  }

  /* app went to the background: leave after 20 s (matches the database "offline" write); coming back: rejoin at once */
  document.addEventListener("visibilitychange", function () {
    clearTimeout(hideT);
    if (document.hidden) {
      hideT = setTimeout(function () { try { if (ch && joined) ch.untrack(); } catch (e) {} }, 20000);
    } else {
      rejoinN = 0;
      if (!ch) start(); else if (!joined) { scheduleRejoin(); } else track();
    }
  });
  window.addEventListener("online", function () { rejoinN = 0; if (ch && !joined) scheduleRejoin(); setTimeout(track, 500); });
  window.addEventListener("offline", function () { synced = false; notify(); });
  window.addEventListener("pagehide", function () { try { if (ch) ch.untrack(); } catch (e) {} });

  /* self-heal heartbeat: re-announce, and notice a channel that has gone silent */
  (function beat() {
    beatT = setTimeout(function () {
      if (!document.hidden && prof()) {
        if (!ch) start();
        else if (joined) track();
        else if (!rejoinT) scheduleRejoin();
      }
      beat();
    }, 25000);
  })();

  window.VNPresence = {
    __v147: true,
    synced: function () { return synced; },
    has: function (id) { return !!ids[id]; },
    /* true once this person has appeared in the live channel at least once since this page opened */
    seen: function (id) { return !!seenIds[id]; },
    list: function () { return Object.keys(ids); },
    onChange: function (f) { if (typeof f === "function") listeners.push(f); },
    state: function () { return { joined: joined, synced: synced, online: Object.keys(ids).length, lastSync: lastSync }; },
    start: start
  };
  setTimeout(start, 1200);
})();
