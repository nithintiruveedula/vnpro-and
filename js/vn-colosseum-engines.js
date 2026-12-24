/* =========================================================
   VNmessenger v96 — VN Colosseum game engines
   Pure functions only: no DOM, no network. Every state is plain JSON (small, safe to store in Supabase) and every
   game is deterministic: the same state + the same move always gives the same result, so a match can be replayed
   from its moves. Dice come from a seeded counter (state.sd, state.c), never from Math.random.
   The same file runs on the page, inside a Web Worker (AI thinking never blocks taps) and in node (tests).

   Engine shape:  init({n, seed}) -> state     turn(s) -> seat      moves(s) -> [move]
                  apply(s, move) -> new state  (never mutates)      ai(s, level 1..3) -> move
   s.w is null while the game runs, then the winning seat (or -1 for a draw).
========================================================= */
(function (G) {
  'use strict';
  const clone = o => JSON.parse(JSON.stringify(o));
  function h32(a, b) {
    let h = (Math.imul((a >>> 0) ^ 0x9e3779b9, 0x85ebca6b) + Math.imul((b >>> 0) + 0x7f4a7c15, 0xc2b2ae35)) >>> 0;
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
    return h >>> 0;
  }
  const rollN = (seed, k, n) => h32(seed, k) % n;
  const pick = a => a[Math.floor(Math.random() * a.length)];

  /* ------------------------------------------------------------------ Snakes & Ladders */
  const SNL_J = { 1: 38, 4: 14, 9: 31, 21: 42, 28: 84, 36: 44, 51: 67, 71: 91, 80: 100, 16: 6, 47: 26, 49: 11, 56: 53, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 78 };
  const snl = {
    id: 'snl', name: 'Snakes & Ladders', min: 2, max: 4, jumps: SNL_J,
    init: o => ({ n: o.n, p: Array(o.n).fill(0), t: 0, c: 0, sd: o.seed >>> 0, l: null, w: null }),
    turn: s => s.t,
    moves: s => (s.w == null ? [{ k: 'roll' }] : []),
    apply(s0) {
      const s = clone(s0); if (s.w != null) return s;
      const r = 1 + rollN(s.sd, s.c++, 6), from = s.p[s.t]; let to = from + r, via = null;
      if (to > 100) to = from; else if (SNL_J[to]) { via = to; to = SNL_J[to]; }
      s.p[s.t] = to; s.l = { r, f: from, v: via, t: to, s: s.t };
      if (to === 100) s.w = s.t; else if (r !== 6) s.t = (s.t + 1) % s.n;
      return s;
    },
    ai: () => ({ k: 'roll' })
  };

  /* ------------------------------------------------------------------ Ludo (v115: 4 tokens each, all start in the yard; a 6 brings one out) */
  const LUD_SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
  const ludAbs = (s, p, rel) => (s.st[p] + rel) % 52;
  function ludTargets(s, r) {
    const out = [], tk = s.tk[s.t]; let yard = false;
    for (let i = 0; i < tk.length; i++) {
      const q = tk[i]; let np;
      if (q === -1) { if (r !== 6 || yard) continue; yard = true; np = 0; }     // v115: four tokens in the yard are four identical moves, list one
      else if (q === 56) continue; else { np = q + r; if (np > 56) continue; }
      out.push({ k: 'tok', i, to: np });
    }
    return out;
  }
  function ludCaptures(s, p, np) {
    if (np < 0 || np > 50) return [];
    const a = ludAbs(s, p, np); if (LUD_SAFE.indexOf(a) >= 0) return [];
    const hit = [];
    for (let o = 0; o < s.n; o++) if (o !== p) s.tk[o].forEach((q, j) => { if (q >= 0 && q <= 50 && ludAbs(s, o, q) === a) hit.push([o, j]); });
    return hit;
  }
  const ludNext = s => { s.t = (s.t + 1) % s.n; s.r = 0; s.sx = 0; };
  const lud = {
    id: 'lud', name: 'Ludo', min: 2, max: 4,
    init(o) {
      const st = o.n === 2 ? [0, 26] : o.n === 3 ? [0, 13, 26] : [0, 13, 26, 39];
      return { n: o.n, st, tk: st.map(() => [-1, -1, -1, -1]), t: 0, r: 0, sx: 0, c: 0, sd: o.seed >>> 0, l: null, w: null };
    },
    turn: s => s.t,
    moves(s) { if (s.w != null) return []; return s.r === 0 ? [{ k: 'roll' }] : ludTargets(s, s.r); },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null) return s;
      if (mv.k === 'roll') {
        if (s.r !== 0) return s;
        const r = 1 + rollN(s.sd, s.c++, 6); s.l = { r, s: s.t };
        if (r === 6) s.sx++; else s.sx = 0;
        if (s.sx >= 3) { s.l.x = 1; ludNext(s); return s; }                // three sixes in a row: turn lost
        s.r = r;
        if (!ludTargets(s, r).length) { s.l.n = 1; ludNext(s); }           // nothing can move: pass
        return s;
      }
      if (s.r === 0) return s;
      const tk0 = s.tk[s.t]; if (tk0[mv.i] === -1) mv = { k: 'tok', i: tk0.indexOf(-1) };   // v115: tapping any token in the yard brings the first one out
      const t = ludTargets(s, s.r).find(x => x.i === mv.i); if (!t) return s;
      const hit = ludCaptures(s, s.t, t.to), from = s.tk[s.t][mv.i]; hit.forEach(h => { s.tk[h[0]][h[1]] = -1; });
      /* v111: f was overwritten with the new cell (a token's start was lost, so nothing could animate from it). hit = [[seat, token]] */
      s.tk[s.t][mv.i] = t.to; s.l = { r: s.r, s: s.t, i: mv.i, f: from, to: t.to, cap: hit.length };
      if (hit.length) s.l.h = hit;
      if (s.tk[s.t].every(q => q === 56)) { s.w = s.t; s.r = 0; return s; }
      const again = s.r === 6 || hit.length > 0, sx = s.r === 6 ? s.sx : 0;
      s.r = 0; if (again) s.sx = sx; else ludNext(s);
      return s;
    },
    ai(s, lvl) {
      const ms = lud.moves(s); if (ms.length === 1) return ms[0];
      if (lvl <= 1 && Math.random() < 0.5) return pick(ms);
      let best = null, bs = -1e9;
      for (const m of ms) {
        const q = s.tk[s.t][m.i], np = m.to; let sc = Math.random();
        if (ludCaptures(s, s.t, np).length) sc += 100;
        if (np === 56) sc += 80;
        if (q === -1) sc += 60;
        if (np > 50 && np < 56) sc += 35;
        if (np <= 50 && LUD_SAFE.indexOf(ludAbs(s, s.t, np)) >= 0) sc += 25;
        if (q >= 0 && q <= 50 && LUD_SAFE.indexOf(ludAbs(s, s.t, q)) >= 0 && np <= 50 && LUD_SAFE.indexOf(ludAbs(s, s.t, np)) < 0) sc -= 12;
        if (lvl >= 3 && np <= 50) {                                        // avoid landing 1-6 cells in front of an enemy token
          const a = ludAbs(s, s.t, np);
          for (let o = 0; o < s.n; o++) if (o !== s.t) s.tk[o].forEach(z => { if (z >= 0 && z <= 50) { const d = (a - ludAbs(s, o, z) + 52) % 52; if (d >= 1 && d <= 6) sc -= 18; } });
        }
        sc += np * 0.4;
        if (sc > bs) { bs = sc; best = m; }
      }
      return best;
    }
  };

  /* ------------------------------------------------------------------ Drop Four (Connect 4) */
  const C4W = 7, C4H = 6, C4ORDER = [3, 2, 4, 1, 5, 0, 6];
  function c4board(s) { return s.g.map(col => { const a = [-1, -1, -1, -1, -1, -1]; for (let i = 0; i < col.length; i++) a[i] = +col[i]; return a; }); }
  function c4line(b, c, r, p) {
    for (const d of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const cells = [[c, r]];
      for (const sg of [1, -1]) { let x = c + d[0] * sg, y = r + d[1] * sg; while (x >= 0 && x < C4W && y >= 0 && y < C4H && b[x][y] === p) { cells.push([x, y]); x += d[0] * sg; y += d[1] * sg; } }
      if (cells.length >= 4) return cells;
    }
    return null;
  }
  function c4eval(b, p) {
    let sc = 0; const q = 1 - p;
    for (let r = 0; r < C4H; r++) if (b[3][r] === p) sc += 3; else if (b[3][r] === q) sc -= 3;
    for (const d of [[1, 0], [0, 1], [1, 1], [1, -1]]) for (let c = 0; c < C4W; c++) for (let r = 0; r < C4H; r++) {
      const ec = c + 3 * d[0], er = r + 3 * d[1]; if (ec < 0 || ec >= C4W || er < 0 || er >= C4H) continue;
      let m = 0, o = 0; for (let k = 0; k < 4; k++) { const v = b[c + k * d[0]][r + k * d[1]]; if (v === p) m++; else if (v === q) o++; }
      if (m && o) continue; if (m) sc += [0, 1, 5, 25, 0][m]; else if (o) sc -= [0, 1, 5, 30, 0][o];
    }
    return sc;
  }
  function c4neg(b, h, depth, alpha, beta, p) {
    let any = false, best = -1e9;
    for (const c of C4ORDER) {
      if (h[c] >= C4H) continue; any = true;
      b[c][h[c]] = p; h[c]++;
      const won = c4line(b, c, h[c] - 1, p);
      let v;
      if (won) v = 100000 + depth; else if (depth <= 1) v = -c4eval(b, 1 - p); else v = -c4neg(b, h, depth - 1, -beta, -alpha, 1 - p);
      h[c]--; b[c][h[c]] = -1;
      if (v > best) best = v; if (best > alpha) alpha = best; if (alpha >= beta) break;
    }
    return any ? best : 0;
  }
  const c4 = {
    id: 'c4', name: 'Drop Four', min: 2, max: 2,
    init: () => ({ n: 2, g: ['', '', '', '', '', '', ''], t: 0, l: null, w: null, wl: null }),
    turn: s => s.t,
    moves: s => (s.w != null ? [] : s.g.map((c, i) => (c.length < C4H ? { c: i } : null)).filter(Boolean)),
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || s.g[mv.c] == null || s.g[mv.c].length >= C4H) return s;
      s.g[mv.c] += s.t; const r = s.g[mv.c].length - 1; s.l = { c: mv.c, r, s: s.t };
      const win = c4line(c4board(s), mv.c, r, s.t);
      if (win) { s.w = s.t; s.wl = win; } else if (s.g.every(c => c.length >= C4H)) s.w = -1; else s.t = 1 - s.t;
      return s;
    },
    ai(s, lvl) {
      const ms = c4.moves(s).map(m => m.c); if (lvl <= 1 && Math.random() < 0.3) return { c: pick(ms) };
      const b = c4board(s), h = s.g.map(c => c.length), depth = [0, 3, 5, 6][lvl] || 5; let best = null, bv = -1e9;
      for (const c of C4ORDER) {
        if (h[c] >= C4H) continue; b[c][h[c]] = s.t; h[c]++;
        const won = c4line(b, c, h[c] - 1, s.t); let v = won ? 1e6 : -c4neg(b, h, depth - 1, -1e9, 1e9, 1 - s.t);
        h[c]--; b[c][h[c]] = -1; v += Math.random() * (lvl <= 1 ? 40 : 0.5);
        if (v > bv) { bv = v; best = c; }
      }
      return { c: best };
    }
  };

  /* ------------------------------------------------------------------ Ultimate Tic-Tac-Toe */
  const T3 = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  function t3win(str, ch) { return T3.some(l => str[l[0]] === ch && str[l[1]] === ch && str[l[2]] === ch); }
  const utt = {
    id: 'utt', name: 'Ultimate Tic-Tac-Toe', min: 2, max: 2,
    init: () => ({ n: 2, b: Array(9).fill('.........'), bw: '.........', f: -1, t: 0, l: null, w: null }),
    turn: s => s.t,
    moves(s) {
      if (s.w != null) return [];
      const out = [], boards = s.f >= 0 && s.bw[s.f] === '.' ? [s.f] : [0, 1, 2, 3, 4, 5, 6, 7, 8].filter(i => s.bw[i] === '.');
      for (const b of boards) for (let c = 0; c < 9; c++) if (s.b[b][c] === '.') out.push({ b, c });
      return out;
    },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || s.b[mv.b][mv.c] !== '.') return s;
      const ch = s.t === 0 ? 'X' : 'O', row = s.b[mv.b]; s.b[mv.b] = row.slice(0, mv.c) + ch + row.slice(mv.c + 1);
      if (s.bw[mv.b] === '.') { const r = t3win(s.b[mv.b], ch) ? ch : (s.b[mv.b].indexOf('.') < 0 ? 'D' : '.'); if (r !== '.') s.bw = s.bw.slice(0, mv.b) + r + s.bw.slice(mv.b + 1); }
      s.l = { b: mv.b, c: mv.c, s: s.t };
      if (t3win(s.bw, ch)) s.w = s.t;
      else if (s.bw.indexOf('.') < 0) { const x = (s.bw.match(/X/g) || []).length, o = (s.bw.match(/O/g) || []).length; s.w = x === o ? -1 : x > o ? 0 : 1; }
      else { s.f = s.bw[mv.c] === '.' ? mv.c : -1; s.t = 1 - s.t; }
      return s;
    },
    ai(s, lvl) {
      const ms = utt.moves(s); if (lvl <= 1 && Math.random() < 0.35) return pick(ms);
      const depth = [0, 1, 3, 4][lvl] || 3; let best = [], bv = -1e9;
      for (const m of ms) { const v = -uttNeg(utt.apply(s, m), depth - 1, -1e9, 1e9, s.t); if (v > bv + 1e-9) { bv = v; best = [m]; } else if (Math.abs(v - bv) < 1e-9) best.push(m); }
      return pick(best);
    }
  };
  function uttEval(s, me) {   // from `me` point of view
    const mc = me === 0 ? 'X' : 'O', oc = me === 0 ? 'O' : 'X'; let v = 0;
    for (let i = 0; i < 9; i++) {
      const w = s.bw[i], k = i === 4 ? 1.4 : (i % 2 === 0 ? 1.15 : 1);
      if (w === mc) v += 10 * k; else if (w === oc) v -= 10 * k;
      else if (w === '.') for (const l of T3) { let a = 0, e = 0; for (const x of l) { const z = s.b[i][x]; if (z === mc) a++; else if (z === oc) e++; } if (!e && a) v += a * a * 0.5 * k; else if (!a && e) v -= e * e * 0.5 * k; }
    }
    for (const l of T3) { let a = 0, e = 0; for (const x of l) { if (s.bw[x] === mc) a++; else if (s.bw[x] === oc) e++; } if (!e && a) v += a * a * 6; else if (!a && e) v -= e * e * 6; }
    return v;
  }
  function uttNeg(s, depth, alpha, beta, me) {   // returns the value for the player who is to move at s, evaluated for `me`'s opponent chain
    const mover = s.t;
    if (s.w != null) return s.w === -1 ? 0 : (s.w === 1 - mover ? 1e5 : -1e5);   // a finished game keeps t on the last mover, so the side to move is the other seat
    if (depth <= 0) return uttEval(s, mover);
    let best = -1e9; const ms = utt.moves(s);
    for (const m of ms) {
      const ns = utt.apply(s, m);
      const v = ns.t === mover && ns.w == null ? uttNeg(ns, depth - 1, alpha, beta, me) : -uttNeg(ns, depth - 1, -beta, -alpha, me);
      if (v > best) best = v; if (best > alpha) alpha = best; if (alpha >= beta) break;
    }
    return best;
  }

  /* ------------------------------------------------------------------ Tic-Tac-Toe (classic 3x3, v107) */
  const ttt = {
    id: 'ttt', name: 'Tic-Tac-Toe', min: 2, max: 2,
    init: () => ({ n: 2, b: '.........', t: 0, l: null, w: null, wl: null }),
    turn: s => s.t,
    moves: s => { if (s.w != null) return []; const o = []; for (let i = 0; i < 9; i++) if (s.b[i] === '.') o.push({ i }); return o; },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || !mv || mv.i < 0 || mv.i > 8 || s.b[mv.i] !== '.') return s;
      const ch = s.t === 0 ? 'X' : 'O'; s.b = s.b.slice(0, mv.i) + ch + s.b.slice(mv.i + 1); s.l = { i: mv.i, s: s.t };
      const line = T3.find(l => s.b[l[0]] === ch && s.b[l[1]] === ch && s.b[l[2]] === ch);
      if (line) { s.w = s.t; s.wl = line; } else if (s.b.indexOf('.') < 0) s.w = -1; else s.t = 1 - s.t;
      return s;
    },
    ai(s, lvl) {
      const ms = ttt.moves(s); if (!ms.length) return null;
      if ((lvl <= 1 && Math.random() < 0.5) || (lvl === 2 && Math.random() < 0.12)) return pick(ms);
      let best = [], bv = -1e9; const ch = s.t === 0 ? 'X' : 'O', nx = ch === 'X' ? 'O' : 'X';
      if (s.b === '.........') return pick([{ i: 4 }, { i: 0 }, { i: 2 }, { i: 6 }, { i: 8 }]);
      for (const m of ms) { const v = tttScore(s.b.slice(0, m.i) + ch + s.b.slice(m.i + 1), nx, ch, 1); if (v > bv) { bv = v; best = [m]; } else if (v === bv) best.push(m); }
      return pick(best);
    }
  };
  function tttLine(b, ch) { return T3.some(l => b[l[0]] === ch && b[l[1]] === ch && b[l[2]] === ch); }
  function tttScore(b, turnCh, meCh, d) {   // perfect play on a plain string board, scored for `meCh`; quicker wins and slower losses score higher
    const oth = meCh === 'X' ? 'O' : 'X', prev = turnCh === 'X' ? 'O' : 'X';
    if (tttLine(b, prev)) return prev === meCh ? 10 - d : d - 10;
    if (b.indexOf('.') < 0) return 0;
    let best = turnCh === meCh ? -1e9 : 1e9;
    for (let i = 0; i < 9; i++) if (b[i] === '.') {
      const v = tttScore(b.slice(0, i) + turnCh + b.slice(i + 1), turnCh === 'X' ? 'O' : 'X', meCh, d + 1);
      best = turnCh === meCh ? Math.max(best, v) : Math.min(best, v);
    }
    return best;
  }

  /* ------------------------------------------------------------------ Checkers (8x8, forced captures, flying kings off) */
  const CH_START = (() => { let b = ''; for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) b += (r + c) % 2 === 1 ? (r < 3 ? 'b' : r > 4 ? 'r' : '.') : '.'; return b; })();
  const chOwner = ch => (ch === 'r' || ch === 'R' ? 0 : ch === 'b' || ch === 'B' ? 1 : -1);
  const chKing = ch => ch === 'R' || ch === 'B';
  const chDirs = ch => (chKing(ch) ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] : ch === 'r' ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]]);
  function chJumps(b, pos, ch, path, caps, out) {
    let any = false; const p = chOwner(ch), r = pos >> 3, c = pos & 7;
    for (const d of chDirs(ch)) {
      const r2 = r + 2 * d[0], c2 = c + 2 * d[1]; if (r2 < 0 || r2 > 7 || c2 < 0 || c2 > 7) continue;
      const mid = (r + d[0]) * 8 + c + d[1], to = r2 * 8 + c2;
      if (chOwner(b[mid]) !== 1 - p || caps.indexOf(mid) >= 0 || b[to] !== '.') continue;
      any = true; const np = path.concat(to), nc = caps.concat(mid), promo = !chKing(ch) && ((p === 0 && r2 === 0) || (p === 1 && r2 === 7));
      if (promo) { out.push(np); continue; }
      const sub = []; b[pos] = '.'; const hold = b[to]; b[to] = ch; chJumps(b, to, ch, np, nc, sub); b[to] = hold; b[pos] = ch;
      if (sub.length) sub.forEach(x => out.push(x)); else out.push(np);
    }
    return any;
  }
  function chMoves(str, side) {
    const b = str.split(''), jumps = [], steps = [];
    for (let i = 0; i < 64; i++) {
      const ch = b[i]; if (chOwner(ch) !== side) continue;
      const out = [], tmp = b.slice(); tmp[i] = '.';       // the piece leaves its square while jumping, so it may pass over it again
      chJumps(tmp, i, ch, [i], [], out); out.forEach(p => jumps.push({ p }));
      if (!jumps.length) { const r = i >> 3, c = i & 7; for (const d of chDirs(ch)) { const r2 = r + d[0], c2 = c + d[1]; if (r2 >= 0 && r2 < 8 && c2 >= 0 && c2 < 8 && b[r2 * 8 + c2] === '.') steps.push({ p: [i, r2 * 8 + c2] }); } }
    }
    return jumps.length ? jumps : steps;
  }
  function chApplyBoard(str, mv) {
    const b = str.split(''), ch = b[mv.p[0]]; b[mv.p[0]] = '.'; let cap = 0;
    for (let i = 1; i < mv.p.length; i++) { const a = mv.p[i - 1], z = mv.p[i]; if (Math.abs((z >> 3) - (a >> 3)) === 2) { b[(((a >> 3) + (z >> 3)) >> 1) * 8 + (((a & 7) + (z & 7)) >> 1)] = '.'; cap++; } }
    const last = mv.p[mv.p.length - 1]; let out = ch;
    if (ch === 'r' && (last >> 3) === 0) out = 'R'; else if (ch === 'b' && (last >> 3) === 7) out = 'B';
    b[last] = out; return { b: b.join(''), cap, man: !chKing(ch) };
  }
  const chk = {
    id: 'chk', name: 'Checkers', min: 2, max: 2,
    init: () => ({ n: 2, b: CH_START, t: 0, hm: 0, l: null, w: null }),
    turn: s => s.t,
    moves: s => (s.w != null ? [] : chMoves(s.b, s.t)),
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null) return s;
      const r = chApplyBoard(s.b, mv); s.b = r.b; s.hm = (r.cap || r.man) ? 0 : s.hm + 1; s.l = { p: mv.p, s: s.t, cap: r.cap };
      s.t = 1 - s.t;
      if (!chMoves(s.b, s.t).length) s.w = 1 - s.t; else if (s.hm >= 80) s.w = -1;
      return s;
    },
    ai(s, lvl) {
      const ms = chk.moves(s); if (ms.length === 1) return ms[0]; if (lvl <= 1 && Math.random() < 0.3) return pick(ms);
      const depth = [0, 2, 4, 6][lvl] || 4, lim = Date.now() + (lvl >= 3 ? 1500 : 700); let best = [], bv = -1e9;
      for (const m of ms) {
        const nb = chApplyBoard(s.b, m).b; let v = -chNeg(nb, 1 - s.t, depth - 1, -1e9, 1e9, lim); v += Math.random() * 0.3;
        if (v > bv + 1e-9) { bv = v; best = [m]; } else if (Math.abs(v - bv) < 1e-9) best.push(m);
      }
      return pick(best);
    }
  };
  function chEval(b, side) {
    let v = 0;
    for (let i = 0; i < 64; i++) { const ch = b[i]; if (ch === '.') continue; const o = chOwner(ch), r = i >> 3; let x = chKing(ch) ? 165 : 100 + (o === 0 ? 7 - r : r) * 3; if ((i & 7) === 0 || (i & 7) === 7) x += 2; v += o === side ? x : -x; }
    return v;
  }
  function chNeg(b, side, depth, alpha, beta, lim) {
    if (depth <= 0 || Date.now() > lim) return chEval(b, side);
    const ms = chMoves(b, side); if (!ms.length) return -1e5 - depth;
    let best = -1e9;
    for (const m of ms) { const v = -chNeg(chApplyBoard(b, m).b, 1 - side, depth - 1, -beta, -alpha, lim); if (v > best) best = v; if (best > alpha) alpha = best; if (alpha >= beta) break; }
    return best;
  }

  /* ------------------------------------------------------------------ Reversi */
  const RV_DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const RV_W = [100, -20, 10, 5, 5, 10, -20, 100, -20, -50, -2, -2, -2, -2, -50, -20, 10, -2, -1, -1, -1, -1, -2, 10, 5, -2, -1, -1, -1, -1, -2, 5,
    5, -2, -1, -1, -1, -1, -2, 5, 10, -2, -1, -1, -1, -1, -2, 10, -20, -50, -2, -2, -2, -2, -50, -20, 100, -20, 10, 5, 5, 10, -20, 100];
  function rvFlips(b, i, me) {
    const r = i >> 3, c = i & 7, out = [];
    if (b[i] !== 0) return out;
    for (const d of RV_DIRS) {
      let x = r + d[0], y = c + d[1]; const line = [];
      while (x >= 0 && x < 8 && y >= 0 && y < 8 && b[x * 8 + y] === -me) { line.push(x * 8 + y); x += d[0]; y += d[1]; }
      if (line.length && x >= 0 && x < 8 && y >= 0 && y < 8 && b[x * 8 + y] === me) for (const k of line) out.push(k);
    }
    return out;
  }
  const rvArr = str => Int8Array.from(str, ch => (ch === 'B' ? 1 : ch === 'W' ? -1 : 0));   // black = +1 (seat 0), white = -1 (seat 1)
  const rvStr = a => Array.from(a, v => (v === 1 ? 'B' : v === -1 ? 'W' : '.')).join('');
  const rvList = (b, me) => { const o = []; for (let i = 0; i < 64; i++) if (b[i] === 0 && rvFlips(b, i, me).length) o.push(i); return o; };
  const rvMe = s => (s.t === 0 ? 1 : -1);
  const rev = {
    id: 'rev', name: 'Reversi', min: 2, max: 2,
    init: () => ({ n: 2, b: '...........................WB......BW...........................', t: 0, l: null, w: null }),
    turn: s => s.t,
    moves: s => (s.w != null ? [] : rvList(rvArr(s.b), rvMe(s)).map(i => ({ i }))),
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null) return s;
      const b = rvArr(s.b), me = rvMe(s), fl = rvFlips(b, mv.i, me); if (!fl.length) return s;
      b[mv.i] = me; fl.forEach(k => { b[k] = me; }); s.b = rvStr(b); s.l = { i: mv.i, s: s.t, f: fl };
      const opp = -me; s.t = 1 - s.t;
      if (!rvList(b, opp).length) {
        if (rvList(b, me).length) { s.t = 1 - s.t; s.l.ps = 1; }                    // the other side must pass
        else { let bl = 0, wh = 0; b.forEach(v => { if (v === 1) bl++; else if (v === -1) wh++; }); s.w = bl === wh ? -1 : bl > wh ? 0 : 1; }
      }
      return s;
    },
    ai(s, lvl) {
      const b = rvArr(s.b), me = rvMe(s), ms = rvList(b, me); if (ms.length === 1) return { i: ms[0] };
      if (lvl <= 1 && Math.random() < 0.3) return { i: pick(ms) };
      const depth = [0, 2, 3, 4][lvl] || 3, lim = Date.now() + (lvl >= 3 ? 1500 : 700); let best = ms[0], bv = -1e9;
      for (const i of ms) {
        const nb = Int8Array.from(b), fl = rvFlips(nb, i, me); nb[i] = me; fl.forEach(k => { nb[k] = me; });
        const v = -rvNeg(nb, -me, depth - 1, -1e9, 1e9, lim) + Math.random() * 0.5;
        if (v > bv) { bv = v; best = i; }
      }
      return { i: best };
    }
  };
  function rvEval(b, me) {
    let v = 0, e = 0; for (let i = 0; i < 64; i++) if (b[i]) { v += b[i] * me * RV_W[i]; e++; }
    const mob = rvList(b, me).length - rvList(b, -me).length; return v + mob * 6 + (e > 54 ? (v > 0 ? 40 : -40) : 0);
  }
  function rvNeg(b, me, depth, alpha, beta, lim) {
    if (depth <= 0 || Date.now() > lim) return rvEval(b, me);
    const ms = rvList(b, me);
    if (!ms.length) { if (!rvList(b, -me).length) { let d = 0; for (let i = 0; i < 64; i++) d += b[i]; return d * me * 1000; } return -rvNeg(b, -me, depth - 1, -beta, -alpha, lim); }
    let best = -1e9;
    for (const i of ms) { const nb = Int8Array.from(b), fl = rvFlips(nb, i, me); nb[i] = me; fl.forEach(k => { nb[k] = me; }); const v = -rvNeg(nb, -me, depth - 1, -beta, -alpha, lim); if (v > best) best = v; if (best > alpha) alpha = best; if (alpha >= beta) break; }
    return best;
  }

  /* ------------------------------------------------------------------ Chess (full rules except repetition; promotion defaults to queen) */
  const CS_START = 'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR';
  const CS_VAL = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 0 };
  const CS_PST = {
    p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20]
  };
  const csSide = ch => (ch === '.' ? -1 : ch === ch.toUpperCase() ? 0 : 1);
  const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]], KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const DB = [[-1, -1], [-1, 1], [1, -1], [1, 1]], DR = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  function csAttacked(b, sq, by) {                       // is `sq` attacked by side `by`?
    const r = sq >> 3, c = sq & 7, pc = by === 0 ? 'P' : 'p', nc = by === 0 ? 'N' : 'n', bc = by === 0 ? 'B' : 'b', rc = by === 0 ? 'R' : 'r', qc = by === 0 ? 'Q' : 'q', kc = by === 0 ? 'K' : 'k';
    const pr = by === 0 ? r + 1 : r - 1;
    if (pr >= 0 && pr < 8) { if (c > 0 && b[pr * 8 + c - 1] === pc) return true; if (c < 7 && b[pr * 8 + c + 1] === pc) return true; }
    for (const d of KN) { const x = r + d[0], y = c + d[1]; if (x >= 0 && x < 8 && y >= 0 && y < 8 && b[x * 8 + y] === nc) return true; }
    for (const d of KG) { const x = r + d[0], y = c + d[1]; if (x >= 0 && x < 8 && y >= 0 && y < 8 && b[x * 8 + y] === kc) return true; }
    for (const d of DB) { let x = r + d[0], y = c + d[1]; while (x >= 0 && x < 8 && y >= 0 && y < 8) { const v = b[x * 8 + y]; if (v !== '.') { if (v === bc || v === qc) return true; break; } x += d[0]; y += d[1]; } }
    for (const d of DR) { let x = r + d[0], y = c + d[1]; while (x >= 0 && x < 8 && y >= 0 && y < 8) { const v = b[x * 8 + y]; if (v !== '.') { if (v === rc || v === qc) return true; break; } x += d[0]; y += d[1]; } }
    return false;
  }
  function csPromo(out, f, t) { out.push([f, t, 'q'], [f, t, 'n'], [f, t, 'r'], [f, t, 'b']); }
  function csGen(b, side, cas, ep) {                     // pseudo-legal moves: [from, to, promo?]
    const out = [], K = side === 0 ? 'K' : 'k';
    for (let i = 0; i < 64; i++) {
      const ch = b[i]; if (csSide(ch) !== side) continue; const t = ch.toLowerCase(), r = i >> 3, c = i & 7;
      if (t === 'p') {
        const dir = side === 0 ? -1 : 1, start = side === 0 ? 6 : 1, last = side === 0 ? 0 : 7, r1 = r + dir;
        if (r1 >= 0 && r1 < 8 && b[r1 * 8 + c] === '.') {
          if (r1 === last) csPromo(out, i, r1 * 8 + c); else { out.push([i, r1 * 8 + c]); if (r === start && b[(r + 2 * dir) * 8 + c] === '.') out.push([i, (r + 2 * dir) * 8 + c]); }
        }
        for (const dc of [-1, 1]) { const x = c + dc; if (x < 0 || x > 7 || r1 < 0 || r1 > 7) continue; const to = r1 * 8 + x, tv = b[to];
          if ((tv !== '.' && csSide(tv) === 1 - side) || to === ep) { if (r1 === last) csPromo(out, i, to); else out.push([i, to]); } }
      } else if (t === 'n' || t === 'k') {
        for (const d of (t === 'n' ? KN : KG)) { const x = r + d[0], y = c + d[1]; if (x < 0 || x > 7 || y < 0 || y > 7) continue; const to = x * 8 + y; if (csSide(b[to]) !== side) out.push([i, to]); }
        if (t === 'k') {
          const home = side === 0 ? 60 : 4;
          if (i === home && !csAttacked(b, home, 1 - side)) {
            if (cas.indexOf(side === 0 ? 'K' : 'k') >= 0 && b[home + 1] === '.' && b[home + 2] === '.' && b[home + 3] === (side === 0 ? 'R' : 'r') && !csAttacked(b, home + 1, 1 - side) && !csAttacked(b, home + 2, 1 - side)) out.push([i, home + 2]);
            if (cas.indexOf(side === 0 ? 'Q' : 'q') >= 0 && b[home - 1] === '.' && b[home - 2] === '.' && b[home - 3] === '.' && b[home - 4] === (side === 0 ? 'R' : 'r') && !csAttacked(b, home - 1, 1 - side) && !csAttacked(b, home - 2, 1 - side)) out.push([i, home - 2]);
          }
        }
      } else {
        const dirs = t === 'b' ? DB : t === 'r' ? DR : DB.concat(DR);
        for (const d of dirs) { let x = r + d[0], y = c + d[1]; while (x >= 0 && x < 8 && y >= 0 && y < 8) { const to = x * 8 + y, v = b[to]; if (v === '.') out.push([i, to]); else { if (csSide(v) !== side) out.push([i, to]); break; } x += d[0]; y += d[1]; } }
      }
    }
    return out;
  }
  function csMake(b, m, ep) {                            // -> {b (array copy), ep, capture, pawn}
    const nb = b.slice(), ch = nb[m[0]], t = ch.toLowerCase(), side = csSide(ch); let cap = nb[m[1]] !== '.';
    nb[m[1]] = ch; nb[m[0]] = '.'; let nep = -1;
    if (t === 'p') {
      if (m[1] === ep && !cap) { nb[m[1] + (side === 0 ? 8 : -8)] = '.'; cap = true; }
      if (Math.abs(m[1] - m[0]) === 16) nep = (m[0] + m[1]) >> 1;
      if ((m[1] >> 3) === (side === 0 ? 0 : 7)) { const pr = m[2] || 'q'; nb[m[1]] = side === 0 ? pr.toUpperCase() : pr; }
    } else if (t === 'k' && Math.abs(m[1] - m[0]) === 2) {
      if (m[1] > m[0]) { nb[m[0] + 1] = nb[m[0] + 3]; nb[m[0] + 3] = '.'; } else { nb[m[0] - 1] = nb[m[0] - 4]; nb[m[0] - 4] = '.'; }
    }
    return { b: nb, ep: nep, cap, pawn: t === 'p' };
  }
  const csKing = (b, side) => b.indexOf(side === 0 ? 'K' : 'k');
  function csCas(cas, b, m) {
    let c = cas; const rm = (x) => { c = c.replace(x, ''); };
    const ch = b[m[0]]; if (ch === 'K') { rm('K'); rm('Q'); } if (ch === 'k') { rm('k'); rm('q'); }
    for (const sq of [m[0], m[1]]) { if (sq === 63) rm('K'); if (sq === 56) rm('Q'); if (sq === 7) rm('k'); if (sq === 0) rm('q'); }
    return c;
  }
  function csLegal(s) {
    const b = s.b.split(''), out = [], cas = s.c, ep = s.e;
    for (const m of csGen(b, s.t, cas, ep)) { const r = csMake(b, m, ep), k = csKing(r.b, s.t); if (k >= 0 && !csAttacked(r.b, k, 1 - s.t)) out.push(m); }
    return out;
  }
  const csToMv = m => (m[2] ? { f: m[0], t: m[1], p: m[2] } : { f: m[0], t: m[1] });
  function csInsufficient(b) {
    const pcs = b.filter(x => x !== '.' && x.toLowerCase() !== 'k'); if (!pcs.length) return true;
    return pcs.length === 1 && 'bnBN'.indexOf(pcs[0]) >= 0;
  }
  const chs = {
    id: 'chs', name: 'Chess', min: 2, max: 2,
    init: () => ({ n: 2, b: CS_START, t: 0, c: 'KQkq', e: -1, hm: 0, l: null, w: null, ck: false, why: null }),
    turn: s => s.t,
    moves: s => (s.w != null ? [] : csLegal(s).map(csToMv)),
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null) return s;
      const legal = csLegal(s), m = legal.find(x => x[0] === mv.f && x[1] === mv.t && (!x[2] || (x[2] === (mv.p || 'q')))) || null; if (!m) return s;
      const mm = m[2] ? [m[0], m[1], mv.p || 'q'] : m, b = s.b.split(''), r = csMake(b, mm, s.e);
      s.c = csCas(s.c, b, mm); s.e = r.ep; s.hm = (r.cap || r.pawn) ? 0 : s.hm + 1; s.b = r.b.join(''); s.l = { f: mm[0], t: mm[1], s: s.t, cap: r.cap }; s.t = 1 - s.t;
      const k = csKing(r.b, s.t); s.ck = k >= 0 && csAttacked(r.b, k, 1 - s.t);
      if (!csLegal(s).length) { if (s.ck) { s.w = 1 - s.t; s.why = 'mate'; } else { s.w = -1; s.why = 'stalemate'; } }
      else if (s.hm >= 100) { s.w = -1; s.why = '50'; } else if (csInsufficient(r.b)) { s.w = -1; s.why = 'material'; }
      return s;
    },
    ai(s, lvl) {
      const legal = csLegal(s); if (legal.length === 1) return csToMv(legal[0]);
      const maxD = [0, 2, 3, 4][lvl] || 3, lim = Date.now() + [0, 350, 900, 1800][lvl];
      const b = s.b.split(''); let bestMove = legal[0];
      const order = legal.map(m => { const v = b[m[1]] === '.' ? 0 : 10 * CS_VAL[b[m[1]].toLowerCase()] - CS_VAL[b[m[0]].toLowerCase()]; return [v + (m[2] ? 800 : 0), m]; }).sort((x, y) => y[0] - x[0]).map(x => x[1]);
      for (let d = 1; d <= maxD; d++) {
        let cur = null, cv = -1e9, done = true;
        for (const m of order) {
          if (Date.now() > lim && d > 1) { done = false; break; }
          const r = csMake(b, m, s.e); const v = -csNeg(r.b, 1 - s.t, csCas(s.c, b, m), r.ep, d - 1, -1e9, 1e9, lim) + (lvl <= 1 ? Math.random() * 60 : Math.random() * 3);
          if (v > cv) { cv = v; cur = m; }
        }
        if (done && cur) bestMove = cur; else break;
      }
      return csToMv(bestMove);
    }
  };
  function csEval(b, side) {
    let v = 0;
    for (let i = 0; i < 64; i++) {
      const ch = b[i]; if (ch === '.') continue; const sd = csSide(ch), t = ch.toLowerCase();
      v += (sd === side ? 1 : -1) * (CS_VAL[t] + CS_PST[t === 'r' || t === 'q' ? 'b' : t][sd === 0 ? i : (7 - (i >> 3)) * 8 + (i & 7)] * (t === 'r' || t === 'q' ? 0 : 1));
    }
    return v;
  }
  function csNeg(b, side, cas, ep, depth, alpha, beta, lim) {
    if (depth <= 0) return csQuiet(b, side, ep, alpha, beta, 3);
    if (Date.now() > lim) return csEval(b, side);
    const ms = csGen(b, side, cas, ep); let best = -1e9, any = false;
    ms.sort((x, y) => (b[y[1]] === '.' ? 0 : 10 * CS_VAL[b[y[1]].toLowerCase()]) - (b[x[1]] === '.' ? 0 : 10 * CS_VAL[b[x[1]].toLowerCase()]));
    for (const m of ms) {
      if (b[m[1]].toLowerCase() === 'k') return 1e5 + depth;                  // the last move left a king hanging (illegal): huge score for the side to move
      const r = csMake(b, m, ep), k = csKing(r.b, side); if (k < 0 || csAttacked(r.b, k, 1 - side)) continue;
      any = true; const v = -csNeg(r.b, 1 - side, csCas(cas, b, m), r.ep, depth - 1, -beta, -alpha, lim);
      if (v > best) best = v; if (best > alpha) alpha = best; if (alpha >= beta) break;
    }
    if (!any) { const k = csKing(b, side); return k >= 0 && csAttacked(b, k, 1 - side) ? -1e5 - depth : 0; }
    return best;
  }
  function csQuiet(b, side, ep, alpha, beta, left) {
    const stand = csEval(b, side); if (left <= 0 || stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const caps = csGen(b, side, '', ep).filter(m => b[m[1]] !== '.').sort((x, y) => CS_VAL[b[y[1]].toLowerCase()] - CS_VAL[b[x[1]].toLowerCase()]);
    for (const m of caps) {
      if (b[m[1]].toLowerCase() === 'k') return 1e5;
      const r = csMake(b, m, ep), k = csKing(r.b, side); if (k < 0 || csAttacked(r.b, k, 1 - side)) continue;
      const v = -csQuiet(r.b, 1 - side, r.ep, -beta, -alpha, left - 1); if (v >= beta) return v; if (v > alpha) alpha = v;
    }
    return alpha;
  }

  /* ------------------------------------------------------------------ Flip Duel (memory) */
  const flp = {
    id: 'flp', name: 'Flip Duel', min: 2, max: 2,
    init(o) {
      const a = []; for (let i = 0; i < 16; i++) a.push(String.fromCharCode(48 + (i >> 1)));
      for (let i = 15; i > 0; i--) { const j = rollN(o.seed >>> 0, i, i + 1), t = a[i]; a[i] = a[j]; a[j] = t; }
      return { n: 2, d: a.join(''), m: Array(16).fill(-1), u: [], sn: [], t: 0, sc: [0, 0], l: null, w: null };
    },
    turn: s => s.t,
    moves(s) { if (s.w != null) return []; const o = []; for (let i = 0; i < 16; i++) if (s.m[i] < 0 && s.u.indexOf(i) < 0) o.push({ c: i }); if (s.u.length === 2) for (const x of s.u) if (s.m[x] < 0) o.push({ c: x }); return o; },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || s.m[mv.c] !== -1) return s;
      if (s.u.length === 2) s.u = []; else if (s.u.indexOf(mv.c) >= 0) return s;
      s.u.push(mv.c); if (s.sn.indexOf(mv.c) < 0) s.sn.push(mv.c); s.l = { c: mv.c, s: s.t, ok: 0 };
      if (s.u.length === 2) {
        const a = s.u[0], b = s.u[1];
        if (s.d[a] === s.d[b]) { s.m[a] = s.m[b] = s.t; s.sc[s.t]++; s.l.ok = 1; s.u = []; if (s.m.every(v => v >= 0)) s.w = s.sc[0] === s.sc[1] ? -1 : s.sc[0] > s.sc[1] ? 0 : 1; }
        else s.t = 1 - s.t;
      }
      return s;
    },
    ai(s, lvl) {
      const p = [0, 0.55, 0.85, 1][lvl] || 0.8, free = []; for (let i = 0; i < 16; i++) if (s.m[i] < 0) free.push(i);
      const known = s.sn.filter(i => s.m[i] < 0 && Math.random() < p), first = s.u.length === 1 ? s.u[0] : -1;
      if (first >= 0) { const mate = known.find(i => i !== first && s.d[i] === s.d[first]); if (mate != null) return { c: mate }; }
      else { for (const i of known) { const j = known.find(x => x !== i && s.d[x] === s.d[i]); if (j != null) return { c: i }; } }
      const unseen = free.filter(i => s.sn.indexOf(i) < 0 && i !== first); if (unseen.length) return { c: pick(unseen) };
      return { c: pick(flp.moves(s)).c };
    }
  };

  /* ------------------------------------------------------------------ Battle Pack: Dice Duel (push your luck to 50) and Stick Duel (take 1-3, last stick loses) */
  const ddu = {
    id: 'ddu', name: 'Dice Duel', min: 2, max: 4,
    init: o => ({ n: o.n, sc: Array(o.n).fill(0), tu: 0, t: 0, c: 0, sd: o.seed >>> 0, l: null, w: null }),
    turn: s => s.t,
    moves: s => (s.w != null ? [] : s.tu > 0 ? [{ k: 'roll' }, { k: 'hold' }] : [{ k: 'roll' }]),
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null) return s;
      if (mv.k === 'hold') { if (s.tu <= 0) return s; s.sc[s.t] += s.tu; s.l = { k: 'hold', s: s.t, v: s.tu }; s.tu = 0; if (s.sc[s.t] >= 50) s.w = s.t; else s.t = (s.t + 1) % s.n; return s; }
      const r = 1 + rollN(s.sd, s.c++, 6); s.l = { k: 'roll', r, s: s.t };
      if (r === 1) { s.tu = 0; s.t = (s.t + 1) % s.n; } else { s.tu += r; if (s.sc[s.t] + s.tu >= 50) { s.sc[s.t] += s.tu; s.tu = 0; s.w = s.t; } }
      return s;
    },
    ai(s, lvl) {
      const lim = [0, 12, 20, 0][lvl]; if (s.tu <= 0) return { k: 'roll' };
      if (lvl >= 3) { const lead = Math.max.apply(null, s.sc) - s.sc[s.t], goal = lead > 15 ? 28 : lead < -15 ? 15 : 21; return s.tu >= goal || s.sc[s.t] + s.tu >= 50 ? { k: 'hold' } : { k: 'roll' }; }
      return s.tu >= lim ? { k: 'hold' } : { k: 'roll' };
    }
  };
  const stk = {
    id: 'stk', name: 'Stick Duel', min: 2, max: 2,
    init: () => ({ n: 2, p: 21, t: 0, l: null, w: null }),
    turn: s => s.t,
    moves: s => (s.w != null ? [] : [1, 2, 3].filter(k => k <= s.p).map(k => ({ n: k }))),
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || mv.n < 1 || mv.n > 3 || mv.n > s.p) return s;
      s.p -= mv.n; s.l = { n: mv.n, s: s.t }; if (s.p === 0) s.w = 1 - s.t; else s.t = 1 - s.t; return s;
    },
    ai(s, lvl) {
      const ms = stk.moves(s), good = (s.p - 1) % 4;
      if (good >= 1 && good <= 3 && good <= s.p && (lvl >= 3 || (lvl === 2 && Math.random() < 0.75))) return { n: good };
      return pick(ms);
    }
  };

  /* ------------------------------------------------------------------ Gomoku (11x11, five in a row, v107) */
  const GN = 11;
  function gmLine(b, i, ch) {   // returns the winning run (array of cells) through cell i, or null
    const r = (i / GN) | 0, c = i % GN;
    for (const d of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const run = [i];
      for (const sg of [1, -1]) for (let k = 1; k < 5; k++) { const rr = r + d[0] * k * sg, cc = c + d[1] * k * sg; if (rr < 0 || rr >= GN || cc < 0 || cc >= GN || b[rr * GN + cc] !== ch) break; run.push(rr * GN + cc); }
      if (run.length >= 5) return run;
    }
    return null;
  }
  function gmScore(b, i, ch) {   // how good cell i is for `ch`: own lines + blocking
    const r = (i / GN) | 0, c = i % GN; let v = 0;
    for (const d of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      let n = 1, open = 0;
      for (const sg of [1, -1]) { let k = 1; while (k < 5) { const rr = r + d[0] * k * sg, cc = c + d[1] * k * sg; if (rr < 0 || rr >= GN || cc < 0 || cc >= GN || b[rr * GN + cc] !== ch) break; n++; k++; } const rr = r + d[0] * k * sg, cc = c + d[1] * k * sg; if (rr >= 0 && rr < GN && cc >= 0 && cc < GN && b[rr * GN + cc] === '.') open++; }
      v += n >= 5 ? 1e6 : n === 4 ? (open === 2 ? 50000 : open === 1 ? 4000 : 0) : n === 3 ? (open === 2 ? 1500 : open === 1 ? 120 : 0) : n === 2 ? (open === 2 ? 80 : open === 1 ? 10 : 0) : 1;
    }
    return v;
  }
  const gmk = {
    id: 'gmk', name: 'Gomoku', min: 2, max: 2,
    init: () => ({ n: 2, b: '.'.repeat(GN * GN), t: 0, l: null, w: null, wl: null, k: 0 }),
    turn: s => s.t,
    moves(s) { if (s.w != null) return []; const o = []; for (let i = 0; i < GN * GN; i++) if (s.b[i] === '.') o.push({ i }); return o; },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || !mv || !(mv.i >= 0 && mv.i < GN * GN) || s.b[mv.i] !== '.') return s;
      const ch = s.t === 0 ? 'X' : 'O'; s.b = s.b.slice(0, mv.i) + ch + s.b.slice(mv.i + 1); s.l = { i: mv.i, s: s.t }; s.k++;
      const run = gmLine(s.b, mv.i, ch);
      if (run) { s.w = s.t; s.wl = run; } else if (s.k >= GN * GN) s.w = -1; else s.t = 1 - s.t;
      return s;
    },
    ai(s, lvl) {
      const me = s.t === 0 ? 'X' : 'O', op = me === 'X' ? 'O' : 'X', ms = gmk.moves(s); if (!ms.length) return null;
      if (s.k === 0) return { i: (GN * GN - 1) / 2 };
      if (lvl <= 1 && Math.random() < 0.3) { const near = ms.filter(m => { const r = (m.i / GN) | 0, c = m.i % GN; for (let a = -1; a <= 1; a++) for (let d = -1; d <= 1; d++) { const rr = r + a, cc = c + d; if (rr >= 0 && rr < GN && cc >= 0 && cc < GN && s.b[rr * GN + cc] !== '.') return true; } return false; }); return pick(near.length ? near : ms); }
      let best = [], bv = -1;
      for (const m of ms) {
        const r = (m.i / GN) | 0, c = m.i % GN; let near = false;
        for (let a = -2; a <= 2 && !near; a++) for (let d = -2; d <= 2; d++) { const rr = r + a, cc = c + d; if (rr >= 0 && rr < GN && cc >= 0 && cc < GN && s.b[rr * GN + cc] !== '.') { near = true; break; } }
        if (!near) continue;
        const mine = gmScore(s.b, m.i, me), theirs = gmScore(s.b, m.i, op), v = mine * (lvl >= 3 ? 1.05 : 1) + theirs * (lvl >= 2 ? 0.95 : 0.6) + Math.random() * 0.5;
        if (v > bv) { bv = v; best = [m]; } else if (v === bv) best.push(m);
      }
      return best.length ? pick(best) : pick(ms);
    }
  };

  /* ------------------------------------------------------------------ Mancala / Kalah (6 pits, 4 seeds each, v107) */
  /* p = [pit0..pit5, store0, pit0..pit5, store1]; seat 0 owns 0-5 (store 6), seat 1 owns 7-12 (store 13); sowing runs 0 -> 13 -> 0 */
  const mnc = {
    id: 'mnc', name: 'Mancala', min: 2, max: 2,
    init: () => ({ n: 2, p: [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0], t: 0, l: null, w: null }),
    turn: s => s.t,
    moves(s) { if (s.w != null) return []; const o = []; for (let k = 0; k < 6; k++) if (s.p[s.t * 7 + k] > 0) o.push({ i: k }); return o; },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || !mv || !(mv.i >= 0 && mv.i < 6)) return s;
      const me = s.t, own = me * 7, store = own + 6, skip = me === 0 ? 13 : 6; let pos = own + mv.i, n = s.p[pos]; if (n <= 0) return s;
      s.p[pos] = 0; let cap = 0;
      while (n > 0) { pos = (pos + 1) % 14; if (pos === skip) continue; s.p[pos]++; n--; }
      let extra = pos === store;
      if (!extra && pos >= own && pos < own + 6 && s.p[pos] === 1) { const opp = 12 - pos; if (s.p[opp] > 0) { cap = s.p[opp] + 1; s.p[store] += cap; s.p[opp] = 0; s.p[pos] = 0; } }
      s.l = { i: mv.i, s: me, x: extra ? 1 : 0, c: cap, e: pos };
      const side0 = s.p.slice(0, 6).every(v => v === 0), side1 = s.p.slice(7, 13).every(v => v === 0);
      if (side0 || side1) { for (let k = 0; k < 6; k++) { s.p[6] += s.p[k]; s.p[k] = 0; s.p[13] += s.p[7 + k]; s.p[7 + k] = 0; } s.w = s.p[6] === s.p[13] ? -1 : s.p[6] > s.p[13] ? 0 : 1; }
      else if (!extra) s.t = 1 - s.t;
      return s;
    },
    ai(s, lvl) {
      const ms = mnc.moves(s); if (!ms.length) return null; if (lvl <= 1 && Math.random() < 0.4) return pick(ms);
      const depth = [0, 2, 4, 6][lvl] || 4, me = s.t; let best = [], bv = -1e9;
      for (const m of ms) { const v = mncSearch(mnc.apply(s, m), depth - 1, -1e9, 1e9, me); if (v > bv) { bv = v; best = [m]; } else if (v === bv) best.push(m); }
      return pick(best);
    }
  };
  function mncSearch(s, d, a, b, me) {
    if (s.w != null) return s.w === -1 ? 0 : s.w === me ? 1000 + (s.p[me * 7 + 6] - s.p[(1 - me) * 7 + 6]) : -1000 - (s.p[(1 - me) * 7 + 6] - s.p[me * 7 + 6]);
    if (d <= 0) return s.p[me * 7 + 6] - s.p[(1 - me) * 7 + 6];
    const ms = mnc.moves(s), max = s.t === me; let best = max ? -1e9 : 1e9;
    for (const m of ms) { const v = mncSearch(mnc.apply(s, m), d - 1, a, b, me); if (max) { if (v > best) best = v; if (best > a) a = best; } else { if (v < best) best = v; if (best < b) b = best; } if (a >= b) break; }
    return best;
  }

  /* ------------------------------------------------------------------ Dots and Boxes (4x4 boxes, v107) */
  /* h: 5 rows x 4 cols horizontal lines (index r*4+c); v: 4 rows x 5 cols vertical lines (index r*5+c); bx: owner per box ('.', '0', '1'); sc = scores */
  const DBN = 4;
  const dbBoxSides = (s, r, c) => [s.h[r * DBN + c], s.h[(r + 1) * DBN + c], s.v[r * (DBN + 1) + c], s.v[r * (DBN + 1) + c + 1]].filter(x => x === '1').length;
  const dbAffected = (k, i) => {   // boxes touched by a line
    const out = []; if (k === 'h') { const r = (i / DBN) | 0, c = i % DBN; if (r > 0) out.push([r - 1, c]); if (r < DBN) out.push([r, c]); }
    else { const r = (i / (DBN + 1)) | 0, c = i % (DBN + 1); if (c > 0) out.push([r, c - 1]); if (c < DBN) out.push([r, c]); }
    return out;
  };
  const dbl = {
    id: 'dbl', name: 'Dots and Boxes', min: 2, max: 2,
    init: () => ({ n: 2, h: '0'.repeat(DBN * (DBN + 1)), v: '0'.repeat(DBN * (DBN + 1)), bx: '.'.repeat(DBN * DBN), sc: [0, 0], t: 0, l: null, w: null }),
    turn: s => s.t,
    moves(s) { if (s.w != null) return []; const o = []; for (let i = 0; i < s.h.length; i++) if (s.h[i] === '0') o.push({ k: 'h', i }); for (let i = 0; i < s.v.length; i++) if (s.v[i] === '0') o.push({ k: 'v', i }); return o; },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || !mv || (mv.k !== 'h' && mv.k !== 'v')) return s;
      const key = mv.k; if (!(mv.i >= 0 && mv.i < s[key].length) || s[key][mv.i] !== '0') return s;
      s[key] = s[key].slice(0, mv.i) + '1' + s[key].slice(mv.i + 1); let got = 0; const won = [];
      dbAffected(key, mv.i).forEach(([r, c]) => { if (s.bx[r * DBN + c] === '.' && dbBoxSides(s, r, c) === 4) { s.bx = s.bx.slice(0, r * DBN + c) + s.t + s.bx.slice(r * DBN + c + 1); s.sc[s.t]++; got++; won.push(r * DBN + c); } });
      s.l = { k: key, i: mv.i, s: s.t, g: got, b: won };
      if (s.bx.indexOf('.') < 0) s.w = s.sc[0] === s.sc[1] ? -1 : s.sc[0] > s.sc[1] ? 0 : 1; else if (!got) s.t = 1 - s.t;
      return s;
    },
    ai(s, lvl) {
      const ms = dbl.moves(s); if (!ms.length) return null; if (lvl <= 1 && Math.random() < 0.35) return pick(ms);
      const takes = [], safe = [], third = [];
      for (const m of ms) {
        const aff = dbAffected(m.k, m.i); let takesBox = false, makesThird = false;
        aff.forEach(([r, c]) => { const sd = dbBoxSides(s, r, c); if (s.bx[r * DBN + c] === '.') { if (sd === 3) takesBox = true; else if (sd === 2) makesThird = true; } });
        (takesBox ? takes : makesThird ? third : safe).push(m);
      }
      if (takes.length) return pick(takes);
      if (safe.length) return pick(safe);
      if (lvl <= 1) return pick(ms);
      let best = [], bv = 1e9;   // forced to give boxes: give away the fewest
      for (const m of third) { let n = 0; const t = dbl.apply(s, m); for (const m2 of dbl.moves(t)) { const aff = dbAffected(m2.k, m2.i); if (aff.some(([r, c]) => t.bx[r * DBN + c] === '.' && dbBoxSides(t, r, c) === 3)) n++; } if (n < bv) { bv = n; best = [m]; } else if (n === bv) best.push(m); }
      return pick(best.length ? best : ms);
    }
  };

  /* ------------------------------------------------------------------ registry + helpers */
  /* ------------------------------------------------------------------ v108: Rock Paper Scissors (hidden picks)
     The match state is readable by both players, so a pick can never simply sit in it. Each round is three moves:
       1. the FIRST seat commits to a pick by writing only its SHA-256 fingerprint  {k:'c', h}
       2. the SECOND seat picks (it sees nothing but the fingerprint)               {k:'p', x}
       3. the first seat reveals pick + secret; everyone re-checks the fingerprint   {k:'r', x, s}
     A reveal that does not match its fingerprint loses the round. The first seat alternates every round. */
  function sha256(str) {
    const P = []; for (let n = 2; P.length < 64; n++) { let ok = 1; for (const p of P) { if (p * p > n) break; if (n % p === 0) { ok = 0; break; } } if (ok) P.push(n); }
    const K = P.map(p => Math.floor((Math.cbrt(p) % 1) * 4294967296)), H = P.slice(0, 8).map(p => Math.floor((Math.sqrt(p) % 1) * 4294967296));
    const b = []; for (let i = 0; i < str.length; i++) b.push(str.charCodeAt(i) & 255);
    const bits = b.length * 8; b.push(0x80); while (b.length % 64 !== 56) b.push(0);
    const hi = Math.floor(bits / 4294967296), lo = bits >>> 0;
    [hi, lo].forEach(v => { b.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); });
    const rr = (x, n) => (x >>> n) | (x << (32 - n)), w = new Array(64);
    for (let o = 0; o < b.length; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = (b[o + i * 4] << 24) | (b[o + i * 4 + 1] << 16) | (b[o + i * 4 + 2] << 8) | b[o + i * 4 + 3];
      for (let i = 16; i < 64; i++) { const a = w[i - 15], c = w[i - 2]; w[i] = (w[i - 16] + (rr(a, 7) ^ rr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rr(c, 17) ^ rr(c, 19) ^ (c >>> 10))) | 0; }
      let [a, c, d, e, f, g, h, k] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (k + (rr(f, 6) ^ rr(f, 11) ^ rr(f, 25)) + ((f & g) ^ (~f & h)) + K[i] + w[i]) | 0, t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & c) ^ (a & d) ^ (c & d))) | 0;
        k = h; h = g; g = f; f = (e + t1) | 0; e = d; d = c; c = a; a = (t1 + t2) | 0;
      }
      [a, c, d, e, f, g, h, k].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
    }
    return H.map(v => ('00000000' + (v >>> 0).toString(16)).slice(-8)).join('');
  }
  const RBEAT = { 0: [2, 3], 1: [0, 4], 2: [1, 3], 3: [1, 4], 4: [0, 2] };      // 0 rock 1 paper 2 scissors 3 lizard 4 spock: each beats two
  const rpsK = s => (s.o && s.o.v === 'ls' ? 5 : 3);
  const rpsCmp = (a, b) => (a === b ? 0 : RBEAT[a].indexOf(b) >= 0 ? 1 : -1);
  const rpsHash = (x, nn) => sha256('vn-rps:' + x + ':' + nn);
  const rpsCounter = (x, K) => { for (let y = 0; y < K; y++) if (RBEAT[y].indexOf(x) >= 0) return y; return 0; };
  function rpsBotSecret(s, lvl) {          // the bot's own pick for this round: the same every time it is asked, so its reveal matches its commit
    const K = rpsK(s), me = s.t, opp = 1 - me, theirs = s.hist.map(h => h.a[opp]).filter(v => v != null && v >= 0);
    let x = h32(s.sd, s.r * 7 + 1) % K; const roll = h32(s.sd, s.r * 31 + 9) % 100;
    if (lvl >= 2 && theirs.length >= 2) {
      const cnt = Array(K).fill(0); theirs.forEach(v => { cnt[v]++; }); let top = 0; cnt.forEach((v, i) => { if (v > cnt[top]) top = i; });
      if (lvl === 3 && roll < 62) x = rpsCounter(top, K); else if (lvl === 2 && roll < 34) x = rpsCounter(theirs[theirs.length - 1], K);
    }
    return { x, nn: String(h32(s.sd, s.r * 13 + 5)) };
  }
  const rps = {
    id: 'rps', name: 'Rock Paper Scissors', min: 2, max: 2,
    init: o => { const op = o.o || {}; return { n: 2, o: { best: [3, 5, 7].indexOf(+op.best) >= 0 ? +op.best : 3, v: op.v === 'ls' ? 'ls' : 'rps' }, r: 1, sc: [0, 0], f: 0, ph: 0, c: null, p: null, t: 0, hist: [], l: null, sd: o.seed >>> 0, w: null }; },
    turn: s => s.t,
    moves: () => [],
    valid(s, mv) {
      if (s.w != null || !mv) return false; const K = rpsK(s);
      if (s.ph === 0) return mv.k === 'c' && /^[0-9a-f]{64}$/.test(String(mv.h));
      if (s.ph === 1) return mv.k === 'p' && Number.isInteger(mv.x) && mv.x >= 0 && mv.x < K;
      return mv.k === 'r' && Number.isInteger(mv.x) && mv.x >= -1 && mv.x < K && typeof mv.s === 'string' && mv.s.length > 0 && mv.s.length <= 24;
    },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || !rps.valid(s0, mv)) return s;
      if (s.ph === 0) { s.c = mv.h; s.ph = 1; s.t = 1 - s.f; s.l = { k: 'c', s: s.f }; return s; }
      if (s.ph === 1) { s.p = mv.x; s.ph = 2; s.t = s.f; s.l = { k: 'p', s: 1 - s.f }; return s; }
      const first = s.f, second = 1 - first, ok = mv.x >= 0 && rpsHash(mv.x, mv.s) === s.c, a = ok ? mv.x : -1, b = s.p, pick = [null, null];
      pick[first] = a; pick[second] = b;
      let win = -1; if (!ok) win = second; else { const c = rpsCmp(a, b); win = c === 1 ? first : c === -1 ? second : -1; }
      s.hist.push({ r: s.r, a: pick, w: win, f: !ok ? 1 : 0 }); if (s.hist.length > 14) s.hist.shift();
      s.l = { k: 'r', r: s.r, a: pick, w: win, forfeit: !ok };
      if (win >= 0) s.sc[win]++;
      const need = (s.o.best + 1) / 2;
      if (win >= 0 && s.sc[win] >= need) { s.w = win; s.ph = 0; s.c = null; s.p = null; return s; }
      if (s.r >= 20) { s.w = s.sc[0] === s.sc[1] ? -1 : s.sc[0] > s.sc[1] ? 0 : 1; return s; }
      s.r++; s.f = 1 - s.f; s.ph = 0; s.c = null; s.p = null; s.t = s.f; return s;
    },
    ai(s, lvl) {
      const K = rpsK(s);
      if (s.ph === 0) { const sec = rpsBotSecret(s, lvl); return { k: 'c', h: rpsHash(sec.x, sec.nn) }; }
      if (s.ph === 1) {
        const opp = 1 - s.t, theirs = s.hist.map(h => h.a[opp]).filter(v => v != null && v >= 0); let x = Math.floor(Math.random() * K);
        if (lvl >= 2 && theirs.length >= 2 && Math.random() < (lvl === 3 ? 0.55 : 0.3)) { const cnt = Array(K).fill(0); theirs.forEach(v => { cnt[v]++; }); let top = 0; cnt.forEach((v, i) => { if (v > cnt[top]) top = i; }); x = rpsCounter(top, K); }
        return { k: 'p', x };
      }
      const sec = rpsBotSecret(s, lvl); return { k: 'r', x: sec.x, s: sec.nn };
    }
  };

  /* ------------------------------------------------------------------ v108: Hex (7x7). Seat 0 joins top to bottom, seat 1 joins left to right. */
  const HX = 7;
  const hxNb = i => { const r = (i / HX) | 0, c = i % HX, o = []; [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, 1], [1, -1]].forEach(d => { const rr = r + d[0], cc = c + d[1]; if (rr >= 0 && rr < HX && cc >= 0 && cc < HX) o.push(rr * HX + cc); }); return o; };
  const HXN = []; for (let i = 0; i < HX * HX; i++) HXN.push(hxNb(i));
  const hxMark = ['A', 'B'];
  function hxPath(b, seat) {      // the winning chain for `seat`, or null
    const ch = hxMark[seat], prev = {}, q = [];
    for (let k = 0; k < HX; k++) { const i = seat === 0 ? k : k * HX; if (b[i] === ch) { prev[i] = -1; q.push(i); } }
    while (q.length) {
      const i = q.shift(), end = seat === 0 ? ((i / HX) | 0) === HX - 1 : i % HX === HX - 1;
      if (end) { const p = []; for (let j = i; j !== -1; j = prev[j]) p.push(j); return p; }
      HXN[i].forEach(j => { if (b[j] === ch && prev[j] === undefined) { prev[j] = i; q.push(j); } });
    }
    return null;
  }
  function hxDist(b, seat) {     // fewest empty cells `seat` still needs (own stones cost 0, empty 1, rival stones block)
    const ch = hxMark[seat], op = hxMark[1 - seat], d = Array(HX * HX).fill(99), done = Array(HX * HX).fill(false);
    for (let k = 0; k < HX; k++) { const i = seat === 0 ? k : k * HX; if (b[i] !== op) d[i] = b[i] === ch ? 0 : 1; }
    for (;;) {
      let u = -1; for (let i = 0; i < HX * HX; i++) if (!done[i] && d[i] < 99 && (u < 0 || d[i] < d[u])) u = i;
      if (u < 0) return 99; done[u] = true;
      if (seat === 0 ? ((u / HX) | 0) === HX - 1 : u % HX === HX - 1) return d[u];
      HXN[u].forEach(j => { if (b[j] !== op) { const nd = d[u] + (b[j] === ch ? 0 : 1); if (nd < d[j]) d[j] = nd; } });
    }
  }
  const hxCanSwap = s => s.pie === 1 && s.w == null && s.t === 1 && !s.sw && s.b.filter(v => v !== '.').length === 1 && s.b.indexOf('A') >= 0;
  const hex = {
    id: 'hex', name: 'Hex', min: 2, max: 2,
    /* v111 pie rule (o.pie, on by default): after the first stone the second seat may play { k: 'swap' }. The stone turns into a
       rival-colour stone on the mirrored cell (the board is symmetric when rows and columns are swapped), so the second seat takes
       over the first seat's opening and the first seat now answers. It stops the first player's edge: a strong opening gets swapped. */
    init: o => ({ n: 2, b: Array(HX * HX).fill('.'), t: 0, pie: o && o.o && o.o.pie === 0 ? 0 : 1, l: null, wl: null, w: null }),
    turn: s => s.t,
    moves(s) {
      if (s.w != null) return [];
      const out = s.b.map((v, i) => (v === '.' ? { i } : null)).filter(Boolean);
      if (hxCanSwap(s)) out.push({ k: 'swap' });
      return out;
    },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null) return s;
      if (mv.k === 'swap') {
        if (!hxCanSwap(s)) return s;
        const i = s.b.indexOf('A'), r = (i / HX) | 0, c = i % HX, j = c * HX + r;
        s.b[i] = '.'; s.b[j] = 'B'; s.l = { i: j, s: 1, sw: 1, from: i }; s.sw = 1; s.t = 0; return s;
      }
      if (s.b[mv.i] !== '.') return s;
      s.b[mv.i] = hxMark[s.t]; s.l = { i: mv.i, s: s.t };
      const p = hxPath(s.b, s.t); if (p) { s.w = s.t; s.wl = p; } else s.t = 1 - s.t; return s;
    },
    ai(s, lvl) {
      const ms = hex.moves(s).filter(m => m.k !== 'swap');
      if (hxCanSwap(s)) {                                          // second seat: take a strong opening, leave a weak one
        const i = s.b.indexOf('A'), cd = Math.abs(((i / HX) | 0) - 3) + Math.abs((i % HX) - 3);
        if (lvl <= 1 ? Math.random() < 0.3 : cd <= 2) return { k: 'swap' };
      } else if (s.pie && s.t === 0 && s.b.every(v => v === '.') && lvl >= 2) {   // first seat with the pie rule: open fairly, not in the middle
        const fair = ms.filter(m => { const cd = Math.abs(((m.i / HX) | 0) - 3) + Math.abs((m.i % HX) - 3); return cd >= 3 && cd <= 4; });
        return pick(fair.length ? fair : ms);
      }
      if (lvl <= 1) return pick(ms);
      const me = s.t, score = (b, m) => { b = b.slice(); b[m] = hxMark[me]; return hxDist(b, 1 - me) - hxDist(b, me); };
      let sc = ms.map(m => { const cd = Math.abs(((m.i / HX) | 0) - 3) + Math.abs((m.i % HX) - 3); return { m, v: score(s.b, m.i) * 10 - cd * 0.3 }; }).sort((a, b) => b.v - a.v);
      if (lvl >= 3) {
        const top = sc.slice(0, 10);
        top.forEach(t => { const b2 = s.b.slice(); b2[t.m.i] = hxMark[me]; if (hxDist(b2, me) === 0) { t.v = 1e6; return; }
          let worst = 1e9; HXN.forEach((_, j) => { if (b2[j] !== '.') return; const b3 = b2.slice(); b3[j] = hxMark[1 - me]; const v = hxDist(b3, 1 - me) - hxDist(b3, me); if (v < worst) worst = v; }); t.v = worst * 10 - t.v * 0.001; });
        top.sort((a, b) => b.v - a.v); return top[0].m;
      }
      return Math.random() < 0.3 ? sc[Math.floor(Math.random() * Math.min(3, sc.length))].m : sc[0].m;
    }
  };

  /* ------------------------------------------------------------------ v108: Three Men's Morris. Place three each, then slide along the lines. */
  const TM_ADJ = [[1, 3, 4], [0, 2, 4], [1, 5, 4], [0, 6, 4], [0, 1, 2, 3, 5, 6, 7, 8], [2, 8, 4], [3, 7, 4], [6, 8, 4], [5, 7, 4]];
  const TM_L = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  const tmCh = ['X', 'O'];
  const tmLine = (b, ch) => TM_L.find(l => b[l[0]] === ch && b[l[1]] === ch && b[l[2]] === ch) || null;
  function tmMoves(s) {
    if (s.w != null) return []; const ch = tmCh[s.t], out = [];
    if (s.pl[s.t] < 3) { s.b.forEach((v, i) => { if (v === '.') out.push({ a: i }); }); return out; }
    s.b.forEach((v, i) => { if (v === ch) TM_ADJ[i].forEach(j => { if (s.b[j] === '.') out.push({ f: i, t: j }); }); }); return out;
  }
  function tmApply(s0, mv) {
    const s = clone(s0); if (s.w != null) return s; const ch = tmCh[s.t];
    if (mv.a != null) { if (s.b[mv.a] !== '.' || s.pl[s.t] >= 3) return s; s.b[mv.a] = ch; s.pl[s.t]++; s.l = { a: mv.a, s: s.t }; }
    else { if (s.b[mv.f] !== ch || s.b[mv.t] !== '.' || TM_ADJ[mv.f].indexOf(mv.t) < 0 || s.pl[s.t] < 3) return s; s.b[mv.f] = '.'; s.b[mv.t] = ch; s.l = { f: mv.f, t: mv.t, s: s.t }; }
    s.ply++; const ln = tmLine(s.b, ch);
    if (ln) { s.w = s.t; s.wl = ln; return s; }
    s.t = 1 - s.t;
    if (s.ply >= 60) { s.w = -1; return s; }
    if (!tmMoves(s).length) { s.w = 1 - s.t; s.l.stuck = 1; }          // a side that cannot move loses
    return s;
  }
  function tmNeg(s, d, al, be) {         // negamax from the side to move; returns a score for that side
    if (s.w != null) return s.w === -1 ? 0 : s.w === s.t ? 1000 + d : -1000 - d;
    if (d === 0) return 0; let best = -1e9;
    for (const m of tmMoves(s)) { const n = tmApply(s, m), v = n.w != null ? (n.w === -1 ? 0 : n.w === s.t ? 1000 + d : -1000 - d) : (n.t === s.t ? tmNeg(n, d - 1, al, be) : -tmNeg(n, d - 1, -be, -al)); if (v > best) best = v; if (best > al) al = best; if (al >= be) break; }
    return best;
  }
  const tmm = {
    id: 'tmm', name: 'Three Men\u2019s Morris', min: 2, max: 2,
    init: () => ({ n: 2, b: Array(9).fill('.'), pl: [0, 0], t: 0, ply: 0, l: null, wl: null, w: null }),
    turn: s => s.t, moves: tmMoves, apply: tmApply,
    ai(s, lvl) {
      const ms = tmMoves(s); if (lvl <= 1 || ms.length === 1) return pick(ms);
      const depth = lvl === 2 ? 2 : 7; let best = -1e9, cand = [];
      ms.forEach(m => { const n = tmApply(s, m), v = n.w != null ? (n.w === -1 ? 0 : n.w === s.t ? 1000 : -1000) : -tmNeg(n, depth - 1, -1e9, 1e9); if (v > best) { best = v; cand = [m]; } else if (v === best) cand.push(m); });
      return pick(cand);
    }
  };

  /* ------------------------------------------------------------------ v109: shared helpers */
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const swFirst = () => 0;          // v113: sides are swapped by seat (migration 042), not by who moves first

  /* ------------------------------------------------------------------ v109: Quick Draw (reaction duel)
     Each seat measures its OWN reaction on its own phone (screen flashes after a random wait, tap as fast as you can). A tap before the
     flash is a false start and loses the round. The seat that goes first in a round writes its result, the other seat answers, then
     both are shown. Reaction times below 80 ms are not humanly possible and count as a false start. */
  const QK_MIN = 80, QK_MAX = 3000;
  const qkd = {
    id: 'qkd', name: 'Quick Draw', min: 2, max: 2,
    init: o => { const op = o.o || {}; return { n: 2, o: { best: [3, 5, 7].indexOf(+op.best) >= 0 ? +op.best : 3 }, r: 1, sc: [0, 0], f: swFirst(o), ph: 0, p: null, t: swFirst(o), hist: [], l: null, sd: o.seed >>> 0, w: null }; },
    turn: s => s.t,
    moves: () => [],
    valid(s, mv) { return !!(s.w == null && mv && mv.k === 't' && (mv.fs === 1 || (Number.isInteger(mv.ms) && mv.ms >= 0 && mv.ms <= QK_MAX))); },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || !qkd.valid(s0, mv)) return s;
      const res = mv.fs === 1 || mv.ms < QK_MIN ? -1 : mv.ms;
      if (s.ph === 0) { s.p = res; s.ph = 1; s.t = 1 - s.f; s.l = { k: 'a', s: s.f }; return s; }
      const first = s.f, second = 1 - first, a = s.p, b = res, pick = [null, null]; pick[first] = a; pick[second] = b;
      let win = -1;
      if (a < 0 && b < 0) win = -1; else if (a < 0) win = second; else if (b < 0) win = first; else win = a < b ? first : b < a ? second : -1;
      s.hist.push({ r: s.r, a: pick, w: win }); if (s.hist.length > 12) s.hist.shift();
      s.l = { k: 'r', r: s.r, a: pick, w: win, fs: [pick[0] < 0, pick[1] < 0] };
      if (win >= 0) s.sc[win]++;
      const need = (s.o.best + 1) / 2;
      s.p = null; s.ph = 0;
      if (win >= 0 && s.sc[win] >= need) { s.w = win; return s; }
      if (s.r >= 15) { s.w = s.sc[0] === s.sc[1] ? -1 : s.sc[0] > s.sc[1] ? 0 : 1; return s; }
      s.r++; s.f = 1 - s.f; s.t = s.f; return s;
    },
    ai(s, lvl) {
      const fsP = lvl <= 1 ? 0.08 : lvl === 2 ? 0.04 : 0.02;
      if (Math.random() < fsP) return { k: 't', fs: 1 };
      const base = lvl <= 1 ? 380 : lvl === 2 ? 270 : 200, span = lvl <= 1 ? 240 : lvl === 2 ? 130 : 70;
      return { k: 't', ms: Math.round(base + Math.random() * span) };
    }
  };

  /* ------------------------------------------------------------------ v109: Battleship (8 x 8, hidden fleets, committed per cell)
     Each player commits to the WHOLE grid before play: for every cell a short fingerprint of (cell, ship id, secret salt). The fleet and the
     salts stay on that phone. When a shot lands, the defender answers with the ship id of that cell and its salt; everybody re-checks the
     fingerprint, so an answer can never be changed after the commit (a bad answer forfeits the game). One move = the answer to the last shot
     plus the next shot of the same seat; an answer that finishes the game carries no shot. Ships: 4, 3, 3, 2, 2 (14 cells). */
  const BS_N = 8, BS_C = 64, BS_SZ = [0, 4, 3, 3, 2, 2], BS_TOT = 14;
  const bsCell = (i, v, salt) => sha256('vn-bsh:' + i + ':' + v + ':' + salt).slice(0, 12);
  const bsSalt = (nonce, i) => sha256('vn-bsh-s:' + nonce + ':' + i).slice(0, 10);
  function bsFleet(rnd) {
    const f = Array(BS_C).fill(0);
    for (let id = 1; id <= 5; id++) {
      for (let tries = 0; tries < 500; tries++) {
        const len = BS_SZ[id], vert = rnd() < 0.5, r = Math.floor(rnd() * (vert ? BS_N - len + 1 : BS_N)), c = Math.floor(rnd() * (vert ? BS_N : BS_N - len + 1)), cells = [];
        for (let k = 0; k < len; k++) cells.push((vert ? r + k : r) * BS_N + (vert ? c : c + k));
        if (cells.every(i => f[i] === 0)) { cells.forEach(i => { f[i] = id; }); break; }
      }
    }
    return f;
  }
  function bsMake(fleet, nonce) { let c = ''; const salts = []; for (let i = 0; i < BS_C; i++) { const sl = bsSalt(nonce, i); salts.push(sl); c += bsCell(i, fleet[i], sl); } return { c, salts }; }
  const bsOk = (s, seat, i, v, n) => typeof n === 'string' && /^[0-9a-f]{10}$/.test(n) && Number.isInteger(v) && v >= 0 && v <= 5 && !!s.c[seat] && bsCell(i, v, n) === s.c[seat].substr(i * 12, 12);
  const bsSunk = (g, id) => { let n = 0; for (let i = 0; i < BS_C; i++) if (g.charAt(i) === String(id)) n++; return n >= BS_SZ[id]; };
  /* what answering `mv.a` does to seat t's grid (read only): { hit, id, sunk, over } */
  function bsOutcome(s, t, a) {
    const i = s.pend, hit = a.v > 0; let g = s.g[t].slice(0, i) + String(a.v) + s.g[t].slice(i + 1);
    const hits = s.hit[t] + (hit ? 1 : 0), shot = g.split('').filter(ch => ch !== '.').length;
    return { g, hit, id: a.v, hits, sunk: hit && bsSunk(g, a.v), over: hits >= BS_TOT || shot >= BS_C };
  }
  const battleship = {
    id: 'bsh', name: 'Battleship', min: 2, max: 2,
    init: o => ({ n: 2, ph: 0, c: [null, null], g: ['.'.repeat(BS_C), '.'.repeat(BS_C)], hit: [0, 0], pend: null, t: 0, fs: swFirst(o), l: null, sd: o.seed >>> 0, w: null }),
    turn: s => s.t,
    moves: () => [],
    valid(s, mv) {
      if (s.w != null || !mv) return false; const t = s.t, opp = 1 - t;
      if (s.ph === 0) return mv.k === 'f' && typeof mv.c === 'string' && /^[0-9a-f]{768}$/.test(mv.c) && s.c[t] === null;
      if (mv.k !== 'm') return false;
      const shotOk = i => Number.isInteger(i) && i >= 0 && i < BS_C && s.g[opp].charAt(i) === '.';
      if (s.pend == null) return mv.a == null && shotOk(mv.i);
      if (!mv.a || !bsOk(s, t, s.pend, mv.a.v, mv.a.n)) return false;
      return bsOutcome(s, t, mv.a).over ? mv.i == null : shotOk(mv.i);
    },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null) return s; const t = s.t, opp = 1 - t;
      if (s.ph === 0) { if (mv.k !== 'f' || typeof mv.c !== 'string' || s.c[t] !== null) return s; s.c[t] = mv.c; s.l = { k: 'f', s: t }; if (t === 0) s.t = 1; else { s.ph = 1; s.t = s.fs; } return s; }
      let ans = null;
      if (s.pend != null) {
        if (!mv.a || !bsOk(s, t, s.pend, mv.a.v, mv.a.n)) { s.w = opp; s.l = { k: 'x', s: t, forfeit: true }; return s; }       // an answer that does not match the commit forfeits
        const o = bsOutcome(s, t, mv.a); s.g[t] = o.g; if (o.hit) s.hit[t]++;
        ans = { i: s.pend, by: opp, v: mv.a.v, hit: o.hit, sunk: o.sunk ? mv.a.v : 0 }; s.pend = null;
        if (o.over) { s.w = opp; s.l = { k: 'm', s: t, a: ans, i: null }; return s; }
      }
      if (!Number.isInteger(mv.i) || mv.i < 0 || mv.i >= BS_C || s.g[opp].charAt(mv.i) !== '.') return s0;
      s.pend = mv.i; s.l = { k: 'm', s: t, a: ans, i: mv.i }; s.t = opp; return s;
    },
    ai(s, lvl) {
      const t = s.t, opp = 1 - t, rnd = rng(h32(s.sd, 5000 + t)), fleet = bsFleet(rnd), nonce = String(h32(s.sd, 6000 + t));
      if (s.ph === 0) return { k: 'f', c: bsMake(fleet, nonce).c };
      const mv = { k: 'm' };
      if (s.pend != null) { mv.a = { v: fleet[s.pend], n: bsSalt(nonce, s.pend) }; if (bsOutcome(s, t, mv.a).over) return mv; }
      const g = s.g[opp], free = []; for (let i = 0; i < BS_C; i++) if (g.charAt(i) === '.') free.push(i);
      let cand = [];
      if (lvl >= 2) {
        const open = []; for (let i = 0; i < BS_C; i++) { const ch = g.charAt(i); if (ch !== '.' && ch !== '0' && !bsSunk(g, +ch)) open.push(i); }
        open.forEach(i => { const r = (i / BS_N) | 0, c = i % BS_N; [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].forEach(([rr, cc]) => { if (rr >= 0 && rr < BS_N && cc >= 0 && cc < BS_N && g.charAt(rr * BS_N + cc) === '.') cand.push(rr * BS_N + cc); }); });
        if (lvl >= 3 && open.length >= 2) { const line = cand.filter(j => open.some(i => Math.abs(i - j) === 1 && ((i / BS_N) | 0) === ((j / BS_N) | 0) || Math.abs(i - j) === BS_N)); if (line.length) cand = line; }
      }
      if (!cand.length) { cand = lvl >= 3 ? free.filter(i => ((i / BS_N | 0) + i % BS_N) % 2 === 0) : free; if (!cand.length) cand = free; }
      if (lvl <= 1 && Math.random() < 0.7) cand = free;
      mv.i = cand[Math.floor(Math.random() * cand.length)]; return mv;
    }
  };

  /* ------------------------------------------------------------------ v109: Word Duel (Wordle style, two rounds with swapped roles)
     Round 1: seat 0 picks a secret word (only a fingerprint is stored), seat 1 gets 6 guesses. Round 2: roles swap. Fewest guesses wins.
     The picker's phone marks every guess (0 grey, 1 yellow, 2 green) on its own. When a round ends the picker reveals word + secret and
     every mark is re-checked; a wrong mark forfeits the match. */
  const WORDS = 'about above actor adapt added admit adult after again agent agree ahead alarm album alert alike alive allow alone along alter among angle angry apart apple apply arena argue arise armor array aside asset avoid awake award aware badge baker basic basis beach beard beast begin being belly below bench berry birth black blade blame blank blast blaze bleak blend bless blind block blood bloom board boast boost booth bound brain brand brave bread break breed brick bride brief bring broad brown brush build bunch burst cabin cable camel candy carry carve catch cause chain chair chalk charm chase cheap check cheek cheer chess chest chief child chill choir chord civic claim class clean clear clerk click cliff climb clock close cloth cloud clown coach coast color couch could count court cover crack craft crane crash crawl crazy cream crest crisp cross crowd crown crush curve cycle daily dairy dance dealt death delay depth diary dirty doubt dough dozen draft drain drama drank dream dress dried drift drink drive eager eagle early earth eight elbow elder empty enjoy enter equal error event every exact exist extra faint fairy faith false fancy fault feast fence fever fiber field fifth fifty fight final first flame flash fleet flesh float flock flood floor flour fluid focus force forth forty found frame fresh front frost fruit funny giant given glass globe glory glove grace grade grain grand grant grape grasp grass great green greet grill group guard guess guest guide habit happy harsh heart heavy hello hence honey honor horse hotel house human humor ideal image imply index inner input irony ivory jelly jewel joint judge juice kayak knife knock label labor large laser later laugh layer learn lemon level light limit linen liver local lodge logic loose lucky lunch magic major maker march match maybe mayor meant medal media melon mercy merge merit metal meter might minor minus mixed model money month moral motor mount mouse mouth movie music naive nerve never newly night noble noise north novel nurse ocean offer often olive onion opera orbit order other otter ought paint panel panic paper party pasta patch pause peace pearl phase phone photo piano piece pilot pitch pizza place plain plane plant plate plaza point polar porch pound power press price pride prime print prize proof proud pulse punch pupil queen quest quick quiet quite radio raise range rapid ratio reach ready realm rebel relax reply rider ridge right river roast robin robot rocky rough round route royal rural sadly salad sauce scale scare scene scope score scout sense serve seven shade shake shall shape share sharp sheep sheet shelf shell shift shine shirt shock shoot shore short shout sight silly since skill sleep slice slide small smart smile smoke snake solar solid solve sound south space spare speak speed spend spice spoon sport spray squad stack staff stage stair stamp stand stare start state steak steam steel stick still stone store storm story strip study stuff style sugar suite sunny super sweet swift swing sword table taste teach tease thank theme thick thing think third three throw thumb tiger tight title toast today tooth topic total touch tough towel tower trace track trade trail train treat trend trial tribe trick truck truly trust truth twice uncle under union unity until upper urban usual valid value video virus visit vital vivid vocal voice waist waste watch water wheat wheel where which while white whole whose width woman world worry worth would wrist write wrong yield young youth zebra'.split(' ');
  const wrdHash = (w, n) => sha256('vn-wrd:' + w + ':' + n);
  function wrdFb(word, guess) {
    const r = [0, 0, 0, 0, 0], left = {};
    for (let i = 0; i < 5; i++) { if (guess[i] === word[i]) r[i] = 2; else left[word[i]] = (left[word[i]] || 0) + 1; }
    for (let i = 0; i < 5; i++) if (r[i] !== 2 && left[guess[i]] > 0) { r[i] = 1; left[guess[i]]--; }
    return r.join('');
  }
  const wrdSetter = s => (s.r + s.sw) % 2;
  const WR_MAX = 6;
  const wrd = {
    id: 'wrd', name: 'Word Duel', min: 2, max: 2, words: WORDS,
    init: o => ({ n: 2, r: 0, sw: swFirst(o), ph: 0, h: null, gs: [], fb: [], sc: [null, null], t: swFirst(o), l: null, sd: o.seed >>> 0, w: null }),
    turn: s => s.t,
    moves: () => [],
    valid(s, mv) {
      if (s.w != null || !mv) return false;
      if (s.ph === 0) return mv.k === 'w' && /^[0-9a-f]{64}$/.test(String(mv.h));
      if (s.ph === 1) return mv.k === 'g' && typeof mv.w === 'string' && /^[a-z]{5}$/.test(mv.w);
      if (mv.k !== 'f' || !/^[012]{5}$/.test(String(mv.f))) return false;
      const last = mv.f === '22222' || s.gs.length >= WR_MAX;
      if (!last) return mv.w == null;
      return typeof mv.w === 'string' && /^[a-z]{5}$/.test(mv.w) && typeof mv.n === 'string' && mv.n.length > 0 && mv.n.length <= 24 && wrdHash(mv.w, mv.n) === s.h;
    },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || !wrd.valid(s0, mv)) return s; const setter = wrdSetter(s), guesser = 1 - setter;
      if (s.ph === 0) { s.h = mv.h; s.ph = 1; s.t = guesser; s.l = { k: 'w', s: setter }; return s; }
      if (s.ph === 1) { s.gs.push(mv.w); s.ph = 2; s.t = setter; s.l = { k: 'g', s: guesser, w: mv.w }; return s; }
      s.fb.push(mv.f); s.l = { k: 'f', s: setter, f: mv.f, i: s.fb.length - 1 };
      if (!(mv.f === '22222' || s.gs.length >= WR_MAX)) { s.ph = 1; s.t = guesser; return s; }
      const liar = s.gs.some((g, i) => wrdFb(mv.w, g) !== s.fb[i]);          // every mark must match the revealed word
      if (liar) { s.w = guesser; s.l.liar = 1; s.l.word = mv.w; return s; }
      const solved = mv.f === '22222'; s.sc[guesser] = solved ? s.gs.length : WR_MAX + 1; s.l.word = mv.w; s.l.solved = solved ? 1 : 0;
      if (s.r === 0) { s.r = 1; s.ph = 0; s.h = null; s.gs = []; s.fb = []; s.t = wrdSetter(s); s.l.next = 1; return s; }
      s.w = s.sc[0] === s.sc[1] ? -1 : s.sc[0] < s.sc[1] ? 0 : 1; s.t = Math.min(1, Math.max(0, s.t)); return s;
    },
    ai(s, lvl) {
      const setter = wrdSetter(s);
      if (s.ph === 0 || s.ph === 2) {                       // the bot is the picker: same word and secret every time it is asked
        const word = WORDS[h32(s.sd, 100 + s.r) % WORDS.length], nonce = String(h32(s.sd, 200 + s.r));
        if (s.ph === 0) return { k: 'w', h: wrdHash(word, nonce) };
        const guess = s.gs[s.gs.length - 1], f = wrdFb(word, guess), last = f === '22222' || s.gs.length >= WR_MAX;
        return last ? { k: 'f', f, w: word, n: nonce } : { k: 'f', f };
      }
      let pool = WORDS.filter(w => s.gs.every((g, i) => wrdFb(w, g) === s.fb[i]));
      if (!pool.length || (lvl <= 1 && Math.random() < 0.4)) pool = WORDS;
      if (lvl >= 3 && s.gs.length === 0) return { k: 'g', w: 'crane' };
      if (lvl >= 3 && pool.length > 2) {
        const freq = {}; pool.forEach(w => { new Set(w).forEach(ch => { freq[ch] = (freq[ch] || 0) + 1; }); });
        let best = pool[0], bv = -1; pool.forEach(w => { let v = 0; new Set(w).forEach(ch => { v += freq[ch]; }); if (v > bv) { bv = v; best = w; } }); return { k: 'g', w: best };
      }
      return { k: 'g', w: pick(pool) };
    }
  };

  /* ------------------------------------------------------------------ v109: Nine Men's Morris
     24 points on three squares. Place nine each, then slide along the lines (fly when only three are left). A mill (three in a line)
     removes one rival piece that is not in a mill. Fewer than three pieces, or no legal move, loses. A move is {a} or {f,t}, plus {x} when it makes a mill. */
  const NM_NB = (() => { const nb = Array.from({ length: 24 }, () => []); for (let r = 0; r < 3; r++) for (let k = 0; k < 8; k++) { const a = r * 8 + k, b = r * 8 + (k + 1) % 8; nb[a].push(b); nb[b].push(a); } [1, 3, 5, 7].forEach(k => { nb[k].push(k + 8); nb[k + 8].push(k, k + 16); nb[k + 16].push(k + 8); }); return nb; })();
  const NM_MILLS = (() => { const m = []; for (let r = 0; r < 3; r++) { const o = r * 8; m.push([o, o + 1, o + 2], [o + 2, o + 3, o + 4], [o + 4, o + 5, o + 6], [o + 6, o + 7, o]); } [1, 3, 5, 7].forEach(k => m.push([k, k + 8, k + 16])); return m; })();
  const NM_CH = ['X', 'O'];
  const nmInMill = (b, i) => { const ch = b.charAt(i); return NM_MILLS.some(m => m.indexOf(i) >= 0 && m.every(j => b.charAt(j) === ch)); };
  const nmCount = (b, ch) => { let n = 0; for (let i = 0; i < 24; i++) if (b.charAt(i) === ch) n++; return n; };
  const nmPieces = (s, seat) => nmCount(s.b, NM_CH[seat]) + s.h[seat];
  const nmSet = (b, i, ch) => b.slice(0, i) + ch + b.slice(i + 1);
  function nmRemovable(b, opp) { const ch = NM_CH[opp], all = [], free = []; for (let i = 0; i < 24; i++) if (b.charAt(i) === ch) { all.push(i); if (!nmInMill(b, i)) free.push(i); } return free.length ? free : all; }
  function nmMoves(s) {
    if (s.w != null) return []; const t = s.t, ch = NM_CH[t], out = [], b = s.b;
    const add = (mv, nb) => { const mill = NM_MILLS.some(m => m.indexOf(mv.t != null ? mv.t : mv.a) >= 0 && m.every(j => nb.charAt(j) === ch)); if (mill) nmRemovable(nb, 1 - t).forEach(x => { const m2 = Object.assign({}, mv); m2.x = x; out.push(m2); }); else out.push(mv); };
    if (s.h[t] > 0) { for (let i = 0; i < 24; i++) if (b.charAt(i) === '.') add({ a: i }, nmSet(b, i, ch)); return out; }
    const fly = nmCount(b, ch) === 3;
    for (let i = 0; i < 24; i++) if (b.charAt(i) === ch) { const dest = fly ? [...Array(24).keys()].filter(j => b.charAt(j) === '.') : NM_NB[i].filter(j => b.charAt(j) === '.'); dest.forEach(j => add({ f: i, t: j }, nmSet(nmSet(b, i, '.'), j, ch))); }
    return out;
  }
  function nmApply(s0, mv) {
    const s = Object.assign({}, s0, { h: s0.h.slice(), l: null }); if (s.w != null) return s; const t = s.t, ch = NM_CH[t], opp = 1 - t;
    let to;
    if (mv.a != null) { if (s.h[t] <= 0 || s.b.charAt(mv.a) !== '.') return s0; s.b = nmSet(s.b, mv.a, ch); s.h[t]--; to = mv.a; s.l = { a: mv.a, s: t }; }
    else {
      if (s.h[t] > 0 || s.b.charAt(mv.f) !== ch || s.b.charAt(mv.t) !== '.') return s0;
      if (nmCount(s.b, ch) > 3 && NM_NB[mv.f].indexOf(mv.t) < 0) return s0;
      s.b = nmSet(nmSet(s.b, mv.f, '.'), mv.t, ch); to = mv.t; s.l = { f: mv.f, t: mv.t, s: t };
    }
    const mill = NM_MILLS.find(m => m.indexOf(to) >= 0 && m.every(j => s.b.charAt(j) === ch));
    if (mill) { s.l.m = mill; if (mv.x != null && nmRemovable(s.b, opp).indexOf(mv.x) >= 0) { s.b = nmSet(s.b, mv.x, '.'); s.l.x = mv.x; } else if (mv.x == null) { const r = nmRemovable(s.b, opp); if (r.length) { s.b = nmSet(s.b, r[0], '.'); s.l.x = r[0]; } } s.q = 0; } else s.q = (s.q || 0) + 1;
    s.ply = (s.ply || 0) + 1;
    if (nmPieces(s, opp) < 3 && s.h[opp] === 0) { s.w = t; return s; }
    s.t = opp;
    if (s.q >= 40 || s.ply >= 200) { s.w = -1; return s; }
    if (!nmMoves(s).length) { s.w = t; s.l.stuck = 1; }
    return s;
  }
  function nmEval(s, me) {
    if (s.w != null) return s.w === -1 ? 0 : s.w === me ? 10000 : -10000;
    const opp = 1 - me; let v = (nmPieces(s, me) - nmPieces(s, opp)) * 14;
    let myBlocked = 0, opBlocked = 0, my2 = 0, op2 = 0;
    for (let i = 0; i < 24; i++) { const c = s.b.charAt(i); if (c === '.') continue; const mine = c === NM_CH[me]; if (NM_NB[i].every(j => s.b.charAt(j) !== '.')) { if (mine) myBlocked++; else opBlocked++; } }
    NM_MILLS.forEach(m => { let a = 0, b = 0, e = 0; m.forEach(j => { const c = s.b.charAt(j); if (c === NM_CH[me]) a++; else if (c === NM_CH[opp]) b++; else e++; }); if (a === 2 && e === 1) my2++; if (b === 2 && e === 1) op2++; });
    return v + (opBlocked - myBlocked) * 3 + (my2 - op2) * 6;
  }
  function nmSearch(s, d, al, be, me) {            // negamax-free minimax from `me`'s view with alpha-beta
    if (d === 0 || s.w != null) return nmEval(s, me);
    const ms = nmMoves(s), maxi = s.t === me; let best = maxi ? -1e9 : 1e9;
    ms.sort((a, b) => (b.x != null) - (a.x != null));
    for (const m of ms) { const v = nmSearch(nmApply(s, m), d - 1, al, be, me); if (maxi) { if (v > best) best = v; if (best > al) al = best; } else { if (v < best) best = v; if (best < be) be = best; } if (al >= be) break; }
    return best;
  }
  const nmm = {
    id: 'nmm', name: 'Nine Men’s Morris', min: 2, max: 2,
    init: o => ({ n: 2, b: '.'.repeat(24), h: [9, 9], t: swFirst(o), ply: 0, q: 0, l: null, w: null }),
    turn: s => s.t, moves: nmMoves, apply: nmApply,
    ai(s, lvl) {
      const ms = nmMoves(s); if (!ms.length) return null; if (ms.length === 1) return ms[0];
      const mills = ms.filter(m => m.x != null);
      if (lvl <= 1) return mills.length && Math.random() < 0.7 ? pick(mills) : pick(ms);
      const depth = lvl === 2 ? 2 : 3; let best = -1e9, cand = [];
      ms.forEach(m => { const v = nmSearch(nmApply(s, m), depth - 1, -1e9, 1e9, s.t) + Math.random() * 0.5; if (v > best + 1e-9) { best = v; cand = [m]; } else if (Math.abs(v - best) < 1e-9) cand.push(m); });
      return pick(cand);
    }
  };

  const bsh = battleship;
  /* ------------------------------------------------------------------ v120: Nim Heaps */
  const nimXor = s => s.h.reduce((a, b) => a ^ b, 0);
  const nim = {
    id: 'nim', name: 'Nim Heaps', min: 2, max: 2,
    init: () => ({ n: 2, h: [3, 5, 7], t: 0, l: null, w: null }),
    turn: s => s.t,
    moves(s) { const out = []; if (s.w != null) return out; s.h.forEach((c, i) => { for (let k = 1; k <= c; k++) out.push({ h: i, n: k }); }); return out; },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || !mv || !(mv.h >= 0 && mv.h < s.h.length) || !(mv.n >= 1 && mv.n <= s.h[mv.h])) return s;
      s.h[mv.h] -= mv.n; s.l = { h: mv.h, n: mv.n, s: s.t };
      if (s.h.every(x => x === 0)) s.w = s.t; else s.t = 1 - s.t;     // the player who takes the last stone wins
      return s;
    },
    ai(s, lvl) {
      const x = nimXor(s);
      if (x !== 0 && (lvl >= 3 || (lvl === 2 && Math.random() < 0.7))) for (let i = 0; i < s.h.length; i++) { const to = s.h[i] ^ x; if (to < s.h[i]) return { h: i, n: s.h[i] - to }; }
      return pick(nim.moves(s));
    }
  };

  /* ------------------------------------------------------------------ v120: Lights Out Duel (5 x 5; whoever switches the last light off wins; 30 moves without a winner is a draw) */
  const LIT_N = 5, LIT_MAX = 30;
  const litToggle = (g, c) => { const r = Math.floor(c / LIT_N), k = c % LIT_N; [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(d => { const rr = r + d[0], kk = k + d[1]; if (rr >= 0 && rr < LIT_N && kk >= 0 && kk < LIT_N) g[rr * LIT_N + kk] ^= 1; }); };
  const lit = {
    id: 'lit', name: 'Lights Out Duel', min: 2, max: 2, size: LIT_N, maxMoves: LIT_MAX,
    init(o) {
      const g = Array(LIT_N * LIT_N).fill(0); let k = 0;
      while (k < 9 || g.every(x => x === 0)) { litToggle(g, rollN(o.seed >>> 0, k, LIT_N * LIT_N)); if (++k > 40) break; }   // built from presses, so it can always be solved
      if (g.every(x => x === 0)) g[12] = 1;
      return { n: 2, g, t: 0, m: 0, l: null, w: null };
    },
    turn: s => s.t,
    moves: s => (s.w != null ? [] : Array.from({ length: LIT_N * LIT_N }, (_, c) => ({ c }))),
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || !mv || !(mv.c >= 0 && mv.c < LIT_N * LIT_N)) return s;
      litToggle(s.g, mv.c); s.m++; s.l = { c: mv.c, s: s.t };
      if (s.g.every(x => x === 0)) s.w = s.t; else if (s.m >= LIT_MAX) s.w = -1; else s.t = 1 - s.t;
      return s;
    },
    ai(s, lvl) {
      const sc = c => { const g = s.g.slice(); litToggle(g, c); const n = g.reduce((a, b) => a + b, 0); return n; };
      const all = lit.moves(s).map(m => ({ m, n: sc(m.c) })), best = Math.min(...all.map(x => x.n));
      if (best === 0) return all.find(x => x.n === 0).m;                          // finishing move: always take it
      if (lvl >= 2 && (lvl >= 3 || Math.random() < 0.7)) {                         // avoid leaving a position the rival can finish in one press
        const safe = all.filter(x => { const g = s.g.slice(); litToggle(g, x.m.c); return !(Array.from({ length: LIT_N * LIT_N }, (_, c) => c).some(c => { const h = g.slice(); litToggle(h, c); return h.every(v => v === 0); })); });
        const pool = (safe.length ? safe : all).sort((a, b) => a.n - b.n).slice(0, 4); return pick(pool).m;
      }
      return pick(all).m;
    }
  };

  /* ------------------------------------------------------------------ v120: Flood Duel (8 x 8, six colours; grow your area from your corner by taking over a colour) */
  const FLD_N = 8, FLD_K = 6;
  function fldNb(i) { const r = Math.floor(i / FLD_N), c = i % FLD_N, o = []; if (r > 0) o.push(i - FLD_N); if (r < FLD_N - 1) o.push(i + FLD_N); if (c > 0) o.push(i - 1); if (c < FLD_N - 1) o.push(i + 1); return o; }
  function fldFlood(s, seat) {                                                      // claim every free cell of the seat's colour that touches its area, repeatedly
    const col = s.c[seat], q = []; s.o.forEach((v, i) => { if (v === seat) q.push(i); });
    while (q.length) { const i = q.pop(); fldNb(i).forEach(j => { if (s.o[j] === -1 && s.g[j] === col) { s.o[j] = seat; q.push(j); } }); }
  }
  const fldGain = (s, seat, k) => {                                              // how many free cells the seat would take by choosing colour k
    const t = { g: s.g.slice(), o: s.o.slice(), c: s.c.slice() }, before = t.o.filter(v => v === seat).length;
    t.o.forEach((v, i) => { if (v === seat) t.g[i] = k; }); t.c[seat] = k; fldFlood(t, seat);
    return t.o.filter(v => v === seat).length - before;
  };
  const fldCount = (s, seat) => s.o.filter(v => v === seat).length;
  const fld = {
    id: 'fld', name: 'Flood Duel', min: 2, max: 2, size: FLD_N, colors: FLD_K,
    init(o) {
      const g = Array.from({ length: FLD_N * FLD_N }, (_, i) => rollN(o.seed >>> 0, i + 1, FLD_K));
      if (g[FLD_N * FLD_N - 1] === g[0]) g[FLD_N * FLD_N - 1] = (g[0] + 1) % FLD_K;
      const s = { n: 2, g, o: Array(FLD_N * FLD_N).fill(-1), c: [g[0], g[FLD_N * FLD_N - 1]], t: 0, ps: 0, l: null, w: null };
      s.o[0] = 0; s.o[FLD_N * FLD_N - 1] = 1; fldFlood(s, 0); fldFlood(s, 1); return s;
    },
    turn: s => s.t,
    moves(s) {
      if (s.w != null) return [];
      const out = []; for (let k = 0; k < FLD_K; k++) if (k !== s.c[0] && k !== s.c[1] && fldGain(s, s.t, k) > 0) out.push({ k });
      return out.length ? out : [{ p: 1 }];
    },
    apply(s0, mv) {
      const s = clone(s0); if (s.w != null || !mv) return s;
      const legal = fld.moves(s); if (!legal.some(m => (mv.p ? m.p : m.k === mv.k))) return s;
      if (mv.p) { s.ps++; s.l = { p: 1, s: s.t }; }
      else { const before = fldCount(s, s.t); s.ps = 0; s.o.forEach((v, i) => { if (v === s.t) s.g[i] = mv.k; }); s.c[s.t] = mv.k; fldFlood(s, s.t); s.l = { k: mv.k, s: s.t, gain: fldCount(s, s.t) - before }; }
      const free = s.o.filter(v => v === -1).length;
      if (!free || s.ps >= 2) { const a = fldCount(s, 0), b = fldCount(s, 1); s.w = a > b ? 0 : b > a ? 1 : -1; } else s.t = 1 - s.t;
      return s;
    },
    ai(s, lvl) {
      const ms = fld.moves(s); if (ms[0].p) return ms[0];
      if (lvl <= 1) return pick(ms);
      if (lvl === 2 && Math.random() < 0.3) return pick(ms);
      const sc = m => {
        let v = fldGain(s, s.t, m.k);
        if (lvl >= 3) { const ns = fld.apply(s, m); if (ns.w == null) { const om = fld.moves(ns).filter(x => !x.p).map(x => fldGain(ns, ns.t, x.k)); v -= 0.7 * (om.length ? Math.max(...om) : 0); } }
        return v + Math.random() * 0.1;
      };
      return ms.slice().sort((a, b) => sc(b) - sc(a))[0];
    }
  };

  const ENG = { lud, snl, c4, ttt, gmk, mnc, dbl, utt, chk, rev, chs, flp, ddu, stk, rps, hex, tmm, qkd, bsh, wrd, nmm, nim, lit, fld };
  function newSeed() { return (Math.random() * 4294967296) >>> 0; }
  /* Plays `game` from `s` until `limit` moves are made or it is a seat that is NOT in `keepSeats`... (used by tests and by the page) */
  function aiMove(game, s, lvl) { return ENG[game].ai(s, lvl || 2); }
  G.VNColEngines = { ENG, aiMove, newSeed, h32, clone, sha256, rpsHash, rng, bsFleet, bsMake, bsSalt, bsCell, bsOutcome, bsSunk, wrdFb, wrdHash, WORDS, nmInMill, nmRemovable, NM_NB, NM_MILLS, version: 113, snlJumps: SNL_J, ludSafe: LUD_SAFE };
  if (typeof module !== 'undefined' && module.exports) module.exports = G.VNColEngines;
  /* Worker mode: {id, game, state, lvl} -> {id, move} */
  if (typeof importScripts === 'function' && typeof G.postMessage === 'function') {
    G.onmessage = e => { const d = e.data || {}; let move = null, err = null; try { move = aiMove(d.game, d.state, d.lvl); } catch (x) { err = String(x && x.message || x); } G.postMessage({ id: d.id, move, err }); };
  }
})(typeof self !== 'undefined' ? self : globalThis);
