/* =========================================================
   VNmessenger v61
   1. STARTUP PAGE. (v110: "resume the last opened tab" was removed. The app opens on Chats, or on Music if chosen in Settings.)
   2. FASTER START / SMOOTHER UI. Light devices get an "eco" visual tier (no backdrop blur / heavy shadows,
      animations kept), hidden pages stop painting animations, and work that does not need to run while the app is
      in the background is skipped.
   Loaded as a normal deferred script after app.js; every step is guarded so a failure can never block the app.
========================================================= */
(function () {
  'use strict';
  if (window.__vn61) return; window.__vn61 = 1;

  var KEY = 'vn61_route';   /* the old "last screen" record: only ever deleted now */
  var root = document.documentElement;
  var $ = function (id) { return document.getElementById(id); };
  var ls = {
    get: function (k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (_) {} }
  };

  /* ---------- 1. startup page ----------
     The app no longer remembers the last opened tab or chat. It opens on Chats, or on Music when the person chose that in
     Settings > Appearance > "Open the app on". Notification taps, shortcuts and share-sheet launches decide their own screen. */
  ls.del(KEY);   /* clean up the record older versions saved */
  function launchedForSomethingElse() {
    var q = location.search || '';
    return /[?&](shortcut|share-target|conversation|chat|c|call|open|join|invite)=/i.test(q) || /[#&](chat|call|join)=/i.test(location.hash || '');
  }
  function start() {
    var sp = ''; try { sp = (window.VNX && VNX.get && VNX.get('startPage')) || ''; } catch (_) {}
    if (sp !== 'music' || launchedForSomethingElse()) return;
    VN.when(function () { return !!window.__vnLazyReady && !!$('vn43Music'); }, function () {
      var b = $('vn43Music'); if (b && !b.classList.contains('active')) b.click();
    }, { max: 20000 });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();

  /* ---------- 4. smoothness ---------- */
  /* Light phones: the app's own low-power tier (vn-lite: no backdrop blur, opaque panes, cheaper effects; transitions stay).
     vn-v4.js decides first from memory/cores/data-saver; this widens it to mid-range phones with <=4 cores or <=3 GB unless the
     person chose a mode (localStorage vn_lite = on | off). */
  (function eco() {
    var mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4, c = navigator.connection || {};
    var forced = ls.get('vn_lite');
    if (forced === 'on' || forced === 'off') return;
    if (mem <= 3 || cores <= 4 || c.saveData === true) root.classList.add('vn-lite', 'vn61-eco');
  })();

  /* A page nobody can see should not run animations or paint effects, and wakes up the moment it is shown again. */
  document.addEventListener('visibilitychange', function () { root.classList.toggle('vn61-bg', document.visibilityState === 'hidden'); });


  /* ---------- 5. group chats: who sent each message ---------- */
  (function groupNames() {
    var names = {}, loaded = {}, busy = {};
    function conv() { try { return typeof currentConversation !== 'undefined' ? currentConversation : null; } catch (_) { return null; } }
    function isGroup() { var c = conv(); return !!(c && c.type && c.type !== 'direct'); }
    function load(cid) {
      if (loaded[cid] || busy[cid]) return Promise.resolve();
      busy[cid] = 1;
      var sb = window.supabaseClient || (typeof supabaseClient !== 'undefined' ? supabaseClient : null);
      if (!sb) { busy[cid] = 0; return Promise.resolve(); }
      return sb.from('conversation_members').select('user_id').eq('conversation_id', cid).then(function (r) {
        var ids = ((r && r.data) || []).map(function (x) { return x.user_id; }); if (!ids.length) return;
        return sb.from('profiles').select('id,username,display_name').in('id', ids).then(function (p) {
          ((p && p.data) || []).forEach(function (u) { names[u.id] = u.display_name || u.username || 'Member'; });
          loaded[cid] = 1;
        });
      }).catch(function () {}).then(function () { busy[cid] = 0; });
    }
    function label(row) {
      if (row.__s61 || !row.classList.contains('theirs')) return;
      var id = row.dataset.messageId, m;
      try { m = currentMessages.find(function (x) { return String(x.id) === String(id); }); } catch (_) {}
      if (!m || !m.sender_id) return;
      var nm = names[m.sender_id]; if (!nm) return;
      var b = row.querySelector('.bubble'); if (!b || b.querySelector('.vn61-sender')) { row.__s61 = 1; return; }
      var d = document.createElement('div'); d.className = 'vn61-sender'; d.textContent = nm;
      b.insertBefore(d, b.firstChild); row.__s61 = 1;
    }
    function pass() {
      if (!isGroup()) return; var c = conv(), box = $('messages'); if (!box) return;
      load(c.id).then(function () { box.querySelectorAll('.message-row.theirs').forEach(label); });
    }
    var t = 0, mo;
    function arm() {
      var box = $('messages'); if (!box || !window.MutationObserver) return;
      mo = new MutationObserver(function () { clearTimeout(t); t = setTimeout(pass, 80); });
      mo.observe(box, { childList: true });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arm, { once: true }); else arm();
  })();

  /* ---------- 6. Music language follows the device until the person picks one ---------- */
  (function langDefault() {
    if (ls.get('vn_music_lang')) return;
    var m = { te: 'Telugu', hi: 'Hindi', ta: 'Tamil', kn: 'Kannada', ml: 'Malayalam', en: 'English', pa: 'Punjabi', bn: 'Bengali', mr: 'Marathi' };
    var l = String((navigator.languages && navigator.languages[0]) || navigator.language || '').slice(0, 2).toLowerCase();
    if (m[l]) ls.set('vn_music_lang', m[l]);
  })();

  window.VN61 = { lite: function (v) { if (v === 'on' || v === 'off') ls.set('vn_lite', v); else ls.del('vn_lite'); location.reload(); } };
})();
