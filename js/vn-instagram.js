/* v132: Instagram alerts (Settings > Notifications). The official VNmessenger Instagram account (set by the admin) sends your message and
   missed-call alerts as an Instagram DM. Link once by sending the one-time code to that account. Meta only allows a DM within 24 hours of
   your last message to the account, so push keeps working as the backup. The access token is a server secret; the app never sees it. */
(function () {
  'use strict';
  if (window.VNIG) return;
  var $ = function (id) { return document.getElementById(id); };
  var sb = function () { try { return supabaseClient; } catch (e) { return null; } };
  var toast = function (m, t) { try { showToast(m, t); } catch (e) {} };
  var cur = { enabled: false, linked: false, configured: false }, busy = false, poll = 0;
  function err(e) { var m = String((e && (e.message || e.details)) || e || ''); return /vn_ig_|function|does not exist|schema cache/i.test(m) ? 'Instagram alerts are not set up on the server yet.' : /not_signed_in/.test(m) ? 'Sign in first.' : 'Could not save. Check your connection and try again.'; }
  async function call(fn, args) { var c = sb(); if (!c) return false; try { var r = await c.rpc(fn, args || {}); if (r.error) { toast(err(r.error), 'error'); return false; } cur = r.data || cur; paint(); return true; } catch (e) { toast(err(e), 'error'); return false; } }
  async function load() { var c = sb(); if (!c) return; try { var r = await c.rpc('vn_ig_get'); if (!r.error && r.data) { cur = r.data; paint(); } } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function paint() {
    var t = $('vnigToggle'); if (t) { t.checked = !!cur.enabled && !!cur.linked; t.disabled = !cur.configured; }
    var s = $('vnigStat'), h = cur.handle ? '@' + String(cur.handle).replace(/^@/, '') : 'the VNmessenger Instagram account';
    var info = $('vnigInfo'); if (!info) return;
    if (!cur.configured) { info.innerHTML = '<p class="vnwa-help">The admin has not added the official Instagram account yet.</p>'; if (s) s.textContent = ''; return; }
    if (cur.linked) {
      info.innerHTML = '<p class="vnwa-help">Linked. Alerts arrive as DMs from <b>' + esc(h) + '</b>.' + (cur.window_open ? '' : ' To keep them coming, send <b>' + esc(h) + '</b> any message (e.g. “hi”) once a day. Instagram only lets us reply within 24 hours; otherwise push is used.') + '</p>';
    } else if (cur.code) {
      info.innerHTML = '<p class="vnwa-help">1. Open Instagram and DM <b>' + esc(h) + '</b>.<br>2. Send this code: <b class="vnig-code" id="vnigCode">' + esc(cur.code) + '</b><br>It links automatically (valid 30 minutes).</p>';
    } else info.innerHTML = '<p class="vnwa-help">Get a one-time code, then send it to <b>' + esc(h) + '</b> on Instagram.</p>';
    var b = $('vnigBegin'); if (b) b.hidden = !!cur.linked; var u = $('vnigUnlink'); if (u) u.hidden = !cur.linked; var te = $('vnigTest'); if (te) te.hidden = !cur.linked;
    if (s) { s.className = 'vnwa-stat' + (cur.last_error ? ' bad' : ''); s.textContent = cur.last_error ? (cur.last_error === 'window_closed' ? 'Last alert was skipped: send the account a message on Instagram to reopen the 24-hour window.' : 'Last send failed. Tap Test.') : cur.last_sent_at ? 'Last alert sent ' + new Date(cur.last_sent_at).toLocaleString() : ''; }
    clearTimeout(poll); if (cur.code && !cur.linked) poll = setTimeout(function () { if (!document.hidden && $('vnigInfo')) load(); else paint(); }, 6000);   /* chained timeout (no setInterval) while waiting for the code to be linked */
  }
  async function test() {
    var b = $('vnigTest'); if (b) b.disabled = true;
    try { var r = await sb().functions.invoke('instagram-notify', { body: { action: 'test' } }); var d = r && r.data; if (!d && r && r.error && r.error.context && r.error.context.json) { try { d = await r.error.context.json(); } catch (e) {} }
      toast(d && d.ok ? d.note : (d && d.error) || 'Test failed. Check your connection.', d && d.ok ? 'success' : 'error'); load(); } catch (e) { toast('Test failed. Check your connection.', 'error'); }
    finally { if (b) b.disabled = false; }
  }
  function host() {
    var page = document.querySelector('.vns-page[data-page="notifications"] .vns-body'); if (!page) return null;
    var g = $('vnigGroup'); if (g) return g;
    var wa = $('vnwaGroup'), head = document.createElement('div'); head.className = 'vns-heading'; head.id = 'vnigHead'; head.textContent = 'Instagram';
    g = document.createElement('div'); g.className = 'vns-group vnwa-group'; g.id = 'vnigGroup';
    var after = wa ? wa.nextSibling : null; if (after) { page.insertBefore(head, after); page.insertBefore(g, after); } else { page.appendChild(head); page.appendChild(g); }
    return g;
  }
  function build() {
    if ($('vnigRow')) return true; var g = host(); if (!g) return false;
    var row = document.createElement('label'); row.className = 'vns-row'; row.id = 'vnigRow'; row.setAttribute('for', 'vnigToggle');
    row.innerHTML = '<span class="vns-ico"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r=".6" fill="currentColor"/></svg></span><span class="vns-txt"><span class="vns-title">Instagram alerts</span><span class="vns-sub">Messages and missed calls as an Instagram DM</span></span><span class="vns-end"><input type="checkbox" class="vns-switch" id="vnigToggle" aria-label="Instagram alerts"></span>';
    var card = document.createElement('div'); card.id = 'vnigCard'; card.className = 'vnwa-card open';
    card.innerHTML = '<div id="vnigInfo"></div><div class="vnwa-btns"><button type="button" class="pri" id="vnigBegin">Get my code</button><button type="button" id="vnigTest" hidden>Send a test</button><button type="button" id="vnigUnlink" hidden>Unlink</button></div><div class="vnwa-stat" id="vnigStat" role="status"></div>';
    g.appendChild(row); g.appendChild(card);
    $('vnigToggle').addEventListener('change', async function (e) { var want = e.target.checked; if (want && !cur.linked) { e.target.checked = false; toast('Get your code and send it on Instagram first.'); return; } if (!(await call('vn_ig_toggle', { p_enabled: want }))) e.target.checked = !want; else toast(want ? 'Instagram alerts on.' : 'Instagram alerts off. Push is back on.', 'success'); });
    $('vnigBegin').addEventListener('click', function () { call('vn_ig_begin'); });
    $('vnigUnlink').addEventListener('click', async function () { if ((await vnConfirm('Unlink your Instagram from VNmessenger alerts?'))) call('vn_ig_unlink'); });
    $('vnigTest').addEventListener('click', test);
    paint(); return true;
  }
  function boot() { var n = 0; (function tick() { var ready = false; try { ready = !!currentProfile && !!sb(); } catch (e) {} if (ready && build()) { load(); return; } if (++n <= 80) setTimeout(tick, 900); })(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
  window.VNIG = { load: load, state: function () { return cur; } };
})();
