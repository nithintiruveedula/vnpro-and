/* =========================================================
   VNmessenger v76 (plan75 4C-17) - Settings profiles (Work / Night / Travel ...).
   A profile is a saved copy of the display and behaviour preferences in VNX.DEFAULTS (never lock/PIN keys). "Apply" switches them at once.
   Stored on this device (localStorage vn_profiles). Unknown keys and wrong types are dropped on apply, so a hand-edited profile cannot write anything else.
========================================================= */
(function () {
  'use strict';
  const W = window; if (W.VNProfiles) return;
  const KEY = 'vn_profiles', MAX = 6, BLOCK = /lock|pin|pass|token|secret/i;
  const X = () => W.VNX;
  const toast = m => { try { (W.showToast || function () {})(m); } catch (_) {} };
  function allowed() { const x = X(); if (!x || !x.DEFAULTS) return []; return Object.keys(x.DEFAULTS).filter(k => !BLOCK.test(k)); }
  function sameType(a, b) { return a === null || b === null || typeof a === typeof b; }
  function load() { try { const o = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(o) ? o.filter(p => p && typeof p.name === 'string' && p.values && typeof p.values === 'object').slice(0, MAX) : []; } catch (_) { return []; } }
  function store(list) { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); return true; } catch (_) { return false; } }
  const cleanName = n => String(n == null ? '' : n).replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  function list() { return load().map(p => p.name); }
  function save(name) {
    const n = cleanName(name); if (!n) return { ok: false, reason: 'name' };
    const L = load(), i = L.findIndex(p => p.name.toLowerCase() === n.toLowerCase());
    if (i < 0 && L.length >= MAX) return { ok: false, reason: 'full' };
    const values = {}; allowed().forEach(k => { const v = X().get(k); if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) values[k] = v; });
    const p = { name: n, values }; if (i >= 0) L[i] = p; else L.push(p);
    return { ok: store(L), name: n, keys: Object.keys(values).length };
  }
  function apply(name) {
    const p = load().find(q => q.name.toLowerCase() === String(name).toLowerCase()); if (!p) return { ok: false, applied: 0 };
    const ok = new Set(allowed()), D = X().DEFAULTS; let n = 0;
    Object.keys(p.values).forEach(k => { if (!ok.has(k) || !sameType(D[k], p.values[k])) return; try { X().set(k, p.values[k]); n++; } catch (_) {} });
    return { ok: true, applied: n };
  }
  function remove(name) { const L = load().filter(p => p.name.toLowerCase() !== String(name).toLowerCase()); return store(L); }

  function askName() {
    return new Promise(res => {
      const w = document.createElement('div'); w.className = 'vns-meter-sheet vns-prof-sheet';
      w.innerHTML = '<div class="vns-meter-title">Save current settings as</div>';
      const i = document.createElement('input'); i.type = 'text'; i.maxLength = 24; i.placeholder = 'Work, Night, Travel'; i.setAttribute('aria-label', 'Profile name'); i.className = 'vns-prof-input';
      const bt = document.createElement('div'); bt.className = 'vns-meter-actions';
      const c = document.createElement('button'); c.type = 'button'; c.textContent = 'Cancel';
      const s = document.createElement('button'); s.type = 'button'; s.textContent = 'Save';
      const done = v => { w.remove(); res(v); };
      c.onclick = () => done(null); s.onclick = () => done(i.value);
      bt.append(c, s); w.append(i, bt); document.body.append(w); setTimeout(() => i.focus(), 30);
    });
  }
  async function saveFlow() {
    const n = await askName(); if (n == null) return;
    const r = save(n);
    toast(r.ok ? 'Saved profile "' + r.name + '".' : r.reason === 'full' ? 'You can keep up to ' + MAX + ' profiles. Delete one first.' : 'Type a name first.');
    rebuild();
  }
  let host = null;
  function rebuild() {
    if (!host) return;
    host.textContent = '';
    list().forEach(n => {
      const r = document.createElement('div'); r.className = 'vns-prof-row';
      const a = document.createElement('button'); a.type = 'button'; a.className = 'vns-prof-apply'; a.textContent = 'Use "' + n + '"';
      a.onclick = () => { const o = apply(n); toast(o.ok ? '"' + n + '" applied.' : 'Profile not found.'); };
      const d = document.createElement('button'); d.type = 'button'; d.className = 'vns-prof-del'; d.textContent = 'Delete'; d.setAttribute('aria-label', 'Delete profile ' + n);
      d.onclick = () => { remove(n); rebuild(); };
      r.append(a, d); host.append(r);
    });
  }
  function settings() {
    if (!W.VNSettings || !VNSettings.inject || !X()) return false;
    host = document.createElement('div'); host.className = 'vns-prof-list';
    const ok = VNSettings.inject('appearance', { heading: 'Profiles', marker: 'profiles', keywords: 'profile work night travel preset switch settings',
      rows: [VNSettings.rowEl({ icon: 'palette', title: 'Save current settings as a profile', sub: 'Keep your display and behaviour choices under a name, up to ' + MAX, end: '›', onClick: saveFlow })] });
    if (ok) { try { const row = document.querySelector('.vns-page[data-page="appearance"] .vns-row:last-of-type'); (row && row.parentNode || document.body).append(host); } catch (_) {} rebuild(); }
    return !!ok;
  }
  W.VNProfiles = { list, save, apply, remove, allowed, saveFlow };
  if (W.VN && VN.when) VN.when(settings, function () {}, { max: 30000 }); else settings();
})();
