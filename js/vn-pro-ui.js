/* =========================================================
   VNmessenger — Settings pages and admin tools
   Adds one entry ("Extra tools") to Settings with ten pages:
   free-tier, calls, chat, look, security, background delivery,
   performance, accessibility, backup, error log.
========================================================= */
(() => {
  'use strict';
  const PRO = window.VNPro; if (!PRO || window.VNProUI) return;
  const P = PRO.P, $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sb = () => supabaseClient, me = () => currentProfile;
  const toast = (m, t) => { try { showToast(m, t); } catch (_) {} };
  const fmtMB = n => n >= 1024 ? (n / 1024).toFixed(2) + ' GB' : (+n).toFixed(1) + ' MB';
  const fmtB = b => b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  const ask = async (title, body, ok, danger) => {
    try { if (window.VNX && VNX.confirmDialog) return await VNX.confirmDialog({ title, body, ok: ok || 'OK', danger }); } catch (_) {}
    return window.VNUI && VNUI.confirm ? VNUI.confirm({ title, message: body, confirmText: ok || 'OK', danger }) : false;
  };
  const logE = (s, e) => PRO.logErr(s, e);

  /* ---------------- icons (same line style as the rest of Settings) ---------------- */
  const IC = {
    gauge: '<path d="M12 15l4-4"/><path d="M3.5 18a9.5 9.5 0 1 1 17 0"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    theme: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    access: '<circle cx="12" cy="4.5" r="2"/><path d="M4 8l8 1.5L20 8M12 9.5V15m0 0l-3 6m3-6l3 6"/>',
    storage: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    bug: '<rect x="8" y="6" width="8" height="14" rx="4"/><path d="M19 7l-3 2M5 7l3 2M19 13h-3M5 13h3M19 19l-3-2M5 19l3-2M9 2l1.5 2M15 2l-1.5 2"/>',
    sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12A9 9 0 0 1 18.5 5.8L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2m-9 0l1 14h8l1-14"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
    wifi: '<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0"/><circle cx="12" cy="19.5" r="1" fill="currentColor"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    text: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
    dot: '<circle cx="12" cy="12" r="4"/>'
  };
  const ico = n => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n] || IC.dot}</svg>`;
  const ICON_RULES = [
    [/call|camera|turn|ring|video|mic/i, 'phone'], [/photo|image|picture|avatar|compress|shrink|quality|longest side/i, 'image'],
    [/lock|pin|finger|face|biometric|password|secur|preview|device|sign/i, 'lock'], [/sound|notif|alert|delivery|push|vibrat/i, 'bell'],
    [/storage|media|cache|memory|data|backup|restore|export|space/i, 'storage'], [/theme|color|colour|dark|bubble|font|icon|look|emoji/i, 'theme'],
    [/ai |ai$|reply|tone|smart|suggest|catch/i, 'sparkle'], [/delete|clear|remove|clean|trash/i, 'trash'], [/ping|alive|awake|reconnect|wifi|connection|network|quality|weak/i, 'wifi'],
    [/error|log|bug|report/i, 'bug'], [/motion|contrast|tap target|accessib|screen reader|text|larger/i, 'access'], [/limit|usage|meter|size|warn|block|free|guard|stop/i, 'gauge'],
    [/search|read|unread|swipe|pinned|voice|speed/i, 'chat'], [/lite|fast|perform|data saver|battery/i, 'bolt'], [/time|schedule|day|old/i, 'clock']
  ];
  const iconFor = t => { for (const [re, n] of ICON_RULES) if (re.test(t)) return n; return 'dot'; };

  /* ---------------- sheet + builders ---------------- */
  let sheet, stack = [];
  function openSheet() {
    if (sheet) return;
    sheet = document.createElement('div'); sheet.id = 'vnpSheet'; sheet.className = 'vnp-sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true');
    sheet.innerHTML = '<header class="vnp-top"><button type="button" class="vnp-back" aria-label="Back"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button><h2 id="vnpTitle"></h2></header><div id="vnpBody" class="vnp-body"></div>';
    document.body.appendChild(sheet);
    sheet.querySelector('.vnp-back').onclick = back;
    document.addEventListener('keydown', escKey);
  }
  const escKey = e => { if (e.key === 'Escape' && sheet && !sheet.classList.contains('peek')) back(); };
  function closeSheet() { sheet && sheet.remove(); sheet = null; stack = []; document.removeEventListener('keydown', escKey); }
  function back() { stack.pop(); if (!stack.length) closeSheet(); else render(); }
  function go(page) { openSheet(); stack.push(page); render(); }
  function render() {
    const page = stack[stack.length - 1]; if (!page) return;
    $('vnpTitle').textContent = page.title;
    const body = $('vnpBody'); body.innerHTML = ''; body.scrollTop = 0;
    const b = makeBuilder(body); page.build(b);
  }
  const rerender = () => { const body = $('vnpBody'); if (!body) { refreshZones(); return; } const top = body.scrollTop; body.innerHTML = ''; stack[stack.length - 1].build(makeBuilder(body)); body.scrollTop = top; };

  function makeBuilder(root) {
    let cur = root;
    const row = (title, sub, end, onclick, icon) => {
      const r = document.createElement(onclick ? 'button' : 'div'); r.className = 'vnp-row'; if (onclick) { r.type = 'button'; r.onclick = onclick; }
      r.innerHTML = `<span class="vnp-ico" aria-hidden="true">${ico(icon || iconFor(title))}</span><span class="vnp-txt"><span class="vnp-t">${esc(title)}</span>${sub ? `<span class="vnp-s">${sub}</span>` : ''}</span>${end ? `<span class="vnp-end">${end}</span>` : ''}`;
      cur.appendChild(r); return r;
    };
    const api = {
      section(t) { cur = document.createElement('section'); cur.className = 'vnp-sec'; if (t) { const h = document.createElement('h3'); h.textContent = t; cur.appendChild(h); } root.appendChild(cur); },
      info(html) { const d = document.createElement('p'); d.className = 'vnp-info'; d.innerHTML = html; cur.appendChild(d); return d; },
      link(title, sub, fn, icon) { return row(title, sub, '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>', fn, icon); },
      button(title, sub, fn, danger) { const r = row(title, sub, '', async () => { r.disabled = true; try { await fn(r); } catch (e) { logE('ui', e); toast('Something went wrong: ' + (e.message || e), 'error'); } r.disabled = false; }); r.classList.add('vnp-btn'); if (danger) r.classList.add('danger'); return r; },
      toggle(title, sub, key, after) {
        const r = row(title, sub, `<span class="vnp-sw${P.get(key) ? ' on' : ''}" aria-hidden="true"></span>`, () => { const v = !P.get(key); P.set(key, v); r.querySelector('.vnp-sw').classList.toggle('on', v); r.setAttribute('aria-checked', String(v)); after && after(v); });
        r.setAttribute('role', 'switch'); r.setAttribute('aria-checked', String(!!P.get(key))); return r;
      },
      select(title, sub, key, opts, after) {
        const r = document.createElement('label'); r.className = 'vnp-row';
        r.innerHTML = `<span class="vnp-ico" aria-hidden="true">${ico(iconFor(title))}</span><span class="vnp-txt"><span class="vnp-t">${esc(title)}</span>${sub ? `<span class="vnp-s">${sub}</span>` : ''}</span><select class="vnp-select">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(P.get(key)) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
        r.querySelector('select').onchange = e => { const raw = e.target.value; const v = typeof P.DEF[key] === 'number' ? Number(raw) : raw; P.set(key, v); after && after(v); };
        cur.appendChild(r); return r;
      },
      text(title, sub, key, ph, type) {
        const r = document.createElement('label'); r.className = 'vnp-row col';
        r.innerHTML = `<span class="vnp-ico" aria-hidden="true">${ico(iconFor(title))}</span><span class="vnp-txt"><span class="vnp-t">${esc(title)}</span>${sub ? `<span class="vnp-s">${sub}</span>` : ''}</span><input class="vnp-input" type="${type || 'text'}" placeholder="${esc(ph || '')}" value="${esc(P.get(key))}" autocomplete="off" autocapitalize="off" spellcheck="false">`;
        r.querySelector('input').onchange = e => P.set(key, e.target.value.trim()); cur.appendChild(r); return r;
      },
      meter(title, used, limit, note) {
        const pct = Math.min(100, Math.round(used / limit * 100)), lvl = pct >= 90 ? 'bad' : pct >= 70 ? 'warn' : 'ok';
        const d = document.createElement('div'); d.className = 'vnp-meter ' + lvl;
        d.innerHTML = `<div class="top"><b>${esc(title)}</b><span>${fmtMB(used)} of ${fmtMB(limit)} · ${pct}%</span></div><div class="bar"><i style="width:${pct}%"></i></div>${note ? `<small>${note}</small>` : ''}`;
        cur.appendChild(d); return d;
      },
      html(h) { const d = document.createElement('div'); d.innerHTML = h; cur.appendChild(d); return d; },
      row
    };
    api.section(); return api;
  }

  /* ---------------- hub ---------------- */
  const HUB = () => ({
    title: 'More tools',
    build(b) {
      b.section('Where to find them');
      b.info('Each tool lives inside the Settings section it belongs to. This list jumps straight to them.');
      PLACE.forEach(([pageId, , title, sub, factory, icon]) => b.link(title, sub + ' · Settings › ' + SECTION_NAME[pageId], () => go(factory()), icon));
    }
  });

  /* ---------------- 1. free tier ---------------- */
  const freeTier = () => ({
    title: 'Free-tier safety',
    build(b) {
      b.section('Usage meter');
      const slot = b.html('<div class="vnp-info">Loading usage…</div>');
      (async () => {
        try {
          const u = await PRO.usage(); const rt = u.rt;
          slot.innerHTML = '';
          const bb = makeBuilder(slot);
          bb.meter('Database', u.db_mb, 500, `${(u.messages || 0).toLocaleString()} messages · ${(u.accounts || 0).toLocaleString()} accounts`);
          bb.meter('File storage', u.storage_mb, 1024, 'Photos, voice notes, videos and files');
          const mins = Math.round(rt.secs / 60);
          bb.html(`<div class="vnp-info"><b>Realtime on this device (${esc(rt.m)}):</b> ${rt.frames.toLocaleString()} messages received, about ${mins} min connected. The free plan allows 2 million realtime messages per month across everyone, so this is only a rough guide.</div>`);
          if (u.db_mb > 400 || u.storage_mb > 820) bb.html('<div class="vnp-warn">You are getting close to the free limit. Delete old media below or upgrade before the project pauses.</div>');
        } catch (e) { slot.innerHTML = '<div class="vnp-info">Usage numbers need the 008 database update. Run <code>supabase/vnpro/008_extra_tools.sql</code> once in the SQL Editor.</div>'; }
      })();

      b.section('Limit guard');
      b.toggle('Pause adding data near the limit', 'When the database or file storage reaches the level below, this device stops uploading files and syncing AI history, and shows a banner. Deleting media lifts it.', 'limitGuard', () => { PRO.refreshGuard(0); });
      b.select('Pause at', 'Share of the free plan used', 'stopAt', [[80, '80%'], [90, '90% (recommended)'], [95, '95%']], () => { PRO.refreshGuard(0); });
      b.toggle('Also pause sending text', 'Off by default so chats keep working. Turn on to stop every new message at the limit.', 'stopText');
      const gs = PRO.guard(); b.info(gs.at ? `Last check: database ${gs.db}% · storage ${gs.st}% — ${gs.stop ? '<b>paused</b>' : 'all good'}.` : 'Checks run in the background about every 10 minutes while the app is open.');

      b.section('Keep the project awake');
      const last = JSON.parse(localStorage.getItem('vnpro_ka') || '0');
      b.button('Send a keep-alive ping now', last ? 'Last ping: ' + new Date(last).toLocaleString() : 'Never pinged from this device', async () => { const ok = await PRO.keepalive(true); toast(ok ? 'Project pinged.' : 'Ping failed. Run the 008 SQL first.', ok ? '' : 'error'); rerender(); });
      b.info('This device pings automatically about every 5 days while you use the app. For full protection also enable the weekly GitHub Action in <code>.github/workflows/keepalive.yml</code> so the project stays awake even if nobody opens the app.');

      b.section('Photos');
      b.toggle('Shrink photos before upload', 'Resized on your phone. Storage is the main long-term limit.', 'compress');
      b.select('Longest side', null, 'maxPx', [[960, '960 px (smallest)'], [1280, '1280 px (recommended)'], [1600, '1600 px'], [2048, '2048 px (largest)']]);
      b.select('Quality', null, 'quality', [[0.7, 'Smaller files'], [0.82, 'Balanced'], [0.92, 'Best quality']]);

      b.section('Upload limits');
      b.select('Warn before files over', 'Voice notes use their own limit below', 'warnMB', [[5, '5 MB'], [10, '10 MB'], [20, '20 MB'], [40, '40 MB']]);
      b.select('Warn before voice notes over', null, 'voiceWarnMB', [[2, '2 MB'], [5, '5 MB'], [10, '10 MB']]);
      b.select('Block files over', 'Free Storage allows up to 50 MB per file', 'blockMB', [[10, '10 MB'], [25, '25 MB'], [45, '45 MB']]);

      b.section('Automatic clean-up');
      b.select('Delete media I sent after', 'Photos, videos and voice notes older than this are removed from storage. The message stays and says the media was removed.', 'autoDeleteDays', [[0, 'Never'], [30, '30 days'], [60, '60 days'], [90, '90 days']]);
      b.button('Run the clean-up now', null, async () => {
        const d = Number(P.get('autoDeleteDays')); if (!d) return toast('Choose 30, 60 or 90 days first.');
        if (!await ask('Delete old media?', `Media you sent that is older than ${d} days will be removed for everyone in those chats. This cannot be undone.`, 'Delete', true)) return;
        let total = 0; for (let i = 0; i < 6; i++) { const r = await PRO.pruneOldMedia(d, 150); total += r.removed; if (r.removed < 150) break; }
        localStorage.setItem('vnpro_prune_at', String(Date.now())); toast(total ? `Removed ${total} file(s).` : 'Nothing old enough to remove.');
      }, true);
    }
  });

  /* ---------------- 2. background delivery ---------------- */
  const background = () => ({
    title: 'Background delivery',
    build(b) {
      b.info('To get messages while the site is closed, this device needs: notification permission, a push subscription saved on the server, and (on iPhone) the app added to the Home Screen.');
      const list = b.html('<div class="vnp-checks"><div class="vnp-info">Checking…</div></div>');
      b.section('Fix and test');
      b.button('Turn on / repair background delivery', 'Asks permission, re-subscribes and saves this device', async () => {
        if (!('Notification' in window)) return toast('This browser does not support notifications.', 'error');
        if (Notification.permission !== 'granted') { const r = await Notification.requestPermission(); if (r !== 'granted') { toast('Notifications are blocked. Allow them in the browser or phone settings.', 'error'); return fill(); } }
        try { if (typeof vnNotifyHeal === 'function') await vnNotifyHeal(true); else if (typeof subscribeToPushNotifications === 'function') await subscribeToPushNotifications(); } catch (e) { logE('push-repair', e); }
        try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (_) {}
        toast('Done. Run the checks again.'); fill();
      });
      b.button('Send a test on this device', 'Shows a notification straight away', async () => {
        const reg = await navigator.serviceWorker.ready;
        if (Notification.permission !== 'granted') return toast('Allow notifications first.', 'error');
        await reg.showNotification('VNmessenger', { body: 'Local test OK.', tag: 'vn-test-local', icon: '/icons/icon-192.png', badge: '/icons/badge-72.png' });
      });
      b.button('Send a test from the server', 'The real path: close the app after tapping this', async () => {
        const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
        if (!sub) return toast('This device is not subscribed yet. Tap “Turn on / repair” first.', 'error');
        toast('Sending… you can close the app now.');
        const sessionResult = await sb().auth.getSession();
        if (!sessionResult?.data?.session?.access_token) return toast('Your sign-in session has expired. Sign in again before testing server push.', 'error');
        /* Do not replace the authenticated JWT with the public publishable key.
           Supabase Functions will attach the current session token automatically. */
        const { data, error } = await sb().functions.invoke('push-test', { body: { endpoint: sub.endpoint } });
        if (error || !data?.ok) {
          toast(data?.error || 'Server push failed. Check your connection and try repair.', 'error');
          /* A provider 403 deletes the stale endpoint on the server. The normal
             health sweep sees that missing row, renews the browser subscription,
             and saves the replacement before the next server test. */
          try { if (typeof ensurePushSubscriptionHealthy === 'function') await ensurePushSubscriptionHealthy(); } catch (_) {}
          fill();
        } else {
          toast(data.note || 'Push service accepted the test. Check the notification tray on this device.');
        }
      });
      b.section('Tips that decide whether it works');
      b.info('<b>Android:</b> Settings → Apps → your browser or the installed app → Battery → “Unrestricted”. Do not swipe the app away from a “force stop” menu.<br><br><b>iPhone / iPad:</b> push works only after Share → Add to Home Screen, opened from that icon (iOS 16.4 or newer).<br><br><b>Desktop:</b> keep the browser running (it can be minimised) and allow notifications for this site.');
      b.toggle('Hide message text in notifications', 'Shows “You have a new message.” instead of the content', 'hideNotifPreview', async v => { PRO.pushPrefsToSW(); try { await VNUpgrade.savePrivacy({ notification_preview: !v }); } catch (_) {} });

      async function fill() {
        const rows = []; const add = (ok, t, s) => rows.push(`<div class="vnp-check ${ok === true ? 'ok' : ok === false ? 'bad' : 'na'}"><i>${ok === true ? '✓' : ok === false ? '✕' : '•'}</i><span><b>${t}</b><small>${s}</small></span></div>`);
        const perm = 'Notification' in window ? Notification.permission : 'unsupported';
        add(perm === 'granted', 'Notification permission', perm === 'granted' ? 'Allowed' : perm === 'denied' ? 'Blocked: change it in site settings' : perm === 'unsupported' ? 'Not supported here' : 'Not asked yet');
        let reg = null, sub = null;
        try { reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 3000))]); sub = reg ? await reg.pushManager.getSubscription() : null; } catch (_) {}
        add(!!reg, 'Background worker', reg ? 'Running' : 'Not available (use HTTPS)');
        add(!!sub, 'Push subscription', sub ? 'This device is subscribed' : 'Not subscribed');
        let onServer = null;
        if (sub) { try { const r = await sb().from('push_subscriptions').select('endpoint').eq('endpoint', sub.endpoint).limit(1); onServer = !r.error && r.data.length > 0; } catch (_) {} }
        add(sub ? onServer : null, 'Saved on the server', sub ? (onServer ? 'Yes: the server can reach this device' : 'No: tap “Turn on / repair”') : 'Needs a subscription first');
        const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
        const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
        add(standalone ? true : (ios ? false : null), 'Installed as an app', standalone ? 'Yes' : ios ? 'Required on iPhone: add to Home Screen' : 'Recommended, not required');
        let persisted = null; try { persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (_) {}
        add(persisted, 'Protected storage', persisted ? 'The browser will not clear app data' : 'Not guaranteed; “repair” asks for it');
        add(!!(reg && 'periodicSync' in reg) || null, 'Periodic background sync', reg && 'periodicSync' in reg ? 'Supported (extra catch-up)' : 'Not supported; normal push still works');
        const box = list.querySelector('.vnp-checks'); if (box) box.innerHTML = rows.join('');
      }
      fill();
    }
  });

  /* ---------------- 3. calls ---------------- */
  const calls = () => ({
    title: 'Calls',
    build(b) {
      b.section('Connection');
      b.info('During a call you will see a signal indicator and a warning when the connection is weak. If the network drops, the call retries for up to 35 seconds before ending. The other person sees when you mute or turn your camera off, and you can minimise the call to keep browsing chats.');
      b.section('TURN fallback');
      b.info('Calls often fail on mobile data or strict Wi-Fi without a TURN relay. Media stays end-to-end encrypted; the relay only forwards it.');
      b.toggle('Always use relay', 'Hides your device address from the other person. Needs a relay (yours or the admin\'s); calls may be a little slower.', 'alwaysRelay');
      b.toggle('Use the free community relay', 'Open Relay Project. Best effort, shared by many people.', 'freeTurn');
      b.info('<b>Better:</b> create a free account at metered.ca (or Cloudflare Calls) and enter your own server here. It is then used instead of the community relay.');
      b.text('TURN server URL(s)', 'Separate several with a space, e.g. turn:global.relay.metered.ca:443?transport=tcp', 'turnUrl', 'turn:host:443?transport=tcp');
      b.text('TURN username', null, 'turnUser', 'username');
      b.text('TURN password', null, 'turnPass', 'password', 'password');
    }
  });

  /* ---------------- 4. chat ---------------- */
  const chat = () => ({
    title: 'Chat extras',
    build(b) {
      b.section('Chats');
      b.info('Swipe a chat row to the left for Pin, Mute, Archive and Delete.');
      b.section('Voice notes');
      b.toggle('Hold to record, slide up to lock', 'Tapping the mic still works as before', 'voiceHold');
      b.select('Playback speed', 'Also changes with the speed chip on each voice note', 'speed', [[1, '1×'], [1.5, '1.5×'], [2, '2×']], v => { try { VNX.set('playbackSpeed', v); } catch (_) {} });
      b.section('Sound and emoji');
      b.select('Incoming message sound', null, 'tone', [['default', 'Default'], ['chime', 'Chime'], ['pop', 'Pop'], ['bell', 'Bell'], ['drop', 'Drop'], ['none', 'Silent']], v => PRO.playToneChoice(v));
      b.select('Emoji skin tone', 'Applies to hands and people emoji', 'skin', [['', 'Default'], ['light', 'Light'], ['medium-light', 'Medium-light'], ['medium', 'Medium'], ['medium-dark', 'Medium-dark'], ['dark', 'Dark']]);
      b.section('AI helpers');
      b.toggle('AI helpers in the message menu', 'Press and hold a message → ✨ AI: catch me up, summarize, suggest replies, check tone. Text is sent to the AI only when you tap.', 'aiTools');
    }
  });

  /* ---------------- 5. look ---------------- */
  const PALS = [['default', 'Default'], ['ocean', 'Ocean'], ['indigo', 'Indigo'], ['matcha', 'Matcha'], ['sakura', 'Sakura'], ['amoled', 'AMOLED'], ['glass', 'Glass'], ['insta', 'Insta'], ['sunset', 'Sunset'], ['violet', 'Violet'], ['aurora', 'Aurora'], ['graphite', 'Graphite'], ['ruby', 'Ruby'], ['forest', 'Forest'], ['coral', 'Coral'], ['gold', 'Gold'], ['mocha', 'Mocha'], ['mint', 'Mint'], ['lavender', 'Lavender'], ['sky', 'Sky'], ['berry', 'Berry'], ['lime', 'Lime'], ['midnight', 'Midnight'], ['nord', 'Nord'], ['dracula', 'Dracula'], ['cyber', 'Cyber'], ['sepia', 'Sepia']];
  function previewThemes() {
    const orig = { pal: VNX.get('palette'), dark: document.documentElement.getAttribute('data-theme'), pref: (function () { try { return localStorage.getItem('vnm-theme') || ''; } catch (_) { return ''; } })() };
    sheet.classList.add('peek');
    const bar = document.createElement('div'); bar.className = 'vnp-peekbar';
    bar.innerHTML = `<div class="chips">${PALS.map(([id, n]) => `<button type="button" data-id="${id}" class="${id === orig.pal ? 'on' : ''}">${n}</button>`).join('')}<button type="button" data-id="__dark">☾ / ☀</button></div><div class="acts"><button type="button" class="cancel">Cancel</button><button type="button" class="apply">Apply</button></div>`;
    document.body.appendChild(bar);
    const done = keep => { if (!keep) { VNX.set('palette', orig.pal); try { setThemePreference(orig.pref || orig.dark || 'light'); } catch (_) {} } bar.remove(); sheet && sheet.classList.remove('peek'); };
    bar.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('cancel')) return done(false); if (b.classList.contains('apply')) { toast('Theme applied.'); return done(true); }
      if (b.dataset.id === '__dark') { const d = document.documentElement.getAttribute('data-theme') === 'dark'; try { setThemePreference(d ? 'light' : 'dark'); } catch (_) {} return; }
      VNX.set('palette', b.dataset.id); bar.querySelectorAll('.chips button').forEach(x => x.classList.toggle('on', x === b));
    };
  }
  const look = () => ({
    title: 'Look and feel',
    build(b) {
      b.section('Theme');
      b.button('Preview themes before applying', 'Try each one on the real app, then Apply or Cancel', () => previewThemes());
      b.toggle('Dark mode on a schedule', 'Switches to dark in the evening and back to light in the morning', 'autoDark', () => PRO.scheduleDark());
      b.text('Dark from', null, 'darkFrom', '20:00', 'time'); b.text('Light again at', null, 'darkTo', '07:00', 'time');
      b.section('Chat bubbles');
      b.select('Bubble style', null, 'bubble', [['rounded', 'Rounded'], ['sharp', 'Sharp'], ['minimal', 'Minimal']]);
      b.select('Font', 'Uses fonts already on your device: nothing to download', 'font', [['system', 'System'], ['serif', 'Serif'], ['rounded', 'Rounded'], ['mono', 'Monospace'], ['readable', 'Easy reading']]);
    }
  });

  /* ---------------- 6. security ---------------- */
  const b64 = u8 => btoa(String.fromCharCode(...u8)), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function bioEnable() {
    if (!window.PublicKeyCredential || !(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) throw new Error('This device has no fingerprint or face unlock available to the browser.');
    const cred = await navigator.credentials.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'VNmessenger' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'vn-device', displayName: 'VNmessenger' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60000 } });
    localStorage.setItem('vnpro_bio', b64(new Uint8Array(cred.rawId))); P.set('bio', true);
  }
  async function bioCheck() {
    const id = localStorage.getItem('vnpro_bio'); if (!id) return false;
    try { await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: unb64(id) }], userVerification: 'required', timeout: 60000 } }); return true; } catch (_) { return false; }
  }
  function watchLock() {
    new MutationObserver(() => {
      const lock = $('vnxLock'); if (!lock || lock.dataset.vnBio || !P.get('bio')) return; lock.dataset.vnBio = '1';
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'vnp-bio'; btn.textContent = '☝ Use fingerprint or face';
      const run = async () => { if (await bioCheck()) lock.remove(); };
      btn.onclick = run; (lock.querySelector('.vnx-card') || lock).appendChild(btn); setTimeout(run, 350);
    }).observe(document.body, { childList: true });
  }
  const mySid = () => localStorage.getItem('vnpro_sid');
  const deviceName = () => { const u = navigator.userAgent; const os = /android/i.test(u) ? 'Android' : /iphone|ipad/i.test(u) ? 'iOS' : /windows/i.test(u) ? 'Windows' : /mac/i.test(u) ? 'Mac' : /linux/i.test(u) ? 'Linux' : 'Device'; const br = /edg/i.test(u) ? 'Edge' : /chrome|crios/i.test(u) ? 'Chrome' : /firefox|fxios/i.test(u) ? 'Firefox' : /safari/i.test(u) ? 'Safari' : 'Browser'; return br + ' on ' + os; };
  /* v64 (migration 034): tie this device row to its Supabase Auth session so "Log out" really ends the sign-in. Best effort. */
  async function linkSession(id) { try { const r = await sb().rpc('vn_link_session', { p_id: id }); if (!r.error && r.data) localStorage.setItem('vnpro_sid_linked', id); } catch (_) {} }
  async function signOutDevice(id) { try { const r = await sb().rpc('vn_sign_out_session', { p_id: id }); if (!r.error && r.data) return; } catch (_) {} await sb().from('user_sessions').update({ revoked_at: new Date().toISOString() }).eq('id', id); }
  async function signOutOthers(keep) { try { const r = await sb().rpc('vn_sign_out_others', { p_keep: keep }); if (!r.error) return; } catch (_) {} await sb().from('user_sessions').update({ revoked_at: new Date().toISOString() }).eq('user_id', me().id).neq('id', keep).is('revoked_at', null); }
  let sessReady = null;
  async function sessionTick() {
    const p = me(); if (!p) return;
    try {
      const sid = mySid(); const c = sb();
      if (sid) {
        const r = await c.from('user_sessions').select('id,user_id,revoked_at,last_active').eq('id', sid).maybeSingle();
        if (r.error) { sessReady = false; return; } sessReady = true;
        if (r.data && r.data.user_id === p.id) {
          if (r.data.revoked_at) { toast('You were signed out from another device.'); localStorage.removeItem('vnpro_sid'); setTimeout(() => { try { clearSession(); } catch (_) {} location.reload(); }, 800); return; }
          if (Date.now() - new Date(r.data.last_active).getTime() > 36e5) await c.from('user_sessions').update({ last_active: new Date().toISOString() }).eq('id', sid);
          if (localStorage.getItem('vnpro_sid_linked') !== sid) linkSession(sid);
          return;
        }
      }
      const ins = await c.from('user_sessions').insert({ user_id: p.id, device: deviceName(), user_agent: navigator.userAgent.slice(0, 250) }).select('id').single();
      if (ins.error) { sessReady = false; return; } sessReady = true; localStorage.setItem('vnpro_sid', ins.data.id); linkSession(ins.data.id);
    } catch (e) { logE('sessions', e); }
  }
  const security = () => ({
    title: 'Security and privacy',
    build(b) {
      b.section('App lock');
      const lockOn = (() => { try { return !!VNX.lock.enabled(); } catch (_) { return false; } })();
      b.info(lockOn ? 'Your PIN lock is on. Add fingerprint or face unlock below.' : 'Turn on a PIN in <b>Settings → Privacy and security → App lock</b> first. Fingerprint unlock works on top of the PIN.');
      b.toggle('Unlock with fingerprint or face', 'Uses this phone’s own screen-lock sensor. Your PIN always still works.', 'bio', async v => {
        if (v) { try { if (!lockOn) throw new Error('Turn on the PIN lock first.'); await bioEnable(); toast('Fingerprint unlock is on.'); } catch (e) { P.set('bio', false); toast(e.message || 'Could not set it up.', 'error'); rerender(); } }
      });
      b.section('Notifications');
      b.toggle('Hide message text in notifications', 'Shows “You have a new message.” on the lock screen', 'hideNotifPreview', async v => { PRO.pushPrefsToSW(); try { await VNUpgrade.savePrivacy({ notification_preview: !v }); } catch (_) {} });
      b.section('Signed-in devices');
      const slot = b.html('<div class="vnp-info">Loading…</div>');
      (async () => {
        await sessionTick();
        if (sessReady === false) { slot.innerHTML = '<div class="vnp-info">This needs the 008 database update (<code>supabase/vnpro/008_extra_tools.sql</code>).</div>'; return; }
        const r = await sb().from('user_sessions').select('*').eq('user_id', (me() || {}).id).is('revoked_at', null).order('last_active', { ascending: false }).limit(20);
        const rows = r.data || []; slot.innerHTML = '';
        const bb = makeBuilder(slot);
        rows.forEach(s => {
          const mine = s.id === mySid();
          const el = bb.row(s.device || 'Device', `${mine ? '<b>This device</b> · ' : ''}Active ${new Date(s.last_active).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`, mine ? '' : 'Log out', mine ? null : async () => { await signOutDevice(s.id); toast('That device will be signed out.'); rerender(); });
        });
        if (rows.length > 1) bb.button('Log out all other devices', 'They are signed out within about an hour', async () => {
          if (!await ask('Log out other devices?', 'Every device except this one will be signed out.', 'Log out', true)) return;
          await signOutOthers(mySid()); toast('Other devices will be signed out.'); rerender();
        }, true);
        bb.html('<div class="vnp-info">If you think someone knows your password, also change it in Settings → Account.</div>');
      })();
      b.section('Your data');
      b.button('Export my data', 'Downloads a file with your profile, chats and messages', () => exportData());
    }
  });

  /* ---------------- 7. performance ---------------- */
  const perf = () => ({
    title: 'Performance and data',
    build(b) {
      b.section('Low-end phones');
      b.select('Lite mode', `No blur, shadows or heavy animation. “Automatic” turns on for ${PRO.isSlowDevice() ? '<b>this device</b>' : 'phones with little memory'}.`, 'lite', [['auto', 'Automatic'], ['on', 'Always on'], ['off', 'Off']]);
      b.toggle('Free off-screen photos from memory', 'Photos far above or below the screen are unloaded and come back as you scroll', 'releaseMedia');
      b.section('Data saver');
      b.select('Download photos automatically', 'When held back, a “Tap to download” button appears instead', 'dataSaver', [['off', 'Always'], ['cellular', 'Only on Wi-Fi'], ['always', 'Never (tap to load)']]);
      b.info(PRO.cellular() ? 'This connection currently looks like mobile data.' : 'This connection does not look like mobile data right now. Some browsers cannot tell, so use “Never” if in doubt.');
      b.info('Chat lists and message screens show skeleton placeholders while loading instead of spinners.');
    }
  });

  /* ---------------- 8. accessibility ---------------- */
  const a11y = () => ({
    title: 'Accessibility',
    build(b) {
      b.section('Touch and vision');
      b.toggle('Larger tap targets', 'Buttons and rows get at least 48 px', 'bigTargets');
      b.toggle('High-contrast theme', 'Stronger text and borders', 'highContrast');
      b.section('Motion and feedback');
      const rm = (() => { try { return VNX.get('reducedMotion'); } catch (_) { return false; } })(), hp = (() => { try { return VNX.get('haptics'); } catch (_) { return true; } })();
      b.html('').remove();
      const r1 = b.row('Reduce motion', 'Also turns off confetti, call animations and transitions', `<span class="vnp-sw${rm ? ' on' : ''}"></span>`, () => { const v = !VNX.get('reducedMotion'); VNX.set('reducedMotion', v); PRO.applyLook(); rerender(); });
      r1.setAttribute('role', 'switch'); r1.setAttribute('aria-checked', String(!!rm));
      const r2 = b.row('Haptic feedback', 'Short vibrations on taps and call warnings', `<span class="vnp-sw${hp ? ' on' : ''}"></span>`, () => { VNX.set('haptics', !VNX.get('haptics')); rerender(); });
      r2.setAttribute('role', 'switch'); r2.setAttribute('aria-checked', String(!!hp));
      b.section('Screen readers');
      b.info('Icon buttons get spoken labels automatically, and toasts are announced.');
    }
  });

  /* ---------------- 9. backup & storage ---------------- */
  async function allMyConversations() {
    const c = sb(), p = me();
    const mem = await c.from('conversation_members').select('conversation_id').eq('user_id', p.id);
    const ids = (mem.data || []).map(x => x.conversation_id); if (!ids.length) return [];
    const other = await c.from('conversation_members').select('conversation_id,profiles(id,username,display_name)').in('conversation_id', ids).neq('user_id', p.id);
    const names = {}; (other.data || []).forEach(o => { names[o.conversation_id] = o.profiles ? (o.profiles.display_name || o.profiles.username) : 'Chat'; });
    return ids.map(id => ({ id, name: names[id] || 'Chat' }));
  }
  async function exportData() {
    toast('Preparing your export…');
    const c = sb(), p = me(), convs = await allMyConversations(), out = { format: 'vnmessenger-backup', version: 1, exported_at: new Date().toISOString(), profile: { id: p.id, username: p.username, display_name: p.display_name, bio: p.bio }, conversations: [] };
    for (const cv of convs) {
      const msgs = []; let from = 0;
      for (;;) { const r = await c.from('messages').select('id,sender_id,content,message_type,attachment_url,attachment_name,attachment_type,attachment_size,created_at,reply_to,is_deleted').eq('conversation_id', cv.id).order('created_at', { ascending: true }).range(from, from + 999); if (r.error) throw r.error; msgs.push(...r.data); if (r.data.length < 1000) break; from += 1000; }
      out.conversations.push({ ...cv, messages: msgs });
    }
    out.settings = { vnpro: PRO.prefs() };
    const blob = new Blob([JSON.stringify(out)], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `vnmessenger-backup-${new Date().toISOString().slice(0, 10)}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`Exported ${out.conversations.reduce((n, c) => n + c.messages.length, 0).toLocaleString()} messages.`);
  }
  function pickFile() { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/json,.json'; i.onchange = () => res(i.files[0] || null); i.click(); }); }
  async function restoreBackup() {
    const f = await pickFile(); if (!f) return;
    let data; try { data = JSON.parse(await f.text()); } catch (_) { return toast('That file is not a valid backup.', 'error'); }
    if (data.format !== 'vnmessenger-backup' || !Array.isArray(data.conversations)) return toast('That file is not a VNmessenger backup.', 'error');
    const total = data.conversations.reduce((n, c) => n + c.messages.length, 0);
    const mine = data.profile && data.profile.id === me().id;
    const choice = await ask('Backup found', `${data.conversations.length} chats, ${total.toLocaleString()} messages${mine ? '' : ' (from a different account)'}. Restore puts back messages YOU sent that are missing from the server. Messages from other people cannot be recreated, but you can read the whole backup in the viewer.`, mine ? 'Restore my messages' : 'Open viewer');
    if (mine && choice) {
      const c = sb(), p = me(), live = new Set((await allMyConversations()).map(x => x.id)); let added = 0;
      for (const cv of data.conversations) {
        if (!live.has(cv.id)) continue;
        const mineMsgs = cv.messages.filter(m => m.sender_id === p.id && !m.is_deleted);
        for (let i = 0; i < mineMsgs.length; i += 100) {
          const chunk = mineMsgs.slice(i, i + 100), ex = await c.from('messages').select('id').in('id', chunk.map(m => m.id)), have = new Set((ex.data || []).map(x => x.id));
          const miss = chunk.filter(m => !have.has(m.id)).map(m => ({ ...m, conversation_id: cv.id })); if (!miss.length) continue;
          const ins = await c.from('messages').insert(miss); if (!ins.error) added += miss.length;
        }
      }
      if (data.settings && data.settings.vnpro) Object.entries(data.settings.vnpro).forEach(([k, v]) => { if (k in P.DEF) P.set(k, v); });
      toast(added ? `Restored ${added} message(s).` : 'Nothing was missing.'); try { loadConversations(); } catch (_) {}
    }
    viewBackup(data);
  }
  function viewBackup(data) {
    go({ title: 'Backup viewer', build(b) { b.section('Chats in this file'); data.conversations.forEach(cv => b.link(cv.name || 'Chat', `${cv.messages.length.toLocaleString()} messages`, () => go({ title: cv.name || 'Chat', build(bb) {
      bb.section(); const q = bb.text('Search in this chat', null, '__none', 'type to filter'); const slot = bb.html(''); const draw = t => { slot.innerHTML = cv.messages.filter(m => !t || (m.content || '').toLowerCase().includes(t)).slice(-300).map(m => `<div class="vnp-bm ${m.sender_id === data.profile.id ? 'me' : ''}"><small>${esc(new Date(m.created_at).toLocaleString())}</small>${esc(m.content || '[' + (m.message_type || 'attachment') + ']')}</div>`).join('') || '<div class="vnp-info">No messages.</div>'; }; draw(''); q.querySelector('input').oninput = e => draw(e.target.value.toLowerCase());
    } }))); } });
  }
  async function cacheSize() {
    let used = null, caches_ = null; try { const e = await navigator.storage.estimate(); used = e.usage; caches_ = e.usageDetails && e.usageDetails.caches; } catch (_) {}
    return { used, caches: caches_ };
  }
  const backup = () => ({
    title: 'Backup and storage',
    build(b) {
      b.section('Backup');
      b.button('Download a backup', 'Chats and settings as one file', () => exportData());
      b.button('Restore from a backup file', 'Puts back your own missing messages and opens a read-only viewer', () => restoreBackup());
      b.section('This device');
      const slot = b.html('<div class="vnp-info">Measuring…</div>');
      cacheSize().then(s => { slot.innerHTML = `<div class="vnp-info">App storage on this device: <b>${s.used != null ? fmtB(s.used) : 'unknown'}</b>${s.caches != null ? ` · cached files: <b>${fmtB(s.caches)}</b>` : ''}</div>`; });
      b.button('Clear cache', 'Removes downloaded app files and photos on this device. Your chats stay.', async () => {
        const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); toast('Cache cleared. The app will reload.'); setTimeout(() => location.reload(), 900);
      });
      b.section('Storage used by each chat');
      const list = b.html('<div class="vnp-info">Loading…</div>');
      (async () => {
        const r = await sb().rpc('vn_chat_storage', { p_user: (me() || {}).id });
        if (r.error) { list.innerHTML = '<div class="vnp-info">Needs the 008 database update.</div>'; return; }
        const convs = await allMyConversations(), nm = Object.fromEntries(convs.map(c => [c.id, c.name]));
        const rows = r.data || []; if (!rows.length) { list.innerHTML = '<div class="vnp-info">No media stored yet.</div>'; return; }
        const max = Math.max(...rows.map(x => Number(x.bytes)), 1); list.innerHTML = '';
        const bb = makeBuilder(list);
        rows.forEach(x => bb.html(`<div class="vnp-meter ok"><div class="top"><b>${esc(nm[x.conversation_id] || 'Chat')}</b><span>${fmtB(Number(x.bytes))} · ${x.files} file(s)</span></div><div class="bar"><i style="width:${Math.max(3, Number(x.bytes) / max * 100)}%"></i></div></div>`));
        bb.info('To free space, use “Delete media I sent after…” in Free-tier safety.');
      })();
    }
  });

  /* ---------------- 10. error log ---------------- */
  const errorLog = () => ({
    title: 'Error log',
    build(b) {
      const errs = PRO.errors().reverse();
      b.section('Share with the developer');
      const report = () => `VNmessenger bug report\n${new Date().toString()}\n${navigator.userAgent}\nOnline: ${navigator.onLine} · Standalone: ${matchMedia('(display-mode: standalone)').matches}\n\n` + errs.slice(0, 40).map(e => `[${new Date(e.t).toLocaleTimeString()}] ${e.s}${e.n ? ' ×' + e.n : ''}: ${e.m}${e.x ? ' @' + e.x : ''}${e.st ? '\n   ' + e.st : ''}`).join('\n');
      b.button('Copy bug report', 'Device info plus the last errors', async () => { try { await navigator.clipboard.writeText(report()); toast('Copied. Paste it into a message.'); } catch (_) { toast('Could not copy.', 'error'); } });
      b.button('Clear the log', null, async () => { PRO.clearErrors(); rerender(); });
      b.section(`Recent errors (${errs.length})`);
      if (!errs.length) b.info('Nothing has gone wrong. 🎉');
      errs.slice(0, 60).forEach(e => b.html(`<div class="vnp-err"><small>${new Date(e.t).toLocaleString()} · ${esc(e.s)}${e.n ? ' ×' + e.n : ''}</small>${esc(e.m)}${e.st ? `<code>${esc(e.st)}</code>` : ''}</div>`));
    }
  });

  /* ---------------- entries in Settings ----------------
     v12: the Pro pages no longer sit in one "Extra tools" blob. Each one is
     placed in the Settings section it belongs to. */
  const PLACE = [
    // [settings page id, heading, title, subtitle, page factory, icon]
    ['notifications', '', 'Background delivery', 'Get messages even when the site is closed', () => background(), 'bell'],
    ['together', '', 'Calls', 'TURN fallback, connection quality, reconnect', () => calls(), 'phone'],
    ['chats', '', 'Chat extras', 'Sounds, voice speed, AI helpers, emoji tone', () => chat(), 'chat'],
    ['appearance', '', 'Look and feel', 'Theme preview, auto dark mode, bubbles, fonts', () => look(), 'theme'],
    ['privacy', '', 'Security and privacy', 'Fingerprint unlock, hidden previews, devices', () => security(), 'lock'],
    ['accessibility', '', 'Accessibility', 'Bigger tap targets, high contrast, motion', () => a11y(), 'access'],
    ['storage', '', 'Free-tier safety', 'Usage meter, 90% limit guard, compression, upload limits', () => freeTier(), 'gauge'],
    ['storage', '', 'Performance and data', 'Lite mode, data saver, memory use', () => perf(), 'bolt'],
    ['storage', '', 'Backup and storage', 'Export, restore, cache, per-chat storage, old media', () => backup(), 'storage'],
    ['about', '', 'Error log', 'See and share what went wrong', () => errorLog(), 'bug']
  ];
  const SECTION_NAME = { notifications: 'Notifications', together: 'Together', chats: 'Chats', appearance: 'Appearance', privacy: 'Privacy', accessibility: 'Accessibility', storage: 'Storage and data', about: 'About' };

  /* Renders the Pro settings of one Settings section INLINE (real switches and
     pickers, not a link to another screen) at the end of that page. */
  function renderZone(pageId) {
    const body = document.querySelector('.vns-page[data-page="' + pageId + '"] .vns-body'); if (!body) return;
    let zone = body.querySelector(':scope > .vn12-pro-zone');
    if (!zone) { zone = document.createElement('div'); zone.className = 'vn12-pro-zone'; body.appendChild(zone); }
    zone.innerHTML = '';
    PLACE.filter(p => p[0] === pageId).forEach(([, , title, sub, factory, icon]) => {
      const block = document.createElement('section'); block.className = 'vn12-pro-block';
      block.innerHTML = '<header class="vn12-pro-bh"><span class="vn12-pro-ico">' + ico(icon) + '</span><span><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span></header>';
      const content = document.createElement('div'); content.className = 'vn12-pro-content'; block.appendChild(content);
      try { factory().build(makeBuilder(content)); } catch (e) { logE('ui', e); content.textContent = 'This section could not load.'; }
      zone.appendChild(block);
    });
  }
  const zoneWatch = new WeakSet();
  let zoneBusy = false;
  function refreshZones() {
    if (zoneBusy) return; zoneBusy = true;
    try {
      document.querySelectorAll('.vns-page:not([hidden])').forEach(pg => {
        if (!pg.querySelector('.vn12-pro-zone')) return;
        const keep = []; for (let n = pg; n; n = n.parentElement) if (n.scrollTop) keep.push([n, n.scrollTop]);
        renderZone(pg.dataset.page);
        keep.forEach(([n, t]) => { n.scrollTop = t; });
      });
    } finally { zoneBusy = false; }
  }
  function injectEntry() {
    const pages = [...new Set(PLACE.map(p => p[0]))];
    pages.forEach(pageId => {
      const pg = document.querySelector('.vns-page[data-page="' + pageId + '"]'); if (!pg || zoneWatch.has(pg)) return;
      zoneWatch.add(pg);
      /* build lazily: only when the person opens that Settings page (no extra requests at start-up) */
      new MutationObserver(() => { if (!pg.hidden) renderZone(pageId); }).observe(pg, { attributes: true, attributeFilter: ['hidden'] });
      if (!pg.hidden) renderZone(pageId);
    });
  }
  function boot() {
    watchLock(); injectEntry();
    VN.onBodyChange(injectEntry);   // v75 P5: shared body observer
    let n = 0; const t = setInterval(() => { if (me()) { clearInterval(t); sessionTick(); setInterval(sessionTick, 5 * 60 * 1000); } else if (++n > 80) clearInterval(t); }, 1500);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && me()) sessionTick(); });
  }
  window.VNProUI = { open: () => go(HUB()), previewThemes };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
