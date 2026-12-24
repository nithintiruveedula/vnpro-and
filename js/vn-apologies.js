/* VNmessenger v100 - vn-apologies
   Say sorry with an animation. The sender picks a person, one of 13 animations, a text style, speed, colour and emoji, and types
   their own words. It is sent as one chat message ("[vn-apology]" + JSON). It plays only inside that one conversation, when the
   other person opens the chat (or while it is open). It never plays anywhere else and never as a pop-up. Skip is always there. */
(function () {
  'use strict';
  if (window.VNApologies) return;
  const D = document, R = D.documentElement, MARK = '[vn-apology]';
  const $ = id => D.getElementById(id);
  const sb = () => { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (_) { return null; } };
  const me = () => { try { return typeof currentProfile !== 'undefined' ? currentProfile : null; } catch (_) { return null; } };
  const curConv = () => { try { return typeof currentConversation !== 'undefined' ? currentConversation : null; } catch (_) { return null; } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, t) => { try { if (window.VNX && VNX.toast) VNX.toast(m, t || 'info'); else if (typeof showToast === 'function') showToast(m); } catch (_) {} };
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[(Math.random() * a.length) | 0];
  const off = () => R.classList.contains('vn-off-apologies');

  /* ------------------------------------------------------------ catalogue: 13 animations */
  const ANIMS = [
    { id: 'hearts',   n: 'Floating hearts', i: '💗', k: 'rise',  s: ['💗', '💖', '💕', '❤️', '💞'], bg: ['#2b0a1e', '#6a1b45'], c: '#ff6b9d', cnt: 36 },
    { id: 'petals',   n: 'Petal drift',     i: '🌸', k: 'fall',  s: ['🌸', '🌹', '🌺', '💮'],       bg: ['#1f1020', '#52203f'], c: '#ff8fb1', cnt: 34 },
    { id: 'rain',     n: 'Soft rain',       i: '🌧️', k: 'rain',  s: [],                              bg: ['#0a1320', '#1d3350'], c: '#8ecbff', cnt: 90 },
    { id: 'lanterns', n: 'Lanterns',        i: '🏮', k: 'rise',  s: ['🏮'],                          bg: ['#0b0f24', '#2a1a4a'], c: '#ffb347', cnt: 16, glow: '#ffb347' },
    { id: 'fireflies',n: 'Fireflies',       i: '✨', k: 'fire',  s: [],                              bg: ['#06130e', '#0f3022'], c: '#c8ff6b', cnt: 44 },
    { id: 'stars',    n: 'Wishing stars',   i: '⭐', k: 'stars', s: [],                              bg: ['#050816', '#161a45'], c: '#ffe58a', cnt: 90 },
    { id: 'balloons', n: 'Balloons',        i: '🎈', k: 'rise',  s: ['🎈'],                          bg: ['#10243f', '#2b5b8f'], c: '#ff6b6b', cnt: 18 },
    { id: 'sunrise',  n: 'New sunrise',     i: '🌅', k: 'sun',   s: ['✨'],                          bg: ['#1b1030', '#f08a5d'], c: '#ffd27a', cnt: 16 },
    { id: 'bubbles',  n: 'Bubbles',         i: '🫧', k: 'bubble',s: [],                              bg: ['#0a2236', '#1a5a7a'], c: '#9fe8ff', cnt: 30 },
    { id: 'confetti', n: 'Soft confetti',   i: '🎊', k: 'confetti',s: [],                            bg: ['#1a1330', '#3a2a6a'], c: '#b28dff', cnt: 70 },
    { id: 'planes',   n: 'Paper planes',    i: '🛩️', k: 'plane', s: [],                              bg: ['#0e2a47', '#4a86b8'], c: '#ffffff', cnt: 9 },
    { id: 'flowers',  n: 'Blooming flowers',i: '🌷', k: 'bloom', s: ['🌷', '🌼', '🌻', '🌹', '🌸'], bg: ['#12281a', '#2f6a3a'], c: '#ffd76b', cnt: 12 },
    { id: 'teddy',    n: 'Teddy hug',       i: '🧸', k: 'hug',   s: ['🧸'],                          bg: ['#2a1810', '#6a3b24'], c: '#ffb48a', cnt: 0 }
  ];
  const FX = [['type', 'Typewriter'], ['fade', 'Fade in'], ['bounce', 'Bounce'], ['glow', 'Glow'], ['slide', 'Slide']];
  const SPEEDS = [['0.6', 'Slow'], ['1', 'Normal'], ['1.6', 'Fast']];
  const COLORS = ['#ff6b9d', '#ffb347', '#ffe58a', '#7bdcb5', '#8ecbff', '#c9a7ff', '#ffffff'];
  const EMOJI = ['', '💗', '🌸', '🥺', '🤍', '🌹', '🧸', '🕊️', '🍫', '🌙', '⭐', '🐻', '🙏'];
  const QUICK = ['I’m sorry.', 'I was wrong, and I’m sorry.', 'Can you forgive me?', 'I didn’t mean to hurt you.', 'I miss talking to you. Sorry.'];
  const animOf = id => ANIMS.find(a => a.id === id);
  /* v106: more options */
  const BGS = [['', 'Auto', null], ['dusk', 'Dusk', ['#1b1030', '#f08a5d']], ['night', 'Night', ['#050816', '#161a45']], ['rose', 'Rose', ['#3a0f26', '#d6457f']], ['ocean', 'Ocean', ['#06202e', '#1b7a9c']], ['forest', 'Forest', ['#0b2016', '#3f8f5a']], ['peach', 'Peach', ['#5a2a1c', '#f7b58f']], ['lilac', 'Lilac', ['#241446', '#a98bf0']], ['mono', 'Mono', ['#0b0b0e', '#3a3a44']]];
  const FONTS = [['sans', 'Clean'], ['serif', 'Serif'], ['hand', 'Hand'], ['mono', 'Mono'], ['bold', 'Bold']];
  const FONTCSS = { serif: 'Georgia,"Times New Roman",serif', hand: '"Segoe Print","Bradley Hand","Noto Sans Handwriting","Comic Sans MS",cursive', mono: 'ui-monospace,Menlo,Consolas,monospace', bold: '"Arial Black","Helvetica Neue",Impact,sans-serif' };
  const SIZES = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']];
  /* v107: editor features - text alignment, text style, background dim, emoji row, undo / redo / reset, draft text */
  const ALIGN = [['l', 'Left'], ['c', 'Centre'], ['r', 'Right']];
  const FSTYLE = [['n', 'Normal'], ['b', 'Bold'], ['i', 'Italic']];
  const DIMS = [['0', 'None'], ['1', 'Soft'], ['2', 'Strong']];
  const INSERT = ['🥺', '💗', '🌸', '🙏', '🤍', '🫶', '😔', '🧸', '🕊️', '✨'];
  const POS = [['t', 'Top'], ['c', 'Middle'], ['b', 'Bottom']];
  const DENS = [['0.5', 'Few'], ['1', 'Normal'], ['1.8', 'Lots']];
  const HOLDS = [['2.5', 'Short'], ['4.5', 'Normal'], ['9', 'Long'], ['15', 'Very long']];
  const TONES = {
    Gentle: ['I’m sorry.', 'I’m really sorry. I never wanted you to feel that way.', 'I’m sorry I hurt you. I’m listening whenever you’re ready.', 'I care about you, and I’m sorry I let you down.', 'I was wrong. Can we start again, softly?'],
    Heartfelt: ['I was wrong, and I’m sorry.', 'I’ve been thinking about it all day. You deserve better than how I acted.', 'I’m sorry. You matter to me more than being right.', 'I miss talking to you. Sorry, from the bottom of my heart.', 'I didn’t mean to hurt you. I’m sorry, and I’ll do better.'],
    Playful: ['Sorry! I’ll be your snack supplier for a week. 🍫', 'Official notice: I was a goof. Sorry! 🧸', 'Can you forgive me? I promise to be less silly.', 'I owe you a hug and a very big sorry.', 'Sorry. Please unmute my heart. 🥺'],
    Short: ['Sorry.', 'I’m sorry. 🤍', 'My bad. Sorry!', 'Forgive me?', 'Sorry, truly.']
  };
  const bgOf = (id, A) => { const b = BGS.find(x => x[0] === id); return b && b[2] ? b[2] : A.bg; };

  /* ------------------------------------------------------------ message format */
  function clean(j) {
    if (!j || typeof j !== 'object') return null;
    const a = animOf(j.a); if (!a) return null;
    const t = String(j.t == null ? '' : j.t).replace(/\s+/g, ' ').trim().slice(0, 240);
    const fx = FX.some(f => f[0] === j.fx) ? j.fx : 'type';
    const sp = [0.6, 1, 1.6].includes(+j.sp) ? +j.sp : 1;
    const c = /^#[0-9a-f]{6}$/i.test(j.c || '') ? j.c : a.c;
    const e = typeof j.e === 'string' && j.e.length <= 8 && !/[<>&"']/.test(j.e) ? j.e : '';
    /* v106: look and feel options (old phones ignore them, missing ones fall back to the defaults) */
    const bg = BGS.some(b => b[0] === j.bg) ? String(j.bg) : '', ff = FONTS.some(f => f[0] === j.ff) ? j.ff : 'sans', sz = SIZES.some(f => f[0] === j.sz) ? j.sz : 'm', ps = POS.some(f => f[0] === j.ps) ? j.ps : 'c';
    const dn = [0.5, 1, 1.8].includes(+j.dn) ? +j.dn : 1, hd = [2.5, 4.5, 9, 15].includes(+j.hd) ? +j.hd : 4.5, sg = j.sg ? 1 : 0;
    const al = ALIGN.some(f => f[0] === j.al) ? j.al : 'c', fs = FSTYLE.some(f => f[0] === j.fs) ? j.fs : 'n', dm = [0, 1, 2].includes(+j.dm) ? +j.dm : 0;
    const out = { a: a.id, t, fx, sp, c, e, bg, ff, sz, ps, dn, hd, sg, al, fs, dm, h: String(j.h || '').slice(0, 40) };
    /* v103: optional song (JioSaavn id + 5-60 s clip) that plays under the animation */
    const m = j.m;
    if (m && typeof m === 'object' && /^[A-Za-z0-9_-]{1,40}$/.test(String(m.s || ''))) {
      const cs = Math.round(+m.cs), ce = Math.round(+m.ce), clip = Number.isFinite(cs) && Number.isFinite(ce) && cs >= 0 && ce - cs >= 5 && ce - cs <= 60 && ce < 36000;
      out.m = { s: String(m.s), t: String(m.t || '').slice(0, 90), a: String(m.a || '').slice(0, 70) };
      if (/^https:\/\//i.test(m.c || '') && String(m.c).length < 300) out.m.c = String(m.c);
      if (clip) { out.m.cs = cs; out.m.ce = ce; }
    }
    return out;
  }
  function parse(text) {
    if (typeof text !== 'string' || !text.startsWith(MARK)) return null;
    try { return clean(JSON.parse(text.slice(MARK.length))); } catch (_) { return null; }
  }

  /* ------------------------------------------------------------ particle engine */
  function engine(cv, A, o) {
    const ctx = cv.getContext('2d'); let W = 0, H = 0, raf = 0, last = 0, t = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    function size() { const r = cv.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    size();
    const sp = o.sp, N = Math.max(A.k === 'hug' ? 0 : 4, Math.round(A.cnt * (o.dn || 1) * (o.reduced ? 0.35 : 1)));
    const spr = o.e ? [o.e] : (A.s.length ? A.s : ['✨']);
    const col = o.c || A.c;
    const pal = [col, '#ffffff', '#ffd27a', '#8ecbff', '#ff9ec4', '#b6f0c2'];
    let ps = [], ripples = [], shooters = [], hearts = [], nextShoot = 1.2;
    const mk = {
      rise: first => ({ x: rnd(0, W), y: first ? rnd(0, H) : H + rnd(20, 220), s: A.id === 'balloons' ? rnd(34, 56) : rnd(22, 44), vy: -rnd(30, 90) * sp, ph: rnd(0, 6.28), sw: rnd(10, 30), a: rnd(.6, 1), g: pick(spr) }),
      fall: first => ({ x: rnd(0, W), y: first ? rnd(0, H) : -rnd(20, 240), s: rnd(18, 34), vy: rnd(40, 110) * sp, ph: rnd(0, 6.28), sw: rnd(14, 40), r: rnd(0, 6), vr: rnd(-2, 2), a: rnd(.7, 1), g: pick(spr) }),
      rain: first => ({ x: rnd(0, W), y: first ? rnd(0, H) : -rnd(10, 300), l: rnd(10, 24), vy: rnd(520, 900) * (0.6 + sp * .4), gy: H * rnd(.76, .97) }),
      fire: () => ({ x: rnd(0, W), y: rnd(0, H), vx: rnd(-18, 18), vy: rnd(-18, 18), ph: rnd(0, 6.28), r: rnd(2, 5) }),
      stars: () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(.7, 2.2), ph: rnd(0, 6.28), tw: rnd(1, 3) }),
      bubble: first => ({ x: rnd(0, W), y: first ? rnd(0, H) : H + rnd(20, 200), r: rnd(10, 38), vy: -rnd(25, 70) * sp, ph: rnd(0, 6.28), sw: rnd(8, 24) }),
      confetti: first => ({ x: rnd(0, W), y: first ? rnd(0, H) : -rnd(10, 260), w: rnd(6, 11), h: rnd(10, 18), r: rnd(0, 6), vr: rnd(-4, 4), vy: rnd(70, 160) * sp, ph: rnd(0, 6.28), sw: rnd(10, 30), c: pick(pal) }),
      plane: first => ({ x: first ? rnd(-60, W) : -rnd(40, 300), y: rnd(.08 * H, .8 * H), vx: rnd(90, 200) * sp, vy: -rnd(8, 50) * sp, s: rnd(20, 38), ph: rnd(0, 6.28) }),
      bloom: () => ({ x: rnd(.06 * W, .94 * W), y: H - rnd(.12 * H, .42 * H), age: -rnd(0, 6) / sp, s: rnd(30, 56), g: pick(spr) }),
      sun: first => ({ x: rnd(0, W), y: first ? rnd(.3 * H, H) : H + rnd(10, 100), s: rnd(14, 26), vy: -rnd(12, 40) * sp, ph: rnd(0, 6.28), sw: rnd(6, 16), a: rnd(.5, 1), g: pick(spr) })
    };
    const m = mk[A.k];
    if (m) for (let i = 0; i < N; i++) ps.push(m(true));

    function step(dt) {
      const k = A.k;
      if (k === 'rise' || k === 'sun') ps.forEach(p => { p.y += p.vy * dt; p.x += Math.sin(t * 1.5 + p.ph) * p.sw * dt; if (p.y < -70) Object.assign(p, m(false)); });
      else if (k === 'fall') ps.forEach(p => { p.y += p.vy * dt; p.x += Math.sin(t * 1.2 + p.ph) * p.sw * dt; p.r += p.vr * dt; if (p.y > H + 50) Object.assign(p, m(false)); });
      else if (k === 'confetti') ps.forEach(p => { p.y += p.vy * dt; p.x += Math.sin(t + p.ph) * p.sw * dt; p.r += p.vr * dt; if (p.y > H + 30) Object.assign(p, m(false)); });
      else if (k === 'rain') {
        ps.forEach(p => { p.y += p.vy * dt; p.x -= 40 * dt; if (p.y >= p.gy) { if (ripples.length < 40) ripples.push({ x: p.x, y: p.gy, r: 0 }); Object.assign(p, m(false)); } });
        ripples.forEach(r => { r.r += 46 * dt; }); ripples = ripples.filter(r => r.r < 30);
      } else if (k === 'fire') ps.forEach(p => { p.vx += rnd(-1, 1) * 24 * dt; p.vy += rnd(-1, 1) * 24 * dt; p.vx = Math.max(-28, Math.min(28, p.vx)); p.vy = Math.max(-28, Math.min(28, p.vy)); p.x += p.vx * dt * sp; p.y += p.vy * dt * sp; if (p.x < -10) p.x = W + 10; if (p.x > W + 10) p.x = -10; if (p.y < -10) p.y = H + 10; if (p.y > H + 10) p.y = -10; });
      else if (k === 'bubble') ps.forEach(p => { p.y += p.vy * dt; p.x += Math.sin(t * 1.3 + p.ph) * p.sw * dt; if (p.y < -60) Object.assign(p, m(false)); });
      else if (k === 'plane') ps.forEach(p => { p.x += p.vx * dt; p.y += (p.vy + Math.sin(t * 1.4 + p.ph) * 14) * dt; if (p.x > W + 80) Object.assign(p, m(false)); });
      else if (k === 'bloom') ps.forEach(p => { p.age += dt; if (p.age > 9) Object.assign(p, m(false)); });
      else if (k === 'stars') {
        nextShoot -= dt; if (nextShoot <= 0 && !o.reduced) { shooters.push({ x: rnd(.3 * W, .95 * W), y: rnd(0, .35 * H), vx: -rnd(520, 800), vy: rnd(260, 420), life: 0 }); nextShoot = rnd(2.2, 4.2) / sp; }
        shooters.forEach(s => { s.x += s.vx * dt; s.y += s.vy * dt; s.life += dt; }); shooters = shooters.filter(s => s.life < 1.1);
      } else if (k === 'hug') {
        if (t % (.4 / sp) < dt) hearts.push({ x: W / 2 + rnd(-50, 50), y: H * .42, vx: rnd(-70, 70), vy: -rnd(110, 220), life: 0, g: pick(['❤️', '💗', '💖', '🤍']), s: rnd(18, 30) });
        hearts.forEach(h => { h.x += h.vx * dt; h.y += h.vy * dt; h.vy += 80 * dt; h.life += dt; }); hearts = hearts.filter(h => h.life < 1.7);
      }
      if (k === 'sun' && !ps.length) { /* nothing else */ }
    }
    function emoji(g, x, y, s, a, rot) {
      ctx.save(); ctx.globalAlpha = a == null ? 1 : a; ctx.translate(x, y); if (rot) ctx.rotate(rot);
      ctx.font = Math.round(s) + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(g, 0, 0); ctx.restore();
    }
    function draw() {
      ctx.clearRect(0, 0, W, H); const k = A.k;
      if (k === 'rise') ps.forEach(p => { if (A.glow) { ctx.save(); ctx.shadowColor = A.glow; ctx.shadowBlur = 22; emoji(p.g, p.x, p.y, p.s, p.a); ctx.restore(); } else emoji(p.g, p.x, p.y, p.s, p.a); });
      else if (k === 'fall') ps.forEach(p => emoji(p.g, p.x, p.y, p.s, p.a, p.r));
      else if (k === 'sun') {
        const e = Math.min(1, t * sp / 6), ease = 1 - Math.pow(1 - e, 3), cx = W / 2, cy = H * .8 - ease * H * .36, R = Math.min(W, H) * .17;
        const g = ctx.createRadialGradient(cx, cy, R * .2, cx, cy, R * 3.2); g.addColorStop(0, col + 'cc'); g.addColorStop(.4, col + '44'); g.addColorStop(1, col + '00');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * .12 * sp); ctx.globalAlpha = .22 * ease; ctx.fillStyle = col;
        for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-R * .35, -R * 4.2); ctx.lineTo(R * .35, -R * 4.2); ctx.closePath(); ctx.fill(); }
        ctx.restore(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.fillStyle = '#fff3d0'; ctx.fill();
        ps.forEach(p => emoji(p.g, p.x, p.y, p.s, p.a * ease));
      } else if (k === 'rain') {
        ctx.strokeStyle = col + '99'; ctx.lineWidth = 1.4; ctx.lineCap = 'round'; ctx.beginPath(); ps.forEach(p => { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 3, p.y - p.l); }); ctx.stroke();
        ripples.forEach(r => { ctx.globalAlpha = Math.max(0, 1 - r.r / 30) * .6; ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * .32, 0, 0, 6.2832); ctx.stroke(); }); ctx.globalAlpha = 1;
      } else if (k === 'fire') ps.forEach(p => { const a = .25 + .75 * (.5 + .5 * Math.sin(t * 2.2 + p.ph)); ctx.save(); ctx.globalAlpha = a; ctx.shadowColor = col; ctx.shadowBlur = 16; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); ctx.restore(); });
      else if (k === 'stars') {
        ps.forEach(p => { ctx.globalAlpha = .25 + .75 * (.5 + .5 * Math.sin(t * p.tw + p.ph)); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); });
        ctx.lineCap = 'round'; shooters.forEach(s => { const a = 1 - s.life / 1.1; ctx.globalAlpha = a; ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * .09, s.y - s.vy * .09); ctx.stroke(); }); ctx.globalAlpha = 1;
      } else if (k === 'bubble') ps.forEach(p => {
        ctx.save(); ctx.globalAlpha = .9; const g = ctx.createRadialGradient(p.x - p.r * .3, p.y - p.r * .3, p.r * .1, p.x, p.y, p.r); g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(1, col + '22');
        ctx.fillStyle = g; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * .72, 3.6, 4.5); ctx.stroke(); ctx.restore();
      });
      else if (k === 'confetti') ps.forEach(p => { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.scale(1, Math.cos(p.r * 1.7)); ctx.fillStyle = p.c; ctx.globalAlpha = .9; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); });
      else if (k === 'plane') ps.forEach(p => {
        const a = Math.atan2(p.vy, p.vx), s = p.s; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a); ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.strokeStyle = col; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s, -s * .55); ctx.lineTo(-s * .4, 0); ctx.lineTo(-s, s * .35); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * .4, 0); ctx.stroke(); ctx.restore();
      });
      else if (k === 'bloom') ps.forEach(p => {
        if (p.age < 0) return; const e = Math.min(1, p.age / 1.4), c1 = 1.70158, back = 1 + (c1 + 1) * Math.pow(e - 1, 3) + c1 * Math.pow(e - 1, 2);
        const fade = p.age > 7.5 ? Math.max(0, 1 - (p.age - 7.5) / 1.5) : 1, topY = H - (H - p.y) * Math.min(1, e * 1.2);
        ctx.save(); ctx.globalAlpha = fade; ctx.strokeStyle = '#4caf6a'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p.x, H); ctx.quadraticCurveTo(p.x + Math.sin(t + p.x) * 8, (H + topY) / 2, p.x, topY); ctx.stroke(); ctx.restore();
        emoji(p.g, p.x, topY, p.s * Math.max(0, back), fade);
      });
      else if (k === 'hug') {
        const sz = Math.min(W, H) * .3, by = H * .42 - Math.abs(Math.sin(t * 2.2 * sp)) * 26, sc = 1 + .05 * Math.sin(t * 4.4 * sp);
        emoji(spr[0], W / 2, by, sz * sc, 1); hearts.forEach(h => emoji(h.g, h.x, h.y, h.s, Math.max(0, 1 - h.life / 1.7)));
      }
    }
    function frame(ts) { raf = requestAnimationFrame(frame); if (!last) last = ts; const dt = Math.min(.05, (ts - last) / 1000); last = ts; t += dt; step(dt); draw(); }
    return { start() { if (!raf) raf = requestAnimationFrame(frame); }, stop() { cancelAnimationFrame(raf); raf = 0; last = 0; }, resize: size };
  }

  /* ------------------------------------------------------------ text effects */
  function revealText(box, text, fx, sp, red) {
    box.textContent = ''; box.className = 'vnap-text fx-' + fx;
    if (!text) return 0;
    const words = text.split(' ');
    if (fx === 'type') {
      const el = D.createElement('span'), caret = D.createElement('i'); caret.className = 'vnap-caret'; box.append(el, caret);
      const per = red ? 0 : 55 / sp; let i = 0, tm = 0;
      if (!per) { el.textContent = text; return 600; }
      const tick = () => { el.textContent = text.slice(0, ++i); if (i < text.length) tm = setTimeout(tick, per + (/[.,!?]/.test(text[i - 1]) ? 220 / sp : 0)); };
      box.__stop = () => clearTimeout(tm); tm = setTimeout(tick, 450 / sp);
      return 450 / sp + text.length * per + 500;
    }
    let d = 300 / sp;
    if (fx === 'bounce') {
      words.forEach((w, wi) => { const ws = D.createElement('span'); ws.className = 'w'; [...w].forEach(ch => { const s = D.createElement('span'); s.className = 'l'; s.textContent = ch; s.style.animationDelay = Math.round(d) + 'ms'; d += red ? 0 : 42 / sp; ws.appendChild(s); }); box.appendChild(ws); if (wi < words.length - 1) box.appendChild(D.createTextNode(' ')); });
      return d + 600;
    }
    if (fx === 'glow') { const s = D.createElement('span'); s.className = 'w'; s.textContent = text; box.appendChild(s); return 1400 / sp; }
    words.forEach((w, wi) => { const s = D.createElement('span'); s.className = 'w' + (fx === 'slide' && wi % 2 ? ' alt' : ''); s.textContent = w; s.style.animationDelay = Math.round(d) + 'ms'; d += red ? 0 : (fx === 'slide' ? 240 : 280) / sp; box.appendChild(s); if (wi < words.length - 1) box.appendChild(D.createTextNode(' ')); });
    return d + 500;
  }

  /* ------------------------------------------------------------ v103: the song under the animation */
  function startMusic(m) {
    if (!m || !window.VNSaavn) return () => {};
    let a = null, dead = false, resume = false, fade = 0;
    try { if (window.VNMusic && VNMusic.playing && VNMusic.playing()) { VNMusic.pause(); resume = true; } } catch (_) {}
    (async () => {
      try {
        const r = await VNSaavn.resolve(m.s); if (dead || !r || !r.url) return;
        a = new Audio(r.url); a.preload = 'auto'; a.volume = 0; const s = m.cs || 0, e = m.ce || 0;
        a.addEventListener('loadedmetadata', () => { try { a.currentTime = s; } catch (_) {} }, { once: true });
        a.addEventListener('timeupdate', () => { if (e && a.currentTime >= e) { try { a.currentTime = s; } catch (_) {} } });
        await a.play(); if (dead) { a.pause(); return; }
        fade = setInterval(() => { if (!a) return clearInterval(fade); a.volume = Math.min(0.85, a.volume + 0.07); if (a.volume >= 0.85) clearInterval(fade); }, 90);
      } catch (_) { /* autoplay can be blocked: the animation still plays without sound */ }
    })();
    return () => {
      dead = true; clearInterval(fade);
      const x = a; if (x) { let v = x.volume; const f = setInterval(() => { v -= 0.12; if (v <= 0) { clearInterval(f); try { x.pause(); } catch (_) {} } else x.volume = v; }, 60); }
      if (resume) { try { VNMusic.play && VNMusic.play(); } catch (_) {} }
    };
  }

  /* v106: one scene (background + particles + text) used by the full-screen player AND the live preview inside the editor */
  function scene(host, j, red) {
    const A = animOf(j.a), bg = bgOf(j.bg, A);
    host.style.setProperty('--ap-c', j.c); host.style.background = 'linear-gradient(180deg,' + bg[0] + ',' + bg[1] + ')';
    host.style.justifyContent = j.ps === 't' ? 'flex-start' : j.ps === 'b' ? 'flex-end' : 'center';
    const cv = D.createElement('canvas'); cv.className = 'vnap-cv'; cv.setAttribute('aria-hidden', 'true'); host.prepend(cv);
    const box = D.createElement('div'); box.className = 'vnap-text'; box.setAttribute('aria-live', 'polite');
    const sig = D.createElement('div'); sig.className = 'vnap-sig'; sig.textContent = j.sg && j.h ? '— ' + j.h : '';
    const style = () => { box.style.fontFamily = FONTCSS[j.ff] || ''; box.style.fontWeight = j.ff === 'bold' ? '900' : ''; box.style.fontSize = 'calc(clamp(22px,5.6vw,34px) * ' + ({ s: .8, m: 1, l: 1.3 }[j.sz] || 1) + ')'; box.style.marginTop = j.ps === 't' ? '84px' : ''; box.style.marginBottom = j.ps === 'b' ? '96px' : '';
      box.style.textAlign = { l: 'left', r: 'right' }[j.al] || 'center'; if (j.fs === 'b') box.style.fontWeight = '900'; box.style.fontStyle = j.fs === 'i' ? 'italic' : '';
      host.style.boxShadow = j.dm ? 'inset 0 0 ' + (j.dm === 2 ? '220px 40px rgba(0,0,0,.62)' : '160px 10px rgba(0,0,0,.4)') : ''; };
    style(); host.append(box, sig);
    let eng = null; try { eng = engine(cv, A, { sp: j.sp, c: j.c, e: j.e, dn: j.dn, reduced: red }); eng.start(); } catch (e) { console.error('[apology] engine', e); }
    const sc = { box, eng, total: revealText(box, j.t, j.fx, j.sp, red), replay(t) { try { box.__stop && box.__stop(); } catch (_) {} sc.total = revealText(box, t == null ? j.t : t, j.fx, j.sp, red); return sc.total; }, destroy() { try { eng && eng.stop(); } catch (_) {} try { box.__stop && box.__stop(); } catch (_) {} cv.remove(); box.remove(); sig.remove(); } };
    return sc;
  }

  /* ------------------------------------------------------------ full-screen player (always has Skip) */
  let playing = null;
  function play(card, opt) {
    opt = opt || {};
    const j = clean(card); if (!j) return Promise.resolve('bad');
    if (playing) playing.end('replaced');
    const A = animOf(j.a), red = reduced();
    return new Promise(resolve => {
      const el = D.createElement('div'); el.className = 'vnap'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Sorry note');
      el.innerHTML = '<div class="vnap-top"><span class="vnap-from"></span><button type="button" class="vnap-skip">Skip</button></div>';
      el.querySelector('.vnap-from').textContent = opt.label || (opt.preview ? 'Preview' : '💌 A sorry note');
      D.body.appendChild(el); R.classList.add('vnap-open');
      const skip = el.querySelector('.vnap-skip');
      let done = false, timers = [], stopMusic = () => {};
      const sc = scene(el, j, red), box = sc.box, eng = sc.eng;
      const onResize = () => { try { eng && eng.resize(); } catch (_) {} };
      const onVis = () => { try { if (D.hidden) eng && eng.stop(); else eng && eng.start(); } catch (_) {} };
      const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end('skip'); } };
      window.addEventListener('resize', onResize); D.addEventListener('visibilitychange', onVis); D.addEventListener('keydown', onKey, true);
      const end = why => {
        if (done) return; done = true; playing = null; try { stopMusic(); } catch (_) {} timers.forEach(clearTimeout); try { box.__stop && box.__stop(); } catch (_) {}
        window.removeEventListener('resize', onResize); D.removeEventListener('visibilitychange', onVis); D.removeEventListener('keydown', onKey, true);
        try { window.VNBack && VNBack.has('apology') && VNBack.pop('apology'); } catch (_) {}
        el.classList.add('out'); setTimeout(() => { try { sc.destroy(); } catch (_) {} el.remove(); R.classList.remove('vnap-open'); resolve(why); }, red ? 0 : 220);
      };
      playing = { end };
      try { stopMusic = startMusic(j.m); } catch (_) {}
      skip.addEventListener('click', e => { e.stopPropagation(); end('skip'); });
      try { window.VNBack && VNBack.push('apology', () => end('skip')); } catch (_) {}
      requestAnimationFrame(() => el.classList.add('in'));
      const total = sc.total;
      timers.push(setTimeout(() => { skip.textContent = 'Close'; }, total));
      timers.push(setTimeout(() => end('done'), total + (red ? 2500 : Math.round(j.hd * 1000))));
      try { skip.focus({ preventScroll: true }); } catch (_) {}
    });
  }

  /* ------------------------------------------------------------ "already played on this device" */
  const PK = 'vn_apol_played';
  const played = () => { try { return JSON.parse(lsGet(PK, '[]')) || []; } catch (_) { return []; } };
  const markPlayed = ids => { const a = played(); ids.forEach(i => { if (!a.includes(i)) a.push(i); }); lsSet(PK, JSON.stringify(a.slice(-300))); };

  /* ------------------------------------------------------------ the card inside the chat + play when the chat opens */
  let queue = [], qT = 0, qTries = 0;
  function retryFlush(items) { if (++qTries > 12) { qTries = 0; return; } queue = queue.concat(items); clearTimeout(qT); qT = setTimeout(flush, 500); }
  function flush() {
    qT = 0; const items = queue; queue = []; if (!items.length || off()) return;
    const c = curConv(), p = me(); if (!c || !p || D.hidden) return;
    const cv = $('chatView'); if (cv && !cv.classList.contains('show')) { retryFlush(items); return; }   /* v105: chat still opening: try again instead of losing the one autoplay */
    const fresh = items.filter(m => m.conversation_id === c.id && m.sender_id !== p.id && !played().includes(m.id));
    if (!fresh.length) return;
    fresh.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const last = fresh[fresh.length - 1], j = parse(last.content);
    qTries = 0; markPlayed(fresh.map(m => m.id));
    fresh.forEach(m => { try { const r = document.querySelector('[data-message-id="' + m.id + '"] .vnap-msg-bt'); if (r) r.textContent = 'Preview'; } catch (_) {} });
    if (j) play(j, { label: '💌 Sorry from ' + (j.h || nameOfConv(c)) });
  }
  function nameOfConv(c) { try { const n = $('chatUserName'); return (n && n.textContent.trim()) || (c && c.name) || 'someone'; } catch (_) { return 'someone'; } }
  function decorate(row, message, j) {
    const text = row.querySelector('.message-text'); if (!text) return;
    const mine = message.sender_id === (me() && me().id), A = animOf(j.a);
    const card = D.createElement('div'); card.className = 'vnap-msg'; card.style.setProperty('--ap-c', j.c);
    const ic = D.createElement('span'); ic.className = 'vnap-msg-ic'; ic.textContent = j.e || A.i;
    const tx = D.createElement('span'); tx.className = 'vnap-msg-tx';
    const b = D.createElement('b'); b.textContent = mine ? 'Your sorry note' : 'A sorry note' + (j.h ? ' from ' + j.h : '');
    const s = D.createElement('small'); s.textContent = (j.t ? (j.t.length > 70 ? j.t.slice(0, 67) + '…' : j.t) : A.n) + (j.m ? ' · ♪ ' + (j.m.t || 'Song') : '');
    tx.append(b, s);
    const bt = D.createElement('button'); bt.type = 'button'; bt.className = 'vnap-msg-bt'; bt.textContent = (mine || (message.id && played().includes(message.id))) ? 'Preview' : 'Play';   /* v105: plays by itself once when the chat opens; every later time it is a Preview */
    bt.addEventListener('click', e => { e.stopPropagation(); play(j, { label: mine ? '💌 Your sorry note' : '💌 Sorry from ' + (j.h || nameOfConv(curConv())) }); });
    card.append(ic, tx, bt); text.replaceChildren(card); row.querySelectorAll('.link-embed').forEach(n => n.remove());
  }
  function wrapChat() {
    const prev = window.createMessageElement; if (typeof prev !== 'function') return false; if (prev.__vnap) return true;
    const w = function (message) {
      const row = prev.apply(this, arguments);
      try {
        const j = message && !message.is_deleted && parse(message.content);
        if (j) { decorate(row, message, j); if (message.id && !String(message.id).startsWith('local-')) { queue.push(message); clearTimeout(qT); qT = setTimeout(flush, 650); } }
      } catch (e) { console.error('[apology] card', e); }
      return row;
    };
    w.__vnap = true; window.createMessageElement = w; return true;
  }
  if (!wrapChat()) { D.addEventListener('DOMContentLoaded', wrapChat, { once: true }); setTimeout(wrapChat, 2500); }

  /* ------------------------------------------------------------ composer (bottom sheet) */
  const DK = 'vn_apol_last', CK = 'vn_apol_day', DRK = 'vn_apol_draft';
  function directChats() {
    const items = (typeof lastLoadedConversationItems !== 'undefined' ? lastLoadedConversationItems : []) || [];
    const seen = new Set();
    return items.map(i => {
      const c = i.conversation || {}, o = i.other || {};
      return { id: c.id, group: !!(c.type && c.type !== 'direct'), title: o.display_name || o.username || c.name || 'Chat', avatar: o.avatar_url || '', uid: o.id || c.id, t: i.lastMessage ? new Date(i.lastMessage.created_at).getTime() : 0 };
    }).filter(c => c.id && !c.group && !seen.has(c.uid) && seen.add(c.uid)).sort((a, b) => b.t - a.t);
  }
  const capPerDay = () => { try { const L = window.VN54 && VN54.cfg().limits; const n = Number(L && L.apologies_per_day); return n > 0 ? n : 20; } catch (_) { return 20; } };
  function usedToday() { try { const o = JSON.parse(lsGet(CK, '{}')) || {}; return o.d === new Date().toDateString() ? o.n | 0 : 0; } catch (_) { return 0; } }
  const bump = () => lsSet(CK, JSON.stringify({ d: new Date().toDateString(), n: usedToday() + 1 }));
  async function send(conv, j) {
    const c = sb(), p = me(); if (!c || !p) { toast('Sign in first.', 'warning'); return false; }
    const body = MARK + JSON.stringify(j);
    const { error } = await c.from('messages').insert({ conversation_id: conv, sender_id: p.id, content: body, message_type: 'text' });
    if (error) { console.error(error); toast('Could not send it. Check your connection and try again.', 'error'); return false; }
    bump(); return true;
  }
  /* v106: the composer is a full-screen EDITOR (like the photo editor): live preview on top, the people strip, tool tabs, one tool panel, Preview / Send. */
  const TABS = [['an', 'Animation', '✨'], ['wd', 'Words', '✍️'], ['tx', 'Text', 'Aa'], ['lk', 'Look', '🎨'], ['mu', 'Music', '♪']];
  function compose(opts) {
    opts = opts || {};
    if (off()) return toast('VN apologies are switched off for now.', 'warning');
    if (!me()) return toast('Sign in first.', 'warning');
    const old = $('vnapSheet'); if (old) old.remove();
    let last = {}; try { last = JSON.parse(lsGet(DK, '{}')) || {}; } catch (_) {}
    const L = clean(Object.assign({ a: 'hearts' }, last)) || { a: 'hearts' };
    const st = { conv: opts.conversationId || (opts.conversation && opts.conversation.id) || '', tab: 'an', tone: 'Gentle', t: '', a: L.a, fx: L.fx, sp: L.sp, c: last.c && /^#[0-9a-f]{6}$/i.test(last.c) ? last.c : '', e: typeof last.e === 'string' ? last.e : '', bg: L.bg, ff: L.ff, sz: L.sz, ps: L.ps, dn: L.dn, hd: L.hd, sg: L.sg, al: L.al, fs: L.fs, dm: L.dm, m: null, tr: null };
    try { const dr = lsGet(DRK, ''); if (dr && !st.t) st.t = String(dr).slice(0, 240); } catch (_) {}
    const chats = directChats(); if (!st.conv && chats.length === 1) st.conv = chats[0].id;
    const sh = D.createElement('div'); sh.id = 'vnapSheet'; sh.className = 'vnap-sheet vnap-editor';
    sh.innerHTML = '<div class="vnap-card" role="dialog" aria-modal="true" aria-label="Say sorry">' +
      '<div class="vnap-bar"><button type="button" class="vnap-x" data-x="1" aria-label="Close">✕</button><b>vn-apologies</b><span class="vnap-hist"><button type="button" data-h="undo" aria-label="Undo" disabled>↶</button><button type="button" data-h="redo" aria-label="Redo" disabled>↷</button><button type="button" data-h="reset" aria-label="Reset all">Reset</button></span><span class="vnap-left" id="vnapLeft"></span></div>' +
      '<div class="vnap-stage" id="vnapStage" aria-label="Live preview"></div>' +
      '<div class="vnap-who" id="vnapWho"></div>' +
      '<div class="vnap-tabs" role="tablist">' + TABS.map(t => '<button type="button" role="tab" data-tab="' + t[0] + '"><span aria-hidden="true">' + t[2] + '</span>' + t[1] + '</button>').join('') + '</div>' +
      '<div class="vnap-scroll" id="vnapScroll"></div>' +
      '<div class="vnap-actions"><button type="button" class="vnap-ghost" data-a="prev">Full preview</button><button type="button" class="vnap-go" data-a="send">Send</button></div></div>';
    D.body.appendChild(sh); R.classList.add('vnap-sheet-open'); requestAnimationFrame(() => sh.classList.add('on'));
    let sc = null, lt = 0, st2 = 0, dead = false;
    const stageEl = () => $('vnapStage');
    const card = () => ({ m: st.m || undefined, a: st.a, t: st.t.trim(), fx: st.fx, sp: st.sp, c: st.c || animOf(st.a).c, e: st.e, bg: st.bg, ff: st.ff, sz: st.sz, ps: st.ps, dn: st.dn, hd: st.hd, sg: st.sg, al: st.al, fs: st.fs, dm: st.dm, h: (function () { const p = me() || {}; return String(p.display_name || p.username || '').slice(0, 24); })() });
    const shut = () => { dead = true; clearTimeout(lt); clearTimeout(st2); try { sc && sc.destroy(); } catch (_) {} sh.classList.remove('on'); R.classList.remove('vnap-sheet-open'); try { window.VNBack && VNBack.has('apology-sheet') && VNBack.pop('apology-sheet'); } catch (_) {} setTimeout(() => sh.remove(), 200); };
    try { window.VNBack && VNBack.push('apology-sheet', () => { dead = true; clearTimeout(lt); clearTimeout(st2); try { sc && sc.destroy(); } catch (_) {} sh.classList.remove('on'); R.classList.remove('vnap-sheet-open'); setTimeout(() => sh.remove(), 200); }); } catch (_) {}
    const red = reduced();
    /* live preview: rebuilt when a look option changes, the text only is replayed in a loop */
    function stage() {
      if (dead) return; const host = stageEl(); if (!host) return;
      clearTimeout(lt); try { sc && sc.destroy(); } catch (_) {}
      const j = clean(Object.assign(card(), { t: st.t.trim() || 'Your words appear here…' })); if (!j) return;
      sc = scene(host, j, red);
      const again = () => { lt = setTimeout(() => { if (dead || !sc) return; sc.replay(st.t.trim() || 'Your words appear here…'); again(); }, sc.total + 2600); };
      again();
    }
    const stageSoon = () => { clearTimeout(st2); st2 = setTimeout(stage, 280); };
    const seg = (k, list, val) => '<div class="vnap-seg" data-k="' + k + '">' + list.map(o => '<button type="button" data-v="' + esc(o[0]) + '" aria-pressed="' + (String(o[0]) === String(val)) + '">' + esc(o[1]) + '</button>').join('') + '</div>';
    const clipTxt = m => (window.VNSongShare ? VNSongShare.fmtClip(m.cs) + ' – ' + VNSongShare.fmtClip(m.ce) : m.cs + ' – ' + m.ce + ' s');
    function drawWho() {
      const w = $('vnapWho'); if (!w) return;
      w.innerHTML = chats.length ? '<span class="vnap-wl">To</span><div class="vnap-people" role="radiogroup" aria-label="Send to">' + chats.map(c => '<button type="button" class="vnap-p" role="radio" aria-checked="' + (c.id === st.conv) + '" data-c="' + esc(c.id) + '"><span class="vnap-av">' + (c.avatar ? '<img alt="" src="' + esc(c.avatar) + '">' : esc((c.title || '?').slice(0, 1).toUpperCase())) + '</span><span>' + esc(c.title) + '</span></button>').join('') + '</div>' : '<p class="vnap-hint">Start a chat with someone first.</p>';
      const left = $('vnapLeft'); if (left) left.textContent = Math.max(0, capPerDay() - usedToday()) + ' left today';
    }
    function panel() {
      const A = animOf(st.a), col = st.c || A.c; let h = '';
      if (st.tab === 'an') {
        h = '<div class="vnap-anims">' + ANIMS.map(a => '<button type="button" class="vnap-a" data-an="' + a.id + '" aria-pressed="' + (a.id === st.a) + '"><span>' + a.i + '</span><em>' + esc(a.n) + '</em></button>').join('') + '</div>';
      } else if (st.tab === 'wd') {
        h = '<label class="vnap-l" for="vnapText">Your words</label><textarea id="vnapText" rows="3" maxlength="240" placeholder="Write your own sorry…">' + esc(st.t) + '</textarea><div class="vnap-count" id="vnapCount">' + st.t.length + ' / 240</div>' +
          '<div class="vnap-ins" role="group" aria-label="Add an emoji">' + INSERT.map(x => '<button type="button" data-ins="' + esc(x) + '" aria-label="Add ' + esc(x) + '">' + x + '</button>').join('') + '<button type="button" class="vnap-clr" data-clear="1">Clear</button></div>' +
          '<label class="vnap-l">Ideas</label><div class="vnap-quick">' + Object.keys(TONES).map(k => '<button type="button" data-tone="' + k + '" aria-pressed="' + (k === st.tone) + '">' + k + '</button>').join('') + '<button type="button" data-surprise="1">🎲 Surprise me</button></div>' +
          '<div class="vnap-ideas">' + TONES[st.tone].map((q, i) => '<button type="button" data-q="' + i + '">' + esc(q) + '</button>').join('') + '</div>';
      } else if (st.tab === 'tx') {
        h = '<label class="vnap-l">How the words appear</label>' + seg('fx', FX, st.fx) + '<label class="vnap-l">Speed</label>' + seg('sp', SPEEDS, st.sp) + '<label class="vnap-l">Font</label>' + seg('ff', FONTS, st.ff) + '<label class="vnap-l">Size</label>' + seg('sz', SIZES, st.sz) + '<label class="vnap-l">Position</label>' + seg('ps', POS, st.ps) +
          '<label class="vnap-l">Alignment</label>' + seg('al', ALIGN, st.al) + '<label class="vnap-l">Style</label>' + seg('fs', FSTYLE, st.fs) + '<label class="vnap-l">Stay on screen</label>' + seg('hd', HOLDS, st.hd) + '<label class="vnap-l">Signature</label><div class="vnap-seg" data-k="sg"><button type="button" data-v="0" aria-pressed="' + (!st.sg) + '">Off</button><button type="button" data-v="1" aria-pressed="' + (!!st.sg) + '">— my name</button></div>';
      } else if (st.tab === 'lk') {
        h = '<label class="vnap-l">Colour</label><div class="vnap-sw">' + COLORS.map(c => '<button type="button" data-c2="' + c + '" style="--s:' + c + '" aria-label="Colour ' + c + '" aria-pressed="' + (c.toLowerCase() === col.toLowerCase()) + '"></button>').join('') + '<label class="vnap-cust" aria-label="Pick any colour"><input type="color" id="vnapColor" value="' + esc(/^#[0-9a-f]{6}$/i.test(col) ? col : '#ff6b9d') + '"><span>＋</span></label></div>' +
          '<label class="vnap-l">Background</label><div class="vnap-bgs">' + BGS.map(b => '<button type="button" data-bg="' + b[0] + '" style="--g:' + (b[2] ? 'linear-gradient(180deg,' + b[2][0] + ',' + b[2][1] + ')' : 'linear-gradient(180deg,' + A.bg[0] + ',' + A.bg[1] + ')') + '" aria-pressed="' + (b[0] === st.bg) + '"><i></i><span>' + b[1] + '</span></button>').join('') + '</div>' +
          '<label class="vnap-l">Emoji</label><div class="vnap-em">' + EMOJI.map(e => '<button type="button" data-e="' + esc(e) + '" aria-pressed="' + (e === st.e) + '">' + (e || 'Auto') + '</button>').join('') + '</div>' +
          '<label class="vnap-l">How much is falling / floating</label>' + seg('dn', DENS, st.dn) + '<label class="vnap-l">Darker edges (easier to read)</label>' + seg('dm', DIMS, st.dm);
      } else {
        h = '<label class="vnap-l">Song (optional)</label>' + (st.m
          ? '<div class="vnap-song"><span class="vnap-song-cv">' + (st.m.c ? '<img alt="" referrerpolicy="no-referrer" src="' + esc(st.m.c) + '">' : '♪') + '</span><span class="vnap-song-tx"><b>' + esc(st.m.t || 'Song') + '</b><small>' + esc(st.m.a || '') + (st.m.cs != null ? ' · ✂ ' + clipTxt(st.m) : '') + '</small></span><button type="button" data-mu="clip" aria-label="Change the clip">✂</button><button type="button" data-mu="del" aria-label="Remove the song">✕</button></div>'
          : '<button type="button" class="vnap-addsong" data-mu="pick">♪ Add a song</button>') + '<p class="vnap-hint">The song plays quietly under the animation. The other phone may need a tap to allow sound.</p>';
      }
      const keep = $('vnapScroll'); if (!keep) return; const top = keep.scrollTop; keep.innerHTML = h; keep.scrollTop = top;
      sh.querySelectorAll('.vnap-tabs [data-tab]').forEach(b => { const on = b.dataset.tab === st.tab; b.setAttribute('aria-selected', String(on)); b.classList.toggle('on', on); });
    }
    const remember = () => lsSet(DK, JSON.stringify({ a: st.a, fx: st.fx, sp: st.sp, c: st.c, e: st.e, bg: st.bg, ff: st.ff, sz: st.sz, ps: st.ps, dn: st.dn, hd: st.hd, sg: st.sg, al: st.al, fs: st.fs, dm: st.dm }));
    drawWho(); panel(); requestAnimationFrame(stage);
    const NUM = { sp: 1, dn: 1, hd: 1, sg: 1, dm: 1 };
    /* v107: undo / redo / reset (every change to the look, words or song is one step) + the draft words survive closing the editor */
    const HK = ['a', 'fx', 'sp', 'c', 'e', 'bg', 'ff', 'sz', 'ps', 'dn', 'hd', 'sg', 'al', 'fs', 'dm', 't', 'm'];
    const DEFAULTS = { a: 'hearts', fx: 'type', sp: 1, c: '', e: '', bg: '', ff: 'sans', sz: 'm', ps: 'c', dn: 1, hd: 4.5, sg: 0, al: 'c', fs: 'n', dm: 0 };
    const snap = () => JSON.stringify(HK.map(k => st[k] == null ? null : st[k]));
    let hist = [snap()], hi = 0, ct = 0;
    const histBtns = () => { const u = sh.querySelector('[data-h="undo"]'), r = sh.querySelector('[data-h="redo"]'); if (u) u.disabled = hi <= 0; if (r) r.disabled = hi >= hist.length - 1; };
    function commit() { if (dead) return; const now = snap(); if (now === hist[hi]) return; hist = hist.slice(0, hi + 1); hist.push(now); if (hist.length > 60) hist.shift(); hi = hist.length - 1; histBtns(); }
    const commitSoon = () => { clearTimeout(ct); ct = setTimeout(commit, 500); };
    function restore(i) { clearTimeout(ct); hi = Math.max(0, Math.min(hist.length - 1, i)); const v = JSON.parse(hist[hi]); HK.forEach((k, n) => { st[k] = v[n] == null && k !== 'm' ? (k === 't' ? '' : DEFAULTS[k]) : v[n]; }); if (!st.m) st.tr = null; histBtns(); panel(); stage(); }
    const saveDraft = () => lsSet(DRK, st.t);
    sh.addEventListener('click', async e => {
      if (e.target.closest('[data-x]')) return shut();
      const t = e.target.closest('button'); if (!t) return;
      setTimeout(commit, 0); setTimeout(commit, 700);
      if (t.dataset.h) {
        if (t.dataset.h === 'undo') return restore(hi - 1);
        if (t.dataset.h === 'redo') return restore(hi + 1);
        commit(); Object.assign(st, DEFAULTS, { m: null, tr: null }); commit(); histBtns(); panel(); stage(); return toast('Look reset. Undo brings it back.', 'info');
      }
      if (t.hasAttribute('data-ins')) {
        const ta = $('vnapText'), v = t.dataset.ins; let a = st.t.length, b = a; if (ta) { a = ta.selectionStart == null ? a : ta.selectionStart; b = ta.selectionEnd == null ? a : ta.selectionEnd; }
        st.t = (st.t.slice(0, a) + v + st.t.slice(b)).slice(0, 240);
        if (ta) { ta.value = st.t; const pos = Math.min(st.t.length, a + v.length); try { ta.setSelectionRange(pos, pos); ta.focus({ preventScroll: true }); } catch (_) {} }
        const cn = $('vnapCount'); if (cn) cn.textContent = st.t.length + ' / 240'; saveDraft(); stageSoon(); commitSoon(); return;
      }
      if (t.hasAttribute('data-clear')) { st.t = ''; saveDraft(); panel(); stage(); return; }
      if (t.dataset.tab) { st.tab = t.dataset.tab; return panel(); }
      if (t.dataset.mu) {
        if (!window.VNSongShare || !VNSongShare.pickTrack) return toast('Music is still loading. Try again in a moment.', 'warning');
        if (t.dataset.mu === 'del') { st.m = null; st.tr = null; return panel(); }
        if (t.dataset.mu === 'pick') {
          const tr = await VNSongShare.pickTrack(); if (!tr) return;
          if (!tr.sid) return toast('Pick a song from JioSaavn.', 'warning');
          const r = await VNSongShare.clipPicker(tr, null); if (r === false) return;
          st.tr = tr; st.m = { s: String(tr.sid), t: String(tr.title || 'Song').slice(0, 90), a: String(tr.artist || '').slice(0, 70) };
          if (/^https:\/\//i.test(tr.cover || '') && tr.cover.length < 300) st.m.c = tr.cover;
          if (r) { st.m.cs = r.s; st.m.ce = r.e; } else { st.m.cs = 0; st.m.ce = 30; }   /* "whole song" = the first 30 s, so the note never plays a full track */
          return panel();
        }
        if (t.dataset.mu === 'clip' && st.tr) { const r = await VNSongShare.clipPicker(st.tr, st.m && st.m.cs != null ? { s: st.m.cs, e: st.m.ce } : null); if (r === false) return; if (r) { st.m.cs = r.s; st.m.ce = r.e; } return panel(); }
        return;
      }
      if (t.dataset.c) { st.conv = t.dataset.c; return drawWho(); }
      if (t.dataset.an) { st.a = t.dataset.an; st.c = ''; panel(); return stage(); }
      if (t.dataset.tone) { st.tone = t.dataset.tone; return panel(); }
      if (t.dataset.surprise) { const all = [].concat.apply([], Object.keys(TONES).map(k => TONES[k])); st.t = pick(all); panel(); return stage(); }
      if (t.dataset.q) { st.t = TONES[st.tone][+t.dataset.q]; st.tab = 'wd'; panel(); return stage(); }
      if (t.dataset.c2) { st.c = t.dataset.c2; panel(); return stage(); }
      if (t.dataset.bg != null && t.hasAttribute('data-bg')) { st.bg = t.dataset.bg; panel(); return stage(); }
      if (t.dataset.e != null && t.hasAttribute('data-e')) { st.e = t.dataset.e; panel(); return stage(); }
      const sg = t.closest('.vnap-seg');
      if (sg) { const k = sg.dataset.k, v = t.dataset.v; st[k] = NUM[k] ? +v : v; panel(); return stage(); }
      if (t.dataset.a === 'prev') { remember(); await play(card(), { preview: true }); return; }
      if (t.dataset.a === 'send') {
        if (!st.conv) { st.tab = st.tab; return toast('Pick who to send it to.', 'warning'); }
        if (!st.t.trim()) { st.tab = 'wd'; panel(); return toast('Write a few words first.', 'warning'); }
        if (usedToday() >= capPerDay()) return toast('You have sent enough sorry notes today. Try again tomorrow.', 'warning');
        t.disabled = true; t.textContent = 'Sending…'; remember();
        const ok = await send(st.conv, card());
        if (ok) { lsSet(DRK, ''); const who = (chats.find(c => c.id === st.conv) || {}).title || 'them'; shut(); toast('Sorry note sent to ' + who + '.', 'success'); }
        else { t.disabled = false; t.textContent = 'Send'; }
      }
    });
    sh.addEventListener('input', e => {
      if (e.target.id === 'vnapText') { st.t = e.target.value; const c = $('vnapCount'); if (c) c.textContent = st.t.length + ' / 240'; saveDraft(); commitSoon(); stageSoon(); }
      else if (e.target.id === 'vnapColor') { st.c = e.target.value; stageSoon(); commitSoon(); }
    });
  }

  window.VNApologies = { compose, play, parse, MARK, anims: () => ANIMS.map(a => ({ id: a.id, name: a.n })), version: 107 };
})();
