/* =========================================================
   VNmessenger v96 — VN Colosseum board views
   One small renderer per game. A renderer only draws a state and reports a tap as a move (ctx.play(move)); it never talks to
   the network and never changes a state. Loaded together with the engines the first time a game is opened.
   ctx = { S: state, game, my: seat of this person (-1 = watching), can: it is my turn and the game runs, play(move),
           ui: scratch object that survives repaints (selection...), flip: draw the board from seat 1's side, names: [seat names] }
========================================================= */
(function () {
  'use strict';
  if (window.VNColBoards) return;
  const E = () => window.VNColEngines.ENG;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const SEATC = ['#0a84ff', '#ff375f', '#30d158', '#ff9f0a'];
  const DIE = n => { const P = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }[n] || []; let h = ''; for (let i = 0; i < 9; i++) h += '<i' + (P.indexOf(i) >= 0 ? ' class="on"' : '') + '></i>'; return '<span class="col-die" aria-label="Dice ' + n + '">' + h + '</span>'; };
  const B = {};
  const G = (seat, def) => { const S = window.VNColStyle; const g = S && S.glyph ? S.glyph(seat) : ''; return g || def; };

  /* every renderer follows: B[id] = { build(root, ctx) once, paint(root, ctx) every state } */
  function bind(root, ctx, fn) { root.__ctx = ctx; if (!root.__bound) { root.__bound = 1; root.addEventListener('click', e => fn(e, root.__ctx)); } }
  const rollBtn = (ctx, label) => '<button type="button" class="col-act" data-a="roll"' + (ctx.can ? '' : ' disabled') + '>' + label + '</button>';

  /* ---------------------------------------------------------- Snakes & Ladders */
  B.snl = {
    colors: () => SEATC,
    build(root, ctx) {
      const J = window.VNColEngines.snlJumps; let cells = '', lines = '';
      const pos = n => { const r = Math.floor((n - 1) / 10), c0 = (n - 1) % 10, c = r % 2 === 0 ? c0 : 9 - c0; return [(c + 0.5) * 10, (9 - r + 0.5) * 10]; };
      for (let d = 0; d < 10; d++) for (let c = 0; c < 10; c++) { const r = 9 - d, n = r * 10 + (r % 2 === 0 ? c : 9 - c) + 1; cells += '<div class="snl-c ' + ((r + c) % 2 ? 'a' : 'b') + '" data-n="' + n + '"><small>' + n + '</small><span class="snl-t"></span></div>'; }
      Object.keys(J).forEach(k => {
        const a = pos(+k), b = pos(J[k]);
        if (J[k] > +k) lines += '<g class="lad"><line x1="' + (a[0] - 1.2) + '" y1="' + a[1] + '" x2="' + (b[0] - 1.2) + '" y2="' + b[1] + '"/><line x1="' + (a[0] + 1.2) + '" y1="' + a[1] + '" x2="' + (b[0] + 1.2) + '" y2="' + b[1] + '"/></g>';
        else { const mx = (a[0] + b[0]) / 2 + (a[1] > b[1] ? 7 : -7), my = (a[1] + b[1]) / 2; lines += '<path class="snk" d="M' + a[0] + ' ' + a[1] + ' Q' + mx + ' ' + my + ' ' + b[0] + ' ' + b[1] + '"/><circle class="snk-h" cx="' + a[0] + '" cy="' + a[1] + '" r="1.6"/>'; }
      });
      root.innerHTML = '<div class="snl"><div class="snl-board">' + cells + '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + lines + '</svg></div><div class="col-ctl" data-ctl></div></div>';
      bind(root, ctx, (e, c) => { if (e.target.closest('[data-a="roll"]') && c.can) c.play({ k: 'roll' }); });
    },
    paint(root, ctx) {
      const S = ctx.S; root.querySelectorAll('.snl-t').forEach(t => { t.innerHTML = ''; });
      S.p.forEach((p, i) => { if (p > 0) { const t = root.querySelector('.snl-c[data-n="' + p + '"] .snl-t'); if (t) t.innerHTML += '<b class="col-pawn" style="--c:' + SEATC[i] + '"></b>'; } });
      const l = S.l, ctl = root.querySelector('[data-ctl]');
      ctl.innerHTML = (l ? DIE(l.r) : DIE(0)) + '<span class="col-say">' + (l ? esc(ctx.names[l.s] || 'Player') + ' rolled ' + l.r + (l.v ? (l.t > l.v ? ' · ladder up to ' : ' · snake down to ') + l.t : l.t === l.f ? ' · needs an exact roll' : '') : 'Roll the dice to start') + '</span>' + rollBtn(ctx, 'Roll');
    }
  };

  /* ---------------------------------------------------------- Ludo (v115: four tokens each)
     v111: tokens move with transform only (the old left/top transition never ran and a later rule wiped the stacking offset), hop
     cell by cell along the path, are sent home with a shake, the dice tumble, and a lone legal move plays itself. Looks: 6 palettes. */
  const LPATH = (() => { const p = [], a = (x, y) => p.push([x, y]); for (let x = 1; x <= 5; x++) a(x, 6); for (let y = 5; y >= 0; y--) a(6, y); a(7, 0); a(8, 0); for (let y = 1; y <= 5; y++) a(8, y); for (let x = 9; x <= 14; x++) a(x, 6); a(14, 7); a(14, 8); for (let x = 13; x >= 9; x--) a(x, 8); for (let y = 9; y <= 14; y++) a(8, y); a(7, 14); a(6, 14); for (let y = 13; y >= 9; y--) a(6, y); for (let x = 5; x >= 0; x--) a(x, 8); a(0, 7); a(0, 6); return p; })();
  const LHOME = { 0: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]], 13: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]], 26: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]], 39: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]] };
  const LEND = { 0: [5.7, 7], 13: [7, 5.7], 26: [8.3, 7], 39: [7, 8.3] };                 // inside the centre triangle of each colour (cell coordinates, top-left of the token)
  const LYARD = { 0: [[1.5, 1.5], [3.5, 1.5], [1.5, 3.5], [3.5, 3.5]], 13: [[10.5, 1.5], [12.5, 1.5], [10.5, 3.5], [12.5, 3.5]], 26: [[10.5, 10.5], [12.5, 10.5], [10.5, 12.5], [12.5, 12.5]], 39: [[1.5, 10.5], [3.5, 10.5], [1.5, 12.5], [3.5, 12.5]] };   // v115: four spots (2 x 2) in each yard
  const LNEST = { 0: [0, 0], 13: [9, 0], 26: [9, 9], 39: [0, 9] };
  const LPAL = {                                    // seat start index -> colour. red=0 green=13 yellow=26 blue=39
    classic: { n: 'Classic', 0: '#e53935', 13: '#43a047', 26: '#fbc02d', 39: '#1e88e5', bg: '#fffdf7', line: 'rgba(0,0,0,.18)', hub: '#f3f0e8' },
    soft:    { n: 'Soft', 0: '#ff375f', 13: '#30d158', 26: '#ffd60a', 39: '#0a84ff', bg: '#ffffff', line: 'rgba(0,0,0,.12)', hub: '#f3f0e8' },
    neon:    { n: 'Neon', 0: '#ff2d95', 13: '#39ff88', 26: '#ffe600', 39: '#00c8ff', bg: '#12122a', line: 'rgba(120,140,255,.28)', hub: '#1b1b44', dark: 1 },
    candy:   { n: 'Candy', 0: '#ff6fa8', 13: '#7fd66f', 26: '#ffbe4d', 39: '#6cb8ff', bg: '#fff5fb', line: 'rgba(255,130,190,.35)', hub: '#ffe3f1' },
    earth:   { n: 'Earth', 0: '#b5442e', 13: '#5b8a3c', 26: '#d9a21b', 39: '#3d6f94', bg: '#f2e6cc', line: 'rgba(90,60,20,.25)', hub: '#e3d3ac' },
    mono:    { n: 'Ink', 0: '#111111', 13: '#5a5a5f', 26: '#a8a8ad', 39: '#d6d6da', bg: '#ffffff', line: 'rgba(0,0,0,.2)', hub: '#ececef' }
  };
  const lpal = () => { const S = window.VNColStyle; const id = S && S.get ? S.get('lp') : 'classic'; return LPAL[id] ? id : 'classic'; };
  const lcol = (st, id) => (LPAL[id || lpal()] || LPAL.classic)[st];
  const lpos = (st, q) => q === -1 ? null : q === 56 ? LEND[st] : q <= 50 ? [LPATH[(st + q) % 52][0], LPATH[(st + q) % 52][1]] : LHOME[st][q - 51];
  const reduceMo = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
  B.lud = {
    colors: S => { const id = lpal(); return S.st.map(s => lcol(s, id)); },
    build(root, ctx) {
      const track = {}; LPATH.forEach((c, i) => { track[c[0] + ',' + c[1]] = i; });
      const hc = {}; Object.keys(LHOME).forEach(k => LHOME[k].forEach(c => { hc[c[0] + ',' + c[1]] = +k; }));
      const startAt = {}; [0, 13, 26, 39].forEach(k => { startAt[LPATH[k][0] + ',' + LPATH[k][1]] = k; });
      const star = {}; [8, 21, 34, 47].forEach(k => { star[LPATH[k][0] + ',' + LPATH[k][1]] = 1; });
      const cv = { 0: '--lr', 13: '--lg', 26: '--ly', 39: '--lb' };
      let h = '';
      for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) {
        const k = x + ',' + y; let cls = 'lc', col = null;
        if (startAt[k] != null) { cls += ' tk st d' + ({ 0: 0, 13: 1, 26: 2, 39: 3 })[startAt[k]]; col = cv[startAt[k]]; }
        else if (track[k] != null) cls += ' tk' + (star[k] ? ' sf' : '');
        else if (hc[k] != null) { cls += ' hm'; col = cv[hc[k]]; }
        else if (x < 6 && y < 6) { cls += ' yd'; col = cv[0]; } else if (x > 8 && y < 6) { cls += ' yd'; col = cv[13]; } else if (x > 8 && y > 8) { cls += ' yd'; col = cv[26]; } else if (x < 6 && y > 8) { cls += ' yd'; col = cv[39]; }
        else cls += ' ct';
        h += '<div class="' + cls + '"' + (col ? ' style="--c:var(' + col + ')"' : '') + '></div>';
      }
      let nest = ''; Object.keys(LNEST).forEach(k => { const o = LNEST[k]; nest += '<i class="ln" style="--nx:' + o[0] + ';--ny:' + o[1] + ';--c:var(' + cv[k] + ')"></i>'; });
      root.innerHTML = '<div class="lud"><div class="lud-board">' + h + nest + '<i class="lud-hub" aria-hidden="true"></i><div class="lud-toks"></div></div><div class="col-ctl" data-ctl></div></div>';
      root.__toks = {}; root.__c = null; root.__auto = null;
      bind(root, ctx, (e, c) => { const t = e.target.closest('.lt.go'); if (t && c.can) { const yi = t.classList.contains('yard') ? c.S.tk[c.S.t].indexOf(-1) : +t.dataset.i; return c.play({ k: 'tok', i: yi >= 0 ? yi : +t.dataset.i }); } if (e.target.closest('[data-a="roll"]') && c.can) c.play({ k: 'roll' }); });
    },
    paint(root, ctx) {
      const S = ctx.S, box = root.querySelector('.lud-toks'), movable = {}, lud = root.querySelector('.lud'), pid = lpal(), pal = LPAL[pid], fast = reduceMo();
      lud.dataset.lp = pid; lud.style.setProperty('--lr', pal[0]); lud.style.setProperty('--lg', pal[13]); lud.style.setProperty('--ly', pal[26]); lud.style.setProperty('--lb', pal[39]); lud.style.setProperty('--lbg', pal.bg); lud.style.setProperty('--lln', pal.line); lud.style.setProperty('--lhub', pal.hub);
      lud.classList.toggle('dk', !!pal.dark);
      let nMove = 0, only = null;
      if (ctx.can && S.r > 0) E().lud.moves(S).forEach(m => { movable[m.i] = 1; nMove++; only = m; if (S.tk[S.t][m.i] === -1) S.tk[S.t].forEach((q, j) => { if (q === -1) movable[j] = 1; }); });   /* v115: every token in the yard glows when a 6 can bring one out */
      /* 1) where every token should be, and how many share a cell (shared cells get small offset tokens instead of one hiding the other) */
      const want = [], slot = {};
      S.tk.forEach((tk, p) => tk.forEach((q, i) => {
        const st = S.st[p], xy = q === -1 ? LYARD[st][i] : lpos(st, q), key = q === -1 ? 'y' + p + i : xy[0] + ',' + xy[1];
        want.push({ p, i, q, st, xy, key }); slot[key] = (slot[key] || 0) + 1;
      }));
      const seen = {}, moved = S.l && S.l.i != null && S.l.f != null ? S.l : null;
      want.forEach(w => {
        const k = w.p + '_' + w.i; let t = root.__toks[k];
        if (!t) { t = el('div', 'lt', '<i class="lt-b"></i>'); t.dataset.p = w.p; t.dataset.i = w.i; t.classList.add('first'); box.appendChild(t); root.__toks[k] = t; t.__q = w.q; place(t, w.xy); requestAnimationFrame(() => requestAnimationFrame(() => t.classList.remove('first'))); }
        const b = t.firstChild, n = slot[w.key], at = seen[w.key] = (seen[w.key] || 0) + 1;
        /* offsets: 1 token = centred, 2 = side by side, 3-4 = corners */
        const spots = n === 1 ? [[0, 0]] : n === 2 ? [[-24, 0], [24, 0]] : [[-24, -24], [24, -24], [-24, 24], [24, 24]], sp = spots[Math.min(at - 1, spots.length - 1)];
        t.style.setProperty('--ox', sp[0] + '%'); t.style.setProperty('--oy', sp[1] + '%'); t.style.setProperty('--sc', n === 1 ? 1 : n === 2 ? .8 : .66);
        t.style.setProperty('--c', 'var(' + ({ 0: '--lr', 13: '--lg', 26: '--ly', 39: '--lb' })[w.st] + ')');
        const g = w.p < 2 ? G(w.p, '') : ''; if (b.textContent !== g) b.textContent = g;
        t.classList.toggle('go', w.p === S.t && !!movable[w.i]); t.classList.toggle('done', w.q === 56); t.classList.toggle('yard', w.q === -1);
        t.setAttribute('aria-label', 'Token ' + (w.i + 1) + (w.q === -1 ? ', at home base' : w.q === 56 ? ', home' : '')); t.style.zIndex = w.q === 56 ? 1 : w.q === -1 ? 1 : 2;
        if (t.__q === w.q) { if (!t.__hop) place(t, w.xy); return; }
        const prev = t.__q; t.__q = w.q;
        if (t.__hop) { t.__hop.forEach(clearTimeout); t.__hop = null; }
        if (fast) { place(t, w.xy); return; }
        if (moved && moved.s === w.p && moved.i === w.i && prev === moved.f) hop(root, ctx, t, w, prev, moved);
        else if (w.q === -1 && prev >= 0) { t.classList.add('sent'); place(t, w.xy); setTimeout(() => t.classList.remove('sent'), 700); }
        else place(t, w.xy);
      });
      /* 2) controls: the die tumbles when a new roll arrives */
      const l = S.l, ctl = root.querySelector('[data-ctl]'), shown = S.r || (l ? l.r : 0);
      const msg = S.w != null ? '' : S.r > 0 ? (nMove === 1 && ctx.can ? 'Only one move: playing it…' : 'Tap a glowing token to move ' + S.r) : l && l.x ? 'Three sixes: turn lost' : l && l.n ? ctx.names[l.s] + ' rolled ' + l.r + ' · no move' : l && l.cap ? ctx.names[l.s] + ' captured a token!' : l ? ctx.names[l.s] + ' rolled ' + l.r : 'Roll a 6 to bring a token out';
      ctl.innerHTML = DIE(shown) + '<span class="col-say">' + esc(msg) + '</span>' + (S.r > 0 ? '<button type="button" class="col-act" disabled>Roll</button>' : rollBtn(ctx, 'Roll'));
      if (root.__c !== S.c) { const first = root.__c == null; root.__c = S.c; if (!first && l && l.r && !fast) tumble(ctl.querySelector('.col-die'), l.r, ctx); }
      /* 3) a lone legal move plays itself (like most Ludo apps), once per roll */
      if (nMove === 1 && ctx.can && S.w == null && (!window.VNColStyle || !VNColStyle.get || VNColStyle.on('auto1')) && root.__auto !== S.c + ':' + S.t) {
        root.__auto = S.c + ':' + S.t; const mv = { k: 'tok', i: only.i }, tm = setTimeout(() => { const c2 = root.__ctx; if (c2 && c2.can && c2.S === S) c2.play(mv); }, fast ? 80 : 650);
        root.__autoT = tm;
      }
    }
  };
  function place(t, xy) { t.style.setProperty('--x', xy[0]); t.style.setProperty('--y', xy[1]); }
  function hop(root, ctx, t, w, from, mv) {                                        // walk cell by cell; a token coming out of the yard just pops onto its start cell
    const cells = []; if (from === -1) cells.push(lpos(w.st, 0)); else for (let q = from + 1; q <= w.q; q++) cells.push(lpos(w.st, q));
    const step = Math.max(60, Math.min(110, 520 / Math.max(1, cells.length))); t.classList.add('mv'); t.style.setProperty('--tm', step + 'ms'); t.__hop = [];
    cells.forEach((xy, k) => {
      t.__hop.push(setTimeout(() => { place(t, xy); t.classList.remove('hp'); void t.offsetWidth; t.classList.add('hp'); if (ctx.sfx && k % 2 === 0) ctx.sfx('step'); }, k * step));
    });
    t.__hop.push(setTimeout(() => {
      t.__hop = null; t.classList.remove('mv', 'hp'); t.style.removeProperty('--tm'); place(t, w.xy);
      t.classList.add('land'); setTimeout(() => t.classList.remove('land'), 420);
      if (mv.cap) { fx(root, w.xy, 'hit'); if (ctx.sfx) ctx.sfx('hit'); } else if (w.q === 56) { fx(root, w.xy, 'home'); if (ctx.sfx) ctx.sfx('home'); } else if (mv.to === 0 && from === -1 && ctx.sfx) ctx.sfx('out');
    }, cells.length * step + 20));
  }
  function fx(root, xy, kind) {
    const box = root.querySelector('.lud-toks'); if (!box) return; const e = el('i', 'lud-fx ' + kind); e.style.setProperty('--x', xy[0]); e.style.setProperty('--y', xy[1]);
    e.textContent = kind === 'hit' ? '💥' : '⭐'; box.appendChild(e); setTimeout(() => e.remove(), 800);
  }
  function tumble(die, final, ctx) {                                               // flicker through random faces, then settle on the real one
    if (!die) return; let n = 0; const faces = [], keep = die.innerHTML;
    die.classList.add('tumble'); if (ctx && ctx.sfx) ctx.sfx('roll');
    const tick = setInterval(() => {
      n++; if (!die.isConnected) return clearInterval(tick);
      if (n >= 7) { clearInterval(tick); die.innerHTML = keep; die.classList.remove('tumble'); die.classList.add('settle'); setTimeout(() => die.classList.remove('settle'), 400); return; }
      let f; do { f = 1 + Math.floor(Math.random() * 6); } while (f === faces[faces.length - 1]); faces.push(f);
      const P = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }[f]; let h = ''; for (let i = 0; i < 9; i++) h += '<i' + (P.indexOf(i) >= 0 ? ' class="on"' : '') + '></i>'; die.innerHTML = h;
    }, 62);
  }

  /* ---------------------------------------------------------- Drop Four */
  B.c4 = {
    colors: () => ['#ffd60a', '#ff375f'],
    build(root, ctx) {
      let cols = '', cells = '';
      for (let c = 0; c < 7; c++) cols += '<button type="button" class="c4-col" data-c="' + c + '" aria-label="Column ' + (c + 1) + '"></button>';
      for (let r = 5; r >= 0; r--) for (let c = 0; c < 7; c++) cells += '<i class="c4-h" data-c="' + c + '" data-r="' + r + '"></i>';
      root.innerHTML = '<div class="c4"><div class="c4-board"><div class="c4-grid">' + cells + '</div><div class="c4-cols">' + cols + '</div></div></div>';
      bind(root, ctx, (e, c) => { const b = e.target.closest('.c4-col'); if (b && c.can) c.play({ c: +b.dataset.c }); });
    },
    paint(root, ctx) {
      const S = ctx.S, win = {}; (S.wl || []).forEach(w => { win[w[0] + ',' + w[1]] = 1; });
      root.querySelectorAll('.c4-h').forEach(h => {
        const c = +h.dataset.c, r = +h.dataset.r, v = S.g[c][r]; h.className = 'c4-h' + (v != null && v !== '' ? ' p' + v : '') + (win[c + ',' + r] ? ' win' : '') + (S.l && S.l.c === c && S.l.r === r ? ' drop' : ''); h.textContent = v != null && v !== '' ? G(+v, '') : '';
      });
      root.querySelectorAll('.c4-col').forEach(b => { b.disabled = !ctx.can || S.g[+b.dataset.c].length >= 6; });
    }
  };

  /* ---------------------------------------------------------- Tic-Tac-Toe (classic 3x3, v107) */
  B.ttt = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      let h = ''; for (let i = 0; i < 9; i++) h += '<button type="button" class="t-c" data-i="' + i + '" aria-label="Square ' + (i + 1) + '"></button>';
      root.innerHTML = '<div class="ttt"><div class="ttt-board">' + h + '</div></div>';
      bind(root, ctx, (e, c) => { const b = e.target.closest('.t-c'); if (b && c.can && !b.disabled) c.play({ i: +b.dataset.i }); });
    },
    paint(root, ctx) {
      const S = ctx.S, win = {}; (S.wl || []).forEach(i => { win[i] = 1; });
      root.querySelectorAll('.t-c').forEach(b => {
        const i = +b.dataset.i, v = S.b[i];
        b.className = 't-c' + (v === 'X' ? ' x' : v === 'O' ? ' o' : '') + (win[i] ? ' win' : '') + (S.l && S.l.i === i ? ' last' : '') + (v === '.' && ctx.can ? ' ok' : '');
        b.textContent = v === 'X' ? G(0, '✕') : v === 'O' ? G(1, '◯') : '';
        b.disabled = !(v === '.' && ctx.can);
        b.setAttribute('aria-label', 'Square ' + (i + 1) + (v === 'X' ? ', cross' : v === 'O' ? ', circle' : ', empty'));
      });
    }
  };

  /* ---------------------------------------------------------- Ultimate Tic-Tac-Toe */
  B.utt = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      let h = '';
      for (let b = 0; b < 9; b++) { let c = ''; for (let i = 0; i < 9; i++) c += '<button type="button" class="u-c" data-b="' + b + '" data-c="' + i + '"></button>'; h += '<div class="u-b" data-b="' + b + '">' + c + '<span class="u-w"></span></div>'; }
      root.innerHTML = '<div class="utt"><div class="utt-board">' + h + '</div></div>';
      bind(root, ctx, (e, c) => { const b = e.target.closest('.u-c'); if (b && c.can && b.classList.contains('ok')) c.play({ b: +b.dataset.b, c: +b.dataset.c }); });
    },
    paint(root, ctx) {
      const S = ctx.S, ok = {}; if (ctx.can) E().utt.moves(S).forEach(m => { ok[m.b + ',' + m.c] = 1; });
      root.querySelectorAll('.u-b').forEach(bd => {
        const b = +bd.dataset.b, w = S.bw[b]; bd.className = 'u-b' + (w === 'X' ? ' wx' : w === 'O' ? ' wo' : w === 'D' ? ' wd' : '') + (S.w == null && ((S.f === b) || (S.f < 0 && w === '.')) ? ' live' : '');
        bd.querySelector('.u-w').textContent = w === 'X' ? '✕' : w === 'O' ? '◯' : '';
        bd.querySelectorAll('.u-c').forEach(c => { const v = S.b[b][+c.dataset.c]; c.textContent = v === 'X' ? '✕' : v === 'O' ? '◯' : ''; c.className = 'u-c' + (v === 'X' ? ' x' : v === 'O' ? ' o' : '') + (ok[b + ',' + c.dataset.c] ? ' ok' : '') + (S.l && S.l.b === b && S.l.c === +c.dataset.c ? ' last' : ''); });
      });
    }
  };

  /* ---------------------------------------------------------- Gomoku (v107) */
  B.gmk = {
    colors: () => ['#1c1c1e', '#f2f2f7'],
    build(root, ctx) {
      let h = ''; for (let i = 0; i < 121; i++) h += '<button type="button" class="gm-c" data-i="' + i + '" aria-label="Point ' + (((i / 11) | 0) + 1) + ',' + ((i % 11) + 1) + '"></button>';
      root.innerHTML = '<div class="gmk"><div class="gm-board">' + h + '</div></div>';
      bind(root, ctx, (e, c) => { const b = e.target.closest('.gm-c'); if (b && c.can && !b.disabled) c.play({ i: +b.dataset.i }); });
    },
    paint(root, ctx) {
      const S = ctx.S, win = {}; (S.wl || []).forEach(i => { win[i] = 1; });
      root.querySelectorAll('.gm-c').forEach(b => {
        const i = +b.dataset.i, v = S.b[i];
        b.className = 'gm-c' + (v === 'X' ? ' x' : v === 'O' ? ' o' : '') + (win[i] ? ' win' : '') + (S.l && S.l.i === i ? ' last' : '') + (v === '.' && ctx.can ? ' ok' : '');
        b.textContent = v === 'X' ? G(0, '') : v === 'O' ? G(1, '') : ''; b.disabled = !(v === '.' && ctx.can);
      });
    }
  };

  /* ---------------------------------------------------------- Mancala (v107) */
  B.mnc = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      root.innerHTML = '<div class="mnc"><div class="mn-board" data-b></div></div>';
      bind(root, ctx, (e, c) => { const b = e.target.closest('.mn-p'); if (b && c.can && !b.disabled) c.play({ i: +b.dataset.k }); });
    },
    paint(root, ctx) {
      const S = ctx.S, v = ctx.my === 1 ? 1 : 0, o = 1 - v, last = S.l ? S.l.e : -1;
      const seeds = n => { let d = ''; for (let k = 0; k < Math.min(n, 12); k++) d += '<i style="--a:' + ((k * 137) % 360) + 'deg;--r:' + (12 + (k % 3) * 8) + '%"></i>'; return d; };
      const pit = (idx, mine) => '<button type="button" class="mn-p ' + (mine ? 'mine' : 'theirs') + (idx === last ? ' last' : '') + '" data-k="' + (idx - v * 7) + '"' + (mine && ctx.can && S.p[idx] > 0 ? '' : ' disabled') + ' aria-label="Pit with ' + S.p[idx] + ' seeds"><span class="mn-s">' + seeds(S.p[idx]) + '</span><b>' + S.p[idx] + '</b></button>';
      const store = (idx, mine) => '<div class="mn-st ' + (mine ? 'mine' : 'theirs') + (idx === last ? ' last' : '') + '" aria-label="Store with ' + S.p[idx] + ' seeds"><span class="mn-s">' + seeds(S.p[idx]) + '</span><b>' + S.p[idx] + '</b></div>';
      /* vertical board (big pits): my pits run up the right side, my store is at the top, their pits come down the left, their store is at the bottom */
      let h = store(v * 7 + 6, true);
      for (let r = 0; r < 6; r++) h += pit(o * 7 + r, false) + pit(v * 7 + 5 - r, true);
      h += store(o * 7 + 6, false);
      root.querySelector('[data-b]').innerHTML = h;
    }
  };

  /* ---------------------------------------------------------- Dots and Boxes (v107) */
  B.dbl = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      let h = '';
      for (let R = 0; R < 9; R++) for (let C = 0; C < 9; C++) {
        if (R % 2 === 0 && C % 2 === 0) h += '<i class="db-d"></i>';
        else if (R % 2 === 0) h += '<button type="button" class="db-e h" data-k="h" data-i="' + ((R / 2) * 4 + (C - 1) / 2) + '" aria-label="Horizontal line"></button>';
        else if (C % 2 === 0) h += '<button type="button" class="db-e v" data-k="v" data-i="' + (((R - 1) / 2) * 5 + C / 2) + '" aria-label="Vertical line"></button>';
        else h += '<span class="db-b" data-b="' + (((R - 1) / 2) * 4 + (C - 1) / 2) + '"></span>';
      }
      root.innerHTML = '<div class="dbl"><div class="db-board">' + h + '</div><div class="col-ctl" data-ctl></div></div>';
      bind(root, ctx, (e, c) => { const b = e.target.closest('.db-e'); if (b && c.can && !b.disabled) c.play({ k: b.dataset.k, i: +b.dataset.i }); });
    },
    paint(root, ctx) {
      const S = ctx.S, lastKey = S.l ? S.l.k + S.l.i : '';
      root.querySelectorAll('.db-e').forEach(b => {
        const used = S[b.dataset.k][+b.dataset.i] === '1';
        b.className = 'db-e ' + b.dataset.k + (used ? ' on' : '') + (used && lastKey === b.dataset.k + b.dataset.i ? ' last' : '');
        b.disabled = used || !ctx.can;
      });
      root.querySelectorAll('.db-b').forEach(b => { const o = S.bx[+b.dataset.b]; b.className = 'db-b' + (o === '0' ? ' p0' : o === '1' ? ' p1' : ''); b.textContent = o === '0' ? (ctx.names[0] || 'A').charAt(0).toUpperCase() : o === '1' ? (ctx.names[1] || 'B').charAt(0).toUpperCase() : ''; });
      root.querySelector('[data-ctl]').innerHTML = '<span class="col-score" style="color:' + SEATC[0] + '">' + esc(ctx.names[0]) + ' ' + S.sc[0] + '</span><span class="col-say">' + (S.l && S.l.g ? esc(ctx.names[S.l.s]) + ' closed ' + S.l.g + (S.l.g > 1 ? ' boxes · goes again' : ' box · goes again') : 'Close a box to go again') + '</span><span class="col-score" style="color:' + SEATC[1] + '">' + S.sc[1] + ' ' + esc(ctx.names[1]) + '</span>';
    }
  };

  /* ---------------------------------------------------------- Checkers */
  B.chk = {
    colors: () => ['#ff375f', '#2c2c2e'],
    build(root, ctx) {
      root.innerHTML = '<div class="chk"><div class="sq-board"></div></div>';
      bind(root, ctx, (e, c) => {
        const q = e.target.closest('.sq'); if (!q || !c.can) return; const i = +q.dataset.i, ms = E().chk.moves(c.S), ui = c.ui;
        const to = ui.sel != null ? ms.filter(m => m.p[0] === ui.sel && m.p[m.p.length - 1] === i) : [];
        if (to.length) { ui.sel = null; return c.play(to[0]); }
        ui.sel = ms.some(m => m.p[0] === i) ? i : null; c.repaint();
      });
    },
    paint(root, ctx) {
      const S = ctx.S, bd = root.querySelector('.sq-board'), ms = ctx.can ? E().chk.moves(S) : [], from = {}, dest = {};
      ms.forEach(m => { from[m.p[0]] = 1; if (ctx.ui.sel === m.p[0]) dest[m.p[m.p.length - 1]] = 1; });
      if (ctx.ui.sel != null && !from[ctx.ui.sel]) ctx.ui.sel = null;
      let h = ''; const last = S.l ? S.l.p : [];
      for (let k = 0; k < 64; k++) {
        const i = ctx.flip ? 63 - k : k, r = i >> 3, c = i & 7, ch = S.b[i], dark = (r + c) % 2 === 1;
        h += '<div class="sq ' + (dark ? 'd' : 'l') + (dest[i] ? ' tgt' : '') + (ctx.ui.sel === i ? ' sel' : '') + (last.indexOf(i) >= 0 ? ' last' : '') + (from[i] && ctx.ui.sel == null ? ' can' : '') + '" data-i="' + i + '">' + (ch !== '.' ? '<b class="pc ' + (ch.toLowerCase() === 'r' ? 'cr' : 'cb') + (ch === 'R' || ch === 'B' ? ' king' : '') + '">' + G(ch.toLowerCase() === 'r' ? 0 : 1, '') + '</b>' : '') + '</div>';
      }
      bd.innerHTML = h;
    }
  };

  /* ---------------------------------------------------------- Reversi */
  B.rev = {
    colors: () => ['#1c1c1e', '#f2f2f7'],
    build(root, ctx) {
      root.innerHTML = '<div class="rev"><div class="sq-board rv"></div><div class="col-ctl" data-ctl></div></div>';
      bind(root, ctx, (e, c) => { const q = e.target.closest('.sq.tgt'); if (q && c.can) c.play({ i: +q.dataset.i }); });
    },
    paint(root, ctx) {
      const S = ctx.S, ok = {}; if (ctx.can) E().rev.moves(S).forEach(m => { ok[m.i] = 1; });
      let h = '', b = 0, w = 0; const fl = S.l ? S.l.f || [] : [];
      for (let i = 0; i < 64; i++) { const ch = S.b[i]; if (ch === 'B') b++; else if (ch === 'W') w++;
        h += '<div class="sq g' + (ok[i] ? ' tgt' : '') + (S.l && S.l.i === i ? ' last' : '') + '" data-i="' + i + '">' + (ch !== '.' ? '<b class="rd ' + (ch === 'B' ? 'bk' : 'wh') + (fl.indexOf(i) >= 0 ? ' flip' : '') + '">' + G(ch === 'B' ? 0 : 1, '') + '</b>' : '') + '</div>'; }
      root.querySelector('.sq-board').innerHTML = h;
      root.querySelector('[data-ctl]').innerHTML = '<span class="col-score"><b class="rd bk"></b>' + b + '</span><span class="col-say">' + (S.l && S.l.ps ? esc(ctx.names[1 - S.t] || 'Other side') + ' had to pass' : '') + '</span><span class="col-score">' + w + '<b class="rd wh"></b></span>';
    }
  };

  /* ---------------------------------------------------------- Chess */
  const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  B.chs = {
    colors: () => ['#f2f2f7', '#1c1c1e'],
    build(root, ctx) {
      root.innerHTML = '<div class="chs"><div class="sq-board"></div><div class="chs-promo" hidden></div></div>';
      bind(root, ctx, (e, c) => {
        const pr = e.target.closest('[data-p]'); if (pr && c.ui.promo) { const m = c.ui.promo; c.ui.promo = null; c.ui.sel = null; return c.play({ f: m.f, t: m.t, p: pr.dataset.p }); }
        const q = e.target.closest('.sq'); if (!q || !c.can) return; const i = +q.dataset.i, ms = E().chs.moves(c.S), ui = c.ui;
        const to = ui.sel != null ? ms.filter(m => m.f === ui.sel && m.t === i) : [];
        if (to.length) { if (to.length > 1) { ui.promo = { f: ui.sel, t: i }; return c.repaint(); } ui.sel = null; return c.play(to[0]); }
        ui.promo = null; ui.sel = ms.some(m => m.f === i) ? i : null; c.repaint();
      });
    },
    paint(root, ctx) {
      const S = ctx.S, ms = ctx.can ? E().chs.moves(S) : [], from = {}, dest = {};
      ms.forEach(m => { from[m.f] = 1; if (ctx.ui.sel === m.f) dest[m.t] = 1; });
      if (ctx.ui.sel != null && !from[ctx.ui.sel]) ctx.ui.sel = null;
      const kingSq = S.ck ? S.b.indexOf(S.t === 0 ? 'K' : 'k') : -1; let h = '';
      for (let k = 0; k < 64; k++) {
        const i = ctx.flip ? 63 - k : k, r = i >> 3, c = i & 7, ch = S.b[i];
        h += '<div class="sq ' + ((r + c) % 2 ? 'd' : 'l') + (dest[i] ? (ch !== '.' ? ' cap' : ' tgt') : '') + (ctx.ui.sel === i ? ' sel' : '') + (S.l && (S.l.f === i || S.l.t === i) ? ' last' : '') + (kingSq === i ? ' chk' : '') + '" data-i="' + i + '">' +
          (ch !== '.' ? '<span class="cp ' + (ch === ch.toUpperCase() ? 'w' : 'b') + '">' + GLYPH[ch.toLowerCase()] + '</span>' : '') + '</div>';
      }
      root.querySelector('.sq-board').innerHTML = h;
      const pb = root.querySelector('.chs-promo'); pb.hidden = !ctx.ui.promo;
      if (ctx.ui.promo) { const w = S.t === 0; pb.innerHTML = ['q', 'r', 'b', 'n'].map(p => '<button type="button" data-p="' + p + '" class="cp ' + (w ? 'w' : 'b') + '" aria-label="Promote">' + GLYPH[p] + '</button>').join(''); }
    }
  };

  /* ---------------------------------------------------------- Flip Duel */
  const SYM = ['🦊', '🐙', '🍀', '🚀', '🎈', '🍉', '🐳', '⭐'];
  B.flp = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      let h = ''; for (let i = 0; i < 16; i++) h += '<button type="button" class="fc" data-c="' + i + '"><span class="fc-in"><i class="fc-b"></i><i class="fc-f"></i></span></button>';
      root.innerHTML = '<div class="flp"><div class="flp-grid">' + h + '</div></div>';
      bind(root, ctx, (e, c) => { const b = e.target.closest('.fc'); if (b && c.can && !b.disabled) c.play({ c: +b.dataset.c }); });
    },
    paint(root, ctx) {
      const S = ctx.S;
      root.querySelectorAll('.fc').forEach(b => {
        const i = +b.dataset.c, up = S.u.indexOf(i) >= 0, done = S.m[i] >= 0; b.classList.toggle('up', up || done); b.classList.toggle('done', done);
        b.style.setProperty('--c', done ? SEATC[S.m[i]] : 'transparent'); b.querySelector('.fc-f').textContent = (up || done) ? SYM[+S.d[i]] : '';
        b.disabled = !ctx.can || done || (up && S.u.length === 1);
      });
    }
  };

  /* ---------------------------------------------------------- Dice Duel */
  B.ddu = {
    colors: () => SEATC,
    build(root, ctx) {
      root.innerHTML = '<div class="ddu"><div class="ddu-sc" data-sc></div><div class="ddu-mid" data-mid></div></div>';
      bind(root, ctx, (e, c) => { const a = e.target.closest('[data-a]'); if (a && c.can) c.play({ k: a.dataset.a }); });
    },
    paint(root, ctx) {
      const S = ctx.S;
      root.querySelector('[data-sc]').innerHTML = S.sc.map((v, i) => '<div class="ddu-p' + (i === S.t && S.w == null ? ' on' : '') + '" style="--c:' + SEATC[i] + '"><b>' + esc(ctx.names[i]) + '</b><span class="ddu-bar"><i style="width:' + Math.min(100, v * 2) + '%"></i></span><em>' + v + ' / 50</em></div>').join('');
      const l = S.l;
      root.querySelector('[data-mid]').innerHTML = (l && l.k === 'roll' ? DIE(l.r) : DIE(0)) + '<div class="ddu-tu"><small>This turn</small><b>' + S.tu + '</b></div><span class="col-say">' + esc(l ? (l.k === 'hold' ? ctx.names[l.s] + ' banked ' + l.v : l.r === 1 ? ctx.names[l.s] + ' rolled a 1 and lost the turn' : ctx.names[l.s] + ' rolled ' + l.r) : 'Roll to build your turn total. A 1 loses it.') + '</span>' +
        '<div class="col-btns"><button type="button" class="col-act" data-a="roll"' + (ctx.can ? '' : ' disabled') + '>Roll</button><button type="button" class="col-act alt" data-a="hold"' + (ctx.can && S.tu > 0 ? '' : ' disabled') + '>Bank ' + S.tu + '</button></div>';
    }
  };

  /* ---------------------------------------------------------- Stick Duel */
  B.stk = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      root.innerHTML = '<div class="stk"><div class="stk-pile" data-pile></div><div class="col-say" data-say></div><div class="col-btns" data-btns></div></div>';
      bind(root, ctx, (e, c) => { const a = e.target.closest('[data-n]'); if (a && c.can && !a.disabled) c.play({ n: +a.dataset.n }); });
    },
    paint(root, ctx) {
      const S = ctx.S; let h = ''; for (let i = 0; i < 21; i++) h += '<i class="' + (i < S.p ? '' : 'gone') + '"></i>';
      root.querySelector('[data-pile]').innerHTML = h;
      root.querySelector('[data-say]').textContent = S.l ? ctx.names[S.l.s] + ' took ' + S.l.n + ' · ' + S.p + ' left' : '21 sticks. Take 1 to 3. Whoever takes the last one loses.';
      root.querySelector('[data-btns]').innerHTML = [1, 2, 3].map(n => '<button type="button" class="col-act" data-n="' + n + '"' + (ctx.can && n <= S.p ? '' : ' disabled') + '>Take ' + n + '</button>').join('');
    }
  };

  /* ---------------------------------------------------------- v120: Nim Heaps (tap a stone: it and every stone to its right are selected, then confirm) */
  B.nim = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      root.innerHTML = '<div class="nim"><div class="nim-heaps" data-heaps></div><div class="col-say" data-say></div><div class="col-btns" data-btns></div></div>';
      bind(root, ctx, (e, c) => {
        const st = e.target.closest('[data-j]'), go = e.target.closest('[data-take]');
        if (st && c.can) { const h = +st.dataset.h, j = +st.dataset.j; c.ui.sel = c.ui.sel && c.ui.sel.h === h && c.ui.sel.j === j ? null : { h, j }; B.nim.paint(root, c); }
        else if (go && c.can && c.ui.sel) { const S = c.S, sel = c.ui.sel, n = S.h[sel.h] - sel.j; c.ui.sel = null; if (n >= 1) c.play({ h: sel.h, n }); }
      });
    },
    paint(root, ctx) {
      const S = ctx.S, sel = ctx.can ? ctx.ui.sel : null; if (!ctx.can) ctx.ui.sel = null;
      const max = Math.max(...S.h, 1);
      root.querySelector('[data-heaps]').innerHTML = S.h.map((c, i) => {
        let row = ''; for (let j = 0; j < c; j++) row += '<button type="button" class="nim-s' + (sel && sel.h === i && j >= sel.j ? ' pick' : '') + '" data-h="' + i + '" data-j="' + j + '" aria-label="Heap ' + (i + 1) + ', stone ' + (j + 1) + '"' + (ctx.can ? '' : ' disabled') + '></button>';
        return '<div class="nim-row"><small>' + c + '</small><div class="nim-line" style="--m:' + max + '">' + row + '</div></div>';
      }).join('');
      root.querySelector('[data-say]').textContent = S.w != null ? '' : S.l ? (ctx.names[S.l.s] || 'Player') + ' took ' + S.l.n + ' from heap ' + (S.l.h + 1) + '.' : 'Take any number of stones from ONE heap. Whoever takes the last stone wins.';
      const n = sel ? S.h[sel.h] - sel.j : 0;
      root.querySelector('[data-btns]').innerHTML = '<button type="button" class="col-act" data-take="1"' + (ctx.can && sel ? '' : ' disabled') + '>' + (n ? 'Take ' + n : 'Pick stones') + '</button>';
    }
  };

  /* ---------------------------------------------------------- v120: Lights Out Duel */
  B.lit = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      let h = ''; for (let i = 0; i < 25; i++) h += '<button type="button" class="lit-c" data-c="' + i + '"></button>';
      root.innerHTML = '<div class="lit"><div class="lit-board">' + h + '</div><div class="col-say" data-say></div></div>';
      bind(root, ctx, (e, c) => { const b = e.target.closest('.lit-c'); if (b && c.can && !b.disabled) c.play({ c: +b.dataset.c }); });
    },
    paint(root, ctx) {
      const S = ctx.S; let on = 0;
      root.querySelectorAll('.lit-c').forEach(b => { const i = +b.dataset.c, v = S.g[i]; on += v; b.className = 'lit-c' + (v ? ' on' : '') + (S.l && S.l.c === i ? ' last' : ''); b.disabled = !ctx.can; b.setAttribute('aria-label', 'Light ' + (i + 1) + (v ? ', on' : ', off')); });
      root.querySelector('[data-say]').textContent = S.w != null ? '' : on + ' light' + (on === 1 ? '' : 's') + ' on · move ' + (S.m + 1) + ' of ' + E().lit.maxMoves + '. A tap flips that light and its four neighbours. Switch the last one off to win.';
    }
  };

  /* ---------------------------------------------------------- v120: Flood Duel */
  const FLC = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#9b5de5', '#f78c6b'];
  B.fld = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      let h = ''; for (let i = 0; i < 64; i++) h += '<i class="fl-c" data-i="' + i + '"></i>';
      root.innerHTML = '<div class="fld"><div class="fld-sc" data-sc></div><div class="fld-board">' + h + '</div><div class="fld-pal" data-pal></div><div class="col-say" data-say></div></div>';
      bind(root, ctx, (e, c) => { const b = e.target.closest('[data-k]'); if (b && c.can && !b.disabled) c.play({ k: +b.dataset.k }); const p = e.target.closest('[data-pass]'); if (p && c.can) c.play({ p: 1 }); });
    },
    paint(root, ctx) {
      const S = ctx.S, cnt = [0, 0]; S.o.forEach(v => { if (v >= 0) cnt[v]++; });
      root.querySelectorAll('.fl-c').forEach(el => { const i = +el.dataset.i, o = S.o[i]; el.style.background = FLC[S.g[i]]; el.className = 'fl-c' + (o === 0 ? ' s0' : o === 1 ? ' s1' : ''); });
      root.querySelector('[data-sc]').innerHTML = [0, 1].map(i => '<div class="ddu-p' + (i === S.t && S.w == null ? ' on' : '') + '" style="--c:' + SEATC[i] + '"><b>' + esc(ctx.names[i] || 'Player') + '</b><span class="ddu-bar"><i style="width:' + (cnt[i] / 64 * 100) + '%"></i></span><em>' + cnt[i] + ' / 64</em></div>').join('');
      const legal = ctx.can ? E().fld.moves(S) : [], pass = legal.length === 1 && legal[0].p;
      root.querySelector('[data-pal]').innerHTML = pass ? '<button type="button" class="col-act" data-pass="1">No colour fits · pass</button>' : FLC.map((c, k) => '<button type="button" class="fl-p" data-k="' + k + '" style="background:' + c + '"' + (legal.some(m => m.k === k) ? '' : ' disabled') + ' aria-label="Colour ' + (k + 1) + '"></button>').join('');
      root.querySelector('[data-say]').textContent = S.w != null ? '' : S.l ? (S.l.p ? (ctx.names[S.l.s] || 'Player') + ' passed.' : (ctx.names[S.l.s] || 'Player') + ' took ' + S.l.gain + ' cell' + (S.l.gain === 1 ? '' : 's') + '.') : 'Pick a colour to swallow every touching cell of that colour. Most cells wins.';
    }
  };

  /* ---------------------------------------------------------- Rock Paper Scissors (hidden picks, see the engine) */
  const HAND = ['✊', '✋', '✌️', '🦎', '🖖'], HNAME = ['Rock', 'Paper', 'Scissors', 'Lizard', 'Spock'];
  const VERB = { '0,2': 'crushes', '0,3': 'crushes', '1,0': 'covers', '1,4': 'disproves', '2,1': 'cuts', '2,3': 'decapitates', '3,1': 'eats', '3,4': 'poisons', '4,0': 'vaporizes', '4,2': 'smashes' };
  const secKey = S => 'vn_col_secret_' + S.sd + '_' + S.r;
  const secGet = S => { try { return JSON.parse(localStorage.getItem(secKey(S)) || 'null'); } catch (_) { return null; } };
  const secSet = (S, v) => { try { localStorage.setItem(secKey(S), JSON.stringify(v)); } catch (_) {} };
  const secDrop = S => { try { localStorage.removeItem(secKey(S)); } catch (_) {} };
  const nonce = () => { const a = new Uint32Array(2); try { crypto.getRandomValues(a); } catch (_) { a[0] = Math.random() * 4294967296; a[1] = Math.random() * 4294967296; } return a[0].toString(36) + a[1].toString(36); };
  B.rps = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      root.innerHTML = '<div class="rps"><div class="rps-top"><span class="rps-round" data-round></span><span class="rps-sc" data-sc></span></div>' +
        '<div class="rps-arena" data-arena><div class="rps-hand" data-h="L"><b></b><i></i></div><div class="rps-vs">VS</div><div class="rps-hand" data-h="R"><b></b><i></i></div></div>' +
        '<div class="col-say rps-say" data-say></div><div class="rps-pick" data-pick></div></div>';
      bind(root, ctx, (e, c) => {
        const b = e.target.closest('.rps-btn'); if (!b || !c.can || b.disabled) return; const S = c.S, x = +b.dataset.x;
        b.classList.add('chosen');
        if (S.ph === 0 && S.f === c.my) { const nn = nonce(); secSet(S, { x, nn }); c.play({ k: 'c', h: window.VNColEngines.rpsHash(x, nn) }); }
        else if (S.ph === 1 && S.f !== c.my) c.play({ k: 'p', x });
      });
    },
    paint(root, ctx) {
      const S = ctx.S, ui = ctx.ui, K = S.o.v === 'ls' ? 5 : 3, my = ctx.my, L = my >= 0 ? my : 0, R = 1 - L, need = (S.o.best + 1) / 2;
      /* the result of the round that just finished stays on screen (shake, reveal, line) even when a bot has already started the next round */
      const last = S.hist.length ? S.hist[S.hist.length - 1] : null, rkey = last ? last.r + ':' + S.hist.length : null;
      const hands = { L: root.querySelector('[data-h="L"]'), R: root.querySelector('[data-h="R"]') }, arena = root.querySelector('[data-arena]');
      if (!ui.init) { ui.init = 1; ui.seen = rkey; ui.shown = rkey; ui.hold = 0; }                       // a match opened mid-way never replays old rounds
      else if (rkey && ui.seen !== rkey) {
        ui.seen = rkey; ui.shake = true; ui.hold = Date.now() + 3400; const fx = window.VNColStyle && VNColStyle.on('fx') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
        setTimeout(() => { ui.shake = false; ui.shown = rkey; ctx.repaint(); }, fx ? 760 : 60); setTimeout(() => ctx.repaint(), 3500);
      }
      const active = !!rkey && (S.w != null || Date.now() < ui.hold || ui.shake), res = active ? { r: last.r, a: last.a, w: last.w, forfeit: !!last.f } : null;
      const shaking = !!res && !!ui.shake, showRes = !!res && !shaking && ui.shown === rkey;
      const setH = (side, seat, glyph, cls, tag) => { const h = hands[side]; h.className = 'rps-hand ' + (side === 'L' ? 'l' : 'r') + (cls ? ' ' + cls : ''); h.firstChild.textContent = glyph; h.lastChild.textContent = tag || ''; h.style.setProperty('--c', ['#0a84ff', '#ff375f'][seat]); };
      const nm = s => (ctx.names[s] || 'Player');
      let say = '';
      if (shaking) { setH('L', L, '✊', 'shake', nm(L)); setH('R', R, '✊', 'shake', nm(R)); say = '…'; }
      else if (showRes) {
        const a = res.a, lw = res.w === L, rw = res.w === R;
        setH('L', L, a[L] >= 0 && a[L] != null ? HAND[a[L]] : '💤', lw ? 'won' : rw ? 'lost' : 'tie', nm(L)); setH('R', R, a[R] >= 0 && a[R] != null ? HAND[a[R]] : '💤', rw ? 'won' : lw ? 'lost' : 'tie', nm(R));
        if (res.forfeit) say = '🕵️ The reveal did not match, so ' + nm(res.w) + ' takes the round';
        else if (res.w === -1) say = '🤝 Both chose ' + HNAME[a[0]].toLowerCase() + '. Go again!';
        else { const wn = a[res.w], ln = a[1 - res.w]; say = HAND[wn] + ' ' + HNAME[wn] + ' ' + (VERB[wn + ',' + ln] || 'beats') + ' ' + HNAME[ln].toLowerCase() + '! ' + (res.w === my ? '🎉 Point to you' : '😅 Point to ' + nm(res.w)); }
      } else {
        const sec = S.ph !== 0 && S.f === my ? secGet(S) : null, mine = {};
        const lock = (seat) => (S.ph === 1 && seat === S.f) || (S.ph === 2);
        [['L', L], ['R', R]].forEach(([side, seat]) => {
          let g = '❔', cls = 'idle';
          if (seat === my && S.ph >= 1 && S.f === my && sec) { g = HAND[sec.x]; cls = 'locked'; }
          else if (seat === my && S.ph === 2 && S.f !== my && S.p != null) { g = HAND[S.p]; cls = 'locked'; }
          else if (lock(seat)) { g = '🔒'; cls = 'locked'; }
          setH(side, seat, g, cls + (S.t === seat && S.w == null ? ' turn' : ''), nm(seat));
        });
        if (S.w != null) say = '';
        else if (my < 0) say = S.ph === 0 ? nm(S.f) + ' is choosing…' : S.ph === 1 ? nm(1 - S.f) + ' is choosing…' : nm(S.f) + ' is about to reveal…';
        else if (S.ph === 0) say = S.f === my ? 'Pick your move. It stays secret until both are in 🤫' : nm(S.f) + ' is choosing…';
        else if (S.ph === 1) say = S.f !== my ? nm(S.f) + ' locked in 🔒 Your turn!' : 'Locked in 🔒 waiting for ' + nm(1 - S.f) + '…';
        else say = S.f === my ? 'Both are in! Revealing…' : 'Locked in 🔒 waiting for ' + nm(S.f) + ' to reveal…';
      }
      arena.classList.toggle('over', S.w != null);
      root.querySelector('[data-round]').textContent = S.w != null ? 'Final' : 'Round ' + S.r + ' · first to ' + need;
      const pips = seat => { let h = ''; for (let i = 0; i < need; i++) h += '<i class="' + (i < S.sc[seat] ? 'on' : '') + '" style="--c:' + ['#0a84ff', '#ff375f'][seat] + '"></i>'; return '<span class="rps-pips"><em>' + esc(nm(seat)) + '</em>' + h + '</span>'; };
      root.querySelector('[data-sc]').innerHTML = pips(L) + pips(R);
      root.querySelector('[data-say]').textContent = say;
      /* the pick row: only when a pick is mine to make */
      const mine = S.w == null && my >= 0 && ((S.ph === 0 && S.f === my) || (S.ph === 1 && S.f !== my)), pick = root.querySelector('[data-pick]');
      const sig = (mine ? 'm' : 'x') + K + S.r + S.ph;
      if (pick.dataset.sig !== sig) {
        pick.dataset.sig = sig; let h = ''; if (mine) for (let x = 0; x < K; x++) h += '<button type="button" class="rps-btn" data-x="' + x + '" aria-label="' + HNAME[x] + '"><b>' + HAND[x] + '</b><span>' + HNAME[x] + '</span></button>';
        pick.innerHTML = h;
      }
      pick.classList.toggle('on', mine);
      pick.querySelectorAll('.rps-btn').forEach(b => { b.disabled = !ctx.can; });
      /* the first seat reveals by itself once the second seat has picked (the secret is kept on this phone for exactly that) */
      if (S.w == null && S.ph === 2 && S.f === my && ctx.can && ui.rev !== S.r + ':' + S.sd) {
        ui.rev = S.r + ':' + S.sd; const sec = secGet(S);
        setTimeout(() => { ctx.play({ k: 'r', x: sec ? sec.x : -1, s: sec ? sec.nn : '0' }); }, 700);
      }
    }
  };

  /* ---------------------------------------------------------- Hex (7x7), v111: pie rule button */
  B.hex = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      let h = ''; for (let r = 0; r < 7; r++) { h += '<div class="hx-row" style="--r:' + r + '">'; for (let c = 0; c < 7; c++) h += '<button type="button" class="hx-c' + (r === 0 || r === 6 ? ' e0' : '') + (c === 0 || c === 6 ? ' e1' : '') + '" data-i="' + (r * 7 + c) + '" aria-label="Hex ' + (r + 1) + ',' + (c + 1) + '"></button>'; h += '</div>'; }
      root.innerHTML = '<div class="hex"><div class="hx-board">' + h + '</div><div class="col-say" data-say></div><div class="hx-pie" data-pie hidden></div></div>';
      bind(root, ctx, (e, c) => {
        if (e.target.closest('[data-a="swap"]') && c.can) return c.play({ k: 'swap' });
        const b = e.target.closest('.hx-c'); if (b && c.can && !b.disabled) c.play({ i: +b.dataset.i });
      });
    },
    paint(root, ctx) {
      const S = ctx.S, win = {}; (S.wl || []).forEach(i => { win[i] = 1; });
      const swapNow = ctx.can && E().hex.moves(S).some(m => m.k === 'swap');
      root.querySelectorAll('.hx-c').forEach(b => {
        const i = +b.dataset.i, v = S.b[i], seat = v === 'A' ? 0 : v === 'B' ? 1 : -1;
        b.className = 'hx-c' + (b.classList.contains('e0') ? ' e0' : '') + (b.classList.contains('e1') ? ' e1' : '') + (seat === 0 ? ' s0' : seat === 1 ? ' s1' : '') + (win[i] ? ' win' : '') + (S.l && S.l.i === i ? ' last' : '') + (S.l && S.l.sw && S.l.i === i ? ' swp' : '') + (v === '.' && ctx.can ? ' ok' : '') + (swapNow && v === 'A' ? ' pie' : '');
        b.textContent = seat >= 0 ? G(seat, '') : ''; b.disabled = !(v === '.' && ctx.can);
      });
      const pie = root.querySelector('[data-pie]');
      pie.hidden = !(S.w == null && (swapNow || (S.pie === 1 && S.sw)));
      pie.innerHTML = swapNow ? '<span>Pie rule: swap sides, or answer with your own move.</span><button type="button" class="col-act" data-a="swap">Swap sides</button>' : S.sw ? '<span>Sides were swapped: ' + esc(ctx.names[1] || '') + ' took the opening stone.</span>' : '';
      root.querySelector('[data-say]').textContent = S.w != null ? '' : (ctx.names[0] || '') + ' joins top to bottom, ' + (ctx.names[1] || '') + ' joins left to right' + (S.pie === 1 && !S.sw && S.b.every(v => v === '.') ? ' · pie rule on' : '');
    }
  };

  /* ---------------------------------------------------------- Three Men's Morris, v111
     Each point is a button holding a separate piece (.tm-p). Move effects animate the piece, never the button, so a piece can no longer
     jump away from its point (the old centring transform was replaced by every effect keyframe). Slides glide from the old point. */
  B.tmm = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      let h = ''; for (let i = 0; i < 9; i++) h += '<button type="button" class="tm-c" data-i="' + i + '" aria-label="Point ' + (i + 1) + '"><span class="tm-p"></span></button>';
      root.innerHTML = '<div class="tmm"><div class="tm-board"><svg class="tm-lines" viewBox="0 0 100 100" aria-hidden="true"><path d="M16.7 16.7H83.3V83.3H16.7ZM50 16.7V83.3M16.7 50H83.3M16.7 16.7L83.3 83.3M83.3 16.7L16.7 83.3"/></svg>' + h + '</div><div class="col-say" data-say></div><div class="tm-count" data-count></div></div>';
      root.__sig = null;
      bind(root, ctx, (e, c) => {
        const q = e.target.closest('.tm-c'); if (!q || !c.can) return; const i = +q.dataset.i, S = c.S, ui = c.ui, ch = S.t === 0 ? 'X' : 'O';
        if (S.pl[S.t] < 3) { if (S.b[i] === '.') c.play({ a: i }); return; }
        if (ui.sel != null && S.b[i] === '.') { const mv = { f: ui.sel, t: i }, ok = E().tmm.moves(S).some(m => m.f === mv.f && m.t === mv.t); ui.sel = null; if (ok) return c.play(mv); return c.repaint(); }
        ui.sel = S.b[i] === ch ? (ui.sel === i ? null : i) : null; c.repaint();
      });
    },
    paint(root, ctx) {
      const S = ctx.S, ui = ctx.ui, win = {}; (S.wl || []).forEach(i => { win[i] = 1; });
      const placing = S.pl[S.t] < 3, ms = ctx.can && !placing ? E().tmm.moves(S) : [], from = {}, dest = {};
      ms.forEach(m => { from[m.f] = 1; if (ui.sel === m.f) dest[m.t] = 1; }); if (ui.sel != null && !from[ui.sel]) ui.sel = null;
      const btn = root.querySelectorAll('.tm-c'), sig = S.ply + ':' + JSON.stringify(S.l), fresh = root.__sig !== sig && root.__sig !== null; root.__sig = sig;
      btn.forEach(b => {
        const i = +b.dataset.i, v = S.b[i], seat = v === 'X' ? 0 : v === 'O' ? 1 : -1, last = S.l && (S.l.a === i || S.l.t === i);
        b.className = 'tm-c' + (seat === 0 ? ' s0' : seat === 1 ? ' s1' : '') + (win[i] ? ' win' : '') + (last ? ' last' : '') + (S.l && S.l.f === i ? ' was' : '') + (ui.sel === i ? ' sel' : '') + (dest[i] ? ' tgt' : '') + (placing && ctx.can && v === '.' ? ' ok' : '') + (from[i] && ui.sel == null ? ' can' : '');
        const p = b.firstChild, g = seat >= 0 ? G(seat, '') : ''; if (p.textContent !== g) p.textContent = g;
        b.disabled = !ctx.can || (v !== '.' && !from[i] && !placing);
        b.setAttribute('aria-label', 'Point ' + (i + 1) + (seat === 0 ? ', first player piece' : seat === 1 ? ', second player piece' : ', empty') + (ui.sel === i ? ', selected' : dest[i] ? ', can move here' : ''));
      });
      /* glide a slid piece from its old point; pop a newly placed one */
      if (fresh && S.l && !reduceMo()) {
        if (S.l.f != null && S.l.t != null) {
          const a = btn[S.l.f], z = btn[S.l.t]; if (a && z && z.firstChild.animate) { const ra = a.getBoundingClientRect(), rz = z.getBoundingClientRect(); z.firstChild.animate([{ transform: 'translate(' + (ra.left - rz.left) + 'px,' + (ra.top - rz.top) + 'px)' }, { transform: 'translate(0,0)' }], { duration: 300, easing: 'cubic-bezier(.3,.9,.3,1)' }); if (ctx.sfx) ctx.sfx('step'); }
        } else if (S.l.a != null && btn[S.l.a]) btn[S.l.a].firstChild.animate && btn[S.l.a].firstChild.animate([{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.18)', opacity: 1, offset: .6 }, { transform: 'scale(1)', opacity: 1 }], { duration: 320, easing: 'ease-out' });
      }
      const left = [0, 1].map(k => Math.max(0, 3 - S.pl[k]));
      root.querySelector('[data-count]').innerHTML = S.w == null && (left[0] || left[1]) ? '<span><i style="background:var(--sa,#0a84ff)"></i>' + esc(ctx.names[0] || '') + ' ' + left[0] + ' left to place</span><span><i style="background:var(--sb,#ff375f)"></i>' + esc(ctx.names[1] || '') + ' ' + left[1] + ' left to place</span>' : '';
      root.querySelector('[data-say]').textContent = S.w != null ? (S.l && S.l.stuck ? 'No moves left. That side loses.' : '') : placing ? (ctx.can ? 'Place a piece (' + (3 - S.pl[S.t]) + ' left)' : (ctx.names[S.t] || '') + ' is placing a piece') : ctx.can ? (ui.sel != null ? 'Now tap a glowing empty point' : 'Tap your piece, then an empty point next to it') : (ctx.names[S.t] || '') + ' is sliding a piece';
    }
  };

  /* ---------------------------------------------------------- v109: Quick Draw
     Each phone times its own tap: random wait, the pad turns green, tap. A tap before green is a false start. The first seat's time stays hidden
     on the board until the second seat has played. */
  const QK_WAIT = [1200, 4200], QK_SLOW = 3000;
  const qkLine = (ctx, h) => { if (!h) return ''; const nm = s => ctx.names[s] || 'Player', t = s => h.a[s] < 0 ? 'false start' : h.a[s] + ' ms'; const my = ctx.my >= 0 ? ctx.my : 0, ot = 1 - my; return nm(my) + ' ' + t(my) + ' · ' + nm(ot) + ' ' + t(ot) + (h.w === -1 ? ' · tie, go again' : ' · point to ' + nm(h.w)); };
  B.qkd = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      root.innerHTML = '<div class="qkd"><div class="rps-top"><span class="rps-round" data-round></span><span class="rps-sc" data-sc></span></div><button type="button" class="qk-pad idle" data-pad><b data-big></b><small data-small></small></button><div class="col-say qk-last" data-last></div><div class="col-say" data-say></div></div>';
      const pad = root.querySelector('[data-pad]');
      const hit = () => {
        const c = root.__ctx, q = c.ui.qk || (c.ui.qk = { p: 'idle' });
        if (!c.can) return;
        if (q.p === 'idle' || q.p === 'early' || q.p === 'done') { if (q.p !== 'idle') return; q.p = 'wait'; clearTimeout(q.t1); q.t1 = setTimeout(() => { if (q.p !== 'wait') return; q.p = 'go'; q.t0 = performance.now(); c.repaint(); clearTimeout(q.t2); q.t2 = setTimeout(() => { if (q.p === 'go') { q.p = 'done'; q.ms = QK_SLOW; c.play({ k: 't', ms: QK_SLOW }); c.repaint(); } }, QK_SLOW); }, QK_WAIT[0] + Math.random() * (QK_WAIT[1] - QK_WAIT[0])); return c.repaint(); }
        if (q.p === 'wait') { clearTimeout(q.t1); q.p = 'early'; c.play({ k: 't', fs: 1 }); return c.repaint(); }
        if (q.p === 'go') { const ms = Math.max(0, Math.round(performance.now() - q.t0)); clearTimeout(q.t2); q.p = 'done'; q.ms = ms; c.play({ k: 't', ms }); return c.repaint(); }
      };
      pad.addEventListener('pointerdown', e => { if (e.button > 0) return; e.preventDefault(); hit(); });
      pad.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); hit(); } });
      pad.addEventListener('click', e => { if (e.detail === 0) e.preventDefault(); });
    },
    paint(root, ctx) {
      const S = ctx.S, ui = ctx.ui, q = ui.qk || (ui.qk = { p: 'idle' }), my = ctx.my, need = (S.o.best + 1) / 2, L = my >= 0 ? my : 0, R = 1 - L, nm = s => ctx.names[s] || 'Player';
      if (!ctx.can && (q.p === 'wait' || q.p === 'go')) { clearTimeout(q.t1); clearTimeout(q.t2); q.p = 'idle'; }
      if (ctx.can && (q.p === 'done' || q.p === 'early') && q.key !== S.r + ':' + S.ph) q.p = 'idle';
      if (ctx.can) q.key = q.key || S.r + ':' + S.ph;
      if (q.p === 'idle') q.key = S.r + ':' + S.ph;
      const pad = root.querySelector('[data-pad]'), big = root.querySelector('[data-big]'), sm = root.querySelector('[data-small]');
      let state = 'idle', B1 = '', B2 = '', say = '';
      const last = S.hist.length ? S.hist[S.hist.length - 1] : null;
      if (S.w != null) { state = 'over'; B1 = S.w === -1 ? 'Draw' : S.w === my ? 'You win! 🎉' : nm(S.w) + ' wins'; B2 = ''; }
      else if (ctx.can) {
        if (q.p === 'wait') { state = 'wait'; B1 = 'Wait…'; B2 = 'Tap when it turns green. Too early loses the round'; }
        else if (q.p === 'go') { state = 'go'; B1 = 'TAP!'; B2 = ''; }
        else if (q.p === 'early') { state = 'early'; B1 = 'Too early!'; B2 = 'False start'; }
        else if (q.p === 'done') { state = 'done'; B1 = q.ms >= QK_SLOW ? 'Too slow' : q.ms + ' ms'; B2 = 'Sending…'; }
        else { state = 'idle'; B1 = 'Tap to get ready'; B2 = S.ph === 0 ? 'You draw first this round' : nm(1 - my) + ' has played. Beat their time!'; }
      } else if (my >= 0 && S.ph === 1 && S.f === my && S.p != null) { state = 'done'; B1 = S.p < 0 ? 'False start' : S.p + ' ms'; B2 = 'Locked in. Hidden until ' + nm(1 - my) + ' plays'; }
      else { state = 'idle off'; B1 = my < 0 ? nm(S.t) + ' is up' : nm(S.t) + ' is getting ready…'; B2 = ''; }
      pad.className = 'qk-pad ' + state; big.textContent = B1; sm.textContent = B2; pad.disabled = !ctx.can || S.w != null || (q.p !== 'idle' && q.p !== 'wait' && q.p !== 'go');
      pad.setAttribute('aria-label', B1 + (B2 ? '. ' + B2 : ''));
      root.querySelector('[data-round]').textContent = S.w != null ? 'Final' : 'Round ' + S.r + ' · first to ' + need;
      const pips = seat => { let h = ''; for (let i = 0; i < need; i++) h += '<i class="' + (i < S.sc[seat] ? 'on' : '') + '" style="--c:' + ['#0a84ff', '#ff375f'][seat] + '"></i>'; return '<span class="rps-pips"><em>' + esc(nm(seat)) + '</em>' + h + '</span>'; };
      root.querySelector('[data-sc]').innerHTML = pips(L) + pips(R);
      root.querySelector('[data-last]').textContent = last ? 'Last round: ' + qkLine(ctx, last) : '';
      root.querySelector('[data-say]').textContent = S.w != null ? '' : 'Each phone times its own tap. Fastest wins the round.';
    }
  };

  /* ---------------------------------------------------------- v109: Battleship (see the engine: fleets are committed cell by cell) */
  const BSN = 8, bsName = i => String.fromCharCode(65 + (i % BSN)) + (((i / BSN) | 0) + 1);
  const bsKey = (S, seat) => 'vn_col_bsh_' + S.sd + '_' + seat;
  const bsGet = (S, seat) => { try { return JSON.parse(localStorage.getItem(bsKey(S, seat)) || 'null'); } catch (_) { return null; } };
  const bsPut = (S, seat, v) => { try { localStorage.setItem(bsKey(S, seat), JSON.stringify(v)); } catch (_) {} };
  const bsSunkIds = g => [1, 2, 3, 4, 5].filter(id => window.VNColEngines.bsSunk(g, id));
  B.bsh = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      let e = '', m = ''; for (let i = 0; i < 64; i++) { e += '<button type="button" class="bs-c" data-i="' + i + '" aria-label="' + bsName(i) + '"></button>'; m += '<i class="bs-c" data-i="' + i + '"></i>'; }
      root.innerHTML = '<div class="bsh"><div class="bs-h"><b data-et></b><span data-ec></span></div><div class="bs-grid" data-enemy role="group" aria-label="Enemy waters">' + e + '</div><div class="bs-h"><b>Your fleet</b><span data-mc></span></div><div class="bs-grid mine" data-mine aria-label="Your fleet">' + m + '</div><div class="col-say" data-say></div><div class="bs-act" data-act></div></div>';
      bind(root, ctx, (ev, c) => {
        const a = ev.target.closest('[data-a]');
        if (a) {
          const S = c.S, ui = c.ui, E1 = window.VNColEngines;
          if (a.dataset.a === 'shuffle') { ui.fleet = E1.bsFleet(Math.random.bind(Math)); return c.repaint(); }
          if (a.dataset.a === 'lock' && c.can && ui.fleet) { const nn = (() => { const x = new Uint32Array(2); try { crypto.getRandomValues(x); } catch (_) { x[0] = Math.random() * 4294967296; x[1] = Math.random() * 4294967296; } return x[0].toString(36) + x[1].toString(36); })(); bsPut(S, c.my, { f: ui.fleet, n: nn }); return c.play({ k: 'f', c: E1.bsMake(ui.fleet, nn).c }); }
          return;
        }
        const b = ev.target.closest('.bs-grid:not(.mine) .bs-c'); if (!b || !c.can || b.disabled) return;
        const S = c.S, i = +b.dataset.i, mv = { k: 'm', i };
        if (S.pend != null) { const sec = bsGet(S, c.my); if (!sec) return; mv.a = { v: sec.f[S.pend], n: window.VNColEngines.bsSalt(sec.n, S.pend) }; }
        c.play(mv);
      });
    },
    paint(root, ctx) {
      const S = ctx.S, ui = ctx.ui, my = ctx.my, E1 = window.VNColEngines, opp = my >= 0 ? 1 - my : 1, me = my >= 0 ? my : 0, nm = s => ctx.names[s] || 'Player';
      const sec = my >= 0 ? bsGet(S, my) : null, fleet = sec ? sec.f : (my >= 0 && S.c[my] == null ? (ui.fleet || (ui.fleet = E1.bsFleet(Math.random.bind(Math)))) : null);
      const gE = S.g[opp], gM = S.g[me];
      const placing = S.ph === 0 && my >= 0 && S.c[my] == null, answering = S.ph === 1 && my >= 0 && S.t === my && S.pend != null;
      const incoming = answering && sec ? sec.f[S.pend] : null;
      /* enemy waters */
      root.querySelector('[data-et]').textContent = my >= 0 ? 'Enemy waters · ' + nm(opp) : nm(1) + '’s waters';
      root.querySelectorAll('[data-enemy] .bs-c').forEach(b => {
        const i = +b.dataset.i, ch = gE.charAt(i), pend = S.pend === i && S.t === opp && my >= 0 && S.ph === 1;
        let cls = 'bs-c', txt = '';
        if (ch === '0') { cls += ' miss'; txt = '•'; } else if (ch !== '.') { cls += ' hit' + (E1.bsSunk(gE, +ch) ? ' sunk' : ''); txt = '✕'; } else if (pend) { cls += ' pend'; txt = '…'; }
        if (S.l && S.l.a && S.l.a.i === i && S.l.a.by === me && ch !== '.') cls += ' last';
        b.className = cls; b.textContent = txt;
        b.disabled = !(ctx.can && S.ph === 1 && ch === '.' && !pend && my >= 0);
      });
      root.querySelector('[data-ec]').textContent = S.ph === 1 ? 'Ships left: ' + (5 - bsSunkIds(gE).length) : '';
      /* my fleet */
      root.querySelectorAll('[data-mine] .bs-c').forEach(b => {
        const i = +b.dataset.i, ch = gM.charAt(i), id = fleet ? fleet[i] : 0; let cls = 'bs-c', txt = '';
        if (id > 0) cls += ' ship';
        if (ch === '0') { cls += ' miss'; txt = '•'; } else if (ch !== '.') { cls += ' hit' + (E1.bsSunk(gM, +ch) ? ' sunk' : ''); txt = '✕'; }
        if (answering && S.pend === i) { cls += ' inc ' + (incoming > 0 ? 'hit' : 'miss'); txt = incoming > 0 ? '✕' : '•'; }
        b.className = cls; b.textContent = txt;
      });
      root.querySelector('[data-mc]').textContent = S.ph === 1 && my >= 0 ? 'Ships left: ' + (5 - bsSunkIds(gM).length) : '';
      /* messages + buttons */
      const act = root.querySelector('[data-act]'); let say = '', btns = '';
      const nmS = i => bsName(i);
      if (S.w != null) say = S.l && S.l.forfeit ? 'An answer did not match the locked-in fleet, so the game is forfeited.' : S.w === my ? 'All their ships are sunk. You win! 🎉' : my < 0 ? nm(S.w) + ' won' : 'Your fleet is sunk.';
      else if (my < 0) say = S.ph === 0 ? 'Players are placing their fleets…' : nm(S.t) + ' is playing';
      else if (placing) {
        if (S.t === my) { say = 'This is your fleet. Shuffle until you like it, then lock it in: it is hidden from everyone, even in the saved game.'; btns = '<button type="button" class="col-act alt" data-a="shuffle">Shuffle</button><button type="button" class="col-act" data-a="lock"' + (ctx.can ? '' : ' disabled') + '>Lock in fleet</button>'; }
        else say = 'Waiting for ' + nm(1 - my) + ' to place their fleet…';
      } else if (S.ph === 0) say = 'Fleet locked in. Waiting for ' + nm(opp) + '…';
      else if (my >= 0 && !sec) say = 'Your fleet is kept on the phone where you placed it. Open this game there, or leave the match from the menu.';
      else if (answering) say = (incoming > 0 ? '💥 ' + nm(opp) + ' hit your ship at ' + nmS(S.pend) + '. ' : '💦 ' + nm(opp) + ' missed at ' + nmS(S.pend) + '. ') + (ctx.can ? 'Your shot: tap the enemy waters.' : '');
      else if (ctx.can) say = S.l && S.l.a ? (S.l.a.hit ? (S.l.a.sunk ? '🔥 You sank a ship at ' + nmS(S.l.a.i) + '! ' : '💥 Your shot at ' + nmS(S.l.a.i) + ' hit! ') : '💦 Your shot at ' + nmS(S.l.a.i) + ' missed. ') + 'Fire again.' : 'Tap a square in the enemy waters to fire.';
      else say = S.pend != null && S.t === opp ? 'Shot fired at ' + nmS(S.pend) + '. ' + nm(opp) + ' is answering…' : nm(S.t) + ' is aiming…';
      root.querySelector('[data-say]').textContent = say; act.innerHTML = btns;
      /* an answer that ends the game has no shot to wait for: send it by itself */
      if (S.w == null && answering && sec && ctx.can) {
        const a = { v: sec.f[S.pend], n: E1.bsSalt(sec.n, S.pend) };
        if (E1.bsOutcome(S, my, a).over && ui.auto !== S.pend + ':' + S.sd) { ui.auto = S.pend + ':' + S.sd; setTimeout(() => ctx.play({ k: 'm', a }), 900); }
      }
    }
  };

  /* ---------------------------------------------------------- v109: Word Duel */
  const wdKey = S => 'vn_col_wrd_' + S.sd + '_' + S.r;
  const wdGet = S => { try { return JSON.parse(localStorage.getItem(wdKey(S)) || 'null'); } catch (_) { return null; } };
  const wdPut = (S, v) => { try { localStorage.setItem(wdKey(S), JSON.stringify(v)); } catch (_) {} };
  B.wrd = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      root.innerHTML = '<div class="wrd"><div class="rps-top"><span class="rps-round" data-round></span><span class="rps-sc" data-sc></span></div><div class="wd-grid" data-grid aria-label="Guesses"></div><div class="wd-keys" data-keys aria-hidden="true"></div><form class="wd-form" data-form autocomplete="off" hidden><input class="wd-in" data-in type="text" maxlength="5" inputmode="text" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go"><button type="button" class="col-act alt" data-a="rand" hidden>Surprise me</button><button type="submit" class="col-act" data-go>Guess</button></form><div class="col-say" data-say></div></div>';
      const form = root.querySelector('[data-form]'), inp = root.querySelector('[data-in]');
      inp.addEventListener('input', () => { inp.value = inp.value.toLowerCase().replace(/[^a-z]/g, '').slice(0, 5); const c = root.__ctx; c.ui.cur = inp.value; drawGrid(root, c); });
      form.addEventListener('submit', e => {
        e.preventDefault(); const c = root.__ctx, S = c.S, w = inp.value.toLowerCase().trim(); if (!c.can) return;
        if (!/^[a-z]{5}$/.test(w)) { root.querySelector('[data-say]').textContent = 'Use exactly five letters (a to z).'; return; }
        if (S.ph === 0) { const E1 = window.VNColEngines, nn = (() => { const x = new Uint32Array(2); try { crypto.getRandomValues(x); } catch (_) { x[0] = Math.random() * 4294967296; x[1] = Math.random() * 4294967296; } return x[0].toString(36) + x[1].toString(36); })(); wdPut(S, { w, n: nn }); inp.value = ''; c.ui.cur = ''; return c.play({ k: 'w', h: E1.wrdHash(w, nn) }); }
        if (S.ph === 1) { inp.value = ''; c.ui.cur = ''; c.play({ k: 'g', w }); }
      });
      root.addEventListener('click', e => { const b = e.target.closest('[data-a="rand"]'); if (!b) return; const c = root.__ctx, L = window.VNColEngines.WORDS; inp.value = L[Math.floor(Math.random() * L.length)]; c.ui.cur = inp.value; inp.focus({ preventScroll: true }); });
    },
    paint(root, ctx) {
      const S = ctx.S, my = ctx.my, setter = (S.r + (S.sw || 0)) % 2, guesser = 1 - setter, nm = s => ctx.names[s] || 'Player', E1 = window.VNColEngines;
      const sec = my === setter ? wdGet(S) : null;
      root.__ctx = ctx; drawGrid(root, ctx);
      root.querySelector('[data-round]').textContent = S.w != null ? 'Final' : 'Round ' + (S.r + 1) + ' of 2 · ' + (my === guesser ? 'you guess' : my === setter ? 'you pick the word' : nm(guesser) + ' guesses');
      const sc = seat => '<span class="rps-pips"><em>' + esc(nm(seat)) + '</em><b class="wd-n">' + (S.sc[seat] == null ? '–' : S.sc[seat] > 6 ? 'X' : S.sc[seat]) + '</b></span>';
      root.querySelector('[data-sc]').innerHTML = sc(my >= 0 ? my : 0) + sc(my >= 0 ? 1 - my : 1);
      /* keyboard hint row */
      const best = {}; S.gs.forEach((g, i) => { const f = S.fb[i]; if (!f) return; for (let k = 0; k < 5; k++) { const v = +f[k]; if (best[g[k]] == null || v > best[g[k]]) best[g[k]] = v; } });
      root.querySelector('[data-keys]').innerHTML = 'abcdefghijklmnopqrstuvwxyz'.split('').map(ch => '<i class="k' + (best[ch] != null ? ' f' + best[ch] : '') + '">' + ch + '</i>').join('');
      const form = root.querySelector('[data-form]'), inp = root.querySelector('[data-in]'), go = root.querySelector('[data-go]'), rand = root.querySelector('[data-a="rand"]'), say = root.querySelector('[data-say]');
      const typing = ctx.can && S.w == null && ((S.ph === 0 && my === setter) || (S.ph === 1 && my === guesser));
      form.hidden = !typing; rand.hidden = !(typing && S.ph === 0); go.textContent = S.ph === 0 ? 'Lock in word' : 'Guess'; inp.placeholder = S.ph === 0 ? 'Your secret word' : 'Type a guess';
      inp.setAttribute('aria-label', S.ph === 0 ? 'Your secret five letter word' : 'Your guess');
      if (typing && ui1(ctx).focus !== S.r + ':' + S.ph + ':' + S.gs.length) { ui1(ctx).focus = S.r + ':' + S.ph + ':' + S.gs.length; inp.value = ''; ctx.ui.cur = ''; drawGrid(root, ctx); }
      let t = '';
      if (S.w != null) t = S.l && S.l.liar ? 'A mark did not match the secret word, so ' + nm(setter) + ' forfeits.' : S.w === -1 ? 'Same number of guesses. It’s a draw!' : S.w === my ? 'You win with fewer guesses! 🎉' : my < 0 ? nm(S.w) + ' wins' : nm(S.w) + ' wins with fewer guesses.';
      else if (S.l && S.l.word && S.l.next) t = 'Round over: the word was ' + S.l.word.toUpperCase() + (S.l.solved ? '. Solved!' : '. Not solved.') + ' Now the roles swap.';
      else if (S.ph === 0) t = my === setter ? 'Pick any five-letter word. Only a fingerprint is saved, so nobody can peek.' : nm(setter) + ' is choosing a secret word…';
      else if (S.ph === 1) t = my === guesser ? 'Green = right spot, yellow = wrong spot, grey = not in the word.' : (my === setter && sec ? 'Your word: ' + sec.w.toUpperCase() + '. ' : '') + nm(guesser) + ' is guessing…';
      else t = my === setter ? (sec ? 'Marking the guess…' : 'Your word is kept on the phone where you chose it. Open this game there.') : 'Waiting for ' + nm(setter) + ' to mark the guess…';
      say.textContent = t;
      /* the picker's phone marks each guess by itself */
      if (S.w == null && S.ph === 2 && my === setter && ctx.can && sec && ui1(ctx).fb !== S.r + ':' + S.gs.length) {
        ui1(ctx).fb = S.r + ':' + S.gs.length; const g = S.gs[S.gs.length - 1], f = E1.wrdFb(sec.w, g), last = f === '22222' || S.gs.length >= 6;
        setTimeout(() => ctx.play(last ? { k: 'f', f, w: sec.w, n: sec.n } : { k: 'f', f }), 650);
      }
    }
  };
  const ui1 = ctx => ctx.ui.wd || (ctx.ui.wd = {});
  function drawGrid(root, ctx) {
    const S = ctx.S, box = root.querySelector('[data-grid]'), cur = String(ctx.ui.cur || ''); let h = '';
    for (let r = 0; r < 6; r++) {
      const g = S.gs[r], f = S.fb[r]; h += '<div class="wd-row">';
      for (let k = 0; k < 5; k++) {
        if (g) h += '<i class="wd-t ' + (f ? 'f' + f[k] : 'p') + '">' + g[k] + '</i>';
        else if (r === S.gs.length && cur && S.ph === 1) h += '<i class="wd-t c">' + (cur[k] || '') + '</i>';
        else h += '<i class="wd-t"></i>';
      }
      h += '</div>';
    }
    if (box.__h !== h) { box.__h = h; box.innerHTML = h; }
  }

  /* ---------------------------------------------------------- v109: Nine Men's Morris */
  const NM_XY = [[0, 0], [3, 0], [6, 0], [6, 3], [6, 6], [3, 6], [0, 6], [0, 3], [1, 1], [3, 1], [5, 1], [5, 3], [5, 5], [3, 5], [1, 5], [1, 3], [2, 2], [3, 2], [4, 2], [4, 3], [4, 4], [3, 4], [2, 4], [2, 3]];
  B.nmm = {
    colors: () => ['#0a84ff', '#ff375f'],
    build(root, ctx) {
      let h = ''; NM_XY.forEach((p, i) => { h += '<button type="button" class="nm-c" data-i="' + i + '" style="left:' + (8 + p[0] * 14) + '%;top:' + (8 + p[1] * 14) + '%" aria-label="Point ' + (i + 1) + '"></button>'; });
      root.innerHTML = '<div class="nmm"><div class="nm-board"><svg class="tm-lines" viewBox="0 0 100 100" aria-hidden="true"><path d="M8 8H92V92H8ZM22 22H78V78H22ZM36 36H64V64H36ZM50 8V36M50 64V92M8 50H36M64 50H92"/></svg>' + h + '</div><div class="nm-info" data-info></div><div class="col-say" data-say></div></div>';
      bind(root, ctx, (e, c) => {
        const q = e.target.closest('.nm-c'); if (!q || !c.can) return; const i = +q.dataset.i, S = c.S, ui = c.ui, ms = E().nmm.moves(S), ch = S.t === 0 ? 'X' : 'O';
        if (ui.rm) { const ok = ms.some(m => m.x === i && (ui.rm.a != null ? m.a === ui.rm.a : m.f === ui.rm.f && m.t === ui.rm.t)); const base = ui.rm; ui.rm = null; if (ok) return c.play(Object.assign({}, base, { x: i })); return c.repaint(); }
        if (S.h[S.t] > 0) { const mine = ms.filter(m => m.a === i); if (!mine.length) return; if (mine[0].x != null) { ui.rm = { a: i }; return c.repaint(); } return c.play({ a: i }); }
        if (S.b.charAt(i) === ch) { ui.sel = ui.sel === i ? null : i; return c.repaint(); }
        if (ui.sel != null && S.b.charAt(i) === '.') { const mine = ms.filter(m => m.f === ui.sel && m.t === i); const f = ui.sel; if (!mine.length) { ui.sel = null; return c.repaint(); } ui.sel = null; if (mine[0].x != null) { ui.rm = { f, t: i }; return c.repaint(); } return c.play({ f, t: i }); }
      });
    },
    paint(root, ctx) {
      const S = ctx.S, ui = ctx.ui, ms = ctx.can ? E().nmm.moves(S) : [], placing = S.h[S.t] > 0, win = {}, from = {}, dest = {}, rm = {};
      ((S.l && S.l.m) || []).forEach(i => { win[i] = 1; });
      if (ui.rm) ms.forEach(m => { if (m.x != null && (ui.rm.a != null ? m.a === ui.rm.a : m.f === ui.rm.f && m.t === ui.rm.t)) rm[m.x] = 1; });
      else if (!placing) ms.forEach(m => { from[m.f] = 1; if (ui.sel === m.f) dest[m.t] = 1; });
      if (ui.sel != null && !from[ui.sel]) ui.sel = null;
      if (ui.rm && !Object.keys(rm).length) ui.rm = null;
      root.querySelectorAll('.nm-c').forEach(b => {
        const i = +b.dataset.i, v = S.b.charAt(i), seat = v === 'X' ? 0 : v === 'O' ? 1 : -1, last = S.l && (S.l.a === i || S.l.t === i);
        b.className = 'nm-c' + (seat === 0 ? ' s0' : seat === 1 ? ' s1' : '') + (win[i] ? ' win' : '') + (last ? ' last' : '') + (ui.sel === i ? ' sel' : '') + (dest[i] ? ' tgt' : '') + (rm[i] ? ' rm' : '') + (placing && ctx.can && v === '.' && !ui.rm ? ' ok' : '') + (from[i] && ui.sel == null ? ' can' : '');
        b.textContent = seat >= 0 ? G(seat, '') : ''; b.disabled = !ctx.can;
      });
      const mine = ctx.my >= 0 ? ctx.my : 0, nm = s => ctx.names[s] || 'Player', cnt = seat => nmCount(S, seat);
      root.querySelector('[data-info]').innerHTML = [mine, 1 - mine].map(seat => '<span style="--c:' + ['#0a84ff', '#ff375f'][seat] + '"><i></i>' + esc(nm(seat)) + ': <b>' + cnt(seat) + '</b> on board' + (S.h[seat] ? ' · <b>' + S.h[seat] + '</b> to place' : '') + '</span>').join('');
      const flying = !placing && S.b.split('').filter(c => c === (S.t === 0 ? 'X' : 'O')).length === 3;
      root.querySelector('[data-say]').textContent = S.w != null ? (S.l && S.l.stuck ? 'No legal move left. That side loses.' : '') : ui.rm ? 'Mill! Tap a rival piece to remove.' : !ctx.can ? (S.l && S.l.x != null ? nm(S.l.s) + ' made a mill and removed a piece. ' : '') + nm(S.t) + ' is playing' : placing ? 'Place a piece (' + S.h[S.t] + ' left to place)' : flying ? 'Only three left: tap a piece, then fly it to any empty point' : 'Tap a piece, then an empty point next to it';
    }
  };
  const nmCount = (S, seat) => S.b.split('').filter(c => c === (seat === 0 ? 'X' : 'O')).length;

  window.VNColBoards = B; window.VNColBoards.LPAL = LPAL; window.VNColBoards.SEATC = SEATC; window.VNColBoards.SYM = SYM;
})();
