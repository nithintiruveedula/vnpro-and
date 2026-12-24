/* =========================================================
   VNmessenger v96 — VN Colosseum (the games page; replaces the v95 "VN Games" preview)
   10 turn-based games. Every match and every move lives in Supabase (tables col_matches / col_moves, RPCs vn_col_*, migration 036).
   - ONE write per turn: a person's move and any bot replies go to vn_col_move together. Bots are thought out in a Web Worker
     (js/vn-colosseum-engines.js doubles as the worker script), so taps never wait for them.
   - Live updates: one Realtime channel on col_matches (RLS lets a player receive only their own matches). No polling while it is
     connected; a 30 s safety refresh only runs while the match is open and it is somebody else's turn.
   - A game request is a chat message "[vn-game]{json}" that shows as a card with Join / Open (like Together requests).
   - Engines and board renderers are loaded the first time a game opens; this file stays small for low-end phones.
   Preferences (localStorage, synced to the account by vn-sync): vn_col_req, vn_col_lvl, vn_col_sound, vn_col_ask, vn_col_last. Settings > Advanced > VN Colosseum edits them.
========================================================= */
(function () {
  'use strict';
  if (window.VNColosseum) return;
  const D = document, MARK = '[vn-game]';
  const $ = id => D.getElementById(id);
  const sb = () => { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (_) { return null; } };
  const me = () => { try { return typeof currentProfile !== 'undefined' ? currentProfile : null; } catch (_) { return null; } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
  const toast = (m, t) => { try { if (window.VNX && VNX.toast) VNX.toast(m, t || 'info'); else if (typeof showToast === 'function') showToast(m); } catch (_) {} };
  const svg = p => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };

  /* ---------------------------------------------------------- settings */
  const DEF = { req: '1', lvl: '2', sound: '1', ask: '1', inl: '1' };
  const settings = {
    get: k => { const v = lsGet('vn_col_' + k, DEF[k]); return k === 'lvl' ? Math.min(3, Math.max(1, +v || 2)) : v !== '0'; },
    set: (k, v) => lsSet('vn_col_' + k, k === 'lvl' ? String(v) : (v ? '1' : '0')),
    reset: () => { Object.keys(DEF).forEach(k => { try { localStorage.removeItem('vn_col_' + k); } catch (_) {} }); }
  };

  /* ---------------------------------------------------------- catalogue */
  const GAMES = [
    { id: 'lud', n: 'Ludo', d: 'Roll a 6 to start, race all four tokens home, send rivals back.', who: '2 to 4 players', min: 2, max: 4, g: 0, k: 'a', i: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.2"/><circle cx="15.5" cy="15.5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="15.5" cy="8.5" r="1.2"/><circle cx="8.5" cy="15.5" r="1.2"/>' },
    { id: 'snl', n: 'Snakes & Ladders', d: 'Pure luck, pure fun. Great for the family chat.', who: '2 to 4 players', min: 2, max: 4, g: 0, k: 'f', i: '<path d="M7 20V4M13 20V4M7 8h6M7 13h6M17 6c-2 0-3 1-3 2.5S16 11 17 12s0 4-3 4"/>' },
    { id: 'c4', n: 'Drop Four', d: 'Drop discs and line up four.', who: '2 players', min: 2, max: 2, g: 0, k: 'e', i: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8" cy="9" r="1.3"/><circle cx="12" cy="9" r="1.3"/><circle cx="16" cy="9" r="1.3"/><circle cx="8" cy="14" r="1.3"/><circle cx="12" cy="14" r="1.3"/><circle cx="16" cy="14" r="1.3"/>' },
    { id: 'ttt', n: 'Tic-Tac-Toe', d: 'Three in a row on a 3 by 3 grid. Quick and classic.', who: '2 players', min: 2, max: 2, g: 0, k: 'a', i: '<path d=\"M9 3v18M15 3v18M3 9h18M3 15h18\"/>' },
    /* v107: the old 9-board game is no longer offered (g: -1 keeps it out of the lobby); matches already started still open and play */
    { id: 'utt', n: 'Ultimate Tic-Tac-Toe', d: 'Nine boards in one.', who: '2 players', min: 2, max: 2, g: -1, k: 'a', i: '<path d=\"M9 3v18M15 3v18M3 9h18M3 15h18\"/>' },
    { id: 'gmk', n: 'Gomoku', d: 'Get five in a row before your rival does.', who: '2 players', min: 2, max: 2, g: 1, k: 'c', i: '<path d=\"M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16\"/><circle cx=\"9.3\" cy=\"9.3\" r=\"1.6\" fill=\"currentColor\"/>' },
    { id: 'mnc', n: 'Mancala', d: 'Sow seeds round the pits and capture your rival\u2019s.', who: '2 players', min: 2, max: 2, g: 1, k: 'd', i: '<rect x=\"2\" y=\"7\" width=\"20\" height=\"10\" rx=\"5\"/><circle cx=\"8\" cy=\"12\" r=\"1.3\"/><circle cx=\"12\" cy=\"12\" r=\"1.3\"/><circle cx=\"16\" cy=\"12\" r=\"1.3\"/>' },
    { id: 'dbl', n: 'Dots and Boxes', d: 'Draw lines, close boxes, move again.', who: '2 players', min: 2, max: 2, g: 1, k: 'f', i: '<circle cx=\"5\" cy=\"5\" r=\"1.4\"/><circle cx=\"12\" cy=\"5\" r=\"1.4\"/><circle cx=\"19\" cy=\"5\" r=\"1.4\"/><circle cx=\"5\" cy=\"12\" r=\"1.4\"/><circle cx=\"12\" cy=\"12\" r=\"1.4\"/><circle cx=\"19\" cy=\"12\" r=\"1.4\"/><path d=\"M5 5h7v7H5\"/>' },
    { id: 'chk', n: 'Checkers', d: 'Jump, capture, crown your king.', who: '2 players', min: 2, max: 2, g: 1, k: 'b', i: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/>' },
    { id: 'rev', n: 'Reversi', d: 'Flip their discs, own the board.', who: '2 players', min: 2, max: 2, g: 1, k: 'c', i: '<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5" fill="currentColor" fill-opacity=".25"/>' },
    { id: 'chs', n: 'Chess', d: 'A slow, friendly game that lives in your chat for days.', who: '2 players', min: 2, max: 2, g: 1, k: 'd', i: '<path d="M9 20h6M10 20c0-3 1-4 1-6-2-1-3-3-3-5a4 4 0 0 1 8 0c0 2-1 4-3 5 0 2 1 3 1 6"/>' },
    { id: 'flp', n: 'Flip Duel', d: 'Flip cards, find pairs, most pairs wins.', who: '2 players', min: 2, max: 2, g: 2, k: 'b', i: '<rect x="3" y="4" width="8" height="8" rx="2"/><rect x="13" y="12" width="8" height="8" rx="2"/><path d="M15 6h4M5 16h4"/>' },
    { id: 'ddu', n: 'Dice Duel', d: 'Roll again or bank it. First to 50.', who: '2 to 4 players', min: 2, max: 4, g: 2, k: 'e', i: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="15" r="1"/>' },
    { id: 'stk', n: 'Stick Duel', d: '21 sticks. Take 1 to 3. Do not take the last one.', who: '2 players', min: 2, max: 2, g: 2, k: 'f', i: '<path d="M6 20V6M10 20V4M14 20V4M18 20V6"/>' },
    { id: 'rps', n: 'Rock Paper Scissors', d: 'Secret picks, big reveals. Best of 3, 5 or 7, with a Lizard & Spock mode.', who: '2 players', min: 2, max: 2, g: 2, k: 'f', i: '<path d="M8 11V5a1.5 1.5 0 0 1 3 0v5M11 10V4a1.5 1.5 0 0 1 3 0v6M14 10V6a1.5 1.5 0 0 1 3 0v7c0 4-2 7-6 7s-5-2-7-5l-1-2a1.5 1.5 0 0 1 2.5-1.5L8 14"/>', o: [{ k: 'best', l: 'Rounds', d: 3, v: [[3, 'Best of 3'], [5, 'Best of 5'], [7, 'Best of 7']] }, { k: 'v', l: 'Moves', d: 'rps', v: [['rps', 'Classic'], ['ls', 'Lizard & Spock']] }] },
    { id: 'hex', n: 'Hex', d: 'Join your two sides with an unbroken chain. No draws, ever.', who: '2 players', min: 2, max: 2, g: 1, k: 'c', i: '<path d="M12 2l8 4.5v9L12 20l-8-4.5v-9z"/><path d="M12 8l3.5 2v4L12 16l-3.5-2v-4z"/>', o: [{ k: 'pie', l: 'Pie rule (swap the first move)', d: 1, v: [[1, 'On - fair'], [0, 'Off']] }] },
    { id: 'tmm', n: 'Three Men\u2019s Morris', d: 'Place three, then slide. Line up all three to win.', who: '2 players', min: 2, max: 2, g: 1, k: 'b', i: '<rect x="4" y="4" width="16" height="16"/><path d="M12 4v16M4 12h16M4 4l16 16M20 4L4 20"/>' },
    { id: 'nmm', n: 'Nine Men\u2019s Morris', d: 'Place nine, slide, make mills and remove rival pieces.', who: '2 players', min: 2, max: 2, g: 1, k: 'f', i: '<rect x="3" y="3" width="18" height="18"/><rect x="7" y="7" width="10" height="10"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>' },
    { id: 'bsh', n: 'Battleship', d: 'Hide your fleet, hunt theirs. Fleets are locked in, so nobody can cheat.', who: '2 players', min: 2, max: 2, g: 1, k: 'd', i: '<path d="M3 15l2 4h14l2-4z"/><path d="M12 3v8M12 5l5 3-5 2M7 11h10"/>' },
    { id: 'qkd', n: 'Quick Draw', d: 'Tap the moment the screen flashes green. Tap early and you lose the round.', who: '2 players', min: 2, max: 2, g: 2, k: 'e', i: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>', o: [{ k: 'best', l: 'Rounds', d: 3, v: [[3, 'Best of 3'], [5, 'Best of 5'], [7, 'Best of 7']] }] },
    { id: 'nim', n: 'Nim Heaps', d: 'Three heaps of stones. Take any number from one heap. Last stone wins.', who: '2 players', min: 2, max: 2, g: 2, k: 'a', i: '<circle cx="6" cy="18" r="2"/><circle cx="12" cy="18" r="2"/><circle cx="18" cy="18" r="2"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="6" cy="6" r="2"/>' },
    { id: 'lit', n: 'Lights Out Duel', d: 'Tap a light to flip it and its neighbours. Switch the last one off to win.', who: '2 players', min: 2, max: 2, g: 1, k: 'e', i: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>' },
    { id: 'fld', n: 'Flood Duel', d: 'Swallow every touching cell of a colour. Grow from your corner, own the most cells.', who: '2 players', min: 2, max: 2, g: 1, k: 'c', i: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2" fill="currentColor" fill-opacity=".25"/><rect x="3" y="13" width="8" height="8" rx="2" fill="currentColor" fill-opacity=".25"/><rect x="13" y="13" width="8" height="8" rx="2"/>' },
    { id: 'wrd', n: 'Word Duel', d: 'Guess a secret five-letter word, then swap. Fewest guesses wins.', who: '2 players', min: 2, max: 2, g: 2, k: 'c', i: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 17.5l2 2 4-4"/>' },
  ];
  const GROUPS = ['Play now', 'Board classics', 'Quick duels'];
  const gameOf = id => GAMES.find(g => g.id === id);
  const BOTN = ['Milo', 'Nova', 'Rex'];
  const LVL = ['', 'Easy', 'Normal', 'Hard'];

  /* ---------------------------------------------------------- lazy engines + boards */
  let loading = null;
  const ld = src => new Promise((res, rej) => { const s = D.createElement('script'); s.src = src; s.async = false; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); D.body.appendChild(s); });
  function ready() {
    if (window.VNColEngines && window.VNColBoards && window.VNColStyle) return Promise.resolve();
    return loading || (loading = ld('js/vn-colosseum-engines.js').then(() => ld('js/vn-colosseum-boards.js')).then(() => ld('js/vn-colosseum-style.js')).catch(e => { loading = null; throw e; }));
  }
  const ENG = () => window.VNColEngines.ENG;

  /* bots think in a worker; if a worker is not possible the same engine runs on the page in a timeout */
  let worker = null, wid = 0, pend = {};
  function getWorker() {
    if (worker !== null) return worker;
    try {
      worker = new Worker('js/vn-colosseum-engines.js');
      worker.onmessage = e => { const d = e.data || {}, p = pend[d.id]; if (p) { delete pend[d.id]; d.err ? p.rej(new Error(d.err)) : p.res(d.move); } };
      worker.onerror = () => { worker = false; const o = pend; pend = {}; Object.keys(o).forEach(k => o[k].rej(new Error('worker'))); };
    } catch (_) { worker = false; }
    return worker;
  }
  const local = (game, s, lvl) => new Promise(res => setTimeout(() => res(window.VNColEngines.aiMove(game, s, lvl)), 0));
  function think(game, s, lvl) {
    const w = getWorker();
    if (!w) return local(game, s, lvl);
    return new Promise((res, rej) => {
      const id = ++wid; pend[id] = { res, rej }; w.postMessage({ id, game, state: s, lvl });
      setTimeout(() => { if (pend[id]) { delete pend[id]; rej(new Error('timeout')); } }, 8000);
    }).catch(() => local(game, s, lvl));
  }

  /* ---------------------------------------------------------- server calls */
  /* v101: "Play vs computer" - a match that lives only on this phone (id local-...), no server calls at all */
  const UID = () => (me() && me().id) || 'local-player';
  const isLocalId = id => typeof id === 'string' && id.indexOf('local-') === 0;
  const localMatches = {};
  const asJson = m => ({ id: m.id, game: m.game, host: m.host, conv: null, seats: m.seats, opts: m.opts, state: m.state, ver: m.ver, turn: m.turn, status: m.status, winner: m.winner, updated_at: m.updated_at });
  function localRpc(name, a) {
    const m = localMatches[a.p_id]; if (!m) return { ok: false, reason: 'gone' };
    if (name === 'vn_col_get') return { ok: true, match: asJson(m) };
    if (name === 'vn_col_move') {
      if (m.status !== 'playing') return { ok: false, reason: 'gone', match: asJson(m) };
      if (a.p_ver !== m.ver) return { ok: false, reason: 'stale', match: asJson(m) };
      m.state = a.p_state; m.turn = a.p_turn; m.status = a.p_status; m.winner = a.p_winner; m.ver++; m.updated_at = new Date().toISOString();
      return { ok: true, match: asJson(m) };
    }
    if (name === 'vn_col_resign') { m.status = 'done'; m.winner = m.seats.length > 1 ? 1 : -1; m.ver++; m.state = Object.assign({}, m.state, { w: m.winner }); return { ok: true, match: asJson(m) }; }
    return { ok: false, reason: 'gone' };
  }
  async function createLocal(game, n, lvl, go, cs) {
    await ready(); cs = cs > 0 && cs < n ? cs : 0;
    const eng = ENG()[game], S = eng.init({ n: n, seed: window.VNColEngines.newSeed(), o: go || {} }), seats = [];
    for (let i = 0, b = 0; i < n; i++) seats.push(i === cs ? { u: UID(), ai: 0, n: myName() } : { ai: lvl, n: BOTN[(b++) % 3] });
    const m = { id: 'local-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), game: game, host: UID(), seats: seats, opts: Object.assign({}, go || {}, { lvl: lvl, local: true }), state: S, ver: 0, turn: eng.turn(S), status: 'playing', winner: null, updated_at: new Date().toISOString() };
    localMatches[m.id] = m; return fromRow2(asJson(m));
  }
  async function rpc(name, args) {
    if (args && isLocalId(args.p_id)) return localRpc(name, args);
    const c = sb(); if (!c) throw new Error('offline');
    const r = await c.rpc(name, args || {});
    if (r.error) throw r.error;
    return r.data;
  }
  const fromRow = r => ({ id: r.id, game: r.game, host: r.host, conv: r.conversation_id, seats: r.seats, opts: r.opts || {}, state: r.state, ver: r.ver, turn: r.turn, status: r.status, winner: r.winner, updated_at: r.updated_at });
  const canon = o => JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]]));
  const myName = () => { const p = me() || {}; return String(p.display_name || p.name || p.username || 'Player').slice(0, 24); };
  const mySeat = m => m.seats.findIndex(s => s.u === UID());
  const REASON = { not_signed_in: 'Sign in first.', not_allowed: 'This game is not open to you.', gone: 'This game has ended or was removed.', full: 'Everyone already joined this game.', too_many_active: 'You have too many games running. Finish or leave one first.', not_in_chat: 'Pick a chat you are in.', stale: 'Your friend moved first.', suspended: 'This account is suspended, so games are paused.', bad_game: 'That game is not available.', bad_seats: 'Pick between 1 and 4 players.', too_big: 'That game state is too large.' };
  const why = r => REASON[r] || 'Something went wrong. Try again.';

  /* ---------------------------------------------------------- state */
  let page = null, prevFocus = null, chan = null, chanOk = false, lobbyT = 0, safeT = 0;
  let cur = null;                         // the match on screen: { m, shown, ui, busy, anim, auto, root, game, q }
  let presetConv = null;                  // chat the page was opened from

  /* ---------------------------------------------------------- realtime */
  function ensureChannel() {
    const c = sb(), p = me(); if (!c || !p || chan) return;
    try {
      chan = c.channel('vn-col-' + p.id).on('postgres_changes', { event: '*', schema: 'public', table: 'col_matches' }, pl => {
        const row = pl && pl.new && pl.new.id ? pl.new : null;
        if (row) onRemote(fromRow(row));
        if (page && !page.hidden && !cur) refreshLobbySoon();
      }).subscribe(st => {
        if (st === 'SUBSCRIBED') { if (chanOk && cur) refetch(); chanOk = true; }
      });
    } catch (e) { chan = null; }
  }
  function dropChannel() { try { if (chan && sb()) sb().removeChannel(chan); } catch (_) {} chan = null; chanOk = false; }
  function onRemote(m) { if (cur && cur.m.id === m.id) adopt(m); }
  async function refetch() {
    if (!cur) return;
    try { const r = await rpc('vn_col_get', { p_id: cur.m.id }); if (r && r.ok) adopt(fromRow2(r.match)); } catch (_) {}
  }
  const fromRow2 = j => ({ id: j.id, game: j.game, host: j.host, conv: j.conv, seats: j.seats, opts: j.opts || {}, state: j.state, ver: j.ver, turn: j.turn, status: j.status, winner: j.winner, updated_at: j.updated_at });
  function armSafety() {
    clearInterval(safeT);
    safeT = setInterval(() => { if (cur && !D.hidden && cur.m.status !== 'done' && !cur.busy && !cur.anim && mySeat(cur.m) !== cur.m.turn) refetch(); }, 30000);
  }
  D.addEventListener('visibilitychange', () => { if (!D.hidden && cur) refetch(); });

  /* ---------------------------------------------------------- adopt + animate */
  function adopt(m) {
    const c = cur; if (!c || m.id !== c.m.id) return;
    const same = m.ver === c.m.ver && m.status === c.m.status && canon(m.seats) === canon(c.m.seats);
    if (m.ver < c.m.ver || same) return;
    c.m = m; if (!c.dockInit) chatInit(c);
    if (c.busy || c.anim) { c.q = true; return; }
    c.shown = m.state; paint();
    if (mySeat(m) === m.turn && m.status === 'playing') { try { settings.get('sound') && navigator.vibrate && navigator.vibrate(12); } catch (_) {} }
    autoAI();
  }
  /* v107: tiny move / win / lose sounds (WebAudio, no files) + a short buzz, only when the "sound" preference is on */
  let actx = null;
  function blip(kind) {
    if (!settings.get('sound')) return;
    if (window.VNColStyle && VNColStyle.sound && (kind !== 'me' || VNColStyle.get('snd') !== 'soft')) { try { navigator.vibrate && navigator.vibrate(kind === 'win' ? [20, 40, 20, 40, 30] : kind === 'lose' ? [60] : kind === 'hit' ? [30] : kind === 'step' || kind === 'roll' ? [4] : [8]); } catch (_) {} if (VNColStyle.sound(kind)) return; }
    try {
      const buzz = kind === 'win' ? [20, 40, 20, 40, 30] : kind === 'lose' ? [60] : [8];
      navigator.vibrate && navigator.vibrate(buzz);
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      actx = actx || new AC(); if (actx.state === 'suspended') actx.resume();
      const seq = kind === 'win' ? [[523, 0], [659, .11], [784, .22]] : kind === 'lose' ? [[330, 0], [247, .14]] : [[kind === 'opp' ? 392 : 520, 0]], t0 = actx.currentTime;
      seq.forEach(n => { const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = n[0]; o.connect(g); g.connect(actx.destination);
        g.gain.setValueAtTime(0.0001, t0 + n[1]); g.gain.exponentialRampToValueAtTime(0.12, t0 + n[1] + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + n[1] + (kind === 'win' || kind === 'lose' ? 0.2 : 0.09));
        o.start(t0 + n[1]); o.stop(t0 + n[1] + 0.25); });
    } catch (_) {}
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };

  /* one turn: a person's move (optional) + the bot replies, shown step by step, written once */
  async function runTurn(c, humanMove) {
    const M = c.m, uid = UID(), eng = ENG()[M.game];
    let S = M.state, t = M.turn; const batch = [], steps = [];
    if (humanMove) { S = eng.apply(S, humanMove); batch.push({ s: t, m: humanMove }); steps.push(S); }
    while (S.w == null && batch.length < 20) {
      t = eng.turn(S); const st = M.seats[t];
      if (!st || !(st.ai > 0) || M.host !== uid) break;
      let am; try { am = await think(M.game, S, st.ai); } catch (_) { break; }
      if (cur !== c || c.m.ver !== M.ver) return;                       // the match moved on while the bot was thinking
      batch.push({ s: t, m: am }); S = eng.apply(S, am); steps.push(S);
    }
    if (!batch.length) return;
    const turn = Math.max(0, Math.min(eng.turn(S), M.seats.length - 1)), done = S.w != null;
    c.busy = true; c.anim = true;
    const send = rpc('vn_col_move', { p_id: M.id, p_ver: M.ver, p_moves: batch, p_state: S, p_turn: turn, p_status: done ? 'done' : 'playing', p_winner: done ? S.w : null });
    for (let i = 0; i < steps.length; i++) {
      if (cur !== c) break;
      c.shown = steps[i]; paint(); blip(i === 0 && humanMove ? 'me' : 'opp');
      if (i < steps.length - 1) await sleep(reduced() ? 60 : (batch[i].s === M.turn && humanMove && i === 0 ? 520 : 640));
    }
    let res = null, err = null;
    try { res = await send; } catch (e) { err = e; }
    c.busy = false; c.anim = false;
    if (cur !== c) return;
    if (err || !res) { c.shown = c.m.state; paint(); toast('Could not send your move. Check your connection and try again.', 'error'); return; }
    if (res.ok) { c.m = fromRow2(res.match); c.shown = c.m.state; }
    else if (res.match) { c.m = fromRow2(res.match); c.shown = c.m.state; if (res.reason === 'stale' || res.reason === 'not_your_turn') toast(why('stale')); else toast(why(res.reason)); }
    else { c.shown = c.m.state; toast(why(res.reason)); }
    if (c.q) { c.q = false; }
    paint(); autoAI();
  }
  async function autoAI() {
    const c = cur; if (!c || c.busy || c.anim || c.auto) return;
    const M = c.m, uid = UID(); if (M.status !== 'playing' || M.host !== uid) return;
    const st = M.seats[M.turn]; if (!st || !(st.ai > 0)) return;
    c.auto = true; paint();
    try { await sleep(reduced() ? 0 : 350); if (cur === c) await runTurn(c, null); } finally { c.auto = false; if (cur === c) paint(); }
  }
  function play(move) {
    const c = cur; if (!c || c.busy || c.anim || c.auto) return;
    const M = c.m, my = mySeat(M); if (M.status !== 'playing' || my < 0 || my !== M.turn) return;
    const eng = ENG()[M.game]; let mv;
    if (eng.valid) { if (!eng.valid(M.state, move)) return; mv = move; }        /* v108: games with hidden moves (Rock Paper Scissors) check a move instead of listing them */
    else { const ms = eng.moves(M.state), key = canon(move); mv = ms.find(x => canon(x) === key) || ms.find(x => Object.keys(move).every(k => x[k] === move[k])); if (!mv) return; }   /* v113: a tap sends {k,i}; Ludo's listed moves also carry "to", so the exact match never hit and token taps were dropped */
    runTurn(c, mv);
  }

  /* ---------------------------------------------------------- creating / joining */
  function seatsFor(game, n, mode, lvl) {
    const out = [{ ai: 0, n: myName() }];
    for (let i = 1; i < n; i++) out.push(mode === 'bots' || mode === 'local' ? { ai: lvl, n: BOTN[(i - 1) % 3] } : { ai: 0, n: 'Friend' });
    return out;
  }
  async function createMatch(game, seats, conv, opts, cs) {
    await ready(); cs = cs > 0 && cs < seats.length ? cs : 0;
    const eng = ENG()[game], S = eng.init({ n: seats.length, seed: window.VNColEngines.newSeed(), o: opts || {} });
    const args = { p_game: game, p_seats: seats, p_opts: opts || {}, p_state: S, p_turn: eng.turn(S), p_conv: conv || null };
    let r;
    if (cs > 0) {
      try { r = await rpc('vn_col_create', Object.assign({ p_creator_seat: cs }, args)); }
      catch (err) {                                                       // migration 042 not applied yet: the creator takes seat 0 and the seats are re-ordered to match
        const sw = seats.slice(); const t = sw[0]; sw[0] = sw[cs]; sw[cs] = t;
        r = await rpc('vn_col_create', Object.assign({}, args, { p_seats: sw }));
      }
    } else r = await rpc('vn_col_create', args);
    if (!r || !r.ok) throw Object.assign(new Error(r && r.reason || 'failed'), { reason: r && r.reason });
    return fromRow2(r.match);
  }
  async function sendCard(m, conv) {
    const c = sb(), p = me(); if (!c || !p || !conv) return false;
    const open = m.seats.filter(s => !s.u && !(s.ai > 0)).length, g = gameOf(m.game) || {};
    const card = { m: m.id, g: m.game, n: g.n || m.game, p: m.seats.length, o: open, h: myName() };
    const { error } = await c.from('messages').insert({ conversation_id: conv, sender_id: p.id, content: MARK + JSON.stringify(card), message_type: 'text' });
    if (error) { console.error(error); return false; }
    return true;
  }
  async function startGame(game, n, mode, lvl, conv, go) {
    try {
      if (mode === 'local') { lsSet('vn_col_last', JSON.stringify({ g: game, n, mode, lvl })); return await openMatch(await createLocal(game, n, lvl, go)); }
      const m = await createMatch(game, seatsFor(game, n, mode, lvl), mode === 'friends' ? conv : null, Object.assign({}, go || {}, { lvl }));
      lsSet('vn_col_last', JSON.stringify({ g: game, n, mode, lvl }));
      if (mode === 'friends') { const ok = await sendCard(m, conv); toast(ok ? 'Game request sent to the chat.' : 'Game created, but the request could not be sent. Open it from My matches.', ok ? 'success' : 'warning'); }
      await openMatch(m);
    } catch (e) { toast(why(e && e.reason), 'error'); }
  }
  async function joinById(id, convId) {
    try {
      const r = await rpc('vn_col_get', { p_id: id });
      if (!r || !r.ok) return toast(why(r && r.reason), 'warning');
      let m = fromRow2(r.match);
      if (mySeat(m) < 0) {
        if (m.status !== 'open') return toast(why('full'), 'warning');
        const j = await rpc('vn_col_join', { p_id: id, p_name: myName() });
        if (!j || !j.ok) return toast(why(j && j.reason), 'warning');
        m = fromRow2(j.match);
      }
      await openMatch(m);
    } catch (e) { toast('Could not open the game. Check your connection.', 'error'); }
  }

  /* ---------------------------------------------------------- page shell */
  function build() {
    if (page) return page;
    page = D.createElement('div'); page.id = 'vncolPage'; page.className = 'col'; page.hidden = true;
    page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true'); page.setAttribute('aria-labelledby', 'vncolTitle');
    page.innerHTML = '<div class="col-grab" hidden aria-hidden="true"></div><div class="col-head"><button type="button" class="col-back" id="vncolBack" aria-label="Back">' + svg('<path d="M15 18l-6-6 6-6"/>') + '</button><h2 id="vncolTitle">VN Colosseum</h2><button type="button" class="col-more col-expand" id="vncolExpand" aria-label="Full screen" hidden>' + svg('<path d="M4 14v6h6M20 10V4h-6M4 20l7-7M20 4l-7 7"/>') + '</button><button type="button" class="col-more" id="vncolMore" aria-label="Match options" hidden>' + svg('<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>') + '</button></div><div class="col-body" id="vncolBody"></div>';
    D.body.appendChild(page);
    page.querySelector('#vncolBack').addEventListener('click', () => back());
    page.querySelector('#vncolMore').addEventListener('click', matchMenu);
    page.querySelector('#vncolExpand').addEventListener('click', () => setInline(false));
    const vh = () => { try { page.style.setProperty('--vh-col', ((window.visualViewport ? visualViewport.height : innerHeight) / 100) + 'px'); } catch (_) {} };
    vh(); addEventListener('resize', vh); try { visualViewport && visualViewport.addEventListener('resize', vh); } catch (_) {}
    page.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); back(); } });
    return page;
  }
  const body = () => $('vncolBody');
  /* v113: inline play. Started from a chat, the games page rises as a bottom sheet over that chat (the chat stays visible above it); the corner button makes it full screen. */
  function setInline(on) {
    if (!page) return; page.classList.toggle('col-inline', !!on); const x = page.querySelector('#vncolExpand'); if (x) x.hidden = !on;
    const g = page.querySelector('.col-grab'); if (g) g.hidden = !on;
  }
  function open(conv, opts) {
    if (D.documentElement.classList.contains('vn-off-colosseum') && !D.documentElement.classList.contains('vn-admin')) return toast('VN Colosseum is switched off for now.', 'warning');
    build(); presetConv = conv && conv.id ? conv : (typeof conv === 'string' ? { id: conv } : null);
    prevFocus = D.activeElement; page.hidden = false; setInline(!!(presetConv && settings.get('inl') && !(opts && opts.full))); void page.offsetWidth; page.classList.add('show');
    try { window.VNBack && VNBack.push('colosseum', () => close(true)); } catch (_) {}
    ensureChannel(); showLobby();
    const f = $('vncolBack'); if (f) try { f.focus({ preventScroll: true }); } catch (_) {}
  }
  function close(fromBack) {
    if (!page || page.hidden) return;
    leaveMatch(true); page.classList.remove('show'); dropChannel(); clearTimeout(lobbyT);
    const done = () => { page.hidden = true; }; if (reduced()) done(); else setTimeout(done, 220);
    try { if (!fromBack && window.VNBack && VNBack.has('colosseum')) VNBack.pop('colosseum'); } catch (_) {}
    if (prevFocus && prevFocus.isConnected) try { prevFocus.focus({ preventScroll: true }); } catch (_) {}
    prevFocus = null;
  }
  function back() { if (cur) { leaveMatch(); showLobby(); try { window.VNBack && VNBack.has('colmatch') && VNBack.pop('colmatch'); } catch (_) {} } else close(); }
  function leaveMatch(silent) { clearInterval(safeT); cur = null; chatState = null; const mb = $('vncolMore'); if (mb) mb.hidden = true; const t = $('vncolTitle'); if (t) t.textContent = 'VN Colosseum'; }

  /* ---------------------------------------------------------- lobby */
  const ago = ts => { const s = (Date.now() - new Date(ts).getTime()) / 1000; return s < 60 ? 'now' : s < 3600 ? Math.floor(s / 60) + ' m' : s < 86400 ? Math.floor(s / 3600) + ' h' : Math.floor(s / 86400) + ' d'; };
  function rowStatus(r) {
    const my = mySeat(r);
    if (r.status === 'open') return ['Waiting for players', 'wait'];
    if (r.status === 'done') return [r.winner === -1 ? 'Draw' : r.winner === my ? 'You won 🎉' : 'You lost', r.winner === my ? 'win' : 'lose'];
    if (my === r.turn) return ['Your turn', 'turn'];
    const s = r.seats[r.turn]; return ['Waiting for ' + esc(s && s.ai > 0 ? 'bot' : (s && s.n) || 'player'), 'wait'];
  }
  function showLobby() {
    leaveMatch(); const b = body(); if (!b) return;
    const conv = presetConv && chatChoices().find(c => c.id === presetConv.id);
    let h = '';
    if (conv) h += '<div class="col-chip"><span>Playing with <b>' + esc(conv.title) + '</b></span><button type="button" data-a="unchat" aria-label="Not from this chat">✕</button></div>';
    h += '<button type="button" class="col-card k-a col-stylecard" data-a="style"><span class="col-ic">🎨</span><b>Make it yours</b><small>Piece sets, board themes, moods, move effects and emoji reactions.</small></button>';
    h += '<section class="col-score" id="vncolScore" hidden></section>';
    h += '<section class="col-mine" id="vncolMine" hidden><div class="col-cap">My matches</div><div class="col-list" id="vncolList"></div></section>';
    GROUPS.forEach((gn, gi) => {
      h += '<div class="col-cap">' + gn + '</div><div class="col-grid">' + GAMES.filter(g => g.g === gi).map(g =>
        '<button type="button" class="col-card k-' + g.k + '" data-g="' + g.id + '"><span class="col-ic">' + svg(g.i) + '</span><b>' + esc(g.n) + '</b><small>' + esc(g.d) + '</small><em>' + esc(g.who) + '</em></button>').join('') + '</div>';
    });
    h += '<div class="col-stats" id="vncolStats" hidden></div><p class="col-note">Every move is saved to your account, so a game keeps going when you close the app. Finished games are tidied up after 2 days.</p>';
    b.innerHTML = h; b.onclick = lobbyClick; b.scrollTop = 0;
    $('vncolTitle').textContent = 'VN Colosseum';
    loadList(); loadStats(); ready().then(() => VNColStyle.apply(page)).catch(() => {});
  }
  function lobbyClick(e) {
    const t = e.target.closest('[data-g],[data-m],[data-a]'); if (!t) return;
    if (t.dataset.a === 'unchat') { presetConv = null; return showLobby(); }
    if (t.dataset.a === 'style') return ready().then(() => VNColStyle.sheet({ page, settings, onChange: () => VNColStyle.apply(page) })).catch(() => toast('Could not load the games. Check your connection.', 'error'));
    if (t.dataset.g) return setup(t.dataset.g);
    if (t.dataset.m) return joinById(t.dataset.m);
  }
  let listBusy = false;
  async function loadList() {
    if (listBusy) return; listBusy = true;
    try {
      const rows = await rpc('vn_col_list', { p_limit: 20 }), box = $('vncolList'), sec = $('vncolMine'); if (!box || !sec || cur) return;
      sec.hidden = !rows.length; paintLobbyScore(rows);
      box.innerHTML = rows.map(r => {
        const g = gameOf(r.game) || { n: r.game, i: '', k: 'a' }, st = rowStatus(r), names = r.seats.map(s => s.n || 'Player').filter((_, i) => i !== mySeat(r)).slice(0, 3).join(', ');
        return '<button type="button" class="col-row s-' + st[1] + '" data-m="' + esc(r.id) + '"><span class="col-ic k-' + g.k + '">' + svg(g.i) + '</span><span class="col-rt"><b>' + esc(g.n) + '</b><small>vs ' + esc(names || 'bots') + ' · ' + ago(r.updated_at) + '</small></span><span class="col-rs">' + st[0] + '</span></button>';
      }).join('');
    } catch (_) {} finally { listBusy = false; }
  }
  const refreshLobbySoon = () => { clearTimeout(lobbyT); lobbyT = setTimeout(loadList, 500); };
  async function loadStats() {
    try {
      const rows = await rpc('vn_col_my_stats'), box = $('vncolStats'); if (!box || !rows.length) return;
      const t = rows.reduce((a, r) => ({ p: a.p + r.played, w: a.w + r.won }), { p: 0, w: 0 }); try { window.VNColStyle && VNColStyle.setServerWins(t.w); } catch (_) {}
      box.hidden = false; box.innerHTML = '<b>' + t.p + '</b> played · <b>' + t.w + '</b> won · <b>' + (t.p ? Math.round(100 * t.w / t.p) : 0) + '%</b> win rate';
    } catch (_) {}
  }

  /* ---------------------------------------------------------- chats the person can invite */
  function chatChoices() {
    const items = (typeof lastLoadedConversationItems !== 'undefined' ? lastLoadedConversationItems : []) || [];
    return items.map(i => {
      const c = i.conversation || {}, o = i.other || {}, group = !!(c.type && c.type !== 'direct');
      return { id: c.id, group, title: group ? (c.name || 'Group') : (o.display_name || o.username || c.name || 'Chat'), t: i.lastMessage ? new Date(i.lastMessage.created_at).getTime() : 0 };
    }).filter(c => c.id).sort((a, b) => b.t - a.t);
  }

  /* ---------------------------------------------------------- setup sheet */
  function setup(gameId) {
    const g = gameOf(gameId); if (!g) return;
    const last = (() => { try { return JSON.parse(lsGet('vn_col_last', 'null')) || {}; } catch (_) { return {}; } })();
    const chats = chatChoices();
    const gopt = {}; (g.o || []).forEach(d => { gopt[d.k] = d.d; }); try { Object.assign(gopt, JSON.parse(lsGet('vn_col_go_' + g.id, '{}')) || {}); } catch (_) {}
    let n = Math.max(g.min, Math.min(g.max, last.g === g.id && last.n ? last.n : g.min)), mode = last.mode === 'friends' && chats.length ? 'friends' : last.mode === 'local' ? 'local' : 'bots', lvl = settings.get('lvl');
    if (presetConv) mode = 'friends';
    let conv = presetConv && presetConv.id || (chats[0] && chats[0].id) || '';
    const old = $('vncolSheet'); if (old) old.remove();
    const sh = D.createElement('div'); sh.id = 'vncolSheet'; sh.className = 'col-sheet';
    sh.innerHTML = '<div class="col-sheet-b" role="dialog" aria-label="' + esc(g.n) + '"><div class="col-handle"></div><div class="col-sh-h"><span class="col-ic k-' + g.k + '">' + svg(g.i) + '</span><div><b>' + esc(g.n) + '</b><small>' + esc(g.d) + '</small></div></div><div id="vncolSetup"></div></div>';
    D.body.appendChild(sh); requestAnimationFrame(() => sh.classList.add('show'));
    const shut = () => { sh.classList.remove('show'); setTimeout(() => sh.remove(), 200); };
    const seg = (label, key, opts, val) => '<div class="col-f"><label>' + label + '</label><div class="col-seg" data-k="' + key + '">' + opts.map(o => '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (String(o[0]) === String(val)) + '">' + o[1] + '</button>').join('') + '</div></div>';
    const draw = () => {
      let h = seg('Play against', 'mode', [['local', 'Computer (offline)'], ['bots', 'Bots'], ['friends', 'Friends']], mode);
      if (g.min !== g.max) { const o = []; for (let i = g.min; i <= g.max; i++) o.push([i, String(i)]); h += seg('Players (you + ' + (n - 1) + ')', 'n', o, n); }
      (g.o || []).forEach(d => { h += seg(d.l, 'o:' + d.k, d.v, gopt[d.k]); });
      if (mode === 'bots' || mode === 'local') h += seg('Bot level', 'lvl', [[1, 'Easy'], [2, 'Normal'], [3, 'Hard']], lvl);
      else {
        h += '<div class="col-f"><label for="vncolConv">Send the request to</label>' + (chats.length ? '<select id="vncolConv">' + chats.map(c => '<option value="' + esc(c.id) + '"' + (c.id === conv ? ' selected' : '') + '>' + esc(c.title) + (c.group ? ' (group)' : '') + '</option>').join('') + '</select>' : '<p class="col-hint">Start a chat first, then invite a friend from it.</p>') + '</div>';
        h += '<p class="col-hint">' + (n > 2 ? (n - 1) + ' seats open for friends. ' : '') + 'If nobody joins, you can start with bots instead.</p>';
      }
      h += '<div class="col-actions"><button type="button" class="col-ghost" data-x="1">Cancel</button><button type="button" class="col-go" id="vncolGo"' + (mode === 'friends' && !chats.length ? ' disabled' : '') + '>' + (mode === 'friends' ? 'Send request' : mode === 'local' ? 'Play vs computer' : 'Start game') + '</button></div>';
      $('vncolSetup').innerHTML = h;
    };
    draw();
    sh.addEventListener('click', async e => {
      if (e.target === sh || e.target.closest('[data-x]')) return shut();
      const b = e.target.closest('.col-seg button');
      if (b) { const k = b.parentNode.dataset.k, v = b.dataset.v; if (k === 'mode') mode = v; else if (k === 'n') n = +v; else if (k.indexOf('o:') === 0) { const d = (g.o || []).find(x => x.k === k.slice(2)); gopt[d.k] = typeof d.v[0][0] === 'number' ? +v : v; } else if (k === 'lvl') { lvl = +v; settings.set('lvl', lvl); } return draw(); }
      if (e.target.closest('#vncolGo')) {
        const go = $('vncolGo'); if (go.disabled) return; go.disabled = true; go.textContent = 'Starting…';
        if (mode === 'friends') { const s = $('vncolConv'); conv = s ? s.value : conv; }
        shut(); if (g.o) lsSet('vn_col_go_' + g.id, JSON.stringify(gopt)); await startGame(g.id, n, mode, lvl, conv, g.o ? gopt : null);
      }
    });
    sh.addEventListener('change', e => { if (e.target.id === 'vncolConv') conv = e.target.value; });
  }

  /* ---------------------------------------------------------- match screen */
  async function openMatch(m) {
    try { await ready(); } catch (_) { return toast('Could not load the game. Check your connection.', 'error'); }
    if (!page || page.hidden) open();
    leaveMatch(); const g = gameOf(m.game) || { n: m.game };
    cur = { m, shown: m.state, ui: {}, busy: false, anim: false, auto: false, q: false, game: m.game, root: null, built: false };
    const b = body(); b.onclick = matchClick; b.scrollTop = 0;
    b.innerHTML = '<div class="col-match"><div class="col-players" id="vncolPlayers"></div><div class="col-sc" id="vncolScoreDock" hidden></div><div class="col-status" id="vncolStatus" role="status" aria-live="polite"></div><div class="col-board" id="vncolBoard"></div><div class="col-wait" id="vncolWait" hidden></div><div class="col-result" id="vncolResult" hidden></div></div><div class="col-chat-dock" id="vncolChatDock" hidden></div>';
    $('vncolTitle').textContent = g.n; $('vncolMore').hidden = false;
    try { window.VNBack && VNBack.push('colmatch', () => { leaveMatch(); showLobby(); }); } catch (_) {}
    try { VNColStyle.apply(page); } catch (_) {}
    ensureChannel(); armSafety(); paint(); autoAI(); chatInit(cur); paintDockScore();
  }
  function ctxFor(c) {
    const M = c.m, my = mySeat(M), S = c.shown, live = M.status === 'playing' && c.shown === M.state;
    return {
      S, game: M.game, my, ui: c.ui, flip: my === 1 && (M.game === 'chk' || M.game === 'chs'), names: namesOf(M),
      can: live && my >= 0 && my === M.turn && !c.busy && !c.anim && !c.auto && S.w == null,
      play, repaint: () => paint(), sfx: k => blip(k)
    };
  }
  function namesOf(M) { const uid = UID(); return M.seats.map(s => s.ai > 0 ? (s.n || 'Bot') : s.u === uid ? 'You' : (s.n || 'Friend')); }
  function paint() {
    const c = cur; if (!c) return; const M = c.m, B = window.VNColBoards[M.game], root = $('vncolBoard'); if (!root || !B) return;
    const open = M.status === 'open', abandoned = M.status === 'abandoned';
    root.hidden = open || abandoned;
    const ctx = ctxFor(c);
    if (!open && !abandoned) {
      root.__ctx = ctx;
      try { if (!c.built) { B.build(root, ctx); c.built = true; } B.paint(root, ctx); } catch (e) { console.error('[colosseum] paint', e); }
    }
    paintPlayers(M, ctx, B); paintStatus(M, ctx); paintWait(M); paintResult(M, ctx);
  }
  function paintPlayers(M, ctx, B) {
    let cols = []; try { cols = B.colors(ctx.S); } catch (_) {}
    let turn = -1; try { if (M.status === 'playing' && ctx.S.w == null) turn = ENG()[M.game].turn(cur.shown); } catch (_) {}
    $('vncolPlayers').innerHTML = M.seats.map((s, i) => {
      const nm = ctx.names[i] + (s.ai > 0 ? ' · ' + LVL[s.ai] : '') + (!s.u && !(s.ai > 0) ? ' · waiting' : '');
      const on = turn === i, thinking = on && s.ai > 0;
      return '<div class="col-pl' + (on ? ' on' : '') + (i === ctx.my ? ' me' : '') + (thinking ? ' think' : '') + '" style="--c:' + (cols[i] || '#888') + '"><i></i><span>' + esc(nm) + '</span><em>…</em></div>';
    }).join('');
  }
  function paintStatus(M, ctx) {
    const el = $('vncolStatus'), S = ctx.S; let t = '';
    if (M.status === 'open') t = 'Waiting for players to join';
    else if (M.status === 'abandoned') t = 'This game was closed';
    else if (M.status === 'done' || S.w != null) { const w = M.winner != null ? M.winner : S.w; t = w === -1 ? 'It\u2019s a draw' : ctx.my < 0 ? ctx.names[w] + ' won' : w === ctx.my ? 'You won!' : ctx.names[w] + ' won'; }
    else if (ctx.my < 0) t = ctx.names[M.turn] + ' is playing (you are watching)';
    else if (ctx.my === M.turn) t = cur.busy || cur.anim ? 'Sending…' : 'Your turn';
    else { const s = M.seats[M.turn]; t = s && s.ai > 0 ? (s.n || 'Bot') + ' is thinking…' : 'Waiting for ' + ctx.names[M.turn]; }
    el.textContent = t; el.classList.toggle('mine', ctx.can);
  }
  function paintWait(M) {
    const el = $('vncolWait'); if (!el) return; const isHost = M.host === UID();
    el.hidden = M.status !== 'open'; if (el.hidden) return;
    el.innerHTML = '<div class="col-seats">' + M.seats.map((s, i) => '<div class="col-seat' + (s.u || s.ai > 0 ? ' in' : '') + '"><span class="col-ic">' + (s.u || s.ai > 0 ? svg('<path d="M20 6L9 17l-5-5"/>') : '<i class="col-spin"></i>') + '</span><b>' + esc(s.ai > 0 ? (s.n || 'Bot') + ' (bot)' : s.u ? (s.u === (me() && me().id) ? 'You' : s.n) : 'Open seat') + '</b></div>').join('') + '</div>' +
      (isHost ? '<p class="col-hint">Friends join from the request in your chat. If nobody is around, play against bots instead.</p><div class="col-actions"><button type="button" class="col-ghost" data-a="again">Send request again</button><button type="button" class="col-go" data-a="fill">Start now with bots</button></div>' : '<p class="col-hint">You joined. The game starts when every seat is taken.</p>');
  }
  function paintResult(M, ctx) {
    const el = $('vncolResult'); if (!el) return; const S = ctx.S, done = (M.status === 'done' || S.w != null) && cur.shown === M.state;
    const was = el.hidden; el.hidden = !done; if (!done) return;
    const w = M.winner != null ? M.winner : S.w, my = ctx.my;
    if (was && cur && !cur.sounded) { cur.sounded = 1; if (w === my && my >= 0 && !(M.opts && M.opts.local && false)) { try { const un = VNColStyle.addWin(M.id); if (un.length) setTimeout(() => toast('Unlocked: ' + un.join(', ') + ' 🎉'), 900); refillBar(); } catch (_) {} } blip(w === my ? 'win' : w === -1 ? 'me' : 'lose'); try { if (my >= 0 && window.VNColStyle) VNColStyle.celebrate(w === my ? 'win' : w === -1 ? 'draw' : 'lose'); } catch (_) {} }
    const head = w === -1 ? 'It’s a draw' : my < 0 ? ctx.names[w] + ' won' : w === my ? 'You won! 🎉' : (M.seats[w] && M.seats[w].ai > 0 ? (M.seats[w].n || 'Bot') : ctx.names[w]) + ' won';
    el.innerHTML = '<b>' + esc(head) + '</b><div class="col-actions"><button type="button" class="col-ghost" data-a="lobby">All games</button>' + (my >= 0 ? '<button type="button" class="col-go" data-a="rematch">Rematch</button>' : '') + '</div>';
    h2hLine(M, w, my, el);
  }
  /* v112/v113: score against a friend. Server tally (migration 043); if that is not applied yet, a small tally of my own results on this phone.
     One cached lookup feeds the result card, the match dock, the lobby scoreboard and the chat game card. */
  const h2hCache = {};
  const h2hKey = (u, g) => u + '|' + (g || '*');
  async function h2hGet(u, game, fresh) {
    if (!u) return null; const k = h2hKey(u, game), hit = h2hCache[k];
    if (!fresh && hit && Date.now() - hit.t < 45000) return hit.v;
    let v = null; try { const r = await rpc('vn_col_h2h', { p_other: u, p_game: game || null }); if (r && typeof r.w === 'number') v = r; } catch (_) {}
    if (!v) { let o = {}; try { o = JSON.parse(lsGet('vn_col_h2h_' + u, '{}')) || {}; } catch (_) {} v = { w: o.w || 0, l: o.l || 0, d: o.d || 0 }; }
    h2hCache[k] = { t: Date.now(), v }; return v;
  }
  function h2hNote(M, w, my, other) {                              // phone-side tally, one count per match id
    const k = 'vn_col_h2h_' + other.u; let o = {}; try { o = JSON.parse(lsGet(k, '{}')) || {}; } catch (_) {}
    o.w = o.w || 0; o.l = o.l || 0; o.d = o.d || 0; o.seen = o.seen || [];
    if (o.seen.indexOf(M.id) < 0) { if (w === my) o.w++; else if (w === -1) o.d++; else o.l++; o.seen = o.seen.concat(M.id).slice(-30); lsSet(k, JSON.stringify(o)); }
  }
  const scoreText = (t, name) => 'You ' + t.w + ' – ' + t.l + ' ' + (name || 'Friend') + (t.d ? ' · ' + t.d + ' draw' + (t.d > 1 ? 's' : '') : '');
  const humanOther = (M, my) => { if (my < 0 || M.seats.length !== 2 || (M.opts && M.opts.local) || isLocalId(M.id)) return null; const o = M.seats[1 - my]; return o && o.u && !(o.ai > 0) ? o : null; };
  async function h2hLine(M, w, my, el) {
    const other = humanOther(M, my); if (!other) return;
    h2hNote(M, w, my, other); delete h2hCache[h2hKey(other.u, M.game)]; delete h2hCache[h2hKey(other.u, null)];
    const t = await h2hGet(other.u, M.game, true);
    if (!cur || cur.m.id !== M.id) return; cur.h2h = t;
    paintDockScore();
    if (el.hidden || !(t.w + t.l + t.d)) return;
    const old = el.querySelector('.col-h2h'); if (old) old.remove();
    const n = document.createElement('small'); n.className = 'col-h2h'; n.textContent = scoreText(t, other.n);
    el.insertBefore(n, el.querySelector('.col-actions'));
  }
  /* match dock: a small "You 3 – 2 Sam" chip under the players while a two-person match is open */
  async function paintDockScore() {
    const c = cur, box = $('vncolScoreDock'); if (!c || !box) return; const my = mySeat(c.m), other = humanOther(c.m, my);
    if (!other) { box.hidden = true; return; }
    const t = c.h2h || await h2hGet(other.u, c.m.game); if (cur !== c || !t) return;
    box.hidden = !(t.w + t.l + t.d); if (!box.hidden) box.textContent = scoreText(t, other.n);
  }
  /* lobby: the people I play most, with the running score over every game */
  async function paintLobbyScore(rows) {
    const box = $('vncolScore'); if (!box || cur) return; const uid = UID(), seen = {}, names = {};
    (rows || []).forEach(r => (r.seats || []).forEach(s => { if (s.u && s.u !== uid && !(s.ai > 0) && !seen[s.u]) { seen[s.u] = 1; names[s.u] = s.n; } }));
    const ids = Object.keys(seen).slice(0, 5); if (!ids.length) { box.hidden = true; return; }
    const out = await Promise.all(ids.map(async u => ({ u, n: names[u], t: await h2hGet(u, null) })));
    if (!$('vncolScore') || cur) return;
    const list = out.filter(x => x.t && x.t.w + x.t.l + x.t.d > 0).sort((a, b) => (b.t.w + b.t.l + b.t.d) - (a.t.w + a.t.l + a.t.d));
    box.hidden = !list.length; if (!list.length) return;
    box.innerHTML = '<div class="col-cap">Scoreboard</div><div class="col-sb">' + list.map(x => '<div class="col-sbr' + (x.t.w > x.t.l ? ' up' : x.t.w < x.t.l ? ' down' : '') + '"><b>' + esc(x.n || 'Friend') + '</b><span>' + x.t.w + ' – ' + x.t.l + (x.t.d ? ' · ' + x.t.d + 'd' : '') + '</span></div>').join('') + '</div>';
  }
  const refillBar = () => { const em = $('vncolEmo'), ST = window.VNColStyle; if (em && ST) em.innerHTML = ST.bar().map(e => '<button type="button" data-e="' + e + '" aria-label="Send ' + e + '">' + e + '</button>').join(''); };
  async function matchClick(e) {
    const a = e.target.closest('[data-a]'); if (!a || !cur) return; const M = cur.m;
    if (a.dataset.a === 'lobby') return back();
    if (a.dataset.a === 'fill') { a.disabled = true; try { const r = await rpc('vn_col_fill_ai', { p_id: M.id, p_level: settings.get('lvl') }); if (r && r.ok) { cur.m = fromRow2(r.match); cur.shown = cur.m.state; paint(); autoAI(); } else toast(why(r && r.reason)); } catch (_) { toast('Could not start. Try again.', 'error'); a.disabled = false; } return; }
    if (a.dataset.a === 'again') { const ok = await sendCard(M, M.conv); toast(ok ? 'Request sent again.' : 'Could not send the request.', ok ? 'success' : 'warning'); return; }
    if (a.dataset.a === 'rematch') {
      a.disabled = true; const my0 = mySeat(M), cs = M.seats.length === 2 ? (my0 === 0 ? 1 : 0) : 0;      // v112: two-player rematches swap sides (the other seat moves first this time)
      const seats = M.seats.map((s, i) => i === cs ? { ai: 0, n: myName() } : (s.ai > 0 ? { ai: s.ai, n: s.n } : { ai: 0, n: s.n || 'Friend' }));
      try { if (M.opts && M.opts.local) { const lm = await createLocal(M.game, M.seats.length, (M.seats.find(x => x.ai > 0) || {}).ai || 2, M.opts, cs); leaveMatch(); await openMatch(lm); return; } const humans = M.seats.some((s, i) => i !== my0 && !s.ai); const nm = await createMatch(M.game, seats, humans ? M.conv : null, M.opts, cs); if (humans && M.conv) await sendCard(nm, M.conv); leaveMatch(); await openMatch(nm); }
      catch (err) { toast(why(err && err.reason), 'error'); a.disabled = false; }
    }
  }
  /* v97: a styled bottom sheet instead of the browser's own dialog */
  function askSheet(o) {
    return new Promise(res => {
      const old = $('vncolAsk'); if (old) old.remove();
      const el = D.createElement('div'); el.id = 'vncolAsk'; el.className = 'col-ask';
      el.innerHTML = '<div class="col-ask-b" role="alertdialog" aria-modal="true" aria-labelledby="vncolAskT" aria-describedby="vncolAskD"><b id="vncolAskT">' + esc(o.title) + '</b><p id="vncolAskD">' + esc(o.text) + '</p><div class="col-ask-bt"><button type="button" data-v="0">' + esc(o.no || 'Stay') + '</button><button type="button" data-v="1" class="danger">' + esc(o.yes) + '</button></div></div>';
      let done = false;
      const end = v => { if (done) return; done = true; D.removeEventListener('keydown', key, true); el.classList.remove('on'); setTimeout(() => el.remove(), 160); res(v); };
      const key = e => { if (e.key === 'Escape') { e.stopPropagation(); end(false); } };
      el.addEventListener('click', e => { if (e.target === el) return end(false); const b = e.target.closest('button[data-v]'); if (b) end(b.dataset.v === '1'); });
      D.addEventListener('keydown', key, true);
      (page || D.body).appendChild(el); requestAnimationFrame(() => { el.classList.add('on'); const f = el.querySelector('[data-v="0"]'); if (f) f.focus(); });
    });
  }
  function matchMenu() {
    if (!cur) return; const M = cur.m; const old = $('vncolMenu'); if (old) return old.remove();
    const m = D.createElement('div'); m.id = 'vncolMenu'; m.className = 'col-menu';
    const live = M.status === 'playing' || M.status === 'open';
    m.innerHTML = (live ? '<button type="button" data-a="resign">' + (M.status === 'open' ? 'Cancel this game' : 'Leave / resign') + '</button>' : '') + '<button type="button" data-a="menuall">All games</button>';
    page.appendChild(m);
    const off = () => { m.remove(); D.removeEventListener('click', off, true); };
    setTimeout(() => D.addEventListener('click', off, true), 0);
    m.onclick = async e => {
      const a = e.target.closest('button'); if (!a) return; off();
      if (a.dataset.a === 'menuall') return back();
      if (settings.get('ask') && !(await askSheet(M.status === 'open'
        ? { title: 'Cancel this game?', text: 'Nobody has joined yet. The game is closed for everyone.', no: 'Keep it', yes: 'Cancel game' }
        : { title: 'Leave this game?', text: 'With two players your opponent wins. With more players, a bot takes your seat.', no: 'Keep playing', yes: 'Leave game' }))) return;
      try { const r = await rpc('vn_col_resign', { p_id: M.id }); if (r && r.ok && cur && cur.m.id === M.id) { cur.m = fromRow2(r.match); cur.shown = cur.m.state; paint(); autoAI(); } } catch (_) { toast('Could not leave. Try again.', 'error'); }
    };
  }

  /* ---------------------------------------------------------- chat cards + incoming requests */
  function parseCard(text) { if (typeof text !== 'string' || !text.startsWith(MARK)) return null; try { const j = JSON.parse(text.slice(MARK.length)); return j && typeof j.m === 'string' && /^[0-9a-f-]{36}$/i.test(j.m) && gameOf(j.g) ? j : null; } catch (_) { return null; } }
  function decorate(row, message, j) {
    const text = row.querySelector('.message-text'); if (!text) return;
    const mine = message.sender_id === (me() && me().id), g = gameOf(j.g), age = Date.now() - new Date(message.created_at).getTime();
    const card = D.createElement('div'); card.className = 'col-msg k-' + g.k;
    const sub = (mine ? 'You' : esc(j.h || 'Someone')) + (mine ? ' started a game' : ' invited you') + (j.o ? ' · ' + j.o + (j.o > 1 ? ' seats' : ' seat') + ' open' : '');
    card.innerHTML = '<span class="col-ic">' + svg(g.i) + '</span><span class="col-mt"><b>' + esc(g.n) + '</b><small>' + sub + '</small></span><button type="button" class="col-go"></button>';
    const btn = card.querySelector('button'), expired = age > 14 * 86400000;
    btn.textContent = expired ? 'Expired' : mine ? 'Open' : 'Join'; btn.disabled = expired;
    btn.onclick = ev => { ev.stopPropagation(); open(message.conversation_id ? { id: message.conversation_id } : null); joinById(j.m, message.conversation_id); };
    text.replaceChildren(card); row.querySelectorAll('.link-embed').forEach(n => n.remove());
    const sid = message.sender_id, mid = me() && me().id;                       // v113: the running score with this friend, on the card
    if (sid && mid && sid !== mid && !expired) h2hGet(sid, null).then(t => {
      if (!t || !(t.w + t.l + t.d) || !card.isConnected) return; const sm = card.querySelector('.col-mt small'); if (!sm) return;
      const sc = D.createElement('small'); sc.className = 'col-sc-in'; sc.textContent = scoreText(t, j.h); sm.after(sc);
    }).catch(() => {});
  }
  const prevCreate = typeof window.createMessageElement === 'function' ? window.createMessageElement : null;
  if (prevCreate) {
    window.createMessageElement = function (message) {
      const row = prevCreate.apply(this, arguments);
      try { const j = message && !message.is_deleted && parseCard(message.content); if (j) decorate(row, message, j); } catch (e) { console.error('[colosseum] card', e); }
      return row;
    };
  }
  let popup = null;
  /* ---------------------------------------------------------- v103: message box inside a match
     A match that was started from a chat (or joined from its card) talks in THAT chat: messages typed here are normal chat messages, and
     messages the other player sends there appear here while the board is open. Games against the computer or bots have no box. */
  const CHAT_MAX = 40;
  let chatState = null;                    // { conv, items:[{id,mine,text,t}], open, unread, root }
  const chatText = m => { const t = String(m.content == null ? '' : m.content); if (!t.startsWith('[vn-')) return t; return t.startsWith(MARK) ? '🎮 sent a game' : t.startsWith('[vn-apology]') ? '💌 sent a sorry note' : '✨ sent something special'; };
  function chatInit(c) {
    chatState = null; const dock = $('vncolChatDock'); if (!dock || !c) return;
    const M = c.m, my = mySeat(M), ST = window.VNColStyle; c.dockInit = true;
    if (my < 0 || !ST) { dock.hidden = true; dock.innerHTML = ''; return; }
    const online = !!(M.conv && !(M.opts && M.opts.local) && !isLocalId(M.id) && M.seats.some((s, i) => i !== my && s.u));
    if (online) chatState = { conv: M.conv, items: [], open: false, unread: 0, loaded: false };
    dock.hidden = false;
    dock.innerHTML = '<div class="col-emo" id="vncolEmo" role="group" aria-label="Quick reactions"' + (ST.on('emo') ? '' : ' hidden') + '>' + ST.bar().map(e => '<button type="button" data-e="' + e + '" aria-label="Send ' + e + '">' + e + '</button>').join('') + '</div>' +
      '<div class="col-dock-r">' +
      (online ? '<button type="button" class="col-ibtn' + (ST.on('ov') ? ' on' : '') + '" id="vncolOvBtn" aria-pressed="' + ST.on('ov') + '" aria-label="Show messages on the board" title="Show messages on the board">' + svg('<rect x="3" y="4" width="18" height="14" rx="2"/><rect x="12" y="11" width="7" height="5" rx="1"/>') + '</button>' +
        '<button type="button" class="col-chat-btn" id="vncolChatBtn" aria-expanded="false" aria-controls="vncolChatBox">' + svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>') + '<span>Chat</span><i class="col-chat-dot" id="vncolChatDot" hidden></i></button>' : '') +
      '<button type="button" class="col-ibtn" id="vncolStyBtn" aria-label="Pieces, themes and moods" title="Pieces, themes and moods">🎨</button>' +
      (online ? '<div class="col-chat" id="vncolChatBox" role="group" aria-label="Chat with your opponent" hidden><div class="col-chat-list" id="vncolChatList" aria-live="polite"></div>' +
        '<form class="col-chat-form" id="vncolChatForm" autocomplete="off"><input id="vncolChatIn" type="text" maxlength="500" enterkeyhint="send" placeholder="Message…" aria-label="Message"><button type="submit" aria-label="Send">' + svg('<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>') + '</button></form></div>' : '') +
      '</div>';
    let lastE = 0;
    dock.querySelector('#vncolEmo').onclick = e => {
      const b = e.target.closest('[data-e]'); if (!b || Date.now() - lastE < 350) return; lastE = Date.now(); const em = b.dataset.e;
      if (chatState) chatSend(em);
      else { ST.fly(em, true); if (Math.random() < 0.65) setTimeout(() => { if (cur === c) ST.fly(ST.funny[Math.floor(Math.random() * ST.funny.length)], false); }, 900 + Math.random() * 900); }
      try { settings.get('sound') && navigator.vibrate && navigator.vibrate(8); } catch (_) {}
    };
    dock.querySelector('#vncolStyBtn').onclick = () => ST.sheet({ page, settings, onChange: () => { const em = $('vncolEmo'); if (em) { em.hidden = !ST.on('emo'); refillBar(); } const ob = $('vncolOvBtn'); if (ob) { ob.classList.toggle('on', ST.on('ov')); ob.setAttribute('aria-pressed', String(ST.on('ov'))); } if (cur) paint(); } });
    const ob = dock.querySelector('#vncolOvBtn'); if (ob) ob.onclick = () => { const v = !ST.on('ov'); ST.set('ov', v ? '1' : '0'); ob.classList.toggle('on', v); ob.setAttribute('aria-pressed', String(v)); toast(v ? 'Messages will float over the board.' : 'Messages stay in the chat box.'); };
    if (online) { dock.querySelector('#vncolChatBtn').onclick = () => chatToggle(); dock.querySelector('#vncolChatForm').onsubmit = e => { e.preventDefault(); chatSend(); }; chatLoad(); }
  }
  async function chatLoad() {
    const cs = chatState, c = sb(); if (!cs || !c) return;
    try {
      const { data, error } = await c.from('messages').select('id,sender_id,content,created_at,is_deleted').eq('conversation_id', cs.conv).order('created_at', { ascending: false }).limit(15);
      if (error || chatState !== cs) return;
      const have = new Set(cs.items.map(i => i.id)), uid = UID();
      (data || []).reverse().forEach(m => { if (!have.has(m.id) && !m.is_deleted) cs.items.unshift({ id: m.id, mine: m.sender_id === uid, text: chatText(m), t: m.created_at }); });
      cs.items.sort((a, b) => String(a.t).localeCompare(String(b.t))); cs.loaded = true; chatPaint();
    } catch (_) {}
  }
  function chatPaint() {
    const cs = chatState, list = $('vncolChatList'); if (!cs || !list) return;
    list.innerHTML = cs.items.length ? cs.items.slice(-CHAT_MAX).map(i => '<div class="col-bub' + (i.mine ? ' me' : '') + '">' + esc(i.text) + '</div>').join('') : '<p class="col-chat-empty">Say something to your opponent.</p>';
    list.scrollTop = list.scrollHeight;
    const dot = $('vncolChatDot'); if (dot) { dot.hidden = !cs.unread; dot.textContent = cs.unread > 9 ? '9+' : String(cs.unread || ''); }
  }
  function chatToggle(force) {
    const cs = chatState, box = $('vncolChatBox'), btn = $('vncolChatBtn'); if (!cs || !box) return;
    cs.open = force == null ? !cs.open : !!force; box.hidden = !cs.open; btn.setAttribute('aria-expanded', String(cs.open)); btn.classList.toggle('on', cs.open);
    if (cs.open) { cs.unread = 0; chatPaint(); const f = $('vncolChatIn'); if (f && !reduced()) try { f.focus({ preventScroll: true }); } catch (_) {} }
  }
  async function chatSend(override) {
    const cs = chatState, inp = $('vncolChatIn'), c = sb(), p = me(); if (!cs || !inp || !c || !p) return;
    const text = (typeof override === 'string' ? override : inp.value).trim(); if (!text) return; if (typeof override !== 'string') inp.value = '';
    try { window.VNColStyle && VNColStyle.say(text, true); } catch (_) {}
    const tmp = 'tmp-' + Date.now(); cs.items.push({ id: tmp, mine: true, text, t: new Date().toISOString() }); chatPaint();
    const { data, error } = await c.from('messages').insert({ conversation_id: cs.conv, sender_id: p.id, content: text, message_type: 'text' }).select('id').maybeSingle();
    if (chatState !== cs) return;
    if (error) { cs.items = cs.items.filter(i => i.id !== tmp); chatPaint(); if (typeof override !== 'string') inp.value = text; toast('Could not send. Check your connection.', 'error'); return; }
    const it = cs.items.find(i => i.id === tmp); if (it && data && data.id) it.id = data.id;
  }
  function chatIncoming(message) {
    const cs = chatState; if (!cs || !message || message.conversation_id !== cs.conv || message.sender_id === UID() || message.is_deleted) return;
    if (cs.items.some(i => i.id === message.id)) return;
    cs.items.push({ id: message.id, mine: false, text: chatText(message), t: message.created_at || new Date().toISOString() });
    const raw = String(message.content == null ? '' : message.content), plain = !raw.startsWith('[vn-'), flew = plain && window.VNColStyle && VNColStyle.isEmojiOnly(raw);
    try { if (plain && window.VNColStyle) VNColStyle.say(raw, false); } catch (_) {}
    if (!cs.open && !flew) { cs.unread++; try { settings.get('sound') && navigator.vibrate && navigator.vibrate(10); } catch (_) {} }
    chatPaint();
  }
  function onIncoming(message) {
    try { chatIncoming(message); } catch (_) {}
    try {
      const p = me(); if (!message || !p || message.sender_id === p.id || !settings.get('req')) return;
      const j = parseCard(message.content); if (!j || Date.now() - new Date(message.created_at).getTime() > 90000) return;
      try { if (typeof isConversationMuted === 'function' && isConversationMuted(message.conversation_id)) return; } catch (_) {}
      const g = gameOf(j.g); if (popup) popup.remove();
      const el = popup = D.createElement('div'); el.className = 'col-req'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-label', 'Game request');
      el.innerHTML = '<span class="col-ic k-' + g.k + '">' + svg(g.i) + '</span><span class="col-rt"><b>' + esc(j.h || 'Someone') + '</b> wants to play ' + esc(g.n) + '<small>' + (j.o ? j.o + ' seat' + (j.o > 1 ? 's' : '') + ' open' : '') + '</small></span><div class="col-actions"><button type="button" class="col-ghost" data-a="no">Later</button><button type="button" class="col-go" data-a="yes">Play</button></div>';
      D.body.appendChild(el); const done = () => { el.remove(); if (popup === el) popup = null; clearTimeout(tm); }, tm = setTimeout(done, 45000);
      el.onclick = e => { const a = e.target.closest('[data-a]'); if (!a) return; done(); if (a.dataset.a === 'yes') { open(); joinById(j.m, message.conversation_id); } };
      try { navigator.vibrate && settings.get('sound') && navigator.vibrate([20, 40, 20]); } catch (_) {}
    } catch (e) { console.error('[colosseum] incoming', e); }
  }

  /* ---------------------------------------------------------- chat header button */
  function addHeaderButton() {
    const actions = D.querySelector('.chat-actions'); if (!actions || $('chatGamesBtn')) return;
    const b = D.createElement('button'); b.id = 'chatGamesBtn'; b.type = 'button'; b.className = 'icon-btn'; b.title = 'Play a game'; b.setAttribute('aria-label', 'Play a game in this chat');
    b.innerHTML = svg('<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="16" cy="11.5" r=".6"/><circle cx="18.5" cy="13.5" r=".6"/>');
    const div = actions.querySelector('.chat-actions-divider'); div ? actions.insertBefore(b, div) : actions.prepend(b);
    b.onclick = e => { e.stopPropagation(); const c = typeof currentConversation !== 'undefined' ? currentConversation : null; open(c && c.id ? { id: c.id } : null); };
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', addHeaderButton, { once: true }); else addHeaderButton();
  setTimeout(addHeaderButton, 2500);

  window.VNColosseum = {
    open, close, setInline, isOpen: () => !!(page && !page.hidden), openMatch: id => { open(); return joinById(id); }, onIncoming, parseCard, MARK, settings, ask: askSheet,
    list: () => GAMES.map(g => ({ id: g.id, name: g.n, who: g.who })), version: 113
  };
  window.VNGames = window.VNColosseum;     /* v95 callers (Hub tile, quick actions) keep working */
})();
