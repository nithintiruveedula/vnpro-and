/* =========================================================
   VNmessenger v75 (plan75 F3 + F4) - safe mode and crash auto-recovery.
   Loads right after vn-perf.js, BEFORE app.js, so it sees start-up errors.
   Safe mode = only the critical scripts run (chat, tab bar); the lazy feature scripts (Settings extras, Music, Stories, Together, Jarvis...)
   are not loaded. It lasts for this tab only (sessionStorage), so closing the app returns to normal.
     ?safe=1   start in safe mode          ?safe=0   leave it
     3 uncaught errors within 10 s of start -> ONE reload in safe mode, with a banner that says why.
========================================================= */
(function () {
  'use strict';
  var W = window, WIN = 10000, LIMIT = 3, t0 = Date.now();
  function ss(k, v) {
    try {
      if (v === undefined) return W.sessionStorage.getItem(k);
      if (v === null) W.sessionStorage.removeItem(k); else W.sessionStorage.setItem(k, v);
    } catch (_) {}
    return null;
  }
  var q = ''; try { q = W.location.search || ''; } catch (_) {}
  if (/[?&]safe=0(&|$)/.test(q)) { ss('vn_safe', null); ss('vn_safe_why', null); ss('vn_safe_tried', null); ss('vn_err_burst', null); }
  else if (/[?&]safe=1(&|$)/.test(q)) { ss('vn_safe', '1'); if (!ss('vn_safe_why')) ss('vn_safe_why', 'asked'); }
  var safe = ss('vn_safe') === '1';
  var why = safe ? (ss('vn_safe_why') || 'asked') : '';
  W.__vnSafe = safe;

  function reload() { try { W.location.reload(); } catch (_) {} }
  function pathOnly() { try { return W.location.pathname + (W.location.hash || ''); } catch (_) { return '/'; } }

  /* F4: count uncaught errors during the first 10 s; the third one reloads once in safe mode */
  function onError() {
    if (safe) return false;
    var now = Date.now(); if (now - t0 > WIN) return false;
    var a = []; try { a = JSON.parse(ss('vn_err_burst') || '[]'); } catch (_) {}
    a = a.filter(function (t) { return now - t < WIN; }); a.push(now); ss('vn_err_burst', JSON.stringify(a));
    if (a.length >= LIMIT && ss('vn_safe_tried') !== '1') {
      ss('vn_safe_tried', '1'); ss('vn_safe', '1'); ss('vn_safe_why', 'crash');
      reload(); return true;
    }
    return false;
  }
  /* v113: only real script faults count; failed network requests reject promises all the time on a weak connection and used to
     trigger a pointless safe-mode reload. Cross-origin "Script error." lines carry no information. */
  var NETISH = /fetch|network|abort|timeout|timed out|failed to load|load failed|offline|cancel|ERR_|AuthRetryableFetch|Failed to send a request/i;
  W.addEventListener('error', function (e) {
    if (e && e.target && e.target !== W && e.target.tagName) return;
    if (e && (e.message === 'Script error.' || NETISH.test(String(e.message || '')))) return;
    onError();
  });
  W.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason, m = r && (r.message || r.name || r) || '';
    if (NETISH.test(String(m))) return;
    onError();
  });

  function banner() {
    if (!safe || document.getElementById('vnSafeBanner')) return;
    var d = document.createElement('div'); d.id = 'vnSafeBanner'; d.setAttribute('role', 'status');
    var t = document.createElement('span');
    t.textContent = why === 'crash' ? 'Started in safe mode: the app hit repeated errors, so extra features are off. Chats still work.' : 'Safe mode is on: extra features are off. Chats still work.';
    var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Leave safe mode';
    b.addEventListener('click', function () { api.leaveSafe(); });
    d.appendChild(t); d.appendChild(b); (document.body || document.documentElement).appendChild(d);
  }
  if (safe) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', banner, { once: true }); else banner(); }

  var api = W.VNRecover = {
    safe: safe, why: why,
    enterSafe: function () { ss('vn_safe', '1'); ss('vn_safe_why', 'asked'); try { W.location.assign(pathOnly().replace(/#.*$/, '') + '?safe=1'); } catch (_) { reload(); } },
    leaveSafe: function () { ss('vn_safe', null); ss('vn_safe_why', null); ss('vn_safe_tried', null); ss('vn_err_burst', null); try { W.location.assign(pathOnly().replace(/#.*$/, '')); } catch (_) { reload(); } },
    _onError: onError
  };
})();
