/* VNmessenger v53 — optional backup AI gateway.
   Any OpenAI-compatible router works (FreeLLMAPI, OmniRoute, LiteLLM, a local Ollama, ...): set its address,
   key and model in Settings → AI assistant. It is used ONLY when the built-in Supabase AI function fails
   (offline function, quota, timeout), so normal use costs nothing extra. The key stays on this device
   (localStorage); it is never sent to Supabase. The router must allow this site in CORS, and be served over
   https (or be http://localhost). */
(function () {
  'use strict';
  if (window.VNGateway) return;
  var K = 'vn_ai_gw';
  function cfg() { try { return JSON.parse(localStorage.getItem(K) || '{}') || {}; } catch (e) { return {}; } }
  function save(c) { try { localStorage.setItem(K, JSON.stringify(c)); } catch (e) {} }
  function base(u) {
    u = String(u || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(u)) return '';
    if (/^http:\/\//i.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(u)) return '';
    return /\/v1$/.test(u) ? u : u + '/v1';
  }
  function enabled() { var c = cfg(); return !!(c.on && base(c.url)); }
  async function ask(prompt, signal, opts) {
    var c = cfg(), b = base(c.url); if (!b) throw new Error('GW_NOT_SET');
    var ctl = new AbortController(), t = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, (opts && opts.timeout) || 30000);
    if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', function () { try { ctl.abort(); } catch (e) {} }, { once: true }); }
    try {
      var h = { 'Content-Type': 'application/json' }; if (c.key) h.Authorization = 'Bearer ' + c.key;
      var r = await fetch(b + '/chat/completions', { method: 'POST', signal: ctl.signal, headers: h,
        body: JSON.stringify({ model: c.model || 'auto', messages: [{ role: 'user', content: String(prompt) }], temperature: 0.6, stream: false }) });
      if (!r.ok) throw new Error('GW_HTTP_' + r.status);
      var j = await r.json(), txt = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      txt = String(txt || '').trim(); if (!txt) throw new Error('GW_EMPTY');
      return txt;
    } finally { clearTimeout(t); }
  }
  function wrap() {
    if (typeof window.callAI === 'function' && !window.callAI.__gw) {
      var o1 = window.callAI, w1 = async function (p) {
        try { return await o1.apply(this, arguments); }
        catch (e) { if (!enabled()) throw e; try { return await ask(p); } catch (_) { throw e; } }
      }; w1.__gw = 1; window.callAI = w1;
    }
    if (typeof window.callAIStream === 'function' && !window.callAIStream.__gw) {
      var o2 = window.callAIStream, w2 = async function (prompt, onDelta, signal, image) {
        try { return await o2.apply(this, arguments); }
        catch (e) {
          if (!enabled() || image || (signal && signal.aborted) || (e && e.partial)) throw e;
          try { var t = await ask(prompt, signal); onDelta(t); return t; } catch (_) { throw e; }
        }
      }; w2.__gw = 1; window.callAIStream = w2;
    }
  }
  wrap(); document.addEventListener('DOMContentLoaded', wrap); setTimeout(wrap, 1500);
  window.VNGateway = {
    enabled: enabled, ask: ask,
    get: function () { var c = cfg(); return { on: !!c.on, url: c.url || '', key: c.key || '', model: c.model || '' }; },
    set: function (patch) { var c = cfg(); Object.keys(patch || {}).forEach(function (k) { c[k] = patch[k]; }); save(c); return this.get(); },
    valid: function (u) { return !!base(u); },
    test: async function () { var t0 = Date.now(); await ask('Reply with the single word: ok', null, { timeout: 15000 }); return Date.now() - t0; }
  };
})();
