/* =========================================================
   VNmessenger — Settings, WhatsApp-menu style
   Home = profile row + search + a list of icon rows.
   Tap a row → full sub-page with a back arrow.

   Existing controls (profile buttons, notification tools, theme
   tabs, storage buttons …) are MOVED, not copied, so every
   listener the app already attached to them keeps working.

   No Supabase writes except the existing privacy_settings row
   via VNUpgrade.loadPrivacy / savePrivacy (unchanged API).
========================================================= */
(() => {
  'use strict';
  if (window.VNSettings) return;

  const $ = id => document.getElementById(id);
  const X = window.VNX;
  if (!X) { console.warn('[VN settings] vn-features.js must load first'); return; }
  const esc = X.esc;
  const toast = X.toast;

  /* ---------------------------------------------------------
     icons
  --------------------------------------------------------- */
  const P = {
    key: '<circle cx="8" cy="15" r="4"/><path d="M10.8 12.2L21 2M16 7l3 3M14 9l2 2"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    sort: '<path d="M3 6h13M3 12h9M3 18h5"/><path d="M19 8v10M16 15l3 3 3-3"/>',
    bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
    theme: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
    storage: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
    access: '<circle cx="12" cy="4.5" r="1.8"/><path d="M5 8.5l7 1.5 7-1.5"/><path d="M12 10v5"/><path d="M12 15l-3 6"/><path d="M12 15l3 6"/>',
    keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
    sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="8" r=".6" fill="currentColor"/>',
    chevron: '<polyline points="9 18 15 12 9 6"/>',
    back: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    wifi: '<path d="M5 12.55a11 11 0 0 1 14 0"/><path d="M1.4 9a16 16 0 0 1 21.2 0"/><path d="M8.5 16a6 6 0 0 1 7 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    text: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>',
    motion: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
    vibrate: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M3 8v8M21 8v8"/>',
    eyeoff: '<path d="M17.9 17.9A10.9 10.9 0 0 1 12 20C5 20 1 12 1 12a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.2"/><line x1="1" y1="1" x2="23" y2="23"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    clip: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
    gauge: '<path d="M12 14l4-4"/><path d="M3.3 17a10 10 0 1 1 17.4 0"/>',
    expand: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    reset: '<polyline points="1 4 1 10 7 10"/><path d="M3.5 15a9 9 0 1 0 2.1-9.4L1 10"/>',
    command: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    film: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M10 8.5v7l6-3.5z" fill="currentColor"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>'
  };
  const svg = n => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;

  const svgRaw = path => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const plain = h => { const d = document.createElement('div'); d.innerHTML = String(h); return d.textContent; };

  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  /* ---------------------------------------------------------
     v106: (i) info buttons + "saved to your account" status
     Descriptions are no longer printed between rows. Every row that has one gets an (i) button that opens a small solid card;
     notes that used to sit between groups are collected behind an (i) in the page title bar.
     Every change is sent to the account right away (VNSync.flush) and the person sees Saving... / Saved.
  --------------------------------------------------------- */
  const INFO_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.6" r=".7" fill="currentColor"/></svg>';
  let infoCard = null, infoFor = null;
  function infoOutside(e) { if (infoCard && !infoCard.contains(e.target) && !(e.target.closest && e.target.closest('.vns-info'))) closeInfo(); }
  function closeInfo() {
    if (infoCard) { infoCard.remove(); infoCard = null; }
    if (infoFor) { infoFor.setAttribute('aria-expanded', 'false'); infoFor = null; }
    document.removeEventListener('pointerdown', infoOutside, true);
  }
  function showInfo(btn, title, paras) {
    if (infoFor === btn) return closeInfo();
    closeInfo();
    const c = el('div', 'vns-infocard'); c.id = 'vnsInfoCard'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'About this setting');
    const h = el('b'); h.textContent = title || 'Info';
    const body = el('div', 'vns-infotx'); paras.forEach(t => { const p = el('p'); p.textContent = t; body.append(p); });
    const ok = el('button', 'vns-infook'); ok.type = 'button'; ok.textContent = 'Got it';
    ok.addEventListener('click', closeInfo);
    c.append(h, body, ok); document.body.append(c);
    infoCard = c; infoFor = btn; btn.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', infoOutside, true);
    requestAnimationFrame(() => c.classList.add('on'));
  }
  function infoBtn(getTitle, getParas) {
    const b = el('span', 'vns-info', INFO_ICON); b.setAttribute('role', 'button'); b.tabIndex = 0; b.setAttribute('aria-label', 'More info'); b.setAttribute('aria-expanded', 'false');
    const go = e => {
      e.preventDefault(); e.stopPropagation();     /* inside a <label>/<button> row: do not toggle or open the row */
      const paras = getParas().filter(Boolean);
      if (!paras.length) return toast('Nothing more to show for this one.', 'info');
      showInfo(b, getTitle(), paras);
    };
    b.addEventListener('click', go);
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') go(e); });
    return b;
  }
  const txt = n => (n && n.textContent || '').replace(/\s+/g, ' ').trim();
  function enhance(root) {
    if (!root) return;
    /* rows with a description */
    root.querySelectorAll('.vns-row, .vnp-row').forEach(r => {
      if (r.querySelector(':scope > .vns-info')) return;
      const sub = r.querySelector('.vns-sub, .vnp-s'); if (!sub || !txt(sub)) return;
      const anchor = r.querySelector(':scope > .vns-txt, :scope > .vnp-txt'); if (!anchor) return;
      anchor.after(infoBtn(() => txt(r.querySelector('.vns-title, .vnp-t')), () => [txt(r.querySelector('.vns-sub, .vnp-s'))]));
    });
    /* pro blocks: their loose paragraphs go behind an (i) in the block header */
    root.querySelectorAll('.vn12-pro-block').forEach(b => {
      const hd = b.querySelector('.vn12-pro-bh'); if (!hd || hd.querySelector('.vns-info')) return;
      if (!b.querySelector('p.vnp-info')) return;
      hd.append(infoBtn(() => txt(hd.querySelector('b')), () => [...b.querySelectorAll('p.vnp-info')].map(txt)));
    });
    /* notes between groups: one (i) in the page's title bar */
    root.querySelectorAll('.vns-page').forEach(pg => {
      const top = pg.querySelector(':scope > .vns-top'); if (!top) return;
      const notes = () => [...pg.querySelectorAll('.vns-body .vns-note:not(.vns-action-status)')].map(txt).filter(Boolean);
      let b = top.querySelector(':scope > .vns-pageinfo');
      if (!b) { b = infoBtn(() => txt(top.querySelector('h2')), notes); b.classList.add('vns-pageinfo'); top.append(b); }
      b.hidden = !notes().length;
    });
  }
  let enhT = 0;
  const enhanceSoon = root => { clearTimeout(enhT); enhT = setTimeout(() => { try { enhance(root); } catch (_) {} }, 80); };

  let savedEl = null, savedHide = 0, flushT = 0, flushing = false;
  function say(msg, kind) {
    if (!savedEl) { savedEl = el('div', 'vns-saved'); savedEl.id = 'vnsSaved'; savedEl.setAttribute('role', 'status'); savedEl.setAttribute('aria-live', 'polite'); document.body.append(savedEl); }
    savedEl.textContent = msg; savedEl.dataset.kind = kind || 'ok'; savedEl.classList.add('on');
    clearTimeout(savedHide); if (kind !== 'busy') savedHide = setTimeout(() => savedEl && savedEl.classList.remove('on'), 2200);
  }
  const dirtyCount = () => { try { return window.VNSync && VNSync.meta ? VNSync.meta().dirty.length : 0; } catch (_) { return 0; } };
  async function commit() {
    const S = window.VNSync; if (!S || !S.flush || flushing) { if (flushing) saved(); return; }
    if (!dirtyCount()) return;
    flushing = true; say('Saving…', 'busy');
    let ok = false;
    try { ok = await S.flush(); if (dirtyCount() && S.pushSettings) ok = await S.pushSettings(); } catch (_) { ok = false; }
    flushing = false;
    if (!dirtyCount()) say('Saved to your account', 'ok');
    else say('Saved on this phone. It will sync when you are online.', 'warn');
    if (dirtyCount() && ok === false) { /* offline: the sync layer retries on the next change / start */ }
  }
  /* called after every change made on a Settings page: send it to the account now instead of waiting for the 4 s idle timer */
  function saved() { clearTimeout(flushT); flushT = setTimeout(commit, 500); }

  /* ---------------------------------------------------------
     state
  --------------------------------------------------------- */
  const pages = {};           // id -> page builder
  const index = [];           // search index
  const syncers = [];         // functions that re-read state into controls
  const syncAll = () => syncers.forEach(f => { try { f(); } catch (_) {} });
  X.onChange(syncAll);
  let current = null;
  let shell, home, resultsBox, pageEl;

  /* ---------------------------------------------------------
     row builders
  --------------------------------------------------------- */
  function rowEl({ icon, iconPath, title, sub = '', end = '', onClick, cls = '', tag = 'button', id, data }) {
    const r = el(tag, 'vns-row ' + cls);
    if (tag === 'button') r.type = 'button';
    if (id) r.id = id;
    if (data) Object.keys(data).forEach(k => { r.dataset[k] = data[k]; });
    r.innerHTML =
      `<span class="vns-ico">${icon ? svg(icon) : iconPath ? svgRaw(iconPath) : ''}</span>` +
      `<span class="vns-txt"><span class="vns-title">${title}</span>${sub ? `<span class="vns-sub">${sub}</span>` : ''}</span>` +
      (end ? `<span class="vns-end">${end}</span>` : '');
    if (onClick) r.addEventListener('click', onClick);
    return r;
  }

  function switchRow({ icon, iconPath, title, sub, get, set, hidden, id, data }) {
    const r = rowEl({ icon, iconPath, id, data, title, sub, tag: 'label', end: '<input type="checkbox" class="vns-switch" role="switch">' });
    const cb = r.querySelector('input');
    let pend = null;   /* v106: the switch shows the new value at once and keeps it while the change is being saved (a refresh in between used to flip it back = "nothing happens") */
    const sync = () => { cb.checked = pend ? pend.v : !!get(); cb.setAttribute('aria-checked', String(cb.checked)); if (hidden) r.hidden = hidden(); };
    cb.addEventListener('change', async () => {
      const v = cb.checked, mine = pend = { v };
      cb.setAttribute('aria-checked', String(v));
      let ok;
      try { ok = await set(v); } catch (_) { ok = false; }
      if (pend === mine) pend = null;
      if (ok === false) {
        cb.checked = !v; cb.setAttribute('aria-checked', String(!v));
        toast(`${plain(title)}: couldn't save this change. Your previous setting was restored.`, 'error');
      }
      syncAll(); saved();
    });
    syncers.push(sync); sync();
    return r;
  }

  function selectRow({ icon, iconPath, title, sub, options, get, set, hidden, id, data }) {
    const r = rowEl({ icon, iconPath, id, data, title, sub, tag: 'label', end: `<select class="vns-select" aria-label="${esc(title)}">${options.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select>` });
    const sel = r.querySelector('select');
    let pend = null;   /* v106: keep the chosen value while it is being saved */
    const sync = () => { sel.value = pend != null ? pend : String(get()); if (hidden) r.hidden = hidden(); };
    sel.addEventListener('change', async () => {
      const v = sel.value; pend = v;
      let ok; try { ok = await set(v); } catch (_) { ok = false; }
      if (pend === v) pend = null;
      if (ok === false) {
        sync();
        toast(`${plain(title)}: couldn't save this change. Your previous setting was restored.`, 'error');
      }
      syncAll(); saved();
    });
    syncers.push(sync); sync();
    return r;
  }

  function rangeRow({ icon, title, min, max, step, get, set, fmt }) {
    const r = rowEl({ icon, title, tag: 'div', cls: 'vns-range-row is-static', end: '<span class="vns-val"></span>' });
    const inp = el('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.setAttribute('aria-label', title);
    r.appendChild(inp);
    const val = r.querySelector('.vns-val');
    const sync = () => { inp.value = get(); val.textContent = fmt(get()); };
    inp.addEventListener('input', () => { set(Number(inp.value)); val.textContent = fmt(Number(inp.value)); saved(); });
    syncers.push(sync); sync();
    return r;
  }

  /* ---------------------------------------------------------
     page factory
  --------------------------------------------------------- */
  function makePage(id, title, subtitle) {
    const page = el('section', 'vns-page'); page.hidden = true; page.dataset.page = id;
    page.setAttribute('aria-label', title);
    const top = el('div', 'vns-top', `<button type="button" class="vns-back" aria-label="Back">${svg('back')}</button><h2>${esc(title)}</h2>`);
    const body = el('div', 'vns-body');
    page.append(top, body);
    top.querySelector('.vns-back').addEventListener('click', () => open(null));
    let group = null;
    const api = {
      id, title, subtitle, page, body, onOpen: null,
      heading(t) { body.append(el('div', 'vns-heading', esc(t))); group = null; return api; },
      group() { group = el('div', 'vns-group'); body.append(group); return group; },
      add(node, meta) {
        (group || api.group()).append(node);
        if (meta && meta.title) index.push({ page: id, pageTitle: title, title: meta.title, sub: meta.sub || '', keywords: meta.keywords || '' });
        return node;
      },
      row(o) { return api.add(rowEl(o), o); },
      sw(o) { return api.add(switchRow(o), o); },
      select(o) { return api.add(selectRow(o), o); },
      range(o) { return api.add(rangeRow(o), o); },
      raw(node) { body.append(node); group = null; return node; },
      note(t) { body.append(el('p', 'vns-note', t)); group = null; return api; },
      divider() { body.append(el('div', 'vns-divider')); group = null; return api; }
    };
    pages[id] = api;
    return api;
  }

  /* ---------------------------------------------------------
     navigation
  --------------------------------------------------------- */
  function open(id, opts = {}) {
    if (!shell) return false;
    if (id && !pages[id]) id = null;
    closeInfo();
    current = id;
    home.hidden = !!id;
    Object.values(pages).forEach(p => { p.page.hidden = p.id !== id; });
    const host = $('profilePage');
    if (host) { host.classList.toggle('vns-in-page', !!id); host.scrollTop = 0; }
    enhance(shell);
    if (id) syncAll();   /* v76 C-2: stores that load after Settings (AI gateway) must show their real state when a page opens */
    if (id && pages[id].onOpen) { try { pages[id].onOpen(opts); } catch (e) { console.error(e); } }
    if (!id && resultsBox) { /* keep search text, refresh results */ runSearch(); }
    return true;
  }

  function showSettingsTab() { const b = document.querySelector('.nav-item[data-tab="profilePage"]'); if (b) b.click(); }
  function openPage(id) { showSettingsTab(); open(id); }

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !current) return;
    if (document.querySelector('.vnx-overlay,#vnxLock')) return;
    const host = $('profilePage');
    if (!host || !host.classList.contains('active')) return;
    e.preventDefault(); open(null);
  });

  /* ---------------------------------------------------------
     search across every registered setting
  --------------------------------------------------------- */
  function find(q) {
    const words = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return index.filter(i => { const hay = (i.title + ' ' + i.sub + ' ' + i.keywords + ' ' + i.pageTitle).toLowerCase(); return words.every(w => hay.includes(w)); }).slice(0, 30);
  }
  function runSearch() {
    const input = shell.querySelector('.vns-search input');
    const q = input.value.trim().toLowerCase();
    resultsBox.hidden = !q; list.hidden = !!q; if (home) home.classList.toggle('vns-searching', !!q);   /* v161: the dashboard and profile card step aside while searching */
    if (!q) return;
    const hits = find(q);
    resultsBox.innerHTML = '';
    if (!hits.length) { resultsBox.append(el('div', 'vns-empty', 'No settings match “' + esc(input.value.trim()) + '”')); return; }
    hits.forEach(h => resultsBox.append(rowEl({ icon: (MENU.find(m => m[0] === h.page) || ADV.find(m => m[0] === h.page) || [])[1] || 'info', title: esc(h.title), sub: esc(h.pageTitle), onClick: () => { open(h.page); } })));
  }

  /* ---------------------------------------------------------
     the home menu
  --------------------------------------------------------- */
  /* v44: ordered like popular messengers. Everyday settings first; the rest sits under Advanced. */
  const MENU = [
    ['account', 'user', 'Account', 'Profile, passkey, log out'],
    ['privacy', 'lock', 'Privacy', 'Last seen, read receipts, app lock'],
    ['notifications', 'bell', 'Notifications', 'Alerts, sounds, vibration'],
    ['chats', 'chat', 'Chats', 'Wallpaper, message colours, media, backup'],
    ['music', 'music', 'Music', 'Suggestions, quality, downloads'],
    ['appearance', 'theme', 'Appearance', 'Theme, accent, mood effects, fonts'],
    ['accessibility', 'access', 'Accessibility', 'Text size, motion, screen'],
    ['storage', 'storage', 'Storage and data', 'Cache, connection, data saver'],
    ['about', 'info', 'Help and about', 'Health check, privacy policy, what’s new'],
    ['advanced', 'sparkle', 'Advanced', 'Together, AI assistant, efficiency tools, shortcuts']
  ];
  const ADV = [
    ['together', 'users', 'Watch and Listen Together', 'Shared playback and screen share'],
    ['colosseum', 'users', 'VN Colosseum', 'Games, bot level, invites'],
    ['jarvis', 'sparkle', 'AI assistant', 'Face, greetings, voice replies'],
    ['efficiency', 'sparkle', 'Efficiency tools', 'Filters, focus mode, battery and speed'],
    ['shortcuts', 'keyboard', 'Keyboard shortcuts', 'Command palette and hotkeys'],
    ['features', 'sparkle', 'Features', 'Everything VNmessenger can do'],
    ['health', 'gauge', 'App health check', 'Install, offline, storage, push status']
  ];
  let list;

  /* ---------------------------------------------------------
     build
  --------------------------------------------------------- */
  function build() {
    const host = $('profilePage');
    if (!host || $('vnSettingsShell')) return;

    /* grab the real controls BEFORE anything moves */
    const card = host.querySelector(':scope > .profile-card');
    const cardActions = card && card.querySelector('.profile-actions');
    const pick = id => $(id);
    const btn = {
      edit: pick('editProfileBtn'), share: pick('shareAppBtn'), install: pick('installAppBtn'), logout: pick('logoutBtn'),
      backup: pick('backupProfileBtn'), restore: pick('restoreProfileBtn'),
      exportS: pick('exportSettingsBtn'), importS: pick('importSettingsLabel'),
      sound: pick('soundEffectsToggle') && pick('soundEffectsToggle').closest('label'),
      mute: pick('muteWhileOpenToggle') && pick('muteWhileOpenToggle').closest('label')
    };
    const notifBox = pick('enableNotificationsBtn') && pick('enableNotificationsBtn').closest('.profile-actions');
    const storageBox = pick('freeUpMemoryBtn') && pick('freeUpMemoryBtn').closest('.profile-actions');
    const themeTabs = host.querySelector(':scope > .auth-tabs');
    const linkMode = pick('vn6LinkMode') && pick('vn6LinkMode').closest('label');
    const labels = [...host.querySelectorAll(':scope > .settings-section-label')];
    const labelBy = t => labels.find(l => l.textContent.trim().toLowerCase().startsWith(t));
    const changeLabel = labelBy("what's coming next");
    const changelog = host.querySelector(':scope > .changelog-list');

    shell = el('div', 'vns-shell'); shell.id = 'vnSettingsShell';
    home = el('div', 'vns-home');

    /* ---- profile row ---- */
    if (card) {
      card.classList.add('vns-profile');
      card.setAttribute('role', 'button'); card.setAttribute('tabindex', '0'); card.setAttribute('aria-label', 'Open account settings');
      if (cardActions) cardActions.remove();
      card.append(el('span', 'vns-chev', svg('chevron')));
      card.addEventListener('click', () => open('account'));
      card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open('account'); } });
      home.append(card);
    }

    /* ---- search ---- */
    const search = el('div', 'vns-search', `${svg('search')}<input type="search" placeholder="Search settings" aria-label="Search settings" autocomplete="off">`);
    home.append(search);
    resultsBox = el('div', 'vns-results'); resultsBox.hidden = true;
    list = el('div', 'vns-list');
    MENU.forEach(([id, icon, title, sub]) => list.append(rowEl({ icon, title, sub, onClick: () => open(id) })));
    home.append(list, resultsBox);
    /* v41: the Delete account row was removed from Settings on request. */
    search.querySelector('input').addEventListener('input', runSearch);

    shell.append(home);

    /* =====================================================
       ACCOUNT
    ===================================================== */
    const account = makePage('account', 'Account');
    account.group();
    if (btn.edit) account.add(btn.edit, { title: 'Edit profile', keywords: 'name bio photo avatar username' });
    /* v64: Passkeys row (always shown; its sub-text explains the state) */
    const pkRow = account.row({ icon: 'key', title: 'Passkeys', sub: 'Sign in with fingerprint, face or screen lock', keywords: 'passkey fingerprint face login security' });
    pkRow.id = 'vns64Passkeys';
    const pkSub = pkRow.querySelector('.vns-sub');
    let pkState = 'on';
    const pkRefresh = async () => {
      const P = window.VNPasskey;
      if (!P) { pkState = 'on'; return; }
      let sup = true, en = false;
      try { sup = P.supported ? !!(await P.supported()) : true; } catch (_) {}
      try { en = !!(await P.enabled()); } catch (_) {}
      pkState = !sup ? 'unsupported' : (!en ? 'off' : 'on');
      pkRow.classList.toggle('is-disabled', pkState !== 'on');
      pkRow.setAttribute('aria-disabled', String(pkState !== 'on'));
      if (pkSub) pkSub.textContent = pkState === 'unsupported' ? 'Not supported on this browser' : pkState === 'off' ? 'Turned off by the admin' : 'Sign in with fingerprint, face or screen lock';
    };
    pkRow.addEventListener('click', async () => {
      await pkRefresh();
      if (pkState === 'unsupported') return toast('This browser does not support passkeys.', 'error');
      if (pkState === 'off') return toast('Passkeys are turned off by the admin.', 'info');
      if (window.VNPasskey && window.VNPasskey.openManage) window.VNPasskey.openManage();
      else toast('Passkeys are still loading. Try again in a moment.', 'info');
    });
    account.onOpen = pkRefresh;
    account.group();
    if (btn.share) account.add(btn.share, { title: 'Share app', keywords: 'invite friend link' });
    if (btn.install) account.add(btn.install, { title: 'Install app', keywords: 'pwa home screen' });
    if (btn.logout) { account.group(); account.add(btn.logout, { title: 'Log out', keywords: 'sign out' }); }
    /* v64: account deletion (app stores and privacy law expect it). The dialog asks for the password; the server does the work. */
    const delRow = account.row({ icon: 'trash', title: 'Delete account', cls: 'danger', sub: 'Permanently remove your account, messages you sent and uploaded files', keywords: 'delete remove erase account data privacy gdpr',
      onClick: () => { if (window.VNQA && VNQA.openDeleteDialog) VNQA.openDeleteDialog(delRow); else toast('Not ready yet. Try again in a moment.'); } });
    delRow.id = 'vns64Delete';

    /* =====================================================
       PRIVACY
    ===================================================== */
    const priv = makePage('privacy', 'Privacy');
    const vis = [['everyone', 'Everyone'], ['contacts', 'My contacts'], ['nobody', 'Nobody']];
    const privState = {};
    let privLoaded = false;
    const privNote = el('p', 'vns-note', 'Loading your privacy settings…');
    const savePriv = async (key, value) => {
      try { await window.VNUpgrade.savePrivacy({ [key]: value }); privState[key] = value; return true; }
      catch (_) { toast('Could not save that privacy setting.', 'error'); return false; }
    };
    window.__vnPriv = { set: (k, v) => savePriv(k, v), get: k => privState[k], load: () => loadPriv() };   // v14: lets the AI tab change privacy options
    async function loadPriv() {
      if (privLoaded) return;
      try {
        if (!window.VNUpgrade || !window.VNUpgrade.loadPrivacy) throw new Error('unavailable');
        Object.assign(privState, await window.VNUpgrade.loadPrivacy());
        privLoaded = true; privNote.textContent = 'These choices are saved to your account.'; syncAll();
      } catch (_) { privNote.textContent = 'Sign in to change who can see your information.'; }
    }
    priv.heading('On this device');
    priv.sw({ icon: 'trash', title: 'Clear data on this device when I log out', sub: 'Removes chats, drafts and cached media of this account from this phone. Theme, font and language stay. Back up first if you want to keep a copy.', get: () => { try { return localStorage.getItem('vn_wipe_on_logout') !== '0'; } catch (_) { return true; } }, set: v => { try { localStorage.setItem('vn_wipe_on_logout', v ? '1' : '0'); } catch (_) {} }, keywords: 'logout wipe privacy shared phone clear' });
    priv.row({ icon: 'download', title: 'Back up my chats first', sub: 'Saves a file with your messages to this phone before you log out. The wipe above also removes the copy kept inside the app', keywords: 'backup export logout wipe download save chats', onClick: () => { if (window.VNv28 && VNv28.backupNow) VNv28.backupNow(true); else toast('Backup is still loading. Try again in a moment.'); } });
    priv.heading('Who can see my personal info');
    priv.select({ icon: 'eyeoff', title: 'Last seen', options: vis, get: () => privState.last_seen_visibility || 'everyone', set: v => savePriv('last_seen_visibility', v), keywords: 'online presence' });
    priv.select({ icon: 'user', title: 'Online status', options: vis, get: () => privState.online_visibility || 'everyone', set: v => savePriv('online_visibility', v), keywords: 'presence green dot' });
    priv.select({ icon: 'image', title: 'Profile photo and bio', options: vis, get: () => privState.profile_visibility || 'everyone', set: v => savePriv('profile_visibility', v), keywords: 'avatar about' });
    priv.heading('Messaging');
    priv.sw({ icon: 'chat', title: 'Read receipts', sub: 'Let people know when you have read their messages', get: () => privState.read_receipts !== false, set: v => savePriv('read_receipts', v), keywords: 'seen blue ticks' });
    priv.sw({ icon: 'chat', title: 'Typing indicator', sub: 'Show when you are typing', get: () => privState.typing_indicator !== false, set: v => savePriv('typing_indicator', v) });
    priv.sw({ icon: 'bell', title: 'Message preview in notifications', get: () => privState.notification_preview !== false, set: v => savePriv('notification_preview', v), keywords: 'hide content lock screen' });
    priv.raw(privNote);
    priv.heading('App lock');
    priv.sw({
      icon: 'lock', title: 'Lock VNmessenger with a PIN', sub: 'Ask for a PIN when you open the app', keywords: 'security passcode',
      get: () => X.lock.enabled(), set: v => v ? X.lock.enable() : X.lock.disable()
    });
    priv.select({
      icon: 'gauge', title: 'Lock after', hidden: () => !X.lock.enabled(), keywords: 'timeout auto-lock delay',
      options: [['0', 'Immediately'], ['60', 'After 1 minute'], ['900', 'After 15 minutes'], ['3600', 'After 1 hour']],
      get: () => String(X.get('lockSeconds')), set: v => { X.set('lockSeconds', Number(v)); }
    });
    const changePinRow = priv.row({ icon: 'lock', title: 'Change PIN', onClick: () => X.lock.change() });
    const lockNowRow = priv.row({ icon: 'lock', title: 'Lock now', sub: 'Ctrl/⌘ + Shift + L', onClick: () => X.lock.show() });
    syncers.push(() => { changePinRow.hidden = lockNowRow.hidden = !X.lock.enabled(); });
    priv.heading('Content protection');
    priv.sw({ icon: 'eyeoff', title: 'Blur photos and videos', sub: 'Media stays blurred in chats until you tap it', get: () => X.get('blurMedia'), set: v => X.set('blurMedia', v), keywords: 'hide sensitive media' });
    priv.sw({ icon: 'link', title: 'Confirm before opening links', sub: 'Ask first when a message link leaves VNmessenger', get: () => X.get('linkConfirm'), set: v => X.set('linkConfirm', v), keywords: 'safety phishing' });
    priv.select({
      icon: 'clip', title: 'Clear copied text', sub: 'Best effort — your browser may ask for permission', keywords: 'clipboard',
      options: [['0', 'Never'], ['30', 'After 30 seconds'], ['60', 'After 1 minute'], ['300', 'After 5 minutes']],
      get: () => String(X.get('clipboardClear')), set: v => { X.set('clipboardClear', Number(v)); }
    });
    priv.note('App lock and content protection apply to this device only. Your PIN is never sent to the server.');
    priv.onOpen = loadPriv;

    /* =====================================================
       CHATS
    ===================================================== */
    const chats = makePage('chats', 'Chats');
    chats.heading('Message colours');
    if (window.VN42 && window.VN42.bubbleUI) chats.raw(window.VN42.bubbleUI());
    chats.heading('Display');
    let WP = null; try { WP = typeof WALLPAPER_PRESETS !== 'undefined' ? WALLPAPER_PRESETS : null; } catch (_) {}
    if (WP) {
      const wp = el('div', 'vns-swatches');
      const current_ = () => { try { return localStorage.getItem('vnm_chat_wallpaper_default') || 'None'; } catch (_) { return 'None'; } };
      WP.forEach(p => {
        const b = el('button', 'vns-swatch', `<i style="--s:${p.image ? p.image.replace(/"/g, '&quot;') : 'none'}"></i><span>${esc(p.name)}</span>`);
        b.type = 'button'; b.dataset.name = p.name;
        b.addEventListener('click', () => {
          try { if (p.name === 'None') localStorage.removeItem('vnm_chat_wallpaper_default'); else localStorage.setItem('vnm_chat_wallpaper_default', p.name); } catch (_) {}
          try { if (typeof currentConversation !== 'undefined' && currentConversation && typeof applyWallpaper === 'function') applyWallpaper(currentConversation.id); } catch (_) {}   /* v97: an open chat changes at once */
          syncAll(); toast(p.name === 'None' ? 'Default wallpaper removed.' : `Default wallpaper: ${p.name}`, 'success');
        });
        wp.append(b);
      });
      syncers.push(() => wp.querySelectorAll('.vns-swatch').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.name === current_()))));
      chats.add(el('div', 'vns-row is-static', `<span class="vns-ico">${svg('image')}</span><span class="vns-txt"><span class="vns-title">Default wallpaper</span><span class="vns-sub">Used in every chat that has no wallpaper of its own</span></span>`), { title: 'Default wallpaper', keywords: 'background theme chat' });
      chats.raw(wp);
    }
    chats.note('Want a different look in just one chat? Open it, tap ⋮ and choose Chat wallpaper. Your default wallpaper follows your account to every device you sign in on. A wallpaper picked inside a chat is shared with the other person in it (you can turn that off in the wallpaper window). Photos stay on this device unless you share them with a chat.');
    chats.heading('Messages');
    chats.sw({ icon: 'code', title: 'Smart text', sub: 'Make emails, phone numbers, #hashtags and `code` tappable or styled', get: () => X.get('richText'), set: v => X.set('richText', v), keywords: 'links detect format' });
    if (linkMode) chats.add(linkMode, { title: 'Open links', keywords: 'browser in-app viewer' });
    chats.select({
      icon: 'gauge', title: 'Default playback speed', sub: 'For voice notes and videos in chats', keywords: 'audio video faster slower',
      options: [['0.75', '0.75×'], ['1', '1× (normal)'], ['1.25', '1.25×'], ['1.5', '1.5×'], ['2', '2×']],
      get: () => String(X.get('playbackSpeed')), set: v => { X.set('playbackSpeed', Number(v)); }
    });
    chats.sw({ icon: 'text', title: 'Character counter', sub: 'Show how long your message is while typing', get: () => X.get('counter'), set: v => X.set('counter', v) });
    chats.heading('Chat list');
    chats.select({
      icon: 'sort', title: 'Sort chats by', sub: 'How your chat list is ordered', keywords: 'order recent unread name pinned',
      options: [['pinned', 'Pinned, then recent'], ['recent', 'Recent activity'], ['unread', 'Unread first'], ['name', 'Name A to Z']],
      get: () => X.get('chatSort'), set: v => { X.set('chatSort', v); }
    });
    chats.sw({ icon: 'chat', title: 'Keep pinned chats at the top', get: () => X.get('chatPinTop'), set: v => X.set('chatPinTop', v), keywords: 'pin favourites' });
    chats.sw({ icon: 'bell', title: 'Show unread chats first', sub: 'Unread chats float above read ones in any order', get: () => X.get('chatUnreadFirst'), set: v => X.set('chatUnreadFirst', v), keywords: 'unread top' });
    chats.sw({ icon: 'chat', title: 'Show drafts in chat list', sub: 'Show "Draft: ..." instead of the last message while a message is unsent', get: () => X.get('showDrafts') !== false, set: v => X.set('showDrafts', v), keywords: 'draft unsent composer' });
    chats.select({
      icon: 'chat', title: 'Swipe left', sub: 'What a left swipe on a chat does', keywords: 'gesture action pin mute archive read reply',
      options: [['menu', 'All actions'], ['pin', 'Pin / unpin'], ['mute', 'Mute / unmute'], ['archive', 'Archive'], ['read', 'Mark as read'], ['reply', 'Open chat'], ['none', 'Nothing']],
      get: () => X.get('swipeLeft'), set: v => X.set('swipeLeft', v)
    });
    chats.select({
      icon: 'chat', title: 'Swipe right', sub: 'What a right swipe on a chat does', keywords: 'gesture action pin mute archive read reply',
      options: [['none', 'Nothing'], ['menu', 'All actions'], ['pin', 'Pin / unpin'], ['mute', 'Mute / unmute'], ['archive', 'Archive'], ['read', 'Mark as read'], ['reply', 'Open chat']],
      get: () => X.get('swipeRight'), set: v => X.set('swipeRight', v)
    });
    chats.heading('Chat backup');
    chats.group();
    if (btn.backup) chats.add(btn.backup, { title: 'Backup messages', keywords: 'export save download' });
    if (btn.restore) chats.add(btn.restore, { title: 'Restore local backup', keywords: 'import' });

    /* =====================================================
       MUSIC  (v64)
    ===================================================== */
    const mu = makePage('music', 'Music');
    const SA = () => window.VNSaavn;
    mu.heading('Home and suggestions');
    mu.select({
      icon: 'music', title: 'Suggestions based on', sub: 'What the Suggested tab and autoplay learn from', keywords: 'recommend mood genre artist',
      options: [['type', 'Mood and genre'], ['typeArtist', 'Mood, genre and artists'], ['search', 'Only what I search']],
      get: () => X.get('musicSuggestBy'), set: v => { X.set('musicSuggestBy', v); }
    });
    mu.select({
      icon: 'music', title: 'Autoplay style', sub: 'What plays when your queue ends', keywords: 'radio queue next',
      options: [['smart', 'Smart mix (recommended)'], ['mood', 'Same mood'], ['genre', 'Same genre'], ['similar', 'Similar songs']],
      get: () => X.get('musicAutoplay'), set: v => { X.set('musicAutoplay', v); }
    });
    mu.sw({ icon: 'music', title: 'AI-built queues', sub: 'Let AI order the next songs for radio and autoplay. Every song is checked as playable first', get: () => X.get('musicAiQueue') !== false, set: v => X.set('musicAiQueue', !!v), keywords: 'ai queue autoplay radio smart next songs' });
    mu.sw({ icon: 'music', title: 'Made for you shelves', sub: 'Daily Mix, Discover Weekly and more on Music > For you. Off hides them; autoplay still learns on this device', get: () => X.get('musicMadeForYou') !== false, set: v => { X.set('musicMadeForYou', !!v); try { window.VNProReco && VNProReco.sync(); } catch (_) {} }, keywords: 'daily mix discover weekly on repeat rewind home shelves recommendations hide' });
    mu.select({
      icon: 'music', title: 'Songs from one artist in a queue', sub: 'Keeps generated queues varied', keywords: 'variety repeat',
      options: [['1', 'Up to 1'], ['2', 'Up to 2'], ['3', 'Up to 3'], ['4', 'Up to 4'], ['6', 'Up to 6']],
      get: () => String(X.get('musicArtistCap')), set: v => { X.set('musicArtistCap', Number(v)); }
    });
    mu.heading('Home languages');
    const langBox = el('div', 'vns-swatches');
    const langList = () => (SA() && SA().LANGS) || ['Telugu', 'Hindi', 'Tamil', 'Kannada', 'Malayalam', 'English', 'Punjabi', 'Bengali', 'Marathi'];
    /* v135: the language you play / like most comes first */
    const likedFirst = a => { let top = []; try { top = (window.VNTaste && VNTaste.langs()) || []; } catch (_) {} return a.slice().sort((x, y) => { const i = top.indexOf(x), j = top.indexOf(y); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j); }); };
    langBox.classList.add('vns-chips');
    likedFirst(langList()).forEach(l => {
      const b = el('button', 'vns-swatch vns-chip', `<span>${esc(l)}</span>`); b.type = 'button'; b.dataset.name = l;
      b.addEventListener('click', () => {
        const cur = (X.get('musicLangs') || []).slice(); const i = cur.indexOf(l);
        if (i >= 0) cur.splice(i, 1); else cur.push(l);
        X.set('musicLangs', cur); syncAll();
      });
      langBox.append(b);
    });
    syncers.push(() => { const cur = X.get('musicLangs') || []; langBox.querySelectorAll('.vns-swatch').forEach(b => b.setAttribute('aria-pressed', String(cur.includes(b.dataset.name)))); });
    mu.raw(langBox);
    mu.note('Pick one or more. With none selected, the Suggested tab uses your usual language.');
    mu.heading('Quality');
    mu.select({
      icon: 'gauge', title: 'Streaming quality', keywords: 'bitrate data kbps',
      options: [['auto', 'Automatic'], ['96', 'Data saver (96 kbps)'], ['160', 'Normal (160 kbps)'], ['320', 'High (320 kbps)']],
      get: () => String(X.get('musicStreamQ')), set: v => { X.set('musicStreamQ', v); }
    });
    mu.heading('Player');
    mu.select({ icon: 'music', title: 'Player theme', sub: 'Also on the palette button at the top of the player. Each theme looks different in glass mode and normal mode.', keywords: 'player look professional animated glow vibe background effects',
      options: [['pro', 'Professional'], ['vibe', 'Mood glow (animated)'], ['frost', 'Frost'], ['poster', 'Poster'], ['vinyl', 'Vinyl'], ['mono', 'Minimal'], ['tint', 'Song colour'], ['dusk', 'Dusk']], get: () => { try { return VNX.get('musicLook') || 'pro'; } catch (_) { return 'pro'; } }, set: v => { try { VNX.set('musicLook', v); window.dispatchEvent(new Event('vn-music-look')); } catch (_) {} } });
    mu.sw({ icon: 'music', title: 'Convert downloads to MP3', sub: 'Off (faster): M4A/AAC songs are saved as they are, in original quality. On: every download is converted to MP3 on this device, which takes longer', keywords: 'download mp3 convert m4a', get: () => X.get('musicDlMp3') === true, set: v => X.set('musicDlMp3', !!v) });
    mu.heading('Source and engine');
    mu.select({ icon: 'music', title: 'Music source', sub: 'JioSaavn is the default and the most reliable. YouTube lists can be slow or blocked on some networks.', keywords: 'youtube music jiosaavn source provider',
      options: [['saavn', 'JioSaavn only (most reliable)'], ['mix', 'YouTube lists + JioSaavn playback'], ['ytm', 'YouTube Music (lists and playback)']], get: () => { try { const v = localStorage.getItem('vn_music_source'); return v === 'mix' || v === 'ytm' ? v : 'saavn'; } catch (_) { return 'saavn'; } }, set: v => { window.VNYTM && VNYTM.setSource(v); } });
    mu.row({ icon: 'gauge', title: 'Proxy address', sub: (() => { try { return localStorage.getItem('vn_ytm_proxy') || 'This site (built in)'; } catch (_) { return 'This site (built in)'; } })(), keywords: 'proxy home server youtube music address termux tunnel',
      onClick: () => { if (window.VNYTM && VNYTM.proxyDialog) VNYTM.proxyDialog(() => toast('Proxy address saved', 'success')); } });
    mu.row({ icon: 'gauge', title: 'Fix playback', sub: 'Songs not playing? Step-by-step help', keywords: 'fix error bot check youtube blocked not playing help',
      onClick: () => { if (window.VNYTM && VNYTM.helpDialog) VNYTM.helpDialog(); } });
    mu.row({ icon: 'gauge', title: 'Playback engine', sub: window.VNYTM ? VNYTM.engineLabel() : 'Auto (Try Both)', keywords: 'engine innertube newpipe bravepipe potoken stream',
      onClick: () => { if (window.VNYTM) VNYTM.engineDialog(() => toast('Playback engine: ' + VNYTM.engineLabel(), 'success')); } });
    mu.select({ icon: 'download', title: 'Download format', sub: 'NewPipe style: pick the audio stream that is saved', keywords: 'download m4a webm opus aac newpipe',
      options: [['auto', 'Best for this phone'], ['m4a', 'M4A (AAC)'], ['webm', 'WebM (Opus)']], get: () => (window.VNYTM ? VNYTM.dlFormat() : 'auto'), set: v => { window.VNYTM && VNYTM.setDlFormat(v); } });
    mu.heading('Content');
    mu.sw({ icon: 'eyeoff', title: 'Hide explicit songs', get: () => X.get('musicHideExplicit'), set: v => X.set('musicHideExplicit', v), keywords: 'clean adult' });
    mu.sw({ icon: 'music', title: 'Keep screen on while playing', get: () => X.get('musicKeepAwake'), set: v => X.set('musicKeepAwake', v), keywords: 'wake lock awake display battery' });
    mu.select({ icon: 'music', title: 'Music look', sub: 'Echo: tonal colours from the cover, floating mini player, big play button', options: [['echo', 'Echo'], ['classic', 'Classic']], get: () => (window.VNUI134 ? VNUI134.get('music') : 'echo'), set: v => { window.VNUI134 && VNUI134.set('music', v); }, keywords: 'echo look theme player style' });
    mu.heading('Playback safety');
    mu.sw({ icon: 'music', title: 'Resume after interruptions', sub: 'A call, another app or the browser paused it? Carry on automatically', get: () => X.get('musicGuardResume'), set: v => X.set('musicGuardResume', v), keywords: 'interrupt resume call pause background reliable' });
    mu.sw({ icon: 'music', title: 'Notify me when music stops', sub: 'A “Music paused · Resume” notification if resuming did not work', get: () => X.get('musicInterruptAlert'), set: v => X.set('musicInterruptAlert', v), keywords: 'notification alert paused' });
    mu.sw({ icon: 'music', title: 'Backup now-playing notification', sub: 'Prev / Play / Next card for devices that show no media controls', get: () => X.get('musicBackupNote'), set: v => X.set('musicBackupNote', v), keywords: 'notification controls lock screen media' });
    mu.sw({ icon: 'music', title: 'Song name in the tab title', get: () => X.get('musicTitleTicker'), set: v => X.set('musicTitleTicker', v), keywords: 'title tab desktop' });
    mu.group();
    mu.row({
      icon: 'reset', title: 'Forget what I played', sub: 'Clears what suggestions learn from', keywords: 'clear history interest reset',
      onClick: () => { try { localStorage.removeItem('vn_saavn_interest'); Object.keys(localStorage).filter(k => k.indexOf('vn_saavn_') === 0).forEach(k => localStorage.removeItem(k)); } catch (_) {} toast('Suggestion history cleared.', 'success'); }
    });
    mu.row({
      icon: 'reset', title: 'Reset my music taste', cls: 'danger', sub: 'Clears what Made for you and smart autoplay learned from your plays, skips and likes on this device', keywords: 'recommendations forget history learning daily mix discover reset taste',
      onClick: async () => {
        if (!window.VNProReco) return toast('Music suggestions are still loading. Try again in a moment.', 'warning');
        if (await X.confirmDialog({ title: 'Reset your music taste?', body: 'Made for you, Daily Mix, Discover Weekly and smart autoplay start fresh, as if you had just installed the app. Your playlists, favourites and downloads are not touched.', ok: 'Reset', danger: true })) { try { VNProReco.reset(); } catch (_) {} toast('Music taste reset.', 'success'); }
      }
    });

    /* =====================================================
       TOGETHER  (listen / watch / screen share)
    ===================================================== */
    const TG = window.VNTogether && window.VNTogether.settings;
    if (TG) {
      const tg = makePage('together', 'Together');
      const g = k => () => TG.get(k);
      const st = k => v => { TG.set(k, v); };
      tg.heading('Requests');
      tg.sw({ icon: 'bell', title: 'Show request pop-ups', sub: 'Get an Accept / Decline banner when someone invites you', get: g('showRequests'), set: st('showRequests'), keywords: 'invite listen watch share popup' });
      tg.sw({ icon: 'bell', title: 'Request sound', sub: 'Play a short chime for an incoming request', get: g('requestSound'), set: st('requestSound') });
      tg.heading('Listen & watch');
      tg.range({ icon: 'gauge', title: 'Default volume', min: 0, max: 300, step: 5, get: () => TG.get('volume'), set: v => TG.set('volume', v), fmt: v => v + '%' });
      tg.sw({ icon: 'link', title: 'Keep playing what’s next', sub: 'When the queue ends, carry on with related YouTube videos', get: g('autoNext'), set: st('autoNext'), keywords: 'autoplay suggestions playlist related next' });
      tg.sw({ icon: 'users', title: 'Let everyone control playback', sub: 'Default for sessions you start — play, pause, seek and add links', get: g('guestsControl'), set: st('guestsControl'), keywords: 'permissions guests' });
      tg.sw({ icon: 'users', title: 'Let my friend add songs', sub: 'Default for sessions you start — a friend can add links to the shared queue; you still control playback', get: g('guestsAdd'), set: st('guestsAdd'), keywords: 'jam queue guests add songs' });
      tg.select({
        icon: 'gauge', title: 'Sync tolerance', sub: 'How far playback may drift before it jumps back in sync', keywords: 'drift lag',
        options: [['0.6', 'Tight — 0.6 s'], ['1.2', 'Balanced — 1.2 s'], ['2.5', 'Relaxed — 2.5 s']],
        get: () => String(TG.get('syncTolerance')), set: v => { TG.set('syncTolerance', Number(v)); }
      });
      tg.note('YouTube, Vimeo and direct audio/video links stay frame-synced. Instagram, TikTok, Facebook and Dailymotion don’t allow it — everyone opens the same reel, and Screen share is the way to watch those in perfect sync.');
      tg.heading('Screen share');
      tg.select({
        icon: 'expand', title: 'Quality', sub: 'Higher quality needs a faster connection', keywords: 'resolution fps bitrate',
        options: [['720p30', '720p · 30 fps (data saver)'], ['1080p30', '1080p · 30 fps'], ['1080p60', '1080p · 60 fps (smooth motion)'], ['auto', 'Automatic']],
        get: () => TG.get('shareQuality'), set: v => { TG.set('shareQuality', v); }
      });
      tg.sw({ icon: 'vibrate', title: 'Share system audio', sub: 'Include sound from the tab or screen (Chrome / Edge on desktop)', get: g('shareAudio'), set: st('shareAudio'), keywords: 'sound' });
      tg.sw({ icon: 'motion', title: 'Allow viewers to point', sub: 'Show a laser pointer when someone points at your shared screen', get: g('allowPointer'), set: st('allowPointer'), keywords: 'laser cursor' });
      tg.note('A website can’t take control of another computer, so viewers watch and point but can’t click or type on your screen.');
      tg.heading('Chat while together');
      tg.sw({ icon: 'chat', title: 'Floating chat messages', sub: 'Show new messages over the video from the bottom', get: g('floatingChat'), set: st('floatingChat') });
      tg.select({
        icon: 'gauge', title: 'Message stays for', sub: 'How long a floating message is shown', keywords: 'fade',
        options: [['4', '4 seconds'], ['8', '8 seconds'], ['15', '15 seconds']],
        get: () => String(TG.get('chatFade')), set: v => { TG.set('chatFade', Number(v)); }
      });
      tg.heading('Connection');
      const net = el('div', 'vntg-set-field vn30-relay-status');
      net.innerHTML = '<div class="vn30-relay-copy"><b>Network relay</b><p>Relay credentials are not entered into the general Settings screen. Existing device-local relay configuration is preserved; new deployment-managed relay settings should be configured by the app administrator.</p></div><button type="button" class="vn30-secondary-btn" id="vntgCheckRelaySupport">Check browser support</button><small id="vntgRelayStatus" role="status">Not checked</small>';
      net.querySelector('#vntgCheckRelaySupport').addEventListener('click', () => {
        const supported = !!(window.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
        net.querySelector('#vntgRelayStatus').textContent = supported ? 'WebRTC supported by this browser. Network reachability still depends on STUN/TURN configuration.' : 'This browser lacks one or more required WebRTC capabilities.';
      });
      tg.raw(net);
      tg.note('Screen share and calls connect device-to-device using WebRTC. Browser support does not guarantee every carrier or Wi-Fi network permits a direct connection.');
      tg.group();
      tg.row({ icon: 'reset', title: 'Reset Together settings', sub: 'Restore the defaults above', onClick: () => { TG.reset(); syncAll(); toast('Together settings reset.', 'success'); } });
    }

    /* v97: VN Colosseum (games) */
    /* same keys and rules as VNColosseum.settings (that file loads later, so the page reads the keys itself) */
    const CG = (() => {
      const DEFC = { req: '1', lvl: '2', sound: '1', ask: '1' };
      return {
        get: k => { let v = DEFC[k]; try { const x = localStorage.getItem('vn_col_' + k); if (x != null) v = x; } catch (_) {} return k === 'lvl' ? Math.min(3, Math.max(1, +v || 2)) : v !== '0'; },
        set: (k, v) => { try { localStorage.setItem('vn_col_' + k, k === 'lvl' ? String(v) : (v ? '1' : '0')); } catch (_) {} },
        reset: () => { Object.keys(DEFC).forEach(k => { try { localStorage.removeItem('vn_col_' + k); } catch (_) {} }); }
      };
    })();
    {
      const cg = makePage('colosseum', 'VN Colosseum');
      cg.heading('Invites');
      cg.sw({ icon: 'bell', title: 'Show game invites in chat', sub: 'Game requests from friends appear as a card with Join', get: () => CG.get('req'), set: v => { CG.set('req', v); }, keywords: 'games requests invite cards' });
      cg.heading('Playing');
      cg.select({ icon: 'gauge', title: 'Default bot level', sub: 'Used when you play against bots or fill an empty seat', keywords: 'difficulty easy normal hard ai',
        options: [['1', 'Easy'], ['2', 'Normal'], ['3', 'Hard']], get: () => String(CG.get('lvl')), set: v => { CG.set('lvl', Number(v)); } });
      cg.sw({ icon: 'vibrate', title: 'Vibrate on your turn', sub: 'A short buzz when it becomes your move or the game ends', get: () => CG.get('sound'), set: v => { CG.set('sound', v); }, keywords: 'haptic sound turn' });
      cg.sw({ icon: 'info', title: 'Ask before leaving a game', sub: 'Show a confirmation before you resign or cancel a match', get: () => CG.get('ask'), set: v => { CG.set('ask', v); }, keywords: 'resign confirm leave' });
      cg.note('Matches and moves are saved to your account, so you can carry on from any device. Finished games are cleaned up automatically.');
      cg.group();
      cg.row({ icon: 'reset', title: 'Forget my last game setup', sub: 'Players, mode and level are no longer pre-selected', onClick: () => { try { localStorage.removeItem('vn_col_last'); } catch (_) {} toast('Done.', 'success'); } });
      cg.row({ icon: 'reset', title: 'Reset Colosseum settings', sub: 'Restore the defaults above', onClick: () => { CG.reset(); syncAll(); toast('Colosseum settings reset.', 'success'); } });
      cg.row({ icon: 'users', title: 'Open VN Colosseum', sub: 'Pick a game', onClick: () => { try { if (window.VNColosseum) window.VNColosseum.open(); else toast('VN Colosseum is still loading. Try again.'); } catch (_) {} } });
    }

    /* =====================================================
       NOTIFICATIONS
    ===================================================== */
    /* v39.3: Jarvis settings (the face, greetings and voice replies all read these keys; vn-jarvis.js listens for "vnj:settings") */
    {
      const jl = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
      const js = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} try { document.dispatchEvent(new CustomEvent('vnj:settings')); } catch (_) {} return true; };
      const jv = pg => {
        pg.heading('Appearance');
        pg.row({ icon: 'sparkle', title: 'Customise face and name', sub: 'Colour, eyes, accessories, blush and what to call me', keywords: 'jarvis avatar look cute theme', onClick: () => { try { window.VNFace.openEditor(); } catch (_) { toast('The face editor is still loading. Try again in a moment.'); } } });
        pg.heading('Floating face');
        pg.sw({ icon: 'sparkle', title: 'Show the Jarvis face', sub: 'The small round face you can drag. Tap to open Jarvis, hold for a menu', get: () => jl('vnj_face') !== '0', set: v => js('vnj_face', v ? '1' : '0'), keywords: 'jarvis assistant bubble hide' });
        pg.sw({ icon: 'bell', title: 'Greetings', sub: 'Occasional hello bubbles and unread-chat reminders', get: () => jl('vnj_greet') !== '0', set: v => js('vnj_greet', v ? '1' : '0'), keywords: 'jarvis hello bubble' });
        pg.heading('Voice');
        pg.sw({ icon: 'vibrate', title: 'Speak replies aloud', sub: 'In Talk live, Jarvis reads its answers out loud', get: () => jl('vnj_speak') !== '0', set: v => js('vnj_speak', v ? '1' : '0'), keywords: 'jarvis voice speech talk' });
        pg.select({
          icon: 'chat', title: 'Voice language', sub: 'Language used to listen and speak. Chrome, Edge and Safari only', keywords: 'jarvis speech recognition',
          options: [['', 'Automatic (device language)'], ['en-US', 'English (US)'], ['en-IN', 'English (India)'], ['en-GB', 'English (UK)'], ['hi-IN', 'Hindi'], ['te-IN', 'Telugu'], ['ta-IN', 'Tamil']],
          get: () => jl('vnj_lang') || '', set: v => js('vnj_lang', v)
        });
        pg.heading('Backup AI gateway');
        {
          const G = () => window.VNGateway, ask = (title, value, ph) => (window.VNUI && VNUI.prompt) ? VNUI.prompt({ title, value: value || '', confirmText: 'Save', placeholder: ph || '' }) : Promise.resolve(window.prompt(title, value || ''));
          pg.sw({ icon: 'sparkle', title: 'Use a backup AI gateway', sub: 'Only used if the built-in AI cannot answer. Works with FreeLLMAPI, OmniRoute or any OpenAI-compatible router', get: () => !!(G() && G().get().on), set: v => { if (!G()) return false; if (v && !G().valid(G().get().url)) { toast('Set a valid https address first.'); return false; } G().set({ on: !!v }); return true; }, keywords: 'ai gateway openai router freellmapi omniroute backup' });
          pg.row({ icon: 'link', title: 'Gateway address', sub: 'https://your-router.example.com (the /v1 part is added for you)', keywords: 'ai gateway url', onClick: async () => { const v = await ask('Gateway address', G() && G().get().url, 'https://…'); if (v == null) return; if (v && !G().valid(v)) return toast('Use an https address (or http://localhost).'); G().set({ url: String(v).trim() }); toast('Saved'); } });
          pg.row({ icon: 'key', title: 'Gateway key', sub: 'Stored only on this device', keywords: 'ai gateway key token', onClick: async () => { const v = await ask('Gateway key', '', 'Paste the router’s API key'); if (v == null) return; G().set({ key: String(v).trim() }); toast('Saved'); } });
          pg.row({ icon: 'sparkle', title: 'Model', sub: 'Leave empty to let the router choose (auto)', keywords: 'ai gateway model', onClick: async () => { const v = await ask('Model name', G() && G().get().model, 'auto'); if (v == null) return; G().set({ model: String(v).trim() }); toast('Saved'); } });
          pg.row({ icon: 'check', title: 'Test connection', sub: 'Sends one tiny request', keywords: 'ai gateway test', onClick: async () => { try { const ms = await G().test(); toast('Gateway works (' + ms + ' ms)'); } catch (e) { toast('Gateway test failed: ' + (e && e.message || 'error')); } } });
        }
        pg.note('Voice uses your browser’s built-in speech. Firefox doesn’t support it. Messages Jarvis schedules are only delivered if the cleanup-jobs scheduled function is running on your server.');
      };
      jv(makePage('jarvis', 'Jarvis'));
    }

    const actionRow = (button, title, sub, icon) => {
      if (!button) return null;
      button.type = 'button'; button.className = 'vns-row';
      button.setAttribute('aria-label', title);
      button.innerHTML = `<span class="vns-ico">${svg(icon)}</span><span class="vns-txt"><span class="vns-title">${esc(title)}</span><span class="vns-sub">${esc(sub)}</span></span><span class="vns-end">${svg('chevron')}</span>`;
      return button;
    };
    const actionStatus = node => {
      if (!node) return null;
      node.className = 'vns-note vns-action-status'; node.style.padding = '0';
      node.setAttribute('role', 'status'); node.setAttribute('aria-live', 'polite');
      return node;
    };
    const notif = makePage('notifications', 'Notifications');
    if (notifBox) {
      notif.heading('Alerts');
      const group = el('div', 'vns-group'), nstatus = actionStatus(notifBox.querySelector('#notificationStatus'));
      const nbtn = actionRow(pick('enableNotificationsBtn'), 'Enable browser notifications', 'Allow message and call alerts from this browser', 'bell');
      if (nbtn) group.append(nbtn);
      notifBox.remove(); notif.raw(group); if (nstatus) notif.raw(nstatus);
      index.push({ page: 'notifications', pageTitle: 'Notifications', title: 'Enable browser notifications', sub: 'Allow message and call alerts from this browser', keywords: 'push alerts permission test repair' });
    }
    notif.heading('Sounds and vibration');
    notif.group();
    if (btn.sound) notif.add(btn.sound, { title: 'Sound effects', keywords: 'audio beep' });
    if (btn.mute) notif.add(btn.mute, { title: 'Mute notifications while app is open', keywords: 'duplicate focus' });
    notif.sw({ icon: 'vibrate', title: 'Haptic feedback', sub: 'Short vibration on taps and gestures, where your device allows', get: () => X.get('haptics'), set: v => X.set('haptics', v), keywords: 'vibrate vibration' });
    notif.select({ icon: 'vibrate', title: 'Vibration strength', options: [['light', 'Light'], ['normal', 'Normal'], ['strong', 'Strong']], get: () => X.get('hapticLevel') || 'normal', set: v => X.set('hapticLevel', v), keywords: 'vibrate haptic strength light strong' });

    /* =====================================================
       APPEARANCE
    ===================================================== */
    const look = makePage('appearance', 'Appearance');
    if (window.VNI18N) { look.heading('Language'); look.select({ icon: 'chat', title: 'Interface language', sub: 'Changing it reloads the app. Your messages stay as written', keywords: 'language hindi telugu tamil english translate', options: VNI18N.options, get: () => VNI18N.get(), set: v => VNI18N.set(v) }); }
    look.heading('Theme');
    if (themeTabs) { look.group(); look.add(themeTabs, { title: 'Theme: light, dark, glass or system', keywords: 'dark mode light night glass frosted transparent blur liquid' }); }
    { const gr = document.querySelector('[data-glass-row]'); if (gr) look.add(gr, { title: 'Glass style: dark or light glass, frost strength', keywords: 'glass frost blur transparent liquid' }); }   /* v38: same group as the theme tabs, so it is always right under them */
    look.heading('Accent colour');
    const PALETTES = [['default', 'Default', '#5865F2'], ['ocean', 'Ocean', '#1597d4'], ['indigo', 'Indigo', '#6957e8'], ['matcha', 'Matcha', '#4d8b63'], ['sakura', 'Sakura', '#d45b88'], ['amoled', 'AMOLED', '#000000'], ['glass', 'Frost menus', '#8ea0ff'], ['insta', 'Insta', '#e1306c'], ['sunset', 'Sunset', '#f4623a'], ['violet', 'Violet', '#8b5cf6'], ['aurora', 'Aurora', '#14b8a6'], ['graphite', 'Graphite', '#475569'], ['ruby', 'Ruby', '#dc2626'], ['forest', 'Forest', '#15803d'], ['coral', 'Coral', '#fb6f5c'], ['gold', 'Gold', '#d99a06'], ['mocha', 'Mocha', '#9a6b4f'], ['mint', 'Mint', '#10b981'], ['lavender', 'Lavender', '#9b87f5'], ['sky', 'Sky', '#38bdf8'], ['berry', 'Berry', '#a21caf'], ['lime', 'Lime', '#65a30d'], ['midnight', 'Midnight', '#4f8cff'], ['nord', 'Nord', '#5e81ac'], ['dracula', 'Dracula', '#bd93f9'], ['cyber', 'Cyber', '#22d3ee'], ['sepia', 'Sepia', '#a0522d']];
    const chips = el('div', 'vns-chips');
    PALETTES.forEach(([id, name, color]) => {
      const c = el('button', 'vns-chip', `<i style="--c:${color}"></i>${name}`);
      c.type = 'button'; c.dataset.id = id;
      c.addEventListener('click', () => {
        X.set('palette', id);
        if (id === 'amoled' && document.documentElement.getAttribute('data-theme') !== 'dark') { const d = document.querySelector('[data-theme-option="dark"]'); if (d) d.click(); }
      });
      chips.append(c);
    });
    syncers.push(() => chips.querySelectorAll('.vns-chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.id === X.get('palette')))));
    look.raw(chips);
    index.push({ page: 'appearance', pageTitle: 'Appearance', title: 'Accent colour', sub: '', keywords: 'palette ocean indigo matcha sakura amoled glass insta sunset violet aurora graphite ruby forest coral gold mocha mint lavender sky berry lime midnight nord dracula cyber sepia colour color theme' });
    look.heading('Style, icons and widgets');
    { const U = () => window.VNUI134;
      look.select({ icon: 'palette', title: 'Interface style', sub: 'Nothing: black and white with one red accent, dot-matrix type, pill buttons', options: [['default', 'VNmessenger'], ['nothing', 'Nothing']], get: () => (U() ? U().get('skin') : 'default'), set: v => { U() && U().set('skin', v); }, keywords: 'nothing skin dot matrix red monochrome style look' });
      look.row({ icon: 'palette', title: 'Icon studio', sub: 'Icon style (line, dots, duo, bold), weight, size, colour and bottom-bar emoji', onClick: () => { U() ? U().studio() : 0; }, keywords: 'icons customise customize icon pack stroke emoji dots' });
      look.sw({ icon: 'chat', title: 'Home widgets', sub: 'Clock + weather, now playing and quick actions above your chats', get: () => !!(U() && U().get('widgets')), set: v => { U() && U().set('widgets', v); }, keywords: 'widgets home clock weather now playing' });
      look.select({ icon: 'palette', title: 'Glass quality', sub: 'Auto lowers it by itself on slow phones. Light = least battery', options: [['auto', 'Auto'], ['rich', 'Rich'], ['balanced', 'Balanced'], ['lite', 'Light']], get: () => (window.VNGlass ? VNGlass.quality() : 'auto'), set: v => { window.VNGlass && VNGlass.setQuality(v); }, keywords: 'glass blur performance battery smooth fast' }); }
    look.note('AMOLED uses true black in dark theme to save battery on OLED screens. Frost menus adds a frosted look to menus and dialogs (for a full glass look choose Theme → Glass). Midnight, Nord, Dracula, Cyber and Mocha also tint the whole app in dark theme; Sepia gives a warm paper look in light theme.');

    /* =====================================================
       EFFICIENCY TOOLS (v39) — everything is stored on this phone only
    ===================================================== */
    const eff = makePage('efficiency', 'Efficiency tools');
    const B = window.VN39;
    if (B) {
      eff.heading('Chats');
      eff.group();
      eff.sw({ icon: 'chat', title: 'Filter chips', sub: 'All · Unread · Online chips and a jump-to-next-unread button above your chats', get: () => B.get('chips'), set: v => B.set('chips', v), keywords: 'unread online filter next' });
      eff.sw({ icon: 'chat', title: 'Compact lists', sub: 'Tighter rows so more chats and songs fit on the screen', get: () => B.get('compact'), set: v => B.set('compact', v), keywords: 'dense small density' });
      eff.sw({ icon: 'bell', title: 'Unread count in the tab title and app icon', sub: 'Shows (3) in the browser tab and a badge on the installed app', get: () => B.get('badge'), set: v => B.set('badge', v), keywords: 'badge title count' });
      eff.heading('Focus');
      eff.group();
      eff.row({ icon: 'bell', title: 'Focus mode', sub: 'Hides unread dots and badges for 30 min, 1 h or 2 h (tap again to extend or stop)', onClick: () => { B.cycleFocus(); syncAll(); }, keywords: 'quiet do not disturb' });
      eff.heading('Speed and battery');
      eff.group();
      eff.sw({ icon: 'storage', title: 'Load images only when needed', sub: 'Pictures far down a long chat load when you scroll to them', get: () => B.get('lazy'), set: v => B.set('lazy', v), keywords: 'images lazy data' });
      eff.sw({ icon: 'storage', title: 'Pause animations when idle', sub: 'After 45 seconds without touching the screen all animations stop until you touch again', get: () => B.get('idle'), set: v => B.set('idle', v), keywords: 'battery idle animation' });
      eff.sw({ icon: 'access', title: 'Back-to-top button', sub: 'Appears when you scroll up a long list', get: () => B.get('top'), set: v => B.set('top', v), keywords: 'scroll top' });
      eff.heading('Keyboard');
      eff.group();
      eff.sw({ icon: 'keyboard', title: 'Extra shortcuts', sub: '/ search · Alt+U next unread · Alt+F focus mode · Alt+T back to top · Ctrl/Cmd+K for every action', get: () => B.get('keys'), set: v => B.set('keys', v), keywords: 'hotkeys keyboard' });
      eff.note('These tools only change how this phone shows things. Nothing is sent to the server.');
      syncers.push(() => {});
    } else {
      eff.note('Efficiency tools are loading — reopen this page in a moment.');
    }

    /* =====================================================
       ACCESSIBILITY
    ===================================================== */

    const acc = makePage('accessibility', 'Accessibility');
    acc.heading('Text and layout');
    acc.range({ icon: 'text', title: 'Text size (whole app)', min: 0.85, max: 2, step: 0.05, get: () => parseFloat(document.documentElement.style.getPropertyValue('--vn-font-scale')) || X.get('fontScale'), set: v => X.set('fontScale', v), fmt: v => Math.round(v * 100) + '%' });
    index.push({ page: 'accessibility', pageTitle: 'Accessibility', title: 'Text size (whole app)', sub: '', keywords: 'font bigger smaller zoom' });
    acc.select({
      icon: 'layout', title: 'Message spacing', keywords: 'density compact',
      options: [['compact', 'Compact'], ['comfortable', 'Comfortable'], ['spacious', 'Spacious']],
      get: () => X.get('density'), set: v => { X.set('density', v); }
    });
    acc.heading('Motion');
    acc.sw({
      icon: 'motion', title: 'Reduce motion', sub: 'Minimise animations and transitions', keywords: 'animation',
      get: () => X.motionReduced(), set: v => X.set('reducedMotion', v)
    });
    acc.sw({ icon: 'motion', title: 'Decorative effects', sub: 'Falling hearts, rain and other background effects, festival screens and congratulation pop-ups. Off keeps the app clean and professional', keywords: 'effects particles confetti festival achievements decorative professional',
      get: () => X.get('x_decor') === true, set: v => X.set('x_decor', !!v) });
    acc.heading('Speed and animations');
    const V34 = () => window.VN34 || { get: () => 'auto', set: () => false };
    acc.select({ icon: 'motion', title: 'Performance mode', sub: 'Battery saver removes blur, shadows and extra motion', keywords: 'speed lag fast battery lite smooth slow',
      options: [['auto', 'Auto (recommended)'], ['full', 'Full effects'], ['lite', 'Battery saver']], get: () => V34().get('perf'), set: v => V34().set('perf', v) });
    acc.sw({ icon: 'motion', title: 'App animations', sub: 'Page, list, message and button motion', keywords: 'animation transitions motion',
      get: () => V34().get('anim') !== 'off', set: v => V34().set('anim', v ? 'on' : 'off') });
    acc.sw({ icon: 'motion', title: 'Mood animations', sub: 'Music player background that follows each song’s mood', keywords: 'music mood ambience particles',
      get: () => V34().get('mood') !== 'off', set: v => V34().set('mood', v ? 'on' : 'off') });
    acc.select({ icon: 'layout', title: 'Music player bar', sub: 'Movable: drag it anywhere · Static: docked above the menu', keywords: 'floating mini player bar drag dock',
      options: [['move', 'Movable'], ['static', 'Static (docked)']], get: () => V34().get('player'), set: v => V34().set('player', v) });
    acc.select({ icon: 'layout', title: 'Music dock style', sub: 'How the mini player looks: bar, compact, pill, spinning vinyl or frosted glass', keywords: 'music dock mini player style look vinyl glass pill compact bar theme',
      options: [['bar', 'Bar'], ['compact', 'Compact line'], ['pill', 'Pill (default)'], ['cover', 'Cover art'], ['aurora', 'Aurora glow'], ['neon', 'Neon'], ['sunset', 'Sunset'], ['vinyl', 'Vinyl record'], ['glass', 'Frosted glass']], get: () => V34().get('dockStyle') || 'pill', set: v => V34().set('dockStyle', v) });
    acc.sw({ icon: 'motion', title: 'Dock progress line', sub: 'The thin line that shows how far the song has played', keywords: 'music dock progress bar line',
      get: () => V34().get('dockProg') !== 'off', set: v => V34().set('dockProg', v ? 'on' : 'off') });
    acc.heading('Screen');
    if (X.wakeSupported()) acc.sw({ icon: 'sun', title: 'Keep screen awake', sub: 'While VNmessenger is open', get: () => X.get('wake'), set: v => X.setWake(v), keywords: 'wake lock sleep' });
    if (X.canFullscreen()) acc.row({ icon: 'expand', title: 'Fullscreen', sub: 'Hide the browser bar', onClick: () => X.toggleFullscreen(), keywords: 'full screen' });
    acc.note('Reduce motion follows your device setting until you change it here.');

    /* =====================================================
       STORAGE AND DATA
    ===================================================== */
    const store = makePage('storage', 'Storage and data');
    const stats = el('div', 'vns-stats', '<div class="vns-stat"><b data-k="entries">–</b><span>Local items</span></div><div class="vns-stat"><b data-k="bytes">–</b><span>Preferences</span></div><div class="vns-stat"><b data-k="usage">–</b><span>Browser storage</span></div>');
    const meter = el('div', 'vns-meter', '<i></i>');
    store.raw(stats); store.raw(meter);
    async function refreshStorage() {
      const s = await X.storageInfo();
      stats.querySelector('[data-k="entries"]').textContent = s.entries;
      stats.querySelector('[data-k="bytes"]').textContent = X.fmtBytes(s.bytes);
      stats.querySelector('[data-k="usage"]').textContent = X.fmtBytes(s.usage);
      meter.firstChild.style.width = s.usage && s.quota ? Math.max(2, Math.min(100, s.usage / s.quota * 100)) + '%' : '0';
    }
    store.note('VNmessenger keeps recent chats and cached files ready for offline use. If the app feels slow or uses a lot of space, these can help.');
    if (storageBox) {
      const group = el('div', 'vns-group'), status = actionStatus(storageBox.querySelector('#storageUsageStatus'));
      const free = actionRow(pick('freeUpMemoryBtn'), 'Free up memory', 'Remove temporary local data that can be safely rebuilt', 'storage');
      const clear = actionRow(pick('clearCacheBtn'), 'Clear cached files', 'Remove downloaded cache files; your chats and playlists stay intact', 'trash');
      if (free) group.append(free); if (clear) group.append(clear);
      storageBox.remove(); store.raw(group); if (status) store.raw(status);
      index.push({ page: 'storage', pageTitle: 'Storage and data', title: 'Free up memory', sub: '', keywords: 'cache clear cached files space' });
      index.push({ page: 'storage', pageTitle: 'Storage and data', title: 'Clear cached files', sub: 'Remove cached files', keywords: 'cache storage cleanup' });
    }
    store.heading('Network');
    const connRow = store.row({
      icon: 'wifi', title: 'Test connection', sub: 'Check that VNmessenger can reach the server', keywords: 'internet speed latency offline',
      onClick: async () => {
        const sub = connRow.querySelector('.vns-sub'); sub.textContent = 'Testing…';
        const r = await X.testConnection();
        sub.textContent = !r.online ? 'You are offline' : r.ok ? `Connected · ${r.ms} ms${r.type ? ' · ' + r.type : ''}${r.saveData ? ' · data saver on' : ''}` : 'Could not reach VNmessenger';
      }
    });
    store.heading('Backup and restore settings');
    store.note('A full settings backup covers your safe app settings and this device\'s preferences in one file. Your chats are not included.');
    /* v93: the two original controls (a <button> and a <label>) looked different from every other row, so the screen gets proper
       rows that hand the tap to the real controls. The originals stay in the page, so the export/import code is unchanged. */
    const impInput = document.getElementById('importSettingsInput');
    store.group();
    store.row({ icon: 'download', title: 'Export settings', sub: 'Save a backup file to this device', keywords: 'backup save export settings',
      onClick: () => { if (btn.exportS) btn.exportS.click(); else toast('Export is still loading. Try again in a moment.'); } });
    store.row({ icon: 'upload', title: 'Import settings', sub: 'Restore from a backup file', keywords: 'restore import settings',
      onClick: () => { if (impInput) impInput.click(); else toast('Import is still loading. Try again in a moment.'); } });
    store.heading('Advanced');
    const prefFile = el('input'); prefFile.type = 'file'; prefFile.accept = 'application/json'; prefFile.hidden = true;
    prefFile.addEventListener('change', async () => { const f = prefFile.files[0]; if (f && await X.importPrefs(f)) syncAll(); prefFile.value = ''; });
    store.raw(prefFile);
    store.group();
    store.row({ icon: 'download', title: 'Export device preferences', sub: 'Advanced · this device only', onClick: () => X.exportPrefs(), keywords: 'backup advanced' });
    store.row({ icon: 'upload', title: 'Import device preferences', sub: 'Advanced · this device only', onClick: () => prefFile.click(), keywords: 'restore advanced' });
    store.row({
      icon: 'reset', title: 'Reset device preferences', cls: 'danger', sub: 'Does not touch your chats or account', keywords: 'defaults clear',
      onClick: async () => { if (await X.confirmDialog({ title: 'Reset device preferences?', body: 'Theme accent, text size, privacy and other options on this device go back to their defaults. Your messages are not affected.', ok: 'Reset', danger: true })) { X.resetPrefs(); syncAll(); refreshStorage(); toast('Preferences reset.', 'success'); } }
    });
    store.onOpen = refreshStorage;

    /* =====================================================
       KEYBOARD SHORTCUTS
    ===================================================== */
    const keys = makePage('shortcuts', 'Keyboard shortcuts');
    keys.group();
    keys.row({ icon: 'command', title: 'Open command palette', sub: 'Search and run any action', onClick: () => X.commands.open(), keywords: 'ctrl k' });
    keys.heading('Shortcuts');
    const kl = el('div', 'vns-group');
    X.shortcuts.forEach(([k, d]) => kl.append(el('div', 'vns-kbd-row', `<span>${esc(d)}</span><kbd>${esc(k)}</kbd>`)));
    keys.raw(kl);
    index.push({ page: 'shortcuts', pageTitle: 'Keyboard shortcuts', title: 'Keyboard shortcuts', sub: '', keywords: 'hotkeys keys' });

    /* =====================================================
       FEATURES (searchable catalogue)
    ===================================================== */
    const feat = makePage('features', 'Features');
    const CAT = {
      'More tools (inside each matching Settings section)': [
        ['Usage meter', 'on'], ['Keep-alive ping', 'on'], ['Upload size limits', 'on'], ['Auto-delete old media', 'on'], ['Call quality indicator', 'on'], ['Mute and camera state', 'on'],
        ['Minimise call while browsing', 'on'], ['Call auto-reconnect', 'on'], ['TURN fallback', 'on'], ['Search inside a chat', 'on'], ['Pinned chats', 'on'],
        ['Swipe actions on chats', 'on'], ['Recording-voice indicator', 'on'], ['Voice speed chip', 'on'], ['Theme preview', 'on'], ['Auto dark mode', 'on'],
        ['Bubble styles and fonts', 'on'], ['Hide notification previews', 'on'], ['Signed-in devices', 'on'], ['Export my data', 'on'], ['Backup and restore', 'on'], ['Error log', 'on'],
        ['Lite mode', 'on'], ['Data saver', 'on'], ['Memory release for photos', 'on'], ['Skeleton loading', 'on'], ['Larger tap targets', 'on'], ['High-contrast theme', 'on'],
        ['Screen-reader labels', 'on'], ['Background delivery setup', 'on'], ['Per-chat storage use', 'on'], ['Clear cache with size', 'on']
      ],
      'Messaging': [
        ['Swipe to reply', 'on'], ['Optimistic sending', 'on'], ['Failed-message retry', 'on'], ['Copy confirmation', 'on'], ['Double-tap quick reaction', 'on'],
        ['Message selection mode', 'on'], ['Jump to original reply', 'on'], ['Scroll-to-bottom button', 'on'], ['Tap message for time', 'on'],
        ['Automatic link detection', 'on'], ['Email and phone detection', 'on'], ['Hashtag highlighting', 'on'], ['Code formatting', 'on'], ['Link safety prompt', 'on'],
        ['Message text size', 'on'], ['Character counter', 'on'], ['Unread separator', 'on']
      ],
      'Media and files': [
        ['Fullscreen image viewer with zoom', 'on'], ['Voice notes with waveform', 'on'], ['Drag and drop attachments', 'on'], ['Paste image from clipboard', 'on'],
        ['Media blur until tapped', 'on'], ['Default playback speed', 'on'], ['Picture-in-picture video', 'dev'], ['Voice recording lock', 'on'], ['Image compression before upload', 'on']
      ],
      'Offline and reliability': [
        ['Offline banner', 'on'], ['Connection test', 'on'], ['Draft recovery', 'on'], ['Service-worker app shell', 'on'],
        ['Update notification', 'on'], ['Network quality readout', 'dev'], ['Background sync', 'dev']
      ],
      'Search and navigation': [
        ['Global message search', 'on'], ['Command palette', 'on'], ['Keyboard shortcuts', 'on'], ['Settings search', 'on'], ['Pull to refresh', 'on'], ['Date and sender filters', 'on']
      ],
      'Personalisation': [
        ['Light, dark and system theme', 'on'], ['Accent colours (Ocean, Indigo, Matcha, Sakura)', 'on'], ['AMOLED black theme', 'on'], ['Glass theme', 'on'],
        ['Chat wallpaper per chat', 'on'], ['Default wallpaper', 'on'], ['Message spacing', 'on'], ['Reduce motion', 'on'], ['Haptic feedback switch', 'on'],
        ['Custom notification sound', 'on'], ['Emoji skin-tone preference', 'on']
      ],
      'AI': [
        ['AI tutor', 'on'], ['AI rewrite', 'on'], ['AI translation', 'on'], ['AI chat catch-up', 'on'], ['AI tone detection', 'on'], ['AI smart compose', 'on']
      ],
      'App and device': [
        ['Install as an app', 'on'], ['Share app', 'on'], ['Local storage dashboard', 'on'], ['Clear cached files', 'on'], ['Export and import preferences', 'on'],
        ['Keep screen awake', 'dev'], ['Fullscreen', 'dev'], ['Web push notifications', 'dev']
      ],
      'Security': [
        ['App lock with PIN', 'on'], ['Lock after a delay', 'on'], ['Attempt limiting', 'on'], ['Server-backed privacy settings', 'on'], ['Clear copied text', 'dev'],
        ['Biometric unlock', 'on'], ['Screenshot warning', 'dev']
      ]
    };
    const TAG = { on: ['on', 'Active'], dev: ['dev', 'Needs device support'], soon: ['', 'Planned'] };
    const total = Object.values(CAT).reduce((n, a) => n + a.length, 0);
    const activeN = Object.values(CAT).flat().filter(f => f[1] === 'on').length;
    feat.raw(el('p', 'vns-note', `${activeN} of ${total} features are active now. “Needs device support” items work where your browser or phone allows. “Planned” items are not built yet.`));
    const fs = el('div', 'vns-search', `${svg('search')}<input type="search" placeholder="Search features" aria-label="Search features" autocomplete="off">`);
    feat.raw(fs);
    const bar = el('div', 'vns-chipbar');
    const mkChip = (name, pressed) => { const b = el('button', 'vns-pill-btn', esc(name)); b.type = 'button'; b.dataset.cat = name; b.setAttribute('aria-pressed', String(!!pressed)); bar.append(b); };
    mkChip('All', true); Object.keys(CAT).forEach(c => mkChip(c, false));
    feat.raw(bar);
    const fl = el('div', 'vns-featlist'); feat.raw(fl);
    const featRows = [];
    Object.entries(CAT).forEach(([cat, items]) => {
      const h = el('div', 'vns-heading', esc(cat)); h.dataset.catHead = cat; fl.append(h);
      items.forEach(([name, st]) => {
        const r = el('div', 'vns-feat', `<span>${esc(name)}</span><span class="vns-tag ${TAG[st][0]}">${TAG[st][1]}</span>`);
        r.dataset.cat = cat; r.dataset.q = (name + ' ' + cat + ' ' + TAG[st][1]).toLowerCase(); fl.append(r); featRows.push(r);
      });
    });
    const filterFeat = () => {
      const q = fs.querySelector('input').value.trim().toLowerCase();
      const cat = bar.querySelector('[aria-pressed="true"]').dataset.cat;
      const shown = {};
      featRows.forEach(r => { const ok = (cat === 'All' || r.dataset.cat === cat) && (!q || q.split(/\s+/).every(w => r.dataset.q.includes(w))); r.hidden = !ok; if (ok) shown[r.dataset.cat] = true; });
      fl.querySelectorAll('[data-cat-head]').forEach(h => { h.hidden = !shown[h.dataset.catHead]; });
    };
    fs.querySelector('input').addEventListener('input', filterFeat);
    bar.addEventListener('click', e => { const b = e.target.closest('.vns-pill-btn'); if (!b) return; bar.querySelectorAll('.vns-pill-btn').forEach(x => x.setAttribute('aria-pressed', String(x === b))); filterFeat(); });
    index.push({ page: 'features', pageTitle: 'Features', title: 'Features', sub: '', keywords: 'catalogue list what can' });

    /* =====================================================
       ABOUT
    ===================================================== */
    /* =====================================================
       APP HEALTH CHECK (v39) — live checks on this device
    ===================================================== */
    const health = makePage('health', 'App health check');
    if (window.VNQA) {
      const hostEl = el('div', 'vnqa-host');
      let lastReport = [];
      const runIt = async () => { hostEl.innerHTML = '<p class="vns-note">Checking…</p>'; try { lastReport = await VNQA.run(); VNQA.renderReport(hostEl, lastReport, runIt); } catch (e) { hostEl.innerHTML = '<p class="vns-note">The check could not finish.</p>'; console.error(e); } };
      health.raw(hostEl);
      health.heading('Actions');
      health.group();
      health.row({ icon: 'reset', title: 'Run the check again', sub: 'Updates every result above', onClick: runIt, keywords: 'health check status diagnostics test' });
      health.row({ icon: 'clip', title: 'Copy report', sub: 'Device info and results, to send to the developer', onClick: async () => { try { await navigator.clipboard.writeText(VNQA.reportText(lastReport)); toast('Copied. Paste it into a message.'); } catch (_) { toast('Could not copy.', 'error'); } }, keywords: 'share diagnostics' });
      health.note('These checks run on this phone only. Nothing is sent anywhere.');
      health.onOpen = runIt;
    } else health.note('The health check is loading — reopen this page in a moment.');

    const about = makePage('about', 'About');
    about.heading('VNmessenger');
    about.group();
    about.add(el('div', 'vns-row is-static', `<span class="vns-ico">${svg('info')}</span><span class="vns-txt"><span class="vns-title">Settings on this device</span><span class="vns-sub">Appearance, lock and display options are stored in this browser only. Your messages and account are not changed by them.</span></span>`), { title: 'About this version', keywords: 'version info' });
    about.group();
    about.row({ icon: 'lock', title: 'Privacy policy', sub: 'What is stored and who can see it', onClick: () => window.open('privacy.html', '_blank', 'noopener,noreferrer'), keywords: 'privacy policy data legal' });
    about.row({ icon: 'info', title: 'Terms of use', sub: 'The rules for using VNmessenger', onClick: () => window.open('terms.html', '_blank', 'noopener,noreferrer'), keywords: 'terms conditions legal rules' });
    about.group();
    about.add(el('div', 'vns-row is-static', `<span class="vns-ico">${svg('info')}</span><span class="vns-txt"><span class="vns-title">Version</span><span class="vns-sub" data-vn-version>VNmessenger</span></span>`), { title: 'Version', keywords: 'about release' });
    try { (window.caches ? caches.keys() : Promise.resolve([])).then(ks => { const k = ks.filter(x => /^vnmessenger-shell/.test(x)).sort().pop(); const t = k ? 'VNmessenger ' + k.replace(/^vnmessenger-shell-/, '') : 'VNmessenger'; document.querySelectorAll('[data-vn-version]').forEach(n => { n.textContent = t; }); }).catch(() => {}); } catch (_) {}
    if (changelog) changelog.remove();

    /* =====================================================
       ADVANCED (v44): the less common pages, one tap away
    ===================================================== */
    const advp = makePage('advanced', 'Advanced');
    advp.group();
    ADV.forEach(([id, icon, title, sub]) => { if (pages[id]) advp.row({ icon, title, sub, keywords: title.toLowerCase(), onClick: () => open(id) }); });
    advp.note('These are for power users. Everything you need day to day is in the main list.');

    /* Effects (v44): choose the mood effect and let it follow the music */
    look.heading('Effects');
    look.group();
    look.select({
      icon: 'theme', title: 'Mood effect', sub: 'Hearts, thunder and rain, birds, butterflies, bees, leaves and more behind your chats', keywords: 'mood effect rain thunder lightning birds butterflies bees flies dragonflies leaves petals hearts love sunrise sunset snow stars moon diwali holi weather animation',
      options: [['', 'Match my mood']].concat((window.VNFx && window.VNFx.list ? window.VNFx.list : []).map(e => [e[0], e[2] + ' ' + e[1]])).concat([['none', 'No effect']]),
      get: () => { try { return localStorage.getItem('vn43_fx_pick') || ''; } catch (_) { return ''; } },
      set: v => { try { if (v) localStorage.setItem('vn43_fx_pick', v); else localStorage.removeItem('vn43_fx_pick'); if (window.VN12 && VN12.applyMood) VN12.applyMood(); } catch (_) {} return true; }
    });
    look.select({
      icon: 'sparkle', title: 'Effect quality', sub: 'Auto picks what suits this phone. Light uses the least battery and memory', keywords: 'effects performance smooth lag battery slow fast quality fps',
      options: [['', 'Auto (best for this phone)'], ['light', 'Light (fastest)'], ['balanced', 'Balanced'], ['rich', 'Rich (smoothest on strong phones)']],
      get: () => { try { return localStorage.getItem('vn43_fx_quality') || ''; } catch (_) { return ''; } },
      set: v => { try { if (window.VNFx && VNFx.setQuality) VNFx.setQuality(v); } catch (_) {} return true; }
    });
    look.sw({ icon: 'sparkle', title: 'Match effects to music', sub: 'Rain for sad songs, hearts for romantic ones, sunrise for morning', keywords: 'music mood effects follow song',
      get: () => { try { return localStorage.getItem('vn43_fx_follow') !== '0'; } catch (_) { return true; } },
      set: v => { try { localStorage.setItem('vn43_fx_follow', v ? '1' : '0'); } catch (_) {} } });

    /* ---- mount ---- */
    Object.values(pages).forEach(p => shell.append(p.page));
    /* v106: every control that changes something tells the account; descriptions become (i) buttons */
    shell.addEventListener('change', () => saved(), true);
    shell.addEventListener('click', e => { if (e.target.closest && e.target.closest('.vns-swatch, .vns-chips button, .auth-tab, .vn42-bub button, .vns-seg button')) saved(); }, true);
    X.onChange(() => saved());
    try { new MutationObserver(() => enhanceSoon(shell)).observe(shell, { childList: true, subtree: true, characterData: true }); } catch (_) {}
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && infoCard) { e.stopPropagation(); closeInfo(); } }, true);
    labels.forEach(l => { if (!l.classList.contains('vns-keep')) l.remove(); });
    const header = host.querySelector(':scope > .page-header');
    if (header) header.after(shell); else host.prepend(shell);

    X.commands.register({ id: 'settings-search', title: 'Search settings', keywords: 'find preference option', run: () => { showSettingsTab(); open(null); setTimeout(() => shell.querySelector('.vns-search input').focus(), 80); } });
    MENU.forEach(([id, , title]) => X.commands.register({ id: 'settings-' + id, title: 'Settings: ' + title, keywords: 'preferences ' + id, run: () => openPage(id) }));

    syncAll();
    enhance(shell);
    open(null);
  }

  /* leaving the Settings tab returns to the menu so it never reopens deep inside a page */
  document.addEventListener('click', e => {
    const n = e.target.closest && e.target.closest('.nav-item[data-tab]');
    if (n && n.dataset.tab === 'profilePage' && n.classList.contains('active') && current) open(null);
  });

  const boot = () => { try { build(); } catch (e) { console.error('[VN settings]', e); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();

  /* ---------------------------------------------------------
     plan75 U1/U6 - the ONE way other files add rows to a Settings page.
     rowEl/toggle/select/range take the same options as the built-in rows (title/sub are plain text here and are escaped);
     inject() puts a heading + group on a page, once per marker, and adds every row to the search index.
  --------------------------------------------------------- */
  const safe = o => Object.assign({}, o, { title: esc(o.title || ''), sub: o.sub ? esc(o.sub) : '' });
  const ext = {
    rowEl: o => rowEl(safe(o)),
    toggle: o => switchRow(safe(o)),
    select: o => selectRow(safe(o)),
    range: o => rangeRow(safe(o)),
    group(heading, nodes, data) {
      const h = el('div', 'vns-heading', esc(heading)), g = el('div', 'vns-group');
      nodes.forEach(n => g.append(n));
      if (data) Object.keys(data).forEach(k => { h.dataset[k] = data[k]; g.dataset[k] = data[k]; });
      return [h, g];
    },
    inject(pageId, o) {
      const pg = pages[pageId]; if (!pg) return false;
      const body = pg.body; if (o.marker && body.querySelector('[data-vnsx="' + o.marker + '"]')) return true;
      const [h, g] = ext.group(o.heading, o.rows, { vnsx: o.marker || 'x' });
      if (o.at === 'start') { body.prepend(g); body.prepend(h); } else body.append(h, g);
      o.rows.forEach(n => {
        const t = n.querySelector && n.querySelector('.vns-title'); if (!t) return;
        const sb = n.querySelector('.vns-sub');
        index.push({ page: pageId, pageTitle: pg.title, title: t.textContent, sub: sb ? sb.textContent : '', keywords: o.keywords || '' });
      });
      return true;
    },
    note(pageId, text, marker) {
      const pg = pages[pageId]; if (!pg || (marker && pg.body.querySelector('[data-vnsx="' + marker + '"]'))) return;
      const n = el('p', 'vns-note', esc(text)); n.dataset.vnsx = marker || 'n'; pg.body.append(n);
    },
    find
  };
  window.VNSettings = Object.assign({ open: openPage, home: () => open(null) }, ext);
})();
