/* VNmessenger v41 - notification reliability (client side only).
   Push delivery itself is the existing DB trigger -> send-push -> service worker pipeline; this layer makes sure the
   device is actually able to receive it: permission asked at a good moment, blocked state explained, subscription healed,
   storage marked persistent so the browser does not wipe the push registration, iOS home-screen requirement explained. */
(function () {
  'use strict';
  if (window.VN41N) return;
  var $ = function (id) { return document.getElementById(id); };
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var set = function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} };
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  var loggedIn = function () { try { return !!currentProfile; } catch (e) { return false; } };

  function state() {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) return ios && !standalone ? 'ios-install' : 'unsupported';
    if (ios && !standalone) return 'ios-install';
    return Notification.permission; /* granted | denied | default */
  }
  async function heal(force) {
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
    try { if (typeof ensurePushSubscriptionHealthy === 'function') await ensurePushSubscriptionHealthy(); } catch (e) {}
    try {
      var reg = await navigator.serviceWorker.ready;
      if (reg.periodicSync && Notification.permission === 'granted') await reg.periodicSync.register('vn-heal-push', { minInterval: 12 * 60 * 60 * 1000 });
      if (force && reg.active) reg.active.postMessage({ type: 'VN_HEAL' });
    } catch (e) {}
  }
  async function enable() {
    var st = state();
    if (st === 'granted') { await heal(true); return true; }
    if (st !== 'default') return false;
    var r = await Notification.requestPermission();
    if (r === 'granted') { await heal(true); try { document.dispatchEvent(new CustomEvent('vn41:notif', { detail: 'granted' })); } catch (e) {} return true; }
    return false;
  }

  var COPY = {
    'default': ['Turn on notifications', 'Get messages and calls even when the app is closed.', 'Turn on'],
    denied: ['Notifications are blocked', 'Allow them for this site in your browser or phone settings to get messages when the app is closed.', 'How'],
    'ios-install': ['Add to Home Screen for alerts', 'On iPhone, tap Share, then Add to Home Screen, and open VNmessenger from there to receive notifications.', 'Got it']
  };
  function banner() {
    var old = $('vn41NotifBar'); if (old) old.remove();
    if (!loggedIn()) return;
    var st = state(); var c = COPY[st]; if (!c) return;
    var key = 'vn41_notif_dismiss_' + st, t = Number(get(key) || 0);
    if (t && Date.now() - t < (st === 'default' ? 3 : 7) * 864e5) return;
    var page = $('chatsPage'); if (!page) return;
    var b = document.createElement('div'); b.id = 'vn41NotifBar'; b.className = 'vn41-notifbar'; b.setAttribute('role', 'status');
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg><div><b></b><span></span></div><button type="button" class="go"></button><button type="button" class="x" aria-label="Dismiss">×</button>';
    b.querySelector('b').textContent = c[0]; b.querySelector('span').textContent = c[1]; b.querySelector('.go').textContent = c[2];
    b.querySelector('.x').onclick = function () { set(key, String(Date.now())); b.remove(); };
    b.querySelector('.go').onclick = async function () {
      if (st === 'default') { var ok = await enable(); if (ok) { try { showToast('Notifications are on.', 'success'); } catch (e) {} b.remove(); } else banner(); }
      else if (st === 'denied') { try { showToast('Open your browser or phone settings, allow notifications for this site, then reopen the app.'); } catch (e) {} set(key, String(Date.now())); b.remove(); }
      else { set(key, String(Date.now())); b.remove(); }
    };
    var anchor = page.querySelector('.vn39-chips, #vn39Chips') || $('chatList'); if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(b, anchor);
  }
  function boot() {
    var n = 0, i = setInterval(function () { if (loggedIn() && $('chatsPage')) { clearInterval(i); banner(); heal(false); } else if (++n > 40) clearInterval(i); }, 750);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && loggedIn()) { heal(false); if (!$('vn41NotifBar')) banner(); } });
    window.addEventListener('online', function () { heal(false); });
    window.addEventListener('pageshow', function () { heal(false); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
  window.VN41N = { state: state, enable: enable, heal: heal, banner: banner };
})();
