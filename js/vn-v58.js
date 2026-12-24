/* VNmessenger v58 - search inside a chat.
   Chat menu (⋮) -> "Search in chat": filters the open conversation, highlights every match and jumps between them. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var hits = [], idx = -1, timer = 0;

  function rows() { return Array.prototype.slice.call(document.querySelectorAll('#messages .message-row')); }
  function clear() {
    rows().forEach(function (r) { r.classList.remove('vn58-hit', 'vn58-cur'); });
    hits = []; idx = -1;
  }
  function textOf(r) { var b = r.querySelector('.bubble') || r; return (b.textContent || '').toLowerCase(); }
  function show(i) {
    if (!hits.length) return;
    idx = (i + hits.length) % hits.length;
    hits.forEach(function (r) { r.classList.remove('vn58-cur'); });
    var r = hits[idx]; r.classList.add('vn58-cur');
    try { r.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { r.scrollIntoView(); }
    count();
  }
  function count() {
    var c = $('vn58Count'); if (!c) return;
    var q = ($('vn58Input').value || '').trim();
    c.textContent = !q ? '' : hits.length ? (idx + 1) + ' / ' + hits.length : 'No matches';
  }
  function run() {
    var q = ($('vn58Input').value || '').trim().toLowerCase();
    clear();
    if (q) {
      hits = rows().filter(function (r) { return textOf(r).indexOf(q) >= 0; });
      hits.forEach(function (r) { r.classList.add('vn58-hit'); });
      if (hits.length) show(hits.length - 1);   /* newest match first */
    }
    count();
  }
  function open() {
    var cv = $('chatView'); if (!cv) return;
    var bar = $('vn58Bar');
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'vn58Bar'; bar.className = 'vn58-bar'; bar.setAttribute('role', 'search');
      bar.innerHTML = '<input id="vn58Input" type="search" inputmode="search" enterkeyhint="search" placeholder="Search in this chat" aria-label="Search in this chat" autocomplete="off">' +
        '<span id="vn58Count" class="vn58-count" aria-live="polite"></span>' +
        '<button type="button" id="vn58Prev" aria-label="Previous match">▲</button><button type="button" id="vn58Next" aria-label="Next match">▼</button>' +
        '<button type="button" id="vn58Close" aria-label="Close search">✕</button>';
      var head = cv.querySelector('.chat-header');
      head ? head.after(bar) : cv.prepend(bar);
      $('vn58Input').addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 150); });
      $('vn58Input').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); show(idx + (e.shiftKey ? -1 : 1)); } else if (e.key === 'Escape') close(); });
      $('vn58Prev').onclick = function () { show(idx - 1); };
      $('vn58Next').onclick = function () { show(idx + 1); };
      $('vn58Close').onclick = close;
    }
    bar.hidden = false; $('vn58Input').value = ''; count();
    setTimeout(function () { $('vn58Input').focus(); }, 30);
  }
  function close() { var b = $('vn58Bar'); if (b) b.hidden = true; clear(); }

  function addMenuItem() {
    var dd = $('chatDropdown'); if (!dd || $('vn58Search')) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'vn58Search';
    b.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg> Search in chat';
    b.addEventListener('click', function () { dd.classList.remove('show'); open(); });
    dd.insertBefore(b, dd.firstChild);
  }
  function watch() {
    var cv = $('chatView'); if (!cv) return;
    new MutationObserver(function () { if (!cv.classList.contains('show')) close(); }).observe(cv, { attributes: true, attributeFilter: ['class'] });
  }
  document.addEventListener('keydown', function (e) {
    var cv = $('chatView'); if (!cv || !cv.classList.contains('show')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); open(); }
  });
  function boot() { addMenuItem(); watch(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
