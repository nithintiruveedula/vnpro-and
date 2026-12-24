/* VNmessenger v49 — fixes for live settings, persistent Music navigation, and focused Jarvis UX. */
(function () {
  'use strict';
  if (window.VN49) return;
  var root = document.documentElement;
  var nav = null, navPlaceholder = null, moving = false;
  var navSemanticsObserver = null;
  var $ = function (id) { return document.getElementById(id); };

  /* Re-apply appearance after every settings interaction. This is deliberately delegated
     because Settings moves its original controls into a searchable panel after boot. */
  function repaintTheme(pref) {
    var allowed = ['light', 'dark', 'glass', 'system'];
    if (allowed.indexOf(pref) < 0) return;
    try { localStorage.setItem('vnm-theme', pref); } catch (_) {}
    try {
      if (typeof window.setThemePreference === 'function') window.setThemePreference(pref);
      else if (typeof window.applyTheme === 'function') window.applyTheme(pref);
      else {
        var base = 'dark';
        if (pref === 'light') base = 'light';
        if (pref === 'system') base = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        if (pref === 'glass') base = localStorage.getItem('vnm-glass-base') === 'light' ? 'light' : 'dark';
        root.setAttribute('data-theme', base);
        if (pref === 'glass') root.setAttribute('data-glass', base); else root.removeAttribute('data-glass');
      }
    } catch (_) {}
    document.querySelectorAll('[data-theme-option]').forEach(function (b) {
      var on = b.dataset.themeOption === pref;
      b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on));
    });
    document.querySelectorAll('[data-glass-row]').forEach(function (r) { r.hidden = pref !== 'glass'; });
    /* Refresh theme-colour meta for the installed PWA and make sure the startup screen
       uses the current palette the next time it appears. */
    try { if (typeof window.updateThemeColorMeta === 'function') window.updateThemeColorMeta(); } catch (_) {}
  }
  document.addEventListener('click', function (e) {
    var theme = e.target && e.target.closest && e.target.closest('[data-theme-option]');
    var base = e.target && e.target.closest && e.target.closest('[data-glass-base]');
    var frost = e.target && e.target.closest && e.target.closest('[data-glass-frost]');
    if (theme) {
      var val = theme.dataset.themeOption;
      setTimeout(function () { repaintTheme(val); if (val === 'glass') paintGlass(); }, 0);
    } else if (base) {
      var b = base.dataset.glassBase === 'light' ? 'light' : 'dark';
      try { localStorage.setItem('vnm-glass-base', b); } catch (_) {}
      setTimeout(function () { repaintTheme('glass'); paintGlass(); }, 0);
    } else if (frost) {
      var f = ['soft', 'medium', 'strong'].indexOf(frost.dataset.glassFrost) >= 0 ? frost.dataset.glassFrost : 'medium';
      try { localStorage.setItem('vnm-glass-frost', f); } catch (_) {}
      setTimeout(paintGlass, 0);
    }
  }, true);
  function paintGlass() {
    var f = 'medium', b = 'dark';
    try { f = localStorage.getItem('vnm-glass-frost') || 'medium'; b = localStorage.getItem('vnm-glass-base') === 'light' ? 'light' : 'dark'; } catch (_) {}
    if (root.getAttribute('data-glass') !== null) { root.setAttribute('data-glass', b); root.setAttribute('data-glass-frost', f); root.setAttribute('data-theme', b); }
    document.querySelectorAll('[data-glass-base]').forEach(function (el) { el.classList.toggle('active', el.dataset.glassBase === b); el.setAttribute('aria-pressed', String(el.dataset.glassBase === b)); });
    document.querySelectorAll('[data-glass-frost]').forEach(function (el) { el.classList.toggle('active', el.dataset.glassFrost === f); el.setAttribute('aria-pressed', String(el.dataset.glassFrost === f)); });
  }

  /* Mirror visual navigation state into an announced current-page state. The navigation
     is composed by several feature scripts, so delegation + observation is safer than
     patching only the initial HTML buttons. */
  function syncNavigationSemantics() {
    var currentNav = document.querySelector('.bottom-nav');
    if (!currentNav || typeof currentNav.querySelectorAll !== 'function') return false;
    currentNav.querySelectorAll('.nav-item').forEach(function (button) {
      var active = button.classList.contains('active');
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
      if (!button.hasAttribute('aria-label')) {
        var label = button.querySelector('.nav-label');
        var name = label && (label.textContent || '').trim();
        var tabNames = { chatsPage: 'Chats', peoplePage: 'People', vn43Music: 'Music', aiPage: 'AI', profilePage: 'Settings' };
        if (!name) name = tabNames[button.getAttribute('data-tab')] || '';
        if (name) button.setAttribute('aria-label', name);
      }
    });
    if (!navSemanticsObserver) {
      navSemanticsObserver = new MutationObserver(function (records) {
        if (records.some(function (record) {
          return record.type === 'childList' || record.attributeName === 'class' || record.attributeName === 'style';
        })) syncNavigationSemantics();
      });
      navSemanticsObserver.observe(currentNav, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    }
    return true;
  }

  /* When the Music UI becomes a full-screen overlay, the app wrapper can create a
     stacking context that hides its navigation despite a huge child z-index. Move
     the existing nav node to body while locked, then restore it to its exact slot. */
  function syncMusicNavigation() {
    var locked = root.classList.contains('vnm-lock');
    if (!nav) nav = document.querySelector('.bottom-nav');
    if (!nav || moving) { syncNavigationSemantics(); return; }
    moving = true;
    try {
      if (locked && nav.parentNode !== document.body) {
        navPlaceholder = document.createComment('VNmessenger navigation position');
        nav.parentNode.insertBefore(navPlaceholder, nav);
        document.body.appendChild(nav);
      } else if (!locked && nav.parentNode === document.body && navPlaceholder && navPlaceholder.parentNode) {
        navPlaceholder.parentNode.insertBefore(nav, navPlaceholder);
        navPlaceholder.parentNode.removeChild(navPlaceholder);
        navPlaceholder = null;
      }
    } catch (_) {} finally { moving = false; syncNavigationSemantics(); }
  }
  try {
    new MutationObserver(syncMusicNavigation).observe(root, { attributes: true, attributeFilter: ['class'] });
    syncMusicNavigation();
  } catch (_) {}

  /* Keep the AI tab focused: Live voice is the only persistent action. Secondary
     actions remain available from the already implemented overflow menu. */
  function polishJarvis() {
    var page = $('aiPage'); if (!page) return;
    var actions = page.querySelector('.ai-header-actions');
    if (actions) {
      var live = $('vnjLiveBtn'), more = actions.querySelector('.vn41-more');
      if (live && more) { if (live.nextElementSibling !== more) actions.insertBefore(live, more); live.classList.add('vn49-live-action'); }
      if (more) { more.setAttribute('aria-label', 'Jarvis menu'); more.title = 'Jarvis menu'; }
    }
    var modes = $('aiModeRow'), chips = $('vnAiChips');
    if (modes) modes.setAttribute('aria-hidden', 'true');
    if (chips) chips.setAttribute('aria-hidden', 'true');
  }
  var pageMo = new MutationObserver(function () { polishJarvis(); });
  function start() {
    polishJarvis();
    syncNavigationSemantics();
    var ai = $('aiPage'); if (ai) pageMo.observe(ai, { childList: true, subtree: true });
    document.addEventListener('vnface-change', polishJarvis);
    document.addEventListener('vn:lazy-ready', function () { syncMusicNavigation(); syncNavigationSemantics(); polishJarvis(); });
    /* If a theme was chosen before this enhancement script arrived, sync its controls. */
    try { repaintTheme(localStorage.getItem('vnm-theme') || 'dark'); paintGlass(); } catch (_) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();

  window.VN49 = { version: 49, repaintTheme: repaintTheme, syncMusicNavigation: syncMusicNavigation, syncNavigationSemantics: syncNavigationSemantics, polishJarvis: polishJarvis };
})();
