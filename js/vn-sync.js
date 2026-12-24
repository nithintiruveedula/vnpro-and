/* =========================================================
   VNmessenger v78 - settings and chat looks follow the account
   1. EVERY app setting (Jarvis face, mood, appearance, accessibility, fonts, message colours, music taste ...) is saved to
      user_settings.prefs through the existing RPC vn_save_prefs, shortly after it changes (not once a minute) and is read back on
      every device (realtime + on start). Device-only and sensitive keys (app lock, sessions, tokens, caches, drafts) never leave the phone.
   2. A chat look (bubble theme, wallpaper, wallpaper dim, chat mood) is shared by BOTH people in the chat through chat_look
      (RPC vn_set_chat_look / vn_my_chat_looks, realtime table chat_look). It also reaches a new phone, because it lives in the
      database and not in a message that the nightly clean-up removes.
   3. Status reliability: coming back from the back/forward cache or regaining focus marks the user online again.
   No timers except one short-lived start-up poll. localStorage keys: vnm_prefs_(hash|at|keys)_<id>, vnm_look_(ts|dirty)_<conv>.
========================================================= */
(function () {
  'use strict';
  if (window.VNSync) return;

  var KEEP = /^(vn[a-z0-9]*[_:.-]|vncfg54$)/;
  var SKIP = /^(vnm_prefs_(mt|dirty|sig|who|out|off)$|vnmessenger_backup_|vnmessenger_unsent|vnm_wall_ts_|vnm_look_(ts|dirty)_|vnm_prefs_(hash|at|keys)_|vnm_bk_|vnm_chat_wallpaper_[^_].*_data)|(^|[_:-])(lock|passcode|pass|password|secret|token|session|gw|cache|draft|outbox|auth|backup|vapid|apikey|pin)([_:-]|$)/i;
  /* v78b: things that belong to ONE phone (caches, counters, one-time notes, session ids, queues, history): never synced */
  var DEVICE = /^(vn_meter|vn_music_(sc|aimood|ym|titles|q|hist|recent|epoch|dl_check|ai_ok|aic)|vn_reco_mix|vn_saavn_sug|vn_ai_chats_.*|vn61_route|vn62_join|vn63_(install|pk.*|pm|visits?)|vn_seen_release|vnpro_(errlog|sid|sid_linked|visits|prune_at|limit_dismiss|ka|guard|rt|arch)|vnj_pos|vn_tg_recent_v1|vn57_reload_seen|vn54ann_.*|vn41_notif_dismiss_.*|vnqa_login|vn_notif_snooze|vn_st_probe|vn_safe.*|vn_err_burst|vn_debug|vn_keepalive|vn_link_session|vnm_last_uid|vnm_last_read_.*|vnm_look_toast|vnm_prefs_reloaded|vnm_vapid_key_used|vn_wipe_on_logout|vnctx_.*|vnreels_dev_.*)$/i;   /* v127: place, weather and Reels fetch caches never leave the phone */
  /* v99: caches and seen-lists are device-only too (they used to fill the 110 KB budget and push the real settings out) */
  var DEVICE99 = /^(vn_saavn_[a-z]_.*|vn_music_(aiq|aidisc|explore_batches)_.*|vn_mh_seen_.*|vn_saavn_latest_.*)$/i;
  var UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  var LOOKKEY = new RegExp('^(vnm_chat_bubble_|vnm_chat_wallpaper_|vnm_wp_dim_|vn13_chat_mood_)(' + UUID + ')$', 'i');
  var MAX_VALUE = 20000, MAX_TOTAL = 110000;            // the server accepts up to 128 KB (vn_save_prefs)

  function syncable(k, legacy) { return typeof k === 'string' && KEEP.test(k) && !SKIP.test(k) && !DEVICE.test(k) && !LOOKKEY.test(k) && (legacy || !DEVICE99.test(k)); }

  var rawGet = function (k) { try { return localStorage.getItem(k); } catch (_) { return null; } };
  var rawSet = Storage.prototype.setItem, rawDel = Storage.prototype.removeItem;
  var applying = 0;                                      // >0 while we write values that came from the server (no echo)
  var wset = function (k, v) { applying++; try { rawSet.call(localStorage, k, v); } catch (_) {} finally { applying--; } };
  var wdel = function (k) { applying++; try { rawDel.call(localStorage, k); } catch (_) {} finally { applying--; } };
  var me = function () { try { return typeof currentProfile !== 'undefined' ? currentProfile : null; } catch (_) { return null; } };
  var sb = function () { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (_) { return null; } };
  var toast = function (m) { try { typeof showToast === 'function' && showToast(m); } catch (_) {} };
  var hashOf = function (s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h); };

  /* ---------- 1. settings ---------- */
  function collect(legacy) {
    var o = {}, total = 0, keys = [];
    try { for (var i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i)); } catch (_) { return o; }
    /* v109: small values first (face, mood, appearance, accessibility), big blobs last: when the budget is full the blob is the one left out */
    var size = {}; keys.forEach(function (k) { var v = rawGet(k); size[k] = v == null ? 0 : v.length; });
    keys.sort(function (a, b) { return (size[a] - size[b]) || (a < b ? -1 : a > b ? 1 : 0); }).forEach(function (k) {
      if (!syncable(k, legacy)) return;
      var v = rawGet(k);
      if (v == null || v.length > MAX_VALUE || v.indexOf('custom:data:') === 0 || total + v.length > MAX_TOTAL) return;   // photos stay local; shared photos are URLs
      o[k] = v; total += v.length + k.length;
    });
    return o;
  }
  var kHash = function (p) { return 'vnm_prefs_hash_' + p.id; }, kAt = function (p) { return 'vnm_prefs_at_' + p.id; }, kKeys = function (p) { return 'vnm_prefs_keys_' + p.id; };
  var isDirty = function (p) { var h = rawGet(kHash(p)); return h != null && hashOf(JSON.stringify(collect())) !== h; };

  var pushing = false, pushT = 0, pulled = false;        // nothing is sent before the first read, so a new phone can never overwrite the account copy
  async function legacyPush(force) {
    var p = me(), c = sb(); if (!p || !c || pushing || (!pulled && !force)) return false;
    var prefs = collect(), json = JSON.stringify(prefs), h = hashOf(json);
    if (!force && h === rawGet(kHash(p))) return true;
    pushing = true;
    try {
      var at = new Date().toISOString();
      var r = await c.rpc('vn_save_prefs', { p: prefs });
      if (r.error || (r.data && r.data.ok === false)) { r = await c.from('user_settings').update({ prefs: prefs, prefs_at: at }).eq('user_id', p.id); if (r.error) throw r.error; }
      wset(kHash(p), h); wset(kAt(p), (r.data && r.data.at) || at); wset(kKeys(p), JSON.stringify(Object.keys(prefs)));
      return true;
    } catch (e) { return false; }                        // offline: the dirty hash makes the next start / change try again
    finally { pushing = false; }
  }
  function schedulePush() { clearTimeout(pushT); pushT = setTimeout(function () { push(false); }, 4000); }

  /* v78b: remote settings take effect without a manual restart. Theme and face repaint at once; everything else is re-read by ONE quiet reload
     the next time the app comes back to the front (never during a call, while typing, or while music plays). */
  var needReload = false;
  function busy() {
    try {
      if (window.VNMusic && VNMusic.playing && VNMusic.playing()) return true;
      var a = document.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.value) return true;
      if (typeof currentCall !== 'undefined' && currentCall) return true;
      if (document.querySelector('.call-screen:not([hidden]), #callScreen:not([hidden]), .vntg-stage')) return true;
    } catch (_) {}
    return false;
  }
  function liveApply() {
    /* v108: settings are read ONCE when the app opens and applied live; nothing here ever arms a page reload any more */
    /* v127: repaint the theme the account says (default "dark", like the rest of the app) WITHOUT changing the saved choice.
       Before, the Glass "set base" helper was called here and it always switched to Glass, so every sync flipped Light/Dark phones to Glass
       and saved that back (a ping-pong between devices). */
    try {
      if (window.VNGlass && VNGlass.repaint) VNGlass.repaint();
      else {
        if (typeof applyTheme === 'function') applyTheme(rawGet('vnm-theme') || 'dark');
        var rt = document.documentElement; if (rt.hasAttribute('data-glass')) rt.setAttribute('data-glass-frost', rawGet('vnm-glass-frost') || 'medium');
      }
    } catch (_) {}
    try { if (window.VNFace && VNFace.refresh) VNFace.refresh(); } catch (_) {}
    /* v96: message colours, bubble style, mood and the open chat's wallpaper follow the account at once (no restart) */
    try { if (window.VN42 && VN42.applyBubbles) VN42.applyBubbles(); } catch (_) {}
    try { if (window.VNBubbleStyle && VNBubbleStyle.refresh) VNBubbleStyle.refresh(); } catch (_) {}
    try { if (window.VN12 && VN12.applyMood) VN12.applyMood(); } catch (_) {}
    try { if (typeof currentConversation !== 'undefined' && currentConversation && typeof applyWallpaper === 'function') applyWallpaper(currentConversation.id); } catch (_) {}
  }
  function reloadIfPending() { needReload = false; }   /* v108: no reload when the app comes back to the front */

  /* put a prefs object from the server on this phone; returns how many keys changed */
  function applyPrefs(p, remote, at, quiet) {
    var keys = Object.keys(remote || {}), n = 0, known = [];
    try { known = JSON.parse(rawGet(kKeys(p)) || '[]'); } catch (_) {}
    keys.forEach(function (k) { if (syncable(k) && rawGet(k) !== String(remote[k])) { wset(k, String(remote[k])); n++; } });
    known.forEach(function (k) { if (syncable(k) && !(k in remote) && rawGet(k) != null) { wdel(k); n++; } });   // removed on the other device
    wset(kAt(p), at || new Date().toISOString()); wset(kKeys(p), JSON.stringify(keys.filter(syncable))); wset(kHash(p), hashOf(JSON.stringify(collect())));
    if (n) { try { document.dispatchEvent(new CustomEvent('vn:prefs-synced', { detail: { changed: n } })); } catch (_) {} }
    return n;
  }
  async function legacyPull(p, c) {
    try {
      var q = await c.from('user_settings').select('prefs,prefs_at').eq('user_id', p.id).maybeSingle(), data = q.data;
      if (q.error || !data) { var g = await c.rpc('vn_get_prefs'); if (g.error || !g.data) return false; data = { prefs: g.data, prefs_at: null }; }
      if (!data.prefs || !Object.keys(data.prefs).length) { pulled = true; legacyPush(true); return true; }          // nothing saved yet: this phone becomes the first copy
      var localAt = rawGet(kAt(p)), fresh = Object.keys(collect()).length < 4;
      if (!fresh && isDirty(p)) { pulled = true; legacyPush(true); return true; }                                     // changes made while offline win and are sent now
      if (!fresh && localAt && data.prefs_at && Date.parse(data.prefs_at) <= Date.parse(localAt)) return true;
      var n = applyPrefs(p, data.prefs, data.prefs_at);
      if (n && !sessionStorage.getItem('vnm_prefs_reloaded')) {
        try { sessionStorage.setItem('vnm_prefs_reloaded', '1'); } catch (_) {}
        if (fresh) { toast('Your settings were restored from your account.'); setTimeout(function () { location.reload(); }, 900); }
        else { liveApply(); toast('Your settings were restored from your account.'); }
      }
      return true;
    } catch (_) { return false; }
  }

  /* ---------- 1b. v99: per-setting merge (replaces "whole copy wins") ----------
     Every synced setting carries the time it was last changed. Times live on this phone in vnm_prefs_mt and SURVIVE logout
     (VN.wipeLocal keeps vnm_prefs_*; vnm_prefs_mt < 0 = removed on purpose). A sync is ONE call, vn_merge_prefs: the phone sends what it changed,
     the account keeps whichever version of each setting is newest and answers with only what the phone is missing.
       - changed while logged out (theme, font, language, anything kept when "clear on logout" is off) -> newer than the account copy -> wins
       - changed on another phone while this one was away -> newer than ours -> arrives at login ("pull all")
       - a wiped phone says nothing about a setting -> the account's value comes back (absence is never a removal; only a removal made while signed in is)
     Device keys: vnm_prefs_mt (times), _dirty (not yet confirmed), _sig (hash of each value at the last confirmed sync), _who (account), _out (logout time), _off (clock offset). */
  var K_MT = 'vnm_prefs_mt', K_DIRTY = 'vnm_prefs_dirty', K_SIG = 'vnm_prefs_sig', K_WHO = 'vnm_prefs_who', K_OUT = 'vnm_prefs_out', K_OFF = 'vnm_prefs_off';
  var DAY30 = 30 * 864e5;
  var jget = function (k, d) { try { var v = JSON.parse(rawGet(k) || 'null'); return v == null ? d : v; } catch (_) { return d; } };
  var jset = function (k, v) { wset(k, JSON.stringify(v)); };
  var stamp = function () { return Date.now() + (Number(rawGet(K_OFF)) || 0); };     // this phone's clock corrected to the server's
  var wiping = function () { try { return !!window.__vnWiping; } catch (_) { return false; } };
  var noMerge = false, syncing = false;                                              // noMerge: the backend has no vn_merge_prefs yet -> old whole-copy path
  var drop = function (arr, k) { return arr.filter(function (x) { return x !== k; }); };

  function noteSetting(k, removed, v) {
    if (wiping() || (removed && !me())) return false;                               // a wipe, or a removal while signed out, is not "the person deleted it"
    var mt = jget(K_MT, {}), d = jget(K_DIRTY, []);
    if (!removed && d.indexOf(k) < 0 && jget(K_SIG, {})[k] === hashOf(String(v))) return false;   // same value written again: nothing changed
    mt[k] = removed ? -stamp() : stamp();
    if (d.indexOf(k) < 0) d.push(k);
    jset(K_MT, mt); jset(K_DIRTY, d);
    return true;
  }

  /* a different person signing in on this phone must not inherit the last person's change times (only edits made after they logged out count) */
  function prepareOwner(p) {
    var who = rawGet(K_WHO);
    if (who && who !== p.id) {
      var out = Number(rawGet(K_OUT)) || 0, mt = jget(K_MT, {}), keep = {};
      Object.keys(mt).forEach(function (k) { if (mt[k] > 0 && mt[k] > out) keep[k] = mt[k]; });
      jset(K_MT, keep); jset(K_DIRTY, jget(K_DIRTY, []).filter(function (k) { return k in keep; }));
    }
    if (who !== p.id) wset(K_WHO, p.id);
  }

  /* find changes the write hook did not see (written before this file loaded, by another script's own Storage reference ...) and tidy the books */
  function reconcile(p, vals) {
    var mt = jget(K_MT, {}), dirty = jget(K_DIRTY, []), sigRaw = jget(K_SIG, null), first = sigRaw === null, sig = sigRaw || {}, t = stamp(), legacyAt = 0, legacyDirty = false;
    if (first) {                                                                    // first run after the upgrade: decide once whether this phone had unsent changes
      legacyAt = Date.parse(rawGet(kAt(p)) || '') || 0; var h0 = rawGet(kHash(p));
      legacyDirty = h0 != null && hashOf(JSON.stringify(collect(true))) !== h0;
    }
    Object.keys(vals).forEach(function (k) {
      var h = hashOf(vals[k]);
      if (sig[k] === h) return;
      if (dirty.indexOf(k) >= 0 && k in mt) return;                                 // the hook already stamped it
      if (first && !(k in mt)) { mt[k] = legacyDirty ? t : legacyAt; if (legacyDirty) dirty.push(k); return; }
      mt[k] = t; dirty.push(k);
    });
    Object.keys(sig).forEach(function (k) { if (!(k in vals) && !(mt[k] < 0)) delete sig[k]; });          // gone without a recorded removal = wiped, not deleted
    Object.keys(mt).forEach(function (k) { if (!(k in vals) && !(mt[k] < 0)) delete mt[k]; else if (mt[k] < 0 && -mt[k] < t - DAY30) delete mt[k]; });
    dirty = dirty.filter(function (k, i) { return dirty.indexOf(k) === i && (k in vals || mt[k] < 0); });
    jset(K_MT, mt); jset(K_DIRTY, dirty); jset(K_SIG, sig);
    return { mt: mt, dirty: dirty, first: first };
  }

  var missingFn = function (e) { return !!e && (e.code === 'PGRST202' || e.code === '42883' || e.status === 404 || /could not find the function|does not exist|not found/i.test(String(e.message || ''))); };

  /* ONE round trip. full = login / start-up (compare every setting); otherwise only the settings changed since the last confirmed sync.
     Resolves: {ok, n (settings changed here), fresh} | 'legacy' (backend without the merge function) | 'busy' | false (offline / error: tried again later) */
  async function mergeSync(full) {
    var p = me(), c = sb(); if (!p || !c) return false;
    if (syncing) return 'busy';
    syncing = true;
    try {
      prepareOwner(p);
      var vals = collect(), fresh = Object.keys(vals).length < 4, rec = reconcile(p, vals), mt = rec.mt, P = {}, M = {}, sent = {};
      var keys = full ? Object.keys(vals).concat(Object.keys(mt).filter(function (k) { return mt[k] < 0; })) : rec.dirty.slice();
      keys.forEach(function (k) {
        if (k in vals) { P[k] = vals[k]; M[k] = Math.abs(mt[k] || 0); sent[k] = mt[k] || 0; }
        else if (mt[k] < 0) { M[k] = mt[k]; sent[k] = mt[k]; }
      });
      if (!full && !Object.keys(M).length) return { ok: true, n: 0, fresh: false };
      var r = await c.rpc('vn_merge_prefs', { p: P, mt: M, p_full: !!full }), d = r && r.data;
      if (r && r.error && !missingFn(r.error)) return false;                        // network or server trouble: keep everything dirty, retry later
      if (!r || r.error || !d || d.ok !== true) { if (d && d.code === 'NO_USER') return false; noMerge = true; return 'legacy'; }
      if (typeof d.now === 'number') wset(K_OFF, String(Math.round(d.now - Date.now())));
      /* confirm what was sent, then adopt what the account has newer. Re-read the books: the person may have changed something while the request was out. */
      var smt = jget(K_MT, {}), sd = jget(K_DIRTY, []), ssig = jget(K_SIG, {}), n = 0, take = d.take || {}, tm = d.take_m || {};
      var same = function (k) { return !(k in sent) || (smt[k] || 0) === sent[k]; };
      Object.keys(sent).forEach(function (k) { if (!same(k)) return; sd = drop(sd, k); if (k in P) ssig[k] = hashOf(P[k]); else delete ssig[k]; });
      Object.keys(take).forEach(function (k) {
        if (!syncable(k) || !same(k)) return;
        var v = String(take[k]); if (rawGet(k) !== v) { wset(k, v); n++; }
        smt[k] = Number(tm[k]) || 0; ssig[k] = hashOf(v); sd = drop(sd, k);
      });
      (d.drop || []).forEach(function (k) {                                         // removed on purpose on another phone
        if (!syncable(k) || !same(k)) return;
        if (rawGet(k) != null) { wdel(k); n++; }
        delete smt[k]; delete ssig[k]; sd = drop(sd, k);
      });
      jset(K_MT, smt); jset(K_DIRTY, sd); jset(K_SIG, ssig);
      if (sd.length) schedulePush();                                                // changed while the request was out
      return { ok: true, n: n, fresh: fresh };
    } catch (e) { return false; }
    finally { syncing = false; }
  }

  function afterApply(n, fresh) {
    if (!n) return;
    try { document.dispatchEvent(new CustomEvent('vn:prefs-synced', { detail: { changed: n } })); } catch (_) {}
    if (fresh) {
      if (!sessionStorage.getItem('vnm_prefs_reloaded')) {
        try { sessionStorage.setItem('vnm_prefs_reloaded', '1'); } catch (_) {}
        toast('Your settings were restored from your account.'); setTimeout(function () { location.reload(); }, 900);
      }
    } else { liveApply(); toast('Your settings were updated from your account.'); }
  }

  async function syncFull(p, c) {
    if (!noMerge) {
      var r = await mergeSync(true);
      if (r && r !== 'legacy' && r !== 'busy') { pulled = true; afterApply(r.n, r.fresh); return true; }
      if (r !== 'legacy') return false;
    }
    return legacyPull(p, c);
  }
  async function push(force) {
    var p = me(), c = sb(); if (!p || !c) return false;
    if (!noMerge) {
      var r = await mergeSync(!!force);
      if (r === 'busy') { schedulePush(); return false; }
      if (r && r !== 'legacy') { if (r.n) afterApply(r.n, false); return true; }
      if (r !== 'legacy') return false;
    }
    return legacyPush(force);
  }

  /* another phone saved: adopt every setting whose version there is newer than ours (our own echo is never newer) */
  function mergeRemoteRow(row) {
    var rp = row.prefs || {}, rm = row.prefs_mt || {}, at = Date.parse(row.prefs_at) || 0, legacyRow = !Object.keys(rm).length;
    var mt = jget(K_MT, {}), sig = jget(K_SIG, {}), sd = jget(K_DIRTY, []), n = 0, seen = {};
    Object.keys(rp).concat(Object.keys(rm), legacyRow ? Object.keys(sig) : []).forEach(function (k) {
      if (seen[k] || !syncable(k)) return; seen[k] = 1;
      var has = k in rp && !(rm[k] < 0), rt = k in rm ? Math.abs(rm[k]) : (k in rp || (legacyRow && k in sig) ? at : 0);
      if (!rt || rt <= Math.abs(mt[k] || 0)) return;                               // not newer than what this phone has
      if (has) {
        var v = String(rp[k]); if (rawGet(k) !== v) { wset(k, v); n++; }
        mt[k] = rt; sig[k] = hashOf(v);
      } else {
        if (rawGet(k) != null) { wdel(k); n++; }
        delete mt[k]; delete sig[k];
      }
      sd = drop(sd, k);
    });
    jset(K_MT, mt); jset(K_SIG, sig); jset(K_DIRTY, sd);
    return n;
  }

  /* after VN.wipeLocal: keep change times only for the settings that stayed on the phone (theme, font, language), nothing about the rest */
  function pruneMeta() {
    try {
      var mt = jget(K_MT, {}), sig = jget(K_SIG, {}), d = jget(K_DIRTY, []);
      Object.keys(mt).forEach(function (k) { if (rawGet(k) == null) delete mt[k]; });
      Object.keys(sig).forEach(function (k) { if (rawGet(k) == null) delete sig[k]; });
      jset(K_MT, mt); jset(K_SIG, sig); jset(K_DIRTY, d.filter(function (k) { return rawGet(k) != null; }));
    } catch (_) {}
  }

  /* ---------- 2. chat looks (shared by the people in a chat) ---------- */
  var kTs = function (id) { return 'vnm_look_ts_' + id; }, kDirty = function (id) { return 'vnm_look_dirty_' + id; };
  var shareOn = function () { return rawGet('vnm_wall_share') !== '0'; };
  var MAP = [['bubble', 'vnm_chat_bubble_'], ['dim', 'vnm_wp_dim_'], ['msgColor', 'vn13_chat_mood_']];   // msgColor carries the chat mood

  function readLook(id) {
    var o = {};
    MAP.forEach(function (m) { var v = rawGet(m[1] + id); if (v != null && v !== '') o[m[0]] = m[0] === 'dim' ? Number(v) : v; });
    var w = rawGet('vnm_chat_wallpaper_' + id);
    if (w === 'None') o.wall = 'None';                      // v97: "no wallpaper" in this chat is a choice, not a missing value, so the other phone does not fall back to its own default
    else if (w) {
      if (w.indexOf('custom:') === 0) { var u = w.slice(7); if (/^https:\/\//i.test(u)) o.wallUrl = u; else if (u.indexOf('data:') === 0) o._data = u; }
      else o.wall = w;
    }
    return o;
  }
  var lookTimers = {};
  async function pushLook(id, opt) {
    var p = me(), c = sb(); if (!p || !c || !id) return false;
    if (!shareOn() && !(opt && opt.force)) return false;
    var look = readLook(id), data = look._data; delete look._data;
    try {
      if (data && window.VNWall && VNWall.uploadPhoto) look.wallUrl = await VNWall.uploadPhoto(id, data);
      /* v109: vn_set_chat_look replaces the whole look. A phone with no wallpaper of its own used to erase the shared one, so keep what the chat already has */
      if (!look.wall && !look.wallUrl) {
        try {
          var cur = await c.from('chat_look').select('look').eq('conversation_id', id).maybeSingle();
          var old = cur && cur.data && cur.data.look;
          if (old && old.wallUrl) look.wallUrl = old.wallUrl; else if (old && old.wall) look.wall = old.wall;
        } catch (_) {}
      }
      var r = await c.rpc('vn_set_chat_look', { p_conv: id, p_look: look });
      if (r.error || !r.data || r.data.ok === false) throw (r.error || new Error((r.data && r.data.code) || 'look'));
      wset(kTs(id), String(Date.parse(r.data.at) || Date.now())); wdel(kDirty(id));
      return true;
    } catch (e) { wset(kDirty(id), '1'); return false; }  // retried at the next start
  }
  function scheduleLook(id) { wset(kDirty(id), '1'); clearTimeout(lookTimers[id]); lookTimers[id] = setTimeout(function () { pushLook(id); }, 1200); }

  function repaint(id) {
    try { if (typeof currentConversation !== 'undefined' && currentConversation && currentConversation.id === id) { if (typeof applyWallpaper === 'function') applyWallpaper(id); if (window.VN13 && VN13.applyChatMood) VN13.applyChatMood(); } } catch (_) {}
    try { document.dispatchEvent(new CustomEvent('vn:look', { detail: { conv: id } })); } catch (_) {}
  }
  function applyLook(id, look, atMs, mineToo) {
    if (!id || !look) return false;
    if (atMs <= (+rawGet(kTs(id)) || 0)) return false;                    // not newer than what this phone already has
    if (rawGet(kDirty(id)) === '1' && !mineToo) return false;             // an unsent local change wins and is sent instead
    MAP.forEach(function (m) { if (look[m[0]] != null && look[m[0]] !== '') wset(m[1] + id, String(look[m[0]])); else wdel(m[1] + id); });
    if (look.wallUrl && /^https:\/\//i.test(look.wallUrl)) wset('vnm_chat_wallpaper_' + id, 'custom:' + look.wallUrl);
    else if (look.wall) wset('vnm_chat_wallpaper_' + id, String(look.wall));
    /* v109: no wallpaper in the shared look means "not chosen yet", not "remove it" ("None" is sent as a real value) */
    wset(kTs(id), String(atMs)); repaint(id);
    return true;
  }
  var onRow = function (r, p) { return r && r.conversation_id && applyLook(r.conversation_id, r.look || {}, Date.parse(r.updated_at) || Date.now(), false) && r.updated_by !== p.id; };
  async function pullLooks(p, c) {
    try {
      var r = await c.rpc('vn_my_chat_looks'); if (r.error || !Array.isArray(r.data)) return;
      var from = 0;
      r.data.forEach(function (row) { if (onRow(row, p)) from++; });
      if (from && !sessionStorage.getItem('vnm_look_toast')) { try { sessionStorage.setItem('vnm_look_toast', '1'); } catch (_) {} toast('A chat look was updated by the other person.'); }
      /* changes made offline */
      try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i), m = /^vnm_look_dirty_(.+)$/.exec(k || ''); if (m) scheduleLook(m[1]); } } catch (_) {}
    } catch (_) {}
  }

  /* v92: opening a chat reads its shared look right away (any device, even if realtime was asleep); at most once per 20 s per chat */
  var lookSeen = {};
  async function pullOne(id) {
    var p = me(), c = sb(); if (!p || !c || !id) return;
    if (Date.now() - (lookSeen[id] || 0) < 20000) return; lookSeen[id] = Date.now();
    try {
      var q = await c.from('chat_look').select('look,updated_by,updated_at').eq('conversation_id', id).maybeSingle();
      if (q.error || !q.data) return;
      applyLook(id, q.data.look || {}, Date.parse(q.data.updated_at) || Date.now(), false);
    } catch (_) {}
  }
  function hookOpen() {
    var f = window.openConversation; if (typeof f !== 'function' || f.__vnLook) return;
    var w = function (conv) { try { var id = conv && typeof conv === 'object' ? conv.id : conv; if (typeof id === 'string') pullOne(id.toLowerCase()); } catch (_) {} return f.apply(this, arguments); };
    w.__vnLook = true; window.openConversation = w;
  }

  /* ---------- live updates ---------- */
  var chans = [];
  function listen(p, c) {
    try {
      chans.push(c.channel('vn-look-' + p.id).on('postgres_changes', { event: '*', schema: 'public', table: 'chat_look' }, function (pl) {
        var row = pl && pl.new; if (!row || !row.conversation_id) return;
        if (applyLook(row.conversation_id, row.look || {}, Date.parse(row.updated_at) || Date.now(), false) && row.updated_by !== p.id) toast('🎨 This chat’s look was changed to match.');
      }).subscribe());
      /* v108: the live settings channel is gone (one read when the app opens, saves go out when something changes). It cost a socket and re-applied settings mid-use. */
      if (false) chans.push(c.channel('vn-prefs-' + p.id).on('postgres_changes', { event: '*', schema: 'public', table: 'user_settings', filter: 'user_id=eq.' + p.id }, function (pl) {
        var row = pl && pl.new; if (!row || !row.prefs) return;
        if (!noMerge) { if (mergeRemoteRow(row)) { liveApply(); toast('Settings updated from your other device.'); } return; }   // v99: per setting, newest wins (our own echo is never newer)
        if (hashOf(JSON.stringify(row.prefs)) === rawGet(kHash(p))) return;       // our own save coming back
        if (isDirty(p)) return;                                                   // we are about to send newer changes
        if (applyPrefs(p, row.prefs, row.prefs_at)) { liveApply(); toast('Settings updated from your other device.'); }
      }).subscribe());
    } catch (_) {}
  }

  /* ---------- hook: any change of a synced key is noticed (no polling) ---------- */
  function note(k, removed, v) {
    try {
      var m = LOOKKEY.exec(k);
      if (m) { if (shareOn()) scheduleLook(m[2].toLowerCase()); return; }
      if (syncable(k)) { if (noteSetting(k, removed, v) && me()) schedulePush(); }
    } catch (_) {}
  }
  try {
    Storage.prototype.setItem = function (k, v) { var r = rawSet.apply(this, arguments); if (this === localStorage && !applying) note(String(k), false, v); return r; };
    Storage.prototype.removeItem = function (k) { var r = rawDel.apply(this, arguments); if (this === localStorage && !applying) note(String(k), true); return r; };
  } catch (_) {}

  /* ---------- 3. status reliability ---------- */
  function backOnline() { try { if (me() && typeof setOnline === 'function' && document.visibilityState !== 'hidden') setOnline(true); } catch (_) {} }
  window.addEventListener('pageshow', function (e) { if (e && e.persisted) backOnline(); });
  window.addEventListener('focus', backOnline);

  /* ---------- boot ---------- */
  var booted = false, tries = 0, visBound = false;
  function boot() {
    var p = me(), c = sb();
    if (!p || !c) { if (++tries < 400) setTimeout(boot, 1500); return; }
    if (booted) return; booted = true;
    var attempt = 0;
    (function first() {
      if (window.__vnSyncOnce) return; window.__vnSyncOnce = 1;       // v108: one settings read per app open (a failed read is retried below, a successful one never repeats)
      syncFull(p, c).then(function (ok) { if (ok) { pulled = true; return pullLooks(p, c); } window.__vnSyncOnce = 0; if (++attempt < 6) setTimeout(first, 20000 * attempt); }, function () { window.__vnSyncOnce = 0; if (++attempt < 6) setTimeout(first, 20000 * attempt); });
    })();
    listen(p, c); hookOpen();
    if (visBound) return; visBound = true;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { clearTimeout(pushT); push(false); }
      else { reloadIfPending(); }   /* v108: coming back to the app fetches nothing; looks are read once at start and per chat when it opens */
    });
  }
  setTimeout(boot, 1500);

  /* v97: sign-in / sign-out inside the same page. Before this, a second sign-in without a page reload never read the account's settings
     (boot only ran once), and logging out could lose a change made in the last 4 seconds. */
  async function flush() {
    var p = me(), c = sb(); if (!p || !c) return false;
    clearTimeout(pushT);
    for (var i = 0; i < 20 && pushing; i++) await new Promise(function (r) { setTimeout(r, 150); });
    var ok = true;
    if (pulled) ok = await push(false);
    try { for (var j = 0; j < localStorage.length; j++) { var m = /^vnm_look_dirty_(.+)$/.exec(localStorage.key(j) || ''); if (m) await pushLook(m[1]); } } catch (_) {}
    return ok;
  }
  function resetForLogout() {
    try { wset(K_OUT, String(stamp())); } catch (_) {}
    clearTimeout(pushT); for (var k in lookTimers) clearTimeout(lookTimers[k]);
    var c = sb(); chans.forEach(function (ch) { try { c && c.removeChannel(ch); } catch (_) {} }); chans = [];
    booted = false; pulled = false; pushing = false; needReload = false; tries = 0; lookSeen = {}; window.__vnSyncOnce = 0;
    try { sessionStorage.removeItem('vnm_prefs_reloaded'); sessionStorage.removeItem('vnm_look_toast'); } catch (_) {}
  }
  document.addEventListener('vn:logout', resetForLogout);
  document.addEventListener('vn:signed-in', function () { tries = 0; setTimeout(boot, 300); });

  window.VNSync = { flush: flush, meta: function () { return { mt: jget(K_MT, {}), dirty: jget(K_DIRTY, []), sig: jget(K_SIG, {}) }; }, pruneMeta: pruneMeta, mergeRemoteRow: mergeRemoteRow,  pullOne: pullOne, liveApply: liveApply, syncable: syncable, collect: collect, pushSettings: function () { return push(true); }, pushLook: pushLook, pullLooks: function () { var p = me(), c = sb(); return p && c ? pullLooks(p, c) : Promise.resolve(); }, readLook: readLook, applyLook: applyLook, rules: { KEEP: KEEP, SKIP: SKIP, DEVICE: DEVICE, LOOKKEY: LOOKKEY } };
})();
