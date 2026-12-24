/* VNmessenger v155 — "Vibe": every song gets its own look in Now Playing.
   Why: streamed songs carry no mood tag, so the player used to fall back to "Chill" for all of them.
   1. guess(track)  : a mood from the title / artist / album words (English + Telugu / Hindi / Tamil transliteration),
                      the language and era, and otherwise a stable pick from a spread of moods (same song = same look, different songs differ).
   2. palette       : the cover's own colours blended with the mood colours, so two songs of one mood still glow differently.
   3. flow canvas   : aurora ribbons, a beat halo and a spectrum ring behind the cover.
                      Real audio levels are used when the browser lets us read them (same-site streams via captureStream);
                      otherwise the beat follows the song's tempo guess and the real playback clock. Reduced motion = one still frame. */
(function () {
  'use strict';
  const W = window, D = document;
  const hash = s => { let h = 2166136261; s = String(s || ''); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

  /* mood -> [colour1, colour2, colour3, energy 0..1, bpm]   (moods are the player's own scene names) */
  const V = {
    Chill: ['#7dd3fc', '#5eead4', '#a5b4fc', .3, 84], Happy: ['#fde047', '#fb923c', '#f472b6', .72, 118], Energetic: ['#f97316', '#ef4444', '#facc15', .92, 138],
    Party: ['#e879f9', '#22d3ee', '#a3e635', .95, 126], Sad: ['#94a3b8', '#60a5fa', '#818cf8', .25, 72], Romantic: ['#fb7185', '#f9a8d4', '#fecdd3', .42, 92],
    Focus: ['#34d399', '#6ee7b7', '#a7f3d0', .3, 100], Devotional: ['#fbbf24', '#f59e0b', '#fde68a', .38, 88], Workout: ['#fb923c', '#f97316', '#fde047', 1, 144],
    Sleep: ['#a5b4fc', '#c4b5fd', '#e0e7ff', .12, 60], Nostalgic: ['#fcd34d', '#d6a96b', '#fde68a', .35, 90], 'Road Trip': ['#38bdf8', '#fb923c', '#fde047', .66, 110],
    Morning: ['#fde68a', '#fdba74', '#fecaca', .4, 96], Heartbreak: ['#f472b6', '#c084fc', '#94a3b8', .3, 76], Peaceful: ['#86efac', '#6ee7b7', '#d9f99d', .2, 70],
    Gaming: ['#22d3ee', '#a78bfa', '#f472b6', .85, 132], Dreamy: ['#c4b5fd', '#f0abfc', '#93c5fd', .3, 80], 'Rainy Day': ['#93c5fd', '#cbd5e1', '#7dd3fc', .28, 78],
    Confidence: ['#fb923c', '#facc15', '#fda4af', .85, 128], Dance: ['#e879f9', '#22d3ee', '#fde047', .9, 124], Meditation: ['#99f6e4', '#a7f3d0', '#c4b5fd', .1, 60],
    Jazz: ['#fbbf24', '#fcd34d', '#fda4af', .4, 96], Classical: ['#c4b5fd', '#fde68a', '#bfdbfe', .3, 76], Indie: ['#86efac', '#fda4af', '#fde68a', .5, 108],
    Acoustic: ['#fcd34d', '#fdba74', '#d9f99d', .35, 90], Festival: ['#f0abfc', '#fde047', '#67e8f9', .88, 122], Nature: ['#86efac', '#bef264', '#a7f3d0', .18, 68], Folk: ['#fbbf24', '#fb923c', '#fda4af', .55, 104]
  };
  /* words that decide a mood (checked in this order, first hit wins) */
  const RULES = [
    ['Devotional', /bhakti|bhajan|namah|namo|govinda|ayyappa|\brama\b|\bram\b|shiva|hanuman|krishna|ganesh|stotram|aarti|aarthi|mantra|\bom\b|devi\b|swamy|venkatesa|amma\b.*(song|sthuthi)/i],
    ['Folk', /folk|janapada|dappu|jaanapada|lavani|baul/i],
    ['Dance', /\bdj\b|remix|club mix|dance|dhamaka|item song|disco|bass boosted/i],
    ['Party', /party|mass\b|jalsa|dhoom|bam bam|blockbuster|pubg|tapori|kuthu|dhol\b/i],
    ['Confidence', /theme|bgm|\bmass\b|villain|hero\b|veera|raja\b|king\b|boss|lion|tiger|thandav|salaar|devara|pushpa|\bkgf\b|leo\b|jawan|animal\b/i],
    ['Heartbreak', /viraham|bewafa|judaai|toota|dard|broken|heartbreak|ninnu marachipoya|kanneeru|kanneru|kannir/i],
    ['Sad', /sad\b|pain|tears|alone|lonely|goodbye|alvida|miss you|ayyo|ekkada|nee jathaga lenu/i],
    ['Romantic', /prema|premalo|premante|premistunna|nuvve|nuvvu|ninnu|nenu\b|kanule|kanulu|kalalu|oohalu|cheli|sakhi|sakhiye|chilaka|chilakka|vennela|hrudayam|manasa|manasu|ishq|pyaar|pyar\b|mohabbat|dil\b|tum\b|saath|humsafar|kadhal|kaadhal|anbe|uyire|nenjam|love|romantic|samayama|anjaana|anjaani|hi nanna|aanandam|madike|rambai/i],
    ['Dreamy', /dream|kalalo|sapna|swapna|vennello|moon|chandrudu|chanda|stars?\b|nakshatra/i],
    ['Nostalgic', /old is gold|retro|classic|90s|80s|evergreen|ilayaraja|spb\b|ghantasala|rafi\b|kishore/i],
    ['Chill', /lofi|lo-fi|slowed|reverb|chill|relax|piano|acoustic|unplugged|instrumental/i],
    ['Happy', /happy|santosham|khushi|celebrat|wedding|pelli|sangeet|baraat|sankranti|holi|diwali|summer|vibe/i]
  ];
  /* mood spread for songs with no clue, weighted toward what film / pop playlists actually hold */
  const POOL = ['Romantic', 'Happy', 'Energetic', 'Dreamy', 'Party', 'Confidence', 'Nostalgic', 'Romantic', 'Sad', 'Dance', 'Chill', 'Road Trip', 'Happy', 'Morning'];

  /* ---------------- mood classifier v2 ----------------
     Every song is scored on several signals instead of one keyword hit:
       1. the person's own correction for this song (tap the mood chip) - always wins
       2. a mood already known for the song (library analysis / AI) and the song's measured energy
       3. keyword rules on title, artist, album and genre (strong hit = 3 points, extra hits add)
       4. the artist's history: the moods the person has corrected this artist's songs to
       5. era (old film songs lean nostalgic), length (long = calm, very short = punchy) and a stable spread so the rest are not all "Chill"
     classify() returns { mood, conf 0..1, why }. Once real audio is playing, the live energy can still move the mood (see shifts()). */
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const keyOf = c => String((c && (c.sid || c.id)) || '') || ((c && c.title) || '') + '|' + ((c && c.artist) || '');
  const artOf = c => String((c && c.artist) || '').split(/[,&]|\bfeat\b|\bft\b/i)[0].trim().toLowerCase();
  const EXTRA = [
    ['Workout', /workout|gym|pump|beast|fitness|cardio|run\b/i], ['Gaming', /gaming|\bgame\b|esports|battle/i], ['Sleep', /sleep|lullab|jo jo|laali|lali\b|night\b.*rain/i],
    ['Morning', /morning|suprabhat|good morning|sunrise|uday/i], ['Road Trip', /road ?trip|highway|drive|journey|safar|payanam/i], ['Rainy Day', /rain|barish|baarish|varsham|vaana|megham|monsoon/i],
    ['Meditation', /meditat|om chant|zen|yoga|healing|432 ?hz/i], ['Jazz', /\bjazz\b|\bblues\b|swing\b/i], ['Classical', /raga\b|carnatic|hindustani|symphony|concerto|sonata|veena|flute\b/i],
    ['Peaceful', /peace|calm|serene|shanti|soothing/i], ['Focus', /focus|study|deep work|concentrat|ambient/i], ['Festival', /festival|utsav|jatara|ugadi|bathukamma|navratri|garba|ganesh chaturthi|pongal/i],
    ['Indie', /\bindie\b|prabhas? ?\bcover|\bcover\b/i], ['Acoustic', /acoustic|unplugged|guitar\b/i], ['Nature', /nature|forest|birds|ocean|waves/i]
  ];
  function classify(c) {
    if (!c) return { mood: 'Chill', conf: 0, why: 'none' };
    const ovr = lsGet('vn_mood_over', {})[keyOf(c)]; if (ovr && V[ovr]) return { mood: ovr, conf: 1, why: 'your choice' };
    if (c._vc) return c._vc;
    const sc = {}, why = {}; const add = (m, n, w) => { if (!V[m]) return; sc[m] = (sc[m] || 0) + n; if (!why[m] || n > 2) why[m] = w; };
    if (c.mood && V[c.mood]) add(c.mood, 3, 'analysed'); if (typeof c.energy === 'number') { add(c.energy > .8 ? 'Energetic' : c.energy > .6 ? 'Happy' : c.energy < .22 ? 'Sleep' : c.energy < .38 ? 'Chill' : 'Romantic', 1.2, 'energy'); }
    const text = [c.title, c.artist, c.album, c.genre, c.lang].filter(Boolean).join(' · ');
    for (const [k, re] of RULES.concat(EXTRA)) { const m = text.match(new RegExp(re.source, 'ig')); if (m) add(k, 3 + Math.min(2, m.length - 1), 'words'); }
    const ar = lsGet('vn_mood_art', {})[artOf(c)]; if (ar) Object.keys(ar).forEach(k => { if (ar[k] >= 2) add(k, Math.min(3, ar[k] * .7), 'artist history'); });
    const dur = Number(c.dur) || 0; if (dur > 390) { add('Chill', 1, 'long'); add('Dreamy', .8, 'long'); } else if (dur && dur < 150) add('Energetic', .7, 'short');
    const y = Number(String(c.year || c.date || '').slice(0, 4)) || 0; if (y && y <= 2004) add('Nostalgic', 2, 'era'); else if (y >= 2020) add('Dance', .3, 'era');
    let best = '', top = 0, second = 0; Object.keys(sc).forEach(k => { if (sc[k] > top) { second = top; top = sc[k]; best = k; } else if (sc[k] > second) second = sc[k]; });
    let out;
    if (best && top >= 2) out = { mood: best, conf: Math.min(.98, .45 + top / 10 + (top - second) / 12), why: why[best] };
    else { const h = hash((c.sid || c.id || '') + '|' + (c.title || '')); out = { mood: best || POOL[h % POOL.length], conf: best ? .35 : .15, why: best ? why[best] : 'spread' }; }
    return (c._vc = out);
  }
  const guess = c => { if (!c) return 'Chill'; const o = classify(c); c._vm = o.mood; return o.mood; };
  /* the person corrects a song's mood: remembered for the song and, after two corrections, for the artist */
  function setMood(c, mood) {
    if (!c || !V[mood]) return false;
    const o = lsGet('vn_mood_over', {}); o[keyOf(c)] = mood; const ks = Object.keys(o); if (ks.length > 600) delete o[ks[0]]; lsSet('vn_mood_over', o);
    const a = artOf(c); if (a) { const h = lsGet('vn_mood_art', {}); h[a] = h[a] || {}; h[a][mood] = (h[a][mood] || 0) + 1; lsSet('vn_mood_art', h); }
    delete c._vm; delete c._vc; S.live = ''; S.state = 'base'; refresh(true); return true;
  }
  const mix = (a, b, t) => { const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), r = n => Math.round(((x >> n) & 255) * (1 - t) + ((y >> n) & 255) * t); return '#' + [16, 8, 0].map(n => r(n).toString(16).padStart(2, '0')).join(''); };
  function toHex(r, g, b) { return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
  function boost(hex) {                                         // lift a muddy cover colour to a glow colour
    const n = parseInt(hex.slice(1), 16); let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; const mx = Math.max(r, g, b, 1), k = 215 / mx, avg = (r + g + b) / 3;
    r = avg + (r * k - avg) * 1.35; g = avg + (g * k - avg) * 1.35; b = avg + (b * k - avg) * 1.35; return toHex(r, g, b);
  }
  const coverCache = new Map();
  function coverColor(url) {                                    // -> Promise<hex|null>; needs the image host to allow CORS, otherwise null (mood colours only)
    if (!url) return Promise.resolve(null); if (coverCache.has(url)) return Promise.resolve(coverCache.get(url));
    return new Promise(res => {
      const im = new Image(); im.crossOrigin = 'anonymous'; const done = v => { coverCache.set(url, v); if (coverCache.size > 60) coverCache.delete(coverCache.keys().next().value); res(v); };
      im.onload = () => { try { const cv = D.createElement('canvas'); cv.width = cv.height = 12; const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 12, 12); const d = x.getImageData(0, 0, 12, 12).data; let best = null, bs = -1; for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = (mx - mn) * (mx > 40 ? 1 : 0); if (s > bs) { bs = s; best = [r, g, b]; } } done(best && bs > 30 ? boost(toHex(best[0], best[1], best[2])) : null); } catch (_) { done(null); } };
      im.onerror = () => done(null); setTimeout(() => done(null), 4000); im.src = url;
    });
  }
  async function paletteFor(c, mood) {
    const base = V[mood] || V.Chill, cov = await coverColor(c && c.cover), h = hash((c && (c.sid || c.id)) || '');
    const a = cov ? mix(cov, base[0], .25) : base[0], b = cov ? mix(base[1], cov, .35) : base[1], d = base[2];
    return { a, b, c: d, energy: Math.max(.08, Math.min(1, base[3] + ((h % 21) - 10) / 100)), bpm: base[4] + (h % 17) - 8, fromCover: !!cov };
  }

  /* ---------------- flow canvas ---------------- */
  const S = { np: null, cv: null, ctx: null, raf: 0, pal: null, mood: '', track: '', beat: 0, lvl: 0, smooth: 0, spec: new Float32Array(56), an: null, ac: null, src: null, anEl: null, anAt: 0, quiet: 0, t0: 0, tgt: null, base: '', live: '', state: 'base', pend: '', pendAt: 0, lastShift: 0, fast: 0, slow: 0, bavg: 0, lastBeat: 0, beats: 0, rot: 0, tn: 0, bpmSeen: 0 };
  const M = () => W.VNMusic;
  const reduce = () => (W.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || D.documentElement.classList.contains('vncs-no-motion');
  const lite = () => { try { return !!(W.VN34 && W.VN34.lite && W.VN34.lite()); } catch (_) { return false; } };
  const off = () => true; const offOld = () => { try { const X = W.VNX; if (X && X.get && X.get('musicLook') !== 'vibe') return true; return !!(X && X.get && X.get('x_ambienceLevel') === 'off'); } catch (_) { return true; } };

  function ensureCanvas() {
    const np = D.getElementById('vnmNP'); if (!np) return false; S.np = np;
    let cv = D.getElementById('vnmFlow'); if (!cv) { cv = D.createElement('canvas'); cv.id = 'vnmFlow'; cv.setAttribute('aria-hidden', 'true'); const bgB = D.getElementById('vnmBgB'); (bgB && bgB.parentNode === np) ? bgB.after(cv) : np.prepend(cv); }
    S.cv = cv; S.ctx = cv.getContext('2d'); return true;
  }
  function size() {
    const cv = S.cv, np = S.np; if (!cv || !np) return; const sc = lite() ? .5 : Math.min(W.devicePixelRatio || 1, 1.5) * .75, w = Math.max(120, Math.round(np.clientWidth * sc)), h = Math.max(200, Math.round(np.clientHeight * sc));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  }
  /* real levels: read the audio element through captureStream() into an analyser that is NOT connected to the speakers, so sound is never touched */
  function hookAnalyser() {
    const m = M(); if (!m || !m.curEl) return; const el = m.curEl(); if (!el || el === S.anEl && S.an) return;
    try {
      const cap = el.captureStream || el.mozCaptureStream; if (!cap) return; const AC = W.AudioContext || W.webkitAudioContext; if (!AC) return;
      const stream = cap.call(el); if (!stream.getAudioTracks || !stream.getAudioTracks().length) return;
      if (!S.ac) S.ac = new AC(); if (S.ac.state === 'suspended') S.ac.resume().catch(() => {});
      try { S.src && S.src.disconnect(); } catch (_) {}
      S.src = S.ac.createMediaStreamSource(stream); S.an = S.ac.createAnalyser(); S.an.fftSize = 256; S.an.smoothingTimeConstant = .72; S.src.connect(S.an); S.anEl = el; S.bins = new Uint8Array(S.an.frequencyBinCount);
    } catch (_) { S.an = null; }
  }
  function sample(now, playing, tm) {
    const pal = S.pal, bpm = pal ? pal.bpm : 100, en = pal ? pal.energy : .4; let real = false, bass = 0, all = 0;
    if (S.an && S.bins && playing) {
      S.an.getByteFrequencyData(S.bins); const n = S.bins.length; let b = 0, a = 0; for (let i = 0; i < n; i++) { a += S.bins[i]; if (i < 6) b += S.bins[i]; }
      bass = b / (6 * 255); all = a / (n * 255); if (all > .012) { real = true; S.quiet = 0; } else S.quiet++;
      if (real) for (let i = 0; i < 56; i++) { const k = Math.min(n - 1, Math.floor(Math.pow(i / 56, 1.6) * n * .85)), v = S.bins[k] / 255; S.spec[i] += (v - S.spec[i]) * .5; }
    }
    if (!real) {                                                     // tempo-locked pulse on the real playback clock
      const ph = ((tm * bpm / 60) % 1 + 1) % 1, kick = Math.exp(-ph * 5.5) * (playing ? 1 : 0), off8 = Math.exp(-(((ph * 2) % 1)) * 7) * .35;
      const sec = Math.floor(tm * bpm / 60 / 32) + (hash(S.track) % 4), gain = [1, 1.28, .72, 1.34][sec % 4];   // sections of 8 bars: verse / build / break / drop
      bass = (kick * .85 + off8) * (.45 + en * .55) * (.8 + gain * .2); all = ((.18 + en * .3) * (playing ? 1 : .2) + bass * .3) * gain;
      for (let i = 0; i < 56; i++) { const f = i / 56, w = Math.sin(now / 420 * (1 + en) + i * .55) * .5 + .5, w2 = Math.sin(now / 910 + i * 1.7) * .5 + .5; const target = playing ? (.12 + w * .3 + w2 * .22 + bass * .45) * (1 - f * .45) * (.5 + en * .7) : .04; S.spec[i] += (target - S.spec[i]) * .22; }
    }
    S.beat += (bass - S.beat) * (bass > S.beat ? .6 : .14); S.lvl += (all - S.lvl) * .12;
  }
  /* ---------------- mood shifts ----------------
     The mood is not fixed for the whole song: a fast and a slow average of the loudness tell a build/drop from a calm break, and strong bass hits are counted.
       drop (louder than the last ~15 s)  -> an energetic sibling mood (Dance / Party / Festival / Confidence)
       break (quieter than the last ~15 s) -> a calm sibling mood (Dreamy / Peaceful / Rainy Day / Meditation)
       every 8 strong beats                -> the accent colours rotate (the beat switches the colour of the glow)
     Colours glide to the new palette instead of jumping. A shift needs 2.5 s of the same state and is held for 9 s. */
  const UP = ['Dance', 'Party', 'Festival', 'Confidence'], DOWN = ['Dreamy', 'Peaceful', 'Rainy Day', 'Meditation'];
  const rotated = (p, k) => { const a = [p.a, p.b, p.c]; k = ((k % 3) + 3) % 3; return Object.assign({}, p, { a: a[k], b: a[(k + 1) % 3], c: a[(k + 2) % 3] }); };
  async function retarget() {
    const m = M(), c = m && m.cur && m.cur(); if (!c) return; const mood = S.live || S.base, key = S.track;
    const pal = await paletteFor(c, mood); if (key !== S.track) return; S.tgt = rotated(pal, S.rot);
  }
  function announce(mood) { try { W.dispatchEvent(new CustomEvent('vn-mood-live', { detail: { mood, base: S.base, state: S.state } })); } catch (_) {} }
  function shifts(now, playing) {
    if (!playing) { S.tn = now; return; }
    const dt = Math.min(.1, Math.max(.001, (now - (S.tn || now)) / 1000)); S.tn = now;
    S.fast += (S.lvl - S.fast) * Math.min(1, dt / 1.2); S.slow += (S.lvl - S.slow) * Math.min(1, dt / 15); S.bavg += (S.beat - S.bavg) * Math.min(1, dt / .8);
    if (S.beat > Math.max(.3, S.bavg * 1.45) && now - S.lastBeat > 280) { S.lastBeat = now; if (++S.beats % 8 === 0) { S.rot++; retarget(); } }
    const ratio = S.fast / (S.slow + .02), st = ratio > 1.28 && S.fast > .15 ? 'surge' : ratio < .72 && S.fast < .16 ? 'calm' : 'base';
    if (st !== S.pend) { S.pend = st; S.pendAt = now; return; }
    if (st === S.state || now - S.pendAt < 2500 || now - S.lastShift < 9000) return;
    S.state = st; S.lastShift = now; const h = hash(S.track), b = V[S.base] || V.Chill;
    S.live = st === 'surge' ? (b[3] >= .8 ? S.base : UP[h % UP.length]) : st === 'calm' ? (b[3] <= .25 ? S.base : DOWN[h % DOWN.length]) : '';
    announce(S.live || S.base); retarget();
  }
  function glide(pal) {                                            // S.pal glides towards S.tgt (about 1.5 s)
    const t = S.tgt; if (!t || !pal) return;
    ['a', 'b', 'c'].forEach(k => { if (pal[k] !== t[k]) pal[k] = mix(pal[k], t[k], .07); });
    pal.energy += (t.energy - pal.energy) * .05; pal.bpm += (t.bpm - pal.bpm) * .05;
    const np = S.np; if (np) { np.style.setProperty('--vibe-a', pal.a); np.style.setProperty('--vibe-b', pal.b); np.style.setProperty('--vibe-c', pal.c); }
  }
  function frame(now) {
    S.raf = 0; const np = S.np, cv = S.cv; if (!np || !cv || np.hidden || D.hidden) return;
    if (off()) { np.classList.remove('vnf-on'); return; }
    const m = M(), playing = m && m.playing && m.playing(), tm = (m && m.time && m.time()) || 0, c = S.ctx, w = cv.width, h = cv.height, still = reduce();
    sample(now, playing, tm); shifts(now, playing); glide(S.pal); const pal = S.pal || { a: '#7dd3fc', b: '#5eead4', c: '#a5b4fc', energy: .3, bpm: 90 }, en = pal.energy, t = (now - S.t0) / 1000;
    c.clearRect(0, 0, w, h); c.globalCompositeOperation = 'lighter';
    const ribbons = [[pal.a, .30, .9, 0], [pal.b, .46, 1.25, 2.1], [pal.c, .62, .7, 4.2], [pal.a, .78, 1.05, 1.3]], speed = (.25 + en * .9) * (still ? 0 : 1), amp = h * (.035 + en * .05 + S.lvl * .09 + S.beat * .035);
    ribbons.forEach(([col, y0, f, ph], i) => {
      const g = c.createLinearGradient(0, h * y0 - amp * 3, 0, h * y0 + amp * 4); g.addColorStop(0, col + '00'); g.addColorStop(.5, col + (i % 2 ? '38' : '4a')); g.addColorStop(1, col + '00');
      c.fillStyle = g; c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= w; x += 6) { const k = x / w, y = h * y0 + Math.sin(k * 5.2 * f + t * speed * 1.6 + ph) * amp + Math.sin(k * 11 + t * speed * 2.3 + ph * 2) * amp * .35; c.lineTo(x, y); }
      c.lineTo(w, h); c.closePath(); c.fill();
    });
    /* beat halo + spectrum ring around the cover */
    const art = D.getElementById('vnmArt'); let cx = w / 2, cy = h * .36, r = Math.min(w, h) * .26;
    if (art) { const a = art.getBoundingClientRect(), n = np.getBoundingClientRect(); if (a.width) { cx = (a.left - n.left + a.width / 2) / n.width * w; cy = (a.top - n.top + a.height / 2) / n.height * h; r = a.width / 2 / n.width * w; } }
    const hr = r * (1.28 + S.beat * .34), hg = c.createRadialGradient(cx, cy, r * .85, cx, cy, hr * 1.5); hg.addColorStop(0, pal.a + '66'); hg.addColorStop(.5, pal.b + '26'); hg.addColorStop(1, pal.c + '00'); c.fillStyle = hg; c.beginPath(); c.arc(cx, cy, hr * 1.5, 0, 7); c.fill();
    const N = lite() ? 28 : 56, step = 56 / N; c.lineCap = 'round'; c.lineWidth = Math.max(1.5, r * .035);
    for (let i = 0; i < N; i++) {
      const v = S.spec[Math.floor(i * step)], a0 = (i / N) * Math.PI * 2 - Math.PI / 2 + t * speed * .12, r0 = r * 1.1, r1 = r0 + r * (.05 + v * .5);
      c.strokeStyle = i % 3 === 0 ? pal.a : i % 3 === 1 ? pal.b : pal.c; c.globalAlpha = .55 + v * .45; c.beginPath(); c.moveTo(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0); c.lineTo(cx + Math.cos(a0) * r1, cy + Math.sin(a0) * r1); c.stroke();
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    np.style.setProperty('--beat', S.beat.toFixed(3)); np.style.setProperty('--lvl', S.lvl.toFixed(3));
    if (!still && playing) S.raf = requestAnimationFrame(frame); else if (!still) S.raf = setTimeout(() => { S.raf = 0; start(); }, 400);
  }
  function start() { if (S.raf || !S.np || S.np.hidden || D.hidden || off()) return; size(); S.t0 = S.t0 || performance.now(); const m = M(); if (m && m.playing && m.playing()) hookAnalyser(); S.raf = requestAnimationFrame(frame); }
  function stop() { if (S.raf) { cancelAnimationFrame(S.raf); clearTimeout(S.raf); } S.raf = 0; }

  async function refresh() {
    if (!ensureCanvas()) return; const m = M(), c = m && m.cur && m.cur(); if (!c) return;
    const mood = (m.curMood && m.curMood()) || 'Chill', key = (c.sid || c.id || c.title) + '|' + mood;
    if (key !== S.track) {
      S.track = key; S.mood = mood; S.base = mood; S.live = ''; S.state = 'base'; S.pend = ''; S.fast = S.slow = S.bavg = 0; S.beats = 0; S.rot = 0; S.lastShift = performance.now(); S.anEl = null; S.an = null; S.quiet = 0;
      const pal = await paletteFor(c, mood); if (key !== S.track) return; S.pal = Object.assign({}, pal); S.tgt = pal;
      const np = S.np; np.style.setProperty('--vibe-a', pal.a); np.style.setProperty('--vibe-b', pal.b); np.style.setProperty('--vibe-c', pal.c); np.dataset.vibe = mood; np.classList.add('vnf-on');
    }
    if (S.np && !S.np.hidden) { if (reduce()) { S.t0 = S.t0 || performance.now(); frame(performance.now()); } else start(); }
  }
  function wire() {
    const m = M(); if (!m || !m.on) return false; if (!ensureCanvas()) return false;
    ['track', 'state', 'cover', 'meta'].forEach(n => m.on(n, () => { refresh(); }));
    new MutationObserver(() => { if (S.np.hidden) stop(); else refresh(); }).observe(S.np, { attributes: true, attributeFilter: ['hidden'] });
    D.addEventListener('visibilitychange', () => { if (D.hidden) stop(); else refresh(); });
    W.addEventListener('resize', () => { size(); });
    return true;
  }
  W.VNVibe = { classify, setMood, moods: () => Object.keys(V), live: () => S.live || S.base, shiftState: () => S.state, guess, paletteFor, moods: Object.keys(V), refresh, _hash: hash };
  /* the player and its screen are built lazily: wait for both */
  let tries = 0; (function poll() { if (wire() || ++tries > 80) return; setTimeout(poll, 500); })();
})();
