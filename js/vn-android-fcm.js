/* Android app only: registers this phone for native push (FCM), opens the right chat/call when a notification is tapped,
   and checks the phone settings needed for calls to ring reliably. Does nothing in a normal browser. */
(function () {
  'use strict';
  var W = window, P = W.Capacitor && W.Capacitor.Plugins && W.Capacitor.Plugins.VNFcm;
  if (!P) return;
  var LS = 'vn_fcm_last';
  function sb() { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : W.supabaseClient || null; } catch (e) { return null; } }
  function me() { try { return typeof currentProfile !== 'undefined' ? currentProfile : W.currentProfile || null; } catch (e) { return null; } }
  function sget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function sset(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  /* --- register the FCM token for the signed-in user (retries a few times while the app signs in) --- */
  var tries = 0, busy = false;
  function register() {
    if (busy) return; var c = sb(), u = me();
    if (!c || !u || !u.id) { if (tries++ < 40) setTimeout(register, 3000); return; }
    busy = true;
    P.getToken().then(function (t) {
      var key = u.id + ':' + t.token;
      if (sget(LS) === key) { busy = false; setup(); return; }
      return c.rpc('vn_register_fcm_token', { p_token: t.token, p_label: t.device || 'Android' }).then(function (r) {
        busy = false;
        if (r && r.error) { if (tries++ < 10) setTimeout(register, 15000); return; }
        sset(LS, key); setup();
      });
    }).catch(function () { busy = false; if (tries++ < 10) setTimeout(register, 15000); });
  }

  /* --- a tapped notification: open /?c=<chat> or /?call=<id>[&decline=1] --- */
  function launch() {
    P.getLaunch().then(function (r) {
      var u = r && r.url; if (!u) return;
      try { var cur = location.pathname + location.search; if (cur === u) return; location.href = u; } catch (e) {}
    }).catch(function () {});
  }
  W.addEventListener('vnlaunch', launch);
  W.addEventListener('vnfcm-token-refresh', function () {
    tries = 0;
    register();
  });

  /* --- one-time help card for the settings Android needs for ringing calls --- */
  var setupBusy = false;
  function setup() {
    if (sget('vn_fcm_setup_done') === '1' || setupBusy) return;
    setupBusy = true;
    P.status().then(function (s) {
      var existing = document.getElementById('vnFcmCard');
      if (s.notifications && s.messageChannel !== false && s.callChannel !== false &&
          s.fullScreen && s.battery && !s.backgroundRestricted) {
        if (existing) existing.remove();
        sset('vn_fcm_setup_done', '1');
        setupBusy = false;
        return;
      }
      if (existing) existing.remove();
      var d = document.createElement('div'); d.id = 'vnFcmCard';
      d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:8990;background:#1c1c1e;color:#fff;border-radius:14px;padding:14px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5)';
      d.innerHTML = '<b>Make calls ring reliably</b><div style="margin:6px 0 10px;opacity:.85">Allow these on your phone so calls ring on the lock screen even when the app is closed.</div>';
      function btn(label, fn) { var b = document.createElement('button'); b.textContent = label; b.style.cssText = 'margin:0 8px 8px 0;padding:8px 12px;border:0;border-radius:10px;background:#0a84ff;color:#fff;font:inherit'; b.onclick = fn; d.appendChild(b); }
      if (!s.notifications) {
        btn('Allow notifications', function () { P.requestNotifications().then(setup).catch(function () {}); });
      } else if (s.messageChannel === false || s.callChannel === false) {
        btn('Notification settings', function () {
          if (P.openNotificationSettings) P.openNotificationSettings();
          else P.requestNotifications();
        });
      }
      if (!s.fullScreen) btn('Allow full-screen calls', function () { P.openFullScreenSettings(); });
      if (!s.battery) btn('Allow unrestricted battery', function () { P.requestBattery(); });
      if (!s.battery || s.backgroundRestricted) {
        btn('Battery settings', function () {
          if (P.openBatterySettings) P.openBatterySettings();
          else P.requestBattery();
        });
      }
      btn('Done', function () { sset('vn_fcm_setup_done', '1'); d.remove(); });
      document.body.appendChild(d);
      setupBusy = false;
    }).catch(function () { setupBusy = false; });
  }


  /* --- signing out: drop this phone's token first so the next person on this phone (or nobody) gets the pushes --- */
  var hookSignOut = function () {
    var c = sb(); if (!c || !c.auth || c.auth.__vnFcm) { if (!c && hookSignOut.n++ < 20) setTimeout(hookSignOut, 2000); return; }
    var orig = c.auth.signOut; if (typeof orig !== 'function') return; c.auth.__vnFcm = true;
    c.auth.signOut = function () {
      var self = this, args = arguments, last = sget(LS), tok = last && last.indexOf(':') > 0 ? last.slice(last.indexOf(':') + 1) : '';
      var done = function () { try { localStorage.removeItem(LS); } catch (e) {} return orig.apply(self, args); };
      if (!tok) return done();
      return Promise.race([c.rpc('vn_unregister_fcm_token', { p_token: tok }), new Promise(function (r) { setTimeout(r, 2500); })]).then(done, done);
    };
  };
  hookSignOut.n = 0; hookSignOut();
  function onResume() {
    if (document.hidden) return;
    tries = 0;
    launch();
    setup();
    register();
  }
  document.addEventListener('visibilitychange', onResume);
  W.addEventListener('pageshow', onResume);
  W.addEventListener('focus', onResume);
  register(); launch();
  W.vnAndroidPushSetup = function () { sset('vn_fcm_setup_done', '0'); setup(); };   /* call from the console / a settings row to show the card again */
})();
