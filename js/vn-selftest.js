/* =========================================================
   VNmessenger v76 (plan75 4C-22) - "Check my app": extra self-tests added to the existing health check (VNQA.run).
   Adds: signed-in session, live updates (realtime), storage writable, call relay, and an AI check that runs ONLY when the person taps it.
   Every row has a one-line fix. Nothing is written to the database; the report holds no tokens and no message text.
========================================================= */
(function () {
  'use strict';
  const W = window; if (W.VNSelfTest) return;
  let rtUp = null;
  document.addEventListener('vn:realtime', e => { rtUp = !!(e.detail && e.detail.up); });

  async function session() {
    try {
      if (typeof supabaseClient === 'undefined' || !supabaseClient.auth) return { id: 'st-login', label: 'Signed in', state: 'info', detail: 'Not checked here.' };
      const r = await supabaseClient.auth.getSession(); const s = r && r.data && r.data.session;
      if (!s) return { id: 'st-login', label: 'Signed in', state: 'bad', detail: 'No valid login on this device. Fix: log out and sign in again.' };
      const left = (s.expires_at || 0) * 1000 - Date.now();
      return { id: 'st-login', label: 'Signed in', state: 'ok', detail: left < 0 ? 'Login is renewing itself.' : 'Login is valid.' };
    } catch (_) { return { id: 'st-login', label: 'Signed in', state: 'warn', detail: 'Could not read the login. Fix: reload the app.' }; }
  }
  function realtime() {
    if (!navigator.onLine) return { id: 'st-rt', label: 'Live updates', state: 'warn', detail: 'Offline. Fix: reconnect to the internet.' };
    if (rtUp === null) return { id: 'st-rt', label: 'Live updates', state: 'info', detail: 'No connection event seen yet. Open a chat and run the check again.' };
    return rtUp ? { id: 'st-rt', label: 'Live updates', state: 'ok', detail: 'Connected: new messages arrive instantly.' }
      : { id: 'st-rt', label: 'Live updates', state: 'warn', detail: 'Reconnecting. Fix: wait a few seconds, or use Settings > Storage and data > Fix problems.' };
  }
  async function writable() {
    const bad = [];
    try { localStorage.setItem('vn_st_probe', '1'); if (localStorage.getItem('vn_st_probe') !== '1') bad.push('settings'); localStorage.removeItem('vn_st_probe'); } catch (_) { bad.push('settings'); }
    try {
      await new Promise((res, rej) => { const q = indexedDB.open('vn_st_probe', 1); q.onupgradeneeded = () => q.result.createObjectStore('p'); q.onsuccess = () => { try { q.result.close(); indexedDB.deleteDatabase('vn_st_probe'); res(); } catch (e) { rej(e); } }; q.onerror = () => rej(q.error); q.onblocked = () => res(); });
    } catch (_) { bad.push('chat backup'); }
    return { id: 'st-store', label: 'Can save on this device', state: bad.length ? 'bad' : 'ok', detail: bad.length ? 'Cannot save: ' + bad.join(', ') + '. Fix: leave private browsing and free up space.' : 'Settings and chat backup can be saved.' };
  }
  function relay() {
    let n = 0; try { const f = W.VN54 && VN54.cfg && VN54.cfg().features; n = Array.isArray(f && f.ice) ? f.ice.length : 0; } catch (_) {}
    return { id: 'st-turn', label: 'Call relay', state: n ? 'ok' : 'info', detail: n ? 'A shared relay is set. (This only checks the setting, not the server.)' : 'No shared relay is set, so calls on strict networks may not connect. Fix: ask the admin to add one.' };
  }
  function ai() {
    return { id: 'st-ai', label: 'AI', state: 'info', detail: 'Not tested, to save your AI quota. Tap the button to test once.',
      action: { label: 'Test AI now', run: async () => {
        const t = m => { try { (W.showToast || function () {})(m); } catch (_) {} };
        try { if (!W.VNGateway || !VNGateway.test) return t('AI test is not available.'); const ms = await VNGateway.test(); t('AI answered in ' + ms + ' ms.'); }
        catch (e) { t(/RESTING|quota|429/i.test(String(e && (e.code || e.message))) ? 'AI is resting. Try again in a minute.' : 'AI did not answer. Fix: check your connection and try again.'); }
      } } };
  }
  async function all() { const out = []; out.push(await session()); out.push(realtime()); out.push(await writable()); out.push(relay()); out.push(ai()); return out; }

  function extend() {
    if (!W.VNQA || VNQA.__vnst) return false;
    const orig = VNQA.run;
    VNQA.run = async function () { const out = await orig.apply(this, arguments); try { (await all()).forEach(r => out.push(r)); } catch (_) {} return out; };
    VNQA.__vnst = 1; return true;
  }
  function settings() {
    if (!W.VNSettings || !VNSettings.inject) return false;
    return VNSettings.inject('about', { heading: 'Check my app', marker: 'selftest', keywords: 'self test check health problem stuck',
      rows: [VNSettings.rowEl({ icon: 'gauge', title: 'Check my app', sub: 'Login, live updates, saving, notifications, calls and AI, each with a one-line fix', end: '›', onClick: () => VNSettings.open('health') })] });
  }
  W.VNSelfTest = { all, session, realtime, writable, relay, ai };
  if (W.VN && VN.when) { VN.when(extend, function () {}, { max: 30000 }); VN.when(settings, function () {}, { max: 30000 }); } else { extend(); settings(); }
})();
