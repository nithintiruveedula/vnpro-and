/* =========================================================
   VNmessenger v14 — the AI tab can DO things in the app

   Type "turn on dark mode", "hide my last seen", "text size 120%",
   "add this link to the playlist https://…", "open privacy settings"…
   in the AI tab and it happens, then the AI says what it did
   (with an Undo button).

   How it decides (cheapest first, nothing new on the server):
     1. A built-in matcher understands the common phrases on the
        device — no network, no AI quota used.
     2. If the message clearly sounds like an app command but the
        matcher did not recognise it, ONE short request asks the same
        AI function to pick from the list of allowed actions below.
        Whatever it answers is checked against that list, so it can
        never do anything that is not registered here.
     3. Everything else goes to the normal AI chat, untouched.

   Privacy-affecting changes (last seen, read receipts…) ask for a
   confirmation first. Nothing destructive is registered (no deleting
   chats, no logging out, no clearing data).
========================================================= */
(function () {
  'use strict';
  if (window.VNActions) return;

  var $ = function (id) { return document.getElementById(id); };
  var X = function () { return window.VNX || null; };
  var TG = function () { return (window.VNTogether && window.VNTogether.settings) || null; };
  var lsGet = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };

  /* ---------------------------------------------------------
     registry
  --------------------------------------------------------- */
  var ACTIONS = [];
  function add(o) { ACTIONS.push(o); return o; }
  var byId = function (id) { for (var i = 0; i < ACTIONS.length; i++) if (ACTIONS[i].id === id) return ACTIONS[i]; return null; };
  var usable = function (a) { try { return !a.avail || !!a.avail(); } catch (e) { return false; } };

  var VIS = [['everyone', 'Everyone'], ['contacts', 'My contacts'], ['nobody', 'Nobody']];
  var VIS_ALIAS = {
    nobody: ['nobody', 'no one', 'noone', 'hide', 'hidden', 'private', 'off', 'disable', 'stop showing'],
    everyone: ['everyone', 'everybody', 'public', 'all', 'show', 'on', 'enable'],
    contacts: ['contacts', 'my contacts', 'contact', 'friends only']
  };
  var PRIV_NOTE = function () { return 'This is saved to your account and changes what other people can see.'; };

  /* ---- privacy helpers (saved to the account) ---- */
  async function privGet(key) {
    var pr = window.__vnPriv;
    if (pr) { try { await pr.load(); } catch (e) {} return pr.get(key); }
    if (window.VNUpgrade && window.VNUpgrade.loadPrivacy) { var o = await window.VNUpgrade.loadPrivacy(); return o ? o[key] : undefined; }
    return undefined;
  }
  async function privSet(key, v) {
    var pr = window.__vnPriv;
    if (pr) return pr.set(key, v);
    if (window.VNUpgrade && window.VNUpgrade.savePrivacy) { await window.VNUpgrade.savePrivacy((function () { var o = {}; o[key] = v; return o; })()); return true; }
    return false;
  }
  var privAvail = function () { return !!(window.__vnPriv || (window.VNUpgrade && window.VNUpgrade.savePrivacy)); };

  /* ---- look and feel ---- */
  add({
    id: 'theme', type: 'choice', title: 'Theme', hint: 'light, dark or follow the phone',
    options: [['dark', 'Dark'], ['light', 'Light'], ['system', 'System']],
    alias: { dark: ['dark', 'night'], light: ['light', 'day', 'bright'], system: ['system', 'auto', 'automatic', 'device'] },
    kw: ['theme', 'dark mode', 'light mode', 'night mode', 'day mode', 'dark theme', 'light theme', 'dark', 'light mode on'],
    avail: function () { return typeof window.setThemePreference === 'function'; },
    get: function () { return lsGet('vnm-theme') || 'dark'; },
    set: function (v) { window.setThemePreference(v); return true; },
    resolve: function (n, pol) {
      var sys = / (system|auto|automatic|device) /.test(n), d = / (dark|night) /.test(n), l = / (light|day|bright) /.test(n);
      if (sys) return 'system';
      if (d && !l) return pol === false ? 'light' : 'dark';
      if (l && !d) return pol === false ? 'dark' : 'light';
      return undefined;
    }
  });

  var PALETTES = ['default', 'ocean', 'indigo', 'matcha', 'sakura', 'amoled', 'glass', 'insta', 'sunset', 'violet', 'aurora', 'graphite', 'ruby', 'forest', 'coral', 'gold', 'mocha', 'mint', 'lavender', 'sky', 'berry', 'lime', 'midnight', 'nord', 'dracula', 'cyber', 'sepia'];
  add({
    id: 'palette', type: 'choice', title: 'Accent colour', hint: 'app accent colour',
    options: PALETTES.map(function (p) { return [p, p === 'amoled' ? 'AMOLED' : p.charAt(0).toUpperCase() + p.slice(1)]; }),
    alias: { ocean: ['blue'], sakura: ['pink'], matcha: ['green'], amoled: ['black', 'pure black'], ruby: ['red'], sunset: ['orange'], gold: ['yellow'], mocha: ['brown'], violet: ['purple'], mint: ['teal'], default: ['original', 'standard'] },
    optKw: true,
    kw: ['accent', 'accent colour', 'accent color', 'colour theme', 'color theme', 'palette', 'colour', 'color'],
    avail: function () { return !!X(); },
    get: function () { return X().get('palette'); },
    set: function (v) { X().set('palette', v); return true; }
  });

  add({
    id: 'textSize', type: 'number', title: 'Message text size', hint: 'between 85% and 200% (1 = 100%)',
    min: 0.85, max: 2, step: 0.05, def: 1, delta: 0.1, pct: true,
    fmt: function (v) { return Math.round(v * 100) + '%'; },
    kw: ['text size', 'font size', 'message size', 'bigger text', 'larger text', 'smaller text', 'text bigger', 'text smaller', 'zoom'],
    avail: function () { return !!X(); },
    get: function () { return X().get('fontScale'); },
    set: function (v) { X().set('fontScale', v); return true; }
  });

  add({
    id: 'density', type: 'choice', title: 'Message spacing', hint: 'compact, comfortable or spacious',
    options: [['compact', 'Compact'], ['comfortable', 'Comfortable'], ['spacious', 'Spacious']],
    alias: { compact: ['tight', 'dense'], spacious: ['roomy', 'wide', 'loose'] }, optKw: true,
    kw: ['spacing', 'density', 'message spacing'],
    avail: function () { return !!X(); },
    get: function () { return X().get('density'); },
    set: function (v) { X().set('density', v); return true; }
  });

  add({
    id: 'reduceMotion', type: 'toggle', title: 'Reduce motion', hint: 'true = fewer animations',
    kw: ['reduce motion', 'reduced motion', 'less motion', 'animations', 'animation', 'motion'],
    avail: function () { return !!X(); },
    get: function () { return !!X().motionReduced(); },
    set: function (v) { X().set('reducedMotion', !!v); return true; },
    resolve: function (n, pol) { if (/ animations? /.test(n)) return pol === false ? true : pol === true ? false : undefined; return pol; }
  });

  var MOOD_ALIAS = { off: ['off', 'none', 'no mood', 'normal', 'plain'], auto: ['auto', 'automatic', 'time of day'], rain: ['rain', 'rainy'], snow: ['winter', 'snow', 'snowy'], night: ['night sky', 'stars', 'starry'], romance: ['romantic', 'love'], energy: ['energetic', 'energy'] };
  add({
    id: 'mood', type: 'choice', title: 'Mood & ambience', hint: 'animated background mood',
    options: function () {
      var m = (window.VN12 && window.VN12.moods) ? window.VN12.moods() : [];
      return [['off', 'Off'], ['auto', 'Auto']].concat(m.map(function (x) { return [x.k, x.n]; }));
    },
    alias: MOOD_ALIAS, optKw: true,
    kw: ['mood', 'ambience', 'ambient', 'atmosphere', 'background mood'],
    avail: function () { return !!(window.VN12 && window.VN12.setMood); },
    get: function () { return window.VN12.getMood(); },
    set: function (v) { window.VN12.setMood(v); return true; }
  });

  add({
    id: 'font', type: 'choice', title: 'Font', hint: 'app typeface',
    options: function () { return (window.VN12 && window.VN12.fonts) ? window.VN12.fonts().map(function (f) { return [f.k, f.n.replace(/\s*\(.*\)/, '')]; }) : []; },
    alias: { system: ['default', 'normal', 'system'] }, optKw: true,
    kw: ['font', 'typeface', 'font style', 'handwriting font'],
    avail: function () { return !!(window.VN12 && window.VN12.setFont); },
    get: function () { return window.VN12.getFont(); },
    set: function (v) { window.VN12.setFont(v); return true; }
  });

  /* ---- chats & device ---- */
  function devToggle(id, title, key, kw, extra) {
    add(Object.assign({
      id: id, type: 'toggle', title: title, kw: kw,
      avail: function () { return !!X(); },
      get: function () { return !!X().get(key); },
      set: function (v) { X().set(key, !!v); return true; }
    }, extra || {}));
  }
  devToggle('haptics', 'Haptic feedback', 'haptics', ['haptic feedback', 'haptics', 'haptic', 'vibration', 'vibrate']);
  devToggle('linkConfirm', 'Confirm before opening links', 'linkConfirm', ['confirm before opening links', 'link warning', 'link confirmation', 'confirm links', 'link safety']);
  devToggle('blurMedia', 'Blur photos and videos', 'blurMedia', ['blur photos', 'blur media', 'blur images', 'blur videos', 'blur pictures', 'blur']);
  devToggle('counter', 'Character counter', 'counter', ['character counter', 'char counter', 'character count', 'counter']);
  devToggle('richText', 'Smart text', 'richText', ['smart text', 'rich text', 'link detection']);
  add({
    id: 'wake', type: 'toggle', title: 'Keep screen awake', kw: ['keep screen awake', 'screen awake', 'stay awake', 'keep awake', 'wake lock', 'screen on'],
    avail: function () { return !!(X() && X().wakeSupported()); },
    get: function () { return !!X().get('wake'); },
    set: async function (v) { var r = await X().setWake(!!v); return r !== false; }
  });
  add({
    id: 'lockNow', type: 'run', title: 'Lock the app', hint: 'lock VNmessenger right now (only if a PIN is set)',
    kw: ['lock the app', 'lock app', 'lock now', 'lock vnmessenger', 'lock it'],
    avail: function () { return !!X(); },
    run: function () {
      if (!X().lock.enabled()) return { ok: false, msg: 'App lock isn’t turned on yet. Set a PIN in **Settings → Privacy** first.' };
      X().lock.show(); return { ok: true, msg: 'Locked.' };
    }
  });

  /* ---- privacy (saved to the account; asks first) ---- */
  function privToggle(id, title, key, kw) {
    add({
      id: id, type: 'toggle', title: title, kw: kw, confirm: PRIV_NOTE, avail: privAvail,
      get: async function () { return (await privGet(key)) !== false; },
      set: async function (v) { return (await privSet(key, !!v)) !== false; }
    });
  }
  privToggle('readReceipts', 'Read receipts', 'read_receipts', ['read receipts', 'read receipt', 'blue ticks', 'seen status', 'seen receipts']);
  privToggle('typingIndicator', 'Typing indicator', 'typing_indicator', ['typing indicator', 'typing status', 'typing']);
  privToggle('notifPreview', 'Message preview in notifications', 'notification_preview', ['message preview', 'notification preview', 'notification previews', 'preview in notifications', 'message previews']);
  function privChoice(id, title, key, kw) {
    add({
      id: id, type: 'choice', title: title, hint: 'who can see it', options: VIS, alias: VIS_ALIAS, kw: kw, confirm: PRIV_NOTE, avail: privAvail,
      get: async function () { return (await privGet(key)) || 'everyone'; },
      set: async function (v) { return (await privSet(key, v)) !== false; }
    });
  }
  privChoice('lastSeen', 'Last seen', 'last_seen_visibility', ['last seen']);
  privChoice('onlineStatus', 'Online status', 'online_visibility', ['online status', 'online indicator', 'green dot', 'appear online']);
  privChoice('profileVisibility', 'Profile photo and bio', 'profile_visibility', ['profile photo', 'profile picture', 'profile visibility', 'avatar visibility', 'bio visibility']);

  /* ---- Together settings ---- */
  function tgToggle(id, title, key, kw) {
    add({
      id: id, type: 'toggle', title: title, kw: kw, avail: function () { return !!TG(); },
      get: function () { return !!TG().get(key); },
      set: function (v) { TG().set(key, !!v); return true; }
    });
  }
  tgToggle('tgAutoNext', 'Keep playing what’s next', 'autoNext', ['autoplay', 'auto play', 'keep playing', 'related videos', 'autoplay next', 'auto next', 'play next automatically']);
  tgToggle('tgGuests', 'Let everyone control playback', 'guestsControl', ['let everyone control', 'everyone control', 'guests control', 'everyone can control', 'guest control']);
  tgToggle('tgRequests', 'Together request pop-ups', 'showRequests', ['request pop-ups', 'request popups', 'invite popups', 'together requests', 'together invites']);
  tgToggle('tgSound', 'Together request sound', 'requestSound', ['request sound', 'invite sound', 'together sound']);
  tgToggle('tgFloat', 'Floating chat messages', 'floatingChat', ['floating chat', 'floating messages']);
  tgToggle('tgPointer', 'Allow viewers to point', 'allowPointer', ['laser pointer', 'allow pointer', 'viewers to point']);
  tgToggle('tgShareAudio', 'Share system audio', 'shareAudio', ['share system audio', 'share audio']);
  add({
    id: 'tgVolume', type: 'number', title: 'Together default volume', hint: 'whole number 0-300 (above 100 = direct audio only)',
    min: 0, max: 300, step: 5, def: 100, delta: 10, pct: false, fmt: function (v) { return Math.round(v) + '%'; },
    kw: ['together volume', 'default volume', 'listen volume', 'watch volume'],
    avail: function () { return !!TG(); },
    get: function () { return TG().get('volume'); },
    set: function (v) { TG().set('volume', v); return true; }
  });

  tgToggle('tgBoost', 'Extra loud (direct audio links)', 'boost', ['extra loud', 'volume boost', 'boost volume', 'loud mode', 'louder audio']);

  /* ---- Notifications (checkbox in Settings → Notifications) ---- */
  function domToggle(id, title, elId, kw) {
    add({
      id: id, type: 'toggle', title: title, kw: kw,
      avail: function () { return !!$(elId); },
      get: function () { return !!$(elId).checked; },
      set: function (v) { var c = $(elId); c.checked = !!v; c.dispatchEvent(new Event('change', { bubbles: true })); return true; }
    });
  }
  domToggle('soundFx', 'Sound effects', 'soundEffectsToggle', ['sound effects', 'sound effect', 'app sounds', 'sounds']);
  domToggle('muteOpen', 'Mute notifications while the app is open', 'muteWhileOpenToggle', ['mute notifications while open', 'mute while open', 'mute while the app is open', 'quiet while open']);


  /* ---- Together: live controls (only while a session is open) ---- */
  var tgLive = function () { return !!(window.VNTogether && window.VNTogether.active && window.VNTogether.active()); };
  function tgRun(id, title, kw, fn, done) {
    add({
      id: id, type: 'run', title: title, kw: kw, live: true, avail: tgLive,
      run: function () {
        if (!window.VNTogether.canControl()) return { ok: false, msg: 'Only the host (or everyone, if the host allows it) can do that.' };
        fn(); return { ok: true, msg: done };
      }
    });
  }
  tgRun('tgNext', 'Next track', ['skip', 'next song', 'next track', 'next video', 'skip this', 'play next song', 'skip song'], function () { window.VNTogether.next(); }, 'Skipped to the next one.');
  tgRun('tgPrev', 'Previous track', ['previous song', 'previous track', 'previous video', 'last song', 'play previous', 'go back a song'], function () { window.VNTogether.prev(); }, 'Went back.');
  tgRun('tgToggle', 'Pause or resume', ['pause', 'resume', 'unpause', 'pause the music', 'pause the video', 'pause music'], function () { window.VNTogether.toggle(); }, 'Done — toggled play/pause.');
  add({
    id: 'tgList', type: 'run', title: 'Open the Together playlist', hint: 'opens the + sheet to add links or change the list',
    kw: ['playlist', 'queue', 'change the list', 'change the playlist', 'add a link', 'add link', 'add song', 'add a song', 'add video', 'open the queue'],
    run: function () {
      if (!tgLive()) return { ok: false, msg: 'No Together session is open. Start **Listen together** or **Watch together** from People → Together, then ask again.' };
      document.dispatchEvent(new CustomEvent('vn14:close-ai'));
      return { ok: window.VNTogether.openList(), msg: 'Opened the playlist — paste a link or tap a suggestion.' };
    }
  });

  /* ---- navigation ---- */
  var NAV = [
    ['chats', 'Chats', ['chats', 'chat', 'messages', 'inbox']],
    ['people', 'People', ['people', 'contacts', 'friends']],
    ['together', 'VNHub', ['together', 'vnhub', 'hub', 'listen together', 'watch together']],
    ['ai', 'AI', ['ai', 'vn ai', 'assistant']],
    ['settings', 'Settings', ['settings', 'profile']],
    ['privacy', 'Privacy settings', ['privacy']],
    ['notifications', 'Notification settings', ['notifications', 'notification']],
    ['appearance', 'Appearance settings', ['appearance', 'themes']],
    ['accessibility', 'Accessibility settings', ['accessibility']],
    ['storage', 'Storage and data', ['storage', 'storage and data', 'data usage']],
    ['account', 'Account settings', ['account']],
    ['shortcuts', 'Keyboard shortcuts', ['shortcuts', 'keyboard shortcuts']],
    ['features', 'Features', ['features']],
    ['about', 'About', ['about', 'whats new', 'what is new']],
    ['togetherSettings', 'Together settings', ['together settings']],
    ['chatsSettings', 'Chat settings', ['chat settings', 'chats settings']]
  ];
  function goTab(tab) { var b = document.querySelector('.nav-item[data-tab="' + tab + '"]'); if (b) { b.click(); return true; } return false; }
  add({
    id: 'open', type: 'nav', title: 'Open a screen', hint: 'value is one of: ' + NAV.map(function (n) { return n[0]; }).join(', '),
    options: NAV.map(function (n) { return [n[0], n[1]]; }), alias: NAV.reduce(function (o, n) { o[n[0]] = n[2]; return o; }, {}),
    run: function (v) {
      var ok = true;
      if (v === 'chats') ok = goTab('chatsPage');
      else if (v === 'people') ok = goTab('peoplePage');
      else if (v === 'ai') ok = goTab('aiPage');
      else if (v === 'settings') ok = goTab('profilePage');
      else if (v === 'togetherSettings' || v === 'chatsSettings') ok = !!(window.VNSettings && window.VNSettings.open) && (window.VNSettings.open(v.replace('Settings', '')), true);
      else if (v === 'together') { ok = goTab('peoplePage'); var seg = document.querySelector('.vn-seg[data-pane="peoplePaneCalls"]'); if (seg) setTimeout(function () { seg.click(); }, 60); }
      else if (window.VNSettings && window.VNSettings.open) window.VNSettings.open(v);
      else ok = false;
      var n = NAV.filter(function (x) { return x[0] === v; })[0];
      return { ok: ok, msg: ok ? 'Opened **' + (n ? n[1] : v) + '**.' : 'I couldn’t open that screen here.' };
    }
  });

  /* ---------------------------------------------------------
     text understanding
  --------------------------------------------------------- */
  function norm(t) {
    return ' ' + String(t || '').toLowerCase().replace(/https?:\/\/\S+/g, ' URL ').replace(/[’'`]/g, '').replace(/[^a-z0-9%+.\-\s/]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  }
  var POLITE = /^\s*(hey|hi|hello|ok|okay|so|and|then|also|now|vn ai|vn|assistant)\s+|^\s*(please|pls|kindly)\s+|^\s*(can|could|would|will) (you|u)\s+|^\s*(i|id|i want you to|i need you to|i want to|i need to|i would like to|id like to|i wanna|lets|let us|let s|go ahead and)\s+/;
  function strip(n) { var t = n.trim(), prev; do { prev = t; t = t.replace(POLITE, ''); } while (t !== prev); return ' ' + t.replace(/\s+(please|pls|thanks|thank you|now)\s*$/, '') + ' '; }
  var QUESTION = /^ (what|whats|why|how|when|where|who|whos|which|is|are|was|were|does|did|should|explain|tell me|describe|define|can i|could i|may i|are there|do you|do i|do we|do they) /;
  var isQuestion = function (t) { return QUESTION.test(t) && !/^ do (not|nt) /.test(t); };
  /* creative / general requests are never app commands, even if they mention "dark" or "light" */
  var NONCMD = /^ (write|draw|create|generate|explain|summari[sz]e|translate|tell|list|describe|compose|draft|solve|calculate|find|search|recommend|suggest|give me|help me|show me how|teach|read|rewrite|fix|check|review|plan|brainstorm) /;
  var VERBS = ' turn switch set change make enable disable use apply increase decrease raise lower reduce bump show hide stop start open go take play add queue skip pause resume mute unmute lock toggle select pick choose put keep let allow block dont do never activate deactivate give visit launch flip remove ';
  var verbStart = function (t) { var w = t.trim().split(' ')[0]; return VERBS.indexOf(' ' + w + ' ') >= 0; };
  var words = function (t) { return t.trim().split(/\s+/).length; };

  var ON_RX = / (unmute|enable|enabled|activate|allow|allowed|show|start|keep|let|always|use|on) /;
  var OFF_RX = / (off|disable|disabled|deactivate|stop|hide|dont|never|block|mute|without|remove|no more|do not) /;
  function polarity(n) {
    if (/ unmute /.test(n)) return true;
    if (OFF_RX.test(n)) return false;
    if (ON_RX.test(n)) return true;
    return null;
  }
  var hasToggleVerb = function (n) { return / (toggle|flip|switch|change) /.test(n); };

  function kwList(a) {
    var list = (a.kw || []).slice();
    if (a.optKw) {
      var opts = typeof a.options === 'function' ? a.options() : (a.options || []);
      opts.forEach(function (o) {
        list.push(String(o[1]).toLowerCase()); list.push(String(o[0]).toLowerCase());
        ((a.alias || {})[o[0]] || []).forEach(function (w) { list.push(w); });
      });
    }
    return list;
  }
  function findAction(n) {
    var best = null, bestLen = 0, i, j;
    for (i = 0; i < ACTIONS.length; i++) {
      var a = ACTIONS[i]; if (a.type === 'nav' || !usable(a)) continue;
      var l = kwList(a);
      for (j = 0; j < l.length; j++) {
        var k = l[j]; if (!k) continue;
        if (n.indexOf(' ' + k + ' ') >= 0 && k.length > bestLen) { best = a; bestLen = k.length; }
      }
    }
    return best;
  }
  function optionsOf(a) { return typeof a.options === 'function' ? a.options() : (a.options || []); }
  function findOption(a, n) {
    var best = null, bestLen = 0;
    optionsOf(a).forEach(function (o) {
      var c = [String(o[1]).toLowerCase(), String(o[0]).toLowerCase()].concat((a.alias || {})[o[0]] || []);
      c.forEach(function (w) { if (w && n.indexOf(' ' + w + ' ') >= 0 && w.length > bestLen) { best = o[0]; bestLen = w.length; } });
    });
    return best;
  }
  function parseNumber(a, n, cur) {
    var m = n.match(/(\d{1,3}(?:\.\d+)?)\s*(%|percent)/);
    if (m) { var v = parseFloat(m[1]); return a.pct ? v / 100 : v; }
    m = n.match(/ (\d{1,3}(?:\.\d+)?) /);
    if (m) { var x = parseFloat(m[1]); if (a.pct && x > 3) x = x / 100; return x; }
    if (/ (biggest|largest|max|maximum|huge|full|loudest) /.test(n)) return a.max;
    if (/ (smallest|min|minimum|tiny|quietest) /.test(n)) return a.min;
    if (/ (default|normal|reset|standard|regular) /.test(n)) return a.def;
    if (/ (bigger|larger|increase|more|up|higher|raise|louder|bump|boost) /.test(n)) return (cur == null ? a.def : cur) + a.delta;
    if (/ (smaller|decrease|less|down|lower|reduce|quieter|softer|shrink) /.test(n)) return (cur == null ? a.def : cur) - a.delta;
    return null;
  }

  /* One clause -> {action, value} | {ask} | null */
  async function matchClause(raw, ctx) {
    var n = strip(norm(raw));
    if (words(n) < 1) return null;
    if (isQuestion(n) || NONCMD.test(n)) return null;
    var URLm = String(raw).match(/https?:\/\/\S+/);

    /* Together: a link + "add / queue / play" */
    if (URLm && /( add | queue | play | put | playlist | together )/.test(n)) {
      var now = / (now|right away|immediately) /.test(n) && !/ (next|later|queue) /.test(n);
      return { link: URLm[0].replace(/[),.;]+$/, ''), now: now };
    }

    /* navigation */
    var nm = n.match(/^ (open|go to|goto|take me to|show me|show|switch to|visit|launch|bring up) (the |my |me )?(.+?)( tab| page| screen| settings| section| menu)? $/);
    if (nm && words(n) <= 7) {
      var target = ' ' + nm[3].trim() + ' ';
      var navA = byId('open'), got = null, gl = 0, hits = [];
      var wantsSettings = / settings? /.test(' ' + n.replace(/ (page|tab|screen|section|menu) /g, ' ') + ' ');
      NAV.forEach(function (x) { x[2].forEach(function (w) { if (target.indexOf(' ' + w + ' ') >= 0) hits.push([x[0], w]); }); });
      /* "settings privacy": the specific page wins over the generic Settings tab */
      var specific = hits.filter(function (h) { return h[0] !== 'settings'; });
      if (wantsSettings && !specific.length) { var hs = / together /.test(target) ? 'togetherSettings' : / (chats?|messages) /.test(target) ? 'chatsSettings' : null; if (hs) specific = [[hs, hs]]; }
      else if (wantsSettings) specific = specific.map(function (h) { return h[0] === 'together' ? ['togetherSettings', h[1]] : h[0] === 'chats' ? ['chatsSettings', h[1]] : h; });
      (specific.length ? specific : hits).forEach(function (h) { if (h[1].length > gl) { got = h[0]; gl = h[1].length; } });
      if (got) return { action: navA, value: got };
    }

    var a = findAction(n); if (!a) return null;
    var verbOk = verbStart(n) || (ctx && ctx.prevCommand);
    var shortOk = words(n) <= 4;
    if (!(verbOk || shortOk)) return null;
    if (a.type === 'toggle') {
      var pol = polarity(n);
      var val = a.resolve ? a.resolve(n, pol) : pol;
      if (val == null) { if (!hasToggleVerb(n)) { if (ctx && ctx.lastPol != null && !verbStart(n)) val = ctx.lastPol; else return null; } else val = 'toggle'; }
      if (ctx) ctx.lastPol = (val === 'toggle') ? null : val;
      return { action: a, value: val };
    }
    if (a.type === 'choice') {
      var v = a.resolve ? a.resolve(n, polarity(n)) : undefined;
      if (v == null) v = findOption(a, n);
      if (v == null) return verbOk ? { ask: a } : null;
      return { action: a, value: v };
    }
    if (a.type === 'number') {
      var cur; try { cur = await a.get(); } catch (e) {}
      var nv = parseNumber(a, n, cur);
      if (nv == null) return verbOk ? { ask: a } : null;
      return { action: a, value: nv };
    }
    if (a.type === 'run') {
      if (!(verbStart(n) || words(n) <= 4)) return null;
      return { action: a, value: null };
    }
    return null;
  }

  async function matchText(text) {
    var clauses = String(text).split(/\s*(?:,|;|&|\band then\b|\bthen\b|\band\b|\balso\b)\s*/i).filter(function (c) { return c && c.trim(); });
    if (!clauses.length) return { plan: [], unmatched: 0 };
    var ctx = { prevCommand: false, lastPol: null }, plan = [], unmatched = 0;
    for (var i = 0; i < clauses.length; i++) {
      var m = null;
      try { m = await matchClause(clauses[i], ctx); } catch (e) { m = null; }
      if (m) { plan.push(m); ctx.prevCommand = true; } else unmatched++;
    }
    return { plan: plan, unmatched: unmatched };
  }

  /* ---------------------------------------------------------
     running an action
  --------------------------------------------------------- */
  function labelOf(a, v) { var o = optionsOf(a).filter(function (x) { return x[0] === v; })[0]; return o ? o[1] : String(v); }
  function coerce(a, v) {
    if (a.type === 'toggle') { if (v === 'toggle') return 'toggle'; if (v === true || v === 'true' || v === 'on') return true; if (v === false || v === 'false' || v === 'off') return false; return undefined; }
    if (a.type === 'choice' || a.type === 'nav') { var s = String(v == null ? '' : v).toLowerCase(); return optionsOf(a).some(function (o) { return o[0].toLowerCase() === s; }) ? optionsOf(a).filter(function (o) { return o[0].toLowerCase() === s; })[0][0] : undefined; }
    if (a.type === 'number') { var x = Number(v); if (!isFinite(x)) return undefined; x = clamp(x, a.min, a.max); return Math.round(x / a.step) * a.step; }
    return null;
  }

  async function exec(a, value) {
    if (!usable(a)) return { ok: false, msg: '**' + a.title + '** isn’t available right now.' };
    if (a.type === 'run') { try { var r0 = await a.run(); return Object.assign({ ok: true }, r0); } catch (e) { return { ok: false, msg: 'That didn’t work: ' + (e && e.message || 'unknown error') }; } }
    if (a.type === 'nav') { var nv = coerce(a, value); if (nv === undefined) return { ok: false, msg: 'I don’t know that screen.' }; return a.run(nv); }
    var before; try { before = await a.get(); } catch (e) { before = undefined; }
    var v = coerce(a, value);
    if (a.type === 'toggle' && v === 'toggle') v = !before;
    if (v === undefined) return { ok: false, msg: 'I couldn’t work out the value for **' + a.title + '**.' };
    if (before !== undefined && before === v) return { ok: true, msg: '**' + a.title + '** is already ' + (a.type === 'toggle' ? (v ? 'on' : 'off') : '**' + (a.type === 'number' ? a.fmt(v) : labelOf(a, v)) + '**') + '.', same: true };
    if (a.confirm && X() && X().confirmDialog) {
      var yes = await X().confirmDialog({ title: 'Change ' + a.title.toLowerCase() + '?', body: a.confirm(v), ok: 'Change' });
      if (!yes) return { ok: false, declined: true, msg: 'Okay — I left **' + a.title + '** as it was.' };
    }
    var res;
    try { res = await a.set(v); } catch (e) { res = false; }
    if (res === false) return { ok: false, msg: 'I couldn’t change **' + a.title + '**.' };
    var shown = a.type === 'toggle' ? (v ? '**on**' : '**off**') : '**' + (a.type === 'number' ? a.fmt(v) : labelOf(a, v)) + '**';
    return { ok: true, msg: '**' + a.title + '** is now ' + shown + '.', undo: before === undefined ? null : function () { return a.set(before); } };
  }

  /* ---------------------------------------------------------
     AI fallback (one short request, only for command-like text)
  --------------------------------------------------------- */
  var APPISH = /(strict|loop|sound effects|setting|theme|mode|notification|sound|privacy|last seen|online|receipt|typing|font|text size|wallpaper|colou?r|accent|palette|density|spacing|vibrat|haptic|lock|together|listen|watch|playlist|queue|volume|profile|animation|motion|blur|autoplay|screen)/;
  function catalogue() {
    return ACTIONS.filter(usable).map(function (a) {
      var v = a.type === 'toggle' ? 'value: true or false' :
        a.type === 'choice' || a.type === 'nav' ? 'value: one of ' + optionsOf(a).map(function (o) { return '"' + o[0] + '"'; }).join(', ') :
        a.type === 'number' ? 'value: a number from ' + a.min + ' to ' + a.max + (a.pct ? ' (1 = 100%)' : '') : 'no value';
      return '- ' + a.id + ': ' + a.title + (a.hint ? ' (' + a.hint + ')' : '') + ' — ' + v;
    }).join('\n') + '\n- tgAdd: add a link or playlist to the open Together queue — value: the URL';
  }
  async function aiPlan(text) {
    if (typeof window.callAI !== 'function' && typeof callAI !== 'function') return [];
    var prompt = 'You decide whether the user wants to change a VNmessenger app setting or run an app action.\n' +
      'Reply with ONLY compact JSON, no markdown, no explanation: {"actions":[{"id":"<action id>","value":<value>}]}\n' +
      'Use {"actions":[]} when the message is a normal question, writing help or chat — not a request to change the app. Use at most 4 actions and only ids from this list:\n' +
      catalogue() + '\n\nUser message:\n"""' + String(text).slice(0, 500).replace(/"""/g, '"') + '"""';
    var out; try { out = await (window.callAI || callAI)(prompt); } catch (e) { return []; }
    var s = String(out || '').replace(/```json|```/g, ''); var i = s.indexOf('{'), j = s.lastIndexOf('}');
    if (i < 0 || j <= i) return [];
    var j2; try { j2 = JSON.parse(s.slice(i, j + 1)); } catch (e) { return []; }
    var list = Array.isArray(j2.actions) ? j2.actions.slice(0, 4) : [];
    var plan = [];
    list.forEach(function (x) {
      if (!x || typeof x.id !== 'string') return;
      if (x.id === 'tgAdd') { var m = String(x.value || '').match(/https?:\/\/\S+/); if (m) plan.push({ link: m[0], now: false }); return; }
      var a = byId(x.id); if (!a || !usable(a)) return;
      if (a.type === 'run') { plan.push({ action: a, value: null }); return; }
      var v = coerce(a, x.value); if (v === undefined) return;
      plan.push({ action: a, value: v });
    });
    return plan;
  }

  /* ---------------------------------------------------------
     run a whole plan and report
  --------------------------------------------------------- */
  async function runPlan(plan) {
    var lines = [], undos = [];
    for (var i = 0; i < plan.length; i++) {
      var p = plan[i], r;
      if (p.ask) { var a0 = p.ask; var opts = a0.type === 'number' ? 'a value between ' + a0.fmt(a0.min) + ' and ' + a0.fmt(a0.max) : optionsOf(a0).slice(0, 12).map(function (o) { return o[1]; }).join(', '); lines.push('Which **' + a0.title.toLowerCase() + '** do you want? ' + opts + '.'); continue; }
      if (p.link) {
        if (!tgLive()) { lines.push('No Together session is open. Start **Listen** or **Watch together** from People → Together, then send the link again.'); continue; }
        var lr = await window.VNTogether.addUrl(p.link, { now: p.now });
        lines.push(lr.ok ? (lr.n > 1 ? 'Added **' + lr.n + ' videos** to the queue.' : (p.now ? 'Playing it now.' : 'Added to the queue.')) : lr.why === 'no-control' ? 'Only the host (or everyone, if the host allows it) can add links.' : lr.why === 'bad-link' ? 'That link can’t be played here.' : 'I couldn’t read that link.');
        continue;
      }
      r = await exec(p.action, p.value);
      lines.push(r.msg);
      if (r.undo) undos.push(r.undo);
    }
    return { lines: lines, undos: undos };
  }

  /* ---------------------------------------------------------
     putting the exchange into the AI chat
  --------------------------------------------------------- */
  function clearUndoButtons() { document.querySelectorAll('.vn14-undo').forEach(function (e) { e.remove(); }); }
  function postExchange(userText, md, undos, attach) {
    if (typeof aiNewChat !== 'function' || typeof buildAiMessageEl !== 'function') return false;
    if (!aiCurrentId || !aiChats[aiCurrentId]) aiNewChat();
    var chat = aiCurrentChat(), container = $('aiMessages'), input = $('aiInput'); if (!chat || !container) return false;
    if (!chat.messages.length) container.innerHTML = '';
    var now = new Date().toISOString();
    var um = { id: aiId(), role: 'user', content: userText, createdAt: now, hadImage: false };
    var am = { id: aiId(), role: 'assistant', text: md, question: userText, mode: 'chat', createdAt: now };
    chat.messages.push(um, am);
    if (chat.messages.length === 2) chat.title = userText.slice(0, 60);
    chat.updatedAt = now; saveAiChatsToStorage();
    clearUndoButtons();
    container.appendChild(buildAiMessageEl(um));
    var el = buildAiMessageEl(am); container.appendChild(el);
    if (input) { input.value = ''; input.style.height = ''; }
    if (undos && undos.length) {
      var wrap = document.createElement('div'); wrap.className = 'vn14-undo';
      var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Undo';
      b.onclick = async function () {
        b.disabled = true;
        for (var i = undos.length - 1; i >= 0; i--) { try { await undos[i](); } catch (e) {} }
        wrap.textContent = 'Undone.'; setTimeout(function () { wrap.remove(); }, 2500);
      };
      wrap.appendChild(b);
      var card = el.querySelector('.ai-answer-card') || el; card.appendChild(wrap);
    }
    if (typeof attach === 'function') { try { attach(el.querySelector('.ai-answer-card') || el); } catch (e) { console.warn('[VN actions] attach', e); } }
    requestAnimationFrame(function () { container.scrollTop = container.scrollHeight; });
    return true;
  }


  /* ---------------------------------------------------------
     v26 — people: "open chat with Ravi", "tell Ravi I'm late"
     Sending ALWAYS shows a card with the exact text and the person; nothing
     goes out until the Send button on that card is tapped (Undo = unsend).
  --------------------------------------------------------- */
  var nameKey = function (t) { return String(t || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim(); };
  async function loadPeopleList() {
    var out = [], seen = {};
    try {
      if (window.VNUpgrade && window.VNUpgrade.loadPeople) {
        var rows = await window.VNUpgrade.loadPeople(false);
        (rows || []).forEach(function (r) { seen[r.id] = { id: r.id, name: r.name, names: [r.name, r.username], avatar: r.avatar_url }; });
      }
    } catch (e) {}
    try {
      (typeof lastLoadedConversationItems !== 'undefined' ? lastLoadedConversationItems : []).forEach(function (it) {
        var o = it && it.other; if (!o || !o.id) return;
        var e = seen[o.id] || (seen[o.id] = { id: o.id, name: o.display_name || o.username || '?', names: [], avatar: o.avatar_url });
        e.names.push(o.display_name, o.username);
        if (it.conversation && it.conversation.id) e.convId = it.conversation.id;
      });
    } catch (e) {}
    Object.keys(seen).forEach(function (k) { out.push(seen[k]); });
    return out;
  }
  /* people whose name matches the words (best score only): 3 = whole name, 2 = first name or username, 1 = starts with */
  function matchPeople(list, q) {
    q = nameKey(q); if (!q) return [];
    var best = 0, hits = [];
    list.forEach(function (p) {
      var sc = 0;
      (p.names || []).concat([p.name]).forEach(function (nm) {
        var k = nameKey(nm); if (!k) return;
        if (k === q) sc = Math.max(sc, 3);
        else if (k.split(' ')[0] === q || k.replace(/ /g, '') === q.replace(/ /g, '')) sc = Math.max(sc, 2);
        else if (q.length >= 3 && k.indexOf(q) === 0) sc = Math.max(sc, 1);
      });
      if (sc > best) { best = sc; hits = [p]; } else if (sc && sc === best) hits.push(p);
    });
    return hits;
  }
  /* split "<name words> <rest>" where the name is the longest prefix (1-4 words) that matches somebody */
  function splitNameFirst(list, str) {
    var w = str.trim().split(/\s+/), best = null;
    for (var k = 1; k <= Math.min(4, w.length - 1); k++) {
      var hits = matchPeople(list, w.slice(0, k).join(' '));
      if (hits.length) best = { hits: hits, rest: w.slice(k).join(' '), k: k };
    }
    return best;
  }
  var BODY_LEAD = /^\s*(?:that|saying|to say|and say|and tell (?:him|her|them) (?:that)?|:|-|,)\s*/i;
  var cleanBody = function (b) { b = String(b || '').replace(BODY_LEAD, '').replace(BODY_LEAD, '').trim(); return b.replace(/^["“]([\s\S]+)["”]$/, '$1').trim(); };

  /* -> {kind:'send', hits, body} | {kind:'open', hits} | null (null = not about a contact, falls through to the AI) */
  async function parsePeopleCommand0(text) {
    var t = String(text || '').trim().replace(/[.!]+$/, '');
    if (!t || t.length > 600 || /^\//.test(t)) return null;
    var m, list = null;
    var people = async function () { return list || (list = await loadPeopleList()); };
    var pre = '^(?:(?:hey|hi|ok|okay|please|pls|can you|could you|would you|will you|i want you to|i need you to|go ahead and)\\s+)*';
    /* say "text" to NAME */
    m = t.match(new RegExp(pre + '(?:send|say|text|message)\\s+["“](.+?)["”]\\s+to\\s+(.+)$', 'i'));
    if (m) { var h1 = matchPeople(await people(), m[2]); return h1.length ? { kind: 'send', hits: h1, body: m[1].trim() } : null; }
    /* send NAME a message saying … / send a message to NAME saying … */
    m = t.match(new RegExp(pre + 'send\\s+(?:a\\s+)?(?:message|text|msg|dm)\\s+to\\s+(.+)$', 'i')) || t.match(new RegExp(pre + 'send\\s+(.+?)\\s+(?:a\\s+)?(?:message|text|msg|dm)\\s+(.+)$', 'i'));
    if (m) {
      var pl = await people();
      var sp = m.length === 3 && !/\s(saying|that)\s/i.test(m[1]) && /^(?:saying|that|:|-)/i.test(m[2] || '') ? { hits: matchPeople(pl, m[1]), rest: m[2] } : splitNameFirst(pl, m[1] + (m[2] ? ' ' + m[2] : ''));
      if (!sp || !sp.hits.length) sp = splitNameFirst(pl, m[1]);
      if (sp && sp.hits.length) { var b1 = cleanBody(sp.rest); return b1 ? { kind: 'send', hits: sp.hits, body: b1 } : { kind: 'open', hits: sp.hits }; }
      var h4 = matchPeople(pl, m[1]); return h4.length ? { kind: 'open', hits: h4 } : null;
    }
    /* tell / text / message / dm NAME … */
    m = t.match(new RegExp(pre + '(?:tell|text|message|msg|dm|ping)\\s+(.+)$', 'i'));
    if (m) {
      var sp2 = splitNameFirst(await people(), m[1]);
      if (sp2) { var b2 = cleanBody(sp2.rest); if (b2) return { kind: 'send', hits: sp2.hits, body: b2 }; }
      var h2 = matchPeople(await people(), m[1]);
      return h2.length && /^(?:text|message|msg|dm)\s/i.test(t.replace(new RegExp(pre, 'i'), '')) ? { kind: 'open', hits: h2 } : null;
    }
    /* open / go to the chat with NAME */
    m = t.match(new RegExp(pre + '(?:open|go to|goto|show|take me to|start|switch to|bring up)\\s+(?:the |my |a )?(?:chat|chats|conversation|messages?|dm)\\s+(?:with|from|of|to)\\s+(.+)$', 'i')) || t.match(new RegExp(pre + '(?:chat|talk)\\s+with\\s+(.+)$', 'i'));
    if (m) { var h3 = matchPeople(await people(), m[1]); return h3.length ? { kind: 'open', hits: h3 } : null; }
    return null;
  }

  /* Looser reading for phrasings the strict patterns miss: "send hi to Ravi", "send Ravi hi", "say good morning to Mom", "drop Sam a line …".
     Also answers honestly when it is clearly a send request but nobody matches (instead of passing it to the AI, which cannot send). */
  var SEND_VERB = /^(?:(?:hey|hi|ok|okay|please|pls|can you|could you|would you|will you|i want you to|i need you to|i want to|i need to|id like to|go ahead and|just)\s+)*(send|tell|text|message|msg|dm|ping|say|write|whatsapp|drop|shoot|forward)\b\s*(.*)$/i;
  var stripKind = function (b) { return cleanBody(String(b || '').replace(/^(?:a\s+|an\s+|the\s+)?(?:quick\s+)?(?:message|text|msg|dm|note|line|whatsapp)\s*(?:saying|that|:|-|,)?\s*/i, '')); };
  async function parsePeopleCommand(text) {
    var r = await parsePeopleCommand0(text); if (r) return r;
    var t = String(text || '').trim().replace(/[.!]+$/, '');
    if (!t || t.length > 600 || /^\//.test(t)) return null;
    var m = t.match(SEND_VERB); if (!m) return null;
    var verb = m[1].toLowerCase(), rest = (m[2] || '').trim(); if (!rest) return null;
    var pl = await loadPeopleList();
    /* "<body> to <name>": try each " to " from the right */
    var idx = [], rx = /\sto\s/gi, mm;
    while ((mm = rx.exec(rest))) idx.push(mm.index);
    for (var i = idx.length - 1; i >= 0; i--) {
      var nameStr = rest.slice(idx[i] + 4).trim(), bodyStr = stripKind(rest.slice(0, idx[i]));
      var hits = matchPeople(pl, nameStr.replace(/\s+(please|pls)$/i, ''));
      if (hits.length) return bodyStr ? { kind: 'send', hits: hits, body: bodyStr } : { kind: 'open', hits: hits };
    }
    /* "<name> <body>" */
    var sp = splitNameFirst(pl, rest);
    if (sp && (verb !== 'say' && verb !== 'write' && verb !== 'forward')) { var b = stripKind(sp.rest); if (b) return { kind: 'send', hits: sp.hits, body: b }; }
    /* clearly "to <someone>" but nobody matches: say so */
    if (/^(send|message|msg|text|dm|ping|whatsapp)$/.test(verb) && idx.length) {
      var last = rest.slice(idx[idx.length - 1] + 4).trim().split(/\s+/).slice(0, 3).join(' ');
      return { kind: 'nomatch', name: last, count: pl.length, sample: pl.slice(0, 5).map(function (p) { return p.name; }) };
    }
    return null;
  }

  async function sendToPerson(person, body) {
    if (window.VNPro && typeof window.VNPro.blockText === 'function' && window.VNPro.blockText()) return { ok: false, msg: 'Sending is paused right now.' };
    var U = window.VNUpgrade, sbc = (typeof supabaseClient !== 'undefined' && supabaseClient) || window.supabaseClient;
    var me = (typeof currentProfile !== 'undefined' && currentProfile) || null;
    if (!U || !U.getOrCreateDirectConversation || !sbc || !me) return { ok: false, msg: 'I can’t send from here right now.' };
    var convId = person.convId || await U.getOrCreateDirectConversation(person.id);
    if (!convId) return { ok: false, msg: 'I couldn’t open that chat.' };
    var payload = { conversation_id: convId, sender_id: me.id, content: body, message_type: 'text' };
    try { if (typeof cryptoUUID === 'function') payload.id = cryptoUUID(); } catch (e) {}
    try { var item = (typeof lastLoadedConversationItems !== 'undefined' ? lastLoadedConversationItems : []).filter(function (x) { return x.conversation && x.conversation.id === convId; })[0]; if (U.applyExpiryOnSend && item) U.applyExpiryOnSend(payload, item.conversation); } catch (e) {}
    var r = await sbc.from('messages').insert(payload).select().single();
    if (r.error || !r.data) return { ok: false, msg: 'It didn’t send. Check your connection and try again.' };
    return { ok: true, message: r.data };
  }

  function openPersonChat(person) {
    var go = async function () {
      var U = window.VNUpgrade; var convId = person.convId || (U && U.getOrCreateDirectConversation ? await U.getOrCreateDirectConversation(person.id) : null);
      if (!convId || typeof openConversation !== 'function') return false;
      goTab('chatsPage'); await openConversation(convId); return true;
    };
    return go().catch(function () { return false; });
  }

  /* the card in the AI chat */
  function buildSendCard(host, cmd) {
    var card = document.createElement('div'); card.className = 'vn14-card';
    var done = false;
    var draw = function (p) {
      card.innerHTML = '';
      var to = document.createElement('div'); to.className = 'vn14-card-to'; to.textContent = 'To: ' + p.name;
      var q = document.createElement('div'); q.className = 'vn14-card-msg'; q.textContent = cmd.body;
      var row = document.createElement('div'); row.className = 'vn14-card-row';
      var send = document.createElement('button'); send.type = 'button'; send.className = 'vn14-card-go'; send.textContent = 'Send';
      var cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'vn14-card-no'; cancel.textContent = 'Cancel';
      row.append(cancel, send); card.append(to, q, row);
      cancel.onclick = function () { if (done) return; done = true; card.className = 'vn14-card vn14-card-done'; card.textContent = 'Cancelled — nothing was sent.'; };
      send.onclick = async function () {
        if (done) return; done = true; send.disabled = cancel.disabled = true; send.textContent = 'Sending…';
        var r = await sendToPerson(p, cmd.body);
        card.innerHTML = ''; card.className = 'vn14-card vn14-card-done';
        if (!r.ok) { card.textContent = r.msg; return; }
        var t = document.createElement('span'); t.textContent = 'Sent to ' + p.name + '. ';
        var un = document.createElement('button'); un.type = 'button'; un.className = 'vn14-card-undo'; un.textContent = 'Undo';
        var open = document.createElement('button'); open.type = 'button'; open.className = 'vn14-card-undo'; open.textContent = 'Open chat';
        un.onclick = async function () {
          un.disabled = true;
          try { var ok = typeof unsendMessage === 'function' ? await unsendMessage(r.message, { skipConfirm: true, quiet: true }) : false; t.textContent = ok ? 'Unsent.' : 'I couldn’t unsend it.'; } catch (e) { t.textContent = 'I couldn’t unsend it.'; }
          un.remove(); open.remove();
        };
        open.onclick = function () { document.dispatchEvent(new CustomEvent('vn14:close-ai')); openPersonChat(p); };
        card.append(t, un, open);
        setTimeout(function () { if (un.isConnected) un.remove(); }, 60000);
      };
    };
    if (cmd.hits.length === 1) draw(cmd.hits[0]);
    else {
      var ask = document.createElement('div'); ask.className = 'vn14-card-to'; ask.textContent = 'Which one do you mean?'; card.appendChild(ask);
      var row2 = document.createElement('div'); row2.className = 'vn14-card-row vn14-card-pick';
      cmd.hits.slice(0, 6).forEach(function (p) { var b = document.createElement('button'); b.type = 'button'; b.textContent = p.name + (p.names && p.names[1] ? ' (@' + p.names[1] + ')' : ''); b.onclick = function () { draw(p); }; row2.appendChild(b); });
      card.appendChild(row2);
    }
    host.appendChild(card);
  }

  async function handlePeople(text, cmd) {
    if (cmd.kind === 'nomatch') {
      return postExchange(text, cmd.count ? 'I couldn’t find a contact called **' + cmd.name + '**. Your contacts include ' + cmd.sample.map(function (n) { return '**' + n + '**'; }).join(', ') + (cmd.count > cmd.sample.length ? '…' : '') + '. Try the exact name or nickname.' : 'I can’t see your contacts right now, so I can’t send that. Open the People tab once, then try again.', null);
    }
    if (cmd.kind === 'open') {
      if (cmd.hits.length > 1) return postExchange(text, 'Which one? ' + cmd.hits.slice(0, 6).map(function (p) { return '**' + p.name + '**'; }).join(', ') + '. Try the full name.', null);
      var p = cmd.hits[0]; document.dispatchEvent(new CustomEvent('vn14:close-ai'));
      var ok = await openPersonChat(p);
      return postExchange(text, ok ? 'Opened your chat with **' + p.name + '**.' : 'I couldn’t open that chat.', null);
    }
    return postExchange(text, 'Here’s what I’ll send. Check it, then tap **Send** — nothing goes out until you do.', null, function (host) { buildSendCard(host, cmd); });
  }


  var HELP = 'I can change things in VNmessenger for you. Try:\n\n' +
    '- “Turn on dark mode” · “use the Sakura accent” · “text size 120%”\n' +
    '- “Hide my last seen” · “turn off read receipts” (I’ll ask before changing privacy)\n' +
    '- “Set the mood to rainy” · “change the font to Poppins” · “reduce motion”\n' +
    '- “Open privacy settings” · “go to People”\n' +
    '- “Open chat with Ravi” · “tell Ravi I’m late” (I show the message first and send only when you tap Send)\n' +
    '- “Turn off sound effects” · “together volume 70” · “extra loud off”\n' +
    '- In a Together session: “skip”, “pause”, “add this link https://…”, “open the playlist”\n\n' +
    'I can’t delete chats, log you out or clear your data from here.';
  var HELP_RX = /^ ?(\/help|\/settings|help me with (the )?(app|settings)|what (settings|things|stuff) can you (change|do|control)|what can you (change|control|do) (in|for) (the )?(app|vnmessenger|settings)|what app commands|list (the )?(app )?commands) ?\??$/;

  /* ---------------------------------------------------------
     the entry point used by the AI tab
  --------------------------------------------------------- */
  async function handleText(text) {
    var n0 = norm(text).trim();
    if (HELP_RX.test(n0) || HELP_RX.test(String(text).trim().toLowerCase())) return postExchange(text, HELP, null);

    /* people first: "tell Ravi I'm late" must not be split into clauses or mistaken for a question */
    try { var pc = await parsePeopleCommand(text); if (pc) return await handlePeople(text, pc); } catch (e) { console.warn('[VN actions] people', e); }

    var m = await matchText(text);
    var plan = m.plan;
    if (!plan.length || m.unmatched) {
      /* sounds like an app command we did not recognise? ask the AI once */
      var s = strip(norm(text));
      var commandish = !isQuestion(s) && verbStart(s) && words(s) <= 30 && APPISH.test(s);
      if (commandish && !plan.length) {
        var input = $('aiInput'), send = $('aiSendBtn');
        if (input) input.disabled = true; if (send) send.disabled = true;
        var oldPh = input ? input.placeholder : '';
        if (input) input.placeholder = 'Checking what you need…';
        var ai; try { ai = await aiPlan(text); } finally { if (input) { input.disabled = false; input.placeholder = oldPh; } if (send) send.disabled = false; }
        if (ai.length) plan = ai; else return false;
      } else if (!plan.length) return false;
    }
    var out = await runPlan(plan);
    var md = out.lines.join('\n\n');
    if (m.unmatched && m.plan.length) md += '\n\n_(I didn’t understand the rest of that — try saying it a different way.)_';
    return postExchange(text, md, out.undos);
  }

  function hook() {
    if (typeof window.sendAiMessage !== 'function') return false;
    if (window.sendAiMessage.__vn14) return true;
    var orig = window.sendAiMessage;
    var wrapped = async function () {
      try {
        var input = $('aiInput'); var text = input ? input.value.trim() : '';
        var busy = (typeof aiBusy !== 'undefined' && aiBusy);
        var img = (typeof aiPendingImage !== 'undefined' && aiPendingImage);
        if (text && !busy && !img) { var done = await handleText(text); if (done) return; }
      } catch (e) { console.warn('[VN actions]', e); }
      return orig.apply(this, arguments);
    };
    wrapped.__vn14 = true;
    window.sendAiMessage = wrapped;
    return true;
  }
  if (!hook()) { document.addEventListener('DOMContentLoaded', hook, { once: true }); setTimeout(hook, 1500); }

  window.VNActions = {
    list: function () { return ACTIONS.filter(usable).map(function (a) { return { id: a.id, title: a.title, type: a.type }; }); },
    handle: handleText, match: matchText, exec: exec, _byId: byId, register: add,
    /* v40.1: pieces Jarvis (vn-jarvis.js) re-uses so text chat and live voice share one brain */
    post: function (text, md, undos, attach) { return postExchange(text, md, undos, attach); },
    people: { parse: function (t) { return parsePeopleCommand(t); }, load: function () { return loadPeopleList(); }, match: function (l, q) { return matchPeople(l, q); }, send: function (p, b) { return sendToPerson(p, b); }, open: function (p) { return openPersonChat(p); } },
    /* run settings-style commands ("dark mode on", "text size 120%") and return the plain result, without touching the AI chat */
    runText: async function (text) {
      var m = await matchText(text); if (!m.plan.length || m.unmatched) return null;
      var out = await runPlan(m.plan); return { lines: out.lines, undos: out.undos };
    },
    _test: { parsePeople: parsePeopleCommand, loadPeopleList: function () { return loadPeopleList(); } }
  };
})();
