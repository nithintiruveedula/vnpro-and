/* =========================================================
   VNmessenger v15
   1. Scroll-to-latest button pinned to the bottom-right, above the composer
   2. Media editor before sending (like WhatsApp):
        photos  -> crop, rotate, flip, draw, blur, text, emoji, filters, caption
        videos  -> trim (send only a part), mute, caption
   3. More options under Settings -> Account (profile)
   4. Smoothness helpers for weak devices

   No new database tables, no new requests. Everything is done on the device,
   so edited photos / trimmed clips are also smaller to upload (free-tier friendly).
========================================================= */
(() => {
  'use strict';
  if (window.VN15) return;

  const $ = id => document.getElementById(id);
  const toast = (m, t) => { try { typeof showToast === 'function' ? showToast(m, t) : console.info('[VN]', m); } catch (_) {} };
  const lsGet = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lowEnd = () => (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
  const xp = (k, d) => { try { const v = window.VNX && VNX.get(k); return v === undefined || v === null ? d : v; } catch (_) { return d; } };
  const MAX_SIDE = () => ({ sm: 1280, md: 1600, hd: 2400 }[xp('x_editQuality', 'md')] || (lowEnd() ? 1280 : 1600));
  const safe = (fn, tag) => { try { return fn(); } catch (e) { try { window.VNPro && VNPro.logErr && VNPro.logErr('v15-' + (tag || ''), e); } catch (_) {} console.warn('[v15]', tag, e); } };
  const ICON = {
    crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
    rotate: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    flip: '<path d="M12 3v18"/><path d="M8 7 3 12l5 5V7z"/><path d="M16 7l5 5-5 5V7z"/>',
    draw: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    blur: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7" stroke-dasharray="2 3"/>',
    text: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>',
    emoji: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/>',
    filter: '<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/>',
    undo: '<polyline points="1 4 1 10 7 10"/><path d="M3.5 15a9 9 0 1 0 2.1-9.4L1 10"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    play: '<polygon points="6 4 20 12 6 20 6 4" fill="currentColor"/>',
    pause: '<rect x="6" y="4" width="4" height="16" fill="currentColor"/><rect x="14" y="4" width="4" height="16" fill="currentColor"/>',
    mute: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
    sound: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'
  };
  const ic = n => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n] || ''}</svg>`;

  /* =====================================================
     1. Scroll-to-latest button: bottom-right, above the composer
  ===================================================== */
  function pinFab() {
    const view = $('chatView'), comp = document.querySelector('#chatView .composer') || document.querySelector('.composer');
    if (!view || !comp) return false;
    const upd = () => { const h = comp.offsetHeight || 0; view.style.setProperty('--vn15-fab-b', (h + 14) + 'px'); };
    upd();
    if (window.ResizeObserver) new ResizeObserver(upd).observe(comp); else window.addEventListener('resize', upd, { passive: true });
    return true;
  }

  /* =====================================================
     2. Media editor
  ===================================================== */
  let pendingCaption = '', pendingFragment = '';
  const takeCaption = () => { const c = pendingCaption; pendingCaption = ''; return c; };
  const takeClipFragment = () => { const f = pendingFragment; pendingFragment = ''; return f; };

  const fmtT = s => { s = Math.max(0, s || 0); const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + String(r).padStart(2, '0'); };
  const once = (el, ev, ms = 15000) => new Promise((res, rej) => { const t = setTimeout(() => { el.removeEventListener(ev, h); rej(new Error('timeout ' + ev)); }, ms); const h = () => { clearTimeout(t); res(); }; el.addEventListener(ev, h, { once: true }); });

  const COLORS = ['#ffffff', '#111111', '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#0a84ff', '#bf5af2', '#ff5fa2'];
  const EMOJI = ['😀', '😂', '😍', '🥰', '😎', '🥳', '😭', '😡', '👍', '👏', '🙏', '🔥', '💯', '❤️', '✨', '🎉', '🎂', '🌹', '⭐', '💪', '👀', '🤝', '😴', '🤔'];
  const PRESETS = [
    ['none', 'Original', ''], ['vivid', 'Vivid', 'saturate(1.5) contrast(1.08)'], ['warm', 'Warm', 'sepia(.28) saturate(1.25) brightness(1.04)'],
    ['cool', 'Cool', 'saturate(.9) brightness(1.04) contrast(1.05)'], ['fade', 'Fade', 'contrast(.88) brightness(1.1) saturate(.85)'],
    ['mono', 'Mono', 'grayscale(1) contrast(1.1)'], ['sepia', 'Sepia', 'sepia(.85)'], ['drama', 'Drama', 'contrast(1.3) saturate(1.1) brightness(.95)'],
    /* v120: 12 more looks (only brightness / contrast / saturate / grayscale / sepia, so the preview and the saved picture always match, even without ctx.filter) */
    ['noir', 'Noir', 'grayscale(1) contrast(1.35) brightness(.9)'], ['chrome', 'Chrome', 'contrast(1.2) saturate(1.3) brightness(1.05)'], ['golden', 'Golden', 'sepia(.45) saturate(1.5) brightness(1.06)'],
    ['dreamy', 'Dreamy', 'brightness(1.12) contrast(.9) saturate(1.2)'], ['retro', 'Retro', 'sepia(.5) contrast(.92) saturate(.9)'], ['pop', 'Pop', 'saturate(1.9) contrast(1.15)'],
    ['matte', 'Matte', 'contrast(.85) brightness(1.05) saturate(.8)'], ['frost', 'Frost', 'saturate(.7) brightness(1.1) contrast(1.05)'], ['sunset', 'Sunset', 'sepia(.35) saturate(1.7) contrast(1.05)'],
    ['midnight', 'Midnight', 'brightness(.8) contrast(1.25) saturate(1.1)'], ['pastel', 'Pastel', 'brightness(1.15) saturate(.75) contrast(.88)'], ['film', 'Film', 'sepia(.2) contrast(1.15) saturate(.85) brightness(.97)']
  ];

  function filterString(f) {
    const p = (PRESETS.find(x => x[0] === f.preset) || PRESETS[0])[2];
    const adj = [];
    if (f.b !== 100) adj.push(`brightness(${f.b / 100})`);
    if (f.c !== 100) adj.push(`contrast(${f.c / 100})`);
    if (f.s !== 100) adj.push(`saturate(${f.s / 100})`);
    if (f.w > 0) adj.push(`sepia(${f.w / 100})`);
    if (f.gs > 0) adj.push(`grayscale(${f.gs / 100})`);
    if (f.h > 0) adj.push(`hue-rotate(${f.h}deg)`);          /* v138 */
    if (f.bl > 0) adj.push(`blur(${f.bl / 2}px)`);            /* v138: soften */
    return [p, adj.join(' ')].filter(Boolean).join(' ') || 'none';
  }

  /* applies "brightness() contrast() saturate() grayscale() sepia()" to a canvas, with a pixel fallback where ctx.filter is missing (Safari < 18) */
  function applyFilterToCanvas(src, css) {
    const out = document.createElement('canvas'); out.width = src.width; out.height = src.height;
    const g = out.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, out.width, out.height);
    if (css === 'none') { g.drawImage(src, 0, 0); return out; }
    if ('filter' in g) { g.filter = css; g.drawImage(src, 0, 0); g.filter = 'none'; return out; }
    g.drawImage(src, 0, 0);
    const img = g.getImageData(0, 0, out.width, out.height), d = img.data;
    const ops = []; css.replace(/(\w+)\(([\d.]+)\)/g, (_, n, v) => { ops.push([n, parseFloat(v)]); return ''; });
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], gg = d[i + 1], b = d[i + 2];
      for (const [n, v] of ops) {
        if (n === 'brightness') { r *= v; gg *= v; b *= v; }
        else if (n === 'contrast') { r = (r - 128) * v + 128; gg = (gg - 128) * v + 128; b = (b - 128) * v + 128; }
        else if (n === 'saturate') { const l = .2126 * r + .7152 * gg + .0722 * b; r = l + (r - l) * v; gg = l + (gg - l) * v; b = l + (b - l) * v; }
        else if (n === 'grayscale') { const l = .2126 * r + .7152 * gg + .0722 * b; r += (l - r) * v; gg += (l - gg) * v; b += (l - b) * v; }
        else if (n === 'sepia') { const nr = .393 * r + .769 * gg + .189 * b, ng = .349 * r + .686 * gg + .168 * b, nb = .272 * r + .534 * gg + .131 * b; r += (nr - r) * v; gg += (ng - gg) * v; b += (nb - b) * v; }
      }
      d[i] = clamp(r, 0, 255); d[i + 1] = clamp(gg, 0, 255); d[i + 2] = clamp(b, 0, 255);
    }
    g.putImageData(img, 0, 0);
    return out;
  }

  const canvasBlob = (c, type, q) => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Could not save the picture.')), type, q));

  async function loadBitmap(file, maxSide) {
    let bmp = null;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_) {}
    if (!bmp) {
      bmp = await new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('This picture could not be opened.')); }; im.src = u; });
    }
    const w0 = bmp.width || bmp.naturalWidth, h0 = bmp.height || bmp.naturalHeight;
    const k = Math.min(1, maxSide / Math.max(w0, h0));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) try { bmp.close(); } catch (_) {}
    return c;
  }

  /* ---------- the editor shell ---------- */
  function shell(kind, title) {
    const root = document.createElement('div');
    root.className = 'vn15-ed'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', title || (kind === 'video' ? 'Trim video' : 'Edit photo'));
    root.innerHTML = `
      <header class="vn15-top">
        <button type="button" class="vn15-ib" data-act="close" aria-label="Cancel">${ic('close')}</button>
        <span class="vn15-title">${title || (kind === 'video' ? 'Trim video' : 'Edit photo')}</span>
        <button type="button" class="vn15-ib" data-act="undo" aria-label="Undo" ${kind === 'video' ? 'hidden' : ''}>${ic('undo')}</button>
      </header>
      <div class="vn15-stage"><div class="vn15-wrap"></div><div class="vn15-busy" hidden><i></i><span></span><button type="button" data-act="cancelbusy">Cancel</button></div></div>
      <div class="vn15-panel"></div>
      <div class="vn15-tools"></div>
      <footer class="vn15-foot">
        <input type="text" class="vn15-cap" maxlength="500" placeholder="Add a caption…" aria-label="Caption" enterkeyhint="send">
        <button type="button" class="vn15-send" data-act="send" aria-label="Send">${ic('send')}</button>
      </footer>`;
    document.body.appendChild(root);
    document.documentElement.classList.add('vn15-open');
    return root;
  }
  const closeShell = root => { root.remove(); document.documentElement.classList.remove('vn15-open'); };

  /* ---------- PHOTO ---------- */
  async function editPhoto(file, opts) {
    opts = opts || {};
    const root = shell('photo', opts.annotate ? 'Annotate photo' : '');
    const wrap = root.querySelector('.vn15-wrap'), stage = root.querySelector('.vn15-stage'), panel = root.querySelector('.vn15-panel'), tools = root.querySelector('.vn15-tools');
    const cap = root.querySelector('.vn15-cap');
    let work;
    try { work = await loadBitmap(file, MAX_SIDE()); } catch (e) { closeShell(root); toast(e.message || 'This picture could not be opened.', 'error'); return null; }
    const ctx = () => work.getContext('2d');
    wrap.appendChild(work); work.className = 'vn15-cv';
    const hist = []; let fit = 1, tool = 'none', dirty = false;
    const filt = { preset: 'none', b: 100, c: 100, s: 100, w: 0, gs: 0, h: 0, bl: 0 };
    let floating = null;      // {el, text, color, size, x, y}
    let audio = opts.audio && opts.audio.track ? { track: opts.audio.track, clip: opts.audio.clip || null } : null;   // v98: story music { track, clip }
    let draw = { color: '#ff3b30', size: 6 }, txt = { color: '#ffffff', size: 44 };
    let cropBox = null, cropAspect = null;

    const snapshot = () => { const c = document.createElement('canvas'); c.width = work.width; c.height = work.height; c.getContext('2d').drawImage(work, 0, 0); return c; };
    const pushHist = () => { hist.push(snapshot()); if (hist.length > (lowEnd() ? 3 : 6)) hist.shift(); dirty = true; };
    const restore = c => { work.width = c.width; work.height = c.height; ctx().drawImage(c, 0, 0); layout(); };
    function layout() {
      const aw = stage.clientWidth - 16, ah = stage.clientHeight - 16;
      fit = Math.min(aw / work.width, ah / work.height);
      work.style.width = Math.round(work.width * fit) + 'px'; work.style.height = Math.round(work.height * fit) + 'px';
      wrap.style.width = work.style.width; wrap.style.height = work.style.height;
      if (cropBox) drawCrop();
      if (floating) placeFloating();
    }
    const refreshFilter = () => { work.style.filter = filterString(filt) === 'none' ? '' : filterString(filt); };
    const isFiltered = () => filterString(filt) !== 'none';
    const px = e => { const r = work.getBoundingClientRect(); return { x: (e.clientX - r.left) * work.width / r.width, y: (e.clientY - r.top) * work.height / r.height }; };

    /* --- floating text / emoji --- */
    function addFloating(text, color, size, isEmoji) {
      commitFloating();
      const el = document.createElement('div'); el.className = 'vn15-fl' + (isEmoji ? ' emoji' : '');
      el.textContent = text; el.style.color = color; el.tabIndex = 0;
      wrap.appendChild(el);
      floating = { el, text, color, size, x: work.width / 2, y: work.height / 2, emoji: !!isEmoji };
      placeFloating();
      let drag = null;
      el.addEventListener('pointerdown', e => { drag = { dx: e.clientX, dy: e.clientY, ox: floating.x, oy: floating.y }; el.setPointerCapture(e.pointerId); e.preventDefault(); });
      el.addEventListener('pointermove', e => { if (!drag) return; floating.x = clamp(drag.ox + (e.clientX - drag.dx) / fit, 0, work.width); floating.y = clamp(drag.oy + (e.clientY - drag.dy) / fit, 0, work.height); placeFloating(); });
      const end = () => { drag = null; }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
      updateFloatingBtns();
    }
    function placeFloating() {
      if (!floating) return;
      const e = floating.el; e.style.left = floating.x * fit + 'px'; e.style.top = floating.y * fit + 'px'; e.style.fontSize = Math.max(10, floating.size * fit) + 'px'; e.style.color = floating.color;
    }
    function commitFloating() {
      if (!floating) return;
      const f = floating; floating = null; f.el.remove();
      if (!f.text.trim()) { updateFloatingBtns(); return; }
      pushHist();
      const g = ctx(); g.save();
      g.font = `${f.emoji ? 400 : 800} ${f.size}px ${f.emoji ? '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",' : ''}system-ui,-apple-system,"Segoe UI",Roboto,sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      const lines = f.text.split('\n'), lh = f.size * 1.18, y0 = f.y - (lines.length - 1) * lh / 2;
      lines.forEach((ln, i) => {
        if (!f.emoji) { g.lineWidth = Math.max(2, f.size / 7); g.strokeStyle = (f.color === '#111111' ? 'rgba(255,255,255,.7)' : 'rgba(0,0,0,.55)'); g.strokeText(ln, f.x, y0 + i * lh); }
        g.fillStyle = f.color; g.fillText(ln, f.x, y0 + i * lh);
      });
      g.restore(); updateFloatingBtns();
    }
    let updateFloatingBtns = () => {};

    /* --- crop --- */
    function startCrop() {
      const m = Math.round(Math.min(work.width, work.height) * .06);
      cropBox = { x: m, y: m, w: work.width - 2 * m, h: work.height - 2 * m };
      if (!wrap.querySelector('.vn15-crop')) {
        const el = document.createElement('div'); el.className = 'vn15-crop';
        el.innerHTML = '<i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i>';
        wrap.appendChild(el);
        let drag = null;
        el.addEventListener('pointerdown', e => { drag = { h: e.target.dataset.h || 'move', sx: e.clientX, sy: e.clientY, b: { ...cropBox } }; el.setPointerCapture(e.pointerId); e.preventDefault(); });
        el.addEventListener('pointermove', e => {
          if (!drag) return;
          const dx = (e.clientX - drag.sx) / fit, dy = (e.clientY - drag.sy) / fit, b = drag.b, minS = 40;
          let { x, y, w, h } = b;
          if (drag.h === 'move') { x = clamp(b.x + dx, 0, work.width - b.w); y = clamp(b.y + dy, 0, work.height - b.h); }
          else {
            let x1 = b.x, y1 = b.y, x2 = b.x + b.w, y2 = b.y + b.h;
            if (drag.h.includes('w')) x1 = clamp(b.x + dx, 0, x2 - minS); if (drag.h.includes('e')) x2 = clamp(x2 + dx, x1 + minS, work.width);
            if (drag.h.includes('n')) y1 = clamp(b.y + dy, 0, y2 - minS); if (drag.h.includes('s')) y2 = clamp(y2 + dy, y1 + minS, work.height);
            w = x2 - x1; h = y2 - y1; x = x1; y = y1;
            if (cropAspect) {
              h = w / cropAspect; if (drag.h.includes('n')) y = y2 - h; if (y < 0) { y = 0; h = y2 - y; w = h * cropAspect; if (drag.h.includes('w')) x = x2 - w; }
              if (y + h > work.height) { h = work.height - y; w = h * cropAspect; if (drag.h.includes('w')) x = x2 - w; }
            }
          }
          cropBox = { x, y, w, h }; drawCrop();
        });
        const end = () => { drag = null; }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
      }
      drawCrop();
    }
    function drawCrop() { const el = wrap.querySelector('.vn15-crop'); if (!el || !cropBox) return; Object.assign(el.style, { left: cropBox.x * fit + 'px', top: cropBox.y * fit + 'px', width: cropBox.w * fit + 'px', height: cropBox.h * fit + 'px' }); }
    function endCrop() { const el = wrap.querySelector('.vn15-crop'); if (el) el.remove(); cropBox = null; }
    function setAspect(a) {
      cropAspect = a; if (!cropBox) return;
      if (a) { let w = cropBox.w, h = w / a; if (h > work.height) { h = work.height; w = h * a; } if (w > work.width) { w = work.width; h = w / a; } cropBox = { x: clamp(cropBox.x, 0, work.width - w), y: clamp(cropBox.y, 0, work.height - h), w, h }; }
      drawCrop();
    }
    function applyCrop() {
      if (!cropBox) return;
      pushHist();
      const b = cropBox, src = snapshot();
      work.width = Math.max(1, Math.round(b.w)); work.height = Math.max(1, Math.round(b.h));
      ctx().drawImage(src, Math.round(b.x), Math.round(b.y), work.width, work.height, 0, 0, work.width, work.height);
      endCrop(); layout();
    }
    function rotate() {
      commitFloating(); pushHist();
      const src = snapshot(); work.width = src.height; work.height = src.width;
      const g = ctx(); g.save(); g.translate(work.width / 2, work.height / 2); g.rotate(Math.PI / 2); g.drawImage(src, -src.width / 2, -src.height / 2); g.restore();
      if (cropBox) { endCrop(); startCrop(); } layout();
    }
    function flip() {
      commitFloating(); pushHist();
      const src = snapshot(), g = ctx(); g.save(); g.translate(work.width, 0); g.scale(-1, 1); g.drawImage(src, 0, 0); g.restore();
    }

    /* --- drawing / blur on the canvas --- */
    let stroke = null;
    work.addEventListener('pointerdown', e => {
      if (tool !== 'draw' && tool !== 'blur') return;
      commitFloating(); pushHist(); work.setPointerCapture(e.pointerId);
      const p = px(e); stroke = { last: p };
      if (tool === 'draw') { const g = ctx(); g.fillStyle = draw.color; g.beginPath(); g.arc(p.x, p.y, draw.size * work.width / 800 / 2 + .5, 0, 7); g.fill(); }
      else mosaic(p);
      e.preventDefault();
    });
    work.addEventListener('pointermove', e => {
      if (!stroke) return;
      const p = px(e), g = ctx();
      if (tool === 'draw') { g.strokeStyle = draw.color; g.lineWidth = draw.size * work.width / 800; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(stroke.last.x, stroke.last.y); g.lineTo(p.x, p.y); g.stroke(); }
      else mosaic(p);
      stroke.last = p; e.preventDefault();
    });
    const endStroke = () => { stroke = null; };
    work.addEventListener('pointerup', endStroke); work.addEventListener('pointercancel', endStroke);
    function mosaic(p) {
      const r = Math.max(14, draw.size * work.width / 800 * 3), g = ctx();
      const x = Math.round(clamp(p.x - r, 0, work.width - 1)), y = Math.round(clamp(p.y - r, 0, work.height - 1));
      const w = Math.min(Math.round(r * 2), work.width - x), h = Math.min(Math.round(r * 2), work.height - y);
      if (w < 2 || h < 2) return;
      const t = document.createElement('canvas'), k = Math.max(4, Math.round(r / 3)); t.width = Math.max(1, Math.round(w / k)); t.height = Math.max(1, Math.round(h / k));
      t.getContext('2d').drawImage(work, x, y, w, h, 0, 0, t.width, t.height);
      g.save(); g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.clip(); g.imageSmoothingEnabled = false; g.drawImage(t, 0, 0, t.width, t.height, x, y, w, h); g.restore();
    }

    /* --- panels --- */
    const swatches = (cur, on) => `<div class="vn15-sw">${COLORS.map(c => `<button type="button" class="${c === cur ? 'on' : ''}" data-c="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}</div>`;
    function showPanel() {
      panel.innerHTML = ''; panel.classList.toggle('on', tool !== 'none');
      if (tool === 'crop') {
        panel.innerHTML = `<div class="vn15-row"><button data-a="">Free</button><button data-a="1">1:1</button><button data-a="${4 / 3}">4:3</button><button data-a="${3 / 4}">3:4</button><button data-a="${16 / 9}">16:9</button><button data-a="${9 / 16}">9:16</button></div><div class="vn15-row"><button data-do="rot">${ic('rotate')}<span>Rotate</span></button><button data-do="flip">${ic('flip')}<span>Flip</span></button><button class="vn15-pri" data-do="cropok">${ic('check')}<span>Apply crop</span></button></div>`;
        panel.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { setAspect(b.dataset.a ? parseFloat(b.dataset.a) : null); panel.querySelectorAll('[data-a]').forEach(x => x.classList.toggle('on', x === b)); });
        panel.querySelector('[data-do=rot]').onclick = rotate; panel.querySelector('[data-do=flip]').onclick = flip; panel.querySelector('[data-do=cropok]').onclick = () => { applyCrop(); startCrop(); };
      } else if (tool === 'draw' || tool === 'blur') {
        panel.innerHTML = (tool === 'draw' ? swatches(draw.color) : '<p class="vn15-hint">Drag over faces, numbers or anything private to blur it.</p>') + `<label class="vn15-rg"><span>Brush</span><input type="range" min="2" max="28" value="${draw.size}"></label>`;
        panel.querySelectorAll('.vn15-sw button').forEach(b => b.onclick = () => { draw.color = b.dataset.c; panel.querySelectorAll('.vn15-sw button').forEach(x => x.classList.toggle('on', x === b)); });
        panel.querySelector('input').oninput = e => { draw.size = +e.target.value; };
      } else if (tool === 'text') {
        panel.innerHTML = `<div class="vn15-row"><textarea rows="1" maxlength="120" placeholder="Type your text" aria-label="Text"></textarea><button class="vn15-pri" data-do="addtext">${ic('check')}<span>Add</span></button></div>${swatches(txt.color)}<label class="vn15-rg"><span>Size</span><input type="range" min="20" max="120" value="${txt.size}"></label>`;
        const ta = panel.querySelector('textarea'), addBtn = panel.querySelector('[data-do=addtext]');
        const sync = () => { if (floating && !floating.emoji) { floating.text = ta.value; floating.el.textContent = ta.value; } };
        ta.oninput = () => { if (!floating || floating.emoji) addFloating(ta.value || ' ', txt.color, txt.size, false); sync(); };
        addBtn.onclick = () => { if (floating) { commitFloating(); ta.value = ''; } };
        updateFloatingBtns = () => { addBtn.querySelector('span').textContent = floating ? 'Place' : 'Add'; };
        panel.querySelectorAll('.vn15-sw button').forEach(b => b.onclick = () => { txt.color = b.dataset.c; if (floating && !floating.emoji) { floating.color = txt.color; placeFloating(); } panel.querySelectorAll('.vn15-sw button').forEach(x => x.classList.toggle('on', x === b)); });
        panel.querySelector('input[type=range]').oninput = e => { txt.size = +e.target.value; if (floating) { floating.size = txt.size; placeFloating(); } };
      } else if (tool === 'emoji') {
        panel.innerHTML = `<div class="vn15-emo">${EMOJI.map(e => `<button type="button" aria-label="Emoji ${e}">${e}</button>`).join('')}</div><div class="vn15-row"><label class="vn15-rg" style="flex:1"><span>Size</span><input type="range" min="40" max="260" value="120"></label><button class="vn15-pri" data-do="place">${ic('check')}<span>Place</span></button></div>`;
        panel.querySelectorAll('.vn15-emo button').forEach(b => b.onclick = () => addFloating(b.textContent, '#fff', +panel.querySelector('input').value, true));
        panel.querySelector('input').oninput = e => { if (floating) { floating.size = +e.target.value; placeFloating(); } };
        panel.querySelector('[data-do=place]').onclick = commitFloating;
        updateFloatingBtns = () => {};
      } else if (tool === 'filter') {
        panel.innerHTML = `<div class="vn15-filters">${PRESETS.map(p => `<button type="button" data-p="${p[0]}" class="${filt.preset === p[0] ? 'on' : ''}"><canvas width="56" height="56"></canvas><span>${p[1]}</span></button>`).join('')}</div>
          <label class="vn15-rg"><span>Brightness</span><input data-k="b" type="range" min="60" max="140" value="${filt.b}"></label>
          <label class="vn15-rg"><span>Contrast</span><input data-k="c" type="range" min="60" max="140" value="${filt.c}"></label>
          <label class="vn15-rg"><span>Colour</span><input data-k="s" type="range" min="0" max="200" value="${filt.s}"></label>
          <label class="vn15-rg"><span>Warmth</span><input data-k="w" type="range" min="0" max="60" value="${filt.w}"></label>
          <label class="vn15-rg"><span>Black &amp; white</span><input data-k="gs" type="range" min="0" max="100" value="${filt.gs}"></label>
          <label class="vn15-rg"><span>Tint (hue)</span><input data-k="h" type="range" min="0" max="360" value="${filt.h}"></label>
          <label class="vn15-rg"><span>Soften</span><input data-k="bl" type="range" min="0" max="8" value="${filt.bl}"></label>
          <div class="vn15-row"><button type="button" data-do="freset">Reset all adjustments</button></div>`;
        const thumb = document.createElement('canvas'); thumb.width = thumb.height = 56; const tg = thumb.getContext('2d'); const s = Math.min(work.width, work.height);
        tg.drawImage(work, (work.width - s) / 2, (work.height - s) / 2, s, s, 0, 0, 56, 56);
        panel.querySelectorAll('.vn15-filters button').forEach(b => { const cv = b.querySelector('canvas'); const css = (PRESETS.find(p => p[0] === b.dataset.p) || [])[2]; cv.getContext('2d').drawImage(thumb, 0, 0); if (css) cv.style.filter = css; b.onclick = () => { filt.preset = b.dataset.p; panel.querySelectorAll('.vn15-filters button').forEach(x => x.classList.toggle('on', x === b)); refreshFilter(); dirty = true; }; });
        panel.querySelectorAll('input[data-k]').forEach(i => i.oninput = () => { filt[i.dataset.k] = +i.value; refreshFilter(); dirty = true; });
        panel.querySelector('[data-do=freset]').onclick = () => { Object.assign(filt, { preset: 'none', b: 100, c: 100, s: 100, w: 0, gs: 0, h: 0, bl: 0 }); refreshFilter(); dirty = true; setTool('filter'); setTool('filter'); };
      } else if (tool === 'audio') {
        showAudioPanel();
      }
    }
    /* --- v98: story music. Search JioSaavn, pick a song, trim a clip --- */
    let audioQ = '', audioSeq = 0, audioTimer = 0;
    const eh = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const clipText = c => c ? (window.VNSongShare ? VNSongShare.fmtClip(c.s) + ' – ' + VNSongShare.fmtClip(c.e) : Math.round(c.s) + ' – ' + Math.round(c.e) + ' s') : 'whole song';
    function showAudioPanel() {
      clearTimeout(audioTimer);
      if (!window.VNSaavn || !window.VNSongShare || !VNSongShare.clipPicker) { panel.innerHTML = '<p class="vn15-hint">Music is still loading. Close this tool and open it again in a moment.</p>'; return; }
      const cur = audio ? `<div class="vn15-aud-cur"><span class="vn15-aud-cv">${audio.track.cover ? `<img alt="" referrerpolicy="no-referrer" src="${eh(audio.track.cover)}">` : '♪'}</span><span class="vn15-aud-tx"><b>${eh(audio.track.title)}</b><small>${eh(audio.track.artist || '')} · ✂ ${eh(clipText(audio.clip))}</small></span><button type="button" data-aud="clip">Trim</button><button type="button" data-aud="remove" aria-label="Remove music">${ic('close')}</button></div>` : '';
      panel.innerHTML = cur + `<div class="vn15-aud-find"><input type="search" class="vn15-aud-q" enterkeyhint="search" autocomplete="off" placeholder="Search songs on JioSaavn" aria-label="Search songs" value="${eh(audioQ)}"></div><div class="vn15-aud-list" role="listbox" aria-label="Songs"></div>`;
      const list = panel.querySelector('.vn15-aud-list'), inp = panel.querySelector('.vn15-aud-q');
      const note = (t, bad) => { list.innerHTML = `<p class="vn15-hint${bad ? ' bad' : ''}">${eh(t)}</p>`; };
      let found = [];
      const draw = () => {
        list.innerHTML = found.map((t, i) => `<button type="button" role="option" data-i="${i}" class="vn15-aud-row"><span class="vn15-aud-cv">${t.cover ? `<img loading="lazy" alt="" referrerpolicy="no-referrer" src="${eh(t.cover)}">` : '♪'}</span><span class="vn15-aud-tx"><b>${eh(t.title)}</b><small>${eh(t.artist || '')}</small></span><i aria-hidden="true">✂</i></button>`).join('');
      };
      async function run() {
        const q = inp.value.trim(); audioQ = q;
        if (q.length < 2) { found = []; note(audio ? '' : 'Type a song, movie or artist name.'); return; }
        const my = ++audioSeq; note('Searching…');
        let r; try { r = await VNSaavn.search(q, { limit: 12 }); } catch (_) { r = { ok: false, msg: 'Songs are unavailable right now.' }; }
        if (my !== audioSeq || !panel.contains(inp)) return;
        if (!r || !r.ok) { if (r && r.aborted) return; note((r && r.msg) || 'Songs are unavailable right now.', true); return; }
        found = (r.items || []).filter(t => t && t.sid); if (!found.length) { note('No songs found. Try another name.'); return; }
        draw();
      }
      inp.addEventListener('input', () => { clearTimeout(audioTimer); audioTimer = setTimeout(run, 350); });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(audioTimer); run(); } });
      async function trim(track, from) {
        const r = await VNSongShare.clipPicker(track, from);
        return r;                                              // false = cancelled, null = whole song, {s,e} = a clip
      }
      panel.onclick = async e => {
        const row = e.target.closest('.vn15-aud-row');
        if (row) {
          const t = found[+row.dataset.i]; if (!t) return;
          const r = await trim(t, null);                       // the clip trimmer opens as soon as a song is chosen
          if (r === false) return;
          audio = { track: t, clip: r }; showAudioPanel(); return;
        }
        const b = e.target.closest('[data-aud]'); if (!b || !audio) return;
        if (b.dataset.aud === 'remove') { audio = null; showAudioPanel(); return; }
        const r = await trim(audio.track, audio.clip); if (r === false) return;
        audio.clip = r; showAudioPanel();
      };
      if (audioQ) run(); else if (!audio) note('Type a song, movie or artist name.');
    }
    const TOOLS = [['crop', 'Crop', 'crop'], ['draw', 'Draw', 'draw'], ['blur', 'Blur', 'blur'], ['text', 'Text', 'text'], ['emoji', 'Emoji', 'emoji'], ['filter', 'Filters', 'filter']];
    if (opts.audio) TOOLS.push(['audio', 'Audio', 'music']);        // v98: story only
    tools.innerHTML = TOOLS.map(([id, label, i]) => `<button type="button" data-tool="${id}" aria-label="${label}">${ic(i)}<span>${label}</span></button>`).join('');
    function setTool(t) {
      if (t === tool) t = 'none';
      commitFloating(); if (tool === 'crop') endCrop();
      tool = t; updateFloatingBtns = () => {};
      tools.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
      work.classList.toggle('drawing', tool === 'draw' || tool === 'blur');
      if (tool === 'crop') startCrop();
      showPanel(); layout();
    }
    tools.querySelectorAll('button').forEach(b => b.onclick = () => setTool(b.dataset.tool));

    layout(); requestAnimationFrame(layout); setTimeout(layout, 120);
    { const st = opts.annotate ? 'draw' : xp('x_editStartTool', 'none'); if (st && st !== 'none') setTimeout(() => { try { setTool(st); } catch (_) {} }, 200); }   /* v138; annotate starts on the pen */
    const onResize = () => layout(); window.addEventListener('resize', onResize); window.addEventListener('orientationchange', onResize);

    return await new Promise(resolve => {
      const done = v => { window.removeEventListener('resize', onResize); window.removeEventListener('orientationchange', onResize); document.removeEventListener('keydown', onKey); closeShell(root); resolve(v); };
      const onKey = e => { if (e.key === 'Escape') done(null); };
      document.addEventListener('keydown', onKey);
      root.querySelector('[data-act=close]').onclick = () => done(null);
      root.querySelector('[data-act=undo]').onclick = () => { if (floating) { floating.el.remove(); floating = null; return; } const h = hist.pop(); if (h) restore(h); };
      cap.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send.click(); } });
      const send = root.querySelector('[data-act=send]');
      send.onclick = async () => {
        send.disabled = true;
        try {
          if (tool === 'crop' && cropBox) applyCrop();
          commitFloating();
          const caption = cap.value.trim();
          const music = audio ? { track: audio.track, clip: audio.clip } : null;
          if (!dirty && !isFiltered()) return done(music ? { file, caption, audio: music } : { file, caption });          // untouched: send the original as it is
          let out = work; if (isFiltered()) out = applyFilterToCanvas(work, filterString(filt));
          else { const t = document.createElement('canvas'); t.width = work.width; t.height = work.height; const g = t.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, t.width, t.height); g.drawImage(work, 0, 0); out = t; }
          const blob = await canvasBlob(out, 'image/jpeg', +xp('x_editJpeg', '0.86'));
          const base = (file.name || 'photo').replace(/\.[^.]+$/, '');
          done({ file: new File([blob], base + '-edited.jpg', { type: 'image/jpeg', lastModified: Date.now() }), caption, audio: music || undefined });
        } catch (e) { send.disabled = false; toast(e.message || 'Could not prepare the photo.', 'error'); }
      };
    });
  }

  /* ---------- VIDEO ---------- */
  function pickRecorderType() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return null;
    const list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (const t of list) { try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (_) {} }
    return null;
  }
  const canReencode = () => !!(pickRecorderType() && HTMLCanvasElement.prototype.captureStream && (window.AudioContext || window.webkitAudioContext));

  /* webm files made by MediaRecorder report an infinite duration until the browser has scanned them once */
  async function fixDuration(v) {
    if (v.duration !== Infinity) return;
    try { v.currentTime = 1e101; await once(v, 'timeupdate', 6000); v.currentTime = 0; await once(v, 'seeked', 3000).catch(() => {}); } catch (_) {}
  }

  const vopt = { speed: 1, look: 'none' };   /* v138: video speed + look, used by recordClip */
  const VLOOKS = [['none', 'Original', 'none'], ['vivid', 'Vivid', 'saturate(1.5) contrast(1.08)'], ['warm', 'Warm', 'sepia(.3) saturate(1.25)'], ['mono', 'Mono', 'grayscale(1) contrast(1.1)'], ['noir', 'Noir', 'grayscale(1) contrast(1.35) brightness(.9)'], ['fade', 'Fade', 'contrast(.88) brightness(1.1) saturate(.85)']];
  const vlookCss = () => (VLOOKS.find(x => x[0] === vopt.look) || VLOOKS[0])[2];
  async function recordClip(file, start, end, mute, onProgress, signal) {
    const url = URL.createObjectURL(file), v = document.createElement('video');
    v.src = url; v.playsInline = true; v.preload = 'auto'; v.muted = false; v.setAttribute('playsinline', '');
    let ac = null, rec = null, raf = 0, stopped = false;
    const cleanup = () => { stopped = true; cancelAnimationFrame(raf); try { v.pause(); } catch (_) {} try { rec && rec.state !== 'inactive' && rec.stop(); } catch (_) {} try { ac && ac.close(); } catch (_) {} URL.revokeObjectURL(url); v.removeAttribute('src'); try { v.load(); } catch (_) {} };
    try {
      await once(v, 'loadedmetadata', 20000); await fixDuration(v);
      if (start > 0.05) { v.currentTime = start; await once(v, 'seeked', 10000); }
      const k = Math.min(1, (({ '480': 854, '720': 1280, '1080': 1920 })[xp('x_editVideoRes', '720')] || (lowEnd() ? 854 : 1280)) / Math.max(v.videoWidth, v.videoHeight, 1));
      const cw = Math.max(2, Math.round(v.videoWidth * k / 2) * 2), ch = Math.max(2, Math.round(v.videoHeight * k / 2) * 2);
      const cvs = document.createElement('canvas'); cvs.width = cw; cvs.height = ch; const g = cvs.getContext('2d', { alpha: false });
      const out = cvs.captureStream(30);
      if (!mute) {
        const AC = window.AudioContext || window.webkitAudioContext; ac = new AC(); try { await ac.resume(); } catch (_) {}
        const src = ac.createMediaElementSource(v), dest = ac.createMediaStreamDestination(); src.connect(dest);   // not connected to the speakers: nothing is heard while trimming
        dest.stream.getAudioTracks().forEach(t => out.addTrack(t));
      } else v.muted = true;
      const type = pickRecorderType(), chunks = [];
      rec = new MediaRecorder(out, { mimeType: type, videoBitsPerSecond: ({ low: 1_200_000, mid: 2_200_000, high: 4_500_000 })[xp('x_editVideoRate', 'mid')] || 2_200_000, audioBitsPerSecond: 96_000 });
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      const finished = new Promise((res, rej) => { rec.onstop = res; rec.onerror = () => rej(new Error('Recording failed')); });
      rec.start(500);
      v.playbackRate = vopt.speed || 1; try { g.filter = vlookCss(); } catch (_) {}
      await v.play();
      const t0 = performance.now(), limit = ((end - start) / (vopt.speed || 1) * 1.6 + 12) * 1000;
      await new Promise((res, rej) => {
        const tick = () => {
          if (stopped) return rej(new Error('cancelled'));
          if (signal && signal.aborted) return rej(new Error('cancelled'));
          if (performance.now() - t0 > limit) return rej(new Error('too slow'));
          g.drawImage(v, 0, 0, cw, ch);
          const p = clamp((v.currentTime - start) / Math.max(.1, end - start), 0, 1); onProgress && onProgress(p);
          if (v.currentTime >= end - .04 || v.ended) return res();
          raf = requestAnimationFrame(tick);
        };
        tick();
      });
      g.drawImage(v, 0, 0, cw, ch);
      v.pause(); rec.stop(); await finished;
      const blob = new Blob(chunks, { type: (rec.mimeType || type || 'video/webm').split(';')[0] });
      if (blob.size < 1000) throw new Error('empty clip');
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm', base = (file.name || 'video').replace(/\.[^.]+$/, '');
      return new File([blob], `${base}-clip.${ext}`, { type: blob.type, lastModified: Date.now() });
    } finally { cleanup(); }
  }

  async function editVideo(file) {
    const root = shell('video');
    const wrap = root.querySelector('.vn15-wrap'), tools = root.querySelector('.vn15-tools'), panel = root.querySelector('.vn15-panel'), busy = root.querySelector('.vn15-busy');
    const cap = root.querySelector('.vn15-cap');
    const url = URL.createObjectURL(file), v = document.createElement('video');
    v.className = 'vn15-vid'; v.src = url; v.playsInline = true; v.preload = 'metadata'; v.setAttribute('playsinline', ''); v.muted = false;
    wrap.appendChild(v); wrap.classList.add('vid');
    try { await once(v, 'loadedmetadata', 20000); await fixDuration(v); } catch (_) { URL.revokeObjectURL(url); closeShell(root); return { file, caption: '' }; }
    const dur = v.duration;
    if (!isFinite(dur) || dur < 1) { URL.revokeObjectURL(url); closeShell(root); return { file, caption: '' }; }   // can't trim: send as it is
    let a = 0, b = dur, mute = false;
    const reenc = canReencode();
    panel.classList.add('on');
    panel.innerHTML = `<div class="vn15-trim"><div class="vn15-strip" aria-hidden="true"></div><div class="vn15-sel"><i class="h l" role="slider" aria-label="Start" tabindex="0"></i><i class="h r" role="slider" aria-label="End" tabindex="0"></i></div><i class="vn15-ph"></i></div>
      <div class="vn15-tinfo"><span data-k="a">0:00</span><b data-k="len"></b><span data-k="b"></span></div>
      <p class="vn15-hint" data-k="note"></p>`;
    tools.innerHTML = `<button type="button" data-do="play">${ic('play')}<span>Play</span></button><button type="button" data-do="mute">${ic('sound')}<span>Sound on</span></button><button type="button" data-do="speed">${ic('play')}<span>1×</span></button><button type="button" data-do="look">${ic('filter')}<span>Original</span></button>`;
    vopt.speed = 1; vopt.look = 'none';
    { const sb = tools.querySelector('[data-do=speed]'), lb = tools.querySelector('[data-do=look]'), SP = [0.5, 1, 1.5, 2];
      sb.onclick = () => { vopt.speed = SP[(SP.indexOf(vopt.speed) + 1) % SP.length]; v.playbackRate = vopt.speed; sb.classList.toggle('on', vopt.speed !== 1); sb.querySelector('span').textContent = vopt.speed + '×'; };
      lb.onclick = () => { const i = (VLOOKS.findIndex(x => x[0] === vopt.look) + 1) % VLOOKS.length; vopt.look = VLOOKS[i][0]; v.style.filter = vlookCss() === 'none' ? '' : vlookCss(); lb.classList.toggle('on', i > 0); lb.querySelector('span').textContent = VLOOKS[i][1]; }; }
    const trim = panel.querySelector('.vn15-trim'), sel = panel.querySelector('.vn15-sel'), ph = panel.querySelector('.vn15-ph'), strip = panel.querySelector('.vn15-strip');
    const info = k => panel.querySelector(`[data-k=${k}]`);
    const sizeEst = () => ((b - a) * (lowEnd() ? 1.5 : 2.3) / 8 + (mute ? 0 : (b - a) * .012)).toFixed(1);
    const isWhole = () => a < .3 && b > dur - .3;
    function paint() {
      sel.style.left = a / dur * 100 + '%'; sel.style.right = (1 - b / dur) * 100 + '%';
      info('a').textContent = fmtT(a); info('b').textContent = fmtT(b); info('len').textContent = fmtT(b - a) + ' selected';
      info('note').textContent = isWhole() && !mute ? 'Drag the handles to keep only part of the video. The original is sent if you do not change anything.' : (reenc ? `Only this part is sent (about ${sizeEst()} MB).` : 'This browser cannot cut the file: the whole video is uploaded but only your selected part plays for everyone.');
    }
    function phPos() { ph.style.left = clamp(v.currentTime / dur, 0, 1) * 100 + '%'; }
    function drag(handle, which) {
      let on = false;
      const move = e => {
        if (!on) return; const r = trim.getBoundingClientRect(), t = clamp((e.clientX - r.left) / r.width, 0, 1) * dur;
        if (which === 'l') a = clamp(t, 0, b - 1); else b = clamp(t, a + 1, dur);
        v.currentTime = which === 'l' ? a : Math.max(a, b - .5); paint(); phPos();
      };
      handle.addEventListener('pointerdown', e => { on = true; handle.setPointerCapture(e.pointerId); v.pause(); setPlayBtn(); e.preventDefault(); });
      handle.addEventListener('pointermove', move);
      const up = () => { on = false; }; handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
      handle.addEventListener('keydown', e => { const s = e.shiftKey ? 5 : 1; if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const d = (e.key === 'ArrowLeft' ? -s : s); if (which === 'l') a = clamp(a + d, 0, b - 1); else b = clamp(b + d, a + 1, dur); paint(); e.preventDefault(); } });
    }
    drag(sel.querySelector('.l'), 'l'); drag(sel.querySelector('.r'), 'r');
    trim.addEventListener('pointerdown', e => { if (e.target.closest('.h')) return; const r = trim.getBoundingClientRect(); v.currentTime = clamp((e.clientX - r.left) / r.width * dur, a, b); phPos(); });
    const playBtn = tools.querySelector('[data-do=play]');
    function setPlayBtn() { playBtn.innerHTML = ic(v.paused ? 'play' : 'pause') + `<span>${v.paused ? 'Play' : 'Pause'}</span>`; }
    playBtn.onclick = () => { if (v.paused) { if (v.currentTime < a || v.currentTime >= b - .1) v.currentTime = a; v.play().catch(() => {}); } else v.pause(); setPlayBtn(); };
    v.addEventListener('click', () => playBtn.click());
    v.addEventListener('timeupdate', () => { if (v.currentTime >= b) { v.pause(); v.currentTime = a; setPlayBtn(); } phPos(); });
    const muteBtn = tools.querySelector('[data-do=mute]');
    muteBtn.onclick = () => { mute = !mute; v.muted = mute; muteBtn.classList.toggle('on', mute); muteBtn.innerHTML = ic(mute ? 'mute' : 'sound') + `<span>${mute ? 'Muted' : 'Sound on'}</span>`; if (mute && !reenc) { mute = false; v.muted = false; muteBtn.classList.remove('on'); toast('Removing the sound is not supported in this browser.', 'error'); } paint(); };
    paint();

    /* preview strip (a few frames), skipped on weak devices */
    (async () => {
      if (lowEnd()) { strip.classList.add('plain'); return; }
      try {
        const tv = document.createElement('video'); tv.muted = true; tv.preload = 'auto'; tv.src = url; tv.playsInline = true; await once(tv, 'loadedmetadata', 8000);
        const n = 8; for (let i = 0; i < n; i++) {
          if (!root.isConnected) break;
          tv.currentTime = Math.min(dur - .05, dur * (i + .5) / n); await once(tv, 'seeked', 4000);
          const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'), s = Math.min(tv.videoWidth, tv.videoHeight);
          g.drawImage(tv, (tv.videoWidth - s) / 2, (tv.videoHeight - s) / 2, s, s, 0, 0, 64, 64); strip.appendChild(c);
        }
        tv.removeAttribute('src'); tv.load();
      } catch (_) { strip.classList.add('plain'); }
    })();

    return await new Promise(resolve => {
      let abort = null;
      const done = val => { document.removeEventListener('keydown', onKey); try { v.pause(); } catch (_) {} URL.revokeObjectURL(url); v.removeAttribute('src'); closeShell(root); resolve(val); };
      const onKey = e => { if (e.key === 'Escape' && !abort) done(null); };
      document.addEventListener('keydown', onKey);
      root.querySelector('[data-act=close]').onclick = () => { if (abort) abort.abort(); done(null); };
      busy.querySelector('button').onclick = () => { if (abort) abort.abort(); };
      const send = root.querySelector('[data-act=send]');
      cap.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send.click(); } });
      send.onclick = async () => {
        const caption = cap.value.trim();
        if (isWhole() && !mute && vopt.speed === 1 && vopt.look === 'none') return done({ file, caption });
        if (!reenc) { pendingFragment = `#t=${a.toFixed(2)},${b.toFixed(2)}`; return done({ file, caption }); }
        send.disabled = true; abort = new AbortController(); busy.hidden = false;
        const label = busy.querySelector('span'); label.textContent = 'Trimming… keep this screen open';
        try {
          const clip = await recordClip(file, a, b, mute, p => { label.textContent = `Trimming… ${Math.round(p * 100)}%  (keep this screen open)`; }, abort.signal);
          done({ file: clip, caption });
        } catch (e) {
          busy.hidden = true; send.disabled = false; const cancelled = abort && abort.signal.aborted; abort = null;
          if (cancelled) { toast('Trim cancelled.'); return; }
          console.warn('[v15] trim failed', e);
          pendingFragment = `#t=${a.toFixed(2)},${b.toFixed(2)}`;
          toast('This phone could not cut the file, so the whole video is sent and only your part plays.');
          done({ file, caption });
        }
      };
    });
  }

  /* ---------- hook into the attach flow ---------- */
  async function editSelected(fi) {
    const f = fi.files && fi.files[0]; if (!f) return false;
    const isImg = /^image\//.test(f.type) && !/gif|svg/.test(f.type), isVid = /^video\//.test(f.type);
    if (!isImg && !isVid) return false;                          // documents, audio, GIFs: unchanged
    let r = null;
    try { r = isImg ? await editPhoto(f) : await editVideo(f); } catch (e) { console.warn('[v15] editor', e); toast('The editor could not open, sending as it is.'); r = { file: f, caption: '' }; }
    if (!r) { fi.value = ''; return true; }
    pendingCaption = r.caption || '';
    if (r.file !== f) { try { const dt = new DataTransfer(); dt.items.add(r.file); fi.files = dt.files; } catch (e) { console.warn('[v15] DataTransfer', e); } }
    return 'send';
  }
  function hookAttach() {
    const fi = $('fileInput'); if (!fi || fi.dataset.vn15) return !!fi; fi.dataset.vn15 = '1';
    const orig = window.uploadAttachment;
    if (typeof orig === 'function') fi.removeEventListener('change', orig);
    fi.addEventListener('change', async () => {
      const r = await editSelected(fi);
      if (r === true) return;                                   // cancelled
      if (typeof orig === 'function') return orig();
    });
    return true;
  }

  /* =====================================================
     3. Profile options (Settings -> Account)
  ===================================================== */
  const ABOUT_PRESETS = ['Available', 'Busy', 'At school', 'At work', 'In a meeting', 'At the gym', 'Sleeping', 'Battery about to die', 'Can’t talk, message only', 'Urgent calls only'];
  const KEYS = { ring: 'vn15_ring', handle: 'vn15_handle', clear: 'vn15_about_clear', setAt: 'vn15_about_set_at' };
  const prof = () => { try { return typeof currentProfile !== 'undefined' ? currentProfile : null; } catch (_) { return null; } };
  const client = () => { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (_) { return null; } };

  async function updateProfile(patch) {
    const c = client(), p = prof(); if (!c || !p) throw new Error('Sign in first.');
    const { data, error } = await c.from('profiles').update(patch).eq('id', p.id).select(typeof PROFILE_COLS==='string'?PROFILE_COLS:'id,username,display_name,bio,avatar_url').single();
    if (error) throw error;
    try { currentProfile = data; updateProfileUI(); } catch (_) {}
    return data;
  }
  function applyProfilePrefs() {
    const h = document.documentElement;
    h.dataset.vn15Ring = lsGet(KEYS.ring) || 'none';
    h.classList.toggle('vn15-hide-handle', lsGet(KEYS.handle) === '0');
  }
  async function autoClearAbout() {
    const p = prof(), ms = { '1h': 36e5, '4h': 144e5, '24h': 864e5, '7d': 6048e5 }[lsGet(KEYS.clear) || ''];
    const at = +lsGet(KEYS.setAt) || 0;
    if (!p || !ms || !at || !p.bio || Date.now() - at < ms) return;
    try { await updateProfile({ bio: '' }); lsSet(KEYS.setAt, ''); } catch (_) {}
  }
  function sheetMenu(title, items) {
    const s = document.createElement('div'); s.className = 'vn15-sheet';
    s.innerHTML = `<div class="vn15-card" role="dialog" aria-label="${esc(title)}"><h3>${esc(title)}</h3><div class="vn15-list"></div><button type="button" class="vn15-cancel">Cancel</button></div>`;
    const list = s.querySelector('.vn15-list');
    items.forEach(([label, fn]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = async () => { s.remove(); try { await fn(); } catch (e) { toast(e.message || 'Something went wrong.', 'error'); } }; list.appendChild(b); });
    s.querySelector('.vn15-cancel').onclick = () => s.remove(); s.addEventListener('click', e => { if (e.target === s) s.remove(); });
    document.body.appendChild(s);
  }
  function profileRows() {
    /* plan75 U1: rows come from the shared Settings builder; returns false until the Account page exists so the caller retries */
    if (!window.VNSettings || !VNSettings.inject) return false;
    const P = { user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>', link: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>', img: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>', chat: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>', lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>', clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/>' };
    const iconFor = title => { const pk = /username/i.test(title) ? 'user' : /share/i.test(title) ? 'link' : /photo|ring/i.test(title) ? 'img' : /seen|receipt/i.test(title) ? 'lock' : /clear/i.test(title) ? 'clock' : 'chat'; return P[pk]; };
    const mk = (title, sub, end, onClick) => VNSettings.rowEl({ iconPath: iconFor(title), title, sub, end: /›/.test(end || '') ? '›' : '', onClick, data: { vn15Prof: '1' } });
    const sel = (title, sub, key, opts, def, after) => VNSettings.select({ iconPath: iconFor(title), title, sub, options: opts, data: { vn15Prof: '1' },
      get: () => lsGet(key) || def, set: v => { lsSet(key, v); after && after(v); return true; } });
    const sw = (title, sub, key, def, after) => VNSettings.toggle({ iconPath: iconFor(title), title, sub, data: { vn15Prof: '1' },
      get: () => { const v = lsGet(key); return v == null ? def : v === '1'; }, set: v => { lsSet(key, v ? '1' : '0'); after && after(); return true; } });
    const ok1 = VNSettings.inject('account', { heading: 'Profile options', marker: 'vn15a', keywords: 'about status username share photo', rows: [
      mk('About status', 'Pick a quick status shown on your profile', '<span class="vns-end">›</span>', () => sheetMenu('Set your About', [...ABOUT_PRESETS.map(t => [t, async () => { await updateProfile({ bio: t }); lsSet(KEYS.setAt, String(Date.now())); toast('About updated.'); }]), ['Clear About', async () => { await updateProfile({ bio: '' }); toast('About cleared.'); }]])),
      sel('Clear About after', 'Your quick status goes away by itself', KEYS.clear, [['', 'Never'], ['1h', '1 hour'], ['4h', '4 hours'], ['24h', '1 day'], ['7d', '7 days']], '', autoClearAbout),
      mk('Copy my username', 'So friends can find you', '', async () => { const p = prof(); if (!p) return; try { await navigator.clipboard.writeText('@' + p.username); toast('Copied @' + p.username); } catch (_) { toast('Could not copy.', 'error'); } }),
      mk('Share my profile', 'Send your username with a link to the app', '', async () => { const p = prof(); if (!p) return; const text = `Chat with me on VNmessenger: @${p.username}`; try { if (navigator.share) await navigator.share({ title: 'VNmessenger', text, url: location.origin }); else { await navigator.clipboard.writeText(text + ' ' + location.origin); toast('Copied. Paste it in any app.'); } } catch (_) {} }),
      mk('View profile photo', 'Open it full size', '', () => { const p = prof(); if (p && p.avatar_url && typeof openLightbox === 'function') openLightbox(p.avatar_url); else toast('You have no profile photo yet. Use Edit profile to add one.'); }),
      mk('Remove profile photo', 'Go back to your initial', '', async () => { const p = prof(); if (!p || !p.avatar_url) return toast('You have no profile photo.'); if (!(window.VNUI && VNUI.confirm && await VNUI.confirm({ title: 'Remove profile photo?', message: 'Your initial will show instead.', confirmText: 'Remove', danger: true }))) return; await updateProfile({ avatar_url: null }); toast('Photo removed.'); })
    ] });
    const ok2 = VNSettings.inject('account', { heading: 'Profile card', marker: 'vn15b', keywords: 'ring handle card', rows: [
      sel('Photo ring', 'A coloured ring around your photo on this device', KEYS.ring, [['none', 'None'], ['blue', 'Blue'], ['green', 'Green'], ['pink', 'Pink'], ['gold', 'Gold'], ['rainbow', 'Rainbow']], 'none', applyProfilePrefs),
      sw('Show @username on the card', 'Turn off for a cleaner card (others can still find you)', KEYS.handle, true, applyProfilePrefs),
      mk('Last seen and read receipts', 'Open Privacy settings', '<span class="vns-end">›</span>', () => { try { VNSettings.open('privacy'); } catch (_) {} })
    ] });
    return ok1 && ok2;
  }

  /* =====================================================
     4. Smoothness helpers
  ===================================================== */
  function perf() {
    const h = document.documentElement;
    if (lowEnd() || (navigator.connection && navigator.connection.saveData)) h.classList.add('vn15-low');
    const vis = () => h.classList.toggle('vn15-hidden', document.hidden);
    document.addEventListener('visibilitychange', vis, { passive: true }); vis();
  }

  /* =====================================================
     Annotate a photo from the chat viewer: opens the editor,
     then sends the marked copy to the open chat.
  ===================================================== */
  function hookLightbox() {
    const lb = $('imageLightbox'), img = $('lightboxImage'), btn = $('lightboxAnnotate');
    if (!lb || !img || !btn) return false;
    if (btn.dataset.vn15) return true;
    btn.dataset.vn15 = '1';
    btn.onclick = async () => {
      const url = img.src; if (!url) return;
      if (typeof closeLightbox === 'function') closeLightbox();
      let f;
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error('Could not load the photo.');
        const blob = await res.blob();
        const raw = url.split('?')[0].split('/').pop() || 'photo';
        let name = raw; try { name = decodeURIComponent(raw) || raw; } catch (_) {}
        name = name.replace(/[^a-zA-Z0-9._-]/g, '_');
        if (!/\.(jpe?g|png|webp|gif)$/i.test(name)) name += '.jpg';
        f = new File([blob], name, { type: blob.type && /^image\//.test(blob.type) ? blob.type : 'image/jpeg' });
      } catch (e) { toast(e.message || 'Could not load the photo.', 'error'); return; }
      const r = await editPhoto(f, { annotate: true });
      if (!r || !r.file) return;
      const fi = $('fileInput');
      const hasChat = typeof currentConversation !== 'undefined' && currentConversation && typeof uploadAttachment === 'function';
      if (!fi || !hasChat) { toast('Open a chat first, then annotate a photo to send it.'); return; }
      pendingCaption = r.caption || '';
      try { const dt = new DataTransfer(); dt.items.add(r.file); fi.files = dt.files; }
      catch (_) { toast('Could not prepare the photo.', 'error'); return; }
      await uploadAttachment();
    };
    return true;
  }

  /* =====================================================
     boot
  ===================================================== */
  function boot() {
    safe(applyProfilePrefs, 'prefs'); safe(perf, 'perf');
    let n = 0;
    const t = setInterval(() => {
      n++;
      const a = safe(hookAttach, 'attach'), f = safe(pinFab, 'fab'), p = safe(profileRows, 'profile'), lb = safe(hookLightbox, 'lightbox');
      if ((a && f && p && lb) || n > 40) clearInterval(t);
    }, 500);
    setTimeout(() => safe(autoClearAbout, 'aboutclear'), 6000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) safe(autoClearAbout, 'aboutclear'); });
  }
  window.VN15 = { takeCaption, takeClipFragment, editPhoto, editVideo, applyFilterToCanvas, filterString };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
