/* v145: Voice status - record up to 30 s that says how you are; friends tap to hear it. Lives 24 h, stored as one file per person
   (<your id>/voice_status.<ext> in the existing "vnmessenger" bucket), so no database change is needed. Open: VN135X.voiceStatus() */
(function () {
  'use strict';
  var W = window, D = document, X = W.VN135X = W.VN135X || {}, K = null, MAX = 30, DAY = 864e5;
  function k() { return K || (K = W.VN143); }
  function url(id, ext) { var c = k().sb(); return c.storage.from('vnmessenger').getPublicUrl(id + '/voice_status.' + ext).data.publicUrl; }
  var EXTS = ['webm', 'm4a', 'ogg'];
  async function lookup(id) {   /* -> { url, at } or null; newest of the known extensions that is under 24 h old */
    for (var i = 0; i < EXTS.length; i++) {
      try { var u = url(id, EXTS[i]), r = await fetch(u + '?t=' + Math.floor(Date.now() / 6e4), { method: 'HEAD', cache: 'no-store' }); if (!r.ok) continue; var at = Date.parse(r.headers.get('last-modified') || '') || Date.now(); if (Date.now() - at < DAY) return { url: u, at: at, ext: EXTS[i] }; } catch (e) {}
    }
    return null;
  }
  var rec = null, chunks = [], stream = null, timer = 0, audio = null;
  function stopRec() { timer = 0; try { rec && rec.state !== 'inactive' && rec.stop(); } catch (e) {} }
  function mimeOf() { var L = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']; for (var i = 0; i < L.length; i++) { try { if (MediaRecorder.isTypeSupported(L[i])) return L[i]; } catch (e) {} } return ''; }
  function play(u, btn) { try { if (audio) { audio.pause(); } audio = new Audio(u); audio.onended = function () { if (btn) btn.textContent = '▶'; }; audio.play(); if (btn) btn.textContent = '⏸'; } catch (e) { k().toast('Could not play that'); } }
  async function open() {
    var K1 = k(), me = K1.me(); if (!me) return K1.toast('Sign in first');
    var p = K1.panel('vn145Voice', 'Voice status'), mine = null, mode = 'idle', secs = 0;
    var back = function () { stopRec(); if (audio) audio.pause(); };
    p.onclose = back;
    async function paint() {
      var fr = []; try { fr = await K1.friends(); } catch (e) {}
      var found = await Promise.all(fr.slice(0, 40).map(function (f) { return lookup(f.id).then(function (v) { return v ? { f: f, v: v } : null; }); }));
      found = found.filter(Boolean).sort(function (a, b) { return b.v.at - a.v.at; });
      if (!p.alive()) return;
      p.set('<div class="vn145-vs"><p class="vn143-sub">Say how you are in up to ' + MAX + ' seconds. Friends can listen for 24 hours.</p>' +
        '<div class="vn145-vsme">' + (mode === 'rec' ? '<button type="button" class="vn145-rec on" data-a="stop">⏹</button><b>Recording… ' + secs + 's</b>' :
          '<button type="button" class="vn145-rec" data-a="rec" aria-label="Record voice status">🎙</button><b>' + (mine ? 'Your status is live' : 'Record your status') + '</b>' +
          (mine ? '<button type="button" class="vn145-mini" data-a="playme">▶</button><button type="button" class="vn145-mini" data-a="del">🗑</button>' : '')) + '</div>' +
        '<h4 class="vn144-h4">Friends</h4>' + (found.length ? K1.rows(found.map(function (x) { return { id: x.f.id, t: K1.esc(x.f.display_name || x.f.username), s: K1.ago ? K1.ago(x.v.at) : '', a: 'pf', av: K1.avatar ? K1.avatar(x.f) : '' }; })) : '<p class="vn143-sub">No friend has a voice status right now.</p>') + '</div>');
      p._found = found;
    }
    p.on(async function (a, n) {
      if (a === 'pf') { var h = (p._found || []).filter(function (x) { return x.f.id === n.dataset.id; })[0]; if (h) play(h.v.url, null); return; }
      if (a === 'playme' && mine) return play(mine.url + '?t=' + Date.now(), null);
      if (a === 'del') { try { await K1.sb().storage.from('vnmessenger').remove(EXTS.map(function (e) { return me.id + '/voice_status.' + e; })); } catch (e) {} mine = null; K1.toast('Voice status removed'); return paint(); }
      if (a === 'stop') return stopRec();
      if (a === 'rec') {
        if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') return K1.toast('Recording is not available here');
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return K1.toast('Allow the microphone to record'); }
        var mt = mimeOf(); chunks = []; rec = mt ? new MediaRecorder(stream, { mimeType: mt, audioBitsPerSecond: 48000 }) : new MediaRecorder(stream);
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = async function () {
          timer = 0; try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} mode = 'idle';
          var type = rec.mimeType || mt || 'audio/webm', blob = new Blob(chunks, { type: type }); if (blob.size < 1500 || secs < 1) { if (p.alive()) { K1.toast('Too short — hold on a little longer'); paint(); } return; }
          var ext = /mp4/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : 'webm';
          try { await K1.sb().storage.from('vnmessenger').remove(EXTS.filter(function (e) { return e !== ext; }).map(function (e) { return me.id + '/voice_status.' + e; })); } catch (e) {}
          var up = await K1.sb().storage.from('vnmessenger').upload(me.id + '/voice_status.' + ext, blob, { upsert: true, contentType: type.split(';')[0] });
          if (up.error) K1.toast('Could not save your voice status'); else { mine = { url: url(me.id, ext), at: Date.now() }; K1.toast('Voice status is live for 24 hours'); }
          if (p.alive()) paint();
        };
        secs = 0; mode = 'rec'; rec.start(); paint(); timer = 1; (function tk() { if (timer !== 1) return; setTimeout(function () { if (timer !== 1) return; secs++; if (secs >= MAX) return stopRec(); var b = p.el.querySelector('.vn145-vsme b'); if (b) b.textContent = 'Recording… ' + secs + 's'; tk(); }, 1000); })();
      }
    });
    p.set('<p class="vn143-sub">Loading…</p>'); lookup(me.id).then(function (v) { mine = v; paint(); }, paint);
  }
  X.voiceStatus = open;
})();
