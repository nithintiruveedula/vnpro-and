/* VNmessenger v128 - WhatsApp alerts via CallMeBot (Settings).
   When ON, the server sends new-message and missed-call alerts to the user's own WhatsApp number instead of Web Push
   (push remains the backup if WhatsApp fails). Number + key live in public.whatsapp_notify; the key is write-only:
   the app can save it but never reads it back. Incoming-call alerts always stay on push. */
(function () {
  'use strict';
  if (window.VNWA) return;
  var $ = function (id) { return document.getElementById(id); };
  var sb = function () { try { return supabaseClient; } catch (e) { return null; } };
  var toast = function (m, t) { try { showToast(m, t); } catch (e) {} };
  var cur = { enabled: false, phone: '', has_key: false };
  var busy = false;

  function rpcErr(e) {
    var m = String((e && (e.message || e.details)) || e || '');
    if (/bad_phone/.test(m)) return 'Enter your number with country code, e.g. +919876543210.';
    if (/key_required/.test(m)) return 'Enter your CallMeBot API key.';
    if (/bad_key/.test(m)) return 'That API key looks wrong. Copy it exactly from the CallMeBot message.';
    if (/not_signed_in/.test(m)) return 'Sign in first.';
    if (/vn_wa_|function|does not exist|schema cache/i.test(m)) return 'WhatsApp alerts are not set up on the server yet.';
    return 'Could not save. Check your connection and try again.';
  }
  async function load() {
    var c = sb(); if (!c) return;
    try { var r = await c.rpc('vn_wa_get'); if (!r.error && r.data) { cur = r.data; paint(); } } catch (e) {}
  }
  function paint() {
    var t = $('vnwaToggle'); if (t) t.checked = !!cur.enabled;
    var p = $('vnwaPhone'); if (p && document.activeElement !== p) p.value = cur.phone || '';
    var k = $('vnwaKey'); if (k && !k.value) k.placeholder = cur.has_key ? 'Saved (leave empty to keep)' : 'Your CallMeBot API key';
    var s = $('vnwaStat');
    if (s) { s.className = 'vnwa-stat' + (cur.last_error ? ' bad' : ''); s.textContent = cur.last_error ? 'Last send failed. Check the number and key, then tap Test.' : cur.last_sent_at ? 'Last alert sent ' + new Date(cur.last_sent_at).toLocaleString() : ''; }
    var card = $('vnwaCard'); if (card && cur.enabled) card.classList.add('open');
  }
  async function save(enabled) {
    if (busy) return false; busy = true;
    var c = sb(); var phone = ($('vnwaPhone') || {}).value || '', key = ($('vnwaKey') || {}).value || '';
    try {
      var r = await c.rpc('vn_wa_save', { p_enabled: !!enabled, p_phone: phone, p_key: key.trim() || null });
      if (r.error) { toast(rpcErr(r.error), 'error'); return false; }
      cur = r.data || cur; var k = $('vnwaKey'); if (k) k.value = ''; paint(); return true;
    } catch (e) { toast(rpcErr(e), 'error'); return false; }
    finally { busy = false; }
  }
  async function test() {
    var b = $('vnwaTest'); if (b) b.disabled = true;
    try {
      if (!(await save(cur.enabled))) return;
      var r = await sb().functions.invoke('whatsapp-test', { body: {} });
      var d = r && r.data;
      if (!d && r && r.error && r.error.context && r.error.context.json) { try { d = await r.error.context.json(); } catch (e) {} }
      toast(d && d.ok ? d.note : (d && d.error) || 'Test failed. Check the number and key.', d && d.ok ? 'success' : 'error');
      load();
    } catch (e) { toast('Test failed. Check your connection.', 'error'); }
    finally { if (b) b.disabled = false; }
  }
  /* The Settings shell (vn-settings.js) moves the original "Mute notifications" row into the Notifications page.
     Build inside that page (own heading + group) so the row lines up with the rest. Returns the group, or null if the page is not ready. */
  function host(final) {
    var page = document.querySelector('.vns-page[data-page="notifications"] .vns-body');
    if (page) {
      var grp = $('vnwaGroup');
      if (grp) return grp;
      var mute = page.querySelector('label[for="muteWhileOpenToggle"]');
      var before = mute && mute.parentNode && mute.parentNode.parentNode === page ? mute.parentNode.previousElementSibling : null;   /* the "Sounds and vibration" heading */
      var head = document.createElement('div'); head.className = 'vns-heading'; head.id = 'vnwaHead'; head.textContent = 'WhatsApp';
      grp = document.createElement('div'); grp.className = 'vns-group vnwa-group'; grp.id = 'vnwaGroup';
      if (before && before.classList.contains('vns-heading')) { page.insertBefore(head, before); page.insertBefore(grp, before); }
      else { page.appendChild(head); page.appendChild(grp); }
      return grp;
    }
    if (!final) return null;
    var a = document.querySelector('label[for="muteWhileOpenToggle"]');   /* no Settings shell: old placement */
    return a && a.parentNode ? a.parentNode : null;
  }
  function build(final) {
    if ($('vnwaRow')) return true;
    var group = host(final); if (!group) return false;
    var row = document.createElement('label'); row.className = 'vns-row'; row.id = 'vnwaRow'; row.setAttribute('for', 'vnwaToggle');
    row.innerHTML = '<span class="vns-ico"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 20.5l1.7-5.4A8.4 8.4 0 1 1 21 11.5z"/></svg></span><span class="vns-txt"><span class="vns-title">Send alerts to WhatsApp</span><span class="vns-sub">New messages and missed calls go to your WhatsApp instead of push notifications. Use this if push does not reach your phone while the app is closed.</span></span><input id="vnwaToggle" type="checkbox" class="vns-switch" role="switch">';
    var card = document.createElement('div'); card.id = 'vnwaCard'; card.className = 'vnwa-card';
    card.innerHTML = '<label>Your WhatsApp number (with country code)<input id="vnwaPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+919876543210" maxlength="20"></label>' +
      '<label>CallMeBot API key<input id="vnwaKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Your CallMeBot API key" maxlength="40"></label>' +
      '<div class="vnwa-btns"><button type="button" class="pri" id="vnwaSave">Save</button><button type="button" id="vnwaTest">Send a test</button></div><div class="vnwa-stat" id="vnwaStat" role="status"></div>' +
      '<div class="vnwa-help"><b>One-time setup:</b> save <b>+34 644 91 07 79</b> in your contacts, then send it the message <b>I allow callmebot to send me messages</b> on WhatsApp. It replies with your API key. Paste the key above. CallMeBot is a free third-party service for personal use; check callmebot.com for the current number if the message gets no reply.<br>The key is stored on the server and never shown again. While this is on, push is only used if WhatsApp fails; incoming calls still ring through push.</div>';
    group.appendChild(row); group.appendChild(card);
    $('vnwaToggle').addEventListener('change', async function (e) {
      var want = e.target.checked, card2 = $('vnwaCard');
      if (want && (!cur.has_key || !(($('vnwaPhone') || {}).value || cur.phone))) { card2.classList.add('open'); e.target.checked = false; toast('Add your number and CallMeBot key, then tap Save.'); return; }
      var ok = await save(want); if (!ok) e.target.checked = !want; else toast(want ? 'WhatsApp alerts on. Push is paused for messages.' : 'WhatsApp alerts off. Push is back on.', 'success');
    });
    $('vnwaSave').addEventListener('click', async function () { if (await save(true)) toast('Saved. WhatsApp alerts are on.', 'success'); });
    $('vnwaTest').addEventListener('click', test);
    return true;
  }
  function boot() {
    var n = 0;
    (function tick() {
      var ready = false; try { ready = !!currentProfile && !!sb(); } catch (e) {}
      if (ready && build(n > 40)) { load(); return; }
      if (++n <= 80) setTimeout(tick, 750);
    })();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
  window.VNWA = { load: load, state: function () { return cur; } };
})();
