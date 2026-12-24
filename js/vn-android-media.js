/* v145: background music on the Android app. While a song plays, a foreground "media playback" service keeps the app process alive and
   shows a "Music playing" notification, so the song keeps going with the screen off or the app in the background.
   Songs from the phone, Saavn and other direct-audio sources keep playing. YouTube-sourced songs (IFrame player) are restricted by
   YouTube itself and may pause when the app is hidden - there the foreground service keeps the app alive but cannot override YouTube. */
(function () {
  'use strict';
  var W = window, C = W.Capacitor, FS = C && C.Plugins && C.Plugins.ForegroundService;
  if (!C || !C.isNativePlatform || !C.isNativePlatform() || !FS) return;
  var on = false, stopT = 0, last = '';
  function info() { try { var c = W.VNMusic && VNMusic.cur(); return { title: (c && c.title) || 'Music', body: (c && c.artist) || 'VNmessenger' }; } catch (e) { return { title: 'Music', body: 'VNmessenger' }; } }
  function start() {
    clearTimeout(stopT); var i = info(), sig = i.title + '|' + i.body; if (on && sig === last) return; last = sig;
    var opts = { id: 7101, title: i.title, body: i.body, smallIcon: 'ic_stat_music', silent: true, buttons: [{ title: 'Previous', id: 11 }, { title: 'Pause / Play', id: 12 }, { title: 'Next', id: 13 }] };
    try { (on && FS.updateForegroundService ? FS.updateForegroundService(opts) : FS.startForegroundService(opts)).then(function () { on = true; }, function () {}); } catch (e) {}
  }
  function stop() { clearTimeout(stopT); stopT = setTimeout(function () { try { FS.stopForegroundService().then(function () { on = false; last = ''; }, function () {}); } catch (e) {} }, 120000); }   /* a pause shorter than 2 minutes keeps the service */
  function sync() { try { if (VNMusic.playing()) start(); else if (on) stop(); } catch (e) {} }
  function boot() { if (!W.VNMusic) return setTimeout(boot, 1500); ['state', 'track', 'meta'].forEach(function (n) { VNMusic.on(n, sync); }); sync(); }
  try { FS.addListener('buttonClicked', function (e) { var id = e && e.buttonId; try { if (id === 11) VNMusic.prev(); else if (id === 12) VNMusic.toggle(); else if (id === 13) VNMusic.next(); } catch (x) {} }); } catch (e) {}
  boot();
})();
