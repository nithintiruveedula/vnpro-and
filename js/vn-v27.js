/* =========================================================
   VNmessenger v27 — shared chat wallpaper
   Pick a wallpaper in a chat and everyone in that chat gets the same one.
   Cost on the database: ONE small message row per change (a marker + a few bytes).
   A custom photo is one file per chat in Storage (wallpapers/<chat>.jpg, replaced each time).
   The marker rows are removed by the nightly clean-up like any other message; each phone keeps the
   wallpaper in its own storage, so nothing is lost when they go.
========================================================= */
(function () {
  'use strict';
  if (window.VNWall) return;
  const MARK = '[vn-wall]';
  const BUCKET = 'vnmessenger';
  const $id = id => document.getElementById(id);
  const ls = {
    get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} },
    del: k => { try { localStorage.removeItem(k); } catch (_) {} }
  };
  const tsKey = id => 'vnm_wall_ts_' + id;
  let remote = 0;     // >0 while we are applying a wallpaper that came from someone else

  const parse = c => {
    if (typeof c !== 'string' || !c.startsWith(MARK)) return null;
    try { const j = JSON.parse(c.slice(MARK.length)); return j && (j.p || j.u) ? j : null; } catch (_) { return null; }
  };

  /* apply a received wallpaper to this phone */
  function applyRemote(msg, j) {
    const t = Date.parse(msg.created_at) || Date.now();
    if (t <= (+ls.get(tsKey(msg.conversation_id)) || 0)) return false;      // an older change: ignore
    ls.set(tsKey(msg.conversation_id), String(t));
    const val = j.u ? 'custom:' + j.u : j.p;
    try { ls.set(wallpaperStorageKey(msg.conversation_id), val); } catch (_) {}
    remote++;
    try { if (typeof currentConversation !== 'undefined' && currentConversation && currentConversation.id === msg.conversation_id) applyWallpaper(msg.conversation_id); } finally { remote--; }
    return true;
  }

  /* ---- the little system line shown in the chat ---- */
  function systemRow(msg, j) {
    const mine = typeof currentProfile !== 'undefined' && currentProfile && msg.sender_id === currentProfile.id;
    const row = document.createElement('div');
    row.className = 'message-row vnw-row'; row.dataset.messageId = msg.id;
    row.innerHTML = '<div class="vnw-pill"></div>';
    row.firstChild.textContent = '🎨 ' + (mine ? 'You' : 'They') + ' changed the chat wallpaper' + (j.p && j.p !== 'None' ? ' to ' + j.p : j.u ? '' : '');
    return row;
  }
  const prevCreate = window.createMessageElement || (typeof createMessageElement === 'function' ? createMessageElement : null);
  if (prevCreate) {
    window.createMessageElement = function (message) {
      const j = message && !message.is_deleted && parse(message.content);
      if (j) { try { applyRemote(message, j); } catch (_) {} return systemRow(message, j); }
      return prevCreate.apply(this, arguments);
    };
  }

  /* ---- live: a change arrives while the app is open ---- */
  function onIncoming(msg) {
    try {
      const j = msg && parse(msg.content); if (!j) return;
      const mine = typeof currentProfile !== 'undefined' && currentProfile && msg.sender_id === currentProfile.id;
      const changed = applyRemote(msg, j);
      if (changed && !mine && typeof showToast === 'function') showToast('🎨 Your chat wallpaper was changed to match.');
    } catch (e) { console.error('[wall]', e); }
  }

  /* ---- sending ---- */
  async function uploadPhoto(convId, dataUrl) {
    const blob = await (await fetch(dataUrl)).blob();
    const path = 'wallpapers/' + convId + '.jpg';
    const bucket = supabaseClient.storage.from(BUCKET);
    let up = await bucket.upload(path, blob, { contentType: 'image/jpeg', cacheControl: '60', upsert: true });
    if (up.error) {
      /* v109: replacing an existing file needs an UPDATE policy on wallpapers/ (migration 041). Without it the second photo used to fail
         silently and the other person kept the old one, so remove the old file first (DELETE is allowed for chat members) and upload fresh. */
      const rm = await bucket.remove([path]);
      if (!rm.error) up = await bucket.upload(path, blob, { contentType: 'image/jpeg', cacheControl: '60', upsert: false });
    }
    if (up.error) throw up.error;
    return supabaseClient.storage.from(BUCKET).getPublicUrl(path).data.publicUrl + '?v=' + Date.now();
  }
  async function share(convId, saved) {
    try {
      if (!convId || typeof currentProfile === 'undefined' || !currentProfile) return;
      /* v78: the look (wallpaper, theme, dim, mood) is saved in chat_look and both people (and every device) read it from there; no message row is added */
      if (window.VNSync && VNSync.pushLook && await VNSync.pushLook(convId, { force: true })) { if (typeof showToast === 'function') showToast('Wallpaper shared with this chat.'); return; }
      const payload = saved && saved.startsWith('custom:')
        ? { u: await uploadPhoto(convId, saved.slice(7)) }
        : { p: saved || 'None' };
      const content = MARK + JSON.stringify(payload);
      const { data, error } = await supabaseClient.from('messages').insert({ conversation_id: convId, sender_id: currentProfile.id, content, message_type: 'text' }).select('id,created_at').single();
      if (error) throw error;
      ls.set(tsKey(convId), String(Date.parse(data.created_at) || Date.now()));
      if (typeof showToast === 'function') showToast('Wallpaper shared with this chat.');
    } catch (e) {
      console.error('[wall] share failed', e);
      if (typeof showToast === 'function') showToast('Saved on your phone, but couldn’t share it. Check your connection.');
    }
  }

  /* a wallpaper chosen in the modal (modal is open) is the only thing that gets shared */
  const prevApply = window.applyWallpaper || (typeof applyWallpaper === 'function' ? applyWallpaper : null);
  if (prevApply) {
    window.applyWallpaper = function (convId) {
      const r = prevApply.apply(this, arguments);
      try {
        const modal = $id('chatWallpaperModal');
        if (!remote && modal && modal.classList.contains('show')) {
          const saved = getSavedWallpaper(convId);
          const all = $id('vnwAll');
          if (all && all.checked && saved) ls.set('vnm_chat_wallpaper_default', saved);
          const sh = $id('vnwShare');
          if (sh && sh.checked) share(convId, saved);
        }
      } catch (_) {}
      return r;
    };
  }

  /* ---- two switches inside the existing wallpaper window ---- */
  function addSwitches() {
    const card = document.querySelector('#chatWallpaperModal .modal-card');
    if (!card || $id('vnwOpts')) return;
    const box = document.createElement('div'); box.id = 'vnwOpts'; box.className = 'vnw-opts';
    box.innerHTML = '<label><input type="checkbox" id="vnwShare"><span><b>Same for everyone in this chat</b><small>They get this wallpaper too, so you share one look.</small></span></label>' +
      '<label><input type="checkbox" id="vnwAll"><span><b>Use it in all my chats</b><small>Chats with their own wallpaper keep it.</small></span></label>';
    card.insertBefore(box, card.querySelector('#chatWallpaperSwatches').nextSibling);
    const sh = $id('vnwShare'); sh.checked = ls.get('vnm_wall_share') !== '0';
    sh.onchange = () => ls.set('vnm_wall_share', sh.checked ? '1' : '0');
    const al = $id('vnwAll'); al.checked = ls.get('vnm_wall_all') === '1';
    al.onchange = () => ls.set('vnm_wall_all', al.checked ? '1' : '0');
  }
  const opt = $id('chatWallpaperOption');
  if (opt) opt.addEventListener('click', addSwitches);
  addSwitches();

  window.VNWall = { onIncoming, parse, MARK, uploadPhoto };
})();
