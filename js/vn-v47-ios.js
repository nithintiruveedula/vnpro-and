/* VNmessenger v47: iOS redesign helpers. Moves/relabels existing buttons and decorates markup only;
   no backend, auth, database or app.js changes. */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('vn47');
  function q(s, r) { return (r || document).querySelector(s); }
  function qa(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function raf(fn) { return window.requestAnimationFrame ? requestAnimationFrame(fn) : setTimeout(fn, 16); }

  /* ---- 1. theme-color follows the resolved look (also when System follows the phone) ---- */
  function themeColor() {
    var g = root.getAttribute('data-glass'), t = root.getAttribute('data-theme');
    var c = g === 'dark' ? '#070a1f' : g === 'light' ? '#e8f1fb' : t === 'dark' ? '#000000' : '#f2f2f7';
    var m = q('meta[name="theme-color"]');
    if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); }
    if (m.getAttribute('content') !== c) m.setAttribute('content', c);
  }
  new MutationObserver(themeColor).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-glass'] });
  themeColor();

  /* ---- 2. large title collapses on scroll ---- */
  var ticking = false;
  document.addEventListener('scroll', function (e) {
    var t = e.target; if (!t || !t.classList || !t.classList.contains('tab-page') || ticking) return;
    ticking = true;
    raf(function () {
      ticking = false;
      var h = q('.page-header', t); if (h) h.classList.toggle('vn47-scrolled', t.scrollTop > 24);
    });
  }, { passive: true, capture: true });

  /* ---- 3. tab bar = Chats, People, AI, Settings; VN Hub moves to the top of Chats ---- */
  function arrangeNav() {
    var nav = q('.bottom-nav'); if (!nav) return false;
    var chats = q('.nav-item[data-tab="chatsPage"]', nav), people = q('.nav-item[data-tab="peoplePage"]', nav),
        music = document.getElementById('vn43Music'), ai = q('.nav-item[data-tab="aiPage"]', nav), settings = q('.nav-item[data-tab="profilePage"]', nav);
    if (!chats || !people || !settings) return false;
    var lbl = q('.nav-label', people); if (lbl && lbl.textContent !== 'People') lbl.textContent = 'People';
    people.setAttribute('aria-label', 'People');
    if (ai) ai.style.display = '';
    var want = [chats, people, music, ai, settings].filter(Boolean), cur = qa('.nav-item', nav), same = cur.length === want.length;
    for (var i = 0; same && i < want.length; i++) if (cur[i] !== want[i]) same = false;
    if (!same) want.forEach(function (b) { nav.appendChild(b); });
    nav.style.setProperty('--n', '5');
    /* The music screen is a separate full-screen layer. Keep the main tabs above it so
       Music has the same persistent navigation as every other screen. */
    qa('.nav-item', nav).forEach(function (button) {
      if (button === music || button.dataset.vn47DismissMusic === '1') return;
      button.dataset.vn47DismissMusic = '1';
      button.addEventListener('click', function () {
        var player = document.getElementById('vnmApp');
        if (player && !player.hidden && window.VNMusicUI && typeof window.VNMusicUI.close === 'function') {
          window.VNMusicUI.close();
        }
      });
    });
    return true;
  }

  function moveHub() {
    var plus = document.getElementById('vn40Plus'), chatsBtn = q('.nav-item[data-tab="chatsPage"]'), page = document.getElementById('chatsPage');
    if (!chatsBtn || !page) return false;
    var prevTab = q('.bottom-nav .nav-item.active[data-tab]');   // v62: remember the screen we were on (a shortcut/resume may have chosen it)
    if (!q('.vn43-hub')) { if (window.VN40 && VN40.buildHub) VN40.buildHub(); else if (plus) plus.click(); }   // builds #hubPage with the 6 working cells (v58: the Hub tab button no longer exists)
    var hub = q('.vn43-hub'); if (!hub) return false;
    (prevTab && prevTab.dataset.tab !== 'hubPage' ? prevTab : chatsBtn).click();   // v62: back to where we were (was: always Chats, which undid shortcut launches)
    hub.classList.add('vn47-hub');
    var pop = document.createElement('div'); pop.id = 'vn47HubPop'; pop.className = 'vn47-hubpop'; pop.hidden = true;
    var lab = document.createElement('div'); lab.id = 'vn47HubLabel'; lab.className = 'vn47-hub-label'; lab.textContent = 'Quick actions';
    pop.setAttribute('role', 'group'); pop.setAttribute('aria-labelledby', lab.id);
    pop.appendChild(lab); pop.appendChild(hub); page.appendChild(pop);
    var btn = document.getElementById('vn47HubBtn');
    if (btn) { btn.setAttribute('aria-controls', 'vn47HubPop'); btn.setAttribute('aria-expanded', 'false'); }
    function closePop() { pop.hidden = true; if (btn) { btn.classList.remove('on'); btn.setAttribute('aria-expanded', 'false'); } }
    if (btn) btn.addEventListener('click', function (e) { e.stopPropagation(); pop.hidden = !pop.hidden; btn.classList.toggle('on', !pop.hidden); btn.setAttribute('aria-expanded', String(!pop.hidden)); });
    hub.addEventListener('click', function () { setTimeout(closePop, 0); });
    document.addEventListener('click', function (e) { if (!pop.hidden && !pop.contains(e.target) && !(btn && btn.contains(e.target))) closePop(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pop.hidden) { closePop(); if (btn) btn.focus(); } });
    var hp = document.getElementById('hubPage'); if (hp) { hp.classList.add('vn47-off'); hp.classList.remove('active'); }
    if (plus) plus.remove();
    arrangeNav();
    /* if some old code still opens #hubPage, land back on Chats */
    if (hp) new MutationObserver(function () { if (hp.classList.contains('active')) { hp.classList.remove('active'); chatsBtn.click(); } }).observe(hp, { attributes: true, attributeFilter: ['class'] });
    return true;
  }

  /* ---- 4. header actions: compose (Chats) and add contact (Friends); Friends/VNHub title ---- */
  var ICON_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  var ICON_ADD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>';
  function addAct(pageId, id, icon, label, fn) {
    var head = q('#' + pageId + ' .page-header'); if (!head || document.getElementById(id)) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = 'vn47-act'; b.setAttribute('aria-label', label); b.innerHTML = icon;
    if (typeof fn === 'function') b.addEventListener('click', fn);
    var box = q('.vn47-acts', head); if (!box) { box = document.createElement('div'); box.className = 'vn47-acts'; head.appendChild(box); }
    box.appendChild(b);
  }
  var ICON_HUB = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
  var ICON_AI = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>';
  var ICON_PEOPLE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
  function headerActions() {
    /* v153: People button on the Chats tab opens the People tab (friends, requests, add contact) */
    addAct('chatsPage', 'vn153People', ICON_PEOPLE, 'People', function () { var p = q('.nav-item[data-tab="peoplePage"]'); if (p) p.click(); });
    addAct('chatsPage', 'vn154Ai', ICON_AI, 'AI assistant', function () { var p = q('.nav-item[data-tab="aiPage"]'); if (p) p.click(); });
    addAct('chatsPage', 'vn47HubBtn', ICON_HUB, 'More actions', null);
    addAct('chatsPage', 'vn47Compose', ICON_EDIT, 'New chat', function () {
      var p = q('.nav-item[data-tab="peoplePage"]'); if (p) p.click();
      setTimeout(function () { var i = document.getElementById('contactUsername'); if (i) i.focus(); }, 250);
    });
    var oldPeopleAction = document.getElementById('vn47AddContact'); if (oldPeopleAction) oldPeopleAction.remove();
    /* v40 owns the pane-aware Friends/VNHub title; do not override it with a fixed heading. */
  }

  /* ---- 5. avatars: one colour per person (same initials = same colour) ---- */
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h) % 6; }
  function decorate(scope) {
    qa('.avatar:not([data-av]),.vn-av:not([data-av]),.profile-avatar:not([data-av]),.call-avatar-big:not([data-av])', scope || document).forEach(function (a) {
      if (a.querySelector('svg,img')) return;
      var t = (a.textContent || '').trim(); if (!t) return;
      var row = a.closest('.list-item'), nm = row && q('.list-title span', row);
      a.setAttribute('data-av', String(hash(nm ? nm.textContent.trim() : t)));
    });
  }
  var pend = false;
  function schedule() { if (pend) return; pend = true; setTimeout(function () { pend = false; try { decorate(); } catch (e) {} }, 120); }
  new MutationObserver(function (ms) {
    for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes && ms[i].addedNodes.length) { schedule(); return; }
  }).observe(document.body || root, { childList: true, subtree: true });

  var tries = 0, done = false;
  (function poll() {
    try { arrangeNav(); headerActions(); decorate(); if (!done && moveHub()) done = true; } catch (e) { console.warn('[v47]', e); }
    if (!done && ++tries < 25) setTimeout(poll, 200);
    else if (!done) { try { arrangeNav(); } catch (e) {} }
  })();
})();
