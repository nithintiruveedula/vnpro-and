/* =========================================================
   VNmessenger v80 (plan75 F5, F7, F8, F11, F24) - five small settings with one pure core each.
   F5  Quiet hours      quietOn / quietFrom / quietTo   : no in-app message notification while the clock is inside the window.
   F7  Low-data mode    lowData auto|on|off             : auto follows navigator.connection.saveData; lowers music stream quality.
   F8  Back behaviour   backMode panel|chats            : panel = Back closes the top panel (default); chats = with nothing open, Back goes to Chats first.
   F11 Startup page     startPage chats|music           : read by vn-v61.js at launch.
   F24 Power saver      powerSaver                      : switches the app's existing lite tier on (no blur, heavy shadows or animation).
   Everything is local (VNX prefs). No timer, no network. Each setting has an off switch.
========================================================= */
(function () {
  'use strict';
  if (window.VN80) return;
  const prefOf = (k, d) => { try { const X = window.VNX, v = X && X.get && X.get(k); return v == null ? d : v; } catch (_) { return d; } };
  const root = document.documentElement;

  /* ---------- pure cores ---------- */
  const minutes = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); if (!m) return null; const h = +m[1], n = +m[2]; return h > 23 || n > 59 ? null : h * 60 + n; };
  /* inside [from, to) on a 24 h clock; a window that crosses midnight (22:00-07:00) is handled; from === to means "never" */
  function quietNow(cfg, now) {
    cfg = cfg || {}; if (cfg.on !== true) return false;
    const a = minutes(cfg.from), b = minutes(cfg.to); if (a == null || b == null || a === b) return false;
    const d = now instanceof Date ? now : new Date(); const t = d.getHours() * 60 + d.getMinutes();
    return a < b ? (t >= a && t < b) : (t >= a || t < b);
  }
  const quietCfg = () => ({ on: prefOf('quietOn', false) === true, from: prefOf('quietFrom', '22:00'), to: prefOf('quietTo', '07:00') });
  function lowData() {
    const m = prefOf('lowData', 'auto');
    if (m === 'on') return true; if (m === 'off') return false;
    try { if (window.VN && VN.net && VN.net.weak()) return true; return !!(navigator.connection && navigator.connection.saveData); } catch (_) { return false; }   /* v81: a 3G-like or slower connection counts too */
  }
  /* which screen to open at launch: returns a route like vn-v61's, or null to leave the saved one alone ('last') */
  function startRoute(pref, saved) {
    if (pref === 'chats') return { tab: 'chatsPage', conv: '', pane: '' };
    if (pref === 'music') return { tab: 'music', conv: '', pane: '' };
    return saved || null;
  }
  function backAction(mode, o) {                       // o: { depthBefore, tab, chatOpen }
    if (mode !== 'chats' || !o || o.depthBefore > 0 || o.chatOpen) return 'none';
    return o.tab && o.tab !== 'chatsPage' ? 'chats' : 'none';
  }

  /* ---------- F24 + F7 live effects ---------- */
  function autoLite() {
    try {
      const mem = Number(navigator.deviceMemory) || 0;
      const conn = navigator.connection || {};
      const lowMem = mem > 0 && mem <= 2;
      const lowNet = !!conn.saveData || /^(slow-2g|2g)$/.test(conn.effectiveType || '');
      return lowMem || lowNet;
    } catch (_) { return false; }
  }
  function applyPower() {
    const on = prefOf('powerSaver', false) === true;
    const automatic = autoLite();
    root.classList.toggle('vn-lite-auto', automatic);
    root.classList.toggle('vn-lite', on || automatic);
    root.classList.toggle('vnpro-lite', on || automatic);
    if (on || automatic) root.dataset.vnPerf = 'lite';
    else delete root.dataset.vnPerf; // do not leave lite styling stuck after the user turns Power saver off.
    root.dataset.vnPowerSaver = on ? '1' : '';
    root.dataset.vnAutoLite = automatic ? '1' : '';
  }
  function applyLow() { root.dataset.vnLowData = lowData() ? '1' : ''; root.dataset.vnCompact = prefOf('compactList', false) === true ? '1' : ''; }
  function applyAll() { applyPower(); applyLow(); }

  /* ---------- F8 Back ---------- */
  let d0 = 0;
  window.addEventListener('popstate', () => { try { d0 = window.VNBack ? VNBack.depth() : 0; } catch (_) { d0 = 0; } }, true);
  window.addEventListener('popstate', () => {
    try {
      const n = document.querySelector('.bottom-nav .nav-item.active'), cv = document.getElementById('chatView');
      const act = backAction(prefOf('backMode', 'panel'), { depthBefore: d0, tab: n && n.dataset && n.dataset.tab, chatOpen: !!(cv && cv.classList.contains('show')) });
      if (act !== 'chats') return;
      const c = document.querySelector('.nav-item[data-tab="chatsPage"]'); if (c) { c.click(); try { history.pushState({ vn80: 1 }, ''); } catch (_) {} }
    } catch (_) {}
  });

  /* ---------- F18 timed mutes (ids stay in vnm_muted_chats so the service worker keeps working; expiry lives in vnm_mute_until) ---------- */
  const UNTIL = 'vnm_mute_until';
  const untilMap = () => { try { const o = JSON.parse(localStorage.getItem(UNTIL) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (_) { return {}; } };
  const saveUntil = o => { try { localStorage.setItem(UNTIL, JSON.stringify(o)); } catch (_) {} };
  function liveMutes(list, now) {
    const o = untilMap(), t = now == null ? Date.now() : now; let changed = false;
    const out = (list || []).filter(id => { const u = o[id]; if (u && u <= t) { delete o[id]; changed = true; return false; } return true; });
    if (changed) saveUntil(o); return out;
  }
  function setMuteUntil(id, ms) { const o = untilMap(); if (ms > 0) o[id] = Date.now() + ms; else delete o[id]; saveUntil(o); }
  const MUTE_CHOICES = [['1 hour', 3600e3], ['8 hours', 8 * 3600e3], ['1 week', 7 * 86400e3], ['Always', 0]];
  function askMute(cb) {
    try {
      const w = document.createElement('div'); w.className = 'vn80-mute'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', 'Mute for how long');
      w.style.cssText = 'position:fixed;inset:0;z-index:var(--z-sheet-top);background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center';
      const box = document.createElement('div'); box.style.cssText = 'width:100%;max-width:480px;background:var(--surface,#1c1f26);color:var(--text,#fff);border-radius:18px 18px 0 0;padding:14px 14px calc(14px + env(safe-area-inset-bottom,0px))';
      const h = document.createElement('div'); h.textContent = 'Mute notifications for'; h.style.cssText = 'font-weight:600;padding:6px 6px 10px'; box.appendChild(h);
      const done = ms => { w.remove(); if (ms !== undefined) cb(ms); };
      MUTE_CHOICES.forEach(([t, ms]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.dataset.ms = ms; b.style.cssText = 'display:block;width:100%;min-height:48px;text-align:left;padding:0 12px;border:0;background:transparent;color:inherit;font-size:16px;border-radius:10px'; b.addEventListener('click', () => done(ms)); box.appendChild(b); });
      const c = document.createElement('button'); c.type = 'button'; c.textContent = 'Cancel'; c.style.cssText = 'display:block;width:100%;min-height:48px;border:0;background:transparent;color:inherit;font-size:16px;opacity:.7'; c.addEventListener('click', () => done()); box.appendChild(c);
      w.addEventListener('click', e => { if (e.target === w) done(); }); w.appendChild(box); document.body.appendChild(w);
    } catch (_) { cb(0); }
  }

  /* ---------- roadmap 3: starred messages (local, capped; key vn_starred syncs with the account settings) ---------- */
  const STAR = 'vn_starred', STAR_MAX = 100, STAR_TXT = 160;
  const starsGet = () => { try { const a = JSON.parse(localStorage.getItem(STAR) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } };
  const starsSet = a => { try { localStorage.setItem(STAR, JSON.stringify(a)); return true; } catch (_) { return false; } };
  const isStarred = id => starsGet().some(s => s.id === id);
  function star(m, conv) {
    if (!m || !m.id) return false; const a = starsGet(), i = a.findIndex(s => s.id === m.id);
    if (i >= 0) { a.splice(i, 1); starsSet(a); return false; }
    a.unshift({ id: m.id, c: conv || m.conversation_id || '', t: String(m.content || '').slice(0, STAR_TXT), at: m.created_at || '', ts: Date.now() });
    starsSet(a.slice(0, STAR_MAX)); return true;
  }
  /* ---------- shared sheet for the two lists below ---------- */
  function sheet(title, build) {
    const old = document.querySelector('.vn80-sheet'); if (old) old.remove();
    const w = document.createElement('div'); w.className = 'vn80-sheet'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', title);
    w.style.cssText = 'position:fixed;inset:0;z-index:var(--z-sheet-top);background:rgba(0,0,0,.5);display:flex;align-items:flex-end;justify-content:center';
    const box = document.createElement('div'); box.style.cssText = 'width:100%;max-width:520px;max-height:85vh;display:flex;flex-direction:column;background:var(--surface,#1c1f26);color:var(--text,#fff);border-radius:18px 18px 0 0;padding:12px 12px calc(12px + env(safe-area-inset-bottom,0px))';
    const head = document.createElement('div'); head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:4px 6px 10px;font-weight:600';
    const h = document.createElement('span'); h.textContent = title; const x = document.createElement('button'); x.type = 'button'; x.textContent = '\u2715'; x.setAttribute('aria-label', 'Close'); x.style.cssText = 'min-width:44px;min-height:44px;border:0;background:transparent;color:inherit;font-size:18px';
    const body = document.createElement('div'); body.style.cssText = 'overflow:auto;-webkit-overflow-scrolling:touch';
    const close = () => w.remove(); x.addEventListener('click', close); w.addEventListener('click', e => { if (e.target === w) close(); });
    head.append(h, x); box.append(head, body); w.append(box); document.body.appendChild(w); build(body, close); return w;
  }
  const rowBtn = (title, sub, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'vn80-hit'; b.style.cssText = 'display:block;width:100%;min-height:52px;text-align:left;padding:8px 10px;border:0;background:transparent;color:inherit;border-radius:10px'; const t = document.createElement('div'); t.style.cssText = 'font-size:13px;opacity:.65'; t.textContent = title; const s = document.createElement('div'); s.style.cssText = 'font-size:15px;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical'; s.textContent = sub; b.append(t, s); b.addEventListener('click', fn); return b; };
  const chatName = id => { try { const e = document.querySelector('#chatsPage [data-conversation="' + String(id).replace(/"/g, '') + '"] .list-title, #chatsPage [data-conversation="' + String(id).replace(/"/g, '') + '"] strong, #chatsPage [data-conversation="' + String(id).replace(/"/g, '') + '"] h4'); return e ? e.textContent.trim() : 'Chat'; } catch (_) { return 'Chat'; } };
  function jump(conv, msgId) {
    try { if (typeof openConversation === 'function') Promise.resolve(openConversation(conv)).catch(() => {}); } catch (_) {}
    let n = 0; const t = setInterval(() => { const r = document.querySelector('[data-message-id="' + String(msgId).replace(/"/g, '') + '"]'); if (r) { clearInterval(t); r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.classList.add('vn62-hit'); setTimeout(() => r.classList.remove('vn62-hit'), 2500); } else if (++n > 20) { clearInterval(t); try { VNX.toast('That message is older than what is loaded. Scroll up to load more.'); } catch (_) {} } }, 250);
  }
  function openStarred() {
    return sheet('Starred messages', (body, close) => {
      const a = starsGet(); if (!a.length) { const e = document.createElement('div'); e.style.cssText = 'padding:18px;opacity:.7'; e.textContent = 'No starred messages yet. Open a message menu and tap the star.'; body.append(e); return; }
      a.forEach(s => { const r = rowBtn(chatName(s.c) + (s.at ? ' \u00B7 ' + new Date(s.at).toLocaleDateString() : ''), s.t, () => { close(); jump(s.c, s.id); }); body.append(r); });
    });
  }

  /* ---------- Unified Chats search: chats + messages + files in one field ---------- */
  const unifiedSearch = { timer: 0, token: 0, active: false, query: '', chip: 'all', res: null };
  let unifiedHost = null;
  const searchInput = () => document.getElementById('chatSearch');
  const setSearchHidden = (el, hidden) => { if (el) el.classList.toggle('vn80-search-hidden', !!hidden); };
  function ensureUnifiedSearch() {
    const pg = document.getElementById('chatsPage'); if (!pg) return null;
    if (!unifiedHost) {
      unifiedHost = document.createElement('section');
      unifiedHost.id = 'vn80UnifiedSearch'; unifiedHost.className = 'vn80-unified-search';
      unifiedHost.hidden = true; unifiedHost.setAttribute('role', 'region');
      unifiedHost.setAttribute('aria-label', 'Search results');
      unifiedHost.setAttribute('aria-live', 'polite');
    }
    const toolbar = pg.querySelector('#vn39Chips');
    const list = pg.querySelector('#chatList');
    if (toolbar && unifiedHost.previousElementSibling !== toolbar) toolbar.after(unifiedHost);
    else if (!toolbar && list && unifiedHost.nextElementSibling !== list) list.before(unifiedHost);
    const input = searchInput();
    if (input) { input.setAttribute('aria-label', 'Search chats, messages and files'); input.setAttribute('aria-controls', unifiedHost.id); input.setAttribute('aria-expanded', String(unifiedSearch.active)); }
    return unifiedHost;
  }
  function setUnifiedMode(on) {
    unifiedSearch.active = !!on;
    const pg = document.getElementById('chatsPage'); if (!pg) return;
    const panel = ensureUnifiedSearch(); if (panel) panel.hidden = !on;
    setSearchHidden(pg.querySelector('#chatList'), on);
    setSearchHidden(pg.querySelector('#vn39Chips'), on);
    setSearchHidden(pg.querySelector('.vn39-empty'), on);
    setSearchHidden(pg.querySelector('#pullToRefreshIndicator'), on);
    const input = searchInput(); if (input) input.setAttribute('aria-expanded', String(!!on));
  }
  function searchState(text, state) {
    const host = ensureUnifiedSearch(); if (!host) return;
    host.textContent = '';
    const el = document.createElement('div'); el.className = 'vn80-search-state';
    if (state === 'loading') {
      const spinner = document.createElement('span'); spinner.className = 'vn80-search-spinner'; spinner.setAttribute('aria-hidden', 'true'); el.append(spinner);
    }
    const label = document.createElement('span'); label.textContent = text; el.append(label); host.append(el);
  }
  function chatRowsFor(query) {
    const rows = [...document.querySelectorAll('#chatList > .list-item[data-conversation]')];
    const q = query.toLocaleLowerCase();
    return rows.filter(row => {
      const title = row.querySelector('.list-title');
      return !!title && title.textContent.trim().toLocaleLowerCase().includes(q);
    }).slice(0, 8).map(row => ({ id: row.dataset.conversation, title: (row.querySelector('.list-title')?.textContent || 'Chat').trim(), sub: (row.querySelector('.list-preview')?.textContent || '').trim() }));
  }
  function safeDate(value) {
    try { const d = new Date(value); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(); } catch (_) { return ''; }
  }
  function addSearchSection(host, heading, items, renderItem) {
    if (!items || !items.length) return;
    const section = document.createElement('section'); section.className = 'vn80-search-section';
    const head = document.createElement('div'); head.className = 'vn80-search-section-head';
    const title = document.createElement('h2'); title.textContent = heading;
    const count = document.createElement('span'); count.textContent = String(items.length);
    head.append(title, count); section.append(head);
    const list = document.createElement('div'); list.className = 'vn80-search-hit-list';
    items.forEach(item => list.append(renderItem(item)));
    section.append(list); host.append(section);
  }
  function searchHit(icon, title, detail, meta, action, kind) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'vn80-search-hit';
    b.dataset.kind = kind || 'result';
    const mark = document.createElement('span'); mark.className = 'vn80-search-hit-icon'; mark.textContent = icon;
    const copy = document.createElement('span'); copy.className = 'vn80-search-hit-copy';
    const t = document.createElement('span'); t.className = 'vn80-search-hit-title'; t.textContent = title || 'Untitled';
    const d = document.createElement('span'); d.className = 'vn80-search-hit-detail'; d.textContent = detail || '';
    copy.append(t, d);
    const m = document.createElement('span'); m.className = 'vn80-search-hit-meta'; m.textContent = meta || '';
    b.append(mark, copy, m); b.addEventListener('click', action); return b;
  }
  /* v92: result chips (All / Contacts / Messages / Files) — switching a chip re-draws the last results, no new request */
  const CHIPS = [['all', 'All'], ['contacts', 'Contacts'], ['messages', 'Messages'], ['files', 'Files']];
  const chipCount = (r, k) => k === 'all' ? r.chats.length + r.contacts.length + r.messages.length + r.files.length : k === 'contacts' ? r.contacts.length + r.chats.length : r[k].length;
  function drawChips(host, r) {
    const bar = document.createElement('div'); bar.className = 'vn92-chips'; bar.setAttribute('role', 'tablist'); bar.setAttribute('aria-label', 'Filter results');
    CHIPS.forEach(([k, label]) => {
      const n = chipCount(r, k), b = document.createElement('button'); b.type = 'button'; b.className = 'vn92-chip' + (unifiedSearch.chip === k ? ' on' : '');
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(unifiedSearch.chip === k)); b.dataset.chip = k;
      const t = document.createElement('span'); t.textContent = label; const c = document.createElement('i'); c.textContent = String(n); b.append(t, c);
      b.addEventListener('click', () => { if (unifiedSearch.chip === k) return; unifiedSearch.chip = k; if (unifiedSearch.res) renderUnifiedResults(unifiedSearch.res); });
      bar.append(b);
    });
    host.append(bar);
  }
  function renderUnifiedResults(r) {
    const host = ensureUnifiedSearch(); if (!host || !r) return;
    unifiedSearch.res = r; host.textContent = '';
    drawChips(host, r);
    const chip = unifiedSearch.chip, show = k => chip === 'all' || chip === k;
    if (show('contacts')) addSearchSection(host, 'Contacts', r.contacts, u => searchHit('👤', u.name, u.sub || 'Start a chat', 'Contact', () => openContactResult(u), 'contact'));
    if (show('contacts')) addSearchSection(host, 'Chats', r.chats, item => searchHit('◉', item.title, item.sub || 'Open conversation', 'Chat', () => openChatResult(item.id), 'chat'));
    if (show('messages')) addSearchSection(host, 'Messages', r.messages, item => searchHit('💬', chatName(item.conversation_id), String(item.content || 'Attachment').slice(0, 150), safeDate(item.created_at), () => openMessageResult(item.conversation_id, item.id), 'message'));
    if (show('files')) addSearchSection(host, 'Files', r.files, item => {
      const label = item.attachment_name || (item.message_type === 'image' ? 'Photo' : item.message_type === 'video' ? 'Video' : item.message_type === 'audio' ? 'Audio' : 'Attachment');
      const info = [item.attachment_type, item.attachment_size ? Math.max(1, Math.round(Number(item.attachment_size) / 1024)) + ' KB' : ''].filter(Boolean).join(' · ');
      return searchHit('📎', label, (chatName(item.conversation_id) + (item.content ? ' · ' + String(item.content).slice(0, 90) : '')), info || safeDate(item.created_at), () => openMessageResult(item.conversation_id, item.id), 'file');
    });
    if (!chipCount(r, chip)) {
      const empty = document.createElement('div'); empty.className = 'vn80-search-empty';
      const title = document.createElement('strong'); title.textContent = 'No matches found';
      const sub = document.createElement('span'); sub.textContent = chip === 'all' ? 'Try another name, message or file name.' : 'Nothing in ' + CHIPS.find(c => c[0] === chip)[1] + ' — try the All chip.';
      empty.append(title, sub); host.append(empty);
    }
    if (r.failures && r.failures.length) {
      const note = document.createElement('div'); note.className = 'vn80-search-note';
      note.textContent = r.failures.join(' · ') + ' Search what is available, then retry.';
      const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Retry';
      retry.addEventListener('click', () => handleChatSearchInput(true)); note.append(retry); host.append(note);
    }
  }
  /* contacts: the people in my contact list (cached 60 s), matched on nickname, name or username */
  let contactCache = { at: 0, rows: null };
  async function contactRowsFor(client, query) {
    let me = null; try { me = typeof currentProfile !== 'undefined' && currentProfile ? currentProfile.id : null; } catch (_) {}
    if (!client || !me) return [];
    if (!contactCache.rows || Date.now() - contactCache.at > 60000) {
      const c = await client.from('contacts').select('contact_user_id,nickname').eq('user_id', me).limit(500);
      if (c.error) throw c.error;
      const ids = [...new Set((c.data || []).map(x => x.contact_user_id).filter(Boolean))];
      let profs = [];
      if (ids.length) { const p = await client.from('profiles').select('id,username,display_name,avatar_url').in('id', ids); if (p.error) throw p.error; profs = p.data || []; }
      const nick = new Map((c.data || []).map(x => [x.contact_user_id, x.nickname]));
      contactCache = { at: Date.now(), rows: profs.map(u => ({ user: u, nick: nick.get(u.id) || '' })) };
    }
    const q = query.toLocaleLowerCase();
    return contactCache.rows.filter(x => [x.nick, x.user.display_name, x.user.username].some(v => v && String(v).toLocaleLowerCase().includes(q))).slice(0, 10)
      .map(x => ({ user: x.user, name: x.nick || x.user.display_name || x.user.username || 'Contact', sub: x.user.username ? '@' + x.user.username : '' }));
  }
  function openContactResult(u) {
    resetUnifiedSearch(true);
    try { if (typeof startDirectConversation === 'function') Promise.resolve(startDirectConversation(u.user)).catch(() => {}); } catch (_) {}
  }
  function restoreChatList() {
    try {
      if (typeof lastLoadedConversationItems !== 'undefined' && lastLoadedConversationItems && typeof renderConversationList === 'function') renderConversationList(lastLoadedConversationItems);
      else if (typeof loadConversations === 'function') Promise.resolve(loadConversations()).catch(() => {});
    } catch (_) { try { if (typeof loadConversations === 'function') loadConversations(); } catch (__) {} }
  }
  function resetUnifiedSearch(clearValue) {
    clearTimeout(unifiedSearch.timer); unifiedSearch.token++;
    unifiedSearch.query = ''; unifiedSearch.chip = 'all'; unifiedSearch.res = null; setUnifiedMode(false);
    const host = ensureUnifiedSearch(); if (host) host.textContent = '';
    const input = searchInput(); if (clearValue && input) input.value = '';
    restoreChatList();
  }
  function openChatResult(conv) {
    resetUnifiedSearch(true);
    try { if (typeof openConversation === 'function') Promise.resolve(openConversation(conv)).catch(() => {}); } catch (_) {}
  }
  function openMessageResult(conv, msgId) { resetUnifiedSearch(true); jump(conv, msgId); }
  async function runUnifiedSearch(query, token) {
    const chats = chatRowsFor(query); let messages = [], files = [], contacts = [], failures = [];
    let ids = [];
    try { ids = typeof myConversationIds !== 'undefined' && myConversationIds ? [...myConversationIds] : []; } catch (_) {}
    if (!ids.length) ids = [...new Set([...document.querySelectorAll('#chatList [data-conversation]')].map(x => x.dataset.conversation).filter(Boolean))];
    let client = null; try { client = typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (_) {}
    if (client) { try { contacts = await contactRowsFor(client, query); } catch (_) { failures.push('Contacts could not be loaded.'); } if (token !== unifiedSearch.token) return; }
    if (client && ids.length) {
      const like = '%' + String(query).replace(/[\\%_]/g, '\\$&') + '%';
      const base = () => client.from('messages').select('id,conversation_id,content,created_at,sender_id,message_type,attachment_url,attachment_name,attachment_type,attachment_size,is_deleted').in('conversation_id', ids).eq('is_deleted', false);
      const [msgResult, fileResult] = await Promise.all([
        base().ilike('content', like).order('created_at', { ascending: false }).limit(25).then(r => r, () => ({ data: null, error: true })),
        base().not('attachment_url', 'is', null).ilike('attachment_name', like).order('created_at', { ascending: false }).limit(20).then(r => r, () => ({ data: null, error: true }))
      ]);
      if (token !== unifiedSearch.token) return;
      if (msgResult.error) failures.push('Messages could not be loaded.'); else messages = (msgResult.data || []).filter(m => !m.is_deleted);
      if (fileResult.error) failures.push('File names could not be searched.'); else files = (fileResult.data || []).filter(m => !m.is_deleted && m.attachment_url);
      const byId = new Map(files.map(f => [f.id, f]));
      messages.filter(m => m.attachment_url).forEach(m => byId.set(m.id, m));
      files = [...byId.values()].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)).slice(0, 20);
    } else if (!ids.length) {
      failures.push('Your chat list is still loading.');
    } else if (!client) {
      failures.push('Search is unavailable while offline.');
    }
    if (token !== unifiedSearch.token) return;
    renderUnifiedResults({ query, chats, contacts, messages, files, failures });
  }
  function handleChatSearchInput(retry) {
    const input = searchInput(); if (!input) return false;
    const query = input.value.trim(); clearTimeout(unifiedSearch.timer);
    const token = ++unifiedSearch.token; unifiedSearch.query = query;
    if (!query) { resetUnifiedSearch(false); return true; }
    setUnifiedMode(true);
    if (query.length < 2) { searchState('Type 2 or more characters to search chats, messages and files.', 'hint'); return true; }
    searchState('Searching chats, messages and files…', 'loading');
    unifiedSearch.timer = setTimeout(() => runUnifiedSearch(query, token).catch(() => {
      if (token === unifiedSearch.token) searchState('Search could not be completed. Check your connection and try again.', 'error');
    }), retry ? 0 : 240);
    return true;
  }
  function focusUnifiedSearch() {
    const nav = document.querySelector('.nav-item[data-tab="chatsPage"]');
    const page = document.getElementById('chatsPage');
    if (nav && page && !page.classList.contains('active')) nav.click();
    setTimeout(() => { const input = searchInput(); if (input) { input.focus(); try { input.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {} } }, 100);
    return true;
  }
  function openGlobalSearch() { return focusUnifiedSearch(); }
  try { if (window.VNX && VNX.commands) { VNX.commands.register({ id: 'global-search', title: 'Search all chats', keywords: 'find message search everywhere', run: openGlobalSearch }); VNX.commands.register({ id: 'starred', title: 'Starred messages', keywords: 'saved bookmarks favourites', run: openStarred }); } } catch (_) {}
  function entryButtons() {
    const pg = document.getElementById('chatsPage'); if (!pg) return;
    ensureUnifiedSearch();
    /* The main input is the only search control: no secondary Search chip/button. */
    const box = pg.querySelector('.search-box');
    const input = searchInput();
    if (input && !input.dataset.vn80Unified) {
      input.dataset.vn80Unified = '1';
      input.placeholder = 'Search chats, messages or files…';
      input.setAttribute('aria-label', 'Search chats, messages and files');
      input.addEventListener('keydown', e => { if (e.key === 'Escape' && input.value) { e.preventDefault(); input.value = ''; handleChatSearchInput(); } });
      if (input.value.trim()) handleChatSearchInput();
    }
    if (box) box.querySelectorAll('.vn80-search-all').forEach(n => n.remove());
    const toolbar = pg.querySelector('#vn39Chips');
    if (!toolbar) return; // vn39 builds its toolbar asynchronously; start() retries below.
    pg.querySelectorAll('.vn80-entry').forEach(n => n.remove());
    let star = toolbar.querySelector('.vn80-starred-entry');
    if (!star) {
      star = document.createElement('button'); star.type = 'button';
      star.className = 'vn80-starred-entry'; star.innerHTML = '<span class="vn80-starred-label">★ Starred</span>'; 
      star.setAttribute('aria-label', 'Open starred messages');
      star.title = 'Open your starred messages';
      star.addEventListener('click', openStarred);
    }
    const online = toolbar.querySelector('[data-f="online"]');
    if (online && online.nextElementSibling !== star) online.after(star);
    else if (!online && star.parentNode !== toolbar) toolbar.append(star);
  }

  /* ---------- F17 redact notification text / sender ---------- */
  function redact(title, body) {
    return { title: prefOf('hideNotifSender', false) === true ? 'VNmessenger' : title, body: prefOf('hideNotifText', false) === true ? 'New message' : body };
  }

  /* ---------- F16 blur in the app switcher ---------- */
  let cover = null;
  function blurOn(on) {
    try {
      if (on && prefOf('blurSwitcher', false) === true) { if (!cover) { cover = document.createElement('div'); cover.className = 'vn-blur-cover'; cover.setAttribute('aria-hidden', 'true'); document.body.appendChild(cover); } }
      else if (cover) { cover.remove(); cover = null; }
    } catch (_) {}
  }
  document.addEventListener('visibilitychange', () => blurOn(document.visibilityState === 'hidden'));
  window.addEventListener('pagehide', () => blurOn(true));
  window.addEventListener('pageshow', () => blurOn(false));

  /* ---------- F6 mark all read ---------- */
  function markAllRead() {
    let n = 0;
    try {
      document.querySelectorAll('#chatsPage [data-conversation]').forEach(e => { const id = e.getAttribute('data-conversation'); if (id && typeof markConversationRead === 'function') { markConversationRead(id); n++; } });
      if (n && typeof loadConversations === 'function') Promise.resolve(loadConversations()).catch(() => {});
    } catch (_) {}
    return n;
  }

  /* ---------- F10 download my data ---------- */
  async function downloadMyData() {
    const out = { exported_at: new Date().toISOString(), app: 'VNmessenger', settings: {}, profile: null, messages: [] };
    try { const raw = localStorage.getItem('vnm_prefs_v3'); out.settings = raw ? JSON.parse(raw) : {}; } catch (_) {}
    try {
      if (typeof supabaseClient !== 'undefined' && typeof currentProfile !== 'undefined' && currentProfile) {
        out.profile = { id: currentProfile.id, username: currentProfile.username, display_name: currentProfile.display_name || null };
        const r = await supabaseClient.from('messages').select('id,conversation_id,sender_id,content,message_type,created_at').order('created_at', { ascending: false }).limit(3000);
        if (r && r.data) out.messages = r.data;
      }
    } catch (_) {}
    try {
      const a = document.createElement('a'), u = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
      a.href = u; a.download = 'vnmessenger-my-data.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
    } catch (_) { return null; }
    return out;
  }

  /* ---------- settings rows ---------- */
  const HOURS = []; for (let h = 0; h < 24; h++) { const s = (h < 10 ? '0' : '') + h + ':00'; HOURS.push([s, s]); }
  const setPref = (k, v) => { try { VNX.set(k, v); } catch (_) { return false; } applyAll(); return true; };
  function settings() {
    const S = window.VNSettings; if (!S || !S.inject) return false;
    S.inject('notifications', { heading: 'Quiet hours', marker: 'v80quiet', keywords: 'quiet hours do not disturb night sleep silence mute schedule',
      rows: [
        S.toggle({ icon: 'bell', title: 'Quiet hours', sub: 'No message alerts in the app during these hours. Messages still arrive.', get: () => prefOf('quietOn', false) === true, set: v => setPref('quietOn', !!v) }),
        S.select({ icon: 'bell', title: 'From', options: HOURS, get: () => prefOf('quietFrom', '22:00'), set: v => setPref('quietFrom', v) }),
        S.select({ icon: 'bell', title: 'Until', options: HOURS, get: () => prefOf('quietTo', '07:00'), set: v => setPref('quietTo', v) })
      ] });
    S.inject('storage', { heading: 'Low-data mode', marker: 'v80low', keywords: 'low data saver reduce data mobile stream quality',
      rows: [S.select({ icon: 'wifi', title: 'Low-data mode', sub: 'Plays music at the lowest quality. Automatic follows your phone\u2019s Data Saver.',
        options: [['auto', 'Automatic'], ['on', 'On'], ['off', 'Off']], get: () => prefOf('lowData', 'auto'), set: v => setPref('lowData', v) })] });
    S.inject('accessibility', { heading: 'Back button', marker: 'v80back', keywords: 'back button gesture behaviour close panel chats',
      rows: [S.select({ icon: 'back', title: 'Back button', sub: 'Closes the top panel first. \u201CChats\u201D also returns to Chats before leaving the app.',
        options: [['panel', 'Close top panel'], ['chats', 'Always return to Chats']], get: () => prefOf('backMode', 'panel'), set: v => setPref('backMode', v) })] });
    S.inject('appearance', { heading: 'Startup', marker: 'v80start', keywords: 'startup page open app launch start screen home',
      rows: [S.select({ icon: 'layout', title: 'Open the app on', options: [['chats', 'Chats'], ['music', 'Music']], get: () => (prefOf('startPage', 'chats') === 'music' ? 'music' : 'chats'), set: v => setPref('startPage', v) })] });
    S.inject('advanced', { heading: 'Power saver', marker: 'v80power', keywords: 'power saver battery lite animation blur low end',
      rows: [S.toggle({ icon: 'bolt', title: 'Power saver', sub: 'No blur, heavy shadows or animated effects. Saves battery on older phones.', get: () => prefOf('powerSaver', false) === true, set: v => setPref('powerSaver', !!v) })] });
    S.inject('notifications', { heading: 'Privacy on the lock screen', marker: 'v80hide', keywords: 'hide message text sender notification lock screen preview privacy shared phone',
      rows: [
        S.toggle({ icon: 'eyeoff', title: 'Hide message text', sub: 'Alerts show \u201CNew message\u201D only (in-app alerts)', get: () => prefOf('hideNotifText', false) === true, set: v => setPref('hideNotifText', !!v) }),
        S.toggle({ icon: 'eyeoff', title: 'Hide sender name', sub: 'Alerts show \u201CVNmessenger\u201D instead of the name', get: () => prefOf('hideNotifSender', false) === true, set: v => setPref('hideNotifSender', !!v) })
      ] });
    S.inject('privacy', { heading: 'App switcher and your data', marker: 'v80priv', keywords: 'blur app switcher recent apps screenshot download my data export',
      rows: [
        S.toggle({ icon: 'lock', title: 'Blur app in app switcher', sub: 'Hides the screen in the recent-apps view', get: () => prefOf('blurSwitcher', false) === true, set: v => setPref('blurSwitcher', !!v) }),
        S.rowEl({ icon: 'download', title: 'Download my data', sub: 'Your settings and recent messages as one file', onClick: () => { downloadMyData(); } })
      ] });
    S.inject('chats', { heading: 'Chat list', marker: 'v80list', keywords: 'compact list mark all read link previews unread',
      rows: [
        S.toggle({ icon: 'layout', title: 'Compact chat list', sub: 'Smaller rows, more chats on screen', get: () => prefOf('compactList', false) === true, set: v => setPref('compactList', !!v) }),
        S.rowEl({ icon: 'search', title: 'Search all chats', sub: 'Find a message in any chat', onClick: () => { openGlobalSearch(); } }),
        S.rowEl({ icon: 'chat', title: 'Starred messages', sub: 'Messages you starred from the message menu', onClick: () => { openStarred(); } }),
        S.rowEl({ icon: 'chat', title: 'Mark all as read', sub: 'Clears every unread dot in your chat list', onClick: () => { const n = markAllRead(); try { VNX.toast(n ? 'All chats marked as read' : 'Open the Chats tab first'); } catch (_) {} } }),
        S.toggle({ icon: 'link', title: 'Link previews', sub: 'Off = no preview lookups for pasted links', get: () => prefOf('linkPreviews', true) !== false, set: v => setPref('linkPreviews', !!v) })
      ] });
    return true;
  }

  window.VN80 = { star, isStarred, openStarred, openGlobalSearch, focusUnifiedSearch, handleChatSearchInput, liveMutes, setMuteUntil, askMute, redact, markAllRead, downloadMyData, quietNow, quietCfg, quiet: () => quietNow(quietCfg()), lowData, startRoute, backAction, minutes, apply: applyAll };
  const start = () => { applyAll(); settings(); entryButtons(); setTimeout(entryButtons, 1500); setTimeout(entryButtons, 5000); };
  if (window.VNX && VNX.onChange) VNX.onChange(applyAll);
  try { if (navigator.connection && navigator.connection.addEventListener) navigator.connection.addEventListener('change', applyAll); } catch (_) {}
  document.addEventListener('vn:net', applyAll);   /* v81 */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
