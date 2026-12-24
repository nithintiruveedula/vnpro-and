/* VNmessenger v63 (Stage 3): OPTIONAL passkey sign-in.
   The username/password form is never hidden or changed. A passkey is an extra button on the login screen and a
   Settings row for people who want it. Nothing is forced, nothing nags more than one gentle offer per device, and
   removing a passkey never touches the account. The feature is off until app_config.features.passkeys is true
   (the admin account always sees it, so it can be tried first). Only public keys are stored on the server. */
(function () {
  'use strict';
  if (window.VNPasskey) return;
  var D = document;
  var $ = function (id) { return D.getElementById(id); };
  var toast = function (m) { try { showToast(m); } catch (_) {} };
  var supported = !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create && navigator.credentials.get);

  /* ---- base64url helpers ---- */
  function enc(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function dec(text) {
    var t = String(text).replace(/-/g, '+').replace(/_/g, '/');
    var s = atob(t + '==='.slice((t.length + 3) % 4));
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out.buffer;
  }
  function creds(list) { return (list || []).map(function (c) { return Object.assign({}, c, { id: dec(c.id) }); }); }
  function decodeCreation(o) {
    var r = Object.assign({}, o, { challenge: dec(o.challenge), user: Object.assign({}, o.user, { id: dec(o.user.id) }) });
    if (o.excludeCredentials) r.excludeCredentials = creds(o.excludeCredentials);
    return r;
  }
  function decodeRequest(o) {
    var r = Object.assign({}, o, { challenge: dec(o.challenge) });
    r.allowCredentials = creds(o.allowCredentials);
    if (!r.allowCredentials.length) delete r.allowCredentials;
    return r;
  }
  function serializeAttestation(c) {
    var r = c.response;
    return { id: c.id, rawId: enc(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment || undefined,
      clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {},
      response: { clientDataJSON: enc(r.clientDataJSON), attestationObject: enc(r.attestationObject), transports: r.getTransports ? r.getTransports() : [] } };
  }
  function serializeAssertion(c) {
    var r = c.response;
    return { id: c.id, rawId: enc(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment || undefined,
      clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {},
      response: { clientDataJSON: enc(r.clientDataJSON), authenticatorData: enc(r.authenticatorData), signature: enc(r.signature), userHandle: r.userHandle ? enc(r.userHandle) : undefined } };
  }

  /* ---- friendly errors (never blocks the password path) ---- */
  function friendly(e) {
    var n = e && e.name, m = (e && e.message) || '';
    if (n === 'NotAllowedError' || n === 'AbortError') return 'Cancelled. You can use your password instead.';
    if (n === 'SecurityError') return 'This passkey belongs to a different website address, so it cannot be used here.';
    if (n === 'InvalidStateError') return 'This device already has a passkey for your account.';
    if (n === 'NotSupportedError') return 'This browser or device does not support passkeys. Use your password.';
    if (navigator.onLine === false || /network|failed to fetch/i.test(m)) return 'No connection. Try again when you are online.';
    return m || 'Passkey did not work. Use your username and password instead.';
  }

  /* ---- server calls ---- */
  async function call(body, bearer) {
    var r = await fetch(SUPABASE_URL + '/functions/v1/passkey', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + (bearer || SUPABASE_ANON_KEY) },
      body: JSON.stringify(body)
    });
    var j = {}; try { j = await r.json(); } catch (_) {}
    if (!r.ok) { var e = new Error(j.error || 'Passkey did not work. Use your username and password instead.'); e.status = r.status; throw e; }
    return j;
  }
  async function userToken() {
    try { var s = await supabaseClient.auth.getSession(); return s && s.data && s.data.session ? s.data.session.access_token : null; } catch (_) { return null; }
  }

  /* ---- feature switch: off unless features.passkeys === true; the admin account always has it ---- */
  var featCache = null;
  async function enabled() {
    if (!supported) return false;
    try { if (window.VN54 && VN54.isAdmin && VN54.isAdmin()) return true; } catch (_) {}
    if (featCache && Date.now() - featCache.t < 600000) return featCache.v;
    var v = false;
    try {
      var c = sessionStorage.getItem('vn63_pkf'); if (c) { c = JSON.parse(c); if (Date.now() - c.t < 600000) { featCache = c; return c.v; } }
    } catch (_) {}
    try {
      var r = await fetch(SUPABASE_URL + '/rest/v1/app_config?key=eq.features&select=value', { headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY } });
      if (r.ok) { var rows = await r.json(); v = !!(rows && rows[0] && rows[0].value && rows[0].value.passkeys === true); }
    } catch (_) {}
    featCache = { v: v, t: Date.now() };
    try { sessionStorage.setItem('vn63_pkf', JSON.stringify(featCache)); } catch (_) {}
    return v;
  }

  /* ---- sign in ---- */
  var busy = false;
  async function login() {
    if (busy) return; busy = true;
    var msg = $('authMessage'), btn = $('vn63PkLogin');
    function say(t) { if (msg) msg.textContent = t || ''; }
    try {
      if (btn) btn.disabled = true;
      say('Waiting for your passkey…');
      var uEl = $('authUsername'), u = uEl ? uEl.value.trim() : '';
      var o = await call({ action: 'login_options', username: u });
      var cred = await navigator.credentials.get({ publicKey: decodeRequest(o.options) });
      var out = await call({ action: 'login_verify', challenge_id: o.challenge_id, response: serializeAssertion(cred) });
      say('');
      await window.VNCompleteSignIn(out);
    } catch (e) {
      say(friendly(e));
      try { var p = $('authPassword'); if (p) p.focus(); } catch (_) {}   /* fall back to the password form, username stays filled in */
    } finally { busy = false; if (btn) btn.disabled = false; }
  }

  /* ---- dialog helpers (same look as the v63 password dialog) ---- */
  function close() { var o = $('vn63PkOv'); if (o) o.remove(); }
  function open(title, html) {
    close();
    var ov = D.createElement('div'); ov.id = 'vn63PkOv'; ov.className = 'vn60-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', title);
    ov.style.zIndex = "var(--z-toast-top)";
    ov.innerHTML = '<div class="vn60-card"><div class="vn60-head"><b>' + title + '</b></div><div class="vn60-body">' + html + '</div></div>';
    D.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    D.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); D.removeEventListener('keydown', esc); } });
    return ov;
  }
  function deviceGuess() {
    var ua = navigator.userAgent || '';
    var os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Windows/.test(ua) ? 'Windows PC' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux PC' : 'This device';
    return os;
  }
  function when(t) { try { return t ? new Date(t).toLocaleDateString() : 'never'; } catch (_) { return ''; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---- add a passkey (asks for the password again) ---- */
  function openAdd() {
    var ov = open('Add a passkey',
      '<p>A passkey lets you sign in with your fingerprint, face or screen lock. Your password keeps working as before.</p>' +
      '<input id="vn63PkPw" class="vn60-input" type="password" autocomplete="current-password" placeholder="Your password" aria-label="Your password">' +
      '<input id="vn63PkName" class="vn60-input" type="text" maxlength="40" value="' + esc(deviceGuess()) + '" aria-label="Name for this passkey">' +
      '<div id="vn63PkMsg" role="status" aria-live="polite" style="min-height:1.2em;font-size:13px"></div>' +
      '<button type="button" class="vn60-primary" id="vn63PkGo">Add passkey</button>' +
      '<button type="button" class="vn60-ghost" id="vn63PkBack">Back</button>' +
      '<p style="font-size:12px;opacity:.75">A passkey saved on one phone is not on another unless your phone syncs it (iCloud Keychain, Google Password Manager). Keep your password.</p>');
    $('vn63PkBack').onclick = openManage;
    $('vn63PkGo').onclick = async function () {
      var msg = $('vn63PkMsg'), go = $('vn63PkGo'), pw = $('vn63PkPw').value;
      if (!pw) { msg.textContent = 'Enter your password.'; return; }
      go.disabled = true; msg.textContent = 'Waiting for your device…';
      try {
        var tok = await userToken(); if (!tok) throw new Error('Please sign in again first.');
        var name = $('vn63PkName').value;
        var o = await call({ action: 'register_options', password: pw, device_name: name }, tok);
        $('vn63PkPw').value = '';
        var cred = await navigator.credentials.create({ publicKey: decodeCreation(o.options) });
        await call({ action: 'register_verify', challenge_id: o.challenge_id, response: serializeAttestation(cred), device_name: name }, tok);
        toast('Passkey added'); openManage();
      } catch (e) { msg.textContent = friendly(e); go.disabled = false; }
    };
    setTimeout(function () { try { $('vn63PkPw').focus(); } catch (_) {} }, 50);
  }

  /* ---- Settings: list and remove ---- */
  async function openManage() {
    var ov = open('Passkeys', '<div id="vn63PkList" aria-live="polite">Loading…</div>' +
      '<button type="button" class="vn60-primary" id="vn63PkAdd">Add a passkey</button>' +
      '<button type="button" class="vn60-ghost" id="vn63PkClose">Close</button>' +
      '<p style="font-size:12px;opacity:.75">Passkeys are optional. Removing one never affects your account or password.</p>');
    $('vn63PkClose').onclick = close; $('vn63PkAdd').onclick = openAdd;
    var box = $('vn63PkList');
    try {
      var r = await supabaseClient.from('passkeys').select('id,device_name,created_at,last_used_at').order('created_at', { ascending: true });
      if (r.error) throw r.error;
      var rows = r.data || [];
      if (!rows.length) { box.textContent = 'No passkeys yet.'; return; }
      box.innerHTML = rows.map(function (p) {
        return '<div class="vn63-pk-row" data-id="' + esc(p.id) + '"><span><b>' + esc(p.device_name || 'This device') + '</b><small>Added ' + esc(when(p.created_at)) + ' · last used ' + esc(when(p.last_used_at)) + '</small></span><button type="button" class="vn60-ghost vn63-pk-rm">Remove</button></div>';
      }).join('');
      box.querySelectorAll('.vn63-pk-rm').forEach(function (b) {
        b.onclick = async function () {
          if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to remove'; setTimeout(function () { b.dataset.sure = ''; b.textContent = 'Remove'; }, 4000); return; }
          b.disabled = true;
          var d = await supabaseClient.from('passkeys').delete().eq('id', b.parentNode.getAttribute('data-id'));
          if (d.error) { b.disabled = false; toast('Could not remove it. Try again.'); return; }
          toast('Passkey removed'); openManage();
        };
      });
    } catch (_) { box.textContent = 'Could not load your passkeys. Check your connection.'; }
  }

  /* ---- one gentle offer after a password login (per device, dismissible, never while another dialog is open) ---- */
  async function offerOnce() {
    try {
      if (localStorage.getItem('vn63_pk_offer')) return;
      if (!(await enabled()) || $('vn63Ov') || $('vn63PkOv') || $('vn63Install')) return;
      var r = await supabaseClient.from('passkeys').select('id').limit(1);
      if (r.error) return;
      if (r.data && r.data.length) { localStorage.setItem('vn63_pk_offer', 'have'); return; }
    } catch (_) { return; }
    var ov = open('Sign in faster?',
      '<p>You can add a passkey to sign in with your fingerprint, face or screen lock. It is optional, and your password keeps working.</p>' +
      '<button type="button" class="vn60-primary" id="vn63PkYes">Set up a passkey</button>' +
      '<button type="button" class="vn60-ghost" id="vn63PkNo">Not now</button>');
    try { localStorage.setItem('vn63_pk_offer', String(Date.now())); } catch (_) {}   /* asked once; Settings keeps the permanent row */
    $('vn63PkNo').onclick = close; $('vn63PkYes').onclick = openAdd;
  }

  /* ---- put the buttons in place once the screens exist ---- */
  var tries = 0;
  async function ensure() {
    tries++;
    var on = await enabled();
    var lb = $('vn63PkLogin'), form = $('authForm');
    if (on && form && !lb) {
      lb = D.createElement('button'); lb.type = 'button'; lb.id = 'vn63PkLogin'; lb.className = 'vn63-pk-login'; lb.textContent = 'Sign in with a passkey';
      lb.setAttribute('aria-label', 'Sign in with a passkey (optional)');
      form.insertAdjacentElement('afterend', lb); lb.addEventListener('click', login);
    }
    if (lb) lb.hidden = !on;
    /* v64: the Settings > Account "Passkeys" row (js/vn-settings.js) replaced the old injected button; it opens VNPasskey.openManage(). */
  }
  var iv = setInterval(function () { ensure(); if (tries > 200) clearInterval(iv); }, 1500);
  setTimeout(ensure, 300);

  /* the post-login hook only runs after a PASSWORD sign-in (app.js), which is exactly when the one offer belongs */
  VN.when(function () { return window.VN63 && !window.VN63.__pk; }, function () {
    var prev = window.VN63.afterLogin;
    window.VN63.afterLogin = function () { try { prev(); } catch (_) {} setTimeout(offerOnce, 4000); };
    window.VN63.__pk = 1;
  }, { max: 10000 });

  window.VNPasskey = { supported: supported, enabled: enabled, login: login, openManage: openManage, _enc: enc, _dec: dec, _friendly: friendly, _decodeRequest: decodeRequest, _decodeCreation: decodeCreation };
})();
