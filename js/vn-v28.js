/* =========================================================
   VNmessenger v28
   1. Account settings live in the database (now handled by js/vn-sync.js)
   2. A phone backup is asked for before the 05:00 clear, and kept on the phone (IndexedDB) + as a downloadable file
   3. Honest note that the server keeps only the newest 500 messages per person
========================================================= */
(function () {
  'use strict';
  if (window.VNv28) return;
  const ls = {
    get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (_) { return false; } }
  };
  const toast = m => { try { typeof showToast === 'function' && showToast(m); } catch (_) {} };
  const me = () => (typeof currentProfile !== 'undefined' ? currentProfile : null);
  const sb = () => (typeof supabaseClient !== 'undefined' ? supabaseClient : null);

  /* ---------- 1. settings sync: moved to js/vn-sync.js (v78) ---------- */
  const collect = () => (window.VNSync ? window.VNSync.collect() : {});
  const push = () => (window.VNSync ? window.VNSync.pushSettings() : Promise.resolve(false));

  /* ---------- 2. backup before the 05:00 clear ---------- */
  const CLEAR_H = 5, ASK_FROM_H = 4;
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open('vnm_backup', 1); r.onupgradeneeded = () => r.result.createObjectStore('b'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function idbSet(k, v) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction('b', 'readwrite'); t.objectStore('b').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
  async function idbGet(k) { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction('b').objectStore('b').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function fetchMessages() {
    const c = sb(); const out = [];
    // the server holds at most 500 per person, so one or two pages are enough
    for (let from = 0; from < 2000; from += 1000) {
      const { data, error } = await c.from('messages').select('*').order('created_at', { ascending: false }).range(from, from + 999);
      if (error) throw error; out.push(...data); if (data.length < 1000) break;
    }
    return out;
  }
  async function backupNow(download) {
    const p = me(); if (!p || !sb()) return false;
    try {
      const messages = await fetchMessages();
      const pack = { version: 2, created_at: new Date().toISOString(), user_id: p.id, messages };
      await idbSet('chat_' + p.id, pack);
      ls.set('vnm_bk_at_' + p.id, String(Date.now()));
      if (download) {
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(pack)], { type: 'application/json' }));
        a.download = 'vnmessenger-chats-' + pack.created_at.slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
      toast('Saved ' + messages.length + ' messages on this phone.');
      return true;
    } catch (e) { console.error('[v28] backup', e); toast('Backup failed. Check your connection and try again.'); return false; }
  }
  /* put saved messages back (only the ones the server no longer has) */
  async function restore() {
    const p = me(), c = sb(); if (!p || !c) return;
    const pack = await idbGet('chat_' + p.id); if (!pack || !pack.messages || !pack.messages.length) return toast('No backup found on this phone.');
    let done = 0; const mine = pack.messages.filter(m => m.sender_id === p.id).slice(0, 500);   // the 500 cap is per sender
    for (let i = 0; i < mine.length; i += 100) {
      const { error } = await c.from('messages').upsert(mine.slice(i, i + 100), { onConflict: 'id', ignoreDuplicates: true });
      if (!error) done += Math.min(100, mine.length - i);
    }
    toast('Restored up to ' + done + ' of your messages.'); try { typeof loadConversations === 'function' && loadConversations(); } catch (_) {}
  }

  function dueForAsk() {
    const p = me(); if (!p) return false;
    const now = new Date(); const h = now.getHours();
    const last = +ls.get('vnm_bk_at_' + p.id) || 0;
    if (Date.now() - last < 6 * 3600 * 1000) return false;                    // saved in the last 6 h
    if (ls.get('vnm_bk_snooze') && Date.now() < +ls.get('vnm_bk_snooze')) return false;
    return h >= ASK_FROM_H && h < CLEAR_H + 1 || Date.now() - last > 24 * 3600 * 1000;
  }
  function showAsk() {
    if (document.getElementById('vn28Ask')) return;
    const left = (() => { const n = new Date(), t = new Date(n); t.setHours(CLEAR_H, 0, 0, 0); if (t <= n) return null; const m = Math.round((t - n) / 60000); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; })();
    const d = document.createElement('div'); d.id = 'vn28Ask'; d.className = 'vn28-ask'; d.setAttribute('role', 'dialog');
    d.innerHTML = '<b>Save your chats on this phone</b><p>' + (left ? 'Messages are cleared from the server at 5:00 AM (in ' + left + ').' : 'Messages are cleared from the server every day at 5:00 AM.') + ' The server also keeps only your newest 500 messages. A copy on your phone keeps the rest.</p><div><button type="button" data-a="save">Save backup</button><button type="button" data-a="file">Save as file</button><button type="button" data-a="later" class="ghost">Later</button></div>';
    d.onclick = async e => {
      const a = e.target.dataset && e.target.dataset.a; if (!a) return;
      if (a === 'later') { ls.set('vnm_bk_snooze', String(Date.now() + 2 * 3600 * 1000)); d.remove(); return; }
      e.target.disabled = true; const ok = await backupNow(a === 'file'); if (ok) d.remove(); else e.target.disabled = false;
    };
    document.body.appendChild(d);
  }

  /* ---------- boot ---------- */
  let booted = false;
  const t = setInterval(() => {
    const p = me(), c = sb(); if (!p || !c || booted) return; booted = true; clearInterval(t);
    setTimeout(() => { if (dueForAsk()) showAsk(); }, 4000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && dueForAsk()) showAsk(); });
  }, 1500);
  setTimeout(() => clearInterval(t), 10 * 60000);

  window.VNv28 = { pushSettings: () => push(true), backupNow, restore, collect };
})();
