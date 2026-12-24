/* =========================================================
   VNmessenger v42 - touch reliability, light view-state classes, message colours.
   1. Tap rescue: a tap that the browser lost because the list re-rendered under the finger is re-delivered.
   2. html.vn42-* classes replace expensive :has() selectors on the root.
   3. Message colours (mine / theirs), applied app-wide; per-chat looks from earlier versions still win inside a chat.
   No schema changes. localStorage only.
========================================================= */
(function () {
  'use strict';
  if (window.VN42) return;
  var doc = document, root = doc.documentElement;
  var $ = function (id) { return doc.getElementById(id); };
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var set = function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} };
  var del = function (k) { try { localStorage.removeItem(k); } catch (e) {} };

  /* (v43: the tap-rescue layer was removed: re-delivering a click could send a message or add a contact twice) */

  /* ---------------- 2. view-state classes ---------------- */
  var VIEWS = [['chatView', 'show', 'vn42-chat'], ['aiPage', 'active', 'vn42-ai'], ['profilePage', 'active', 'vn42-profile'], ['chatsPage', 'active', 'vn42-chats']];
  function sync() {
    VIEWS.forEach(function (v) { var el = $(v[0]); root.classList.toggle(v[2], !!(el && el.classList.contains(v[1]))); });
    root.classList.toggle('vn42-ask', !!$('vn28Ask'));
    var mu = $('vnmApp'); root.classList.toggle('vn42-music', !!(mu && !mu.hidden));
    root.classList.toggle('vn42-sheet', !!doc.querySelector('.vnp-sheet,.vn12-sheet-ov'));
  }
  var pend = 0;
  var queue = function () { if (pend) return; pend = requestAnimationFrame(function () { pend = 0; sync(); }); };
  function watch() {
    var mo = new MutationObserver(queue);
    VIEWS.forEach(function (v) { var el = $(v[0]); if (el && !el.__vn42) { el.__vn42 = 1; mo.observe(el, { attributes: true, attributeFilter: ['class'] }); } });
    new MutationObserver(queue).observe(doc.body, { childList: true });
    var mu = $('vnmApp'); if (mu) new MutationObserver(queue).observe(mu, { attributes: true, attributeFilter: ['hidden'] });  /* sheets / the backup card are appended to body */
    sync();
  }

  /* ---------------- 3. message colours ---------------- */
  var MINE = [
    ['Violet', '#7C3AED', '#B23ED6'], ['Blue', '#2F80ED', '#1257D8'], ['Sky', '#38BDF8', '#2563EB'], ['Teal', '#14B8A6', '#0E7C86'],
    ['Green', '#22C55E', '#15803D'], ['Lime', '#A3E635', '#4D9F1C'], ['Sunset', '#FF9A5A', '#F0446A'], ['Rose', '#FB7185', '#E11D48'],
    ['Gold', '#FBBF24', '#D97706'], ['Slate', '#64748B', '#334155'], ['Black', '#2B2B35', '#0F0F14']
  ];
  var THEIRS = [['Default', ''], ['White', '#FFFFFF'], ['Cloud', '#EEF1F6'], ['Mint', '#DDF5EA'], ['Sand', '#F6EBDD'], ['Lilac', '#ECE4FB'], ['Graphite', '#2A2C36'], ['Ink', '#1B1C24']];
  var lum = function (hex) { var h = String(hex).replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); var r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  function darker(hex, f) { var h = hex.replace('#', ''); var c = [0, 2, 4].map(function (i) { return Math.max(0, Math.round(parseInt(h.substr(i, 2), 16) * f)); }); return '#' + c.map(function (n) { return ('0' + n.toString(16)).slice(-2); }).join(''); }
  function readMine() { try { var o = JSON.parse(get('vn42_mine') || 'null'); if (o && /^#[0-9a-f]{6}$/i.test(o.a) && /^#[0-9a-f]{6}$/i.test(o.b)) return o; } catch (e) {} return null; }
  function applyBubbles() {
    var m = readMine(), t = get('vn42_theirs'), st = root.style;
    if (m) {
      st.setProperty('--vn-bubble-mine', 'linear-gradient(135deg,' + m.a + ' 0%,' + m.b + ' 100%)');
      st.setProperty('--vn-bubble-mine-text', lum(m.a) > 0.72 && lum(m.b) > 0.6 ? '#1b1b22' : '#fff');
    } else { st.removeProperty('--vn-bubble-mine'); st.removeProperty('--vn-bubble-mine-text'); }
    if (t && /^#[0-9a-f]{6}$/i.test(t)) {
      st.setProperty('--vn-bubble-theirs', t); st.setProperty('--vn-bubble-theirs-text', lum(t) > 0.55 ? '#16161d' : '#f4f4f8');
    } else { st.removeProperty('--vn-bubble-theirs'); st.removeProperty('--vn-bubble-theirs-text'); }
    /* v96: attributes the stylesheet keys on, so a chosen colour beats the app's fixed bubble rules (calls.css / chat-room.css use !important) */
    if (m) root.setAttribute('data-vn-mine', '1'); else root.removeAttribute('data-vn-mine');
    if (t && /^#[0-9a-f]{6}$/i.test(t)) root.setAttribute('data-vn-theirs', '1'); else root.removeAttribute('data-vn-theirs');
    try { doc.dispatchEvent(new CustomEvent('vn42:bubble')); } catch (e) {}
  }
  function setMine(a, b) { if (!a) del('vn42_mine'); else set('vn42_mine', JSON.stringify({ a: a, b: b || darker(a, .72) })); applyBubbles(); }
  function setTheirs(c) { if (!c) del('vn42_theirs'); else set('vn42_theirs', c); applyBubbles(); }
  function byName(n, list) { n = String(n || '').toLowerCase(); return list.filter(function (x) { return x[0].toLowerCase() === n; })[0] || null; }

  /* the settings block (used by Settings -> Chats) */
  function bubbleUI(onChange) {
    var box = doc.createElement('div'); box.className = 'vn42-bub';
    box.innerHTML = '<div class="vn42-bub-prev"><div class="t">Hey! Are we still on for tonight?</div><div class="m">Yes, see you at 8 🎉</div></div>' +
      '<div class="vn42-lab">Your messages</div><div class="vn42-sws" data-k="mine"></div>' +
      '<div class="vn42-lab">Their messages</div><div class="vn42-sws" data-k="theirs"></div>' +
      '<label class="vn42-custom"><span>Custom colour</span><input type="color" value="#7c3aed" aria-label="Custom message colour"></label>' +
      '<button type="button" class="vn42-reset">Reset colours</button>';
    var mineBox = box.querySelector('[data-k=mine]'), theirsBox = box.querySelector('[data-k=theirs]');
    MINE.forEach(function (c) { var b = doc.createElement('button'); b.type = 'button'; b.className = 'vn42-sw'; b.dataset.n = c[0]; b.title = c[0]; b.setAttribute('aria-label', c[0]); b.style.background = 'linear-gradient(135deg,' + c[1] + ',' + c[2] + ')'; mineBox.appendChild(b); });
    THEIRS.forEach(function (c) { var b = doc.createElement('button'); b.type = 'button'; b.className = 'vn42-sw'; b.dataset.n = c[0]; b.title = c[0]; b.setAttribute('aria-label', c[0]); b.style.background = c[1] || 'var(--surface)'; if (!c[1]) b.classList.add('auto'); theirsBox.appendChild(b); });
    function paint() {
      var m = readMine(), t = get('vn42_theirs');
      mineBox.querySelectorAll('.vn42-sw').forEach(function (b) { var c = byName(b.dataset.n, MINE); b.setAttribute('aria-pressed', String(!!m && m.a.toLowerCase() === c[1].toLowerCase())); });
      theirsBox.querySelectorAll('.vn42-sw').forEach(function (b) { var c = byName(b.dataset.n, THEIRS); b.setAttribute('aria-pressed', String(c[1] ? (t || '').toLowerCase() === c[1].toLowerCase() : !t)); });
      if (m) box.querySelector('input').value = m.a;
    }
    box.addEventListener('click', function (e) {
      var sw = e.target.closest('.vn42-sw');
      if (sw) { var host = sw.parentNode.dataset.k; if (host === 'mine') { var c = byName(sw.dataset.n, MINE); setMine(c[1], c[2]); } else { setTheirs(byName(sw.dataset.n, THEIRS)[1]); } paint(); if (onChange) onChange(); return; }
      if (e.target.closest('.vn42-reset')) { setMine(null); setTheirs(null); paint(); if (onChange) onChange(); }
    });
    box.querySelector('input').addEventListener('input', function (e) { setMine(e.target.value); paint(); });
    paint(); return box;
  }

  function boot() {
    applyBubbles();
    var n = 0, i = setInterval(function () { if ($('chatView') && $('aiPage')) { clearInterval(i); watch(); } else if (++n > 40) { clearInterval(i); watch(); } }, 250);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();

  window.VN42 = { bubbleUI: bubbleUI, setMine: setMine, setTheirs: setTheirs, applyBubbles: applyBubbles, MINE: MINE, THEIRS: THEIRS, byName: byName, sync: sync };
})();
