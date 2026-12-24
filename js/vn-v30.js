/* =========================================================
   VNmessenger v30 — reliability and experience layer
   - Offline status and existing queued-send feedback
   - Debounced/cancellable universal message search filters
   - Memory/animation pressure controls without stopping active music
   - First-use AI disclosure and opt-in gate
   - Privacy/storage helpers with no schema changes
   ========================================================= */
(() => {
  'use strict';
  if (window.VN30) return;

  const $ = (id, root = document) => root.getElementById(id);
  const PREF = 'vn30:preferences:v1';
  const AI_CONSENT = 'vn30:ai-consent:v1';
  const AI_USAGE = 'vn30:ai-usage:v1';
  const SEARCH_DELAY = 320;
  const safeGet = (key, fallback = null) => { try { const v = localStorage.getItem(key); return v == null ? fallback : v; } catch (_) { return fallback; } };
  const safeSet = (key, value) => { try { localStorage.setItem(key, value); return true; } catch (_) { return false; } };
  const readPrefs = () => { try { return Object.assign({ lowPower: false, reduceMotion: false }, JSON.parse(safeGet(PREF, '{}') || '{}')); } catch (_) { return { lowPower: false, reduceMotion: false }; } };
  let prefs = readPrefs();
  let searchMode = 'all';
  let searchTimer = 0;
  let initialized = false;
  let networkToastAt = 0;

  function applyPerformanceProfile() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const constrainedDevice = (navigator.deviceMemory && navigator.deviceMemory <= 2) ||
      (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || !!(conn && conn.saveData);
    const reduced = prefs.reduceMotion || !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    document.documentElement.classList.toggle('vn30-low-power', !!(prefs.lowPower || constrainedDevice || (conn && conn.saveData)));
    document.documentElement.classList.toggle('vn30-reduce-motion', reduced);
    document.documentElement.dataset.vn30Power = prefs.lowPower ? 'manual-low' : constrainedDevice ? 'auto-low' : 'normal';
  }

  function toast(message, kind) {
    try {
      if (typeof window.showToast === 'function') window.showToast(message, kind || 'info');
      else console.info('[VN30]', message);
    } catch (_) {}
  }

  function installNetworkStatus() {
    const main = $('main');
    if (!main || $('vn30Network')) return;
    const bar = document.createElement('div');
    bar.id = 'vn30Network';
    bar.className = 'vn30-network is-online';
    bar.setAttribute('role', 'status');
    bar.setAttribute('aria-live', 'polite');
    bar.innerHTML = '<span class="vn30-network-dot" aria-hidden="true"></span><span class="vn30-network-text">Connected</span><button type="button" class="vn30-network-retry" hidden>Retry queued messages</button>';
    main.before(bar);
    const text = bar.querySelector('.vn30-network-text');
    const retry = bar.querySelector('.vn30-network-retry');
    const render = (online) => {
      bar.classList.toggle('is-online', online);
      bar.classList.toggle('is-offline', !online);
      text.textContent = online ? 'Back online' : 'Offline · messages will queue on this device';
      retry.hidden = !online;
      if (online) {
        if (Date.now() - networkToastAt > 4500) { toast('Connection restored.', 'success'); networkToastAt = Date.now(); }
        setTimeout(() => { if (navigator.onLine) bar.classList.remove('is-visible'); }, 4500);
      } else bar.classList.add('is-visible');
    };
    retry.addEventListener('click', async () => {
      retry.disabled = true;
      const old = retry.textContent;
      retry.textContent = 'Retrying…';
      try { if (typeof window.flushOutboxFromPage === 'function') await window.flushOutboxFromPage(); }
      catch (_) {}
      setTimeout(() => { retry.disabled = false; retry.textContent = old; }, 1800);
    });
    window.addEventListener('offline', () => render(false));
    window.addEventListener('online', () => render(true));
    if (!navigator.onLine) render(false);
    else bar.classList.remove('is-visible');
  }

  function installSearchEnhancements() {
    const modal = $('searchModal');
    let input = $('globalSearchInput');
    const results = $('searchResults');
    if (!modal || !input || !results || modal.dataset.vn30Search === '1') return;
    modal.dataset.vn30Search = '1';

    // Remove the legacy immediate-input handler to avoid a request per keystroke.
    const replacement = input.cloneNode(true);
    input.replaceWith(replacement);
    input = replacement;
    window.VNSearchMode = searchMode;

    const modes = document.createElement('div');
    modes.className = 'vn30-search-modes';
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', 'Search category');
    [['all', 'All'], ['links', 'Links'], ['media', 'Media']].forEach(([id, label]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.mode = id; b.textContent = label;
      b.className = id === searchMode ? 'is-active' : '';
      b.setAttribute('aria-pressed', String(id === searchMode));
      modes.append(b);
    });
    const searchBox = modal.querySelector('.search-box');
    if (searchBox) searchBox.after(modes); else modal.querySelector('.modal-card')?.prepend(modes);

    const run = () => {
      clearTimeout(searchTimer);
      const q = input.value.trim();
      if (!q) { window.__vn30SearchToken = (window.__vn30SearchToken || 0) + 1; results.innerHTML = ''; return; }
      searchTimer = setTimeout(() => {
        if (typeof window.performSearch === 'function') window.performSearch();
      }, SEARCH_DELAY);
    };
    input.addEventListener('input', run);
    modes.addEventListener('click', ev => {
      const button = ev.target.closest('button[data-mode]');
      if (!button) return;
      searchMode = button.dataset.mode;
      window.VNSearchMode = searchMode;
      modes.querySelectorAll('button').forEach(b => {
        const active = b === button;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      run();
    });
    input.addEventListener('keydown', ev => { if (ev.key === 'Escape') { clearTimeout(searchTimer); } });
  }

  let declinedAt = 0;
  async function ensureAIConsent() {
    if (safeGet(AI_CONSENT) === 'yes') return true;
    /* v145: never pop the AI question up by itself while you are just browsing Music, and after a 'Cancel' stay quiet for 30 minutes */
    if (Date.now() - declinedAt < 1800000) return false;
    try { const m = document.getElementById('vnmApp'); if (m && !m.hidden && !document.querySelector('#aiPage.active')) return false; } catch (_) {}
    const message = 'Jarvis sends the prompt and any text you choose to include to the configured AI service through the existing Supabase function. Do not include passwords or sensitive information. Continue and enable AI features?';
    let accepted = false;
    try { accepted = await vnConfirm(message, { title: 'Turn on AI features?', confirmText: 'Enable' }); } catch (_) {}
    if (accepted) safeSet(AI_CONSENT, 'yes'); else declinedAt = Date.now();
    return accepted;
  }

  function todayKey() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function getAIUsage() {
    try { const u = JSON.parse(safeGet(AI_USAGE, '{}') || '{}'); return u.day === todayKey() ? Math.max(0, Number(u.count) || 0) : 0; } catch (_) { return 0; }
  }
  function recordAIRequest() {
    const count = getAIUsage() + 1;
    safeSet(AI_USAGE, JSON.stringify({ day: todayKey(), count }));
    const node = $('vn30AIUsageCount');
    if (node) node.textContent = String(count);
    if (count === 20) toast('You have made 20 AI requests on this device today. This counter is a usage reminder, not a server security limit.', 'info');
  }
  function installAIGate() {
    // Gate shared AI helper and streaming entry points (no private prompt logging).
    if (typeof window.callAI === 'function' && !window.callAI.__vn30Consent) {
      const original = window.callAI;
      const wrapped = async function (...args) {
        if (!(await ensureAIConsent())) throw new Error('AI use was cancelled. Enable AI in Settings → Privacy to try again.');
        recordAIRequest();
        return original.apply(this, args);
      };
      wrapped.__vn30Consent = true;
      window.callAI = wrapped;
    }
    if (typeof window.callAIStream === 'function' && !window.callAIStream.__vn30Consent) {
      const originalStream = window.callAIStream;
      const wrappedStream = async function (...args) {
        if (!(await ensureAIConsent())) throw new Error('AI use was cancelled. Enable AI in Settings → Privacy to try again.');
        recordAIRequest();
        return originalStream.apply(this, args);
      };
      wrappedStream.__vn30Consent = true;
      window.callAIStream = wrappedStream;
    }
    // Tutor modes outside plain chat use the same Edge Function through a direct path.
    if (typeof window.askAiQuestion === 'function' && !window.askAiQuestion.__vn30Consent) {
      const originalAsk = window.askAiQuestion;
      const wrappedAsk = async function (question, mode, ...rest) {
        if (!(await ensureAIConsent())) throw new Error('AI use was cancelled. Enable AI in Settings → Privacy to try again.');
        if (mode !== 'chat') recordAIRequest(); // chat requests are counted by callAI/callAIStream
        return originalAsk.call(this, question, mode, ...rest);
      };
      wrappedAsk.__vn30Consent = true;
      window.askAiQuestion = wrappedAsk;
    }
    // The tutor streams directly via callAIStream, so protect its Send action too.
    document.addEventListener('click', ev => {
      const btn = ev.target.closest && ev.target.closest('#aiSendBtn');
      if (!btn || safeGet(AI_CONSENT) === 'yes') return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      ensureAIConsent().then(ok => { if (ok) setTimeout(() => { const actual = $('aiSendBtn'); if (actual) actual.click(); }, 0); });
    }, true);
  }

  /* plan75 U1: the AI/data and performance controls use the shared Settings row builder (they used their own card markup) */
  function addSettingsControls() {
    if (!window.VNSettings || !VNSettings.inject) return false;
    const sync = () => { const meter = $('vn30AIUsageCount'); if (meter) meter.textContent = String(getAIUsage()); };
    const R = VNSettings;
    const privacyOk = R.inject('privacy', {
      heading: 'AI & data choices', marker: 'vn30ai', keywords: 'artificial intelligence consent external processing',
      rows: [
        R.toggle({ iconPath: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>', title: 'Allow AI after confirmation', sub: 'Ask again before any new AI request when disabled',
          get: () => safeGet(AI_CONSENT) === 'yes',
          set: v => { if (v) ensureAIConsent(); else safeSet(AI_CONSENT, 'no'); return true; } }),
        R.rowEl({ tag: 'div', iconPath: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>', title: 'AI requests today on this device', end: '<b id="vn30AIUsageCount">0</b>' }),
        R.rowEl({ iconPath: '<path d="M18 6L6 18M6 6l12 12"/>', title: 'Revoke AI consent', sub: 'AI requests will ask again', onClick: () => { safeSet(AI_CONSENT, 'no'); sync(); toast('AI consent revoked. AI requests will ask again.', 'success'); } })
      ]
    });
    if (privacyOk) {
      R.note('privacy', 'AI features send only the prompt and content needed for the action you request. Avoid passwords and sensitive details. Provider handling depends on the configured AI service. VNMessenger does not claim end-to-end encryption. Privacy controls only protect what is enforced by this app and its backend.', 'vn30ai-note');
      sync();
    }

    const storageOk = R.inject('storage', {
      heading: 'Performance & cache', marker: 'vn30perf', keywords: 'memory saving low power reduce motion animation clear cache',
      rows: [
        R.toggle({ iconPath: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', title: 'Memory-saving mode', sub: 'Reduces decorative animation and expensive effects; active audio is not intentionally paused.',
          get: () => !!readPrefs().lowPower,
          set: v => { prefs = readPrefs(); prefs.lowPower = v; safeSet(PREF, JSON.stringify(prefs)); applyPerformanceProfile(); return true; } }),
        R.toggle({ iconPath: '<path d="M4 12h4l3-8 4 16 3-8h2"/>', title: 'Reduce motion', sub: 'Use fewer transitions and animations',
          get: () => !!readPrefs().reduceMotion,
          set: v => { prefs = readPrefs(); prefs.reduceMotion = v; safeSet(PREF, JSON.stringify(prefs)); applyPerformanceProfile(); return true; } }),
        R.rowEl({ id: 'vn30ClearTempCache', iconPath: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>', title: 'Clear temporary caches', sub: 'Keeps messages, account data and offline opening', onClick: async () => {
          let removed = 0;
          try {
            if ('caches' in window) {
              const keys = await caches.keys();
              for (const key of keys) {
                if (/vnmessenger-shell/i.test(key)) continue;
                if (await caches.delete(key)) removed++;
              }
            }
            toast(`Temporary caches cleared${removed ? ` (${removed})` : ''}. Messages and account data were kept.`, 'success');
          } catch (_) { toast('Could not clear every temporary cache. Try again when the app is open.', 'warning'); }
        } })
      ]
    });
    if (storageOk) {
      R.note('storage', 'Clearing removes temporary Cache API entries and the local Reels feed cache when available. It does not delete messages or account data and preserves the app-shell cache for offline opening.', 'vn30perf-note');
      applyPerformanceProfile();
    }
    return privacyOk && storageOk;
  }

  function stopOffscreenDecorations() {
    const low = document.documentElement.classList.contains('vn30-low-power');
    // Reels are explicitly paused while not visible. The dedicated Music Player is not touched.
    const people = $('peoplePage');
    const reelsVisible = people && people.classList.contains('active') && !document.hidden;
    if (!reelsVisible) {
      document.querySelectorAll('.vnr-feed video').forEach(v => { try { v.pause(); } catch (_) {} });
      document.querySelectorAll('.vnr-feed iframe').forEach(frame => {
        try { frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: '' }), '*'); } catch (_) {}
      });
    }
    if (low) document.documentElement.classList.add('vn30-low-power');
  }

  function init() {
    if (initialized) return;
    initialized = true;
    applyPerformanceProfile();
    installNetworkStatus();
    installSearchEnhancements();
    installAIGate();
    addSettingsControls();
    stopOffscreenDecorations();
    document.addEventListener('visibilitychange', stopOffscreenDecorations);
    window.addEventListener('pagehide', stopOffscreenDecorations);
    window.addEventListener('pageshow', () => { applyPerformanceProfile(); stopOffscreenDecorations(); });
    const people = $('peoplePage');
    if (people && window.MutationObserver) {
      const tabObserver = new MutationObserver(() => stopOffscreenDecorations());
      tabObserver.observe(people, { attributes: true, attributeFilter: ['class', 'hidden'] });
    }
    window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', applyPerformanceProfile);
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    conn?.addEventListener?.('change', applyPerformanceProfile);
    // Settings pages may be built after this module initializes; retry once on late mount.
    setTimeout(addSettingsControls, 250);
  }

  window.VN30 = {
    version: '30.0',
    get preferences() { return { ...prefs }; },
    setLowPower(value) { prefs.lowPower = !!value; safeSet(PREF, JSON.stringify(prefs)); applyPerformanceProfile(); },
    clearAIConsent() { safeSet(AI_CONSENT, 'no'); },
    getAIConsent() { return safeGet(AI_CONSENT) === 'yes'; },
    applyPerformanceProfile
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init, 0), { once: true });
  else setTimeout(init, 0);
})();
