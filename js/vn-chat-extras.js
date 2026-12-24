/* =========================================================
   VNmessenger v113 — chat extras: polls and the reply / tone helper.
   Polls: a poll is a normal chat message "[vn-poll]{p,q,o}" (p = poll id, q = question, o = options, a small copy so the card shows at once)
   plus the tables from migration 044. Votes and counts only ever go through the vn_poll_* functions. If 044 is not applied the card still
   shows the question and options and says "Polls are not set up yet" instead of failing.
   Reply helper: one sheet in the chat menu: three suggested replies (tap to fill the message box) and tone rewrites of what you typed.
   Both only call the AI when you tap. Loaded lazily with the other feature scripts; every step is guarded.
========================================================= */
(function () {
  'use strict';
  if (window.VNChatExtras) return;
  const D = document, MARK = '[vn-poll]';
  const $ = id => D.getElementById(id);
  const sb = () => { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (_) { return null; } };
  const me = () => { try { return typeof currentProfile !== 'undefined' ? currentProfile : null; } catch (_) { return null; } };
  const conv = () => { try { return typeof currentConversation !== 'undefined' ? currentConversation : null; } catch (_) { return null; } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
  const toast = (m, t) => { try { if (window.VNX && VNX.toast) VNX.toast(m, t || 'info'); else if (typeof showToast === 'function') showToast(m); } catch (_) {} };

  /* ---------------------------------------------------------- a small bottom sheet */
  function sheet(id, title, html, onClick) {
    const old = $(id); if (old) old.remove();
    const el = D.createElement('div'); el.id = id; el.className = 'vnx-sheet';
    el.innerHTML = '<div class="vnx-sheet-b" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><div class="vnx-handle"></div><h3>' + esc(title) + '</h3><div class="vnx-body">' + html + '</div></div>';
    const shut = () => { el.classList.remove('on'); setTimeout(() => el.remove(), 180); D.removeEventListener('keydown', key, true); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } };
    el.addEventListener('click', e => { if (e.target === el) return shut(); if (onClick) onClick(e, shut, el); });
    D.addEventListener('keydown', key, true);
    D.body.appendChild(el); requestAnimationFrame(() => el.classList.add('on'));
    return { el, shut, body: el.querySelector('.vnx-body') };
  }

  /* ---------------------------------------------------------- polls: create */
  const DEFAULT_OPTS = 2, MAX_OPTS = 6;
  function openCreate() {
    const c = conv(); if (!c || !c.id) return toast('Open a chat first.');
    const row = i => '<input class="vnx-in" data-o maxlength="60" placeholder="Option ' + (i + 1) + '" aria-label="Option ' + (i + 1) + '">';
    let h = '<label class="vnx-l" for="vnxQ">Question</label><input id="vnxQ" class="vnx-in" maxlength="200" placeholder="Pizza or burgers tonight?" autocomplete="off">';
    h += '<label class="vnx-l">Options</label><div id="vnxOpts">' + Array.from({ length: DEFAULT_OPTS }, (_, i) => row(i)).join('') + '</div>';
    h += '<button type="button" class="vnx-ghost" data-a="add">+ Add option</button>';
    h += '<button type="button" class="vnx-tog" data-a="multi" aria-pressed="false"><span><b>Allow several answers</b><small>People can pick more than one</small></span><i></i></button>';
    h += '<div class="vnx-act"><button type="button" class="vnx-ghost" data-a="x">Cancel</button><button type="button" class="vnx-go" data-a="make">Send poll</button></div>';
    const S = sheet('vnxPollSheet', 'Create a poll', h, async (e, shut, el) => {
      const a = e.target.closest('[data-a]'); if (!a) return; const k = a.dataset.a;
      if (k === 'x') return shut();
      if (k === 'multi') return a.setAttribute('aria-pressed', String(a.getAttribute('aria-pressed') !== 'true'));
      if (k === 'add') { const box = el.querySelector('#vnxOpts'), n = box.querySelectorAll('[data-o]').length; if (n >= MAX_OPTS) return; box.insertAdjacentHTML('beforeend', row(n)); a.hidden = box.querySelectorAll('[data-o]').length >= MAX_OPTS; return; }
      if (k === 'make') {
        const q = el.querySelector('#vnxQ').value.trim(), opts = [...el.querySelectorAll('[data-o]')].map(i => i.value.trim()).filter(Boolean), multi = el.querySelector('[data-a="multi"]').getAttribute('aria-pressed') === 'true';
        if (!q) return toast('Write the question first.', 'warning');
        if (opts.length < 2) return toast('Add at least two options.', 'warning');
        a.disabled = true;
        try { await createPoll(c.id, q, opts, multi); shut(); } catch (err) { a.disabled = false; toast(err && err.message || 'Could not send the poll.', 'error'); }
      }
    });
    setTimeout(() => { const q = S.el.querySelector('#vnxQ'); if (q) try { q.focus({ preventScroll: true }); } catch (_) {} }, 120);
  }
  const WHY = { not_in_chat: 'Pick a chat you are in.', bad_poll: 'That poll is not valid.', bad_options: 'Use 2 to 6 options.', slow_down: 'Slow down: too many polls in the last hour.', suspended: 'This account is suspended.' };
  async function createPoll(convId, q, opts, multi) {
    const c = sb(), p = me(); if (!c || !p) throw new Error('You are offline.');
    const r = await c.rpc('vn_poll_create', { p_conv: convId, p_q: q, p_opts: opts, p_multi: multi });
    if (r.error) throw new Error(/function|schema cache|does not exist|42883|PGRST202/i.test(String(r.error.message || r.error.code)) ? 'Polls are not set up yet.' : 'Could not create the poll.');
    if (!r.data || !r.data.ok) throw new Error(WHY[r.data && r.data.reason] || 'Could not create the poll.');
    const card = { p: r.data.id, q: q.slice(0, 200), o: opts.slice(0, MAX_OPTS).map(x => x.slice(0, 60)), m: multi ? 1 : 0 };
    const { error } = await c.from('messages').insert({ conversation_id: convId, sender_id: p.id, content: MARK + JSON.stringify(card), message_type: 'text' });
    if (error) throw new Error('The poll was created but could not be sent. Try again.');
  }

  /* ---------------------------------------------------------- polls: card in the thread */
  const parse = text => { if (typeof text !== 'string' || !text.startsWith(MARK)) return null; try { const j = JSON.parse(text.slice(MARK.length)); return j && typeof j.p === 'string' && /^[0-9a-f-]{36}$/i.test(j.p) && typeof j.q === 'string' && Array.isArray(j.o) ? j : null; } catch (_) { return null; } };
  const cache = {}, cards = {};          // poll id -> last answer from vn_poll_get ; poll id -> [card elements]
  let queue = Promise.resolve();
  function load(id) { queue = queue.then(() => fetchPoll(id)).catch(() => {}); return queue; }
  async function fetchPoll(id) {
    const c = sb(); if (!c) return;
    try {
      const r = await c.rpc('vn_poll_get', { p_poll: id });
      if (r.error) { cache[id] = { ok: false, missing: true }; }
      else cache[id] = r.data && r.data.ok ? r.data : { ok: false, reason: r.data && r.data.reason };
    } catch (_) { return; }
    paintAll(id);
  }
  function paintAll(id) { (cards[id] || []).forEach(el => { if (el.isConnected) paint(el, id); }); cards[id] = (cards[id] || []).filter(el => el.isConnected); }
  function paint(el, id) {
    const j = el.__poll, d = cache[id], ok = !!(d && d.ok), opts = ok ? d.o : j.o, counts = ok ? d.c : [], mine = ok ? d.mine : [], total = counts.reduce((a, b) => a + b, 0), closed = ok && d.closed;
    el.innerHTML = '<div class="vnx-pq"><span aria-hidden="true">📊</span><b>' + esc(ok ? d.q : j.q) + '</b></div><div class="vnx-popts" role="group" aria-label="Poll options">' +
      opts.map((o, i) => { const n = counts[i] || 0, pct = total ? Math.round(100 * n / total) : 0, on = mine.indexOf(i) >= 0;
        return '<button type="button" class="vnx-po' + (on ? ' on' : '') + '" data-i="' + i + '" aria-pressed="' + on + '"' + (closed || !ok ? ' disabled' : '') + '><i style="width:' + (ok ? pct : 0) + '%"></i><span class="vnx-pt">' + esc(o) + '</span>' + (ok ? '<em>' + n + '</em>' : '') + '</button>'; }).join('') + '</div>' +
      '<div class="vnx-pf"><small>' + (!d ? 'Loading votes…' : d.missing ? 'Polls are not set up yet' : !ok ? 'This poll is not available' : (d.voters || 0) + (d.voters === 1 ? ' voter' : ' voters') + (d.multi ? ' · pick several' : '') + (closed ? ' · closed' : '')) + '</small>' +
      (ok && d.owner && !closed ? '<button type="button" class="vnx-pc" data-close="1">Close poll</button>' : '') + '</div>';
  }
  async function vote(el, i) {
    const id = el.__poll.p, c = sb(); if (!c) return;
    const prev = cache[id]; if (!prev || !prev.ok || prev.closed) return;
    const next = JSON.parse(JSON.stringify(prev)), has = next.mine.indexOf(i) >= 0;     // show the pick at once, the server answer replaces it
    if (next.multi) { if (has) { next.mine = next.mine.filter(x => x !== i); next.c[i]--; } else { next.mine.push(i); next.c[i]++; } }
    else { next.mine.forEach(x => { next.c[x]--; }); if (has) next.mine = []; else { next.mine = [i]; next.c[i]++; } }
    cache[id] = next; paintAll(id);
    try { const r = await c.rpc('vn_poll_vote', { p_poll: id, p_opt: i }); if (r.error || !r.data || !r.data.ok) throw new Error('x'); cache[id] = r.data; }
    catch (_) { cache[id] = prev; toast('Could not save your vote.', 'error'); }
    paintAll(id);
  }
  async function closePoll(el) {
    const id = el.__poll.p, c = sb(); if (!c) return;
    try { const r = await c.rpc('vn_poll_close', { p_poll: id }); if (r.data && r.data.ok) cache[id] = r.data; else throw new Error('x'); } catch (_) { toast('Could not close the poll.', 'error'); }
    paintAll(id);
  }
  function decorate(row, j) {
    const text = row.querySelector('.message-text'); if (!text) return;
    const el = D.createElement('div'); el.className = 'vnx-poll'; el.__poll = j; (cards[j.p] = cards[j.p] || []).push(el);
    el.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('.vnx-po'); if (b && !b.disabled) return vote(el, +b.dataset.i); if (e.target.closest('[data-close]')) closePoll(el); });
    paint(el, j.p); text.replaceChildren(el); row.querySelectorAll('.link-embed').forEach(n => n.remove());
    if (!cache[j.p]) load(j.p);
  }
  const prevCreate = typeof window.createMessageElement === 'function' ? window.createMessageElement : null;
  if (prevCreate) {
    window.createMessageElement = function (message) {
      const row = prevCreate.apply(this, arguments);
      try { const j = message && !message.is_deleted && parse(message.content); if (j) decorate(row, j); } catch (e) { console.error('[poll] card', e); }
      return row;
    };
  }
  /* counts of polls that are on screen refresh now and then (only while the app is visible) */
  (function tick() { setTimeout(() => { if (!D.hidden) Object.keys(cards).forEach(id => { if ((cards[id] || []).some(el => el.isConnected) && !(cache[id] && (cache[id].closed || cache[id].missing))) load(id); }); tick(); }, 25000); })();

  /* ---------------------------------------------------------- reply / tone helper */
  const TONES = [['friendly', 'Friendlier', 'warmer and friendlier'], ['polite', 'More polite', 'more polite and respectful'], ['short', 'Shorter', 'shorter and to the point'], ['fun', 'Funnier', 'light and funny'], ['firm', 'Firmer', 'clearer and more confident, still kind']];
  const ai = () => (typeof window.callAI === 'function' ? window.callAI : null);
  const input = () => $('messageInput');
  function recent() { try { return currentMessages.filter(x => x.content && !x.is_deleted && !/^\[vn-/.test(x.content)).slice(-6); } catch (_) { return []; } }
  function fill(text) { const i = input(); if (!i) return; i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); try { i.focus(); } catch (_) {} }
  function openHelper() {
    const draft = (input() && input().value || '').trim(), has = recent().length;
    let h = '<p class="vnx-sub">The text is sent to the AI only when you tap a button.</p>';
    h += '<button type="button" class="vnx-row" data-a="replies"' + (has ? '' : ' disabled') + '><b>💬 Suggest replies</b><small>' + (has ? 'Three ideas you can tap' : 'Nothing to reply to yet') + '</small></button>';
    h += '<div class="vnx-cap">Rewrite what I typed' + (draft ? '' : ' (type a message first)') + '</div><div class="vnx-chips">' + TONES.map(t => '<button type="button" class="vnx-chip" data-t="' + t[0] + '"' + (draft ? '' : ' disabled') + '>' + t[1] + '</button>').join('') + '<button type="button" class="vnx-chip" data-a="check"' + (draft ? '' : ' disabled') + '>🎭 Check my tone</button></div>';
    h += '<div class="vnx-out" id="vnxOut" role="status" aria-live="polite" hidden></div>';
    sheet('vnxHelper', 'Reply helper', h, async (e, shut, el) => {
      const b = e.target.closest('button[data-a],button[data-t]'); if (!b || b.disabled) return; const out = el.querySelector('#vnxOut');
      const say = (html) => { out.hidden = false; out.innerHTML = html; };
      if (b.dataset.use != null) return;
      const call = ai(); if (!call) return say('AI is not available right now.');
      try {
        if (b.dataset.a === 'replies') {
          say('Thinking…'); const mineId = me() && me().id, convo = recent().map(x => (x.sender_id === mineId ? 'Me: ' : 'Them: ') + String(x.content).slice(0, 300)).join('\n');
          const outText = await call('Chat so far:\n' + convo + '\n\nWrite exactly 3 short, natural replies I could send next, in the same language as the chat. Answer ONLY with a JSON array of 3 strings.');
          const arr = JSON.parse((String(outText).match(/\[[\s\S]*\]/) || ['[]'])[0]).filter(s => typeof s === 'string').slice(0, 3); if (!arr.length) throw new Error('empty');
          say(arr.map(s => '<button type="button" class="vnx-pick" data-pick="' + esc(s) + '">' + esc(s) + '</button>').join(''));
        } else if (b.dataset.t) {
          const t = TONES.find(x => x[0] === b.dataset.t), text = (input().value || '').trim().slice(0, 600); say('Rewriting…');
          const outText = String(await call('Rewrite this chat message so it is ' + t[2] + '. Keep the meaning and the language. Answer with ONLY the rewritten message, no quotes.\n"""' + text + '"""')).trim().replace(/^["“]|["”]$/g, '');
          if (!outText) throw new Error('empty'); say('<button type="button" class="vnx-pick" data-pick="' + esc(outText) + '">' + esc(outText) + '</button><small>Tap to use it</small>');
        } else if (b.dataset.a === 'check') {
          const text = (input().value || '').trim().slice(0, 600); say('Checking…');
          const outText = await call('Describe the tone of this message in at most 8 words (e.g. "friendly but a bit blunt"), then on a new line give one short suggestion if it could be taken the wrong way, otherwise say "Reads well." Message:\n"""' + text + '"""');
          say('<b>Tone</b><div>' + esc(String(outText)).replace(/\n/g, '<br>') + '</div>');
        }
      } catch (err) { say('Could not do that right now. Try again in a moment.'); }
    });
    const el = $('vnxHelper'); el.addEventListener('click', e => { const p = e.target.closest('[data-pick]'); if (!p) return; fill(p.dataset.pick); el.classList.remove('on'); setTimeout(() => el.remove(), 180); });
  }

  /* ---------------------------------------------------------- entries in the chat menu */
  function addItems() {
    const dd = $('chatDropdown'); if (!dd || $('vnxPollItem')) return;
    const mk = (id, label, icon, fn) => { const b = D.createElement('button'); b.type = 'button'; b.id = id; b.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icon + '</svg> ' + label; b.addEventListener('click', () => { dd.classList.remove('show'); fn(); }); dd.insertBefore(b, dd.firstChild); };
    mk('vnxHelperItem', 'Reply helper', '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/>', openHelper);
    mk('vnxPollItem', 'Create poll', '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>', openCreate);
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', addItems, { once: true }); else addItems();
  setTimeout(addItems, 2000);

  window.VNChatExtras = { parse, openCreate, openHelper, MARK, version: 113 };
})();
