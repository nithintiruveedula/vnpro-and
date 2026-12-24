/* VNmessenger v57 - steady chat list scrolling, expired-session recovery, clearer AI errors. Loads right after vn-v56.js. */
(function () {
  'use strict';
  var D = document;
  var $ = function (id) { return D.getElementById(id); };

  /* ---- chat list: keep the scroll position when the list is redrawn (realtime reloads used to jump it to the top) ---- */
  function keepScroll() {
    if (typeof window.renderConversationList !== 'function' || window.renderConversationList.__v57) return false;
    var orig = window.renderConversationList;
    var wrapped = function () {
      var page = $('chatsPage'), y = page ? page.scrollTop : 0, r;
      try { r = orig.apply(this, arguments); } finally {
        if (page && y > 0) { page.scrollTop = y; requestAnimationFrame(function () { if (page.scrollTop !== y) page.scrollTop = y; }); }
      }
      return r;
    };
    wrapped.__v57 = 1; window.renderConversationList = wrapped; return true;
  }
  VN.when(keepScroll, function () {}, { max: 10000 });

  /* ---- pull to refresh: the indicator no longer pushes the list down while you are scrolling normally ---- */
  var ind = $('pullToRefreshIndicator'); if (ind) ind.style.overflow = 'hidden';

  /* ---- expired or revoked session: say so and offer to sign in again instead of "Unable to load chats" ---- */
  var checking = false;
  async function sessionCheck() {
    if (checking || typeof supabaseClient === 'undefined' || typeof currentProfile === 'undefined' || !currentProfile) return;
    checking = true;
    try {
      var s = await supabaseClient.auth.getSession();
      var ok = s && s.data && s.data.session;
      if (!ok) {
        var r = await supabaseClient.auth.refreshSession();
        ok = r && r.data && r.data.session;
      }
      if (!ok && navigator.onLine) showExpired();
    } catch (_) {} finally { checking = false; }
  }
  function showExpired() {
    var note = $('vnConvNote'); if (!note) return;
    note.innerHTML = 'Your session ended. <button type="button">Sign in again</button>';
    note.querySelector('button').onclick = async function () { try { await supabaseClient.auth.signOut(); } catch (_) {} location.reload(); };
  }
  new MutationObserver(function () { if ($('vnConvNote') && !/ended/.test($('vnConvNote').textContent)) setTimeout(sessionCheck, 1500); })
    .observe(D.body, { childList: true, subtree: true });

  /* ---- AI: say what is wrong ---- */
  window.addEventListener('unhandledrejection', function (e) { if (e && e.reason && e.reason.code === 'NETWORK') e.preventDefault(); });
  window.vnAiDiagnose = async function () {
    var out = [];
    try { var r = await fetch(SUPABASE_URL + '/functions/v1/' + AI_EDGE_FUNCTION, { headers: { apikey: SUPABASE_ANON_KEY } }); out.push('AI function: HTTP ' + r.status); if (r.ok) { var j = await r.json(); out.push(j.keys ? 'Gemini keys: ' + j.keys : 'No Gemini key set'); } }
    catch (e) { out.push('Cannot reach the AI function (offline, blocked, or ALLOWED_ORIGIN does not match this site).'); }
    return out.join(' · ');
  };
})();
