/* VNmessenger v40 — navigation restructure + sign-in resilience.
   Chats · Friends · Hub · Music · Settings (v43)
   - Friends  = contacts + Stories rail (People pane)
   - Hub      = 2x3 grid: story, listen / watch together, share screen, new chat, Jarvis
   - Music    = the music player
   - Chats    = "Join" banner only while a Together request is waiting
   Additive: reuses the existing panes and public APIs, no data or schema changes. */
(() => {
  'use strict';
  if (window.VN40) return;
  const $ = id => document.getElementById(id);
  const q = s => document.querySelector(s);
  const R = document.documentElement;
  const ico = p => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const I = {
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    compass: '<circle cx="12" cy="12" r="10"/><polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8"/>',
    story: '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>',
    listen: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1v-6h3zM3 19a2 2 0 0 0 2 2h1v-6H3z"/>',
    watch: '<rect x="2" y="4" width="20" height="14" rx="2"/><polygon points="10 8.5 15 11 10 13.5 10 8.5"/><line x1="8" y1="21" x2="16" y2="21"/>',
    screen: '<rect x="3" y="4" width="18" height="12" rx="2"/><line x1="8" y1="20" x2="16" y2="20"/><line x1="12" y1="16" x2="12" y2="20"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    ai: '<path d="M12 2l1.8 5.8L20 9.5l-6.2 1.7L12 17l-1.8-5.8L4 9.5l6.2-1.7z"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    pin: '<line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24z"/>',
    mute: '<path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/>',
    reels: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M3 9h18M9 3l3 6M15 3l3 6"/><path d="M10 13l5 3-5 3z"/>',
    sorry: '<path d="M12 21s-7-4.4-9-9.2C1.8 8.6 3.6 5 7 5c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.4 0 5.2 3.6 4 6.8-2 4.8-9 9.2-9 9.2z"/>',
    games: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="16" cy="11.5" r=".6"/><circle cx="18.5" cy="13.5" r=".6"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'
  };
  const seg = pane => q('.vn-seg[data-pane="' + pane + '"]');
  const togetherOn = () => { const p = $('peoplePaneCalls'); return !!(p && p.classList.contains('active')); };
  let friendsBtn, musicBtn, hubBtn, chatsBtn, settingsBtn;

  /* ---------- nav ---------- */
  function buildNav() {
    const nav = q('.bottom-nav');
    friendsBtn = q('.nav-item[data-tab="peoplePage"]');
    const chats = q('.nav-item[data-tab="chatsPage"]'), settings = q('.nav-item[data-tab="profilePage"]');
    if (!nav || !friendsBtn || !chats || !settings || $('vn40Plus')) return false;
    friendsBtn.querySelector('.nav-label').textContent = 'People';
    friendsBtn.setAttribute('aria-label', 'People');

    musicBtn = document.createElement('button');
    musicBtn.type = 'button'; musicBtn.className = 'nav-item'; musicBtn.id = 'vn43Music';
    musicBtn.setAttribute('aria-label', 'Music');
    musicBtn.innerHTML = `<div class="nav-icon">${ico(I.music)}</div><span class="nav-label">Music</span>`;

    hubBtn = document.createElement('button');
    hubBtn.type = 'button'; hubBtn.className = 'nav-item vn43-hubbtn'; hubBtn.id = 'vn40Plus';
    hubBtn.setAttribute('aria-label', 'Hub');
    hubBtn.innerHTML = `<div class="nav-icon">${ico(I.grid)}</div><span class="nav-label">Hub</span>`;

    chatsBtn = chats; settingsBtn = settings;
    nav.insertBefore(chats, nav.firstChild);      // Chats leftmost
    nav.insertBefore(friendsBtn, chats.nextSibling);
    /* v58: tab bar = Chats, People, Music, AI, Settings. The Hub button stays off-DOM (Quick actions live under the + on Chats). */
    const aiNav = q('.nav-item[data-tab="aiPage"]');
    if (aiNav) nav.insertBefore(aiNav, settings);
    nav.insertBefore(musicBtn, aiNav || settings);   // Chats, People, Music, AI, Settings
    nav.style.setProperty('--n', '5');

    friendsBtn.addEventListener('click', () => { const s = seg('peoplePanePeople'); if (s) s.click(); setTimeout(syncNav, 0); });
    musicBtn.addEventListener('click', openMusic);
    return true;
  }

  function syncNav() {
    const page = $('peoplePage'); if (!page || !friendsBtn) return;
    const aiOn = !!($('aiPage') && $('aiPage').classList.contains('active'));
    if (aiOn && chatsBtn) {
      const ab = q('.nav-item[data-tab="aiPage"]');
      /* v47 exposes AI as a first-class tab; older navigation keeps it as a chat shortcut. */
      if (document.documentElement.classList.contains('vn47') && ab) {
        chatsBtn.classList.remove('active'); ab.classList.add('active');
      } else {
        chatsBtn.classList.add('active'); if (ab) ab.classList.remove('active');
      }
    }
    const hub = $('hubPage'), hubOn = !!(hub && hub.classList.contains('active'));
    const onPage = page.classList.contains('active');
    friendsBtn.classList.toggle('active', onPage);
    if (hubBtn) hubBtn.classList.toggle('active', hubOn);
    [friendsBtn, hubBtn].forEach(b => b && (b.classList.contains('active') ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    const h = page.querySelector('.page-title'), sub = page.querySelector('.page-subtitle');
    if (h) h.textContent = togetherOn() ? 'VNHub' : 'People';
    if (sub) sub.textContent = togetherOn() ? 'Listen, watch and share live' : 'Your contacts and stories';
    chatsFlag();
  }

  /* ---------- Hub tab (2 x 3 grid) ---------- */
  function goFriends(pane) { friendsBtn.click(); const s = seg(pane); if (s) s.click(); setTimeout(syncNav, 0); }
  function buildHub() {
    if ($('hubPage')) return $('hubPage');
    const host = $('peoplePage'); if (!host) return null;
    const pg = document.createElement('div'); pg.id = 'hubPage'; pg.className = 'tab-page';
    pg.innerHTML = '<div class="page-header"><div><div class="page-title">Quick actions</div><div class="page-subtitle">Everything you can start, in one place</div></div></div><div class="vn43-hub" role="group" aria-label="Create and sharing actions"></div>';
    host.parentNode.insertBefore(pg, host.nextSibling);
    const cells = [
      ['story', 'Add story', 'Photo, link or song', 'o', () => { goFriends('peoplePanePeople'); if (window.VNStories) VNStories.compose(); else toast('Stories are still loading — try again.'); }],
      ['listen', 'Listen together', 'Music in sync', 'g', () => together('listen')],
      ['watch', 'Watch together', 'Videos, live', 'b', () => together('watch')],
      ['reels', 'Reels', 'Shorts made for you', 'r', openReels],
      ['screen', 'Share screen', 'Live, view-only', 'p', () => together('screen')],
      ['chat', 'New chat', 'Pick a friend', 'r', () => goFriends('peoplePanePeople')],
      ['ai', 'Assistant', 'Ask or give orders', 'v', openAi],
      ['sorry', 'vn-apologies', 'Say sorry with an animation', 'r', openApologies],
      ['games', 'VN Colosseum', '10 games, bots or friends', 'o', openGames]
    ];
    const box = pg.querySelector('.vn43-hub');
    cells.forEach(([ic, t, sub, tone, fn]) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'vn43-cell tone-' + tone; /* Keep the native button role; the action group supplies the container semantics. */
      b.innerHTML = `<span class="vn43-cell-ic" aria-hidden="true">${ico(I[ic])}</span><b></b><small></small>`;
      b.querySelector('b').textContent = t; b.querySelector('small').textContent = sub;
      b.setAttribute('aria-label', t + '. ' + sub);
      b.onclick = fn; box.appendChild(b);
    });
    return pg;
  }
  function showHub() {
    const pg = buildHub(); if (!pg) return;
    document.querySelectorAll('.nav-item').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.tab-page').forEach(x => x.classList.remove('active'));
    hubBtn.classList.add('active'); pg.classList.add('active');
    syncNav();
  }
  let rowMenuReturnFocus = null;
  function closeSheet() {
    const sheet = $('vn40Sheet');
    if (sheet) sheet.remove();
    document.removeEventListener('keydown', onKey, true);
    const target = rowMenuReturnFocus;
    rowMenuReturnFocus = null;
    if (target && target.isConnected) {
      try { target.focus({ preventScroll: true }); } catch (_) { try { target.focus(); } catch (_) {} }
    }
  }
  function onKey(e) {
    const sheet = $('vn40Sheet');
    if (!sheet) { document.removeEventListener('keydown', onKey, true); return; }
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation(); closeSheet(); return;
    }
    if (e.key !== 'Tab') return;
    const items = [...sheet.querySelectorAll('button:not([disabled]),[href],input:not([disabled]),[tabindex]:not([tabindex="-1"])')]
      .filter(el => el.getClientRects().length);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !sheet.contains(document.activeElement))) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }
  function openSheet() { showHub(); }
  function openReels() { if (window.VNReels && VNReels.open) VNReels.open(); else toast('Reels is still loading — try again.'); }
  function openGames() { if (window.VNGames && VNGames.open) VNGames.open(); else toast('VN Colosseum is still loading — try again.'); }
  function openApologies() { if (window.VNApologies && VNApologies.compose) VNApologies.compose({}); else toast('vn-apologies is still loading — try again.'); }
  function openMusic() { if (window.VNMusicUI) VNMusicUI.open(); else toast('Music player is still loading — try again.'); }
  function together(kind) {
    if (window.VNTogether && VNTogether.start) VNTogether.start(kind);
    else toast('Together is still loading — try again.');
  }
  function toast(m) { try { window.VNX && VNX.toast ? VNX.toast(m, 'info') : 0; } catch (_) {} }

  /* ---------- Join banner (Chats) — only while a request is waiting ---------- */
  let banner = null;
  function buildBanner() {
    const page = $('chatsPage'); if (!page || $('vn40Join')) return;
    banner = document.createElement('div'); banner.id = 'vn40Join'; banner.className = 'vn40-join'; banner.hidden = true;
    banner.setAttribute('role', 'status'); banner.setAttribute('aria-live', 'polite');
    banner.innerHTML = '<span class="vn40-join-ic">' + ico(I.users) + '</span><span class="vn40-join-tx"></span><button type="button" class="vn40-join-no" aria-label="Decline request">Not now</button><button type="button" class="vn40-join-yes">Join</button>';
    const header = page.querySelector('.page-header');
    header ? header.after(banner) : page.prepend(banner);
    banner.querySelector('.vn40-join-yes').onclick = () => { const b = q('.vntg-req [data-a="yes"]'); if (b) b.click(); };
    banner.querySelector('.vn40-join-no').onclick = () => { const b = q('.vntg-req [data-a="no"]'); if (b) b.click(); };
    syncBanner();
  }
  function syncBanner() {
    if (!banner) return;
    const req = q('.vntg-req');
    banner.hidden = !req;
    if (req) { const t = req.querySelector('.vntg-req-tx'); let txt = 'Together request'; if (t) { const c = t.cloneNode(true); c.querySelectorAll('small').forEach(x => x.remove()); txt = (c.textContent || '').trim().slice(0, 90) || txt; } banner.querySelector('.vn40-join-tx').textContent = txt; }
    chatsFlag();
  }
  function chatsFlag() {   // hide the floating popup while the in-page banner is showing
    const onChats = !!($('chatsPage') && $('chatsPage').classList.contains('active'));
    R.classList.toggle('vn40-join-inline', onChats && !!banner && !banner.hidden);
  }


  /* ---------- VN AI as a contact (no AI tab) ---------- */
  function openAi() {
    const b = q('.nav-item[data-tab="aiPage"]'); if (b) b.click();
    setTimeout(syncNav, 0);
  }
  function aiRow(id) {
    /* v40.1: built from the same classes as a normal chat row so size, spacing, hover and text line up exactly */
    const b = document.createElement('div'); b.id = id; b.className = 'list-item vn40-ai-row'; b.setAttribute('role', 'button'); b.tabIndex = 0;
    b.setAttribute('aria-label', 'Chat with Jarvis');
    b.innerHTML = '<div class="avatar vn40-ai-av">' + ico(I.ai) + '</div><div class="list-content"><div class="list-title"><span>Jarvis <i class="vn40-ai-badge">AI</i></span><span class="list-time"></span></div><div class="list-preview">Ask me anything · send, schedule, talk live</div></div>';
    b.onclick = openAi;
    b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAi(); } };
    return b;
  }
  function buildAi() {
    const cp = $('chatsPage'), pp = $('peoplePanePeople'), ap = $('aiPage');
    /* v58: no AI row in the chat list. AI is reachable only from the AI tab. */
    const stale = $('vn40AiRow'); if (stale) stale.remove();
    const staleF = $('vn40AiRowF'); if (staleF) staleF.remove();
    if (ap && !$('vn40AiBack')) {
      const h = ap.querySelector('.ai-page-header'); const t = ap.querySelector('.page-title'), sub = ap.querySelector('.page-subtitle');
      if (t) t.textContent = 'Assistant'; if (sub) sub.textContent = 'Your assistant';
      if (h) {
        const bk = document.createElement('button'); bk.type = 'button'; bk.id = 'vn40AiBack'; bk.className = 'icon-btn vn40-back'; bk.setAttribute('aria-label', 'Back to chats'); bk.textContent = '‹';
        bk.onclick = () => chatsBtn && chatsBtn.click(); h.insertBefore(bk, h.firstChild);
      }
    }
  }

  /* ---------- Music button, top right of Chats ---------- */
  function buildMusicBtn() {
    /* v44: the Music shortcut is gone from the Chats header (Music has its own tab). */
    const old = $('vn40Music'); if (old) old.remove(); return;
    const h = q('#chatsPage > .page-header'); if (!h || $('vn40Music')) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'vn40Music'; b.className = 'icon-btn vn40-music'; b.setAttribute('aria-label', 'Music player'); b.title = 'Music player';
    b.innerHTML = ico(I.music); b.onclick = openMusic; h.appendChild(b);
  }

  /* ---------- Chat-list long-press menu: Open · Pin · Mute ---------- */
  const PIN_KEY = 'vn40_pins';
  const getPins = () => { try { return JSON.parse(localStorage.getItem(PIN_KEY) || '[]'); } catch (_) { return []; } };
  const setPins = a => { try { localStorage.setItem(PIN_KEY, JSON.stringify(a)); } catch (_) {} };
  let pinObs = null, pinTimer = 0;
  function applyPins() {
    const l = $('chatList'); if (!l) return;
    const pins = getPins(); if (pinObs) pinObs.disconnect();
    const rows = [...l.querySelectorAll(':scope > .list-item[data-conversation]')];
    rows.forEach(r => r.classList.toggle('vn40-pinned', pins.includes(r.dataset.conversation)));
    if (window.VNX && window.VNX.get('chatPinTop') === false) { if (pinObs) pinObs.observe(l, { childList: true }); return; }   /* v64: pins ignored in order when turned off */
    pins.slice().reverse().forEach(id => { const r = rows.find(x => x.dataset.conversation === id); if (r && l.firstElementChild !== r) l.insertBefore(r, l.firstElementChild); });
    if (pinObs) pinObs.observe(l, { childList: true });
  }
  function watchPins() {
    const l = $('chatList'); if (!l || pinObs) return;
    pinObs = new MutationObserver(() => { clearTimeout(pinTimer); pinTimer = setTimeout(applyPins, 60); });
    pinObs.observe(l, { childList: true }); applyPins();
  }
  let suppressClickUntil = 0;
  function rowMenu(row) {
    const id = row.dataset.conversation; if (!id) return;
    const name = (row.querySelector('.list-title') || {}).textContent || 'Chat';
    const pinned = getPins().includes(id);
    const muted = typeof isConversationMuted === 'function' ? isConversationMuted(id) : false;
    closeSheet();
    rowMenuReturnFocus = row;
    const o = document.createElement('div'); o.id = 'vn40Sheet'; o.className = 'vn40-sheet';
    o.innerHTML = '<div class="vn40-sheet-bd" data-x="1"></div><div class="vn40-sheet-box" role="dialog" aria-modal="true"><div class="vn40-grip" aria-hidden="true"></div><h2></h2><div class="vn40-rows"></div></div>';
    o.querySelector('h2').textContent = name.trim();
    const box = o.querySelector('.vn40-rows');
    [
      ['chat', 'Open chat', '', () => { suppressClickUntil = 0; row.click(); }],
      ['pin', pinned ? 'Unpin from top' : 'Pin to top', 'Keeps this chat first in your list', () => { const p = getPins().filter(x => x !== id); if (!pinned) p.unshift(id); setPins(p); applyPins(); }],
      ['mute', muted ? 'Unmute notifications' : 'Mute notifications', 'Only on this device', () => { if (typeof toggleMuteConversation === 'function') toggleMuteConversation(id); }],
      ['chat', 'Mark as read', 'Clears the unread count', () => { if (typeof markConversationRead === 'function') markConversationRead(id); row.classList.remove('unread'); const b = row.querySelector('.unread-badge,.badge'); if (b) b.remove(); }],
      ...(window.VNApologies && !row.querySelector('[data-vnai]') && !row.dataset.vnai ? [['pin', 'Say sorry…', 'Send a sorry note with an animation', () => VNApologies.compose({ conversationId: id })]] : [])
    ].forEach(([ic, t, sm, fn]) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'vn40-row';
      b.innerHTML = '<span class="vn40-row-ic">' + ico(I[ic]) + '</span><span class="vn40-row-tx"><b></b><small></small></span>';
      b.querySelector('b').textContent = t; const sEl = b.querySelector('small'); sm ? sEl.textContent = sm : sEl.remove();
      b.onclick = () => { closeSheet(); setTimeout(fn, 30); }; box.appendChild(b);
    });
    o.addEventListener('click', e => { if (e.target.closest && e.target.closest('.vn40-sheet-bd')) closeSheet(); });
    document.body.appendChild(o); document.addEventListener('keydown', onKey, true);
    try { navigator.vibrate && navigator.vibrate(8); } catch (_) {}
    const first = box.querySelector('button'); if (first) first.focus({ preventScroll: true });
  }
  function watchRows() {
    const l = $('chatList'); if (!l || l.dataset.vn40lp) return; l.dataset.vn40lp = '1';
    let timer = 0, sx = 0, sy = 0, row = null;
    const cancel = () => { clearTimeout(timer); timer = 0; row = null; };
    l.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || e.button) return;
      const r = e.target.closest('.list-item[data-conversation]'); if (!r) return;
      row = r; sx = e.clientX; sy = e.clientY; clearTimeout(timer);
      timer = setTimeout(() => { const rr = row; cancel(); suppressClickUntil = Date.now() + 900; if (rr) rowMenu(rr); }, 450);
    }, { passive: true });
    l.addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); }, { passive: true });
    ['pointerup', 'pointercancel', 'scroll'].forEach(ev => l.addEventListener(ev, cancel, { passive: true, capture: ev === 'scroll' }));
    l.addEventListener('click', e => { if (Date.now() < suppressClickUntil) { e.stopPropagation(); e.preventDefault(); } }, true);
    l.addEventListener('contextmenu', e => { const r = e.target.closest('.list-item[data-conversation]'); if (!r) return; e.preventDefault(); suppressClickUntil = Date.now() + 900; rowMenu(r); });
  }

  /* ---------- Gestures (phones): swipe between tabs, edge-swipe back ---------- */
  function tabIndex() {
    if ($('chatsPage') && $('chatsPage').classList.contains('active')) return 0;
    if ($('peoplePage') && $('peoplePage').classList.contains('active')) return 1;
    if ($('hubPage') && $('hubPage').classList.contains('active')) return 2;
    if ($('profilePage') && $('profilePage').classList.contains('active')) return 3;
    return -1;
  }
  const overlayOpen = () => !!document.querySelector('#chatView.show, .vn-cm, #vn40Sheet, .modal.show, .vst-viewer, #vnmApp:not([hidden]), .vntg-stage:not([hidden]), html.vnr-fullpage, .vntg-sheet, .vn-popover');
  function hScroller(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 4) { const ox = getComputedStyle(n).overflowX; if (ox === 'auto' || ox === 'scroll') return true; }
    }
    return false;
  }
  function setupGestures() {
    let t0 = null;
    document.addEventListener('touchstart', e => {
      if (e.touches.length !== 1 || innerWidth >= 760) { t0 = null; return; }
      const t = e.touches[0]; t0 = { x: t.clientX, y: t.clientY, t: Date.now(), el: e.target };
    }, { passive: true });
    document.addEventListener('touchcancel', () => { t0 = null; }, { passive: true });
    document.addEventListener('touchend', e => {
      const s = t0; t0 = null; if (!s || !e.changedTouches.length) return;
      const t = e.changedTouches[0], dx = t.clientX - s.x, dy = t.clientY - s.y, dt = Date.now() - s.t;
      if (dt > 700 || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
      const cv = $('chatView');
      /* inside a chat: swipe right from the left edge goes back */
      if (cv && cv.classList.contains('show')) {
        if (s.x < 32 && dx > 0 && !document.querySelector('.vn-cm, #vn40Sheet, .modal.show')) { const b = $('backChat'); if (b) b.click(); }
        return;
      }
      if (document.querySelector('.vn-cm, #vn40Sheet, .modal.show, .vst-viewer, #vnmApp:not([hidden]), .vntg-stage:not([hidden]), html.vnr-fullpage')) return;
      if (s.el && s.el.closest && s.el.closest('input,textarea,select,[contenteditable],.vst-row,.vn39-chips,.vnr-wrap,.vn-segment,canvas,video,.no-swipe')) return;
      if (hScroller(s.el)) return;
      /* VN AI page: swipe right returns to Chats */
      if ($('aiPage') && $('aiPage').classList.contains('active')) { if (dx > 0 && chatsBtn) chatsBtn.click(); return; }
      const i = tabIndex(); if (i < 0) return;
      const j = i + (dx < 0 ? 1 : -1); const btns = [chatsBtn, friendsBtn, hubBtn, settingsBtn];
      if (j < 0 || j > 3 || !btns[j]) return;
      btns[j].click();
    }, { passive: true });
  }

  /* Android back / system back gesture closes the open chat instead of leaving the app */
  function setupBackStack() {
    const cv = $('chatView'); if (!cv || !window.VNBack) return;
    /* plan75 N3: the chat is one VNBack layer. Back closes it via the Back arrow; closing it by UI drops its history entry. */
    new MutationObserver(() => {
      const on = cv.classList.contains('show');
      if (on && !VNBack.has('chat')) VNBack.push('chat', () => { const b = $('backChat'); if (b) b.click(); });
      else if (!on && VNBack.has('chat')) VNBack.pop('chat');
    }).observe(cv, { attributes: true, attributeFilter: ['class'] });
    if (cv.classList.contains('show')) VNBack.push('chat', () => { const b = $('backChat'); if (b) b.click(); });
  }

  /* ---------- boot ---------- */
  function boot() {
    if (!buildNav()) return;
    buildBanner(); buildAi(); buildMusicBtn(); watchRows(); watchPins(); setupGestures(); setupBackStack();
    const page = $('peoplePage');
    const mo = new MutationObserver(syncNav);
    document.querySelectorAll('.vn-pane, .tab-page').forEach(el => mo.observe(el, { attributes: true, attributeFilter: ['class'] }));
    new MutationObserver(syncBanner).observe(document.body, { childList: true });
    syncNav();
    document.addEventListener('vn:lazy-ready', () => { buildAi(); buildMusicBtn(); syncNav(); });
    window.VN40 = { openSheet, closeSheet, showHub, buildHub, openMusic, version: 58 };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
