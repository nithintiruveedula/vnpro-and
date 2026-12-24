/* =========================================================
   VNmessenger v75 (plan75 F1 + 4C-21) - connection status strip.
   One thin strip under the Chats header (and the chat header): hidden when all is well.
   "Offline - 3 messages waiting" | "3 messages waiting [Send now]" | "Reconnecting...".
   Inputs: window online/offline, document "vn:outbox" {count} and "vn:realtime" {up} (both fired by app.js), VNOutbox.count/flush.
   No timer. The setting "connStrip" (Chats > Show connection status) switches it off.
========================================================= */
(function () {
  'use strict';
  if (window.VNConnStrip) return;
  const prefOf = (k, d) => { try { const X = window.VNX, v = X && X.get && X.get(k); return v == null ? d : v; } catch (_) { return d; } };
  const strips = []; let waiting = 0, rtDown = false, wasDown = false, backT = 0, backUntil = 0;

  function offline() { try { return navigator.onLine === false; } catch (_) { return false; } }
  function build() {
    const d = document.createElement('div'); d.className = 'vn-conn-strip'; d.hidden = true; d.setAttribute('role', 'status'); d.setAttribute('aria-live', 'polite');
    return d;
  }
  function mount() {
    const pairs = [['#chatsPage', '.page-header'], ['#chatView', '.chat-header']];
    pairs.forEach(([host, after]) => {
      const h = document.querySelector(host); if (!h || h.querySelector(':scope > .vn-conn-strip')) return;
      const s = build(), a = h.querySelector(':scope > ' + after);
      if (a) a.after(s); else h.prepend(s);
      strips.push(s);
    });
  }
  const plural = n => n + (n === 1 ? ' message waiting' : ' messages waiting');
  function render() {
    mount();
    let msg = '', cls = '', btn = false;
    const down = offline() || rtDown; if (wasDown && !down && !waiting) { backUntil = Date.now() + 2600; clearTimeout(backT); backT = setTimeout(render, 2700); } wasDown = down;
    if (prefOf('connStrip', true) === false) msg = '';
    else if (offline()) { msg = waiting ? 'Offline - ' + plural(waiting) : 'Offline'; cls = 'is-offline'; }
    else if (waiting) { msg = plural(waiting); btn = true; }
    else if (rtDown) { msg = 'Reconnecting...'; cls = 'is-reconnecting'; }
    else if (Date.now() < backUntil) { msg = 'Back online'; cls = 'is-back'; }   /* v129: a short green confirmation */
    strips.forEach(s => {
      s.hidden = !msg; s.className = 'vn-conn-strip' + (cls ? ' ' + cls : '');
      s.textContent = msg;
      if (btn) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Send now';
        b.addEventListener('click', () => { try { Promise.resolve(window.VNOutbox && VNOutbox.flush()).catch(() => {}); } catch (_) {} });
        s.append(b);
      }
    });
  }
  async function refreshCount() { try { waiting = window.VNOutbox ? await VNOutbox.count() : 0; } catch (_) { waiting = 0; } render(); }

  window.addEventListener('online', () => { refreshCount(); });
  window.addEventListener('offline', render);
  document.addEventListener('vn:outbox', e => { waiting = (e.detail && e.detail.count) || 0; render(); });
  document.addEventListener('vn:realtime', e => { rtDown = !(e.detail && e.detail.up); render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshCount(); });
  if (window.VNX && VNX.onChange) VNX.onChange(render);

  function settings() {
    if (!window.VNSettings || !VNSettings.inject) return false;
    return VNSettings.inject('chats', {
      heading: 'Connection', marker: 'connstrip', keywords: 'offline reconnecting outbox waiting send now status',
      rows: [VNSettings.toggle({ icon: 'bolt', title: 'Show connection status', sub: 'A thin bar when you are offline, reconnecting, or messages are waiting to send',
        get: () => prefOf('connStrip', true) !== false, set: v => { try { VNX.set('connStrip', !!v); } catch (_) { return false; } render(); return true; } })]
    });
  }
  window.VNConnStrip = { render, refresh: refreshCount };
  const start = () => { settings(); refreshCount(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
