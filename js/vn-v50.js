/* VNmessenger v50 — runtime helpers: People grouping/count, settings reliability, theme colour sync. */
(function () {
  'use strict';
  if (window.VN50) return;
  var root = document.documentElement;
  var $ = function (id) { return document.getElementById(id); };

  /* --- People: A–Z sections + count in the subtitle -------------------------------------------- */
  var list = null, mo = null, busy = false;
  function groupContacts() {
    if (!list || busy) return;
    busy = true;
    try {
      if (mo) mo.disconnect();
      var items = Array.prototype.filter.call(list.children, function (n) { return n.classList && n.classList.contains('vn50-contact'); });
      Array.prototype.forEach.call(list.querySelectorAll('.vn50-sec'), function (n) { n.remove(); });
      var sub = document.querySelector('#peoplePage .page-subtitle');
      if (sub) {
        var on = items.filter(function (n) { return n.querySelector('.vn50-av.is-online'); }).length;
        sub.innerHTML = items.length
          ? '<b>' + items.length + '</b> contact' + (items.length === 1 ? '' : 's') + (on ? ' · <b>' + on + '</b> online' : '') + ' · VNHub'
          : 'Contacts and VNHub';
      }
      if (items.length > 1) {
        items.sort(function (a, b) { return (a.dataset.name || '').localeCompare(b.dataset.name || ''); });
        var frag = document.createDocumentFragment(), last = '';
        items.forEach(function (it) {
          var ch = (it.dataset.name || '#').charAt(0).toUpperCase();
          if (!/[A-Z]/.test(ch)) ch = '#';
          if (ch !== last && items.length > 5) { var h = document.createElement('div'); h.className = 'vn50-sec'; h.textContent = ch; frag.appendChild(h); last = ch; }
          frag.appendChild(it);
        });
        list.appendChild(frag);
      }
    } catch (_) {}
    busy = false;
    watch();
  }
  function watch() { if (list && mo) mo.observe(list, { childList: true }); }
  function initPeople() {
    list = $('contactList'); if (!list) return;
    mo = new MutationObserver(function () { groupContacts(); });
    watch(); groupContacts();
  }

  /* --- Accent / theme: keep theme-color meta and any glass attributes in step with Settings ---- */
  function syncMeta() {
    try { if (typeof window.updateThemeColorMeta === 'function') window.updateThemeColorMeta(); } catch (_) {}
  }
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest && e.target.closest('.vns-chip,[data-theme-option],[data-glass-base],[data-glass-frost]');
    if (t) setTimeout(syncMeta, 60);
  }, true);

  /* --- Greeting heading stays correct if the screen is left open across a time slot ------------ */
  function refreshHomeGreeting() {
    var w = document.querySelector('#aiPage .vn42-home'); if (!w) return;
    var C = window.VNJarvisCore; if (!C || !C.homeGreeting) return;
    var prof = null; try { prof = JSON.parse(localStorage.getItem('vnmessenger_profile_cache') || 'null'); } catch (_) {}
    var g = C.homeGreeting(C.firstName ? C.firstName(prof) : '');
    if (w.dataset.slot === g.slot) return;
    var h = w.querySelector('.vn50-hello'), s = w.querySelector('.vn50-sub'), e = w.querySelector('.vn50-emoji');
    if (h) h.textContent = g.hello; if (s) s.textContent = g.headline; if (e) e.textContent = g.emoji; w.dataset.slot = g.slot;
  }
  setInterval(refreshHomeGreeting, 60000);

  function start() { initPeople(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
  window.VN50 = { version: 50, groupContacts: groupContacts, refreshHomeGreeting: refreshHomeGreeting };
})();
