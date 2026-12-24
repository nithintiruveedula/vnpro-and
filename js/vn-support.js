/* =========================================================
   VNmessenger v75 (plan75 F2, F3, F12, F13) - "the app feels stuck" tools, all in Settings:
     Storage and data > Fix problems        (F2: clear cached shelves, rebuild chat list, refresh app files, reset music queue)
     About > Report a problem               (F12: shows the last 20 error lines, copy / share; nothing is sent automatically)
     Advanced > Diagnostics                 (F13: slowest scripts, live observers and timers)
     Advanced > Safe mode                   (F3: restart with extra features off; the banner has "Leave safe mode")
   No timers. Text from errors is escaped before it is shown.
========================================================= */
(function () {
  'use strict';
  if (window.VNSupport) return;
  const W = window;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, t) => { try { (W.showToast || W.toast || function () {})(m, t); } catch (_) {} };

  /* ---------- F2: Fix problems ---------- */
  const SKIP = 'Not available on this screen';
  const steps = [
    { id: 'shelves', label: 'Cached music shelves', run: async () => {
      let n = 0;
      [W.localStorage, W.sessionStorage].forEach(st => { try { const ks = []; for (let i = 0; i < st.length; i++) { const k = st.key(i); if (k && k.indexOf('vn_saavn_') === 0) ks.push(k); } ks.forEach(k => { st.removeItem(k); n++; }); } catch (_) {} });
      return n ? 'Cleared ' + n : 'Nothing to clear';
    } },
    { id: 'chatlist', label: 'Chat list', run: async () => {
      if (typeof W.loadConversations !== 'function') return SKIP;
      await W.loadConversations(); return 'Rebuilt';
    } },
    { id: 'sw', label: 'App files (service worker)', run: async () => {
      if (!('serviceWorker' in navigator)) return 'This browser has no service worker';
      /* register() with the same URL only checks for a newer version; it never drops the push subscription (unregister would) */
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      try { await reg.update(); } catch (_) {}
      return 'Checked for a newer version';
    } },
    { id: 'queue', label: 'Music queue', run: async () => {
      try { if (W.VNMusic && VNMusic.stop) VNMusic.stop(); } catch (_) {}
      try { W.localStorage.removeItem('vn_music_q'); } catch (_) {}
      return 'Reset';
    } }
  ];
  async function fixProblems() {
    const out = [];
    for (const s of steps) {
      let line;
      try { line = await s.run(); } catch (e) { line = 'Failed: ' + String((e && e.message) || e).slice(0, 80); }
      out.push({ id: s.id, label: s.label, result: line });
    }
    return out;
  }
  function showResults(rows) {
    if (!(W.VNUI && VNUI.sheet)) { toast(rows.map(r => r.label + ': ' + r.result).join('. ')); return; }
    VNUI.sheet({ title: 'Fix problems', render: (body, done) => {
      body.innerHTML = rows.map(r => '<div class="vns-row is-static" data-fix="' + esc(r.id) + '"><span class="vns-txt"><span class="vns-title">' + esc(r.label) + '</span><span class="vns-sub">' + esc(r.result) + '</span></span></div>').join('')
        + '<p class="vns-note">Still stuck? Use Advanced > Safe mode, or log out and back in.</p>';
    } });
  }

  /* ---------- F12: Report a problem ---------- */
  /* error text can echo URLs or headers: hide anything that looks like a secret before it is shown or shared */
  const scrub = t => String(t == null ? '' : t)
    .replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}/g, '[hidden]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [hidden]')
    .replace(/(token|apikey|api_key|key|secret|password|passwd|authorization)(["'\s:=]+)[^\s"',;|&]+/gi, '$1$2[hidden]');
  function errorLines() {
    let list = []; try { list = (W.VNPro && VNPro.errors && VNPro.errors()) || []; } catch (_) {}
    return list.slice(-20).map(e => {
      const t = new Date(e.t || 0); const hh = isNaN(t) ? '' : t.toISOString().slice(11, 19);
      return scrub(hh + ' [' + String(e.s || '?').slice(0, 12) + '] ' + String(e.m || '').slice(0, 200) + (e.x ? ' (' + String(e.x).slice(0, 60) + ')' : '') + (e.n > 1 ? ' x' + e.n : ''));
    });
  }
  async function shellVersion() { try { const ks = (W.caches && await caches.keys()) || []; return ks.filter(k => /^vnmessenger-shell/.test(k)).sort().pop() || 'unknown'; } catch (_) { return 'unknown'; } }
  async function buildReport() {
    const lines = errorLines();
    const head = ['VNmessenger problem report', 'Version: ' + await shellVersion(), 'Safe mode: ' + (W.__vnSafe ? 'yes' : 'no'), 'Online: ' + (navigator.onLine === false ? 'no' : 'yes'),
      'Screen: ' + W.innerWidth + 'x' + W.innerHeight, 'Browser: ' + String(navigator.userAgent || '').slice(0, 120), 'Errors (last ' + lines.length + '):'];
    return head.concat(lines.length ? lines : ['(none recorded)']).join('\n');
  }
  async function reportSheet() {
    const text = await buildReport();
    if (!(W.VNUI && VNUI.sheet)) return text;
    await VNUI.sheet({ title: 'Report a problem', render: (body, done) => {
      body.innerHTML = '<p class="vns-note">This is everything that will be shared. It has no password, token or message text of yours, but error lines can mention names of screens. Nothing is sent unless you tap Copy or Share.</p><pre class="vns-report"></pre>'
        + '<div class="vns-actions"><button type="button" class="primary-btn" data-a="copy">Copy report</button><button type="button" class="secondary-btn" data-a="share">Share</button></div>';
      body.querySelector('pre').textContent = text;
      body.querySelector('[data-a="copy"]').addEventListener('click', async () => { try { await navigator.clipboard.writeText(text); toast('Report copied.'); } catch (_) { toast('Could not copy. Select the text and copy it.'); } });
      const sh = body.querySelector('[data-a="share"]'); if (!navigator.share) sh.hidden = true;
      sh.addEventListener('click', () => { try { navigator.share({ title: 'VNmessenger problem report', text }); } catch (_) {} });
    } });
    return text;
  }

  /* ---------- F13: diagnostics ---------- */
  function scriptTimes() {
    try {
      return performance.getEntriesByType('resource').filter(r => /\.js(\?|$)/.test(r.name)).map(r => ({ file: r.name.split('/').pop().split('?')[0], ms: Math.round(r.duration), kb: Math.round((r.transferSize || r.encodedBodySize || 0) / 1024) }))
        .sort((a, b) => b.ms - a.ms);
    } catch (_) { return []; }
  }
  function diagnostics() {
    const obs = W.VNPerf && VNPerf.observers ? VNPerf.observers() : { total: 0, byFile: {} };
    const tim = W.VNPerf && VNPerf.timers ? VNPerf.timers() : { total: 0, byFile: {} };
    const sc = scriptTimes();
    return { scripts: sc, scriptCount: sc.length, observers: obs, timers: tim, safe: !!W.__vnSafe };
  }
  const top = (by, n) => Object.keys(by).map(k => [k, by[k]]).sort((a, b) => b[1] - a[1]).slice(0, n);
  function diagnosticsSheet() {
    const d = diagnostics();
    if (!(W.VNUI && VNUI.sheet)) return d;
    VNUI.sheet({ title: 'Diagnostics', render: body => {
      const li = (a, f) => a.map(f).join('') || '<div class="vns-sub">none</div>';
      body.innerHTML = '<p class="vns-note">Counts are for this session on this device.</p>'
        + '<div class="vns-heading">Slowest scripts (' + d.scriptCount + ' loaded)</div>' + li(d.scripts.slice(0, 10), s => '<div class="vns-row is-static"><span class="vns-txt"><span class="vns-title">' + esc(s.file) + '</span><span class="vns-sub">' + s.ms + ' ms, ' + s.kb + ' KB</span></span></div>')
        + '<div class="vns-heading">Live observers (' + d.observers.total + ')</div>' + li(top(d.observers.byFile, 6), x => '<div class="vns-row is-static"><span class="vns-txt"><span class="vns-title">' + esc(x[0]) + '</span><span class="vns-sub">' + x[1] + '</span></span></div>')
        + '<div class="vns-heading">Live timers (' + d.timers.total + ')</div>' + li(top(d.timers.byFile, 6), x => '<div class="vns-row is-static"><span class="vns-txt"><span class="vns-title">' + esc(x[0]) + '</span><span class="vns-sub">' + x[1] + '</span></span></div>');
    } });
    return d;
  }

  /* ---------- Settings rows ---------- */
  function settings() {
    if (!W.VNSettings || !VNSettings.inject) return false;
    const R = o => VNSettings.rowEl(Object.assign({ end: '›' }, o));
    const a = VNSettings.inject('storage', { heading: 'Fix problems', marker: 'fixprob', keywords: 'stuck frozen slow broken repair reset cache',
      rows: [R({ icon: 'reset', title: 'Fix problems', sub: 'Clears cached shelves, rebuilds the chat list, checks for a newer version and resets the music queue. Your messages are not touched',
        onClick: async () => { const rows = await fixProblems(); showResults(rows); } })] });
    const b = VNSettings.inject('about', { heading: 'Help', marker: 'report', keywords: 'bug problem feedback error log',
      rows: [R({ icon: 'info', title: 'Report a problem', sub: 'See the last error lines and copy or share them', onClick: () => { reportSheet(); } })] });
    const c = VNSettings.inject('advanced', { heading: 'Troubleshooting', marker: 'trouble', keywords: 'safe mode diagnostics scripts timers observers slow',
      rows: [
        R({ icon: 'gauge', title: 'Diagnostics', sub: 'Slowest scripts, live observers and timers', onClick: () => diagnosticsSheet() }),
        R({ icon: 'lock', title: W.__vnSafe ? 'Leave safe mode' : 'Restart in safe mode', sub: W.__vnSafe ? 'Back to the full app' : 'Loads only chat. If the app keeps breaking, use this and tell us what still fails',
          onClick: async () => {
            if (W.__vnSafe) return VNRecover.leaveSafe();
            const ok = W.VNUI && VNUI.confirm ? await VNUI.confirm({ title: 'Restart in safe mode?', message: 'Music, Stories, Together, Jarvis and extra Settings are off until you leave safe mode or close the app.', confirmText: 'Restart' }) : true;
            if (ok && W.VNRecover) VNRecover.enterSafe();
          } })
      ] });
    return !!(a && b && c);
  }

  W.VNSupport = { scrub, fixProblems, steps, buildReport, errorLines, diagnostics, scriptTimes, reportSheet, diagnosticsSheet };
  const start = () => { settings(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
