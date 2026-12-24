/* VN chat sync safety net (v130).
   Two jobs, both independent of the realtime socket and of the send queue, so a stalled socket or a stalled queue can no longer leave a chat looking dead:
   1. Stuck-send watchdog: a bubble that is still "sending" after 25 s is put into the persistent outbox (same client id, so a repeat is harmless) and the outbox is flushed. If the
      send queue itself is hung (an insert that never answered) it is reset. A bubble that is still unsent after 90 s while online turns red ("tap to retry") instead of
      showing a clock forever.
   2. Catch-up: while a chat is open and visible, the newest message id is checked every few seconds (one tiny indexed query; slows down when nothing happens). If the server has a
      message this screen does not, the chat is reloaded. This covers a websocket that is "connected" but silently dead (phone radio sleep, captive Wi-Fi, proxy). */
(function () {
  'use strict';
  var W = window, D = document;
  var WATCH_MS = 4000, STUCK_MS = 25000, HUNG_MS = 35000, GIVEUP_MS = 90000;
  var polling = false, quiet = 0, pollTimer = 0, lastPoll = 0, kicks = 0;

  function ready() {
    try { return typeof currentConversation !== 'undefined' && currentConversation && typeof currentProfile !== 'undefined' && currentProfile && typeof supabaseClient !== 'undefined' && Array.isArray(currentMessages); } catch (_) { return false; }
  }
  function visible() { return D.visibilityState === 'visible'; }
  function toast(t) { try { if (typeof showToast === 'function') showToast(t); } catch (_) {} }

  /* ---------- 1. stuck-send watchdog ---------- */
  var rescued = {};
  function sweep() {
    if (!ready()) return;
    var now = Date.now(), pend = [], i, m;
    for (i = 0; i < currentMessages.length; i++) { m = currentMessages[i]; if (m && m._pending && !m._failed && m._payload && m.created_at) pend.push(m); }
    if (!pend.length) return;
    var oldest = 0; pend.forEach(function (p) { oldest = Math.max(oldest, now - Date.parse(p.created_at)); });
    if (oldest < STUCK_MS) return;
    if (!navigator.onLine) return;                         /* offline: the outbox already holds them and flushes on "online" */
    if (oldest > HUNG_MS) { try { sendChain = Promise.resolve(); } catch (_) {} }   /* an insert that never answered must not block everything behind it */
    var jobs = pend.filter(function (p) { return now - Date.parse(p.created_at) >= STUCK_MS; }).map(function (p) {
      rescued[p.id] = (rescued[p.id] || 0) + 1;
      return Promise.resolve(typeof queueOutboxMessage === 'function' ? queueOutboxMessage(p._payload, p.id) : false).catch(function () {});
    });
    /* give-up is decided here, not after the flush: a flush that itself hangs must not keep the clock spinning. The message stays in the outbox and still goes out later. */
    var failedAny = false;
    pend.forEach(function (p) {
      if (now - Date.parse(p.created_at) > GIVEUP_MS) { try { markMessageFailed(p.id); failedAny = true; } catch (_) {} }
    });
    if (failedAny) toast('Some messages could not be sent yet. They stay queued; tap a red message to retry now.');
    Promise.all(jobs).then(function () { if (typeof flushOutboxFromPage === 'function') return flushOutboxFromPage(); }).catch(function () {});
  }

  /* ---------- 2. catch-up ---------- */
  function nextDelay() { return quiet > 12 ? 20000 : quiet > 5 ? 12000 : 6000; }
  function schedule() { clearTimeout(pollTimer); pollTimer = setTimeout(poll, nextDelay()); }
  async function poll(force) {
    clearTimeout(pollTimer);
    try {
      if (polling || !ready() || !visible() || !navigator.onLine) return;
      if (!force && Date.now() - lastPoll < 3000) return;
      polling = true; lastPoll = Date.now();
      var cid = currentConversation.id;
      var r = await supabaseClient.from('messages').select('id,created_at,sender_id').eq('conversation_id', cid).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (!r || r.error || !r.data) { quiet++; return; }
      if (!ready() || currentConversation.id !== cid) return;
      var known = currentMessages.some(function (x) { return x.id === r.data.id || (x._payload && x._payload.id === r.data.id); });
      if (known) { quiet++; return; }
      quiet = 0; kicks++;
      if (typeof loadMessages === 'function') await loadMessages();
      if (r.data.sender_id !== currentProfile.id) { try { if (typeof markMessagesRead === 'function') markMessagesRead(); } catch (_) {} }
    } catch (_) { /* never break the app for a background check */ }
    finally { polling = false; schedule(); }
  }
  function nudge() { quiet = 0; poll(true); }

  W.addEventListener('online', function () { setTimeout(function () { try { if (typeof flushOutboxFromPage === 'function') flushOutboxFromPage(); } catch (_) {} nudge(); }, 400); });
  D.addEventListener('visibilitychange', function () { if (visible()) { try { if (typeof flushOutboxFromPage === 'function') flushOutboxFromPage(); } catch (_) {} nudge(); } });
  W.addEventListener('focus', function () { nudge(); });
  D.addEventListener('vn:realtime', function (e) { if (e && e.detail && e.detail.up) nudge(); });
  (function tick() { setTimeout(function () { try { sweep(); } catch (_) {} tick(); }, WATCH_MS); })(); schedule();   /* chained timeout, not setInterval: keeps the startup timer budget */
  W.VNChatSync = { sweep: sweep, poll: function () { return poll(true); }, stats: function () { return { quiet: quiet, kicks: kicks, rescued: Object.keys(rescued).length }; } };
})();
