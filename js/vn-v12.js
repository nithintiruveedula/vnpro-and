/* =========================================================
   VNmessenger v12 — mood & ambient themes, fonts, personal logo,
   tap-to-jump replies, Instagram-style reactions, Gemini-style AI tab,
   Together full-screen helpers, connection banner.
   Client only. No database change. Every piece is wrapped so a
   failure in one never stops the others.
========================================================= */
(function () {
  'use strict';
  if (window.VN12) return;

  const $ = id => document.getElementById(id);
  const root = document.documentElement;
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const del = k => { try { localStorage.removeItem(k); } catch (_) {} };
  const safe = (fn, label) => { try { return fn(); } catch (e) { console.warn('[v12]', label || '', e); } };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, t) => { try { showToast(m, t); } catch (_) {} };
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches || (window.VNX && VNX.motionReduced && VNX.motionReduced());
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  /* =====================================================
     1. MOODS + AMBIENT
  ===================================================== */
  const MOODS = [
    { k: 'calm',     n: 'Calm',      e: '🌊', a: '#4FC3F7', b: '#4DB6AC', c: '#7986CB', fx: 'none' },
    { k: 'focus',    n: 'Focus',     e: '🎯', a: '#5C6BC0', b: '#3949AB', c: '#26A69A', fx: 'none' },
    { k: 'romance',  n: 'Romance',   e: '💗', a: '#FF6F91', b: '#F0386B', c: '#C9288B', fx: 'none' },
    { k: 'energy',   n: 'Energetic', e: '⚡', a: '#FFB300', b: '#FF6A3D', c: '#E8325A', fx: 'none' },
    { k: 'cozy',     n: 'Cozy',      e: '☕', a: '#D8A46A', b: '#B8744A', c: '#8D5A44', fx: 'none' },
    { k: 'night',    n: 'Night sky', e: '🌙', a: '#3A5BFF', b: '#5B3CC4', c: '#1A1F6B', fx: 'none' },
    { k: 'rain',     n: 'Rainy day', e: '🌧️', a: '#78909C', b: '#546E7A', c: '#3F6A8A', fx: 'none' },
    { k: 'forest',   n: 'Forest',    e: '🌿', a: '#3DD68C', b: '#1FAE6B', c: '#0E8A63', fx: 'none' },
    { k: 'sunrise',  n: 'Sunrise',   e: '🌄', a: '#FFD36E', b: '#FF9A5A', c: '#6C63D9', fx: 'none' },
    { k: 'sunset',   n: 'Sunset',    e: '🌇', a: '#FFA43C', b: '#FF6A3D', c: '#C2358B', fx: 'none' },
    { k: 'storm',    n: 'Thunderstorm', e: '⛈️', a: '#6E86A8', b: '#3F5675', c: '#26344D', fx: 'none' },
    { k: 'diwali',   n: 'Diwali',    e: '🎆', a: '#FFB347', b: '#FF6A3D', c: '#8E2DE2', fx: 'none' },
    { k: 'holi',     n: 'Holi',      e: '🎨', a: '#FF5C9A', b: '#46C7FF', c: '#FFD23D', fx: 'none' },
    { k: 'aurora',   n: 'Aurora',    e: '🌌', a: '#5EF2C7', b: '#4C8DFF', c: '#9B5CFF', fx: 'none' },
    { k: 'party',    n: 'Party',     e: '🎉', a: '#FF7AC8', b: '#C86BFF', c: '#6B7BFF', fx: 'none' },
    { k: 'snow',     n: 'Winter',    e: '❄️', a: '#90CAF9', b: '#64B5F6', c: '#B39DDB', fx: 'none' },
    /* v93 nature moods: each one has its own effect (see vn-v43-fx.js) */
    { k: 'meadow',   n: 'Meadow',        e: '🦋', a: '#8BE28B', b: '#43B581', c: '#F6D365', fx: 'none' },
    { k: 'birds',    n: 'Morning birds', e: '🐦', a: '#8EC5FF', b: '#5AA9E6', c: '#FFD6A5', fx: 'none' },
    { k: 'bees',     n: 'Bees & flies',  e: '🐝', a: '#FFD54F', b: '#FFB300', c: '#8D6E63', fx: 'none' },
    { k: 'lakeside', n: 'Lakeside',      e: '🪷', a: '#4DD0E1', b: '#26A69A', c: '#5C6BC0', fx: 'none' },
    { k: 'autumn',   n: 'Autumn',        e: '🍂', a: '#FFB74D', b: '#E65100', c: '#8D3B1A', fx: 'none' },
    { k: 'spring',   n: 'Spring blossom', e: '🌸', a: '#FFB7D5', b: '#F06292', c: '#BA68C8', fx: 'none' },
    /* v120: 20 more moods, each with its own effect in vn-v43-fx.js */
    { k: 'cosmos', n: 'Cosmos', e: '🪐', a: '#8E7BFF', b: '#5B4BD6', c: '#1B1650', fx: 'none' },
    { k: 'meteor', n: 'Meteor shower', e: '☄️', a: '#9FB7FF', b: '#4B63C9', c: '#141B4D', fx: 'none' },
    { k: 'neon', n: 'Neon city', e: '🌃', a: '#FF3CC8', b: '#7A3CFF', c: '#0E1B4D', fx: 'none' },
    { k: 'retro', n: 'Retro wave', e: '🕹️', a: '#FFD65A', b: '#FF2FA0', c: '#4B1FA8', fx: 'none' },
    { k: 'matrix', n: 'Hacker rain', e: '💻', a: '#5CFF8C', b: '#12B34A', c: '#05361A', fx: 'none' },
    { k: 'bubbles', n: 'Underwater', e: '🫧', a: '#6FD8FF', b: '#1F9BD6', c: '#0B4F7A', fx: 'none' },
    { k: 'campfire', n: 'Campfire', e: '🔥', a: '#FFB347', b: '#FF6A1F', c: '#7A2A10', fx: 'none' },
    { k: 'lanterns', n: 'Sky lanterns', e: '🏮', a: '#FFC46B', b: '#FF8F3D', c: '#7A3B6B', fx: 'none' },
    { k: 'desert', n: 'Desert wind', e: '🏜️', a: '#F2C27A', b: '#D98E4A', c: '#8A5A3A', fx: 'none' },
    { k: 'fog', n: 'Misty morning', e: '🌫️', a: '#C7D3DE', b: '#8FA3B5', c: '#5B6E80', fx: 'none' },
    { k: 'bokeh', n: 'Dreamy bokeh', e: '🌈', a: '#FFA8DC', b: '#A98BFF', c: '#6FA8FF', fx: 'none' },
    { k: 'candy', n: 'Candy pop', e: '🍭', a: '#FF8FC3', b: '#8FD3FF', c: '#B9A0FF', fx: 'none' },
    { k: 'ripples', n: 'Zen ripples', e: '🎋', a: '#8FD6C9', b: '#4FA89A', c: '#2F6B78', fx: 'none' },
    { k: 'lava', n: 'Lava lamp', e: '🫠', a: '#FF6B6B', b: '#FF9A3D', c: '#D93FB5', fx: 'none' },
    { k: 'notes', n: 'Melody', e: '🎵', a: '#FFD6F2', b: '#C06BFF', c: '#5B6BFF', fx: 'none' },
    { k: 'golden', n: 'Golden hour', e: '🌾', a: '#FFD98A', b: '#F0A93C', c: '#B8662E', fx: 'none' },
    { k: 'clouds', n: 'Cloud nine', e: '☁️', a: '#BFE3FF', b: '#7FB8F0', c: '#9AA6FF', fx: 'none' },
    { k: 'balloons', n: 'Balloons', e: '🎈', a: '#FF5C8A', b: '#FFD23D', c: '#46C7FF', fx: 'none' },
    { k: 'glitter', n: 'Glitter', e: '💎', a: '#FFE9A8', b: '#FF9BD6', c: '#9BB8FF', fx: 'none' },
    { k: 'arcade', n: 'Arcade', e: '🎮', a: '#FF4D6D', b: '#FFD23D', c: '#3DD6FF', fx: 'none' },
    /* v129: festival moods (Auto picks them on the day; you can also choose one by hand) */
    { k: 'newyear', n: 'New Year', e: '🥂', a: '#FFD76A', b: '#FF8A3D', c: '#3B2A7A', fx: 'none' },
    { k: 'christmas', n: 'Christmas', e: '🎄', a: '#FF5A5F', b: '#2FA866', c: '#12324A', fx: 'none' },
    { k: 'eid', n: 'Eid & Ramadan', e: '🌙', a: '#F5D67B', b: '#2AA39A', c: '#16284A', fx: 'none' },
    { k: 'navratri', n: 'Navratri', e: '🪔', a: '#FF4FA3', b: '#FF9A1F', c: '#7B2FF7', fx: 'none' },
    { k: 'ganesh', n: 'Ganesh Chaturthi', e: '🌼', a: '#FFB300', b: '#FF6F00', c: '#C2185B', fx: 'none' },
    { k: 'pongal', n: 'Sankranti & Pongal', e: '🪁', a: '#FFD54F', b: '#4FC3F7', c: '#E64A19', fx: 'none' },
    { k: 'onam', n: 'Onam', e: '🏵️', a: '#FFE082', b: '#F4511E', c: '#2E7D32', fx: 'none' },
    { k: 'independence', n: 'Tricolour', e: '🇮🇳', a: '#FF9933', b: '#FFFFFF', c: '#138808', fx: 'none' },
    { k: 'halloween', n: 'Halloween', e: '🎃', a: '#FF8A1F', b: '#7B3FE4', c: '#1B1030', fx: 'none' },
    { k: 'lunar', n: 'Lunar New Year', e: '🧧', a: '#FF4B3E', b: '#FFC53D', c: '#7A1020', fx: 'none' },
    { k: 'hanukkah', n: 'Hanukkah', e: '🕎', a: '#8EC5FF', b: '#3D6FE0', c: '#0F1F5C', fx: 'none' }
  ];
  const byK = k => MOODS.find(m => m.k === k);
  /* v127: Auto = VNContext (clock + real sunrise/sunset + season + festivals / public holidays + weather). The old clock rule is the fallback. */
  const clockMood = () => {
    const h = new Date().getHours();
    return h >= 5 && h < 9 ? 'energy' : h >= 9 && h < 17 ? 'focus' : h >= 17 && h < 20 ? 'sunset' : h >= 20 && h < 23 ? 'cozy' : 'night';
  };
  const ctxMood = () => { try { const m = window.VNContext && VNContext.mood(); return m && byK(m.key) ? m : null; } catch (_) { return null; } };
  const autoMood = () => { const m = ctxMood(); return m ? m.key : clockMood(); };
  let ambient;
  function ensureAmbient() {
    if (ambient) return ambient;
    ambient = document.createElement('div'); ambient.id = 'vn12Ambient'; ambient.setAttribute('aria-hidden', 'true');
    ambient.innerHTML = '<i class="blob b1"></i><i class="blob b2"></i><i class="blob b3"></i><i class="fx"></i><span class="floats"></span>';
    document.body.appendChild(ambient);
    return ambient;
  }
  let moodOverride = null;   // set by the per-chat mood (v13); null = follow the global choice
  function applyMood() {
    const pick = moodOverride || get('vn12_mood', 'off');
    const key = pick === 'auto' ? autoMood() : pick;
    const m = byK(key);
    const fxPick = get('vn43_fx_pick', '');
    const sig = [key, fxPick, get('vn12_int', 'medium'), get('vn12_tint', '1')].join('|');   /* v131: nothing changed -> do not rebuild (it restarted the floating symbols and flashed the background) */
    if (m && sig === applyMood.last) return;
    applyMood.last = m ? sig : '';
    if (!m) {
      root.classList.remove('vn12-mood');
      try { if (window.VNFx) { if (fxPick && fxPick !== 'none') VNFx.play(fxPick); else VNFx.stop(); } } catch (_) {}
      ['--vn12-a', '--vn12-b', '--vn12-c'].forEach(p => root.style.removeProperty(p));
      if (get('vn12_applied_primary') === '1') { root.style.removeProperty('--primary'); root.style.removeProperty('--vn-bubble-mine'); del('vn12_applied_primary'); try { window.VN42 && VN42.applyBubbles(); } catch (_) {} }
      return;
    }
    ensureAmbient();
    root.style.setProperty('--vn12-a', m.a); root.style.setProperty('--vn12-b', m.b); root.style.setProperty('--vn12-c', m.c);
    if (get('vn12_tint', '1') === '1') {
      root.style.setProperty('--primary', m.b);
      /* v96: a message colour chosen in Settings > Chats always wins over the mood tint */
      if (!get('vn42_mine')) root.style.setProperty('--vn-bubble-mine', `linear-gradient(135deg,${m.a} 0%,${m.b} 55%,${m.c} 100%)`);
      set('vn12_applied_primary', '1');
    } else if (get('vn12_applied_primary') === '1') {
      /* v135 fix: switching the tint OFF while a mood is on left the old mood colour stuck on --primary / bubbles / theme-color */
      root.style.removeProperty('--primary'); root.style.removeProperty('--vn-bubble-mine'); del('vn12_applied_primary');
      try { window.VN42 && VN42.applyBubbles(); } catch (_) {}
      const mt = $('themeColorMeta'); if (mt) mt.setAttribute('content', '#0095F6');
    }
    ambient.dataset.fx = m.fx;
    const fl = ambient.querySelector('.floats'); fl.innerHTML = '';
    if (m.fx === 'float' && !reduced()) {
      for (let i = 0; i < 7; i++) {
        const s = document.createElement('span'); s.className = 'float-e';
        s.textContent = m.emoji[i % m.emoji.length];
        s.style.left = (6 + i * 13) + '%'; s.style.animationDelay = (-i * 2) + 's'; s.style.animationDuration = (12 + (i % 3) * 3) + 's';
        fl.appendChild(s);
      }
    }
    root.classList.add('vn12-mood');
    root.setAttribute('data-vn12-int', get('vn12_int', 'medium'));
    try { if (window.VNFx) VNFx.play(fxPick === 'none' ? '' : (fxPick || m.k)); } catch (_) {}
    const meta = $('themeColorMeta'); if (meta && get('vn12_tint', '1') === '1') meta.setAttribute('content', m.c);
  }
  /* v127: VNContext tells us when something that matters changed (weather, festival, day part, city); no polling when it is there */
  document.addEventListener('vn:context', () => { if (!moodOverride && get('vn12_mood') === 'auto') applyMood(); });
  setInterval(() => { if (!window.VNContext && get('vn12_mood') === 'auto') applyMood(); }, 10 * 60 * 1000);
  document.addEventListener('visibilitychange', () => root.classList.toggle('vn12-paused', document.hidden));

  /* =====================================================
     2. FONTS (loaded only when picked, cached by the browser)
  ===================================================== */
  const FONTS = [
    ['system', 'System default', ''],
    ['Inter', 'Inter', 'Inter:wght@400;500;600;700'],
    ['Poppins', 'Poppins', 'Poppins:wght@400;500;600;700'],
    ['Nunito', 'Nunito (soft)', 'Nunito:wght@400;600;700;800'],
    ['Manrope', 'Manrope', 'Manrope:wght@400;500;600;700'],
    ['Lexend', 'Lexend (easy reading)', 'Lexend:wght@400;500;600'],
    ['DM Sans', 'DM Sans', 'DM+Sans:wght@400;500;700'],
    ['Playfair Display', 'Playfair (elegant)', 'Playfair+Display:wght@400;600;700'],
    ['Caveat', 'Caveat (handwriting)', 'Caveat:wght@400;600;700'],
    ['JetBrains Mono', 'JetBrains Mono', 'JetBrains+Mono:wght@400;600'],
    ['Outfit', 'Outfit (clean geometric)', 'Outfit:wght@400;500;600;700'],
    ['Sora', 'Sora (modern tech)', 'Sora:wght@400;500;600;700'],
    ['Space Grotesk', 'Space Grotesk (quirky)', 'Space+Grotesk:wght@400;500;600;700'],
    ['Plus Jakarta Sans', 'Plus Jakarta Sans', 'Plus+Jakarta+Sans:wght@400;500;600;700'],
    ['Merriweather', 'Merriweather (serif reading)', 'Merriweather:wght@400;700'],
    ['Space Mono', 'Space Mono (Nothing-style)', 'Space+Mono:wght@400;700'],
    ['Pacifico', 'Pacifico (playful script)', 'Pacifico']
  ];
  function applyFont() {
    const k = get('vn12_font', 'system'); const f = FONTS.find(x => x[0] === k);
    if (!f || k === 'system') { root.setAttribute('data-vn12-font', 'system'); root.style.removeProperty('--vn12-font'); return; }
    if (!$('vn12FontLink') || $('vn12FontLink').dataset.k !== k) {
      let l = $('vn12FontLink'); if (!l) { l = document.createElement('link'); l.id = 'vn12FontLink'; l.rel = 'stylesheet'; document.head.appendChild(l); }
      l.dataset.k = k; l.href = 'https://fonts.googleapis.com/css2?family=' + f[2] + '&display=swap';
    }
    root.style.setProperty('--vn12-font', `"${k}"`); root.setAttribute('data-vn12-font', k);
  }

  /* =====================================================
     3. PERSONAL LOGO
  ===================================================== */
  const LOGO_GRADS = [
    ['#5865F2', '#B23ED6'], ['#2E9BFF', '#4B4BF0'], ['#FF6F91', '#C9288B'], ['#FFA43C', '#E8325A'],
    ['#3DD68C', '#0E8A63'], ['#00C6FB', '#005BEA'], ['#F9A12E', '#6228D7'], ['#434343', '#000000']
  ];
  const logoCfg = () => { try { return Object.assign({ t: '', g: 0, shape: 'squircle', emoji: '' }, JSON.parse(get('vn12_logo', '{}'))); } catch (_) { return { t: '', g: 0, shape: 'squircle', emoji: '' }; } };
  function logoSvg(cfg, size = 512, maskable = false) {
    if (cfg.img) {   // a photo the user uploaded, cropped square, clipped to the chosen shape
      const rr = maskable ? 0 : cfg.shape === 'circle' ? 256 : cfg.shape === 'square' ? 40 : 120;
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512"><defs><clipPath id="c"><rect width="512" height="512" rx="${rr}"/></clipPath></defs><g clip-path="url(#c)"><image href="${cfg.img}" x="0" y="0" width="512" height="512" preserveAspectRatio="xMidYMid slice"/></g></svg>`;
    }
    const g = LOGO_GRADS[cfg.g] || LOGO_GRADS[0];
    const text = (cfg.emoji || cfg.t || 'VN').slice(0, cfg.emoji ? 2 : 3);
    const r = maskable ? 0 : cfg.shape === 'circle' ? 256 : cfg.shape === 'square' ? 40 : 120;
    const fs = cfg.emoji ? 250 : text.length === 1 ? 300 : text.length === 2 ? 220 : 160;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${g[0]}"/><stop offset="1" stop-color="${g[1]}"/></linearGradient><radialGradient id="h" cx=".3" cy=".2" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="512" height="512" rx="${r}" fill="url(#g)"/><rect width="512" height="512" rx="${r}" fill="url(#h)"/><text x="256" y="${256 + fs * 0.35}" text-anchor="middle" font-family="Poppins,Inter,system-ui,sans-serif" font-weight="800" font-size="${fs}" fill="#fff" letter-spacing="-6">${esc(text)}</text></svg>`;
  }
  const svgUrl = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  function applyLogo() {
    /* v41: custom app logos were removed; drop any logo saved by an earlier version so the real logo always shows. */
    if (get('vn12_logo')) del('vn12_logo');
  }
  /* ---- one-click Android / PWA icon pack (.zip, no library: tiny STORE-only zip writer) ---- */
  const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function makeZip(files) {   // files: [{name, data:Uint8Array}]
    const enc = new TextEncoder(), parts = [], central = []; let off = 0;
    const u16 = n => [n & 255, (n >>> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
    files.forEach(f => {
      const nm = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
      const lh = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), 0, 0]);
      parts.push(lh, nm, f.data);
      central.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off)]), nm);
      off += lh.length + nm.length + sz;
    });
    const cdSize = central.reduce((a, b) => a + b.length, 0);
    parts.push(...central, new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(off), 0, 0]));
    return new Blob(parts, { type: 'application/zip' });
  }
  function svgToPng(svg, size) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(img, 0, 0, size, size); c.toBlob(b => b ? b.arrayBuffer().then(ab => res(new Uint8Array(ab))) : rej(new Error('png')), 'image/png'); };
      img.onerror = () => rej(new Error('img'));
      img.src = svgUrl(svg);
    });
  }
  async function downloadIconPack(cfg) {
    const sizes = [48, 72, 96, 144, 192, 384, 512], files = [];
    for (const n of sizes) files.push({ name: `icons/android/icon-${n}.png`, data: await svgToPng(logoSvg(cfg, n, false), n) });
    files.push({ name: 'icons/android/maskable-512.png', data: await svgToPng(logoSvg(cfg, 512, true), 512) });
    files.push({ name: 'icons/android/store-icon-1024.png', data: await svgToPng(logoSvg(cfg, 1024, false), 1024) });
    const icons = sizes.map(n => ({ src: `/icons/android/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any' }))
      .concat([{ src: '/icons/android/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }]);
    files.push({ name: 'manifest-icons.json', data: new TextEncoder().encode(JSON.stringify({ icons }, null, 2)) });
    files.push({ name: 'README.txt', data: new TextEncoder().encode('Copy the icons/android folder into your app (overwrite), then replace the "icons" array in manifest.json with manifest-icons.json.\nFor an APK wrapper (Bubblewrap / PWABuilder) use maskable-512.png as the adaptive icon and store-icon-1024.png for the store listing.\n') });
    const a = document.createElement('a'); a.href = URL.createObjectURL(makeZip(files)); a.download = 'vn-icon-pack.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  /* photo -> centre-cropped 512 JPEG data URL */
  function photoToSquare(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onerror = () => rej(new Error('read'));
      fr.onload = () => {
        const img = new Image();
        img.onerror = () => rej(new Error('img'));
        img.onload = () => {
          const m = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 512;
          c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, 512, 512);
          res(c.toDataURL('image/jpeg', 0.86));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  function downloadPng(cfg, size, maskable, name) {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(img, 0, 0, size, size);
      c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png');
    };
    img.src = svgUrl(logoSvg(cfg, size, maskable));
  }

  /* =====================================================
     4. SHEETS (mood / font / logo)
  ===================================================== */
  function sheet(title, sub, build) {
    const ov = document.createElement('div'); ov.className = 'vn12-sheet-ov';
    const sh = document.createElement('div'); sh.className = 'vn12-sheet';
    sh.innerHTML = `<div class="vn12-grip"></div><h3>${esc(title)}</h3><p class="sub">${esc(sub || '')}</p><div class="body"></div>`;
    ov.appendChild(sh); document.body.appendChild(ov);
    const close = () => { ov.style.opacity = 0; setTimeout(() => ov.remove(), 160); };
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    build(sh.querySelector('.body'), close);
    return close;
  }
  /* v127: what Auto is doing right now + the two switches that feed it. Location is OFF until tapped here; it stays on this phone. */
  /* v134: what the weather engine knows right now + a city picker + units */
  function weatherBlock(C) {
    let w = null; try { w = C.summary(); } catch (_) {}
    const src = { gps: 'GPS', ip: 'network', tz: 'time zone', manual: 'chosen by you' };
    const line = w ? `<div class="vn12-wx"><b>${esc(w.temp)}</b> ${esc(w.word)}${w.place ? ' · ' + esc(w.place) : ''}<br><small>feels ${esc(w.feels)}${w.hi && w.hi !== '--' ? ' · H ' + esc(w.hi) + ' L ' + esc(w.lo) : ''}${w.hum ? ' · humidity ' + w.hum + '%' : ''}${typeof w.aqi === 'number' ? ' · air ' + w.aqi + ' ' + esc(w.aqiWord) : ''}${w.rainSoon ? ' · ' + esc(w.rainSoon) : ''}<br>via ${esc(w.via)} · place from ${esc(src[w.where] || 'time zone')} · ${w.ago < 1 ? 'just now' : w.ago + ' min ago'}${w.stale ? ' (old)' : ''}</small></div>` : '<div class="vn12-wx"><small>Weather not loaded yet.</small></div>';
    let u = 'auto'; try { u = localStorage.getItem('vnctx_units') || 'auto'; } catch (_) {}
    return `${line}
      <div class="vn12-cityrow"><input type="search" id="vn12City" placeholder="Choose a city (e.g. Hyderabad)" autocomplete="off" aria-label="Search city"><button class="vn12-btn ghost" id="vn12CityClear" type="button" ${(C.place() || {}).src === 'manual' ? '' : 'hidden'}>Use automatic</button></div>
      <div class="vn12-cityres" id="vn12CityRes"></div>
      <label class="vn12-opt"><span>Temperature</span><select id="vn12Units"><option value="auto">Automatic</option><option value="c">°C</option><option value="f">°F</option></select></label>`;
  }
  function wireWeather(b, draw) {
    const C = window.VNContext; if (!C) return;
    const u = b.querySelector('#vn12Units'); if (u) { u.value = (() => { try { return localStorage.getItem('vnctx_units') || 'auto'; } catch (_) { return 'auto'; } })(); u.onchange = e => { C.setUnits(e.target.value); draw(); }; }
    const q = b.querySelector('#vn12City'), res = b.querySelector('#vn12CityRes'); let t = 0;
    if (q) q.oninput = () => { clearTimeout(t); const v = q.value.trim(); if (v.length < 2) { res.innerHTML = ''; return; } t = setTimeout(async () => { const list = await C.searchPlaces(v); res.innerHTML = list.length ? list.map((r, i) => `<button type="button" class="vn12-city" data-i="${i}">${esc(r.name)}<small>${esc([r.state, r.country].filter(Boolean).join(', '))}</small></button>`).join('') : '<small>No city found.</small>'; res.querySelectorAll('.vn12-city').forEach(btn => btn.onclick = async () => { btn.disabled = true; await C.setPlace(list[+btn.dataset.i]); try { applyMood(); } catch (_) {} draw(); toast('Weather set to ' + list[+btn.dataset.i].name); }); }, 350); };
    const cl = b.querySelector('#vn12CityClear'); if (cl) cl.onclick = async () => { await C.clearPlace(); try { applyMood(); } catch (_) {} draw(); };
  }
  function autoBlock(cur) {
    const C = window.VNContext; if (!C) return '';
    let now = ''; try { const m = C.mood(), mm = byK(m.key); now = mm ? `${mm.e} ${esc(m.why)} → ${esc(mm.n)}` : ''; } catch (_) {}
    let pl = null; try { pl = C.place(); } catch (_) {}
    const where = C.locationOn() && pl && pl.city ? ' · ' + esc(pl.city) : '';
    return `<div class="vn12-auto" style="margin:12px 0 4px;padding:10px 12px;border-radius:14px;background:var(--background-secondary,rgba(127,127,127,.12))">
      <div style="font-weight:600;font-size:13px">${cur === 'auto' ? 'Auto right now' : 'Auto would pick'}: ${now || '…'}${where}</div>
      <label class="vn12-opt"><span>Use the weather</span><input type="checkbox" id="vn12Wx" ${C.weatherOn() ? 'checked' : ''}></label>
      <label class="vn12-opt"><span>Use my location (about 10 km, stays on this phone)</span><input type="checkbox" id="vn12Loc" ${C.locationOn() ? 'checked' : ''}></label>
      ${weatherBlock(C)}
      <p class="sub" style="margin:4px 0 0">Auto reads the time, real sunrise and sunset, season, festivals and public holidays, and the weather. Without location it uses your network's city, then your time zone's city. Or pick a city yourself below.</p></div>`;
  }
  function upcomingBlock() {   /* v129: the next festivals, tap one to preview its mood */
    let list = []; try { list = VNContext.upcoming(75).filter(f => f.mood && byK(f.mood)).slice(0, 6); } catch (_) {}
    if (!list.length) return '';
    return `<div class="vn12-up-h">Coming up</div><div class="vn12-ups">${list.map(f => { const m = byK(f.mood); return `<button class="vn12-up" data-k="${m.k}" data-n="${esc(f.name)}"><span>${m.e}</span><b>${esc(f.name)}</b><i>${f.in <= 0 ? 'now' : f.in === 1 ? 'tomorrow' : 'in ' + f.in + ' days'}</i></button>`; }).join('')}</div>`;
  }
  function moodSheet() {
    sheet('Mood & ambience', 'Colours, light and a little weather that follow how you feel.', (b) => {
      const draw = () => {
        const cur = get('vn12_mood', 'off');
        b.innerHTML = `<div class="vn12-moods">
          <button class="vn12-mood ${cur === 'off' ? 'on' : ''}" data-k="off"><div class="sw" style="background:var(--background-secondary,#eee)">🚫</div><b>Off</b></button>
          <button class="vn12-mood ${cur === 'auto' ? 'on' : ''}" data-k="auto"><div class="sw" style="background:linear-gradient(135deg,#FFA43C,#5B3CC4)">🕐</div><b>Auto (weather, time & festivals)</b></button>
          ${MOODS.map(m => `<button class="vn12-mood ${cur === m.k ? 'on' : ''}" data-k="${m.k}"><div class="sw" style="background:linear-gradient(135deg,${m.a},${m.b} 55%,${m.c})">${m.e}</div><b>${m.n}</b></button>`).join('')}
        </div>
        ${autoBlock(cur)}
        ${upcomingBlock()}
        <label class="vn12-opt"><span>Festival moods in Auto</span><input type="checkbox" id="vn12Fest" ${(() => { try { return VNContext.festivalsOn() ? 'checked' : ''; } catch (_) { return 'checked'; } })()}></label>
        <label class="vn12-opt"><span>Festival greeting screens</span><input type="checkbox" id="vn12Greet" ${(() => { try { return localStorage.getItem('vn_greet') !== '0' ? 'checked' : ''; } catch (_) { return 'checked'; } })()}></label>
        <button class="vn12-opt" id="vn12GreetAll" type="button" style="width:100%;text-align:left"><span>Preview all festival greetings</span><span aria-hidden="true">›</span></button>
        <label class="vn12-opt"><span>Ambient light</span><select id="vn12Int"><option value="subtle">Subtle</option><option value="medium">Medium</option><option value="strong">Strong</option></select></label>
        <label class="vn12-opt"><span>Also tint bubbles & buttons</span><input type="checkbox" id="vn12Tint" ${get('vn12_tint', '1') === '1' ? 'checked' : ''}></label>`;
        b.querySelectorAll('.vn12-mood').forEach(btn => btn.onclick = () => { set('vn12_mood', btn.dataset.k); if (btn.dataset.k === 'off') del('vn12_mood'); applyMood(); draw(); });
        b.querySelectorAll('.vn12-up').forEach(btn => btn.onclick = () => { set('vn12_mood', btn.dataset.k); applyMood(); draw(); toast('Previewing ' + btn.dataset.n + ' — pick Auto to go back'); });
        const fe = b.querySelector('#vn12Fest'); if (fe) fe.onchange = e => { try { VNContext.setFestivals(e.target.checked); } catch (_) {} setTimeout(() => { applyMood(); draw(); }, 200); };
        const gr = b.querySelector('#vn12Greet'); if (gr) gr.onchange = e => { try { localStorage.setItem('vn_greet', e.target.checked ? '1' : '0'); } catch (_) {} };
        const ga = b.querySelector('#vn12GreetAll'); if (ga) ga.onclick = () => { try { window.VNGreet.list(); } catch (_) { toast('Greetings are still loading.'); } };
        wireWeather(b, draw);
        const wx = b.querySelector('#vn12Wx'), loc = b.querySelector('#vn12Loc');
        if (wx) wx.onchange = e => { try { VNContext.setWeather(e.target.checked); } catch (_) {} setTimeout(draw, 900); };
        if (loc) loc.onchange = async e => {
          try {
            if (e.target.checked) { e.target.disabled = true; await VNContext.enableLocation(); const p = VNContext.place(); if (!(p && p.src === 'gps')) { toast('Location was not allowed, so Auto keeps using your time zone.'); await VNContext.disableLocation(); } }
            else await VNContext.disableLocation();
          } catch (_) { toast('Could not get your location.'); try { await VNContext.disableLocation(); } catch (_) {} }
          applyMood(); draw();
        };
        b.querySelector('#vn12Int').value = get('vn12_int', 'medium');
        b.querySelector('#vn12Int').onchange = e => { set('vn12_int', e.target.value); root.setAttribute('data-vn12-int', e.target.value); applyMood(); };
        b.querySelector('#vn12Tint').onchange = e => { set('vn12_tint', e.target.checked ? '1' : '0'); if (!e.target.checked) { root.style.removeProperty('--primary'); root.style.removeProperty('--vn-bubble-mine'); try { window.VN42 && VN42.applyBubbles(); } catch (_) {} } applyMood(); };
      };
      draw();
    });
  }
  function fontSheet() {
    sheet('Font style', 'Applies to the whole app. Fonts download once, then work offline.', (b, close) => {
      const cur = get('vn12_font', 'system');
      b.innerHTML = FONTS.map(f => `<button class="vn12-opt" style="width:100%;background:none;border:0;border-top:1px solid var(--border,#e5e5e5);cursor:pointer;color:inherit;font-family:${f[0] === 'system' ? 'inherit' : '"' + f[0] + '"'},sans-serif;font-size:calc(17px * var(--vn-font-scale,1))" data-k="${esc(f[0])}"><span>${esc(f[1])}</span><span>${cur === f[0] ? '✓' : ''}</span></button>`).join('');
      FONTS.slice(1).forEach(f => { if (!document.querySelector('link[data-v12prev="' + f[0] + '"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.v12prev = f[0]; l.href = 'https://fonts.googleapis.com/css2?family=' + f[2] + '&display=swap'; document.head.appendChild(l); } });
      b.querySelectorAll('[data-k]').forEach(btn => btn.onclick = () => { set('vn12_font', btn.dataset.k); applyFont(); close(); });
    });
  }
  function logoSheet() {
    sheet('Your logo', 'Make the app icon yours. Download it to use as your home-screen / APK icon.', (b) => {
      const prof = (typeof currentProfile !== 'undefined' && currentProfile) || {};
      const cfg = logoCfg(); if (!cfg.t) cfg.t = ((prof.display_name || prof.username || 'VN').trim().split(/\s+/).map(w => w[0]).join('') || 'VN').toUpperCase().slice(0, 2);
      const draw = () => {
        b.innerHTML = `<div class="vn12-logo-prev">${logoSvg(cfg, 120)}</div>
          <label class="vn12-opt"><span>Letters</span><input type="text" id="vn12LT" maxlength="3" value="${esc(cfg.t)}" style="width:90px;text-align:center"></label>
          <label class="vn12-opt"><span>Or an emoji</span><input type="text" id="vn12LE" maxlength="2" value="${esc(cfg.emoji)}" placeholder="🙂" style="width:90px;text-align:center"></label>
          <label class="vn12-opt"><span>Shape</span><select id="vn12LS"><option value="squircle">Rounded</option><option value="circle">Circle</option><option value="square">Square</option></select></label>
          <div class="vn12-sw-row">${LOGO_GRADS.map((g, i) => `<button data-g="${i}" class="${cfg.g === i ? 'on' : ''}" style="background:linear-gradient(135deg,${g[0]},${g[1]})" aria-label="Colour ${i + 1}"></button>`).join('')}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="vn12-btn" id="vn12LSave">Use this logo</button><button class="vn12-btn ghost" id="vn12LPng">Download PNG</button><button class="vn12-btn ghost" id="vn12LMask">Download maskable</button><button class="vn12-btn ghost" id="vn12LReset">Reset</button></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="vn12-btn ghost" id="vn12LPhoto">${cfg.img ? 'Change photo' : 'Use a photo'}</button>${cfg.img ? '<button class="vn12-btn ghost" id="vn12LNoPhoto">Remove photo</button>' : ''}<button class="vn12-btn" id="vn12LPack">Download full icon pack (.zip)</button><input type="file" id="vn12LFile" accept="image/*" hidden></div>`;
        b.querySelector('#vn12LS').value = cfg.shape;
        const upd = () => { b.querySelector('.vn12-logo-prev').innerHTML = logoSvg(cfg, 120); };
        b.querySelector('#vn12LT').oninput = e => { cfg.t = e.target.value.toUpperCase(); upd(); };
        b.querySelector('#vn12LE').oninput = e => { cfg.emoji = e.target.value; upd(); };
        b.querySelector('#vn12LS').onchange = e => { cfg.shape = e.target.value; upd(); };
        b.querySelectorAll('[data-g]').forEach(x => x.onclick = () => { cfg.g = +x.dataset.g; b.querySelectorAll('[data-g]').forEach(y => y.classList.toggle('on', y === x)); upd(); });
        b.querySelector('#vn12LSave').onclick = () => { set('vn12_logo', JSON.stringify(cfg)); applyLogo(); toast('Logo updated'); };
        b.querySelector('#vn12LPng').onclick = () => downloadPng(cfg, 512, false, 'vn-logo-512.png');
        b.querySelector('#vn12LMask').onclick = () => downloadPng(cfg, 512, true, 'vn-logo-maskable-512.png');
        b.querySelector('#vn12LPhoto').onclick = () => b.querySelector('#vn12LFile').click();
        b.querySelector('#vn12LFile').onchange = async e => {
          const f = e.target.files && e.target.files[0]; if (!f) return;
          try { cfg.img = await photoToSquare(f); draw(); } catch (_) { toast('Could not read that image'); }
        };
        if (b.querySelector('#vn12LNoPhoto')) b.querySelector('#vn12LNoPhoto').onclick = () => { delete cfg.img; draw(); };
        b.querySelector('#vn12LPack').onclick = async () => { toast('Building icon pack…'); try { await downloadIconPack(cfg); } catch (_) { toast('Could not build the pack'); } };
        b.querySelector('#vn12LReset').onclick = () => { del('vn12_logo'); toast('Reset. Reload to see the original logo.'); };
      };
      draw();
    });
  }
  window.VN12 = { autoWhy: () => { const m = ctxMood(); return m ? m.why : ''; }, currentMood: () => { const k = moodOverride || get('vn12_mood', 'off'); const r = k === 'auto' ? autoMood() : k; return byK(r) ? r : ''; }, moods: () => MOODS.map(m => ({ k: m.k, n: m.n, e: m.e, a: m.a, b: m.b, c: m.c })), setMoodOverride: k => { moodOverride = k || null; applyMood(); }, openMood: moodSheet, openFont: fontSheet, openLogo: logoSheet, applyMood, jump: id => jumpTo(id),
    /* v14: used by the AI tab to change look-and-feel on request */
    getMood: () => get('vn12_mood', 'off'), setMood: k => { if (k === 'off') del('vn12_mood'); else set('vn12_mood', k); applyMood(); },
    fonts: () => FONTS.map(f => ({ k: f[0], n: f[1] })), getFont: () => get('vn12_font', 'system'), setFont: k => { set('vn12_font', k); applyFont(); } };

  /* ---- entries in Settings → Appearance ---- */
  /* plan75 U1: rows come from the shared Settings builder */
  function rowBtn(iconPath, title, sub, fn) {
    return VNSettings.rowEl({ iconPath, title, sub, end: '›', onClick: fn, data: { vn12: '1' } });
  }
  function injectSettingsEntries() {
    if (!window.VNSettings || !VNSettings.inject) return false;
    return VNSettings.inject('appearance', {
      heading: 'Mood & font', at: 'start', marker: 'vn12', keywords: 'theme ambience typeface',
      rows: [
        rowBtn('<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/>', 'Mood & ambience', 'Themes that follow your mood, time of day or weather', moodSheet),
        rowBtn('<path d="M4 7V5h16v2"/><path d="M9 19h6"/><path d="M12 5v14"/>', 'Font style', 'Poppins, Nunito, Playfair, handwriting and more', fontSheet)
      ]
    });
  }

  /* =====================================================
     5. REPLY: tap to jump
  ===================================================== */
  function jumpTo(id) {
    const box = $('messages'); if (!box || !id) return false;
    const row = box.querySelector(`.message-row[data-message-id="${CSS.escape(String(id))}"]`);
    if (!row) return false;
    row.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
    row.classList.remove('vn12-jump'); void row.offsetWidth; row.classList.add('vn12-jump');
    setTimeout(() => row.classList.remove('vn12-jump'), 1500);
    return true;
  }
  function initReplyJump() {
    const box = $('messages'); if (!box || box.dataset.vn12Reply) return; box.dataset.vn12Reply = '1';
    let downX = 0, downY = 0;
    box.addEventListener('pointerdown', e => { downX = e.clientX; downY = e.clientY; }, { passive: true, capture: true });
    box.addEventListener('click', async e => {
      const p = e.target.closest && e.target.closest('.reply-preview'); if (!p) return;
      if (Math.abs(e.clientX - downX) > 8 || Math.abs(e.clientY - downY) > 8) return;
      const id = p.dataset.replyToId || p.dataset.replyMessageId; if (!id) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if (jumpTo(id)) { try { navigator.vibrate && navigator.vibrate(8); } catch (_) {} return; }
      /* not loaded yet: let the Pro search code load it from the on-device archive / server */
      try { if (window.VNPro && VNPro.jumpToMessage) { await VNPro.jumpToMessage(id); return; } } catch (_) {}
      toast('That message is older than what is loaded. Scroll up to load more.');
    }, true);
  }

  /* =====================================================
     6. REACTION burst + heavy-chat guard + new message pop
  ===================================================== */
  function burst(chip) {
    if (reduced()) return;
    const bubble = chip.closest('.bubble'); if (!bubble) return;
    const cr = chip.getBoundingClientRect(), br = bubble.getBoundingClientRect();
    const cx = cr.left - br.left + cr.width / 2, cy = cr.top - br.top + cr.height / 2;
    for (let i = 0; i < 7; i++) {
      const s = document.createElement('i'); s.className = 'vn12-spark';
      const ang = (Math.PI * 2 * i) / 7, d = 22 + Math.random() * 14;
      s.style.left = cx + 'px'; s.style.top = cy + 'px';
      s.style.setProperty('--dx', Math.cos(ang) * d + 'px'); s.style.setProperty('--dy', Math.sin(ang) * d - 8 + 'px');
      s.style.background = i % 2 ? 'var(--vn12-c)' : 'var(--vn12-a)';
      bubble.appendChild(s); setTimeout(() => s.remove(), 750);
    }
    const row = bubble.closest('.message-row'); if (row) { row.classList.remove('vn12-ripple'); void row.offsetWidth; row.classList.add('vn12-ripple'); setTimeout(() => row.classList.remove('vn12-ripple'), 800); }
  }
  const heavyCheck = debounce(() => { const n = ($('messages') || {}).childElementCount || 0; root.classList.toggle('vn12-heavy', n > 350); }, 400);
  function initMessageWatch() {
    const box = $('messages'); if (!box || box.dataset.vn12Watch) return; box.dataset.vn12Watch = '1';
    let last = 0;
    new MutationObserver(muts => {
      heavyCheck();
      for (const m of muts) for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.classList && n.classList.contains('reaction') && n.classList.contains('pop')) burst(n);
        else if (n.classList && n.classList.contains('message-row') && Date.now() - last > 0 && n.nextElementSibling === null && !reduced() && (box.scrollHeight - box.scrollTop - box.clientHeight) < 400) { n.classList.add('vn12-newmsg'); setTimeout(() => n.classList.remove('vn12-newmsg'), 400); }
      }
    }).observe(box, { childList: true, subtree: true });
  }

  /* =====================================================
     7. AI tab like Gemini
  ===================================================== */
  const AI_EMOJI = ['✍️', '💡', '🗓️', '💻'];
  function polishAiWelcome() {
    const w = document.querySelector('#aiMessages .ai-welcome'); if (!w || w.dataset.vn12) return; w.dataset.vn12 = '1';
    const prof = (typeof currentProfile !== 'undefined' && currentProfile) || {};
    const name = (prof.display_name || prof.username || '').trim().split(/\s+/)[0];
    /* v41: the welcome card is built complete in app.js (face, name, capability cards); nothing to patch here. */
  }
  function initAi() {
    const box = $('aiMessages'); if (!box || box.dataset.vn12) return; box.dataset.vn12 = '1';
    new MutationObserver(() => polishAiWelcome()).observe(box, { childList: true });
    polishAiWelcome();
    const ta = $('aiInput');
    if (ta) {
      let fq = 0; const fit = () => { if (fq) return; fq = requestAnimationFrame(() => { fq = 0; ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; }); };
      ta.addEventListener('input', fit, { passive: true });
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window) && $('aiSendBtn')) { e.preventDefault(); $('aiSendBtn').click(); setTimeout(fit, 0); } });
    }
  }

  /* =====================================================
     8. Together: reliable full screen
  ===================================================== */
  const FS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>';
  function enhanceStage(stage) {
    if (stage.dataset.vn12) return; stage.dataset.vn12 = '1';
    const body = stage.querySelector('#vntgBody'), top = stage.querySelector('.vntg-top'), full = stage.querySelector('#vntgFull');
    if (!body || !full) return;
    const f = document.createElement('button'); f.type = 'button'; f.id = 'vn12FsFloat'; f.setAttribute('aria-label', 'Full screen'); f.innerHTML = FS_ICON;
    f.onclick = e => { e.stopPropagation(); full.click(); try { if (screen.orientation && screen.orientation.lock && !document.fullscreenElement) screen.orientation.lock('landscape').catch(() => {}); else if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {} };
    body.appendChild(f);
    let idleT;
    const wake = () => { f.classList.remove('idle'); top && top.classList.add('vn12-show'); clearTimeout(idleT); idleT = setTimeout(() => { f.classList.add('idle'); top && top.classList.remove('vn12-show'); }, 3200); };
    body.addEventListener('pointerdown', wake, { passive: true });
    stage.addEventListener('mousemove', wake, { passive: true });
    /* double-tap the picture = full screen */
    let lastTap = 0;
    body.addEventListener('pointerup', e => {
      if (e.target.closest('button,a,input,.vntg-controls')) return;
      const n = Date.now(); if (n - lastTap < 300) { full.click(); lastTap = 0; } else lastTap = n;
    }, { passive: true });
    wake();
  }
  function initTogether() {
    const check = () => { const s = $('vntgStage'); if (s) enhanceStage(s); };
    new MutationObserver(debounce(check, 60)).observe(document.body, { childList: true });
    check();
  }

  /* =====================================================
     9. Connection banner
  ===================================================== */
  function initNet() {
    const b = document.createElement('div'); b.id = 'vn12Net'; b.setAttribute('role', 'status'); document.body.appendChild(b);
    let t;
    const show = (txt, ok) => { b.textContent = txt; b.classList.toggle('ok', !!ok); b.classList.add('show'); clearTimeout(t); if (ok) t = setTimeout(() => b.classList.remove('show'), 2200); };
    window.addEventListener('offline', () => show('Offline · messages will send when you are back', false));
    window.addEventListener('online', () => show('Back online', true));
    if (!navigator.onLine) show('Offline · messages will send when you are back', false);
    const c = navigator.connection;
    if (c) c.addEventListener('change', () => { if (navigator.onLine && (c.effectiveType === 'slow-2g' || c.effectiveType === '2g')) show('Weak connection · sending carefully', false); else if (navigator.onLine) b.classList.remove('show'); });
  }

  /* =====================================================
     boot
  ===================================================== */
  function boot() {
    safe(applyFont, 'font'); safe(applyMood, 'mood'); safe(applyLogo, 'logo'); safe(initNet, 'net');
    const tick = () => { safe(initReplyJump, 'reply'); safe(initMessageWatch, 'watch'); safe(initAi, 'ai'); safe(injectSettingsEntries, 'settings'); };
    tick();
    safe(initTogether, 'together');
    /* v44: this watcher used to run on EVERY DOM change (each message, each song row). It now ignores the busy lists. */
    const run44 = debounce(() => { tick(); safe(applyLogo, 'logo'); }, 500);
    const busy44 = '#messages, #chatList, #vnmList, .vnm-list, #aiMessages, .vn-cm, #vn43Fx';
    new MutationObserver(recs => {
      for (let i = 0; i < recs.length; i++) { const t = recs[i].target; if (!(t && t.nodeType === 1 && t.closest && t.closest(busy44))) { run44(); return; } }
    }).observe(document.body, { childList: true, subtree: true });
    if (window.VNX && VNX.commands && VNX.commands.register) safe(() => {
      VNX.commands.register({ id: 'v12-mood', title: 'Change mood & ambience', keywords: 'theme weather ambient', run: moodSheet });
      VNX.commands.register({ id: 'v12-font', title: 'Change font style', keywords: 'typeface text', run: fontSheet });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
