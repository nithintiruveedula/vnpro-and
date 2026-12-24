/* =========================================================
   VNmessenger v76 (plan75 4C-16) - Settings > Storage and data > "Today's use".
   Shows what THIS device used today against limits the admin can set (app_config.limits.meter_db / meter_rt / meter_mb / meter_ai).
   Counting lives in vn-perf.js (VNMeter). No timer: the page is drawn when opened; a toast appears once a day per item at 80 %.
========================================================= */
(function () {
  'use strict';
  if (window.VNDataMeter) return;
  const prefOf = (k, d) => { try { const X = window.VNX, v = X && X.get && X.get(k); return v == null ? d : v; } catch (_) { return d; } };
  const toast = m => { try { (window.showToast || window.toast || function () {})(m); } catch (_) {} };
  const ROWS = [
    ['db', 'Database requests', s => String(s.db), s => String(s.limits.db)],
    ['rt', 'Live messages received', s => String(s.rt), s => String(s.limits.rt)],
    ['mb', 'Data downloaded', s => s.mb + ' MB', s => s.limits.mb + ' MB'],
    ['ai', 'AI calls', s => String(s.ai), s => String(s.limits.ai)]
  ];
  function card() {
    const s = window.VNMeter ? VNMeter.snapshot() : null;
    const box = document.createElement('div'); box.className = 'vns-meter';
    if (!s) { box.textContent = 'Not available.'; return box; }
    ROWS.forEach(([k, label, used, lim]) => {
      const p = Math.min(100, s.percent[k]);
      const r = document.createElement('div'); r.className = 'vns-meter-row' + (s.percent[k] >= 80 ? ' is-high' : '');
      r.setAttribute('data-meter', k);
      const t = document.createElement('div'); t.className = 'vns-meter-top';
      const a = document.createElement('span'); a.textContent = label;
      const b = document.createElement('span'); b.textContent = used(s) + ' of ' + lim(s);
      t.append(a, b);
      const bar = document.createElement('div'); bar.className = 'vns-meter-bar'; bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuenow', String(p)); bar.setAttribute('aria-label', label);
      const f = document.createElement('i'); f.style.width = p + '%'; bar.append(f);
      r.append(t, bar); box.append(r);
    });
    const n = document.createElement('div'); n.className = 'vns-meter-note';
    n.textContent = 'This counts only this device, since midnight. Downloads are a minimum (only sizes the server reports). Limits are set by the admin.';
    box.append(n);
    return box;
  }
  function sheet() {
    const old = document.querySelector('.vns-meter-sheet'); if (old) old.remove();
    const wrap = document.createElement('div'); wrap.className = 'vns-meter-sheet';
    const h = document.createElement('div'); h.className = 'vns-meter-title'; h.textContent = "Today's use";
    const c = card();
    const bt = document.createElement('div'); bt.className = 'vns-meter-actions';
    const reset = document.createElement('button'); reset.type = 'button'; reset.textContent = 'Reset counters';
    reset.addEventListener('click', () => { try { VNMeter.reset(); } catch (_) {} const nc = card(); c.replaceWith(nc); });
    const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Close'; close.addEventListener('click', () => wrap.remove());
    bt.append(reset, close); wrap.append(h, c, bt); document.body.append(wrap);
    return wrap;
  }
  document.addEventListener('vn:meter-warn', e => {
    if (prefOf('dataMeterAlerts', true) === false) return;
    const k = e.detail && e.detail.kind; const row = ROWS.find(r => r[0] === k);
    toast((row ? row[1] : 'Data') + ': ' + (e.detail.percent || 80) + '% of today\'s limit used');
  });
  function settings() {
    if (!window.VNSettings || !VNSettings.inject) return false;
    return VNSettings.inject('storage', {
      heading: "Today's use", marker: 'datameter', keywords: 'data usage requests realtime megabytes ai quota limit meter',
      rows: [
        VNSettings.rowEl({ icon: 'gauge', title: "Today's use", sub: 'Database requests, live messages, downloads and AI calls on this device', end: '›', onClick: () => { sheet(); } }),
        VNSettings.toggle({ icon: 'bolt', title: 'Warn me at 80%', sub: 'A short message when one of today\'s counters passes 80% of its limit',
          get: () => prefOf('dataMeterAlerts', true) !== false, set: v => { try { VNX.set('dataMeterAlerts', !!v); } catch (_) { return false; } return true; } })
      ]
    });
  }
  window.VNDataMeter = { sheet, card };
  const start = () => { settings(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
