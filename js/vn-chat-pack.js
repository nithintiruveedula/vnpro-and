/* =========================================================
   VNmessenger chat pack (v12.3)
   - Instagram-style reactions: slide-to-react, "+" for more emoji,
     badge on the bubble corner, tap a badge to see who reacted
   - Smart quick replies (on-device rules, no AI, no requests)
   - Text shortcuts: type "/" to expand saved phrases
   - Star messages (this device) with a Starred list
   - New-message counter on the scroll-down button
   Client only. Every part is wrapped so one failure never breaks chat.
========================================================= */
(function () {
  'use strict';
  if (window.VNChatPack) return;

  const $ = id => document.getElementById(id);
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safe = (fn, l) => { try { return fn(); } catch (e) { console.warn('[chatpack]', l || '', e); } };
  const toast = (m, t) => { try { showToast(m, t); } catch (_) {} };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const msgs = () => (typeof currentMessages !== 'undefined' ? currentMessages : []);
  const meId = () => (typeof currentProfile !== 'undefined' && currentProfile ? currentProfile.id : null);
  const convId = () => (typeof currentConversation !== 'undefined' && currentConversation ? currentConversation.id : null);
  const flag = (k, d) => get('vncp_' + k, d ? '1' : '0') === '1';

  /* =====================================================
     1. REACTIONS
  ===================================================== */
  const MORE = ['❤️', '😂', '😮', '😢', '😡', '👍', '🙏', '🔥', '😍', '👏', '🎉', '💯', '😘', '🥰', '😎', '🤩', '😭', '🥺', '😅', '🤣', '😊', '😉', '😏', '🤔', '🙄', '😴', '🤯', '😱', '🥳', '🤗', '😇', '🤝', '👌', '✌️', '🤞', '💪', '🙌', '👀', '💔', '💖', '💕', '✨', '⭐', '🌹', '🎂', '🍕', '☕', '🚀', '💀', '🫶'];
  const recent = () => { try { return JSON.parse(get('vncp_recent', '[]')); } catch (_) { return []; } };
  const pushRecent = e => { const r = [e, ...recent().filter(x => x !== e)].slice(0, 8); set('vncp_recent', JSON.stringify(r)); };

  function reactTo(cm, emoji) {
    const row = cm.__row; if (!row) return;
    const m = msgs().find(x => String(x.id) === row.dataset.messageId); if (!m) return;
    pushRecent(emoji);
    try { if (typeof addReaction === 'function') addReaction(m, emoji); } catch (_) {}
    cm.classList.remove('on'); setTimeout(() => cm.remove(), 180);
  }

  /* "+" opens the full emoji tray inside the same floating bar */
  function upgradeBar(bar) {
    if (bar.dataset.vncp) return; bar.dataset.vncp = '1';
    const cm = bar.closest('.vn-cm'); if (!cm) return;
    bar.querySelectorAll('button').forEach((b, i) => { b.style.setProperty('--i', i); });
    const plus = document.createElement('button'); plus.type = 'button'; plus.className = 'vncp-plus'; plus.setAttribute('aria-label', 'More reactions'); plus.textContent = '+';
    plus.addEventListener('click', e => {
      e.stopPropagation();
      const rec = recent();
      const list = [...new Set([...rec, ...MORE])];
      const tray = document.createElement('div'); tray.className = 'vncp-tray';
      tray.innerHTML = (rec.length ? '<small>Recent</small>' : '') + '<div class="grid">' + list.map(x => `<button type="button" data-e="${esc(x)}">${esc(x)}</button>`).join('') + '</div>';
      tray.addEventListener('click', ev => { const b = ev.target.closest('button[data-e]'); if (b) { ev.stopPropagation(); reactTo(cm, b.dataset.e); } });
      bar.replaceChildren(tray); bar.classList.add('vncp-open');
      requestAnimationFrame(() => {
        const r = bar.getBoundingClientRect(), L = parseFloat(bar.style.left) || 0;
        if (r.right > innerWidth - 8) bar.style.left = (L - (r.right - innerWidth + 8)) + 'px';
        else if (r.left < 8) bar.style.left = (L + (8 - r.left)) + 'px';
      });
    });
    bar.appendChild(plus);
    /* remember what gets used */
    bar.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.classList.contains('vncp-plus') && b.textContent.length <= 4) pushRecent(b.textContent); }, true);
  }

  /* slide-to-react: finger stays down after the long press, slide over the bar, release */
  let sliding = null;
  function slideMove(e) {
    const cm = document.querySelector('.vn-cm.on'); if (!cm) { sliding = null; return; }
    const bar = cm.querySelector('.vn-cm-bar'); if (!bar || bar.classList.contains('vncp-open')) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const b = el && el.closest && el.closest('.vn-cm-bar > button:not(.vncp-plus)');
    if (sliding !== b) {
      if (sliding) sliding.classList.remove('vncp-hot');
      sliding = b || null;
      if (sliding) { sliding.classList.add('vncp-hot'); try { navigator.vibrate && navigator.vibrate(4); } catch (_) {} }
    }
  }
  function slideUp() {
    if (sliding) { const b = sliding; sliding = null; b.classList.remove('vncp-hot'); b.click(); }
  }

  /* who reacted */
  function nameOf(uid) {
    if (uid === meId()) return 'You';
    const t = $('chatUserName'); const n = t && t.textContent.trim();
    return n && (!currentConversation || !currentConversation.is_group) ? n : 'Member';
  }
  function whoSheet(messageId, startEmoji) {
    const data = (typeof reactionsByMessage !== 'undefined' && reactionsByMessage[messageId]) || {};
    const emojis = Object.keys(data).filter(e => data[e].size); if (!emojis.length) return;
    const m = msgs().find(x => String(x.id) === String(messageId));
    const ov = document.createElement('div'); ov.className = 'vn12-sheet-ov';
    const sh = document.createElement('div'); sh.className = 'vn12-sheet';
    ov.appendChild(sh); document.body.appendChild(ov);
    let tab = startEmoji && emojis.includes(startEmoji) ? startEmoji : 'all';
    const close = () => { ov.style.opacity = 0; setTimeout(() => ov.remove(), 160); };
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    const draw = () => {
      const d = (typeof reactionsByMessage !== 'undefined' && reactionsByMessage[messageId]) || {};
      const es = Object.keys(d).filter(e => d[e].size); if (!es.length) { close(); return; }
      if (tab !== 'all' && !es.includes(tab)) tab = 'all';
      const rows = []; es.forEach(e => { if (tab === 'all' || tab === e) d[e].forEach(uid => rows.push([uid, e])); });
      const total = es.reduce((n, e) => n + d[e].size, 0);
      sh.innerHTML = `<div class="vn12-grip"></div><h3>Reactions</h3>
        <div class="vncp-tabs"><button class="${tab === 'all' ? 'on' : ''}" data-t="all">All ${total}</button>${es.map(e => `<button class="${tab === e ? 'on' : ''}" data-t="${esc(e)}">${esc(e)} ${d[e].size}</button>`).join('')}</div>
        <div class="vncp-who">${rows.map(([uid, e]) => `<div class="r ${uid === meId() ? 'me' : ''}" data-u="${esc(uid)}" data-e="${esc(e)}"><i>${esc(nameOf(uid).charAt(0).toUpperCase())}</i><span><b>${esc(nameOf(uid))}</b>${uid === meId() ? '<small>Tap to remove</small>' : ''}</span><em>${esc(e)}</em></div>`).join('')}</div>`;
      sh.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; draw(); });
      sh.querySelectorAll('.r.me').forEach(r => r.onclick = async () => {
        try { if (m && typeof removeReaction === 'function') await removeReaction(m, r.dataset.e); } catch (_) {}
        setTimeout(draw, 60);
      });
    };
    draw();
  }
  function initReactionTap() {
    const box = $('messages'); if (!box || box.dataset.vncpTap) return; box.dataset.vncpTap = '1';
    box.addEventListener('click', e => {
      const chip = e.target.closest && e.target.closest('.bubble > .reactions .reaction'); if (!chip) return;
      const row = chip.closest('.message-row'); if (!row) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      whoSheet(row.dataset.messageId, chip.dataset.emoji);
    }, true);
  }

  /* =====================================================
     2. SMART QUICK REPLIES (rules, on this device)
  ===================================================== */
  const RULES = [
    [/\b(thanks|thank you|thx|ty)\b/i, ["You're welcome 😊", 'Anytime!', 'No problem']],
    [/\b(sorry|apolog)/i, ['No worries', "It's okay", 'All good 🙂']],
    [/\b(congrat|well done|happy birthday|hbd)/i, ['Thank you! 🎉', 'Thanks so much 😊', '🙏']],
    [/\b(good night|gn|sleep well)\b/i, ['Good night 🌙', 'Sleep well!', 'Sweet dreams']],
    [/\b(bye|see you|see ya|talk later|ttyl)\b/i, ['Bye! 👋', 'Talk soon', 'Take care']],
    [/\b(good morning|gm)\b/i, ['Good morning ☀️', 'Morning! 😊', 'Hey, morning!']],
    [/\b(how are you|how r u|how are u|hru|what'?s up|wassup|sup)\b/i, ["I'm good, you?", 'Doing great 😊', 'Busy but fine, you?']],
    [/\b(where are you|where r u|where r you)\b/i, ["I'm on my way", 'At home', 'Will share my location']],
    [/\b(when|what time)\b.*\?/i, ['Let me check', 'Around evening', 'Tomorrow?']],
    [/\b(call me|can we talk|are you free|free now)\b/i, ['Give me 5 minutes', 'Calling you now', 'Not right now, later?']],
    [/\b(ok|okay|sure|alright|fine|cool|done)\b[.!]*$/i, ['👍', 'Great', 'Perfect']],
    [/^(hi|hello|hey|hii+|heyy+|yo)\b/i, ['Hey! 👋', 'Hello!', "Hi, what's up?"]],
    [/\b(love you|miss you|luv u)\b/i, ['Love you too ❤️', 'Miss you too', '🥰']]
  ];
  const YESNO = /^(do|does|did|are|is|am|can|could|will|would|should|have|has|shall|wanna|want to)\b/i;
  function suggestionsFor(text) {
    const t = (text || '').trim(); if (!t || t.length > 220) return [];
    for (const [re, out] of RULES) if (re.test(t)) return out;
    if (t.includes('?')) return YESNO.test(t) ? ['Yes', 'No', 'Maybe later'] : ['Let me check', 'Not sure yet', 'Tell me more'];
    return [];
  }
  let qr;
  function ensureQr() {
    if (qr && qr.isConnected) return qr;
    const input = $('messageInput'); if (!input) return null;
    const composer = input.closest('.composer') || input.parentElement; if (!composer || !composer.parentElement) return null;
    qr = document.createElement('div'); qr.id = 'vncpQuick'; qr.hidden = true; qr.setAttribute('role', 'group'); qr.setAttribute('aria-label', 'Quick replies');
    composer.parentElement.insertBefore(qr, composer);
    qr.addEventListener('click', e => {
      const b = e.target.closest('button[data-t]'); if (!b) return;
      const inp = $('messageInput'); if (!inp) return;
      inp.value = b.dataset.t; inp.dispatchEvent(new Event('input', { bubbles: true }));
      qr.hidden = true;
      if (flag('qrSend', true) && $('sendBtn')) $('sendBtn').click(); else inp.focus();
    });
    return qr;
  }
  function refreshQuick() {
    const el = ensureQr(); if (!el) return;
    if (!flag('quick', true)) { el.hidden = true; return; }
    const list = msgs(); const last = list[list.length - 1];
    const input = $('messageInput');
    if (!last || last.sender_id === meId() || last.is_deleted || last.message_type !== 'text' || (input && input.value.trim())) { el.hidden = true; return; }
    if (Date.now() - new Date(last.created_at).getTime() > 6 * 3600 * 1000) { el.hidden = true; return; }
    const s = suggestionsFor(typeof vnPrettyContent === 'function' ? vnPrettyContent(last.content) : last.content);
    if (!s.length) { el.hidden = true; return; }
    el.innerHTML = '<span class="ic">⚡</span>' + s.map(t => `<button type="button" data-t="${esc(t)}">${esc(t)}</button>`).join('');
    el.hidden = false;
  }

  /* =====================================================
     3. TEXT SHORTCUTS  (/omw, /brb ...)
  ===================================================== */
  const DEFAULT_SNIPS = [
    { k: 'omw', t: 'On my way 🚗' }, { k: 'brb', t: 'Be right back' }, { k: 'ty', t: 'Thank you so much!' },
    { k: 'call', t: 'Can we talk on a call?' }, { k: 'later', t: 'Can I get back to you later today?' }
  ];
  const snips = () => { try { const v = JSON.parse(get('vncp_snips', 'null')); return Array.isArray(v) ? v : DEFAULT_SNIPS; } catch (_) { return DEFAULT_SNIPS; } };
  const saveSnips = a => set('vncp_snips', JSON.stringify(a));
  let pop;
  function initSnippets() {
    const input = $('messageInput'); if (!input || input.dataset.vncpSnip) return; input.dataset.vncpSnip = '1';
    const hide = () => { if (pop) pop.hidden = true; };
    input.addEventListener('input', () => {
      if (!flag('snips', true)) return hide();
      const m = /^\/(\w*)$/.exec(input.value); if (!m) return hide();
      const hits = snips().filter(s => s.k.toLowerCase().startsWith(m[1].toLowerCase())).slice(0, 5);
      if (!hits.length) return hide();
      if (!pop || !pop.isConnected) {
        pop = document.createElement('div'); pop.id = 'vncpSnip';
        const comp = input.closest('.composer') || input.parentElement; comp.parentElement.insertBefore(pop, comp);
        pop.addEventListener('click', e => {
          const b = e.target.closest('button[data-i]'); if (!b) return;
          const s = snips()[+b.dataset.i]; if (!s) return;
          input.value = s.t; input.dispatchEvent(new Event('input', { bubbles: true })); input.focus(); pop.hidden = true;
        });
      }
      const all = snips();
      pop.innerHTML = hits.map(s => `<button type="button" data-i="${all.indexOf(s)}"><b>/${esc(s.k)}</b><span>${esc(s.t)}</span></button>`).join('');
      pop.hidden = false;
    });
  }
  function snippetSheet() {
    const ov = document.createElement('div'); ov.className = 'vn12-sheet-ov';
    const sh = document.createElement('div'); sh.className = 'vn12-sheet'; ov.appendChild(sh); document.body.appendChild(ov);
    const close = () => { ov.style.opacity = 0; setTimeout(() => ov.remove(), 160); };
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    const draw = () => {
      const a = snips();
      sh.innerHTML = `<div class="vn12-grip"></div><h3>Text shortcuts</h3><p class="sub">Type / then the shortcut in any chat. Tap it to fill the message.</p>
        ${a.map((s, i) => `<div class="vncp-snip"><input data-k="${i}" value="${esc(s.k)}" maxlength="12" aria-label="Shortcut"><input data-v="${i}" value="${esc(s.t)}" maxlength="300" aria-label="Text"><button data-d="${i}" aria-label="Delete">✕</button></div>`).join('')}
        <div style="display:flex;gap:8px;margin-top:12px"><button class="vn12-btn" id="vncpAdd">Add shortcut</button><button class="vn12-btn ghost" id="vncpReset">Reset</button></div>`;
      sh.querySelectorAll('[data-k]').forEach(i => i.onchange = () => { const x = snips(); x[+i.dataset.k].k = i.value.replace(/\W/g, ''); saveSnips(x); });
      sh.querySelectorAll('[data-v]').forEach(i => i.onchange = () => { const x = snips(); x[+i.dataset.v].t = i.value; saveSnips(x); });
      sh.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { const x = snips(); x.splice(+b.dataset.d, 1); saveSnips(x); draw(); });
      sh.querySelector('#vncpAdd').onclick = () => { const x = snips(); x.push({ k: 'new' + (x.length + 1), t: '' }); saveSnips(x); draw(); };
      sh.querySelector('#vncpReset').onclick = () => { saveSnips(DEFAULT_SNIPS); draw(); };
    };
    draw();
  }

  /* =====================================================
     4. STARRED MESSAGES (this device)
  ===================================================== */
  const stars = () => { try { return JSON.parse(get('vncp_stars', '{}')); } catch (_) { return {}; } };
  const saveStars = o => set('vncp_stars', JSON.stringify(o));
  function toggleStar(m) {
    const s = stars(); const id = String(m.id);
    if (s[id]) { delete s[id]; toast('Removed from starred'); }
    else {
      const txt = (typeof vnPrettyContent === 'function' ? vnPrettyContent(m.content) : m.content) || 'Attachment';
      s[id] = { c: convId(), t: String(txt).slice(0, 140), ts: Date.now(), who: m.sender_id === meId() ? 'You' : (($('chatUserName') || {}).textContent || '').trim() || 'Them' };
      toast('Starred ★');
    }
    saveStars(s); markStars();
  }
  function markStars() {
    const s = stars();
    document.querySelectorAll('#messages .message-row').forEach(r => r.classList.toggle('vncp-starred', !!s[r.dataset.messageId]));
  }
  function starsSheet() {
    const ov = document.createElement('div'); ov.className = 'vn12-sheet-ov';
    const sh = document.createElement('div'); sh.className = 'vn12-sheet'; ov.appendChild(sh); document.body.appendChild(ov);
    const close = () => { ov.style.opacity = 0; setTimeout(() => ov.remove(), 160); };
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    const s = stars(); const items = Object.entries(s).sort((a, b) => b[1].ts - a[1].ts);
    sh.innerHTML = `<div class="vn12-grip"></div><h3>Starred messages</h3><p class="sub">Saved on this device only.</p>` +
      (items.length ? items.map(([id, v]) => `<div class="vncp-star" data-id="${esc(id)}" data-c="${esc(v.c || '')}"><span><b>${esc(v.who)}</b>${esc(v.t)}</span><button data-u="${esc(id)}" aria-label="Unstar">★</button></div>`).join('') : '<p class="sub">Nothing starred yet. Long-press a message and choose Star.</p>');
    sh.addEventListener('click', async e => {
      const u = e.target.closest('[data-u]');
      if (u) { e.stopPropagation(); const x = stars(); delete x[u.dataset.u]; saveStars(x); markStars(); u.closest('.vncp-star').remove(); return; }
      const row = e.target.closest('.vncp-star'); if (!row) return;
      const id = row.dataset.id, c = row.dataset.c; close();
      try { if (c && c !== convId() && typeof openConversation === 'function') { await openConversation(c); setTimeout(() => window.VN12 && VN12.jump && VN12.jump(id), 800); } else window.VN12 && VN12.jump && VN12.jump(id); } catch (_) {}
    });
  }
  /* add Star to the long-press menu */
  function upgradeMenuList(list) {
    if (list.dataset.vncp) return; list.dataset.vncp = '1';
    const cm = list.closest('.vn-cm'); const row = cm && cm.__row; if (!row) return;
    const m = msgs().find(x => String(x.id) === row.dataset.messageId); if (!m || m.is_deleted) return;
    if ([...list.querySelectorAll('button > span:first-child')].some(x => /^(un)?star$/i.test(x.textContent.trim()))) return;   /* v97: the toolbar already has Star */
    const on = !!stars()[String(m.id)];
    const b = document.createElement('button'); b.type = 'button';
    b.innerHTML = `<span>${on ? 'Unstar' : 'Star'}</span><svg viewBox="0 0 24 24" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><polygon points="12 2 15.1 8.6 22 9.3 17 14 18.5 21 12 17.5 5.5 21 7 14 2 9.3 8.9 8.6 12 2"/></svg>`;
    b.onclick = e => { e.stopPropagation(); toggleStar(m); cm.classList.remove('on'); setTimeout(() => cm.remove(), 180); };
    list.insertBefore(b, list.children[1] || null);
  }

  /* =====================================================
     5. New-message counter on the scroll-down button
  ===================================================== */
  let unseen = 0;
  function initFab() {
    const box = $('messages'), fab = $('scrollBottomFab'); if (!box || !fab || box.dataset.vncpFab) return; box.dataset.vncpFab = '1';
    let badge = fab.querySelector('.vncp-badge'); if (!badge) { badge = document.createElement('i'); badge.className = 'vncp-badge'; badge.hidden = true; fab.appendChild(badge); }
    const nearBottom = () => box.scrollHeight - box.scrollTop - box.clientHeight < 160;
    const upd = () => { badge.hidden = unseen < 1; badge.textContent = unseen > 99 ? '99+' : unseen; };
    box.addEventListener('scroll', () => { if (nearBottom() && unseen) { unseen = 0; upd(); } }, { passive: true });
    new MutationObserver(muts => {
      for (const mu of muts) for (const n of mu.addedNodes) {
        if (n.nodeType === 1 && n.classList.contains('message-row') && n.classList.contains('theirs') && n.nextElementSibling === null && !nearBottom()) { unseen++; upd(); }
      }
    }).observe(box, { childList: true });
    fab.addEventListener('click', () => { unseen = 0; upd(); });
  }

  /* =====================================================
     Settings → Chats: "Chat efficiency" group
  ===================================================== */
  /* plan75 U1: rows come from the shared Settings builder */
  const BOLT = '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>';
  function swRow(title, sub, key, def) {
    return VNSettings.toggle({ iconPath: BOLT, title, sub, data: { vncp: '1' },
      get: () => flag(key, def), set: v => { set('vncp_' + key, v ? '1' : '0'); refreshQuick(); return true; } });
  }
  function linkRow(title, sub, fn, svgPath) {
    return VNSettings.rowEl({ iconPath: svgPath, title, sub, end: '›', onClick: fn, data: { vncp: '1' } });
  }
  function injectSettings() {
    if (!window.VNSettings || !VNSettings.inject) return false;
    return VNSettings.inject('chats', {
      heading: 'Chat efficiency', at: 'start', marker: 'vncp', keywords: 'quick replies shortcuts snippets stars',
      rows: [
        swRow('Smart quick replies', 'One-tap answers under the last message (works on this device, no AI)', 'quick', true),
        swRow('Quick reply sends at once', 'Off = it only fills the message box', 'qrSend', true),
        swRow('Text shortcuts', 'Type / to expand saved phrases', 'snips', true),
        linkRow('Edit shortcuts', 'Add your own, like /omw', snippetSheet, '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>'),
        linkRow('Starred messages', 'Messages you saved on this device', starsSheet, '<polygon points="12 2 15.1 8.6 22 9.3 17 14 18.5 21 12 17.5 5.5 21 7 14 2 9.3 8.9 8.6 12 2"/>')
      ]
    });
  }

  /* =====================================================
     boot
  ===================================================== */
  /* =====================================================
     DRAFTS IN THE CHAT LIST (4C-2)
     A short, escaped "Draft: …" line for a conversation that has an
     unsent message. Reads the existing vn_drafts store through
     VNUpgrade, so there is no second copy of the data anywhere.
  ===================================================== */
  function draftTag(conversationId) {
    try {
      if (!conversationId) return '';
      if (window.VNX && VNX.get && VNX.get('showDrafts') === false) return '';
      const U = window.VNUpgrade;
      const text = U && U.getLocalDraft ? U.getLocalDraft(conversationId) : '';
      const t = String(text || '').replace(/\s+/g, ' ').trim();
      if (!t) return '';
      const cut = t.length > 60 ? t.slice(0, 60).replace(/\s+\S*$/, '') + '…' : t;
      return '<span class="list-draft">Draft: ' + esc(cut) + '</span>';
    } catch (_) { return ''; }
  }

  function boot() {
    document.addEventListener('pointermove', e => { if (document.querySelector('.vn-cm.on')) slideMove(e); }, { passive: true, capture: true });
    document.addEventListener('pointerup', slideUp, { capture: true });
    document.addEventListener('pointercancel', () => { if (sliding) { sliding.classList.remove('vncp-hot'); sliding = null; } }, { capture: true });
    const scan = () => {
      safe(initReactionTap, 'rtap'); safe(initSnippets, 'snip'); safe(initFab, 'fab'); safe(injectSettings, 'settings');
      document.querySelectorAll('.vn-cm-bar:not([data-vncp])').forEach(b => safe(() => upgradeBar(b), 'bar'));
      document.querySelectorAll('.vn-cm-list:not([data-vncp])').forEach(l => safe(() => upgradeMenuList(l), 'list'));
    };
    const light = debounce(() => { safe(refreshQuick, 'qr'); safe(markStars, 'stars'); }, 120);
    scan();
    new MutationObserver(muts => {
      let needScan = false, msgChange = false;
      for (const mu of muts) {
        const t = mu.target;
        if (t && t.id === 'messages') msgChange = true;
        if (mu.addedNodes.length) needScan = true;
      }
      if (needScan) scan();
      if (msgChange) light();
    }).observe(document.body, { childList: true, subtree: true });
    const inp = $('messageInput'); if (inp) inp.addEventListener('input', light, { passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) light(); });
    if (window.VNX && VNX.commands && VNX.commands.register) safe(() => {
      VNX.commands.register({ id: 'cp-stars', title: 'Starred messages', keywords: 'saved bookmarks', run: starsSheet });
      VNX.commands.register({ id: 'cp-snips', title: 'Text shortcuts', keywords: 'snippets templates canned', run: snippetSheet });
    });
  }
  window.VNChatPack = { suggestionsFor, starsSheet, snippetSheet, draftTag };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
