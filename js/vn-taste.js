/* v131: VNLang + VNTaste. Script/keyword language detection, and one taste profile built from the music you play and the reels you like.
   Everything stays on this phone (localStorage vn_taste_reels). VNTaste.langs() -> ['Telugu','Hindi',...] (music names), codes() -> ['te','hi',...] (reels). */
(function () {
  'use strict';
  if (window.VNTaste) return;
  var NAME = { hi: 'Hindi', te: 'Telugu', ta: 'Tamil', kn: 'Kannada', ml: 'Malayalam', en: 'English', pa: 'Punjabi', bn: 'Bengali', mr: 'Marathi', gu: 'Gujarati', ur: 'Urdu', es: 'Spanish', ko: 'Korean', ja: 'Japanese' };
  var CODE = {}; Object.keys(NAME).forEach(function (c) { CODE[NAME[c].toLowerCase()] = c; });
  var SCRIPTS = [[/[ఀ-౿]/g, 'te'], [/[஀-௿]/g, 'ta'], [/[ಀ-೿]/g, 'kn'], [/[ഀ-ൿ]/g, 'ml'], [/[਀-੿]/g, 'pa'], [/[ঀ-৿]/g, 'bn'], [/[઀-૿]/g, 'gu'], [/[ऀ-ॿ]/g, 'hi'], [/[؀-ۿ]/g, 'ur'], [/[가-힯]/g, 'ko'], [/[぀-ヿ]/g, 'ja']];
  /* romanised words that are strong hints in titles (kept short on purpose) */
  var WORDS = {
    te: /\b(nuvvu|nuvve|naa|nee|prema|premaa|pilla|ammayi|chinnadi|manasu|gundello|ra{2,}|mava|bava|andala|sitaram|telugu)\b/i,
    ta: /\b(kadhal|kaadhal|nenjam|ennai|unnai|azhagu|vaa+nga|thalaiva|machan|vanakkam|tamil|kanmani|ponnu)\b/i,
    kn: /\b(kannada|neenu|nanna|preeti|hudugi|chandana|yaare)\b/i,
    ml: /\b(malayalam|ente|nee+|omana|kadha|pranayam|chekka)\b/i,
    pa: /\b(punjabi|sohni|jatt|jatti|gabru|kudi|yaar+a|tere naal|ni mai)\b/i,
    bn: /\b(bangla|bengali|tumi|amar|bhalobasha|ami)\b/i,
    mr: /\b(marathi|majha|tujhi|tujhya|aai|lavni)\b/i,
    hi: /\b(tum|tera|teri|tere|mera|meri|mere|dil|pyar|pyaar|ishq|ishk|mohabbat|zindagi|kahani|yaadein|sanam|jaan|bhaiya|bollywood|hindi|aashiqui|dhadkan|ho gaya|kya)\b/i
  };
  var SCORE_LATIN = ['te', 'ta', 'kn', 'ml', 'pa', 'bn', 'mr', 'hi'];
  function detect(text) {
    var s = String(text || ''); if (!s) return '';
    var best = '', bn = 0;
    for (var i = 0; i < SCRIPTS.length; i++) { var m = s.match(SCRIPTS[i][0]); if (m && m.length > bn) { bn = m.length; best = SCRIPTS[i][1]; } }
    if (best) return best;
    for (var j = 0; j < SCORE_LATIN.length; j++) if (WORDS[SCORE_LATIN[j]].test(s)) return SCORE_LATIN[j];
    return '';
  }
  window.VNLang = { detect: detect, name: function (c) { return NAME[c] || ''; }, code: function (n) { return CODE[String(n || '').toLowerCase()] || ''; }, NAME: NAME };

  var KEY = 'vn_taste_reels', HALF = 21 * 864e5;
  var GEN = [[/\b(devotional|bhakti|bhajan|aarti|mantra|stotra|god|temple|ayyappa|ganesh)\b/i, 'devotional'], [/\b(romantic|love|prema|pyar|ishq|kadhal|couple)\b/i, 'romantic'], [/\b(dance|party|dj|remix|mass|item|beat)\b/i, 'dance'], [/\b(comedy|funny|prank|meme|laugh)\b/i, 'comedy'], [/\b(sad|breakup|heartbreak|pain)\b/i, 'sad'], [/\b(cinematic|trailer|movie|film|scene|bgm)\b/i, 'film'], [/\b(lofi|lo-fi|chill|relax|sleep)\b/i, 'chill'], [/\b(rap|hiphop|hip-hop|rapper)\b/i, 'hiphop'], [/\b(folk|janapada|lavani)\b/i, 'folk'], [/\b(cricket|ipl|sports|football|kabaddi)\b/i, 'sports'], [/\b(food|recipe|cooking)\b/i, 'food'], [/\b(tech|coding|gadget|ai)\b/i, 'tech']];
  function genreOf(text) { for (var i = 0; i < GEN.length; i++) if (GEN[i][0].test(text)) return GEN[i][1]; return ''; }
  var R = { lang: {}, genre: {}, t: 0 };
  try { var raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (raw && raw.lang) R = raw; } catch (_) {}
  var saveT = 0;
  function save() { if (saveT) return; saveT = setTimeout(function () { saveT = 0; try { localStorage.setItem(KEY, JSON.stringify(R)); } catch (_) {} }, 1500); }
  function decay() { var n = Date.now(); if (R.t && n > R.t) { var f = Math.pow(0.5, (n - R.t) / HALF); [R.lang, R.genre].forEach(function (o) { Object.keys(o).forEach(function (k) { o[k] *= f; if (o[k] < 0.05) delete o[k]; }); }); } R.t = n; }
  var W8 = { like: 1, share: 2, watch: 0.15, ni: -1.5, skip: -0.2 };
  /* a reel: {title, tags[], creator, lang?}  kind: like | share | watch | ni | skip */
  function reel(v, kind, x) {
    if (!v || !(kind in W8)) return;
    var w = kind === 'watch' ? W8.watch * Math.max(0, Math.min(1, +x || 0)) : W8[kind]; if (!w) return;
    var text = [v.title, v.creator, (v.tags || []).join(' ')].join(' ');
    var l = v.lang || detect(text), g = genreOf(text); decay();
    if (l) R.lang[l] = (R.lang[l] || 0) + w; if (g) R.genre[g] = (R.genre[g] || 0) + w; save();
  }
  function musicTaste() { try { return (window.VNReco && VNReco.taste && VNReco.taste()) || {}; } catch (_) { return {}; } }
  function rank(o) { return Object.keys(o).filter(function (k) { return o[k] > 0.2; }).sort(function (a, b) { return o[b] - o[a]; }); }
  /* combined language ranking: music (names, weight 1 per rank slot) + reels (codes) */
  function scores() {
    decay(); var s = {}, mt = musicTaste();
    (mt.langs || []).forEach(function (n, i) { var c = CODE[String(n).toLowerCase()]; if (c) s[c] = (s[c] || 0) + 3 - i * 0.8; });
    Object.keys(R.lang).forEach(function (c) { s[c] = (s[c] || 0) + Math.min(4, R.lang[c]); });
    return s;
  }
  function codes() { var s = scores(); return Object.keys(s).filter(function (c) { return s[c] > 0.3; }).sort(function (a, b) { return s[b] - s[a]; }); }
  function langs() { return codes().map(function (c) { return NAME[c]; }).filter(Boolean); }
  function genres() { var mt = musicTaste(), s = {}; (mt.genres || []).forEach(function (g, i) { s[g] = (s[g] || 0) + 3 - i; }); Object.keys(R.genre).forEach(function (g) { s[g] = (s[g] || 0) + Math.min(4, R.genre[g]); }); return Object.keys(s).filter(function (g) { return s[g] > 0.3; }).sort(function (a, b) { return s[b] - s[a]; }); }
  window.VNTaste = { reel: reel, codes: codes, langs: langs, genres: genres, topLang: function () { return langs()[0] || ''; }, topGenre: function () { var g = genres()[0]; return g ? g.charAt(0).toUpperCase() + g.slice(1) : ''; }, reset: function () { R = { lang: {}, genre: {}, t: 0 }; try { localStorage.removeItem(KEY); } catch (_) {} } };
})();
