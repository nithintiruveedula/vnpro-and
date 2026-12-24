/* VNmessenger v76 (plan75 4C-18) - Appearance > "Dark mode by time". Off | 19:00-07:00 | 21:00-06:00 | 22:00-07:00.
   The theme preference becomes "schedule" (resolved in app.js resolveTheme). No polling: ONE setTimeout to the next switch, recomputed when the app becomes visible. */
(function () {
  'use strict';
  const W = window; if (W.VNThemeSchedule) return;
  const OPTS = [['off', 'Off'], ['19-7', '7 pm to 7 am'], ['21-6', '9 pm to 6 am'], ['22-7', '10 pm to 7 am']];
  const KEY = 'vnm-dark-hours'; let t = 0;
  const pref = () => { try { return localStorage.getItem('vnm-theme') || ''; } catch (_) { return ''; } };
  function current() { try { return pref() === 'schedule' ? (localStorage.getItem(KEY) || '19-7') : 'off'; } catch (_) { return 'off'; } }
  function nextSwitchMs(hours, now) {
    const m = /^(\d{1,2})-(\d{1,2})$/.exec(hours || ''); if (!m) return 0;
    const d = new Date(now), cand = [+m[1], +m[2]].map(h => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.min(23, h), 0, 0, 0); if (x.getTime() <= now) x.setDate(x.getDate() + 1); return x.getTime(); });
    return Math.min.apply(null, cand) - now + 1000;
  }
  function arm() {
    clearTimeout(t); t = 0; if (current() === 'off') return;
    const ms = nextSwitchMs(localStorage.getItem(KEY) || '19-7', Date.now());
    if (ms > 0) t = setTimeout(() => { try { if (typeof applyTheme === 'function') applyTheme('schedule'); } catch (_) {} arm(); }, Math.min(ms, 2147483000));
  }
  function set(v) {
    try {
      if (v === 'off') { if (pref() === 'schedule') { if (typeof setThemePreference === 'function') setThemePreference('system'); } }
      else { localStorage.setItem(KEY, v); if (typeof setThemePreference === 'function') setThemePreference('schedule'); }
    } catch (_) { return false; }
    arm(); return true;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && current() !== 'off') { try { applyTheme('schedule'); } catch (_) {} arm(); } });
  function settings() {
    if (!W.VNSettings || !VNSettings.inject) return false;
    return VNSettings.inject('appearance', { heading: 'Dark mode by time', marker: 'themesched', keywords: 'dark night schedule automatic sunset theme time',
      rows: [VNSettings.select({ icon: 'theme', title: 'Dark mode by time', options: OPTS, get: current, set, keywords: 'dark night schedule automatic sunset' })] });
  }
  W.VNThemeSchedule = { set, current, nextSwitchMs, arm };
  if (W.VN && VN.when) VN.when(settings, function () {}, { max: 30000 }); else settings();
  arm();
})();
