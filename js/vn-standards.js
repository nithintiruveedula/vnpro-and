/* =========================================================
   VNmessenger v39 — professional-standards layer (window.VNQA)
   1  Skip-to-content link (keyboard / screen-reader users)
   2  Automatic accessible names for buttons, fields and images that scripts create
   3  Login back-off after repeated wrong passwords (client side — see docs/V39_PRO_STANDARDS.md)
   4  Live "App health check" (Settings → App health check): install, offline, storage, push, zoom, CSP, labels …
   5  In-app account deletion (Settings → Account → Delete my account)
   Nothing here talks to the server except the optional database ping in the health check and the
   account deletion itself. No analytics, no tracking.
   ========================================================= */
(() => {
  'use strict';
  if (window.VNQA) return;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, t) => { try { showToast(m, t); } catch (_) {} };
  const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 80));
  const fmtB = n => n > 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : n > 1048576 ? (n / 1048576).toFixed(0) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

  /* ---------------------------------------------------------
     1  skip link
  --------------------------------------------------------- */
  function initSkip() {
    const a = document.querySelector('.vn-skip'), main = $('main'), app = $('app');
    if (!a || !main) return;
    main.setAttribute('tabindex', '-1');
    a.addEventListener('click', e => { e.preventDefault(); main.focus({ preventScroll: false }); });
    const sync = () => { a.hidden = !app || app.classList.contains('hidden'); };
    sync();
    if (app) new MutationObserver(sync).observe(app, { attributes: true, attributeFilter: ['class'] });
  }

  /* ---------------------------------------------------------
     2  automatic accessible names
  --------------------------------------------------------- */
  const WORDS = /(close|back|send|play|pause|next|prev(ious)?|mute|unmute|like|share|more|menu|search|add|edit|delete|remove|call|video|voice|mic|camera|attach|emoji|reply|pin|star|download|upload|settings|copy|forward|save|cancel|ok|done|refresh|reload|zoom|volume|speed|filter|sort|new|open|stop|record|lock|unlock|info|help|clear|reset|expand|collapse|fullscreen|home|chat|people|reels|calls|together|stories|story|music|photo|image|gallery)/i;
  function humanize(raw) {
    let s = String(raw || '').replace(/^(vn\d*|vnp|vns|vnx|vntg|btn|button|icon)[-_]?/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    s = s.replace(/\b(btn|button|icon|el|node)\b/g, '').trim();
    return s.length >= 3 ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }
  function guessName(el) {
    if (el.title) return el.title;
    const img = el.querySelector && el.querySelector('img[alt]:not([alt=""])'); if (img) return img.alt;
    const svgT = el.querySelector && el.querySelector('svg > title'); if (svgT && svgT.textContent.trim()) return svgT.textContent.trim();
    const d = el.dataset || {};
    for (const k of ['label', 'action', 'tip', 'name', 'tab', 'cmd', 'act', 'role']) { if (d[k]) { const h = humanize(d[k]); if (h) return h; } }
    if (el.id) { const h = humanize(el.id); if (h && WORDS.test(h)) return h; }
    for (const c of el.classList) { const h = humanize(c); if (h && WORDS.test(h)) return h; }
    if (el.id) { const h = humanize(el.id); if (h) return h; }
    return '';
  }
  const hasName = el => !!((el.textContent || '').replace(/\s+/g, '').length || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby'));
  let labelled = 0;
  function labelOne(el) {
    const tag = el.tagName;
    if (tag === 'IMG') {
      if (!el.hasAttribute('alt')) el.setAttribute('alt', el.closest('.message, .bubble, [class*="message-"], .lightbox') ? 'Shared photo' : '');
      return;
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      const t = (el.type || '').toLowerCase();
      if (t === 'hidden' || t === 'submit' || t === 'button') return;
      if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || (el.labels && el.labels.length)) return;
      const n = el.getAttribute('placeholder') || el.title || humanize(el.id || el.name);
      if (n) { el.setAttribute('aria-label', n); labelled++; }
      return;
    }
    if (hasName(el)) return;
    const n = guessName(el);
    if (n) { el.setAttribute('aria-label', n); labelled++; }
    else if (!el.hasAttribute('data-vnqa-unnamed')) el.setAttribute('data-vnqa-unnamed', '1');
  }
  const SEL = 'button, [role="button"], [role="tab"], [role="switch"], a[href], input, select, textarea, img';
  function labelTree(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches && root.matches(SEL)) labelOne(root);
    const all = root.querySelectorAll ? root.querySelectorAll(SEL) : [];
    const lim = Math.min(all.length, 600);
    for (let i = 0; i < lim; i++) labelOne(all[i]);
  }
  let pend = new Set(), tmr = 0;
  function flush() {
    tmr = 0; if (document.hidden) { pend.clear(); return; }
    const batch = [...pend]; pend = new Set();
    idle(() => batch.forEach(n => { if (n.isConnected) labelTree(n); }));
  }
  function initLabels() {
    labelTree(document.body);
    new MutationObserver(recs => {
      for (const r of recs) r.addedNodes.forEach(n => { if (n.nodeType === 1) pend.add(n); });
      if (pend.size && !tmr) tmr = setTimeout(flush, 600);
    }).observe(document.body, { childList: true, subtree: true });
    // messages announced politely; the toast element already gets role=status from vn-pro.js, make sure anyway
    const t = $('toast'); if (t) { t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); }
  }
  const autoLabel = () => labelTree(document.body);

  /* ---------------------------------------------------------
     3  login back-off (client side)
  --------------------------------------------------------- */
  const LK = 'vnqa_login';
  function msgEl() { return $('authMessage'); }
  let cd = 0;
  function showLock() {
    clearInterval(cd);
    const tick = () => {
      const s = lsGet(LK, {}), left = Math.ceil(((s.until || 0) - Date.now()) / 1000), m = msgEl();
      if (left <= 0) { clearInterval(cd); if (m && /Too many attempts/.test(m.textContent)) m.textContent = ''; return; }
      if (m) m.textContent = 'Too many attempts. Try again in ' + (left > 90 ? Math.ceil(left / 60) + ' min' : left + 's') + '.';
    };
    tick(); cd = setInterval(tick, 1000);
  }
  function initLoginGuard() {
    document.addEventListener('submit', e => {
      if (!e.target || e.target.id !== 'authForm') return;
      const s = lsGet(LK, {});
      if (s.until && s.until > Date.now()) { e.preventDefault(); e.stopImmediatePropagation(); showLock(); }
    }, true);
    const m = msgEl();
    if (m) new MutationObserver(() => {
      if (!/invalid username or password/i.test(m.textContent)) return;
      const s = lsGet(LK, { n: 0 }); s.n = (s.n || 0) + 1;
      if (s.n >= 5) { s.until = Date.now() + Math.min(900000, 15000 * Math.pow(2, s.n - 5)); lsSet(LK, s); showLock(); } else lsSet(LK, s);
    }).observe(m, { childList: true, characterData: true, subtree: true });
    const app = $('app');
    if (app) new MutationObserver(() => { if (!app.classList.contains('hidden')) { try { localStorage.removeItem(LK); } catch (_) {} } }).observe(app, { attributes: true, attributeFilter: ['class'] });
  }

  /* ---------------------------------------------------------
     4  live health check
  --------------------------------------------------------- */
  async function run() {
    const out = [];
    const add = (id, label, state, detail, action) => out.push({ id, label, state, detail: detail || '', action });
    const standalone = (() => { try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (_) { return false; } })();

    add('https', 'Secure connection (HTTPS)', isSecureContext ? 'ok' : 'bad', isSecureContext ? 'Needed for install, push and the camera.' : 'This page is not served over HTTPS, so install, push and calls will not work.');

    let reg = null;
    try { reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null; } catch (_) {}
    add('sw', 'Background service worker', reg && reg.active ? (navigator.serviceWorker.controller ? 'ok' : 'warn') : 'bad',
      reg && reg.active ? (navigator.serviceWorker.controller ? 'Active and controlling this page.' : 'Installed, but this page was opened before it took over. Reload once.') : 'Not installed — offline use and background messages will not work.');

    let shell = '';
    try {
      const names = (window.caches && await caches.keys()) || [];
      const n = names.find(x => /^vnmessenger-shell/.test(x));
      if (n) { const c = await caches.open(n); const hit = await c.match('/index.html'); shell = hit ? n : ''; add('offline', 'Opens offline', hit ? 'ok' : 'warn', hit ? 'App files are saved on this device (' + n + ').' : 'App files are not saved yet. Stay online for a few seconds and reopen.'); }
      else add('offline', 'Opens offline', 'warn', 'No offline copy yet. It is created after the first full load.');
    } catch (_) { add('offline', 'Opens offline', 'info', 'Could not read the cache on this browser.'); }

    add('installed', 'Installed as an app', standalone ? 'ok' : 'info', standalone ? 'Running as an installed app.' : 'Running in a browser tab. Installing gives a cleaner screen and the most reliable notifications (Account → Install app).');

    try {
      const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
      const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null;
      add('storage', 'Storage protected from clean-up', persisted ? 'ok' : persisted === false ? 'warn' : 'info',
        (est ? fmtB(est.usage || 0) + ' used of ' + fmtB(est.quota || 0) + '. ' : '') + (persisted ? 'The browser will not delete your offline data.' : persisted === false ? 'The browser may delete offline data when the phone is low on space.' : 'Not supported here.'),
        persisted === false ? { label: 'Protect my data', run: async () => { try { const ok = await navigator.storage.persist(); toast(ok ? 'Your data is now protected.' : 'The browser said no. Installing the app usually helps.', ok ? 'success' : 'error'); } catch (_) {} } } : null);
    } catch (_) {}

    try {
      const perm = 'Notification' in window ? Notification.permission : 'unsupported';
      let sub = null; try { sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null; } catch (_) {}
      add('push', 'Notifications when the app is closed', perm === 'granted' && sub ? 'ok' : perm === 'denied' ? 'bad' : perm === 'unsupported' ? 'info' : 'warn',
        perm === 'granted' ? (sub ? 'Allowed and subscribed.' : 'Allowed, but this device is not subscribed yet. Open Settings → Notifications.') : perm === 'denied' ? 'Blocked in the browser settings for this site.' : perm === 'unsupported' ? 'This browser does not support them.' : 'Not enabled yet. Open Settings → Notifications.');
    } catch (_) {}

    const conn = navigator.connection || {};
    add('net', 'Connection', navigator.onLine ? 'ok' : 'warn', navigator.onLine ? 'Online' + (conn.effectiveType ? ' · ' + conn.effectiveType : '') + (conn.saveData ? ' · data saver on' : '') + '.' : 'Offline — messages you write will be sent when you are back online.');

    try {
      if (typeof supabaseClient !== 'undefined' && typeof currentProfile !== 'undefined' && currentProfile && navigator.onLine) {
        const t0 = performance.now();
        const r = await supabaseClient.from('profiles').select('id').eq('id', currentProfile.id).limit(1);
        const ms = Math.round(performance.now() - t0);
        add('db', 'Server reachable', r.error ? 'bad' : ms > 1500 ? 'warn' : 'ok', r.error ? 'The server answered with an error.' : ms + ' ms round trip.');
      }
    } catch (_) { add('db', 'Server reachable', 'bad', 'Could not reach the server.'); }

    const vp = (document.querySelector('meta[name="viewport"]') || {}).content || '';
    add('zoom', 'Pinch-zoom allowed (accessibility)', /user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?\b/i.test(vp) ? 'bad' : 'ok', 'People with low vision need to be able to zoom.');
    add('csp', 'Content-Security-Policy', document.querySelector('meta[http-equiv="Content-Security-Policy"]') ? 'ok' : 'warn', 'Blocks plug-ins and form hijacking.');

    autoLabel();
    const unnamed = [...document.querySelectorAll('button, [role="button"], a[href]')].filter(el => !hasName(el) && !el.closest('[hidden], .hidden')).length;
    const noalt = [...document.querySelectorAll('img:not([alt])')].length;
    add('names', 'Buttons have names for screen readers', unnamed === 0 ? 'ok' : unnamed < 6 ? 'warn' : 'bad', unnamed ? unnamed + ' visible control(s) still have no name.' : 'All visible controls are named' + (labelled ? ' (' + labelled + ' named automatically this session).' : '.'));
    add('alt', 'Pictures have alt text', noalt === 0 ? 'ok' : 'warn', noalt ? noalt + ' picture(s) without it.' : 'Every picture has it.');

    let motion = false; try { motion = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) {}
    add('motion', 'Reduced motion', 'info', motion ? 'Your device asks for less motion and the app follows it.' : 'Your device does not ask for reduced motion.');

    const errs = window.VNPro && VNPro.errors ? VNPro.errors() : null;
    if (errs) add('errors', 'Recent errors', errs.length === 0 ? 'ok' : errs.length < 10 ? 'warn' : 'bad', errs.length ? errs.length + ' logged. See Settings → About → Error log.' : 'None logged.');

    return out;
  }
  const score = rs => { const c = rs.filter(r => r.state !== 'info'); return c.length ? Math.round(100 * c.reduce((s, r) => s + (r.state === 'ok' ? 1 : r.state === 'warn' ? .5 : 0), 0) / c.length) : 100; };
  function renderReport(host, rs, rerun) {
    const sc = score(rs), col = sc >= 85 ? '#3ba55d' : sc >= 60 ? '#f0a020' : '#ed4245';
    host.innerHTML = '';
    const sum = document.createElement('div'); sum.className = 'vnqa-sum';
    sum.innerHTML = `<div class="vnqa-ring" style="--vnqa-p:${sc};--vnqa-c:${col}"><span>${sc}</span></div><div><b>${sc >= 85 ? 'Everything important looks good' : sc >= 60 ? 'A few things to look at' : 'Needs attention'}</b><small>Live checks on this device · ${rs.filter(r => r.state === 'ok').length} of ${rs.filter(r => r.state !== 'info').length} pass</small></div>`;
    const ul = document.createElement('ul'); ul.className = 'vnqa-list';
    rs.forEach(r => {
      const li = document.createElement('li'); li.className = 'vnqa-item ' + r.state;
      li.innerHTML = `<span class="vnqa-dot" aria-hidden="true">${r.state === 'ok' ? '✓' : r.state === 'bad' ? '!' : r.state === 'warn' ? '!' : 'i'}</span><div><b>${esc(r.label)}</b><small>${esc(r.detail)}</small></div>`;
      li.querySelector('b').insertAdjacentHTML('beforeend', `<span class="vn-sr" style="position:absolute;left:-9999px"> — ${r.state === 'ok' ? 'passed' : r.state === 'info' ? 'information' : 'needs attention'}</span>`);
      if (r.action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = r.action.label; b.addEventListener('click', async () => { await r.action.run(); rerun(); }); li.lastElementChild.append(b); }
      ul.append(li);
    });
    host.append(sum, ul);
  }
  const reportText = rs => 'VNmessenger health check — ' + new Date().toString() + '\n' + navigator.userAgent + '\n\n' + rs.map(r => `[${r.state.toUpperCase()}] ${r.label}: ${r.detail}`).join('\n');

  /* ---------------------------------------------------------
     5  account deletion
  --------------------------------------------------------- */
  const pathOf = u => { if (!u) return ''; const s = String(u); const i = s.indexOf('/vnmessenger/'); if (i >= 0) return decodeURIComponent(s.slice(i + 13).split('?')[0]); return /^https?:/i.test(s) ? '' : s.replace(/^\/+/, ''); };
  async function deleteAccount(password, step) {
    if (typeof currentProfile === 'undefined' || !currentProfile || !currentProfile.id) throw new Error('You are not signed in.');
    if (!navigator.onLine) throw new Error('You are offline. Connect to the internet first.');
    const me = currentProfile, sb = supabaseClient, say = m => { try { step && step(m); } catch (_) {} };
    say('Deleting your account…');
    /* v64: the server re-checks the password, removes your files and rows, and deletes the sign-in identity. */
    try { await callAuthFunction({ action: 'delete_account', username: String(me.username || '').toLowerCase(), password }); }
    catch (e) { throw new Error(e && e.status === 401 ? 'That password is not correct.' : (e && e.serverMessage) || 'Could not delete the account. Nothing was changed.'); }

    say('Clearing this device…');
    try { navigator.serviceWorker.controller && navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_USER_ID' }); } catch (_) {}
    try { const reg = await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (_) {}
    try { const ks = (window.caches && await caches.keys()) || []; await Promise.all(ks.filter(k => !/^vnmessenger-shell/.test(k)).map(k => caches.delete(k))); } catch (_) {}
    try { const dbs = indexedDB.databases ? await indexedDB.databases() : []; dbs.forEach(d => d.name && indexedDB.deleteDatabase(d.name)); } catch (_) {}
    try { localStorage.clear(); sessionStorage.clear(); } catch (_) {}
    location.replace('/index.html');
  }

  function openDeleteDialog(opener) {
    if ($('vnqaDel')) return;
    const ov = document.createElement('div'); ov.className = 'vnqa-ov'; ov.id = 'vnqaDel';
    ov.innerHTML = `<div class="vnqa-dlg" role="dialog" aria-modal="true" aria-labelledby="vnqaDelT" aria-describedby="vnqaDelD">
      <h3 id="vnqaDelT">Delete your account?</h3>
      <p id="vnqaDelD">This cannot be undone. When you confirm:</p>
      <ul><li>your profile, messages you sent, reactions, contacts and settings are deleted from the server</li><li>files you uploaded are removed from storage</li><li>this device is signed out and its saved data is cleared</li></ul>
      <p>Messages you already received on other people’s phones are theirs and are not touched.</p>
      <label for="vnqaDelPw" style="font-size:13px;font-weight:650">Enter your password to confirm</label>
      <input id="vnqaDelPw" type="password" autocomplete="current-password" style="margin-top:6px">
      <div class="vnqa-err" id="vnqaDelErr" role="alert"></div>
      <div class="vnqa-btns"><button type="button" class="no" id="vnqaDelNo">Cancel</button><button type="button" class="danger" id="vnqaDelGo" disabled>Delete forever</button></div></div>`;
    document.body.append(ov);
    const pw = $('vnqaDelPw'), go = $('vnqaDelGo'), no = $('vnqaDelNo'), err = $('vnqaDelErr');
    const close = () => { ov.remove(); document.removeEventListener('keydown', key, true); try { opener && opener.focus(); } catch (_) {} };
    const key = e => {
      if (e.key === 'Escape' && !go.dataset.busy) { e.preventDefault(); close(); }
      if (e.key === 'Tab') { const f = [pw, no, go].filter(x => !x.disabled); const i = f.indexOf(document.activeElement); if (!f.length) return; e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
    };
    document.addEventListener('keydown', key, true);
    pw.addEventListener('input', () => { go.disabled = pw.value.length < 6; err.textContent = ''; });
    no.addEventListener('click', close);
    ov.addEventListener('click', e => { if (e.target === ov && !go.dataset.busy) close(); });
    go.addEventListener('click', async () => {
      go.dataset.busy = '1'; go.disabled = true; no.disabled = true; pw.disabled = true; err.style.color = 'inherit';
      try { await deleteAccount(pw.value, m => { err.textContent = m; }); }
      catch (e) { delete go.dataset.busy; err.style.color = ''; err.textContent = e && e.message ? e.message : 'Something went wrong. Nothing was deleted.'; no.disabled = false; pw.disabled = false; go.disabled = pw.value.length < 6; }
    });
    setTimeout(() => pw.focus(), 30);
  }

  /* ---------------------------------------------------------
     boot
  --------------------------------------------------------- */
  const boot = () => { try { initSkip(); initLoginGuard(); idle(initLabels); } catch (e) { console.error('[VNQA]', e); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();

  window.VNQA = { version: 39, run, score, renderReport, reportText, deleteAccount, openDeleteDialog, autoLabel };
})();
