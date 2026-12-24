/* VNmessenger v63 - optional "update your password" dialog for older accounts (Stage 1a).
   The login function returns needs_password_update only for accounts that still hold an outdated stored password.
   Nothing here locks anyone out: "Remind me later" just closes the dialog and it returns at the next login.
   The typed password is kept in memory only (window.__vnLegacyPw) and cleared as soon as it is used or dismissed. */
(function () {
  'use strict';
  if (window.VN63) return;
  var D = document;
  var $ = function (id) { return D.getElementById(id); };
  var toast = function (m) { try { showToast(m); } catch (_) {} };
  var COMMON = ['password', 'password1', '12345678', '123456789', '1234567890', 'qwertyui', 'qwerty123', 'iloveyou', '11111111', 'abc12345', 'password123'];

  function checkNew(next, user, old) {
    if (next.length < 8) return 'Use at least 8 characters.';
    if (next === old) return 'Choose a password different from the old one.';
    var low = next.toLowerCase();
    if (low === String(user).toLowerCase() || COMMON.indexOf(low) >= 0) return 'That password is too easy to guess.';
    return '';
  }

  function close() { var o = $('vn63Ov'); if (o) o.remove(); }

  function openPasswordDialog() {
    var held = window.__vnLegacyPw; if (!held || $('vn63Ov')) return;
    var ov = D.createElement('div'); ov.id = 'vn63Ov'; ov.className = 'vn60-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Update your password');
    ov.style.zIndex = "var(--z-toast-top)";
    ov.innerHTML = '<div class="vn60-card"><div class="vn60-head"><b>Update your password</b></div><div class="vn60-body">' +
      '<p>Your old password is stored in an outdated way. Choose a new one now. It takes about 20 seconds.</p>' +
      '<input id="vn63New" class="vn60-input" type="password" autocomplete="new-password" placeholder="New password (8+ characters)" aria-label="New password">' +
      '<input id="vn63Conf" class="vn60-input" type="password" autocomplete="new-password" placeholder="Repeat new password" aria-label="Repeat new password">' +
      '<div id="vn63Msg" role="status" aria-live="polite" style="min-height:1.2em;font-size:13px"></div>' +
      '<button type="button" class="vn60-primary" id="vn63Go">Update</button>' +
      '<button type="button" class="vn60-ghost" id="vn63Later">Remind me later</button></div></div>';
    D.body.appendChild(ov);
    var msg = $('vn63Msg');
    function later() { window.__vnLegacyPw = null; close(); }
    $('vn63Later').onclick = later;
    D.addEventListener('keydown', function esc(e) { if (e.key === 'Escape' && $('vn63Ov')) { later(); D.removeEventListener('keydown', esc); } });
    $('vn63Go').onclick = async function () {
      var a = $('vn63New').value, b = $('vn63Conf').value;
      var bad = checkNew(a, held.u, held.p);
      if (bad) { msg.textContent = bad; return; }
      if (a !== b) { msg.textContent = 'The two passwords do not match.'; return; }
      $('vn63Go').disabled = true; msg.textContent = 'Updating…';
      try {
        var r = await fetch(SUPABASE_URL + '/functions/v1/vn-auth-username', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY },
          body: JSON.stringify({ action: 'change_password', username: held.u, old_password: held.p, new_password: a })
        });
        var j = {}; try { j = await r.json(); } catch (_) {}
        if (!r.ok) { msg.textContent = j.error || 'Could not update the password. Try again later.'; $('vn63Go').disabled = false; return; }
        if (j.session && typeof supabaseClient !== 'undefined') {
          try { await supabaseClient.auth.setSession({ access_token: j.session.access_token, refresh_token: j.session.refresh_token }); if (typeof vnAccessToken !== 'undefined') vnAccessToken = j.session.access_token; } catch (_) {}
        }
        window.__vnLegacyPw = null; close(); toast('Password updated');
      } catch (_) { msg.textContent = 'No connection. Try again later.'; $('vn63Go').disabled = false; }
    };
    setTimeout(function () { try { $('vn63New').focus(); } catch (_) {} }, 50);
  }

  /* Health check: a request with only the public (anon) key must be refused. Read-only, one row at most. */
  function extendHealth() {
    if (!window.VNQA || VNQA.__v63) return false;
    var orig = VNQA.run;
    VNQA.run = async function () {
      var out = await orig.apply(this, arguments);
      try {
        if (navigator.onLine && typeof SUPABASE_URL !== 'undefined' && typeof SUPABASE_ANON_KEY !== 'undefined') {
          var open = [], tables = ['profiles', 'messages'];
          for (var i = 0; i < tables.length; i++) {
            var r = await fetch(SUPABASE_URL + '/rest/v1/' + tables[i] + '?select=id&limit=1', { headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY }, cache: 'no-store' });
            if (r.ok) open.push(tables[i]);
          }
          out.push({ id: 'v63locked', label: 'Public access is locked', state: open.length ? 'bad' : 'ok',
            detail: open.length ? 'The public key can still read: ' + open.join(', ') + '. Apply migration 025 on the server.' : 'The public key cannot read people, chats or messages.' });
        }
      } catch (_) { /* extra checks never break the main report */ }
      return out;
    };
    VNQA.__v63 = 1; return true;
  }
  if (window.VN && VN.when) VN.when(extendHealth, function () {}, { max: 30000 }); else extendHealth();

  window.VN63 = { afterLogin: function () { setTimeout(openPasswordDialog, 800); }, _checkNew: checkNew };
})();
