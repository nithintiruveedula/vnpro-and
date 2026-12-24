/* =========================================================
   VNmessenger v108 — VN Colosseum style: piece sets, board themes, moods, move effects, messages on the board, emoji reactions.
   Loaded together with the engines and boards the first time a game opens. Everything here is a PREFERENCE kept in localStorage
   (vn_col_*; vn-sync carries them to the account like every other setting). It only changes how a board LOOKS on this phone:
   the match data and the moves are never touched, so two players can use different looks in the same match.
   Looks are plain CSS (css/components/colosseum-style.css) driven by data-attributes on #vncolPage; animations are transform/opacity only.
========================================================= */
(function () {
  'use strict';
  if (window.VNColStyle) return;
  const D = document;
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };

  const SETS = [
    { id: 'classic', n: 'Classic', a: '', b: '' },
    { id: 'animals', n: 'Cat vs Dog', a: '🐱', b: '🐶' },
    { id: 'fruit', n: 'Apple vs Lemon', a: '🍎', b: '🍋' },
    { id: 'space', n: 'Rocket vs Alien', a: '🚀', b: '👽' },
    { id: 'hearts', n: 'Hearts', a: '💙', b: '💗' },
    { id: 'sports', n: 'Ball games', a: '⚽', b: '🏀' },
    { id: 'faces', n: 'Cool vs Robot', a: '😎', b: '🤖' },
    { id: 'sweets', n: 'Sweet tooth', a: '🍩', b: '🧁' },
    { id: 'spooky', n: 'Spooky', a: '👻', b: '🎃' },
    { id: 'custom', n: 'My own', a: '', b: '' }
  ];
  const EMOJI = ['😂', '🤣', '😜', '🤪', '😏', '🙈', '💀', '🔥', '👏', '🤡', '😭', '🥳', '👀', '🫠', '😎', '🤝', '😤', '🧠', '🦄', '🐸', '🐙', '🍕', '🌮', '⭐', '🌈', '👑', '💎', '🎯'];
  const FUNNY = ['😂', '🤣', '😜', '🤪', '😏', '🙈', '💀', '🔥', '👏', '🤡', '😭', '🥳', '👀', '🫠'];
  const THEMES = [['plain', 'Clean', '#e8eaf0'], ['wood', 'Wood', '#c8944f'], ['neon', 'Neon', '#12122a'], ['candy', 'Candy', '#ff9ccf'], ['ocean', 'Ocean', '#2f9bd6'], ['forest', 'Forest', '#3f8f5b'], ['midnight', 'Midnight', '#1c2150'], ['sunset', 'Sunset', '#ff8a5c'], ['paper', 'Paper', '#f4ecd8'], ['marble', 'Marble', '#cfd3da'], ['lava', 'Lava', '#ff4d00'], ['aurora', 'Aurora', '#5cffc8'], ['sakura', 'Sakura', '#ffc4d6'], ['retro', 'Retro', '#3dff6a'], ['beach', 'Beach', '#f6e3b4'], ['ink', 'Ink', '#111111']];
  const SNDS = [['soft', 'Soft'], ['arcade', 'Arcade'], ['wood', 'Wood'], ['bubble', 'Bubble']];
  /* v113: taunt sticker packs and piece emoji that wins unlock. wins() = the larger of this phone's own count and the account tally (col_stats), so reinstalling or switching phones never locks anything again. */
  const BAR0 = ['😂', '😜', '😏', '🙈', '💀', '🔥', '👏', '🤡', '😭', '🥳', '👀', '🫠'];
  const TAUNTS = [
    ['classic', 'Classic', 0, BAR0],
    ['smug', 'Smug', 3, ['😏', '🥱', '🫵', '📉', '🤏', '🧊', '🐌', '💅', '🫡', '🤫', '🙃', '😴']],
    ['hype', 'Hype', 8, ['🚀', '💥', '⚡', '🏎️', '🌪️', '🔝', '📈', '🎆', '🤩', '💪', '🫨', '😤']],
    ['royal', 'Royal', 15, ['👑', '🏆', '🥇', '💎', '🦁', '🐉', '🎖️', '⚔️', '🛡️', '🔱', '🦅', '🧙']],
    ['legend', 'Legend', 30, ['🌟', '🔮', '🪄', '🌌', '☄️', '🧿', '🎇', '🗿', '🐲', '🏯', '🌋', '👁️']]
  ];
  const EMOJI_WIN = [['🏆', 5], ['🐉', 10], ['🦁', 15], ['🚀', 20], ['🧿', 30], ['🌟', 40]];
  const num = k => { const n = parseInt(lsGet(k, '0'), 10); return n > 0 ? n : 0; };
  const wins = () => Math.max(num('vn_col_wins'), num('vn_col_wins_srv'));
  const setServerWins = n => { n = parseInt(n, 10); if (n > 0) lsSet('vn_col_wins_srv', String(n)); };
  function addWin(id) {                                            // once per match; returns the packs / emoji this win just unlocked
    let seen = []; try { seen = JSON.parse(lsGet('vn_col_wins_seen', '[]')) || []; } catch (_) {}
    if (id && seen.indexOf(id) >= 0) return [];
    const before = wins(); lsSet('vn_col_wins', String(num('vn_col_wins') + 1)); if (id) lsSet('vn_col_wins_seen', JSON.stringify(seen.concat(id).slice(-40)));
    const after = wins(), out = [];
    TAUNTS.forEach(t => { if (t[2] > before && t[2] <= after) out.push(t[1] + ' stickers'); });
    EMOJI_WIN.forEach(e => { if (e[1] > before && e[1] <= after) out.push(e[0] + ' piece'); });
    return out;
  }
  const packOpen = t => wins() >= t[2];
  const bar = () => { const t = TAUNTS.find(x => x[0] === get('tp')); return (t && packOpen(t) ? t : TAUNTS[0])[3]; };
  const pieceEmoji = () => EMOJI.concat(EMOJI_WIN.filter(e => wins() >= e[1]).map(e => e[0]));
  const MOODS = [['none', 'Off', '🚫'], ['calm', 'Calm', '🫧'], ['party', 'Party', '🎉'], ['spooky', 'Spooky', '👻'], ['cozy', 'Cozy', '🍂'], ['space', 'Space', '🪐'], ['love', 'Love', '💖']];
  const MOODFX = { calm: ['🫧', '✨', '💧'], party: ['🎉', '🎈', '🪩', '✨', '🎊'], spooky: ['👻', '🦇', '🎃', '🕸️'], cozy: ['🍂', '☕', '🧸', '🍪', '🍁'], space: ['⭐', '🪐', '☄️', '🚀', '✨'], love: ['💖', '💘', '🌸', '💕'] };
  const MOVES = [['pop', 'Pop'], ['bounce', 'Bounce'], ['spin', 'Spin'], ['zoom', 'Zoom'], ['drop', 'Drop'], ['none', 'None']];
  const SHAPES = [['round', 'Round'], ['squircle', 'Soft square'], ['diamond', 'Diamond']];
  const COLORS = ['#0a84ff', '#ff375f', '#30d158', '#ff9f0a', '#bf5af2', '#14b8a6', '#ffd60a', '#8e8e93'];
  const DEF = { set: 'classic', e0: '🐱', e1: '🐶', c0: '', c1: '', shape: 'round', theme: 'plain', mood: 'none', mv: 'pop', fx: '1', ov: '1', emo: '1', lp: 'classic', auto1: '1', snd: 'soft', tp: 'classic' };
  const get = k => { const v = lsGet('vn_col_' + k, DEF[k]); return v == null ? DEF[k] : v; };
  const set = (k, v) => { lsSet('vn_col_' + k, String(v)); };
  const on = k => get(k) !== '0';

  function glyph(seat) {
    const id = get('set'); if (id === 'classic') return '';
    if (id === 'custom') return String(get(seat ? 'e1' : 'e0') || '').slice(0, 8);
    const s = SETS.find(x => x.id === id); return s ? (seat ? s.b : s.a) : '';
  }
  const pairOf = () => [glyph(0), glyph(1)];

  /* ---- look: data-attributes + variables on the page; the stylesheet does the rest ---- */
  function apply(page) {
    page = page || D.getElementById('vncolPage'); if (!page) return;
    const ds = page.dataset, fx = on('fx') && !reduced();
    ds.th = get('theme'); ds.tx = ds.th === 'plain' ? '0' : '1'; ds.mood = fx ? get('mood') : 'none'; ds.mv = on('fx') ? get('mv') : 'none'; ds.ps = get('shape'); ds.pe = glyph(0) || glyph(1) ? '1' : '0'; ds.fx = on('fx') ? '1' : '0';
    const e = pairOf(); page.style.setProperty('--e0', JSON.stringify(e[0] || '')); page.style.setProperty('--e1', JSON.stringify(e[1] || ''));
    ['0', '1'].forEach(i => { const c = get('c' + i); if (c) page.style.setProperty('--s' + (i === '0' ? 'a' : 'b'), c); else page.style.removeProperty('--s' + (i === '0' ? 'a' : 'b')); });
    ds.pc = get('c0') || get('c1') ? '1' : '0';
    const m = page.querySelector('.col-match'); if (m) buildFx(m);
  }

  /* ---- mood: a few slow floating emoji behind the board (transform/opacity only) ---- */
  function buildFx(match) {
    let layer = match.querySelector(':scope > .col-fx'); const mood = (match.closest('#vncolPage') || D.body).dataset.mood || 'none';
    if (mood === 'none' || !MOODFX[mood]) { if (layer) layer.remove(); return; }
    if (layer && layer.dataset.m === mood) return; if (layer) layer.remove();
    layer = D.createElement('div'); layer.className = 'col-fx'; layer.dataset.m = mood; layer.setAttribute('aria-hidden', 'true');
    const set = MOODFX[mood]; let h = '';
    for (let i = 0; i < 12; i++) { const r = (a, b) => a + Math.random() * (b - a); h += '<i style="--x:' + r(2, 96).toFixed(0) + '%;--d:' + (-r(0, 12)).toFixed(1) + 's;--t:' + r(9, 17).toFixed(1) + 's;--z:' + r(0.8, 1.6).toFixed(2) + ';--w:' + r(-26, 26).toFixed(0) + 'px">' + set[i % set.length] + '</i>'; }
    layer.innerHTML = h; match.insertBefore(layer, match.firstChild);
  }

  /* ---- messages on the board + flying emoji ---- */
  const EMO_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D|\s){1,8}$/u, HAS_EMO = /\p{Extended_Pictographic}/u;
  const isEmojiOnly = t => { try { return EMO_ONLY.test(t) && HAS_EMO.test(t); } catch (_) { return false; } };
  function board() { return D.getElementById('vncolBoard'); }
  function ensureOv() { const b = board(); if (!b) return null; let o = b.querySelector(':scope > .col-ov'); if (!o) { o = D.createElement('div'); o.className = 'col-ov'; o.setAttribute('aria-hidden', 'true'); o.innerHTML = '<div class="col-ovt"></div><div class="col-ovb"></div>'; b.appendChild(o); } return o; }
  function fly(emoji, mine) {
    if (!on('fx')) return; const o = ensureOv(); if (!o) return;
    const e = D.createElement('span'); e.className = 'col-fly ' + (mine ? 'me' : 'opp'); e.textContent = String(emoji).trim().slice(0, 8);
    o.appendChild(e); setTimeout(() => e.remove(), 2300);
  }
  function say(text, mine) {
    text = String(text || '').trim(); if (!text) return;
    if (isEmojiOnly(text)) return fly(text, mine);
    if (!on('ov')) return; const o = ensureOv(); if (!o) return;
    const b = D.createElement('div'); b.className = 'col-ob ' + (mine ? 'me' : 'opp'); b.textContent = text.length > 90 ? text.slice(0, 88) + '…' : text;
    const st = o.querySelector(mine ? '.col-ovb' : '.col-ovt'); st.appendChild(b); const all = st.querySelectorAll('.col-ob'); if (all.length > 2) all[0].remove();
    setTimeout(() => { b.classList.add('out'); setTimeout(() => b.remove(), 400); }, 3800 + Math.min(3000, text.length * 40));
  }

  /* ---- win / lose / draw ---- */
  function celebrate(kind) {
    if (!on('fx') || reduced()) return; const o = ensureOv(); if (!o || !o.animate) return;
    const sets = { win: ['🎉', '✨', '🏆', '🥳', '🎊', '⭐'], lose: ['😅', '💧', '🫠', '🙃'], draw: ['🤝', '😮', '⚖️'] }[kind] || ['✨'], n = kind === 'win' ? 30 : 10;
    for (let i = 0; i < n; i++) {
      const e = D.createElement('span'); e.className = 'col-burst'; e.textContent = sets[i % sets.length]; o.appendChild(e);
      const a = Math.random() * Math.PI * 2, d = 90 + Math.random() * 150;
      const x = kind === 'lose' ? (Math.random() - .5) * 220 : Math.cos(a) * d, y = kind === 'lose' ? 120 + Math.random() * 120 : kind === 'win' ? Math.sin(a) * d - 40 : -60 - Math.random() * 80;
      e.animate([{ transform: 'translate(-50%,-50%) scale(.3) rotate(0)', opacity: 0 }, { transform: 'translate(calc(-50% + ' + x * .55 + 'px),calc(-50% + ' + y * .55 + 'px)) scale(1.15) rotate(' + (Math.random() * 120 - 60) + 'deg)', opacity: 1, offset: .35 },
        { transform: 'translate(calc(-50% + ' + x + 'px),calc(-50% + ' + (y + (kind === 'win' ? 70 : 0)) + 'px)) scale(.9) rotate(' + (Math.random() * 360 - 180) + 'deg)', opacity: 0 }], { duration: 1100 + Math.random() * 700, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards', delay: i * 18 }).onfinish = () => e.remove();
    }
  }


  /* ---- sound packs (WebAudio, no files). The caller checks the "sound" preference; this only decides what it sounds like ---- */
  const PACK = { soft: { w: 'sine', k: 1, d: 1, v: .12 }, arcade: { w: 'square', k: 1, d: .8, v: .05 }, wood: { w: 'triangle', k: .55, d: .6, v: .2 }, bubble: { w: 'sine', k: 1.5, d: 1.2, v: .14 } };
  const SEQ = {
    me: [[520, 0]], opp: [[392, 0]], step: [[470, 0]], out: [[440, 0], [587, .07]], roll: [[300, 0], [360, .05], [330, .1], [420, .15]],
    hit: [[330, 0], [220, .07], [150, .14]], home: [[523, 0], [659, .09], [784, .18], [1047, .27]],
    win: [[523, 0], [659, .11], [784, .22]], lose: [[330, 0], [247, .14]]
  };
  let sctx = null;
  function sound(kind) {
    try {
      const P = PACK[get('snd')] || PACK.soft, seq = SEQ[kind] || SEQ.me; if (!seq) return;
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      sctx = sctx || new AC(); if (sctx.state === 'suspended') sctx.resume();
      const t0 = sctx.currentTime, long = kind === 'win' || kind === 'lose' || kind === 'home', len = (long ? .2 : .09) * P.d;
      seq.forEach(n => {
        const o = sctx.createOscillator(), g = sctx.createGain(); o.type = P.w; o.frequency.value = n[0] * P.k; o.connect(g); g.connect(sctx.destination);
        g.gain.setValueAtTime(0.0001, t0 + n[1]); g.gain.exponentialRampToValueAtTime(P.v, t0 + n[1] + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + n[1] + len);
        if (P.w === 'sine' && P.k > 1) o.frequency.exponentialRampToValueAtTime(n[0] * P.k * 1.35, t0 + n[1] + len);   // bubble: rising chirp
        o.start(t0 + n[1]); o.stop(t0 + n[1] + len + .05);
      });
      return true;
    } catch (_) {}
  }

  /* ---- the "Make it yours" sheet ---- */
  function sheet(o) {
    o = o || {}; const page = o.page || D.getElementById('vncolPage'); if (!page) return;
    const old = D.getElementById('vncolStyleSheet'); if (old) old.remove();
    const sh = D.createElement('div'); sh.id = 'vncolStyleSheet'; sh.className = 'col-sheet cs-sheet';
    const shut = () => { sh.classList.remove('show'); setTimeout(() => sh.remove(), 200); };
    const sw = (key, list, val, fmt) => '<div class="cs-row" data-k="' + key + '">' + list.map(x => '<button type="button" class="cs-chip' + (String(x[0]) === String(val) ? ' on' : '') + '" data-v="' + x[0] + '" aria-pressed="' + (String(x[0]) === String(val)) + '">' + fmt(x) + '</button>').join('') + '</div>';
    const tog = (k, label, sub, v) => '<button type="button" class="cs-tog" data-t="' + k + '" aria-pressed="' + v + '"><span><b>' + label + '</b><small>' + sub + '</small></span><i></i></button>';
    const draw = () => {
      const st = get('set'), e = pairOf(), pv = [e[0] || '●', e[1] || '●'];
      let h = '<div class="col-handle"></div><div class="col-sh-h"><span class="col-ic k-a">🎨</span><div><b>Make it yours</b><small>Only changes how games look for you.</small></div></div>';
      h += '<div class="cs-prev" data-th="' + get('theme') + '" data-ps="' + get('shape') + '"><span class="cs-pc a" style="' + (get('c0') ? '--sa:' + get('c0') : '') + '">' + esc(pv[0]) + '</span><span class="cs-pc b" style="' + (get('c1') ? '--sb:' + get('c1') : '') + '">' + esc(pv[1]) + '</span></div>';
      h += '<div class="col-cap">Pieces</div>' + sw('set', SETS.map(s => [s.id, s]), st, x => (x[1].a ? x[1].a + (x[1].b || '') + ' ' : x[0] === 'custom' ? '✏️ ' : '⚫ ') + esc(x[1].n));
      if (st === 'custom') h += '<div class="cs-two"><div><small>Player 1</small>' + sw('e0', pieceEmoji().map(x => [x, x]), get('e0'), x => x[0]) + '</div><div><small>Player 2</small>' + sw('e1', pieceEmoji().map(x => [x, x]), get('e1'), x => x[0]) + '</div></div>';
      if (st === 'custom') { const nx = EMOJI_WIN.find(e => wins() < e[1]); if (nx) h += '<p class="cs-hint">Win ' + (nx[1] - wins()) + ' more game' + (nx[1] - wins() > 1 ? 's' : '') + ' to unlock ' + nx[0] + '.</p>'; }
      if (st === 'classic' || st === 'custom') {
        h += '<div class="col-cap">Piece colours</div><div class="cs-two"><div><small>Player 1</small>' + sw('c0', [['', 'Auto']].concat(COLORS.map(c => [c, c])), get('c0'), x => x[1] === 'Auto' ? 'Auto' : '<i class="cs-dot" style="background:' + x[1] + '"></i>') + '</div><div><small>Player 2</small>' + sw('c1', [['', 'Auto']].concat(COLORS.map(c => [c, c])), get('c1'), x => x[1] === 'Auto' ? 'Auto' : '<i class="cs-dot" style="background:' + x[1] + '"></i>') + '</div></div>';
        h += '<div class="col-cap">Piece shape</div>' + sw('shape', SHAPES, get('shape'), x => x[1]);
      }
      h += '<div class="col-cap">Board theme</div>' + sw('theme', THEMES, get('theme'), x => '<i class="cs-dot" style="background:' + x[2] + '"></i>' + x[1]);
      h += '<div class="col-cap">Taunt stickers · ' + wins() + ' win' + (wins() === 1 ? '' : 's') + '</div>' + sw('tp', TAUNTS.map(t => [t[0], t]), packOpen(TAUNTS.find(x => x[0] === get('tp')) || TAUNTS[0]) ? get('tp') : 'classic', x => packOpen(x[1]) ? x[1][3][0] + ' ' + esc(x[1][1]) : '🔒 ' + esc(x[1][1]) + ' · ' + x[1][2] + ' wins');
      const LP = (window.VNColBoards && VNColBoards.LPAL) || null;
      if (LP) h += '<div class="col-cap">Ludo colours</div>' + sw('lp', Object.keys(LP).map(id => [id, LP[id]]), get('lp'), x => '<span class="cs-pal">' + [0, 13, 26, 39].map(q => '<i style="background:' + x[1][q] + '"></i>').join('') + '</span>' + esc(x[1].n));
      h += '<div class="col-cap">Mood</div>' + sw('mood', MOODS, get('mood'), x => x[2] + ' ' + x[1]);
      h += '<div class="col-cap">Move effect</div>' + sw('mv', MOVES, get('mv'), x => x[1]);
      h += '<div class="col-cap">Sound pack</div>' + sw('snd', SNDS, get('snd'), x => x[1]);
      h += '<div class="col-cap">Extras</div>' + tog('fx', 'Animations', 'Moods, effects and the win party', on('fx')) + tog('ov', 'Messages on the board', 'Texts float over the board while you play', on('ov')) + tog('emo', 'Quick emoji bar', 'Tap a funny emoji to send it flying', on('emo')) + tog('auto1', 'Auto-play a single move', 'Ludo: if only one move is legal it plays itself', on('auto1')) + (o.settings ? tog('sound', 'Sounds and buzz', 'Move, win and lose', !!o.settings.get('sound')) : '');
      h += '<div class="col-actions"><button type="button" class="col-ghost" data-r="1">Reset looks</button><button type="button" class="col-go" data-x="1">Done</button></div>';
      sh.querySelector('.col-sheet-b').innerHTML = h;
    };
    sh.innerHTML = '<div class="col-sheet-b" role="dialog" aria-label="Make it yours"></div>'; draw();
    (page || D.body).appendChild(sh); requestAnimationFrame(() => sh.classList.add('show'));
    const changed = () => { apply(page); try { o.onChange && o.onChange(); } catch (_) {} };
    sh.addEventListener('click', e => {
      if (e.target === sh || e.target.closest('[data-x]')) return shut();
      if (e.target.closest('[data-r]')) { Object.keys(DEF).forEach(k => { try { localStorage.removeItem('vn_col_' + k); } catch (_) {} }); draw(); return changed(); }
      const t = e.target.closest('.cs-tog'); if (t) { const k = t.dataset.t, v = t.getAttribute('aria-pressed') !== 'true'; if (k === 'sound' && o.settings) o.settings.set('sound', v); else set(k, v ? '1' : '0'); draw(); return changed(); }
      const c = e.target.closest('.cs-chip'); if (!c) return; const k = c.parentNode.dataset.k, v = c.dataset.v;
      if (k === 'tp') { const tp = TAUNTS.find(x => x[0] === v); if (!tp || !packOpen(tp)) { try { window.VNX && VNX.toast ? VNX.toast('Win ' + (tp ? tp[2] - wins() : 0) + ' more game(s) to unlock the ' + (tp ? tp[1] : '') + ' stickers.', 'info') : 0; } catch (_) {} return; } }
      set(k, v); if (k === 'mood' && v !== 'none' && !on('fx')) set('fx', '1');
      draw(); changed();
      if (k === 'snd') sound('home');
      if (k === 'mv' || k === 'set') { try { o.preview && o.preview(); } catch (_) {} }
    });
    sh.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } });
  }

  window.VNColStyle = { glyph, get, set, on, apply, sheet, say, fly, celebrate, sound, isEmojiOnly, funny: FUNNY, get emojiBar() { return bar(); }, bar, wins, addWin, setServerWins, TAUNTS, EMOJI_WIN, SETS, THEMES, MOODS, SNDS, version: 113 };
})();
