/* =========================================================
   Jarvis (v41)
   1. a floating face that says hi / hello (like a message bubble) and opens Jarvis when tapped
   2. Jarvis can SEND and SCHEDULE messages, list / cancel scheduled ones (always shown for approval first)
   3. Live talk: hands-free voice session, answers stream and are spoken sentence by sentence
   Re-uses the existing settings / people brain in vn-v14.js (window.VNActions).
========================================================= */
(function () {
  'use strict';
  if (window.VNJarvis) return;
  var C = window.VNJarvisCore; if (!C) { console.warn('[Jarvis] core missing'); return; }

  var $ = function (id) { return document.getElementById(id); };
  var lsGet = function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} };
  var me = function () { try { return typeof currentProfile !== 'undefined' ? currentProfile : null; } catch (e) { return null; } };
  var sbc = function () { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : window.supabaseClient; } catch (e) { return window.supabaseClient; } };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var reduced = function () { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  var A = function () { return window.VNActions || null; };
  var nameOf = function () { return C.firstName(me()); };

  /* ---------- settings (read live, so the Settings page can flip them) ---------- */
  var S = {
    face: function () { return lsGet('vnj_face', '1') !== '0'; },
    greet: function () { return lsGet('vnj_greet', '1') !== '0'; },
    speak: function () { return lsGet('vnj_speak', '1') !== '0'; },
    lang: function () { return lsGet('vnj_lang', '') || navigator.language || 'en-US'; }
  };

  /* v41: the face comes from vn-face.js (cute + customisable). The old artwork stays as a fallback if that file did not load. */
  var jname = function () { try { return window.VNFace ? window.VNFace.get().name : 'Jarvis'; } catch (e) { return 'Jarvis'; } };
  var IC = {
    mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/>',
    micOff: '<line x1="2" y1="2" x2="22" y2="22"/><path d="M18.9 10v2a7 7 0 0 1-.8 3.2M15 9.3V5a3 3 0 0 0-5.9-.8"/><path d="M9 9v3a3 3 0 0 0 5.1 2.1"/><path d="M5 10v2a7 7 0 0 0 11.5 5.3"/><line x1="12" y1="19" x2="12" y2="22"/>',
    kb: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M7 13h.01M11 13h.01M15 13h.01M18 13h.01M8 16h8"/>',
    spk: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>',
    spkOff: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>',
    end: '<path d="M10.7 13.3a16 16 0 0 1-3.3-2.4l-1.1 1.1a2 2 0 0 1-2.2.4 12 12 0 0 0-2.6-.7A2 2 0 0 1 2 9.7C2 9 4 6 12 6s10 3 10 3.7a2 2 0 0 1-1.6 2 12 12 0 0 0-2.6.7 2 2 0 0 1-2.2-.4l-1.1-1.1"/>',
    down: '<polyline points="6 9 12 15 18 9"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    face: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/>',
    eyeoff: '<path d="M17.9 17.9A10.9 10.9 0 0 1 12 20C5 20 1 12 1 12a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.2"/><line x1="1" y1="1" x2="23" y2="23"/>',
    wave: '<line x1="4" y1="10" x2="4" y2="14"/><line x1="8" y1="6" x2="8" y2="18"/><line x1="12" y1="3" x2="12" y2="21"/><line x1="16" y1="7" x2="16" y2="17"/><line x1="20" y1="10" x2="20" y2="14"/>'
  };
  var ico = function (k, cls) { return '<svg class="' + (cls || 'vnj-i') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[k] + '</svg>'; };
  var LEGACY_FACE_SVG = function (id) {
    return '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><defs><linearGradient id="vnjG' + id + '" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#4f8cff"/><stop offset=".55" stop-color="#9b5cff"/><stop offset="1" stop-color="#ff6fb5"/></linearGradient></defs>' +
      '<circle cx="32" cy="32" r="30" fill="url(#vnjG' + id + ')"/><circle cx="32" cy="32" r="30" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>' +
      '<g class="vnj-eyes"><ellipse cx="22.5" cy="27" rx="4" ry="5.6" fill="#fff"/><ellipse cx="41.5" cy="27" rx="4" ry="5.6" fill="#fff"/><circle class="vnj-pupil" cx="23" cy="28" r="2" fill="#1b1f3a"/><circle class="vnj-pupil" cx="42" cy="28" r="2" fill="#1b1f3a"/></g>' +
      '<path class="vnj-smile" d="M21 40 Q32 49 43 40" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>' +
      '<ellipse class="vnj-mouth" cx="32" cy="43" rx="6" ry="4.2" fill="#fff"/></svg>';
  };

  var FACE_SVG = function (id) { if (window.VNFace) { try { return window.VNFace.svg(id); } catch (e) {} } return LEGACY_FACE_SVG(id); };

  /* =========================================================
     1. FLOATING FACE + GREETINGS
  ========================================================= */
  var face = null, bubble = null, greetN = 0, greetTimer = 0, shownThisSession = 0, bubbleTimer = 0, drag = null, lastGreetAt = 0;
  var POS_KEY = 'vnj_pos';

  function overlayOpen() {
    return !!document.querySelector('#chatView.show, .vn-cm, #vn40Sheet, .modal.show, .vst-viewer, #vnmApp:not([hidden]), .vntg-stage:not([hidden]), html.vnr-fullpage, #vnjLive, #vnqaDel, .call-overlay:not(.hidden), #callOverlay:not(.hidden)');
  }
  function inAiPage() { var a = $('aiPage'); return !!(a && a.classList.contains('active')); }
  function appVisible() { var a = $('app'); return !!(a && !a.classList.contains('hidden')) && !!me(); }
  function onChatsTab() { var c = $('chatsPage'); return !!(c && c.classList.contains('active')); }
  /* v153: no floating AI face (or its greeting bubble) on the Chats tab */
  function canShow() { return S.face() && appVisible() && !overlayOpen() && !inAiPage() && !onChatsTab() && !document.hidden; }

  function readPos() { try { var p = JSON.parse(lsGet(POS_KEY, 'null')); if (p && isFinite(p.x) && isFinite(p.y)) return p; } catch (e) {} return null; }
  function place(x, y, save) {
    var W = window.innerWidth, H = window.innerHeight, sz = face.offsetWidth || 56;
    x = Math.min(Math.max(8, x), W - sz - 8);
    y = Math.min(Math.max(70, y), H - sz - 84 - (parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0));
    face.style.left = x + 'px'; face.style.top = y + 'px'; face.style.right = 'auto'; face.style.bottom = 'auto';
    face.dataset.side = x + sz / 2 < W / 2 ? 'l' : 'r';
    if (bubble) placeBubble();
    if (save) lsSet(POS_KEY, JSON.stringify({ x: x / W, y: y / H }));
  }
  function applySavedPos() {
    var p = readPos(), W = window.innerWidth, H = window.innerHeight, sz = 56;
    if (p) place(p.x * W, p.y * H); else place(W - sz - 14, H - sz - 96);
  }

  function buildFace() {
    if (face || !document.body) return;
    face = document.createElement('button'); face.type = 'button'; face.id = 'vnjFace'; face.className = 'vnj-face'; face.hidden = true;
    face.setAttribute('aria-label', jname() + '. Tap to open, hold and drag to move'); face.innerHTML = FACE_SVG('f');
    document.body.appendChild(face);
    applySavedPos();
    face.addEventListener('pointerdown', function (e) {
      drag = { x: e.clientX, y: e.clientY, l: face.offsetLeft, t: face.offsetTop, moved: false, id: e.pointerId, at: Date.now() };
      try { face.setPointerCapture(e.pointerId); } catch (_) {}
    });
    face.addEventListener('pointermove', function (e) {
      if (!drag) return; var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 8) { drag.moved = true; face.classList.add('vnj-drag'); hideBubble(); }
      if (drag.moved) place(drag.l + dx, drag.t + dy, false);
    });
    var end = function (e) {
      if (!drag) return; var d = drag; drag = null; face.classList.remove('vnj-drag');
      if (d.moved) { var W = window.innerWidth; var cx = face.offsetLeft + face.offsetWidth / 2; place(cx < W / 2 ? 10 : W - face.offsetWidth - 10, face.offsetTop, true); return; }
      if (e && e.type === 'pointerup') { if (Date.now() - d.at > 650) openMenu(); else tapFace(); }
    };
    face.addEventListener('pointerup', end); face.addEventListener('pointercancel', function () { drag = null; face.classList.remove('vnj-drag'); });
    face.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapFace(); } });
    window.addEventListener('resize', function () { applySavedPos(); });
    /* the eyes follow the pointer a little */
    document.addEventListener('pointermove', function (e) {
      if (!face || face.hidden || reduced()) return; var r = face.getBoundingClientRect();
      var dx = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / 220)), dy = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / 220));
      face.style.setProperty('--vnj-px', (dx * 1.6).toFixed(2) + 'px'); face.style.setProperty('--vnj-py', (dy * 1.6).toFixed(2) + 'px');
    }, { passive: true });
  }

  function tapFace() { if (bubble) { hideBubble(); } openJarvis(); }
  function openJarvis() {
    hideBubble();
    var b = document.querySelector('.nav-item[data-tab="aiPage"]'); if (b) b.click();
  }

  function placeBubble() {
    if (!bubble || !face) return; var W = window.innerWidth, r = face.getBoundingClientRect(), left = r.left + r.width / 2 < W / 2;
    bubble.dataset.side = left ? 'l' : 'r';
    var top = Math.max(60, r.top - 6), nav = document.querySelector('.bottom-nav'), nr = nav ? nav.getBoundingClientRect() : null;
    if (nr && nr.top > window.innerHeight / 2) top = Math.min(top, Math.max(60, nr.top - bubble.offsetHeight - 10));   /* never slide under the bottom nav */
    bubble.style.top = top + 'px';
    if (!placeBubble._again) { placeBubble._again = 1; requestAnimationFrame(function () { placeBubble._again = 0; if (nr && bubble.offsetHeight && bubble.getBoundingClientRect().bottom > nr.top - 4) bubble.style.top = Math.max(60, nr.top - bubble.offsetHeight - 10) + 'px'; }); }
    if (left) { bubble.style.left = (r.right + 8) + 'px'; bubble.style.right = 'auto'; } else { bubble.style.right = (W - r.left + 8) + 'px'; bubble.style.left = 'auto'; }
    bubble.style.maxWidth = Math.max(160, Math.min(260, (left ? W - r.right : r.left) - 22)) + 'px';
  }
  function showBubble(text, opts) {
    opts = opts || {}; if (!face || face.hidden) return;
    hideBubble();
    bubble = document.createElement('div'); bubble.className = 'vnj-bubble'; bubble.setAttribute('role', 'status'); bubble.setAttribute('aria-live', 'polite');
    bubble.innerHTML = '<span class="vnj-bubble-who">' + esc(jname()) + '</span><span class="vnj-bubble-tx">' + esc(text) + '</span><button type="button" class="vnj-bubble-x" aria-label="Dismiss">×</button>';
    document.body.appendChild(bubble); placeBubble();
    bubble.querySelector('.vnj-bubble-x').onclick = function (e) { e.stopPropagation(); hideBubble(); };
    bubble.onclick = function () { openJarvis(); };
    face.classList.add('vnj-wave'); setTimeout(function () { face && face.classList.remove('vnj-wave'); }, 1600);
    var row = document.querySelector('#vn40AiRow .list-preview'); if (row && opts.preview !== false) row.textContent = text;
    clearTimeout(bubbleTimer); bubbleTimer = setTimeout(hideBubble, opts.ms || 7000);
  }
  function hideBubble() { clearTimeout(bubbleTimer); if (bubble) { var b = bubble; bubble = null; b.classList.add('out'); setTimeout(function () { b.remove(); }, 220); } }

  function unreadCount() {
    try { var items = typeof lastLoadedConversationItems !== 'undefined' ? lastLoadedConversationItems : []; return items.filter(function (it) { try { return typeof isConversationUnread === 'function' && isConversationUnread(it); } catch (e) { return false; } }).length; } catch (e) { return 0; }
  }
  function nextGreeting() {
    var n = unreadCount(), nm = nameOf();
    if (greetN > 0 && n > 0 && greetN % 3 === 0) return 'You have ' + n + ' unread chat' + (n === 1 ? '' : 's') + (nm ? ', ' + nm : '') + '. Want me to help reply?';
    return C.greeting(nm, new Date(), greetN);
  }
  function greetNow(force) {
    if (!S.greet() && !force) return;
    if (!canShow() || (!force && (shownThisSession >= 6 || Date.now() - lastGreetAt < 90000))) return;
    var t = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName); if (t && !force) return;
    showBubble(nextGreeting()); greetN++; shownThisSession++; lastGreetAt = Date.now();
  }
  function scheduleGreets() {
    clearTimeout(greetTimer);
    greetTimer = setTimeout(function () { greetNow(false); scheduleGreets(); }, (shownThisSession === 0 ? 2500 : 150000 + Math.random() * 120000));
  }

  function syncFace() {
    if (!face) return; var show = canShow();
    if (face.hidden === show) { face.hidden = !show; if (show) applySavedPos(); }
    if (!show) hideBubble();
  }

  /* hold on the face: small menu */
  function openMenu() {
    hideBubble(); var old = $('vnjMenu'); if (old) old.remove();
    var m = document.createElement('div'); m.id = 'vnjMenu'; m.className = 'vnj-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = '<button type="button" data-a="live" role="menuitem">' + ico('wave') + 'Talk live</button><button type="button" data-a="chat" role="menuitem">' + ico('chat') + 'Open ' + esc(jname()) + '</button><button type="button" data-a="face" role="menuitem">' + ico('face') + 'Customise face</button><button type="button" data-a="hide" role="menuitem">' + ico('eyeoff') + 'Hide the face</button>';
    document.body.appendChild(m);
    var r = face.getBoundingClientRect(); m.style.top = Math.max(60, r.top - 176) + 'px'; m.style.left = Math.min(window.innerWidth - 190, Math.max(8, r.left - 60)) + 'px';
    var close = function () { m.remove(); document.removeEventListener('pointerdown', away, true); };
    var away = function (e) { if (!m.contains(e.target)) close(); };
    setTimeout(function () { document.addEventListener('pointerdown', away, true); }, 0);
    m.onclick = function (e) { var bt = e.target.closest && e.target.closest('[data-a]'); var a = bt && bt.dataset.a; if (!a) return; close(); if (a === 'live') startLive(); else if (a === 'chat') openJarvis(); else if (a === 'face') { try { window.VNFace && window.VNFace.openEditor(); } catch (_) {} } else if (a === 'hide') { lsSet('vnj_face', '0'); syncFace(); try { window.showToast && showToast('Jarvis face hidden. Turn it back on in Settings → Jarvis.'); } catch (_) {} } };
  }

  /* =========================================================
     2. ACTIONS: send / schedule / list / cancel
  ========================================================= */
  var SCHED_VERB = /\b(schedule|remind|reminder|queue)\b/i;
  var TIME_HINT = /\b(tomorrow|tmrw|tonight|today|later|day after|in \d+|in (?:a|an|one|two|three|five|ten|fifteen|twenty|thirty|half)\b|at \d{1,2}(?::\d\d)?|at (?:noon|midnight)|\d{1,2}\s?(?:am|pm|a\.m|p\.m)|\d{1,2}:\d\d|next (?:week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|this (?:evening|morning|afternoon))\b/i;
  var LIST_SCHED = /\b(?:show|list|what(?:'s| is| are)?|which|see|view|check)\b.*\bschedul(?:ed|ing)\b|\bmy scheduled\b|\bscheduled messages?\b/i;
  var CANCEL_SCHED = /\b(?:cancel|delete|remove|stop)\b.*\bschedul(?:ed|ing)\b/i;

  /* "schedule a message to Ravi saying hi tomorrow at 9" -> { kind:'send'|'open'|..., hits, body, when, explicit } or null */
  async function interpretLocal(text) {
    var a = A(); if (!a || !a.people) return null;
    var t = String(text || '').trim(); if (!t || t.length > 700) return null;
    var low = t.toLowerCase();
    if (CANCEL_SCHED.test(low)) return { kind: 'cancelSched' };
    if (LIST_SCHED.test(low) && !/\b(?:send|tell|text|message to)\b/.test(low)) return { kind: 'listSched' };

    var explicit = SCHED_VERB.test(t), w = null;
    if (explicit || TIME_HINT.test(t)) w = C.parseWhen(t);
    var core = w ? w.rest : t;
    core = core.replace(/^\s*(?:(?:hey|hi|ok|okay|please|pls|can you|could you|would you|jarvis)[\s,]+)*/i, '');
    /* "schedule a message to X saying Y" / "remind X to Y" -> normal send grammar */
    core = core.replace(/^(?:schedule|queue)\s+(?:a\s+|an\s+|the\s+)?(?:message|text|msg|dm)?\s*(?:for\s+me\s+)?(?:to|for)\s+/i, 'send a message to ').replace(/^(?:schedule|queue)\s+(?:a\s+|an\s+)?(?:message|text|msg|dm)\s+/i, 'send a message to ');
    var rem = core.match(/^remind\s+(me|[^\s].*?)\s+(?:to|that|about)\s+(.+)$/i);
    var body = null, who = null;
    if (rem && !/^me$/i.test(rem[1])) { who = rem[1]; body = 'Reminder: ' + rem[2]; core = 'tell ' + who + ' ' + body; }
    var cmd = null;
    try { cmd = await a.people.parse(core); } catch (e) { cmd = null; }
    if (!cmd) return null;
    if (cmd.kind === 'send') return { kind: 'send', hits: cmd.hits, body: cmd.body, when: w && (explicit || w.atEnd || /^(?:at|tomorrow|tonight|in )/i.test(t)) ? w.date : null, explicit: explicit, whenAny: w ? w.date : null };
    if (cmd.kind === 'open') return { kind: 'open', hits: cmd.hits };
    if (cmd.kind === 'nomatch') return cmd;
    return null;
  }

  /* one request to the AI for phrasing the local grammar cannot read; the answer is checked against the real contact list */
  var VERBISH = /^(?:(?:hey|hi|ok|okay|please|pls|jarvis|can you|could you|would you|i want to|i need to|i'd like to|go ahead and)[\s,]+)*(?:send|tell|text|message|msg|dm|ping|remind|schedule|let|ask|write|drop|shoot|wish)\b/i;
  async function interpretAI(text) {
    var a = A(); if (!a || !a.people || !VERBISH.test(String(text).trim()) || typeof window.callAI !== 'function') return null;
    var list = []; try { list = await a.people.load(); } catch (e) {} if (!list.length) return null;
    var now = new Date(), off = -now.getTimezoneOffset(), pad = function (n) { return String(Math.abs(n)).padStart(2, '0'); };
    var tz = (off >= 0 ? '+' : '-') + pad(Math.floor(Math.abs(off) / 60)) + ':' + pad(Math.abs(off) % 60);
    var prompt = 'You turn a chat-app request into JSON. Reply with ONLY JSON, no markdown.\n' +
      'Schema: {"intent":"send"|"schedule"|"none","to":"<one contact name copied exactly from the list>","body":"<the message to deliver, written as the user would say it, first person>","when":"<local date-time YYYY-MM-DDTHH:mm, only for schedule>"}\n' +
      'Use "none" if the user is not asking to message a contact. The current local time is ' + now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + 'T' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + ' (UTC' + tz + ').\n' +
      'Contacts: ' + list.slice(0, 60).map(function (p) { return JSON.stringify(p.name); }).join(', ') + '\nRequest: """' + String(text).slice(0, 400).replace(/"""/g, '"') + '"""';
    var out; try { out = await window.callAI(prompt); } catch (e) { return null; }
    var s = String(out || '').replace(/```json|```/g, ''), i = s.indexOf('{'), j = s.lastIndexOf('}'); if (i < 0 || j <= i) return null;
    var o; try { o = JSON.parse(s.slice(i, j + 1)); } catch (e) { return null; }
    if (!o || (o.intent !== 'send' && o.intent !== 'schedule') || !o.to || !o.body) return null;
    var hits = a.people.match(list, String(o.to)); if (!hits.length) return null;
    var when = null; if (o.intent === 'schedule' && o.when) { var d = new Date(String(o.when)); if (!isNaN(d) && d > new Date()) when = d; }
    if (o.intent === 'schedule' && !when) return null;
    return { kind: 'send', hits: hits, body: String(o.body).slice(0, 2000), when: when, explicit: !!when, whenAny: when, viaAI: true };
  }

  async function convIdFor(person) {
    var U = window.VNUpgrade; if (!U || !U.getOrCreateDirectConversation) return null;
    return person.convId || await U.getOrCreateDirectConversation(person.id);
  }
  async function doSend(person, body) { var a = A(); return a.people.send(person, body); }
  async function doSchedule(person, body, date) {
    var c = sbc(), p = me(); if (!c || !p) return { ok: false, msg: 'I can’t schedule right now.' };
    if (!navigator.onLine) return { ok: false, msg: 'You’re offline. Scheduling needs a connection.' };
    var conv = await convIdFor(person); if (!conv) return { ok: false, msg: 'I couldn’t open that chat.' };
    var r = await c.from('scheduled_messages').insert({ user_id: p.id, conversation_id: conv, content: body, message_type: 'text', scheduled_at: date.toISOString() }).select().single();
    if (r.error || !r.data) return { ok: false, msg: 'I couldn’t schedule it. Check your connection and try again.' };
    return { ok: true, id: r.data.id };
  }
  async function cancelScheduled(id) {
    var c = sbc(), p = me(); if (!c || !p) return false;
    var r = await c.from('scheduled_messages').update({ cancelled: true }).eq('id', id).eq('user_id', p.id); return !r.error;
  }
  async function loadScheduled() {
    var U = window.VNUpgrade; if (!U || !U.loadScheduled) return [];
    var rows = await U.loadScheduled(); var items = [];
    try { items = typeof lastLoadedConversationItems !== 'undefined' ? lastLoadedConversationItems : []; } catch (e) {}
    return (rows || []).map(function (r) {
      var it = items.filter(function (x) { return x.conversation && x.conversation.id === r.conversation_id; })[0];
      var o = it && it.other; return { id: r.id, at: new Date(r.scheduled_at), body: r.content, to: o ? (o.display_name || o.username) : 'a chat' };
    });
  }

  /* ---- the card shown in the AI chat ---- */
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function buildActionCard(host, cmd) {
    var card = el('div', 'vn14-card'), done = false;
    var finish = function (msg, extra) { done = true; card.innerHTML = ''; card.className = 'vn14-card vn14-card-done'; card.append(document.createTextNode(msg + ' ')); if (extra) extra.forEach(function (x) { card.append(x); }); };
    var draw = function (p) {
      card.innerHTML = ''; card.className = 'vn14-card';
      var to = el('div', 'vn14-card-to', 'To: ' + p.name), q = el('div', 'vn14-card-msg', cmd.body), row = el('div', 'vn14-card-row');
      var cancel = el('button', 'vn14-card-no', 'Cancel'); cancel.type = 'button';
      cancel.onclick = function () { if (!done) finish('Cancelled. Nothing was sent.'); };
      row.append(cancel);
      var when = cmd.when || cmd.whenAny;
      if (when) {
        var sch = el('button', 'vn14-card-go', 'Schedule · ' + C.formatWhen(when)); sch.type = 'button';
        sch.onclick = async function () {
          if (done) return; done = true; sch.disabled = true; sch.textContent = 'Scheduling…';
          var r = await doSchedule(p, cmd.body, when);
          if (!r.ok) { finish(r.msg); return; }
          var un = el('button', 'vn14-card-undo', 'Cancel it'); un.type = 'button';
          un.onclick = async function () { un.disabled = true; var ok = await cancelScheduled(r.id); finish(ok ? 'Cancelled. It won’t be sent.' : 'I couldn’t cancel it.'); };
          finish('Scheduled for ' + p.name + ', ' + C.formatWhen(when) + '.', [un]);
        };
        if (cmd.explicit) { row.append(sch); var now = el('button', 'vn14-card-no', 'Send now'); now.type = 'button'; now.onclick = sendNow; row.append(now); }
        else { var now2 = el('button', 'vn14-card-no', 'Send now'); now2.type = 'button'; now2.onclick = sendNow; row.append(now2, sch); }
      } else { var go = el('button', 'vn14-card-go', 'Send'); go.type = 'button'; go.onclick = sendNow; row.append(go); }
      card.append(to, q, row);
      async function sendNow() {
        if (done) return; done = true; card.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
        var r = await doSend(p, cmd.body); if (!r.ok) { finish(r.msg); return; }
        var un = el('button', 'vn14-card-undo', 'Undo'); un.type = 'button';
        un.onclick = async function () { un.disabled = true; var ok = false; try { ok = typeof unsendMessage === 'function' ? await unsendMessage(r.message, { skipConfirm: true, quiet: true }) : false; } catch (e) {} finish(ok ? 'Unsent.' : 'I couldn’t unsend it.'); };
        setTimeout(function () { if (un.isConnected) un.remove(); }, 60000);
        finish('Sent to ' + p.name + '.', [un]);
      }
    };
    if (cmd.hits.length === 1) draw(cmd.hits[0]);
    else {
      card.append(el('div', 'vn14-card-to', 'Which one do you mean?'));
      var pick = el('div', 'vn14-card-row vn14-card-pick');
      cmd.hits.slice(0, 6).forEach(function (p) { var b = el('button', '', p.name + (p.names && p.names[1] ? ' (@' + p.names[1] + ')' : '')); b.type = 'button'; b.onclick = function () { draw(p); }; pick.append(b); });
      card.append(pick);
    }
    host.appendChild(card);
  }
  function buildScheduledCard(host, rows, canCancel) {
    var card = el('div', 'vn14-card');
    if (!rows.length) { card.textContent = 'You have no scheduled messages.'; host.appendChild(card); return; }
    rows.slice(0, 12).forEach(function (r) {
      var line = el('div', 'vn14-card-msg'); line.textContent = C.formatWhen(r.at) + ' · ' + r.to + ': ' + r.body;
      card.append(line);
      if (canCancel) { var b = el('button', 'vn14-card-no', 'Cancel'); b.type = 'button'; b.onclick = async function () { b.disabled = true; var ok = await cancelScheduled(r.id); line.style.textDecoration = ok ? 'line-through' : ''; b.textContent = ok ? 'Cancelled' : 'Failed'; }; card.append(b); }
    });
    host.appendChild(card);
  }

  /* wrap the AI composer: scheduling and AI-read requests are caught here; plain "tell Ravi X" is left to vn-v14's own handler */
  async function handleChatText(text) {
    var a = A(); if (!a || !a.post) return false;
    var want = SCHED_VERB.test(text) || TIME_HINT.test(text) || LIST_SCHED.test(text) || CANCEL_SCHED.test(text) || VERBISH.test(text);
    if (!want) return false;
    var cmd = await interpretLocal(text);
    if (cmd && cmd.kind === 'listSched' || cmd && cmd.kind === 'cancelSched') {
      var rows = await loadScheduled();
      return a.post(text, rows.length ? 'Your scheduled messages:' : 'You have no scheduled messages.', null, rows.length ? function (h) { buildScheduledCard(h, rows, cmd.kind === 'cancelSched' || true); } : null);
    }
    if (cmd && cmd.kind === 'send' && (cmd.when || cmd.whenAny)) return a.post(text, 'Here’s what I’ll do. Check it, then tap a button. Nothing goes out until you do.', null, function (h) { buildActionCard(h, cmd); });
    if (cmd && cmd.kind === 'nomatch') return false;       // vn-v14 explains it
    if (cmd) return false;                                  // plain send / open: vn-v14 handles it
    if (SCHED_VERB.test(text)) {
      var ai = await interpretAI(text);
      if (ai) return a.post(text, 'Here’s what I’ll do. Check it, then tap a button. Nothing goes out until you do.', null, function (h) { buildActionCard(h, ai); });
      return a.post(text, 'Who should I message, and when? Try: **“Schedule a message to Ravi saying happy birthday tomorrow at 9am”**.', null);
    }
    if (VERBISH.test(text)) {
      var ai2 = await interpretAI(text);
      if (ai2) return a.post(text, 'Here’s what I’ll do. Check it, then tap a button. Nothing goes out until you do.', null, function (h) { buildActionCard(h, ai2); });
    }
    return false;
  }
  function hookChat() {
    if (typeof window.sendAiMessage !== 'function') return false;
    if (window.sendAiMessage.__vnj) return true;
    var orig = window.sendAiMessage;
    var wrapped = async function () {
      try {
        var input = $('aiInput'), text = input ? input.value.trim() : '';
        var busy = typeof aiBusy !== 'undefined' && aiBusy, img = typeof aiPendingImage !== 'undefined' && aiPendingImage;
        if (text && !busy && !img) { var done = await handleChatText(text); if (done) return; }
      } catch (e) { console.warn('[Jarvis] chat hook', e); }
      return orig.apply(this, arguments);
    };
    wrapped.__vnj = true;
    /* keep vn-v14's marker so it does not wrap again */
    if (orig.__vn14) wrapped.__vn14 = true;
    window.sendAiMessage = wrapped; return true;
  }

  /* =========================================================
     3. LIVE TALK
  ========================================================= */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var live = null;   // session state while the overlay is open

  var voiceCache = {};
  function voicesReady(ms) {
    return new Promise(function (res) {
      try {
        var sy = window.speechSynthesis; if (!sy || (sy.getVoices() || []).length) return res();
        var done = false, f = function () { if (done) return; done = true; try { sy.removeEventListener('voiceschanged', f); } catch (_) {} res(); };
        sy.addEventListener('voiceschanged', f); setTimeout(f, ms || 800);
      } catch (_) { res(); }
    });
  }
  function pickVoice(lang) {
    var key = String(lang || 'en-US'); if (voiceCache[key]) return voiceCache[key];
    var v = pickVoiceRaw(lang); if (v) voiceCache[key] = v; return v;
  }
  function pickVoiceRaw(lang) {
    try {
      var vs = speechSynthesis.getVoices() || []; if (!vs.length) return null;
      var l = String(lang || 'en-US').toLowerCase(), base = l.split('-')[0];
      var rank = function (v) { var vl = v.lang.toLowerCase(), s = 0; if (vl === l) s += 4; else if (vl.split('-')[0] === base) s += 2; else return -1; if (/google|natural|neural|enhanced|premium/i.test(v.name)) s += 2; if (v.localService) s += 0.5; return s; };
      var best = null, bs = -1; vs.forEach(function (v) { var r = rank(v); if (r > bs) { bs = r; best = v; } }); return best;
    } catch (e) { return null; }
  }
  var tts = { q: [], busy: false, onIdle: null, cur: null };
  function ttsSay(text) {
    if (!text || !live || !live.speak || !window.speechSynthesis) return;
    var parts = String(text).match(/[^.!?\n]+[.!?]*\s*/g) || [String(text)], chunk = '';
    parts.forEach(function (p) { if ((chunk + p).length > 170 && chunk) { tts.q.push(chunk.trim()); chunk = p; } else chunk += p; });
    if (chunk.trim()) tts.q.push(chunk.trim());
    if (!tts.busy) ttsNext();
  }
  function ttsNext() {
    if (!live) { tts.busy = false; return; }
    var t = tts.q.shift();
    if (!t) { tts.busy = false; var cb = tts.onIdle; tts.onIdle = null; if (cb) cb(); return; }
    tts.busy = true; setState('speaking');
    var u = new SpeechSynthesisUtterance(t); u.lang = live.lang; var v = pickVoice(live.lang); if (v) u.voice = v; u.rate = 1.08; u.pitch = 1;
    var next = function () { if (tts.cur === u) { tts.cur = null; ttsNext(); } };
    u.onend = next; u.onerror = next; tts.cur = u;
    u.onboundary = function () { var orb = document.querySelector('#vnjLive .vnj-orb'); if (orb) { orb.classList.remove('vnj-pulse'); void orb.offsetWidth; orb.classList.add('vnj-pulse'); } };
    /* some engines never fire onend; do not let the session hang */
    var guard = setTimeout(function () { try { speechSynthesis.cancel(); } catch (_) {} next(); }, Math.min(20000, 2500 + t.length * 90));
    u.onend = function () { clearTimeout(guard); next(); }; u.onerror = function () { clearTimeout(guard); next(); };
    u.volume = 1;
    try { if (speechSynthesis.paused) speechSynthesis.resume(); speechSynthesis.speak(u); } catch (e) { clearTimeout(guard); next(); }
  }
  function ttsStop() { tts.q = []; tts.onIdle = null; tts.busy = false; tts.cur = null; try { speechSynthesis.cancel(); } catch (e) {} }
  function whenSpeechDone(cb) { if (!tts.busy && !tts.q.length) cb(); else tts.onIdle = cb; }

  function setState(s) {
    if (!live) return; live.state = s; var o = $('vnjLive'); if (!o) return;
    o.dataset.state = s; var lab = { listening: 'Listening…', thinking: 'Thinking…', speaking: 'Speaking', idle: 'Getting ready…', muted: 'Mic is off' }[s] || '';
    var st = o.querySelector('.vnj-live-state'); if (st) { st.textContent = lab; st.classList.remove('vnj-swap'); void st.offsetWidth; st.classList.add('vnj-swap'); }
    var hint = o.querySelector('.vnj-live-hint'); if (hint) hint.textContent = { listening: 'Say something, or ask me to do anything in the app', thinking: '', speaking: 'Tap the face to interrupt', muted: 'Tap the mic to turn it back on', idle: '' }[s] || '';
  }
  function caption(who, text, replace) {
    var o = $('vnjLive'); if (!o) return; var box = o.querySelector('.vnj-live-log'); if (!box) return;
    var last = box.lastElementChild;
    if (replace && last && last.dataset.who === who && last.dataset.open === '1') { last.querySelector('.t').textContent = text; }
    else { var d = el('div', 'vnj-line vnj-' + who); d.dataset.who = who; d.dataset.open = replace ? '1' : '0'; var t = el('span', 't', text); d.append(t); box.append(d); while (box.children.length > 8) box.firstElementChild.remove(); }
    box.scrollTop = box.scrollHeight;
  }
  function closeCaption() { var box = document.querySelector('#vnjLive .vnj-live-log'); if (box && box.lastElementChild) box.lastElementChild.dataset.open = '0'; }

  function startListening() {
    if (!live || live.muted || live.busy || !SR) return;
    if (live.rec) return;
    if (tts.busy) return;
    var rec = new SR(); live.rec = rec; rec.lang = live.lang; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    var finalText = '', gotFinal = false, t0 = Date.now(), started = false;
    var dog = setTimeout(function () { if (!started && live && live.rec === rec) { live.rec = null; try { rec.onend = null; rec.abort(); } catch (_) {} setTimeout(startListening, 300); } }, 5000);
    rec.onstart = function () { started = true; clearTimeout(dog); if (live && live.rec === rec) setState('listening'); };
    rec.onresult = function (e) {
      var interim = ''; for (var i = e.resultIndex; i < e.results.length; i++) { var r = e.results[i]; if (r.isFinal) { finalText += r[0].transcript; gotFinal = true; } else interim += r[0].transcript; }
      if (!gotFinal && interim) caption('me', interim, true);
      if (gotFinal) { caption('me', finalText.trim(), true); closeCaption(); }
    };
    rec.onerror = function (e) {
      var code = e && e.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') { fail('Allow the microphone to talk to Jarvis. You can still type below.'); }
      else if (code === 'audio-capture') fail('I can’t hear a microphone on this device. You can still type below.');
      else if (code === 'network') { live && (live.netErr = (live.netErr || 0) + 1); if (live && live.netErr > 3) fail('Voice recognition needs an internet connection.'); }
    };
    rec.onend = function () {
      clearTimeout(dog); if (!live) return; if (live.rec === rec) live.rec = null;
      var said = finalText.trim();
      if (said) { live.rapid = 0; handleUtterance(said); return; }
      live.rapid = Date.now() - t0 < 700 ? (live.rapid || 0) + 1 : 0;
      if (live.state === 'listening' && !live.muted && !live.busy) setTimeout(startListening, Math.min(2000, 120 + live.rapid * 250));
    };
    try { rec.start(); } catch (e) { clearTimeout(dog); live.rec = null; setTimeout(startListening, 400); }
  }
  function stopListening() { if (live && live.rec) { var r = live.rec; live.rec = null; try { r.onend = null; r.abort(); } catch (e) {} } }
  function paintMuteBtn() { var b = document.querySelector('#vnjLive .vnj-mute'); if (!b || !live) return; b.setAttribute('aria-pressed', String(!!live.muted)); var ic = b.querySelector('.vnj-dic'); if (ic) ic.innerHTML = ico(live.muted ? 'micOff' : 'mic'); var sm = b.querySelector('small'); if (sm) sm.textContent = live.muted ? 'Unmute' : 'Mute'; }
  function fail(msg) { if (!live) return; live.muted = true; stopListening(); setState('muted'); caption('jarvis', msg); paintMuteBtn(); }

  /* ----- one spoken turn ----- */
  function sayJ(text, opts) {
    opts = opts || {}; caption('jarvis', text); if (!live) return; ttsSay(C.plainForSpeech(text));
  }
  function resumeAfterSpeech() { if (!live) return; live.busy = false; whenSpeechDone(function () { if (!live) return; Promise.resolve(live.micP).then(function () { if (!live) return; setState(live.muted ? 'muted' : 'listening'); setTimeout(startListening, 150); }); }); }

  async function handleUtterance(text) {
    if (!live) return; live.busy = true; stopListening(); setState('thinking'); hideConfirm();
    try {
      if (C.wantsEnd(text) && !live.pending) { sayJ('Okay, bye ' + (nameOf() || '') + '!'); whenSpeechDone(function () { setTimeout(endLive, 250); }); return; }
      if (live.pending) { var done = await resolvePending(text); if (done) { resumeAfterSpeech(); return; } }
      var handled = await liveAction(text);
      if (handled) { resumeAfterSpeech(); return; }
      await liveAnswer(text);
    } catch (e) { console.warn('[Jarvis] turn failed', e); sayJ('Sorry, something went wrong. Try again.'); }
    resumeAfterSpeech();
  }

  function showConfirm(buttons) {
    var o = $('vnjLive'); if (!o) return; var row = o.querySelector('.vnj-confirm'); row.innerHTML = ''; row.hidden = false;
    buttons.forEach(function (b) { var x = el('button', 'vnj-cbtn' + (b.primary ? ' primary' : ''), b.label); x.type = 'button'; x.onclick = function () { b.run(); }; row.append(x); });
  }
  function hideConfirm() { var row = document.querySelector('#vnjLive .vnj-confirm'); if (row) { row.hidden = true; row.innerHTML = ''; } }

  /* pending = a question Jarvis asked and is waiting on (confirm a send, pick a contact) */
  async function resolvePending(text) {
    var p = live.pending; if (!p) return false;
    if (p.type === 'xconfirm') {
      var yx = C.yesNo(text); if (yx === 'no') { live.pending = null; hideConfirm(); sayJ('Okay, cancelled.'); return true; }
      if (yx === 'yes' || yx === 'now') { live.pending = null; hideConfirm(); var r2 = await p.res.confirm.yes(); sayJ(r2.say || 'Done.'); if (r2.closeLive) whenSpeechDone(function () { setTimeout(endLive, 300); }); return true; }
      live.pending = null; hideConfirm(); return false;
    }
    if (p.type === 'pick') {
      var a = A(), hits = a.people.match(p.hits, text); if (!hits.length) { var yn0 = C.yesNo(text); if (yn0 === 'no') { live.pending = null; sayJ('Okay, cancelled.'); return true; } sayJ('Which one? ' + p.hits.slice(0, 4).map(function (x) { return x.name; }).join(', ') + '.'); return true; }
      live.pending = null; return askConfirm(Object.assign({}, p.cmd, { hits: [hits[0]] }));
    }
    if (p.type === 'confirm') {
      var yn = C.yesNo(text);
      if (yn === 'no') { live.pending = null; hideConfirm(); sayJ('Okay, I didn’t send anything.'); return true; }
      if (yn === 'now') { live.pending = null; hideConfirm(); await runConfirmed(p.cmd, false); return true; }
      if (yn === 'yes') { live.pending = null; hideConfirm(); await runConfirmed(p.cmd, !!(p.cmd.when)); return true; }
      /* anything else: forget the question and treat it as a new request */
      live.pending = null; hideConfirm(); return false;
    }
    if (p.type === 'cancelList') {
      live.pending = null; var n = parseInt((text.match(/\d+/) || [])[0], 10) || ({ first: 1, one: 1, second: 2, two: 2, third: 3, three: 3 })[(text.toLowerCase().match(/first|second|third|one|two|three/) || [])[0]];
      if (C.yesNo(text) === 'no' || !n || !p.rows[n - 1]) { sayJ('Okay, I left them as they are.'); return true; }
      var ok = await cancelScheduled(p.rows[n - 1].id); sayJ(ok ? 'Cancelled message ' + n + '.' : 'I couldn’t cancel it.'); return true;
    }
    return false;
  }
  async function runConfirmed(cmd, schedule) {
    var p = cmd.hits[0];
    if (schedule && (cmd.when || cmd.whenAny)) { var w = cmd.when || cmd.whenAny; var r = await doSchedule(p, cmd.body, w); sayJ(r.ok ? 'Scheduled for ' + p.name + ' ' + C.formatWhen(w) + '.' : r.msg); return; }
    var s = await doSend(p, cmd.body); sayJ(s.ok ? 'Sent to ' + p.name + '.' : s.msg);
  }
  function askConfirm(cmd) {
    var p = cmd.hits[0], w = cmd.when || cmd.whenAny;
    live.pending = { type: 'confirm', cmd: cmd };
    var q = (cmd.when ? 'Schedule ' : 'Send ') + '“' + cmd.body + '” to ' + p.name + (cmd.when ? ' for ' + C.formatWhen(cmd.when) : '') + '? Say yes or no' + (!cmd.when && w ? ', or say schedule it' : '') + '.';
    sayJ(q);
    var btns = [];
    if (cmd.when) btns.push({ label: 'Schedule', primary: true, run: function () { resolveButton('yes'); } }, { label: 'Send now', run: function () { resolveButton('now'); } });
    else if (w) btns.push({ label: 'Send', primary: true, run: function () { resolveButton('now'); } }, { label: 'Schedule ' + C.formatWhen(w), run: function () { live.pending.cmd = Object.assign({}, cmd, { when: w }); resolveButton('yes'); } });
    else btns.push({ label: 'Send', primary: true, run: function () { resolveButton('yes'); } });
    btns.push({ label: 'Cancel', run: function () { resolveButton('no'); } });
    showConfirm(btns); return true;
  }
  async function resolveButton(kind) { if (!live || !live.pending) return; stopListening(); ttsStop(); live.busy = true; setState('thinking'); await resolvePending(kind === 'yes' ? 'yes' : kind === 'now' ? 'send now' : 'no'); resumeAfterSpeech(); }

  /* commands (everything that is not a free-form question) */
  async function liveAction(text) {
    var a = A(); if (!a) return false;
    if (window.VNJarvisX) {
      try {
        var xr = await window.VNJarvisX.runVoice(text);
        if (xr && xr.handled) {
          sayJ(xr.say || 'Done.');
          if (xr.confirm) { live.pending = { type: 'xconfirm', res: xr }; var xb = [{ label: 'Cancel', run: function () { resolveButton('no'); } }, { label: xr.confirm.label || 'Yes', primary: true, run: function () { resolveButton('yes'); } }]; try { showConfirm(xb); } catch (e) {} }
          else if (xr.closeLive) whenSpeechDone(function () { setTimeout(endLive, 300); });
          return true;
        }
      } catch (e) { console.warn('[VNJarvisX]', e); }
    }
    var cmd = null; try { cmd = await interpretLocal(text); } catch (e) { cmd = null; }
    if (!cmd) { try { var low = text.toLowerCase(); if (VERBISH.test(low)) cmd = await interpretAI(text); } catch (e) {} }
    if (cmd) {
      if (cmd.kind === 'send') {
        if (cmd.hits.length > 1) { live.pending = { type: 'pick', hits: cmd.hits, cmd: cmd }; sayJ('Which one: ' + cmd.hits.slice(0, 4).map(function (x) { return x.name; }).join(', ') + '?'); return true; }
        return askConfirm(cmd);
      }
      if (cmd.kind === 'open') { if (cmd.hits.length > 1) { sayJ('Which one: ' + cmd.hits.slice(0, 4).map(function (x) { return x.name; }).join(', ') + '?'); return true; } sayJ('Opening your chat with ' + cmd.hits[0].name + '.'); whenSpeechDone(function () { endLive(); a.people.open(cmd.hits[0]); }); return true; }
      if (cmd.kind === 'nomatch') { sayJ('I couldn’t find a contact called ' + cmd.name + '.'); return true; }
      if (cmd.kind === 'listSched' || cmd.kind === 'cancelSched') {
        var rows = await loadScheduled();
        if (!rows.length) { sayJ('You have no scheduled messages.'); return true; }
        var spoken = rows.slice(0, 5).map(function (r, i) { return (i + 1) + ': ' + r.to + ', ' + C.formatWhen(r.at); }).join('. ');
        sayJ('You have ' + rows.length + ' scheduled. ' + spoken + '.' + (cmd.kind === 'cancelSched' ? ' Which number should I cancel?' : ''));
        if (cmd.kind === 'cancelSched') live.pending = { type: 'cancelList', rows: rows };
        return true;
      }
    }
    if (/\b(?:what(?:'s| is) the (?:time|date)|what time is it|what day is it|today'?s date)\b/i.test(text)) { var d = new Date(); sayJ(/date|day/i.test(text) ? 'Today is ' + d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }) + '.' : 'It’s ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.'); return true; }
    /* settings-style commands that the app already understands (dark mode, text size, ...) */
    if (a.runText && /^(?:turn|switch|set|make|change|use|enable|disable|hide|show|mute|unmute|open|go|reduce|increase|decrease|play|skip|pause)\b/i.test(text.trim())) {
      var res = null; try { res = await a.runText(text); } catch (e) {} if (res && res.lines && res.lines.length) { sayJ(res.lines.join(' ')); return true; }
    }
    return false;
  }

  /* free-form question: streamed + spoken as sentences arrive */
  var LIVE_SYSTEM = function () { return 'You are ' + jname() + ', the voice assistant inside the VNmessenger chat app, talking with the user out loud. Reply in the same language as the user. Keep it short and natural: one to three spoken sentences unless they ask for more. No markdown, no lists, no emoji, no code. If you are not sure, say so briefly. You cannot send messages yourself in this reply; the app does that when the user says things like "tell Ravi I am late" or "message Mom good night tomorrow at 8". The app can also open screens, call contacts, pin, mute or archive chats, sort the chat list and change settings when the user asks, so never say you cannot do those things; just tell the user to ask for it plainly.'; };
  function livePrompt(q) {
    var h = (live.history || []).slice(-8).map(function (m) { return (m.r === 'u' ? 'User: ' : 'Jarvis: ') + m.t.slice(0, 400); }).join('\n');
    return LIVE_SYSTEM() + '\nUser name: ' + (nameOf() || 'unknown') + '. Now: ' + new Date().toLocaleString() + '.\n' + (h ? h + '\n' : '') + 'User: ' + q + '\nJarvis:';
  }
  async function liveAnswer(q) {
    live.history = live.history || []; live.history.push({ r: 'u', t: q });
    var ctl = new AbortController(); live.ctl = ctl; var spokenIdx = 0, full = '', first = true;
    var url = SUPABASE_URL + '/functions/v1/' + (typeof AI_EDGE_FUNCTION !== 'undefined' ? AI_EDGE_FUNCTION : 'vnstudy-ai');
    var timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 25000);
    try {
      var tok = (typeof aiAuthToken === 'function') ? await aiAuthToken() : SUPABASE_ANON_KEY;
      var res = await fetch(url, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + tok },
        body: JSON.stringify({ prompt: livePrompt(q), model: typeof AI_MODEL !== 'undefined' ? AI_MODEL : undefined, stream: true, fast: true, temperature: 0.6, uid: (me() && me().id) || 'anon' }) });
      if (!res.ok) throw new Error('http ' + res.status);
      window.__vnAiLast = { at: Date.now(), status: res.status };
      var type = res.headers.get('content-type') || '';
      var push = function (isFinal) {
        var s = C.sentences(full.slice(spokenIdx), isFinal); spokenIdx += s.consumed;
        s.chunks.forEach(function (c) { var t = C.plainForSpeech(c); if (t) ttsSay(t); });
        var shown = C.plainForSpeech(full); if (shown) caption('jarvis', shown, true);
      };
      if (!type.includes('text/event-stream') || !res.body) {
        var data = await res.json(); if (!data || !data.ok) throw new Error((data && data.code) || 'AI_FAILED'); full = String(data.text || ''); push(true);
      } else {
        var reader = res.body.getReader(), dec = new TextDecoder(), buf = '';
        for (;;) {
          var ch = await reader.read(); if (ch.done) break;
          buf += dec.decode(ch.value, { stream: true }); var i;
          while ((i = buf.indexOf('\n')) >= 0) {
            var line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line.indexOf('data:') !== 0) continue;
            var m; try { m = JSON.parse(line.slice(5)); } catch (e) { continue; }
            if (m.t) { full += m.t; if (first) { first = false; setState('speaking'); } push(false); }
            else if (m.error) { if (!full) throw new Error(m.error); }
          }
        }
        push(true);
      }
      if (!full.trim()) throw new Error('empty');
      live.history.push({ r: 'j', t: full.slice(0, 500) }); closeCaption();
    } catch (e) {
      if (ctl.signal.aborted && full) { /* interrupted: keep what was already said */ }
      else {
        var gw = '';
        /* v54: 1) the app's own non-streaming AI call (retries + model chain), 2) the optional backup gateway */
        try { if (typeof window.callAI === 'function' && navigator.onLine) gw = await window.callAI(livePrompt(q)); } catch (e2) { gw = ''; e = e2 || e; }
        try { if (!gw && window.VNGateway && VNGateway.enabled()) gw = await VNGateway.ask(livePrompt(q), ctl.signal); } catch (_) { gw = ''; }
        if (gw) { var gs = C.plainForSpeech(gw); caption('jarvis', gs, true); ttsSay(gs); live.history.push({ r: 'j', t: gw.slice(0, 500) }); closeCaption(); }
        else { var em = String(e && (e.code || e.message)); var rate = /RATE|429/.test(em), cfg = /NOT_CONFIGURED/.test(em);
          sayJ(!navigator.onLine ? 'You’re offline right now.' : rate ? 'I’m a bit busy right now. Try again in a moment.' : cfg ? 'The AI service is not switched on yet. The admin needs to add the AI key.' : 'I couldn’t get an answer just now. Please try again in a moment.'); }
      }
    } finally { clearTimeout(timer); live && (live.ctl = null); }
  }

  /* ----- overlay (v41: aurora background, reactive face, waveform, glass control dock) ----- */
  function themeVars() {
    try { var c = window.VNFace.get(), t = window.VNFace.THEMES[c.theme]; return '--c1:' + t[0] + ';--c2:' + t[1] + ';--c3:' + t[2]; } catch (e) { return '--c1:#4f8cff;--c2:#9b5cff;--c3:#ff6fb5'; }
  }
  function buildLive() {
    var o = document.createElement('div'); o.id = 'vnjLive'; o.className = 'vnj-live'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Talk live with ' + jname());
    o.dataset.state = 'idle'; o.setAttribute('style', themeVars());
    var bars = ''; for (var i = 0; i < 11; i++) bars += '<i style="--i:' + i + '"></i>';
    o.innerHTML = '<div class="vnj-bg" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div>' +
      '<div class="vnj-live-top"><button type="button" class="vnj-roundbtn vnj-live-x" aria-label="Minimise live talk">' + ico('down') + '</button>' +
      '<div class="vnj-live-title"><span class="vnj-live-dot"></span><b>' + esc(jname()) + '</b><span>Live</span></div>' +
      '<button type="button" class="vnj-roundbtn vnj-live-face" aria-label="Customise face">' + ico('face') + '</button></div>' +
      '<div class="vnj-stage"><button type="button" class="vnj-orb" aria-label="' + esc(jname()) + '. Tap to interrupt or start listening"><span class="vnj-halo"></span><span class="vnj-ring"></span><span class="vnj-ring r2"></span><span class="vnj-ring r3"></span>' + FACE_SVG('o') + '</button>' +
      '<div class="vnj-wave" aria-hidden="true">' + bars + '</div><div class="vnj-think" aria-hidden="true"><i></i><i></i><i></i></div></div>' +
      '<div class="vnj-live-state" aria-live="polite"></div><div class="vnj-live-hint"></div>' +
      '<div class="vnj-live-log" aria-live="polite"></div><div class="vnj-confirm" hidden></div>' +
      '<form class="vnj-live-type" autocomplete="off" hidden><input type="text" placeholder="Type to ' + esc(jname()) + '…" aria-label="Type to ' + esc(jname()) + '" maxlength="500"><button type="submit" class="vnj-send" aria-label="Send">' + ico('send') + '</button></form>' +
      '<div class="vnj-dock"><button type="button" class="vnj-dbtn vnj-mute" aria-pressed="false" aria-label="Mute microphone"><span class="vnj-dic">' + ico('mic') + '</span><small>Mute</small></button>' +
      '<button type="button" class="vnj-dbtn vnj-kbd" aria-pressed="false" aria-label="Type instead"><span class="vnj-dic">' + ico('kb') + '</span><small>Type</small></button>' +
      '<button type="button" class="vnj-dbtn vnj-spk" aria-pressed="false" aria-label="Speak replies aloud"><span class="vnj-dic">' + ico('spk') + '</span><small>Voice</small></button>' +
      '<button type="button" class="vnj-dbtn vnj-end" aria-label="End live talk"><span class="vnj-dic">' + ico('end') + '</span><small>End</small></button></div>';
    document.body.appendChild(o); return o;
  }
  async function startLive() {
    if (live) return; if (!appVisible()) return;
    var o = buildLive(); hideBubble(); syncFace();
    live = { lang: S.lang(), speak: S.speak(), muted: false, busy: false, state: 'idle', history: [], pending: null, rec: null, supported: !!SR };
    var closeIt = function () { endLive(); };
    o.querySelector('.vnj-live-x').onclick = closeIt; o.querySelector('.vnj-end').onclick = closeIt;
    o.querySelector('.vnj-live-face').onclick = function () { try { window.VNFace && window.VNFace.openEditor(); } catch (_) {} };
    o.querySelector('.vnj-orb').onclick = function () { if (!live) return; if (live.ctl) { try { live.ctl.abort(); } catch (e) {} } ttsStop(); live.busy = false; stopListening(); live.muted = false; paintMute(); setState('listening'); startListening(); };
    var mute = o.querySelector('.vnj-mute');
    var paintMute = paintMuteBtn;
    mute.onclick = function () { if (!live) return; live.muted = !live.muted; paintMute(); if (live.muted) { stopListening(); setState('muted'); } else { setState('listening'); startListening(); } };
    var spk = o.querySelector('.vnj-spk');
    function paintSpk() { spk.setAttribute('aria-pressed', String(!live.speak)); spk.querySelector('.vnj-dic').innerHTML = ico(live.speak ? 'spk' : 'spkOff'); spk.querySelector('small').textContent = live.speak ? 'Voice' : 'Silent'; }
    spk.onclick = function () { if (!live) return; live.speak = !live.speak; if (!live.speak) ttsStop(); paintSpk(); };
    paintSpk();
    var form = o.querySelector('.vnj-live-type'), kbd = o.querySelector('.vnj-kbd');
    kbd.onclick = function () { var show = form.hidden; form.hidden = !show; kbd.setAttribute('aria-pressed', String(show)); o.classList.toggle('vnj-typing', show); if (show) { var i = form.querySelector('input'); try { i.focus(); } catch (_) {} } };
    form.onsubmit = function (e) { e.preventDefault(); var inp = e.target.querySelector('input'), v = inp.value.trim(); if (!v || !live) return; inp.value = ''; ttsStop(); stopListening(); caption('me', v); handleUtterance(v); };
    document.addEventListener('keydown', liveKey, true);
    document.addEventListener('visibilitychange', liveVis);
    document.addEventListener('vnface-change', liveFace);
    /* v53: nothing here blocks the greeting any more. The microphone request still starts straight from
       the user's tap (Chrome's activation window), but its answer is awaited only before listening begins. */
    live.micP = (SR && navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
      ? navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then(function (st) { st.getTracks().forEach(function (t) { t.stop(); }); return true; }).catch(function (micError) {
          if (micError && (micError.name === 'NotAllowedError' || micError.name === 'PermissionDeniedError')) fail('Allow microphone access in Chrome site settings, then tap the mic to try again. You can still type below.');
          return false;
        })
      : Promise.resolve(true);
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { if (live) live.wake = w; else if (w) w.release().catch(function () {}); }).catch(function () {}); } catch (e) {}
    try { if (window.speechSynthesis) { speechSynthesis.onvoiceschanged = function () { voiceCache = {}; try { speechSynthesis.getVoices(); } catch (_) {} }; } } catch (e) {}
    /* Warm the AI function without blocking the first voice turn. */
    try { fetch(SUPABASE_URL + '/functions/v1/vnstudy-ai', { headers: { apikey: SUPABASE_ANON_KEY }, cache: 'no-store' }).catch(function () {}); } catch (e) {}
    var nm = nameOf(), hello = SR ? ('Hi' + (nm ? ' ' + nm : '') + '. I’m listening.') : ('Hi' + (nm ? ' ' + nm : '') + '. Voice listening isn’t supported in this browser, but you can type to me and I’ll answer out loud.');
    if (!SR) { live.muted = true; paintMute(); kbd.click(); }
    caption('jarvis', hello); live.busy = true; setState(SR ? 'idle' : 'muted');
    voicesReady(800).then(function () { if (!live) return; ttsSay(hello); resumeAfterSpeech(); });
  }
  function liveFace() { var o = $('vnjLive'); if (!o) return; o.setAttribute('style', themeVars()); var t = o.querySelector('.vnj-live-title b'); if (t) t.textContent = jname(); }
  function liveKey(e) { if (e.key === 'Escape' && live) { e.preventDefault(); endLive(); } }
  function liveVis() { if (!live) return; if (document.hidden) { stopListening(); ttsStop(); } else if (!live.muted && !live.busy) { setState('listening'); startListening(); } }
  function endLive() {
    if (!live) return; var l = live; live = null;
    try { l.ctl && l.ctl.abort(); } catch (e) {} try { l.rec && (l.rec.onend = null, l.rec.abort()); } catch (e) {} ttsStop();
    try { l.wake && l.wake.release(); } catch (e) {}
    document.removeEventListener('keydown', liveKey, true); document.removeEventListener('visibilitychange', liveVis); document.removeEventListener('vnface-change', liveFace);
    var o = $('vnjLive'); if (o) { o.classList.add('out'); setTimeout(function () { o.remove(); syncFace(); }, 180); }
  }

  /* =========================================================
     entry points: AI page "Live" button, boot
  ========================================================= */
  function addLiveButton() {
    var host = document.querySelector('#aiPage .ai-header-actions'); if (!host || $('vnjLiveBtn')) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'vnjLiveBtn'; b.className = 'icon-btn vnj-live-btn'; b.title = 'Talk live with ' + jname(); b.setAttribute('aria-label', 'Talk live with ' + jname());
    b.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="10" x2="4" y2="14"/><line x1="8" y1="6" x2="8" y2="18"/><line x1="12" y1="3" x2="12" y2="21"/><line x1="16" y1="7" x2="16" y2="17"/><line x1="20" y1="10" x2="20" y2="14"/></svg>';
    b.onclick = startLive; host.insertBefore(b, host.firstChild);
    var chips = $('vnAiChips');
    if (chips && !chips.querySelector('[data-vnj]')) { var c = document.createElement('button'); c.type = 'button'; c.dataset.vnj = '1'; c.dataset.fill = 'Tell '; c.textContent = 'Send'; chips.insertBefore(c, chips.firstChild); var s = document.createElement('button'); s.type = 'button'; s.dataset.vnj = '1'; s.dataset.fill = 'Schedule a message to '; s.textContent = 'Schedule'; chips.insertBefore(s, c.nextSibling); }
  }

  function boot() {
    buildFace(); addLiveButton(); hookChat();
    document.addEventListener('vnj:settings', function () { syncFace(); if (!S.greet()) hideBubble(); });
    setInterval(function () { if (!document.hidden) syncFace(); }, 900);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { syncFace(); } });
    scheduleGreets();
    var t0 = 0; var h = setInterval(function () { if (hookChat() || ++t0 > 20) clearInterval(h); }, 500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();

  window.VNJarvis = {
    version: '40.1', startLive: startLive, endLive: endLive, open: openJarvis, greet: function () { greetNow(true); },
    _test: { interpret: interpretLocal, interpretAI: interpretAI, schedule: doSchedule, handleChatText: handleChatText, isLive: function () { return !!live; }, say: function (t) { return handleUtterance(t); }, S: S }
  };
})();
