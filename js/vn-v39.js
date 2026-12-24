/* VNmessenger v39 — Efficiency tools. Everything here is additive, local to this phone, and switchable in Settings → Efficiency tools.
   1 Filter chips (All / Unread / Online)        2 Jump to next unread           3 Lazy-loaded images
   4 Idle pause (saves battery)                  5 Focus mode with a timer       6 Compact lists
   7 Back-to-top button                          8 Unread count in the tab title and app icon badge
   9 Keyboard shortcuts (/ , Alt+U, Alt+F, Alt+T) 10 Command-palette actions    11 Settings page + remembered choices */
(() => {
  'use strict';
  if (window.VN39) return;
  const R = document.documentElement, $ = id => document.getElementById(id);
  const KEY = 'vn39_cfg', DEF = { chips: true, lazy: true, idle: true, badge: true, top: true, keys: true, compact: false, filter: 'all', focusUntil: 0 };
  let cfg = { ...DEF }; try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) {}
  const subs = [];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (_) {} };
  const get = k => cfg[k];
  const set = (k, v) => { cfg[k] = v; save(); apply(); subs.forEach(f => { try { f(k); } catch (_) {} }); return true; };
  const toast = (m, t) => { try { window.VNX && VNX.toast ? VNX.toast(m, t || 'success') : 0; } catch (_) {} };
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
  const focusOn = () => cfg.focusUntil > Date.now();

  /* ---------------- apply classes ---------------- */
  function apply() {
    R.classList.toggle('vn39-compact', !!cfg.compact);
    R.classList.toggle('vn39-focus', focusOn());
    if (chips) chips.hidden = !cfg.chips;
    applyFilter(); updateBadge(); paintChips();
  }

  /* ---------------- 1 + 2: chips and next unread ---------------- */
  let chips = null, emptyEl = null, nextIdx = -1;
  const list = () => $('chatList');
  const items = () => { const l = list(); return l ? [...l.querySelectorAll(':scope > .list-item[data-conversation]')] : []; };
  const isUnread = el => !!el.querySelector('.unread-dot');
  const isOnline = el => !!el.querySelector('.online-dot');
  function buildChips() {
    const l = list(); if (!l || chips) return !!chips;
    chips = document.createElement('div'); chips.id = 'vn39Chips'; chips.className = 'vn39-chips'; chips.setAttribute('role', 'toolbar'); chips.setAttribute('aria-label', 'Chat filters');
    chips.innerHTML = '<button type="button" data-f="all">All</button><button type="button" data-f="unread">Unread<i></i></button><button type="button" data-f="online">Online<i></i></button><button type="button" class="vn39-next" data-a="next" title="Jump to the next unread chat">Next unread ↓</button><button type="button" class="vn39-focusb" data-a="focus" title="Focus mode: hide badges for a while">Focus</button>';
    emptyEl = document.createElement('div'); emptyEl.className = 'vn39-empty'; emptyEl.hidden = true;
    l.parentNode.insertBefore(chips, l); l.parentNode.insertBefore(emptyEl, l);
    chips.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.f) set('filter', b.dataset.f);
      else if (b.dataset.a === 'next') nextUnread();
      else if (b.dataset.a === 'focus') cycleFocus();
    });
    new MutationObserver(() => { clearTimeout(buildChips.t); buildChips.t = setTimeout(() => { applyFilter(); updateBadge(); paintChips(); }, 60); }).observe(l, { childList: true });
    chips.hidden = !cfg.chips; return true;
  }
  function applyFilter() {
    const f = cfg.chips ? cfg.filter : 'all', all = items(); let shown = 0;
    all.forEach(el => { const ok = f === 'all' || (f === 'unread' && isUnread(el)) || (f === 'online' && isOnline(el)); el.classList.toggle('vn39-hide', !ok); if (ok) shown++; });
    if (emptyEl) { const msg = f === 'unread' ? 'No unread chats 🎉' : f === 'online' ? 'Nobody is online right now' : ''; emptyEl.hidden = !(msg && all.length && !shown); emptyEl.textContent = msg; }
  }
  function paintChips() {
    if (!chips) return; const all = items(), u = all.filter(isUnread).length, o = all.filter(isOnline).length, f = cfg.chips ? cfg.filter : 'all';
    chips.querySelectorAll('[data-f]').forEach(b => { b.classList.toggle('on', b.dataset.f === f); b.setAttribute('aria-pressed', String(b.dataset.f === f)); });
    const bu = chips.querySelector('[data-f="unread"] i'), bo = chips.querySelector('[data-f="online"] i'); if (bu) bu.textContent = u ? ' ' + u : ''; if (bo) bo.textContent = o ? ' ' + o : '';
    const nx = chips.querySelector('.vn39-next'); if (nx) nx.hidden = !u;
    const fb = chips.querySelector('.vn39-focusb'); if (fb) { const m = focusOn() ? Math.ceil((cfg.focusUntil - Date.now()) / 60000) : 0; fb.textContent = m ? '' + (m >= 60 ? Math.round(m / 6) / 10 + ' h' : m + ' min') : 'Focus'; fb.classList.toggle('on', !!m); }
  }
  function nextUnread() {
    const un = items().filter(isUnread); if (!un.length) { toast('No unread chats', 'info'); return; }
    if (cfg.filter === 'unread') { /* the list already shows only unread: still cycle through them */ }
    nextIdx = (nextIdx + 1) % un.length; const el = un[nextIdx];
    el.classList.remove('vn39-flash'); void el.offsetWidth; el.classList.add('vn39-flash');
    el.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); setTimeout(() => el.classList.remove('vn39-flash'), 1400);
  }

  /* ---------------- 3: lazy images ---------------- */
  const SKIP = 'img[loading], #lightboxImage, #vnmCover, .vnm-art img, #profileAvatar img';
  const lazyQ = new Set(); let lazyT = 0;
  function lazyFlush() { lazyT = 0; if (!cfg.lazy) { lazyQ.clear(); return; } lazyQ.forEach(n => { if (!n.isConnected) return; const imgs = n.tagName === 'IMG' ? [n] : n.querySelectorAll ? n.querySelectorAll('img:not([loading])') : []; imgs.forEach(im => { if (im.matches(SKIP)) return; im.loading = 'lazy'; im.decoding = 'async'; }); }); lazyQ.clear(); }
  new MutationObserver(ms => { if (!cfg.lazy) return; for (const m of ms) m.addedNodes.forEach(n => { if (n.nodeType === 1) lazyQ.add(n); }); if (!lazyT) lazyT = (window.requestIdleCallback || (f => setTimeout(f, 120)))(lazyFlush, { timeout: 600 }); }).observe(document.body, { childList: true, subtree: true });

  /* ---------------- 4: idle pause ---------------- */
  let idleT = 0;
  const wake = () => { if (R.classList.contains('vn-idle')) R.classList.remove('vn-idle'); clearTimeout(idleT); if (cfg.idle) idleT = setTimeout(() => R.classList.add('vn-idle'), 45000); };
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach(ev => addEventListener(ev, wake, { capture: true, passive: true }));
  addEventListener('scroll', wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  wake();

  /* ---------------- 5: focus mode ---------------- */
  const STEPS = [30, 60, 120];
  function cycleFocus() {
    if (!focusOn()) return startFocus(STEPS[0]);
    const left = Math.ceil((cfg.focusUntil - Date.now()) / 60000), nxt = STEPS.find(s => s > left + 1);
    nxt ? startFocus(nxt) : stopFocus();
  }
  function startFocus(min) { set('focusUntil', Date.now() + min * 60000); toast('Focus mode on for ' + (min >= 60 ? min / 60 + ' h' : min + ' min') + ' — badges are hidden'); }
  function stopFocus() { set('focusUntil', 0); toast('Focus mode off'); }
  setInterval(() => { if (cfg.focusUntil && !focusOn()) { cfg.focusUntil = 0; save(); apply(); toast('Focus mode ended'); } else if (focusOn()) paintChips(); }, 20000);

  /* ---------------- 8: tab title + app badge ---------------- */
  const baseTitle = () => document.title.replace(/^\(\d+\)\s*/, '');
  function updateBadge() {
    const n = cfg.badge && !focusOn() ? items().filter(isUnread).length : 0;
    try { const b = baseTitle(); const want = n ? '(' + n + ') ' + b : b; if (document.title !== want) document.title = want; } catch (_) {}
    try { if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch (_) {}
  }

  /* ---------------- 7: back to top ---------------- */
  let topBtn = null, topEl = null, topT = 0; const last = new WeakMap();
  function buildTop() {
    if (topBtn) return; topBtn = document.createElement('button'); topBtn.type = 'button'; topBtn.id = 'vn39Top'; topBtn.className = 'vn39-top'; topBtn.setAttribute('aria-label', 'Back to top'); topBtn.hidden = true;
    topBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
    topBtn.addEventListener('click', () => { if (topEl) topEl.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); hideTop(); });
    document.body.appendChild(topBtn);
  }
  const hideTop = () => { if (topBtn) topBtn.classList.remove('show'); clearTimeout(topT); topT = setTimeout(() => { if (topBtn && !topBtn.classList.contains('show')) topBtn.hidden = true; }, 250); };
  /* v95: the layout reads (scrollHeight, clientHeight, closest) ran on every scroll event; now once per frame, and only for the last element that scrolled */
  const skipTop = new WeakMap(); let topPending = null;
  function topScroll(t) {
    if (!cfg.top) return;
    if (skipTop.get(t) === 1) return;
    if (t.id === 'messages' || t.id === 'aiMessages' || t.closest('#chatView, .modal, #callView')) { skipTop.set(t, 1); return; }
    if (t.scrollHeight < t.clientHeight * 2.2 || t.clientHeight < 240) return;
    const prev = last.get(t) || 0, y = t.scrollTop; last.set(t, y);
    buildTop();
    if (y > 500 && y < prev - 4) { topEl = t; clearTimeout(topT); topBtn.hidden = false; requestAnimationFrame(() => topBtn.classList.add('show')); topT = setTimeout(hideTop, 2600); }
    else if (y < 200 || y > prev + 4) { if (topEl === t) hideTop(); }
  }
  addEventListener('scroll', e => {
    if (!cfg.top) return; const t = e.target; if (!t || t.nodeType !== 1 || t === document.documentElement) return;
    if (skipTop.get(t) === 1) return;
    const idle = topPending === null; topPending = t;
    if (idle) requestAnimationFrame(() => { const x = topPending; topPending = null; if (x && x.isConnected) topScroll(x); });
  }, { capture: true, passive: true });

  /* ---------------- 9: keyboard ---------------- */
  addEventListener('keydown', e => {
    if (!cfg.keys || e.defaultPrevented) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable);
    if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { const s = $('chatSearch'); if (s && s.offsetParent) { e.preventDefault(); s.focus(); } return; }
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key.toLowerCase();
    if (k === 'u') { e.preventDefault(); nextUnread(); } else if (k === 'f') { e.preventDefault(); cycleFocus(); } else if (k === 't') { e.preventDefault(); const sc = document.querySelector('.tab-page.active'); (topEl || sc) && (topEl || sc).scrollTo({ top: 0, behavior: 'smooth' }); }
  });

  /* ---------------- 10: command palette actions ---------------- */
  function registerCommands() {
    if (!(window.VNX && VNX.commands && VNX.commands.register)) return false;
    const r = VNX.commands.register, theme = t => () => { const b = document.querySelector('[data-theme-option="' + t + '"]'); if (b) b.click(); };
    r({ id: 'v39-next', title: 'Jump to next unread chat', hint: 'Alt+U', keywords: 'unread new messages', run: () => { const t = document.querySelector('.nav-item[data-tab="chatsPage"]'); if (t) t.click(); setTimeout(nextUnread, 120); } });
    r({ id: 'v39-unread', title: 'Show unread chats only', keywords: 'filter', run: () => set('filter', 'unread') });
    r({ id: 'v39-all', title: 'Show all chats', keywords: 'filter clear', run: () => set('filter', 'all') });
    r({ id: 'v39-focus', title: 'Focus mode: start / extend / stop', hint: 'Alt+F', keywords: 'quiet do not disturb badges', run: cycleFocus });
    r({ id: 'v39-compact', title: 'Toggle compact lists', keywords: 'dense small more chats', run: () => set('compact', !cfg.compact) });
    r({ id: 'v39-glass', title: 'Theme: Glass', keywords: 'frosted liquid', run: theme('glass') });
    r({ id: 'v39-light', title: 'Theme: Light', keywords: 'day', run: theme('light') });
    r({ id: 'v39-dark', title: 'Theme: Dark', keywords: 'night', run: theme('dark') });
    r({ id: 'v39-settings', title: 'Settings: Efficiency tools', keywords: 'speed battery focus filters', run: () => window.VNSettings && VNSettings.open('efficiency') });
    return true;
  }
  VN.when(registerCommands, () => {}, { max: 20000 });

  /* ---------------- boot ---------------- */
  VN.when(() => { buildChips(); return !!chips; }, apply, { max: 24000, onTimeout: apply });
  apply();
  window.VN39 = { get, set, on: f => subs.push(f), nextUnread, cycleFocus, startFocus, stopFocus, focusOn, DEF, reset: () => { cfg = { ...DEF }; save(); apply(); } };
})();
