/* =========================================================
   VNmessenger v129 — VNReelRec: the Reels suggestion engine (pure logic, no DOM, no network, works in Node for tests).
   Follows the "Reels / Shorts suggestor" spec:
   PROFILE   tag{} topic{} chan{} ts{topic:{a,b}} strikes{} blocked{}  (affinities clamped to [-4, 4], 10-day half-life, near-zero dropped)
   SIGNALS   like +1 · share +3 · not-interested -3 · fast skip (<15 % watched) -0.5 · watch +1*fraction · replay +0.5 each · unlike reverses the like
             tags = title words + video tags, stopwords removed, each tag gets weight / sqrt(#tags)
   SCORE     0.50 personal + 0.15 popularity + 0.10 freshness + 0.20 thompson(topic) + 0.05 random
             personal = 0.6 tanh(avg tag affinity) + 0.25 tanh(channel) + 0.15 tanh(topic)       (avg over the item's 5 strongest tags)
             popularity = blend of log10(views) and like/view (neutral when the feed gives no counts) · freshness = exp(-ageDays/120)
   RE-RANK   MMR: lambda*score - (1-lambda)*redundancy against the last 5 reels and the queue (tag Jaccard + same-topic), same channel is
             avoided inside the last 5, every 4th slot is an exploration pick, and a cold start spreads the first ~10 over many topics.
   REFILL    45 % exploit (topics sampled by softmax of affinity) · 25 % related (tags of the last liked / shared reel) · 30 % explore.
   Everything is deterministic when a seeded rng is passed (tests).
========================================================= */
(function (root) {
  'use strict';
  var DAY = 864e5, CLAMP = 4, HALF_LIFE_DAYS = 10, TAG_CAP = 1500;

  /* ---------- topics (50+) and query modifiers ---------- */
  var TOPICS = [
    ['food', 'recipe cooking cook chef kitchen street food biryani pasta pizza dessert baking snack'], ['cooking', 'cooking recipe chef kitchen curry masala paneer dosa'],
    ['gaming', 'gaming gameplay minecraft bgmi freefire valorant gta roblox esports'], ['music', 'music song cover singer guitar piano remix lyrics'], ['dance', 'dance dancing choreography bhangra garba'],
    ['sports', 'sports football soccer basketball kabaddi tennis'], ['cricket', 'cricket ipl bowling batting wicket'], ['science', 'science experiment physics chemistry space facts'], ['space', 'space nasa isro rocket moon planet astronomy'],
    ['pets', 'pets dog puppy cat kitten pet animal'], ['animals', 'animals wildlife zoo bird elephant lion tiger'], ['diy', 'diy craft handmade build repair woodwork'], ['travel', 'travel trip tour vlog beach mountain trek'],
    ['tech', 'tech gadget phone android iphone ai coding'], ['coding', 'coding programming python javascript developer'], ['art', 'art drawing painting sketch illustration'], ['comedy', 'comedy funny prank memes jokes standup'],
    ['fitness', 'fitness workout gym exercise abs'], ['yoga', 'yoga meditation stretching mindfulness'], ['fashion', 'fashion outfit style ootd lookbook'], ['beauty', 'beauty makeup skincare hair'],
    ['cars', 'cars car supercar drift modified'], ['bikes', 'bikes bike motorcycle ride superbike'], ['motivation', 'motivation inspiration mindset success quotes'], ['education', 'education study learn exam tips tutorial'],
    ['history', 'history ancient war empire historical'], ['nature', 'nature forest river waterfall landscape'], ['photography', 'photography photo camera cinematic'], ['movies', 'movies film trailer cinema bollywood'],
    ['anime', 'anime manga naruto onepiece'], ['kids', 'kids cartoon toys children rhymes'], ['satisfying', 'satisfying asmr slime cleaning'], ['magic', 'magic trick illusion'],
    ['finance', 'finance money investing stocks savings'], ['business', 'business startup entrepreneur marketing'], ['news', 'news update headlines'], ['health', 'health wellness diet nutrition doctor'],
    ['home', 'home decor interior organize room'], ['gardening', 'gardening plants garden flowers'], ['fishing', 'fishing fish angler'], ['skating', 'skating skateboard parkour'],
    ['swimming', 'swimming diving pool surf'], ['wrestling', 'wrestling boxing mma fight ufc'], ['devotional', 'devotional bhajan temple aarti krishna shiva'], ['poetry', 'poetry shayari quotes writing'],
    ['relationships', 'couple love relationship wedding romance'], ['lifehacks', 'hacks lifehack tips trick shortcut'], ['luxury', 'luxury lifestyle mansion rich'], ['architecture', 'architecture building design construction'],
    ['robots', 'robots robotics engineering machine'], ['ocean', 'ocean sea marine underwater'], ['festivals', 'festival diwali holi eid christmas celebration'], ['streetfood', 'streetfood chaat vadapav golgappa'],
    ['languages', 'english speaking language grammar learn'], ['mystery', 'mystery facts unsolved paranormal horror'], ['trending', 'trending viral challenge']
  ];
  var MODIFIERS = ['best', 'funny', 'amazing', 'tips', 'compilation', 'moments', 'hacks', 'viral'];
  var TOPIC_KEYS = TOPICS.map(function (t) { return t[0]; });
  var KW = {}; TOPICS.forEach(function (t) { t[1].split(' ').forEach(function (w) { if (w && !KW[w]) KW[w] = t[0]; }); KW[t[0]] = t[0]; });

  var STOP = {}; ('a an and are as at be but by for from has have he her his how i if in into is it its me my no not of on or our she so that the their them then there these they this to up us was we were what when where which who why will with you your just get got can all any more most new now out one see than too very via about after also been being both did do does done each few here him how may much must only other over own same such take them these those through under until what while would shorts short youtube video videos official full hd 4k viral trending fyp foryou subscribe like share comment follow reel reels tiktok instagram new latest').split(' ').forEach(function (w) { STOP[w] = 1; });

  /* ---------- small helpers ---------- */
  var clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };
  var tanh = function (x) { if (x > 20) return 1; if (x < -20) return -1; var e = Math.exp(2 * x); return (e - 1) / (e + 1); };
  function mulberry(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function normal(rng) { var u = 0, v = 0; while (!u) u = rng(); v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function gamma(k, rng) {   /* Marsaglia–Tsang */
    if (k < 1) return gamma(k + 1, rng) * Math.pow(rng() || 1e-9, 1 / k);
    var d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (var i = 0; i < 60; i++) { var x = normal(rng), v = 1 + c * x; if (v <= 0) continue; v = v * v * v; var u = rng(); if (u < 1 - 0.0331 * x * x * x * x || Math.log(u || 1e-12) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
    return d;
  }
  function betaSample(a, b, rng) { a = Math.max(0.05, a); b = Math.max(0.05, b); var x = gamma(a, rng), y = gamma(b, rng); return x + y > 0 ? x / (x + y) : 0.5; }

  /* ---------- profile ---------- */
  function emptyProfile() { return { tag: {}, topic: {}, chan: {}, ts: {}, strikes: {}, blocked: {}, last: null, n: 0, rt: 0 }; }
  function fix(p) {   /* add the recommender fields to a profile saved by an older version */
    p = p || {}; p.tag = p.tag || {}; p.topic = p.topic || {}; p.chan = p.chan || {}; p.ts = p.ts || {}; p.strikes = p.strikes || {}; p.blocked = p.blocked || {}; p.n = p.n || 0; p.rt = p.rt || 0; if (!('last' in p)) p.last = null; return p;
  }

  /* ---------- tokens / topic ---------- */
  var tkCache = new Map();
  function words(s) { return String(s || '').toLowerCase().replace(/https?:\/\/\S+/g, ' ').split(/[^a-z0-9\u00c0-\uffff]+/).filter(function (w) { return w.length >= 3 && w.length <= 20 && !STOP[w] && !/^\d+$/.test(w); }); }
  function tokens(it) {
    var c = tkCache.get(it.id); if (c && c.t === it.title && c.g === (it.tags || []).length) return c.v;
    var seen = {}, out = [], add = function (w) { if (w && !seen[w] && !STOP[w] && w !== 'general' && w !== 'nearby') { seen[w] = 1; out.push(w); } };
    (it.tags || []).forEach(function (t) { add(String(t || '').toLowerCase().replace(/^#/, '')); }); words(it.title).slice(0, 8).forEach(add);
    out = out.slice(0, 14); tkCache.set(it.id, { t: it.title, g: (it.tags || []).length, v: out }); if (tkCache.size > 4000) tkCache.delete(tkCache.keys().next().value); return out;
  }
  function topicOf(it) {
    if (it.topic) return it.topic;
    var c = tkCache.get(it.id); if (c && c.tp !== undefined && c.t === it.title) return c.tp;
    var tp = topicCalc(it); c = tkCache.get(it.id); if (c) c.tp = tp; return tp;
  }
  function topicCalc(it) {
    var votes = {}, best = '', bv = 0; tokens(it).forEach(function (w) { var t = KW[w]; if (t) { votes[t] = (votes[t] || 0) + 1; if (votes[t] > bv) { bv = votes[t]; best = t; } } });
    return best || ((it.tags || [])[0] && it.tags[0] !== 'general' ? String(it.tags[0]).slice(0, 20) : 'general');
  }

  /* ---------- learning ---------- */
  var W = { like: 1, share: 3, ni: -3, skip: -0.5, replay: 0.5 };
  function bump(map, k, d) { var v = clamp((map[k] || 0) + d, -CLAMP, CLAMP); map[k] = v; }
  function beta(p, topic) { var s = p.ts[topic]; if (!s) s = p.ts[topic] = { a: 1, b: 1 }; return s; }
  /* kind: like | unlike | share | ni | skip | watch (x = fraction watched) | replay (x = count) */
  function signal(p, it, kind, x) {
    if (!it) return 0; fix(p);
    var w = kind === 'watch' ? clamp(+x || 0, 0, 1.5) : kind === 'replay' ? W.replay * (x || 1) : kind === 'unlike' ? -W.like : (W[kind] || 0);
    if (!w) return 0;
    var tk = tokens(it), n = Math.max(1, tk.length), per = w / Math.sqrt(n), topic = topicOf(it), ch = it.creator || it.chan || '';
    tk.forEach(function (t) { bump(p.tag, t, per); }); if (ch) bump(p.chan, ch, w); bump(p.topic, topic, w);
    var s = beta(p, topic);
    if (kind === 'unlike') s.a = Math.max(1, s.a - 1); else if (w > 0) s.a += Math.min(2, w); else s.b += Math.min(2, -w);
    s.a = Math.min(s.a, 60); s.b = Math.min(s.b, 60);
    if (kind === 'ni' && ch) { p.strikes[ch] = (p.strikes[ch] || 0) + 1; if (p.strikes[ch] >= 2) p.blocked[ch] = 1; }
    if ((kind === 'like' || kind === 'share') && w > 0) p.last = { id: it.id, tags: topTags(p, it, 3), topic: topic, chan: ch, cid: it.cid || '', at: Date.now(), kind: kind };
    if (kind === 'unlike' && p.last && p.last.id === it.id) p.last = null;
    p.n++; prune(p); return w;
  }
  function topTags(p, it, k) { return tokens(it).map(function (t) { return [t, p.tag[t] || 0]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, k).map(function (e) { return e[0]; }); }
  function prune(p) {
    var keys = Object.keys(p.tag); if (keys.length <= TAG_CAP) return;
    keys.sort(function (a, b) { return Math.abs(p.tag[a]) - Math.abs(p.tag[b]); }).slice(0, keys.length - TAG_CAP + 100).forEach(function (k) { delete p.tag[k]; });
  }
  function decay(p, now) {
    fix(p); now = now || Date.now(); if (!p.rt) { p.rt = now; return p; }
    var dt = (now - p.rt) / DAY; if (dt <= 0.01) return p; var k = Math.pow(0.5, dt / HALF_LIFE_DAYS);
    ['tag', 'topic', 'chan'].forEach(function (m) { Object.keys(p[m]).forEach(function (key) { p[m][key] *= k; if (Math.abs(p[m][key]) < 0.02) delete p[m][key]; }); });
    Object.keys(p.ts).forEach(function (t) { var s = p.ts[t]; s.a = 1 + (s.a - 1) * k; s.b = 1 + (s.b - 1) * k; if (s.a < 1.02 && s.b < 1.02) delete p.ts[t]; });
    p.rt = now; return p;
  }
  function seed(p, topics, amount) {   /* interest chips picked at the start */
    fix(p); (topics || []).forEach(function (t) { bump(p.topic, t, amount || 0.8); bump(p.tag, t, amount || 0.8); var s = beta(p, t); s.a += 1.5; });
    if (!p.rt) p.rt = Date.now(); return p;
  }

  /* ---------- scoring ---------- */
  function personal(p, it) {
    var tk = tokens(it), m1 = 0, m2 = 0, m3 = 0, i, v, av;   /* mean of the 3 strongest tag affinities (by size), no allocation */
    var a1 = 0, a2 = 0, a3 = 0, c = 0;
    for (i = 0; i < tk.length; i++) { v = p.tag[tk[i]] || 0; av = v < 0 ? -v : v; if (av > a1) { a3 = a2; m3 = m2; a2 = a1; m2 = m1; a1 = av; m1 = v; } else if (av > a2) { a3 = a2; m3 = m2; a2 = av; m2 = v; } else if (av > a3) { a3 = av; m3 = v; } }
    c = Math.min(3, tk.length); var avg = c ? (m1 + m2 + m3) / c : 0;
    return 0.6 * tanh(avg) + 0.25 * tanh(p.chan[it.creator || it.chan || ''] || 0) + 0.15 * tanh(p.topic[topicOf(it)] || 0);
  }
  function popularity(it) {
    var v = +it.views || 0, l = +it.likes || 0; if (!v) return 0.4;
    return clamp(0.7 * (Math.log10(v + 1) / 7) + 0.3 * clamp(l / v / 0.08, 0, 1), 0, 1);
  }
  function freshness(it, now) { var born = it.pub || it.addedAt; if (!born) return 0.5; return Math.exp(-Math.max(0, (now - born) / DAY) / 120); }
  function thompson(p, topic, rng) { var s = p.ts[topic] || { a: 1, b: 1 }; return betaSample(s.a, s.b, rng); }
  function score(p, it, now, rng, parts, thc) {
    var tp = topicOf(it), th = thc ? (tp in thc ? thc[tp] : (thc[tp] = thompson(p, tp, rng))) : thompson(p, tp, rng);   /* one Thompson draw per topic per ranking */
    var pe = personal(p, it), po = popularity(it), fr = freshness(it, now), r = rng();
    if (parts) { parts.personal = pe; parts.popularity = po; parts.freshness = fr; parts.thompson = th; }
    return 0.50 * pe + 0.15 * po + 0.10 * fr + 0.20 * th + 0.05 * r;
  }

  /* ---------- MMR re-rank ---------- */
  function jaccard(a, b) { if (!a.length || !b.length) return 0; var inter = 0, i, j; for (i = 0; i < a.length; i++) for (j = 0; j < b.length; j++) if (a[i] === b[j]) { inter++; break; } return inter / (a.length + b.length - inter); }
  function redundancy(it, ref, topicsPicked) {
    var tk = tokens(it), tp = topicOf(it), m = 0;
    for (var i = 0; i < ref.length; i++) { var r = ref[i], w = r.w, v = (0.7 * jaccard(tk, tokens(r.it)) + 0.3 * (topicOf(r.it) === tp ? 1 : 0)) * w; if (v > m) m = v; }
    if (topicsPicked) m += 0.45 * (topicsPicked[tp] || 0);   /* cold start: every repeat of a topic costs more */
    return m;
  }
  /* o: { now, rng, recent:[items shown, newest last], queue:[items already queued], n, lambda, cold, exploreEvery, follows:Set, blocked } -> picked items, in order */
  function rank(items, p, o) {
    fix(p); o = o || {}; var now = o.now || Date.now(), rng = o.rng || Math.random, n = o.n || 10, lambda = o.lambda != null ? o.lambda : (o.cold != null ? o.cold : p.n < 3) ? 0.6 : 0.85, every = o.exploreEvery == null ? 4 : o.exploreEvery;
    var follows = o.follows || null, cold = o.cold != null ? o.cold : p.n < 3, recent = (o.recent || []).slice(-5), queue = o.queue || [], parts;
    var pool = [], bl = p.blocked;
    for (var i = 0; i < items.length; i++) { var it = items[i], ch = it.creator || it.chan || ''; if (bl[ch] || (o.exclude && o.exclude.has && o.exclude.has(it.id))) continue; pool.push(it); }
    var thc = {}, scored = pool.map(function (it) { parts = {}; var s = score(p, it, now, rng, parts, thc); if (follows && follows.has(it.creator)) s += 0.2; if (o.boost) s += o.boost(it); return { it: it, s: s, pe: parts.personal, tp: topicOf(it) }; }).sort(function (a, b) { return b.s - a.s; });
    var short = scored.slice(0, 160), rest = scored.slice(160), explore = scored.filter(function (x) { return x.pe <= 0.15 && (p.topic[x.tp] || 0) > -1.5; });
    var chanSet = {}; pool.forEach(function (it) { chanSet[it.creator || it.chan] = 1; }); var manyChans = Object.keys(chanSet).length > 5;
    var chosen = [], used = {}, tpicked = {}, qref = queue.map(function (it) { return { tk: tokens(it), tp: topicOf(it) }; }), win = recent.map(function (it) { return { tk: tokens(it), tp: topicOf(it) }; }).slice(-5);
    var recentChans = recent.map(function (it) { return it.creator || it.chan; });
    function red(x) {   /* redundancy: tag Jaccard + same topic, against the last 5 shown / picked (weight 1) and the queue (0.7) */
      var m = 0, i, r, v, tk = x.tk || (x.tk = tokens(x.it));
      for (i = 0; i < win.length; i++) { r = win[i]; v = 0.7 * jaccard(tk, r.tk) + (r.tp === x.tp ? 0.3 : 0); if (v > m) m = v; }
      for (i = 0; i < qref.length; i++) { r = qref[i]; v = 0.7 * (0.7 * jaccard(tk, r.tk) + (r.tp === x.tp ? 0.3 : 0)); if (v > m) m = v; }
      return cold ? m + 0.45 * (tpicked[x.tp] || 0) : m;
    }
    for (var slot = 0; slot < n && (short.length || rest.length); slot++) {
      var forceExplore = every > 0 && !cold && slot % every === every - 1 && explore.length, cand = forceExplore ? explore : short, best = null, bs = -1e9;
      for (var j = 0; j < cand.length; j++) {
        var x = cand[j]; if (used[x.it.id]) continue; var ch2 = x.it.creator || x.it.chan;
        if (manyChans && recentChans.indexOf(ch2) >= 0) continue;   /* same channel inside the last 5 */
        var v = lambda * x.s - (1 - lambda) * red(x);
        if (forceExplore) v += 0.15 * rng();
        if (v > bs) { bs = v; best = x; }
      }
      if (!best) {   /* nothing passes the channel rule: take the best one that is at least not the same channel as the one just before */
        var lastCh = recentChans[recentChans.length - 1];
        for (var q = 0; q < short.length; q++) if (!used[short[q].it.id] && (short[q].it.creator || short[q].it.chan) !== lastCh) { best = short[q]; break; }
        if (!best) for (q = 0; q < short.length; q++) if (!used[short[q].it.id]) { best = short[q]; break; }
      }
      if (!best && rest.length) { best = rest.shift(); }
      if (!best) break;
      used[best.it.id] = 1; chosen.push(best.it); tpicked[best.tp] = (tpicked[best.tp] || 0) + 1;
      win.push({ tk: best.tk || tokens(best.it), tp: best.tp }); if (win.length > 5) win.shift();
      recentChans.push(best.it.creator || best.it.chan); if (recentChans.length > 5) recentChans.shift();
    }
    return chosen;
  }

  /* ---------- refill mix: 45 exploit / 25 related / 30 explore ---------- */
  function softmaxPick(keys, vals, rng, temp) {
    var mx = Math.max.apply(null, vals), ex = vals.map(function (v) { return Math.exp((v - mx) / (temp || 1)); }), sum = ex.reduce(function (a, b) { return a + b; }, 0), r = rng() * sum;
    for (var i = 0; i < keys.length; i++) { r -= ex[i]; if (r <= 0) return keys[i]; } return keys[keys.length - 1];
  }
  function modifier(rng) { return MODIFIERS[Math.floor(rng() * MODIFIERS.length)]; }
  function refillPlan(p, rng, count) {
    fix(p); rng = rng || Math.random; count = count || 6; var out = [], keys = TOPIC_KEYS.concat(Object.keys(p.topic).filter(function (k) { return TOPIC_KEYS.indexOf(k) < 0; }));
    var top = Object.keys(p.topic).filter(function (k) { return p.topic[k] > 0.2; }).sort(function (a, b) { return p.topic[b] - p.topic[a]; });
    var nExploit = top.length ? Math.round(count * 0.45) : 0, nRelated = p.last ? Math.round(count * 0.25) : 0, nExplore = count - nExploit - nRelated, taken = {};
    for (var i = 0; i < nExploit; i++) { var t = softmaxPick(top, top.map(function (k) { return p.topic[k]; }), rng, 1); if (taken['x' + t] && top.length > 1) { t = top[Math.floor(rng() * top.length)]; } taken['x' + t] = 1; out.push({ kind: 'exploit', topic: t, q: t + ' ' + modifier(rng) + ' #shorts', tags: [t], why: 'Because you like ' + t }); }
    for (i = 0; i < nRelated; i++) { var l = p.last, tg = (l.tags || []).slice(0, 2); out.push({ kind: 'related', topic: l.topic || tg[0] || 'trending', q: (tg.join(' ') || l.topic) + ' #shorts', tags: tg, cid: l.cid || '', why: 'Similar to something you ' + (l.kind === 'share' ? 'shared' : 'liked') }); }
    var cand = keys.filter(function (k) { return (p.topic[k] || 0) > -1 && top.slice(0, 4).indexOf(k) < 0; }), safe = 0;
    for (i = 0; i < nExplore && cand.length && safe++ < 40; i++) { var e = cand.splice(Math.floor(rng() * cand.length), 1)[0]; out.push({ kind: 'explore', topic: e, q: e + ' ' + modifier(rng) + ' #shorts', tags: [e], why: 'Something new: ' + e }); }
    return out;
  }
  function coldTopics(rng, n, chosen) {   /* first launch: the picked interests, else random topics, all different */
    rng = rng || Math.random; var pick = (chosen || []).filter(function (t) { return TOPIC_KEYS.indexOf(t) >= 0; }), pool = TOPIC_KEYS.filter(function (t) { return pick.indexOf(t) < 0 && t !== 'trending'; }), out = pick.slice(0, n);
    while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    return out.map(function (t) { return { kind: 'explore', topic: t, q: t + ' ' + modifier(rng) + ' #shorts', tags: [t], why: 'Popular: ' + t }; });
  }

  /* ---------- "Why this reel?" ---------- */
  function why(p, it, o) {
    o = o || {}; fix(p);
    if (o.follows && o.follows.has && o.follows.has(it.creator)) return 'From @' + String(it.creator).replace(/\s+/g, '') + ', who you follow';
    if (it.why && /Diwali|Holi|Eid|Christmas|Year|Day|rain|Rainy|Snow|Hot|Chilly|Near|Weekend|Morning|Night|Golden|Dawn|Evening|Late/i.test(it.why) && !/Because you like|Similar|Something new|Popular/.test(it.why)) return it.why;
    var best = '', bv = 0.25; tokens(it).forEach(function (t) { if ((p.tag[t] || 0) > bv) { bv = p.tag[t]; best = t; } });
    if (best) return 'Because you like “' + best + '”';
    if ((p.chan[it.creator] || 0) > 0.5) return 'You enjoy @' + String(it.creator).replace(/\s+/g, '');
    var tp = topicOf(it); if ((p.topic[tp] || 0) > 0.4) return 'More ' + tp + ' for you';
    if (it.why) return it.why; return 'Something new to explore';
  }

  var API = { TOPICS: TOPICS, TOPIC_KEYS: TOPIC_KEYS, MODIFIERS: MODIFIERS, WEIGHTS: W, emptyProfile: emptyProfile, fix: fix, tokens: tokens, topicOf: topicOf, signal: signal, decay: decay, seed: seed, personal: personal, popularity: popularity, freshness: freshness,
    thompson: thompson, betaSample: betaSample, score: score, rank: rank, redundancy: redundancy, jaccard: jaccard, refillPlan: refillPlan, coldTopics: coldTopics, why: why, mulberry: mulberry, tanh: tanh, topTags: topTags };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.VNReelRec = API;
})(typeof window !== 'undefined' ? window : globalThis);
