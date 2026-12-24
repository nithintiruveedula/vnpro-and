/* =========================================================
   VNmessenger v75 pass 2 (plan75 S1) — boot guard.
   Runs right after the Supabase library script and BEFORE app.js. If the library did not load (blocked or offline CDN) we
   (a) hand app.js an inert client so nothing throws, (b) tell init() not to touch the stored session, and
   (c) show a Reload card. A signed-in person is never sent to a blank screen or the login form.
========================================================= */
(function () {
  'use strict';
  if (window.supabase && typeof window.supabase.createClient === 'function') return;
  window.__vnNoSupabase = true;
  const inert = function () {};
  const mk = () => new Proxy(inert, { get: (_t, k) => (k === 'then' || k === Symbol.toPrimitive ? undefined : mk()), apply: () => mk() });
  window.supabase = { createClient: () => mk() };
  if (window.__vnBootCard) window.__vnBootCard();
})();
