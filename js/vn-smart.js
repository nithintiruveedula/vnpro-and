/* VNmessenger v11 — on-device "smart" helpers.
   Catch me up (#2), unanswered questions (#6), promise reminders (#5).
   100% local: no Supabase requests, no AI calls, nothing leaves the phone.
   Defensive on purpose: every entry point is wrapped, it only reads app state. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const safe = fn => { try { return fn(); } catch (e) { console.warn('[VN smart]', e); return null; } };
  const DAY = 86400000;
  const ENABLED_KEY = 'vn.smart.enabled';
  const enabled = () => localStorage.getItem(ENABLED_KEY) !== '0';

  const me = () => (typeof currentProfile !== 'undefined' ? currentProfile : null);
  const conv = () => (typeof currentConversation !== 'undefined' ? currentConversation : null);
  const msgs = () => (typeof currentMessages !== 'undefined' && Array.isArray(currentMessages) ? currentMessages : []);
  const toast = t => safe(() => typeof showToast === 'function' && showToast(t));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ts = m => Date.parse(m.created_at) || 0;
  const text = m => (m.is_deleted ? '' : String(m.content || ''));
  const seenKey = id => `vn.smart.seen.${me()?.id}.${id}`;
  const promKey = () => `vn.smart.promises.${me()?.id}`;
  const load = k => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch (e) { return []; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  /* ---------------- promise detection ---------------- */
  const strip = s => String(s || '').toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const COMMIT = /\b(i['’]?ll|i will|i['’]m going to|let me|i can)\b[^.!?\n]{2,120}/gi;
  const VERBS = /\b(send|call|bring|share|text|message|check|get back|pay|book|finish|fix|upload|email|reply|buy|return|give|do it)\b/i;
  const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  function parseDue(t, base) {
    const s = strip(t); let m;
    const at = (add, h) => { const x = new Date(base); x.setDate(x.getDate() + add); x.setHours(h, 0, 0, 0); return x.getTime(); };
    if ((m = s.match(/\bin (\d+)\s*(minute|min|hour|hr|day)s?\b/))) return base + (+m[1]) * (m[2].startsWith('min') ? 60000 : m[2].startsWith('h') ? 3600000 : DAY);
    if (/\b(tonight|toi nay)\b/.test(s)) return at(0, 20);
    if (/\b(tomorrow|ngay mai)\b/.test(s)) return at(1, 9);
    if (/\bnext week\b/.test(s)) return at(7, 9);
    if ((m = s.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/))) {
      let add = (WD.indexOf(m[1]) - new Date(base).getDay() + 7) % 7; if (add === 0) add = 7; return at(add, 9);
    }
    return null;
  }
  function detectPromises(t, base) {
    const out = []; let m; COMMIT.lastIndex = 0;
    while ((m = COMMIT.exec(t || ''))) {
      const due = parseDue(m[0], base);
      if (due || VERBS.test(m[0])) out.push({ text: m[0].trim(), dueAt: due });
    }
    return out;
  }

  /* capture what I'm about to send (capture phase = runs before the app's own handler) */
  function capture() {
    const input = $('messageInput'); const c = conv();
    if (!input || !c || !enabled()) return;
    const t = (input.value || '').trim();
    if (!t || t.length > 600) return;
    const found = detectPromises(t, Date.now());
    if (!found.length) return;
    const list = load(promKey());
    found.forEach(f => list.push({ id: Math.random().toString(36).slice(2), convId: c.id, text: f.text, dueAt: f.dueAt, at: Date.now(), done: false }));
    save(promKey(), list.slice(-100));
    const withDue = found.find(f => f.dueAt);
    toast(withDue ? `Reminder set: ${new Date(withDue.dueAt).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Noted as a promise — see Catch up.');
  }
  function bindSend() {
    const btn = $('sendBtn'), input = $('messageInput');
    if (btn && !btn.__vnSmart) { btn.__vnSmart = 1; btn.addEventListener('click', () => safe(capture), true); }
    if (input && !input.__vnSmart) {
      input.__vnSmart = 1;
      input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) safe(capture); }, true);
    }
  }

  /* due reminders (checked once a minute, only while visible) */
  function checkDue() {
    if (document.visibilityState !== 'visible' || !me() || !enabled()) return;
    const list = load(promKey()); let changed = false;
    list.forEach(p => {
      if (!p.done && p.dueAt && p.dueAt <= Date.now() && !p.notified) {
        p.notified = true; changed = true;
        toast(`Reminder: you said "${p.text.slice(0, 80)}"`);
        safe(() => { if ('Notification' in window && Notification.permission === 'granted') new Notification('VNmessenger reminder', { body: p.text.slice(0, 120), tag: 'vn-promise-' + p.id }); });
      }
    });
    if (changed) save(promKey(), list);
  }

  /* ---------------- analysis ---------------- */
  const URGENT = /\b(urgent|asap|important|deadline|tonight|tomorrow|today|meeting|call|pay|address|password|code|cancel|late|please)\b/i;
  function highlights(list, max) {
    return list.map(m => {
      const b = text(m); let s = Math.min(b.length, 160) / 160;
      if (/\?/.test(b)) s += 1.5; if (URGENT.test(b)) s += 1.5;
      if (/\d{1,2}[:h]\d{2}|\b\d{1,2}\/\d{1,2}\b/.test(b)) s += 1; if (/https?:\/\//.test(b)) s += .5;
      return { m, s };
    }).filter(x => text(x.m)).sort((a, b) => b.s - a.s).slice(0, max).sort((a, b) => ts(a.m) - ts(b.m)).map(x => x.m);
  }
  function unanswered(list, myId) {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (m.sender_id === myId || String(m.id).startsWith('local-')) continue;
      if (!/\?\s*$/.test(text(m).trim())) continue;
      if (Date.now() - ts(m) < 3600000) continue;
      if (!list.slice(i + 1).some(x => x.sender_id === myId)) out.push(m);
    }
    return out.slice(-5);
  }
  function analyse() {
    const c = conv(), u = me(); if (!c || !u) return null;
    const list = msgs().filter(m => !String(m.id).startsWith('local-'));
    const last = +localStorage.getItem(seenKey(c.id)) || 0;
    const fresh = last ? list.filter(m => ts(m) > last && m.sender_id !== u.id) : [];
    const open = load(promKey()).filter(p => p.convId === c.id && !p.done);
    return { c, fresh, hl: highlights(fresh, 5), un: unanswered(list, u.id), open, last };
  }

  /* ---------------- UI ---------------- */
  function css() {
    if ($('vnSmartCss')) return;
    const st = document.createElement('style'); st.id = 'vnSmartCss';
    st.textContent = `
#vnSmartChip{display:none;margin:6px 12px 0;padding:8px 12px;border:1px solid var(--border);border-radius:999px;background:var(--surface);color:var(--text-primary);font:600 13px/1.2 inherit;cursor:pointer;align-self:flex-start;box-shadow:0 1px 3px rgba(0,0,0,.08)}
#vnSmartChip.show{display:inline-flex;gap:6px;align-items:center}
#vnSmartPanel{position:fixed;inset:0;z-index:var(--z-sheet);display:none;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.45)}
#vnSmartPanel.show{display:flex}
#vnSmartPanel .card{width:min(520px,100%);max-height:80vh;overflow:auto;background:var(--surface);color:var(--text-primary);border-radius:18px 18px 0 0;padding:16px 16px 22px}
#vnSmartPanel h3{margin:14px 0 6px;font-size:calc(13px * var(--vn-font-scale,1));text-transform:uppercase;letter-spacing:.04em;color:var(--text-muted)}
#vnSmartPanel .row{padding:9px 10px;border-radius:10px;background:var(--surface-hover);margin:5px 0;font-size:calc(14px * var(--vn-font-scale,1));line-height:1.35;word-break:break-word}
#vnSmartPanel .row button{margin-left:8px;border:0;background:var(--primary);color:#fff;border-radius:8px;padding:4px 10px;font-size:calc(12px * var(--vn-font-scale,1));cursor:pointer}
#vnSmartPanel .foot{display:flex;justify-content:space-between;margin-top:14px;font-size:calc(12px * var(--vn-font-scale,1));color:var(--text-muted)}
#vnSmartPanel .foot a{color:var(--primary);cursor:pointer}`;
    document.head.appendChild(st);
  }
  function ensureUI() {
    css();
    const messages = $('messages'); if (!messages) return;
    if (!$('vnSmartChip')) {
      const chip = document.createElement('button'); chip.id = 'vnSmartChip'; chip.type = 'button';
      chip.addEventListener('click', openPanel);
      messages.parentNode.insertBefore(chip, messages);
    }
    if (!$('vnSmartPanel')) {
      const p = document.createElement('div'); p.id = 'vnSmartPanel';
      p.addEventListener('click', e => { if (e.target === p) p.classList.remove('show'); });
      document.body.appendChild(p);
    }
  }
  function refreshChip() {
    ensureUI(); const chip = $('vnSmartChip'); if (!chip) return;
    const a = enabled() ? analyse() : null;
    if (!a) return chip.classList.remove('show');
    const parts = [];
    if (a.fresh.length >= 8) parts.push(`${a.fresh.length} new`);
    if (a.un.length) parts.push(`${a.un.length} unanswered`);
    if (a.open.length) parts.push(`${a.open.length} reminder${a.open.length > 1 ? 's' : ''}`);
    if (!parts.length) return chip.classList.remove('show');
    chip.textContent = '✨ Catch up · ' + parts.join(' · ');
    chip.classList.add('show');
  }
  function openPanel() {
    const a = analyse(), p = $('vnSmartPanel'); if (!a || !p) return;
    const row = (m, extra) => `<div class="row" data-id="${esc(m.id)}">${esc(text(m).slice(0, 160))}${extra || ''}</div>`;
    let h = '<div class="card"><strong style="font-size:calc(16px * var(--vn-font-scale,1))">Catch up</strong>';
    if (a.hl.length) h += `<h3>Worth a look (${a.fresh.length} new since you left)</h3>` + a.hl.map(m => row(m)).join('');
    else h += '<h3>Since you left</h3><div class="row">Nothing new to summarise.</div>';
    if (a.un.length) h += '<h3>They asked — no answer from you yet</h3>' + a.un.map(m => row(m)).join('');
    if (a.open.length) h += '<h3>Things you promised</h3>' + a.open.map(x => `<div class="row">${esc(x.text)}${x.dueAt ? ' <small>· ' + esc(new Date(x.dueAt).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })) + '</small>' : ''}<button data-done="${esc(x.id)}">Done</button></div>`).join('');
    h += '<div class="foot"><span>Runs on this phone only.</span><a id="vnSmartOff">Turn off</a></div></div>';
    p.innerHTML = h; p.classList.add('show');
    p.querySelectorAll('.row[data-id]').forEach(r => r.addEventListener('click', () => {
      p.classList.remove('show');
      const el = document.querySelector(`[data-message-id="${CSS.escape(r.dataset.id)}"]`);
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }));
    p.querySelectorAll('[data-done]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation();
      const list = load(promKey()); list.forEach(x => { if (x.id === b.dataset.done) x.done = true; }); save(promKey(), list);
      b.closest('.row').remove(); refreshChip();
    }));
    $('vnSmartOff').addEventListener('click', () => { localStorage.setItem(ENABLED_KEY, '0'); p.classList.remove('show'); refreshChip(); toast('Catch up turned off.'); });
  }

  /* ---------------- chat open / leave tracking (no DOM observers) ---------------- */
  let lastConvId = null, evalTimer = null;
  function markSeen(id) { if (id && me()) try { localStorage.setItem(seenKey(id), String(Date.now())); } catch (e) {} }
  function tick() {
    bindSend();
    const c = conv(), id = c ? c.id : null;
    if (id !== lastConvId) {
      markSeen(lastConvId);
      lastConvId = id;
      clearTimeout(evalTimer);
      const chip = $('vnSmartChip'); if (chip) chip.classList.remove('show');
      if (id) {
        let tries = 0;
        const wait = () => {                                   // wait for messages to be painted
          if (conv() && conv().id === id && (msgs().length || tries > 8)) return refreshChip();
          tries++; evalTimer = setTimeout(wait, 500);
        };
        evalTimer = setTimeout(wait, 600);
      }
    }
  }
  setInterval(() => { if (!document.hidden) safe(tick); }, 2500);
  setInterval(() => safe(checkDue), 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') markSeen(lastConvId); else safe(checkDue); });
  window.addEventListener('pagehide', () => markSeen(lastConvId));

  window.VNSmart = { detectPromises, parseDue, highlights, unanswered, enable() { localStorage.removeItem(ENABLED_KEY); refreshChip(); } };
})();
