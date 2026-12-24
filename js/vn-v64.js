/* VNmessenger v64: glue for the new chat-list sort and the admin "defaults for new people".
   - Re-sorts the chat list when a sort setting changes.
   - Applies admin defaults (chat sort, music languages) once, only to people who have never changed their own settings. */
(function () {
  'use strict';
  var D = document;
  function rerender() {
    try { if (typeof lastLoadedConversationItems !== 'undefined' && Array.isArray(lastLoadedConversationItems) && typeof renderConversationList === 'function') { var l = D.getElementById('chatList'); if (l) delete l.dataset.vnSig; renderConversationList(lastLoadedConversationItems); } } catch (_) {}
  }
  VN.when(function () { return window.VNX && window.VNX.onChange; }, function () {
    window.VNX.onChange(function (k) { if (k === 'chatSort' || k === 'chatPinTop' || k === 'chatUnreadFirst') rerender(); });
  }, { max: 20000 });

  function applyDefaults() {
    try {
      var X = window.VNX, cfg = window.VN54 && VN54.cfg && VN54.cfg(), d = cfg && cfg.defaults;
      if (!X || !d || typeof d !== 'object' || localStorage.getItem('vn64_defaults')) return false;
      if (localStorage.getItem('vnm_prefs_v3')) { localStorage.setItem('vn64_defaults', 'skip'); return true; }   // existing person: leave their choices alone
      if (['pinned', 'recent', 'unread', 'name'].indexOf(d.chat_sort) >= 0) X.set('chatSort', d.chat_sort);
      var langs = Array.isArray(d.music_langs) ? d.music_langs : String(d.music_langs || '').split(',');
      langs = langs.map(function (x) { return String(x).trim(); }).filter(Boolean);
      if (langs.length) X.set('musicLangs', langs);
      localStorage.setItem('vn64_defaults', '1'); return true;
    } catch (_) { return true; }
  }
  VN.when(applyDefaults, function () {}, { max: 60000 });

  /* debug-only: long tasks and layout shifts go to the console when localStorage vn_debug = 1 */
  try {
    if (localStorage.getItem('vn_debug') === '1' && window.PerformanceObserver) {
      ['longtask', 'layout-shift'].forEach(function (t) { try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { console.info('[VN perf]', t, Math.round(e.duration || e.value * 1000) + (t === 'longtask' ? ' ms' : ' (shift x1000)')); }); }).observe({ type: t, buffered: true }); } catch (_) {} });
    }
  } catch (_) {}

  window.VN64 = { rerenderChats: rerender };
})();
