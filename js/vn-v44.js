/* VNmessenger v44: presence refresh, small reliability helpers. Local only. */
(function () {
  'use strict';
  if (window.VN44) return;
  var $ = function (id) { return document.getElementById(id); };

  /* ---- 1. online dots re-checked every 15 s without any network call ---- */
  function refreshDots() {
    if (document.hidden) return;
    try {
      if (typeof lastLoadedConversationItems === 'undefined' || typeof isActuallyOnline !== 'function') return;
      lastLoadedConversationItems.forEach(function (it) {
        if (!it || !it.conversation) return;
        var row = document.querySelector('#chatList [data-conversation="' + it.conversation.id + '"] .avatar'); if (!row) return;
        var dot = row.querySelector('.online-dot'), on = isActuallyOnline(it.other);
        if (on && !dot) { var d = document.createElement('span'); d.className = 'online-dot'; row.appendChild(d); }
        else if (!on && dot) dot.remove();
      });
      if (typeof refreshChatHeaderStatus === 'function') refreshChatHeaderStatus();
    } catch (e) { /* never block the app */ }
  }
  setInterval(refreshDots, 15000);

  /* ---- 2. say "online" again the moment the app is usable again ---- */
  var lastAssert = 0;
  function assert() {
    var now = Date.now(); if (now - lastAssert < 4000) return; lastAssert = now;
    try { if (typeof setOnline === 'function' && typeof currentProfile !== 'undefined' && currentProfile && document.visibilityState === 'visible' && navigator.onLine) setOnline(true); } catch (e) {}
    setTimeout(refreshDots, 1500);
  }
  window.addEventListener('online', assert);
  window.addEventListener('pageshow', assert);
  window.addEventListener('focus', assert);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) assert(); });

  /* The Chats-screen greeting and festival banner were removed in v45. */
  window.VN44 = { refreshDots: refreshDots };
})();
