/* VNmessenger v56 - stronger AI transport, steady layout, labelled controls, grouped settings. Loads right after app.js
   (before the optional gateway wraps callAI/callAIStream, so the backup gateway still works). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  /* ---------- AI: timeouts, token fallback, real error codes, safe retries ---------- */
  /* v144: one attempt per token. Retrying and the second provider (/api/ai) live one level up (aiWithRetry / callAI / askAiQuestion),
     so a dead backend no longer multiplies into 4+ requests. Our own timeout surfaces as a retryable TIMEOUT, a user Stop as AbortError. */
  async function post(body, signal, ms) {
    var toks = [];
    try { toks.push(await aiAuthToken()); } catch (e) {}
    if (toks.indexOf(SUPABASE_ANON_KEY) < 0) toks.push(SUPABASE_ANON_KEY);   /* expired session token -> public key */
    var last = null, url = SUPABASE_URL + '/functions/v1/' + AI_EDGE_FUNCTION;
    for (var t = 0; t < toks.length; t++) {
      var ctl = new AbortController(), timedOut = false, onAbort = function () { ctl.abort(); };
      var tm = setTimeout(function () { timedOut = true; ctl.abort(); }, ms);
      if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', onAbort, { once: true }); }
      try {
        var r = await fetch(url, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + toks[t] }, body: JSON.stringify(body) });
        clearTimeout(tm);
        if (r.status === 401 || r.status === 403) { last = aiErr('UNAUTHORIZED'); continue; }       /* try next token */
        if (r.status === 404 || r.status >= 500) { var d = null; try { d = await r.json(); } catch (e) {} throw aiErr((d && d.code) || 'NETWORK'); }
        return r;
      } catch (e) {
        clearTimeout(tm);
        if (signal && signal.aborted) throw e;                                                    /* user pressed Stop */
        if (timedOut) throw aiErr('TIMEOUT');
        throw e && e.code ? e : aiErr('NETWORK');
      } finally { if (signal) signal.removeEventListener('abort', onAbort); }
    }
    throw last || aiErr('NETWORK');
  }
  function failCode(data, status) { return (data && data.code) || (status === 429 ? 'AI_RATE_LIMITED' : 'NETWORK'); }
  function uid() { return (typeof currentProfile !== 'undefined' && currentProfile && currentProfile.id) || 'anon'; }

  window.callAIOnce = async function (prompt) {
    var r = await post({ prompt: prompt, model: AI_MODEL, uid: uid() }, null, aiTimeouts().once);
    var data = null; try { data = await r.json(); } catch (e) {}
    if (!data || !data.ok) throw aiErr(failCode(data, r.status));
    var text = String(data.text || '').trim(); if (!text) throw aiErr('AI_EMPTY_RESPONSE');
    return text;
  };

  window.callAIStream = async function (prompt, onDelta, signal, image) {
    var fast = (!image && prompt.length < 9000 && /User: [^\n]{1,140}\nAssistant:$/.test(prompt) && !/\b(code|essay|explain|detail|step|solve|program|script|story|table|compare|derive)\b/i.test(prompt.slice(-160))) || undefined;
    var r = await post({ prompt: prompt, model: AI_MODEL, stream: true, fast: fast, image: image ? { mime: image.mime, data: image.data } : undefined, uid: uid() }, signal, aiTimeouts().first);
    var type = r.headers.get('content-type') || '';
    if (!r.ok || type.indexOf('text/event-stream') < 0 || !r.body) {
      var data = null; try { data = await r.json(); } catch (e) {}
      if (!data || !data.ok) throw aiErr(failCode(data, r.status));
      var whole = String(data.text || '').trim(); if (!whole) throw aiErr('AI_EMPTY_RESPONSE');
      onDelta(whole); return whole;
    }
    var rd = r.body.getReader(), dec = new TextDecoder(), buf = '', full = '';
    for (;;) {
      var ch; try { ch = await aiTimed(rd.read(), aiTimeouts().idle); } catch (e) { try { rd.cancel(); } catch (_) {} e.partial = full; throw e; }   /* v144: idle watchdog */
      if (ch.done) break;
      buf += dec.decode(ch.value, { stream: true });
      var i;
      while ((i = buf.indexOf('\n')) >= 0) {
        var line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (line.indexOf('data:') !== 0) continue;
        var m; try { m = JSON.parse(line.slice(5)); } catch (e) { continue; }
        if (m.t) { full += m.t; onDelta(full); }
        else if (m.error) { var er = aiErr(m.error); er.partial = full; throw er; }
      }
    }
    full = full.trim(); if (!full) throw aiErr('AI_EMPTY_RESPONSE');
    return full;
  };

  /* ---------- chat list: remember the AI row's real height so next load reserves exactly that ---------- */
  var HK = 'vn56_ai_h';
  try { var h = +localStorage.getItem(HK); if (h > 40 && h < 140) document.documentElement.style.setProperty('--vn56-ai-h', h + 'px'); } catch (e) {}
  function measureAi() {
    var row = $('vn40AiRow'); if (!row) return;
    var h = Math.round(row.getBoundingClientRect().height + 3);
    if (h > 40 && h < 140) { document.documentElement.style.setProperty('--vn56-ai-h', h + 'px'); try { localStorage.setItem(HK, h); } catch (e) {} }
  }

  /* ---------- composer height -> CSS variable (messages never hide behind it) ---------- */
  function watchComposer() {
    var c = document.querySelector('#chatView .composer'); if (!c || c.__vn56) return; c.__vn56 = 1;
    if (window.ResizeObserver) new ResizeObserver(function () { document.documentElement.style.setProperty('--vn56-composer-h', c.offsetHeight + 'px'); }).observe(c);
  }

  /* ---------- unambiguous controls: every icon-only button gets a name ---------- */
  var NAMES = { chatMenuBtn: 'More options', chatVoiceBtn: 'Voice call', chatVideoBtn: 'Video call', attachBtn: 'Attach file', sendBtn: 'Send', voiceBtn: 'Record voice message', emojiBtn: 'Emoji', closeShareTargetModal: 'Close' };
  function label() {
    document.querySelectorAll('button:not([aria-label]),[role=button]:not([aria-label])').forEach(function (b) {
      if ((b.textContent || '').replace(/[\s\u22EE\u22EF\u2715\u00D7]/g, '').length > 1) return;                /* has real text */
      var n = NAMES[b.id] || b.title || (/[\u22EE\u22EF]/.test(b.textContent) ? 'More options' : /[\u2715\u00D7]/.test(b.textContent) ? 'Close' : '');
      if (n) { b.setAttribute('aria-label', n); if (!b.title) b.title = n; }
    });
  }

  /* ---------- settings: related actions in separate, titled groups ---------- */
  function groupSettings() {
    if (document.querySelector('.vns-group')) return;   /* v64: the new Settings screen owns these buttons */
    var pa = document.querySelector('#profilePage .profile-actions'); if (!pa || pa.dataset.vn56) return; pa.dataset.vn56 = '1';
    var G = [['Account', ['editProfileBtn']], ['Backup & data', ['backupProfileBtn', 'restoreProfileBtn', 'exportSettingsBtn', 'importSettingsLabel']], ['App', ['installAppBtn', 'shareAppBtn']]];
    var imp = $('importSettingsLabel'); if (imp) { imp.removeAttribute('style'); imp.classList.remove('auth-tab'); }
    var anchor = pa.firstChild, frag = document.createDocumentFragment();
    G.forEach(function (g) {
      var els = g[1].map($).filter(Boolean); if (!els.length) return;
      var head = document.createElement('div'); head.className = 'vn56-head'; head.textContent = g[0];
      var card = document.createElement('div'); card.className = 'vn56-card'; els.forEach(function (e) { card.appendChild(e); });
      frag.appendChild(head); frag.appendChild(card);
    });
    pa.insertBefore(frag, anchor);
    pa.querySelectorAll(':scope > button, :scope > label').forEach(function (e) { if (!e.closest('.vn56-card')) { var c = document.createElement('div'); c.className = 'vn56-card'; pa.insertBefore(c, e); c.appendChild(e); } });
    document.querySelectorAll('#profilePage .profile-actions[style],#profilePage .settings-section-label[style]').forEach(function (e) { e.style.marginTop = ''; });
    document.querySelectorAll('#profilePage .profile-actions:not([data-vn56]) > button').forEach(function (b) { b.parentNode.classList.add('vn56-card'); });
  }

  /* v64: keyboard-open flag so the AI welcome block can sit at the top while typing */
  (function () {
    var vv = window.visualViewport; if (!vv) return;
    var last = null, raf = 0;
    function kb() { raf = 0; var on = vv.height < (window.screen && screen.height ? screen.height : 1000) * 0.7; if (on === last) return; last = on; document.documentElement.classList.toggle('vn64-kb', on); }
    function soon() { if (!raf) raf = requestAnimationFrame(kb); }                    /* v100: once per frame, never during start-up layout */
    vv.addEventListener('resize', soon, { passive: true }); soon();
  })();

  var t = 0;
  function tick() { clearTimeout(t); t = setTimeout(function () { measureAi(); watchComposer(); label(); groupSettings(); }, 120); }
  function boot() { tick(); VN.onBodyChange(tick); }   /* v75 P5: shared body observer */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
