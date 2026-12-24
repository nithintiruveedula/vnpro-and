/* VNmessenger v63: one install pop-in (bottom sheet) and one source of truth for install state.
   Per-device state lives in localStorage (try/catch). Never shown on the login screen, while typing or in a call. */
(function () {
  'use strict';
  if (window.VNInstall) return;
  var KEY = 'vn63_install', DAY = 86400000, W = window, D = document;
  var store = {
    get: function () { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; } },
    set: function (o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (_) {} }
  };
  var ua = function () { return navigator.userAgent || ''; };
  var isIOS = function () { return /iphone|ipad|ipod/i.test(ua()) || (/macintosh/i.test(ua()) && navigator.maxTouchPoints > 1); };
  var inApp = function () { return /FBAN|FBAV|Instagram|WhatsApp|Telegram|Line\/|; wv\)|MicroMessenger|Snapchat|TikTok/i.test(ua()); };
  var standalone = function () { try { return (W.matchMedia && W.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; } catch (_) { return false; } };

  function state() {
    if (standalone() || store.get().installed) return 'installed';
    if (inApp()) return 'in-app-browser';
    if (W.__vnInstallEvt) return 'promptable';
    if (isIOS()) return 'ios';
    if (!('serviceWorker' in navigator)) return 'unsupported';
    return 'manual';
  }

  /* Pure rule: may the pop-in show now? ctx = {signedIn, busy, visits, usedMs} */
  function due(st, now, ctx) {
    if (!ctx.signedIn || ctx.busy) return false;
    if (st.installed || st.never) return false;
    if (st.snooze && now < st.snooze) return false;
    return (ctx.visits >= 2) || (ctx.usedMs >= 30000);
  }

  var busy = function () {
    var a = D.activeElement;
    if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return true;
    return !!D.querySelector('#callScreen,.call-screen,[id*="callOverlay"],[class*="call-overlay"]');
  };
  var signedIn = function () { try { return typeof currentUser !== 'undefined' && !!currentUser; } catch (_) { return false; } };

  function syncApp() {
    try {
      if (W.__vnInstallEvt && typeof deferredInstallPrompt !== 'undefined' && !deferredInstallPrompt) deferredInstallPrompt = W.__vnInstallEvt;
      if (typeof refreshInstallBtn === 'function') refreshInstallBtn();
    } catch (_) {}
  }

  var sheet = null, lastFocus = null;
  function close() { if (!sheet) return; sheet.remove(); sheet = null; try { lastFocus && lastFocus.focus(); } catch (_) {} D.removeEventListener('keydown', onKey, true); }
  function onKey(e) {
    if (!sheet) return;
    if (e.key === 'Escape') { later(7); return; }
    if (e.key !== 'Tab') return;
    var f = sheet.querySelectorAll('button'); if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && D.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && D.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function later(days) { var s = store.get(); s.snooze = Date.now() + days * DAY; store.set(s); close(); }
  function never() { var s = store.get(); s.never = Date.now(); s.snooze = Date.now() + 90 * DAY; store.set(s); close(); }

  function steps(kind) {
    if (kind === 'ios') return 'Tap the Share icon, then “Add to Home Screen”.';
    if (kind === 'in-app-browser') return 'Open this page in your browser (Chrome or Safari) to install it.';
    return 'Open your browser menu and choose “Install app” or “Add to Home Screen”.';
  }

  function open(force) {
    if (sheet) return;
    var kind = state(); if (kind === 'installed' || kind === 'unsupported') return;
    lastFocus = D.activeElement;
    sheet = D.createElement('div'); sheet.id = 'vn63Install'; sheet.className = 'vn63-sheet';
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'vn63InT');
    var primary = kind === 'promptable' ? 'Install' : (kind === 'in-app-browser' ? 'Copy link' : 'Got it');
    sheet.innerHTML = '<div class="vn63-card"><h2 id="vn63InT">Install VNmessenger</h2>' +
      '<ul><li>Opens faster</li><li>Works offline</li><li>More reliable notifications</li></ul>' +
      (kind === 'promptable' ? '' : '<p class="vn63-steps">' + steps(kind) + '</p>') +
      '<div class="vn63-row"><button type="button" data-k="go" class="vn63-primary">' + primary + '</button><button type="button" data-k="later">Not now</button></div>' +
      '<button type="button" data-k="never" class="vn63-link">Don’t ask again</button></div>';
    sheet.onclick = function (e) {
      var k = e.target && e.target.getAttribute && e.target.getAttribute('data-k'); if (!k) return;
      if (k === 'later') return later(7);
      if (k === 'never') return never();
      if (k === 'go') {
        if (kind === 'promptable' && W.__vnInstallEvt) {
          var ev = W.__vnInstallEvt; W.__vnInstallEvt = null;
          try { ev.prompt(); (ev.userChoice || Promise.resolve({})).then(function (c) { if (c && c.outcome === 'dismissed') { var s = store.get(); s.snooze = Date.now() + 7 * DAY; store.set(s); } }); } catch (_) {}
          close();
        } else if (kind === 'in-app-browser') {
          try { navigator.clipboard.writeText(location.origin + '/'); } catch (_) {}
          close();
        } else later(7);
      }
    };
    D.body.appendChild(sheet); D.addEventListener('keydown', onKey, true);
    try { sheet.querySelector('.vn63-primary').focus(); } catch (_) {}
  }

  function afterInstall() {
    var s = store.get(); s.installed = true; store.set(s); close();
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (_) {}
  }

  W.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); W.__vnInstallEvt = e; syncApp(); });
  W.addEventListener('appinstalled', afterInstall);
  if (standalone()) { try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (_) {} }

  /* visit counting (once per tab session) and the timed check */
  var t0 = Date.now();
  try { if (!sessionStorage.getItem('vn63_visit')) { sessionStorage.setItem('vn63_visit', '1'); var s0 = store.get(); s0.visits = (s0.visits || 0) + 1; store.set(s0); } } catch (_) {}
  setInterval(function () {
    syncApp();
    if (sheet || state() === 'installed') return;
    if (due(store.get(), Date.now(), { signedIn: signedIn(), busy: busy(), visits: store.get().visits || 0, usedMs: Date.now() - t0 })) open();
  }, 5000);

  W.VNInstall = { state: state, open: open, _due: due, _store: store };
})();
