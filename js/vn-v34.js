/* =========================================================
   VNmessenger v34 — speed & animation preferences
   · perf: auto / full / lite (Battery saver). Auto goes lite on weak phones (≤3 GB RAM, ≤4 cores), Data Saver, or battery ≤ 20 % and not charging.
   · anim: on / off (app animations)      · mood: on / off (music mood animations)      · player: move / static (music bar)
   · Also: animations pause while the app is in the background, images added later are lazy + async-decoded,
     and heavy work (analysis, ambience) can ask VN34.lite() / VN34.idle() to stay out of the way.
   No network. One localStorage key (vn34_prefs). Loaded early so Settings and the music player can use it.
   ========================================================= */
(() => {
  'use strict';
  if (window.VN34) return;
  const KEY = 'vn34_prefs', root = document.documentElement, bus = new EventTarget();
  const D = { perf: 'auto', anim: 'on', mood: 'on', player: 'static', dockStyle: 'pill', dockPos: 'off', dockProg: 'on' };   /* v129: dockStyle bar|compact|pill|vinyl|glass, dockPos (inside a chat) above|top|off, dockProg on|off */
  const P = Object.assign({}, D);
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k in D) if (typeof s[k] === 'string') P[k] = s[k]; } catch (_) {}
  try { if (!localStorage.getItem('vn131_dock')) { P.dockStyle = 'pill'; P.dockPos = 'off'; localStorage.setItem('vn131_dock', '1'); localStorage.setItem(KEY, JSON.stringify(P)); } } catch (_) {}   /* v131: everyone moves to the pill dock, not shown in chats */
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (_) {} };
  let battLow = false;
  const weak = () => !!((navigator.deviceMemory && navigator.deviceMemory <= 3) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || (navigator.connection && navigator.connection.saveData));
  const lite = () => P.perf === 'lite' || (P.perf === 'auto' && (weak() || battLow));
  function apply() {
    root.dataset.vnPerf = lite() ? 'lite' : 'full'; root.dataset.vnAnim = P.anim; root.dataset.vnMoodAnim = P.mood;
    root.dataset.vnDockStyle = P.dockStyle; root.dataset.vnDockProg = P.dockProg; root.dataset.vnDockPos = P.dockPos;
    if (document.body) document.body.classList.toggle('vnm-static-player', P.player === 'static');
    bus.dispatchEvent(new CustomEvent('change'));
  }
  const get = k => P[k];
  const set = (k, v) => { if (!(k in D)) return false; P[k] = String(v); save(); apply(); return true; };
  const idle = (fn, ms) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: ms || 1500 }) : setTimeout(fn, 60));

  apply();
  if (document.body) apply(); else document.addEventListener('DOMContentLoaded', apply, { once: true });
  try { if (navigator.getBattery) navigator.getBattery().then(b => { const f = () => { const low = !b.charging && b.level <= .2; if (low !== battLow) { battLow = low; apply(); } }; b.addEventListener('levelchange', f); b.addEventListener('chargingchange', f); f(); }).catch(() => {}); } catch (_) {}

  /* background tab / screen off: stop every CSS animation (nothing is painted anyway, this saves the compositor work) */
  const vis = () => root.classList.toggle('vn-hidden', document.hidden);
  document.addEventListener('visibilitychange', vis); vis();

  /* images added later: lazy + async decode (batched, one pass per frame) */
  let q = [], sched = 0;
  const flush = () => { sched = 0; const list = q; q = []; for (const n of list) { if (!n.isConnected) continue; const imgs = n.tagName === 'IMG' ? [n] : n.querySelectorAll ? n.querySelectorAll('img:not([loading])') : []; for (const im of imgs) { if (im.hasAttribute('loading') || im.complete || im.closest('[data-eager], #vnmNP, .story-viewer, .vnst-view')) continue; im.loading = 'lazy'; im.decoding = 'async'; } } };
  const start = () => { try { new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) q.push(n); if (q.length && !sched) sched = requestAnimationFrame(flush); }).observe(document.body, { childList: true, subtree: true }); } catch (_) {} };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });

  window.VN34 = { get, set, lite, idle, on: f => bus.addEventListener('change', f), off: f => bus.removeEventListener('change', f), prefs: () => Object.assign({}, P) };
})();
