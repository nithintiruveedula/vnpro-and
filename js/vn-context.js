/* =========================================================
   VNmessenger v129 — VNContext: "what is it like for this person right now?"
   One small, shared engine used by Mood ambience (Auto) and by Reels suggestions.
   Inputs (all optional, all degrade quietly):
     • clock      day part, weekday / weekend, season (tropical seasons for India / the tropics)
     • calendar   festivals + public days: a built-in table (fixed dates + 2026-27 lunar dates), Islamic dates from the browser's own
                  calendar, and the free Nager.Date public-holiday API for the person's country (cached 30 days)
     • location   OFF until the person turns it on. Coarse only (about 10 km), kept on this phone, never sent to VNPRO's servers.
                  Without it, weather uses the city of the phone's time zone and no city / state is assumed.
     • weather    Open-Meteo (no key), cached 30 minutes, refreshed only while the app is visible.
   Nothing here polls fast: one check every 10 minutes while visible, plus when the app comes back to the front.
   Fires  document 'vn:context'  only when something that matters changed (mood, weather kind, festival, day part, city).
   v127b: sunrise / sunset ride on the same Open-Meteo call, so dawn, golden hour, sunset and night follow the real sun.
   Keys (localStorage): vnctx_loc ('1' = use location) · vnctx_wx ('0' = no weather) · vnctx_place · vnctx_wx_cache · vnctx_hol_<CC>_<year>
========================================================= */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.VNContext) return;
  var MIN = 60e3, DAY = 864e5;

  /* ---------- tiny storage helpers (never throw) ---------- */
  var get = function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } };
  var put = function (k, v) { try { localStorage.setItem(k, v); } catch (_) {} };
  var del = function (k) { try { localStorage.removeItem(k); } catch (_) {} };
  var jget = function (k) { try { return JSON.parse(get(k, 'null')); } catch (_) { return null; } };
  var jput = function (k, o) { put(k, JSON.stringify(o)); };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var ymd = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var dayNum = function (d) { return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
  var dayNumOf = function (s) { var p = String(s).split('-'); return Math.floor(Date.UTC(+p[0], +p[1] - 1, +p[2]) / DAY); };

  /* ---------- settings ---------- */
  var locOn = function () { return get('vnctx_loc', '0') === '1'; };
  var festOn = function () { return get('vnctx_fest', '1') !== '0'; };   /* Settings: festival moods can be switched off */
  var wxOn = function () { return get('vnctx_wx', '1') !== '0'; };

  /* ---------- clock ---------- */
  function dayPart(h) { return h < 5 ? 'late' : h < 7 ? 'dawn' : h < 11 ? 'morning' : h < 15 ? 'midday' : h < 18 ? 'afternoon' : h < 21 ? 'evening' : 'night'; }
  function season(d, place) {
    var m = d.getMonth() + 1, lat = place && typeof place.lat === 'number' ? place.lat : null, cc = place && place.cc || '';
    if (cc === 'IN' || (lat !== null && Math.abs(lat) < 23.5)) return m === 12 || m <= 2 ? 'winter' : m <= 5 ? 'summer' : m <= 9 ? 'monsoon' : 'autumn';
    var north = lat === null || lat >= 0, i = m === 12 || m <= 2 ? 0 : m <= 5 ? 1 : m <= 8 ? 2 : 3;
    return ['winter', 'spring', 'summer', 'autumn'][north ? i : (i + 2) % 4];
  }

  /* ---------- calendar ---------- */
  /* fixed (Gregorian) days: [month, day, daysBefore, daysAfter, key, name, mood, topics, onlyCountry] */
  var FIXED = [
    [1, 1, 2, 1, 'newyear', 'New Year', 'newyear', ['newyear', 'party'], ''],
    [1, 13, 1, 0, 'lohri', 'Lohri', 'campfire', ['lohri', 'bonfire', 'bhangra'], 'IN'],
    [1, 14, 1, 3, 'sankranti', 'Makar Sankranti & Pongal', 'pongal', ['sankranti', 'pongal', 'kites'], 'IN'],
    [1, 26, 2, 0, 'republic', 'Republic Day', 'independence', ['republicday', 'patriotic'], 'IN'],
    [2, 14, 2, 0, 'valentine', 'Valentine’s Day', 'romance', ['valentines', 'love', 'romance'], ''],
    [3, 8, 0, 0, 'womens', 'Women’s Day', 'bokeh', ['womensday', 'inspiring'], ''],
    [4, 14, 1, 1, 'baisakhi', 'Baisakhi', 'golden', ['baisakhi', 'bhangra', 'harvest'], 'IN'],
    [7, 4, 1, 0, 'july4', 'Independence Day', 'independence', ['july4', 'fireworks'], 'US'],
    [8, 15, 2, 0, 'independence', 'Independence Day', 'independence', ['independenceday', 'patriotic'], 'IN'],
    [9, 5, 0, 0, 'teachers', 'Teachers’ Day', 'candy', ['teachersday'], 'IN'],
    [10, 2, 0, 0, 'gandhi', 'Gandhi Jayanti', 'calm', ['gandhijayanti'], 'IN'],
    [10, 31, 2, 0, 'halloween', 'Halloween', 'halloween', ['halloween', 'spooky'], ''],
    [11, 14, 0, 0, 'childrens', 'Children’s Day', 'balloons', ['childrensday', 'kids'], 'IN'],
    [12, 25, 3, 1, 'christmas', 'Christmas', 'christmas', ['christmas', 'carols'], ''],
    /* v133: less common days */
    [1, 12, 0, 0, 'youth', 'National Youth Day', 'golden', ['youthday', 'vivekananda'], 'IN'],
    [1, 23, 0, 0, 'netaji', 'Netaji Jayanti', 'independence', ['netaji', 'patriotic'], 'IN'],
    [2, 28, 0, 0, 'science', 'National Science Day', 'cosmos', ['scienceday', 'science'], 'IN'],
    [3, 17, 1, 0, 'stpatrick', 'St Patrick’s Day', 'spring', ['stpatricksday', 'irish'], ''],
    [4, 1, 0, 0, 'aprilfools', 'April Fools’ Day', 'balloons', ['aprilfools', 'funny'], ''],
    [4, 13, 0, 1, 'songkran', 'Songkran', 'rain', ['songkran', 'thailand'], 'TH'],
    [4, 14, 0, 1, 'tamilny', 'Puthandu · Vishu · Pohela Boishakh', 'spring', ['puthandu', 'vishu', 'poila'], 'IN'],
    [4, 22, 0, 0, 'earth', 'Earth Day', 'spring', ['earthday', 'nature'], ''],
    [5, 1, 0, 0, 'labour', 'Labour Day', 'golden', ['labourday'], ''],
    [5, 5, 0, 0, 'cinco', 'Cinco de Mayo', 'candy', ['cincodemayo'], 'MX'],
    [6, 21, 0, 0, 'yoga', 'International Yoga Day', 'calm', ['yogaday', 'meditation'], ''],
    [7, 1, 0, 0, 'canada', 'Canada Day', 'independence', ['canadaday'], 'CA'],
    [7, 14, 0, 0, 'bastille', 'Bastille Day', 'independence', ['bastilleday'], 'FR'],
    [9, 15, 0, 0, 'engineers', 'Engineers’ Day', 'cosmos', ['engineersday'], 'IN'],
    [9, 21, 0, 0, 'oktober', 'Oktoberfest', 'autumn', ['oktoberfest'], 'DE'],
    [11, 1, 0, 1, 'dead', 'Día de Muertos', 'halloween', ['diademuertos'], 'MX'],
    [11, 5, 0, 0, 'bonfire', 'Bonfire Night', 'campfire', ['bonfirenight'], 'GB'],
    [12, 24, 0, 0, 'xmaseve', 'Christmas Eve', 'christmas', ['christmaseve', 'carols'], ''],
    [12, 31, 0, 0, 'nye', 'New Year’s Eve', 'newyear', ['newyearseve', 'party'], '']
  ];
  /* lunar / moving dates (checked against published 2026–27 calendars): [key, 'YYYY-MM-DD', before, after, name, mood, topics] */
  /* Lunar dates are approximate (a day either way); windows are wide enough. For later years the Nager.Date public-holiday list fills in
     (see holidayMood) and the Islamic / Hebrew / Chinese dates come from the browser's own calendars. EXTEND THIS TABLE EACH YEAR. */
  var VAR = [
    ['diwali', '2026-11-08', 5, 3, 'Diwali', 'diwali', ['diwali', 'rangoli', 'festival', 'crackers']],
    ['bhaidooj', '2026-11-11', 0, 0, 'Bhai Dooj', 'candy', ['bhaidooj', 'siblings']],
    ['chhath', '2026-11-15', 2, 1, 'Chhath Puja', 'sunset', ['chhath', 'chhathpuja', 'devotional']],
    ['gurunanak', '2026-11-24', 2, 0, 'Guru Nanak Jayanti', 'lanterns', ['gurunanak', 'gurpurab', 'kirtan']],
    ['shivratri', '2027-03-06', 1, 0, 'Maha Shivratri', 'cosmos', ['mahashivratri', 'shiva', 'bhajan']],
    ['holi', '2027-03-22', 2, 1, 'Holi', 'holi', ['holi', 'colours', 'festival']],
    ['ugadi', '2027-04-07', 1, 0, 'Ugadi & Gudi Padwa', 'spring', ['ugadi', 'gudipadwa', 'newyear']],
    ['ramnavami', '2027-04-15', 1, 0, 'Ram Navami', 'lanterns', ['ramnavami', 'devotional']],
    ['rakhi', '2027-08-17', 2, 1, 'Raksha Bandhan', 'candy', ['rakshabandhan', 'rakhi']],
    ['janmashtami', '2027-08-25', 2, 1, 'Janmashtami', 'notes', ['janmashtami', 'krishna', 'dahihandi']],
    ['ganesh', '2027-09-04', 3, 9, 'Ganesh Chaturthi', 'ganesh', ['ganesh', 'ganpati', 'festival']],
    ['onam', '2027-09-12', 3, 3, 'Onam', 'onam', ['onam', 'pookalam', 'sadya']],
    ['navratri', '2027-09-30', 0, 9, 'Navratri', 'navratri', ['navratri', 'garba', 'dandiya']],
    ['dussehra', '2027-10-09', 2, 1, 'Dussehra', 'campfire', ['dussehra', 'festival']],
    ['karwachauth', '2027-10-19', 0, 0, 'Karwa Chauth', 'romance', ['karwachauth', 'moon']],
    ['diwali', '2027-10-29', 5, 3, 'Diwali', 'diwali', ['diwali', 'rangoli', 'festival', 'crackers']],
    ['bhaidooj', '2027-10-31', 0, 0, 'Bhai Dooj', 'candy', ['bhaidooj', 'siblings']],
    ['chhath', '2027-11-04', 2, 1, 'Chhath Puja', 'sunset', ['chhath', 'chhathpuja', 'devotional']],
    ['gurunanak', '2027-11-14', 2, 0, 'Guru Nanak Jayanti', 'lanterns', ['gurunanak', 'gurpurab', 'kirtan']],
    /* v133: less common (approximate lunar dates) */
    ['devdiwali', '2026-11-24', 1, 0, 'Dev Deepawali · Kartik Purnima', 'lanterns', ['devdiwali', 'ganga', 'deepam']],
    ['loykrathong', '2026-11-24', 1, 0, 'Loy Krathong', 'lanterns', ['loykrathong']],
    ['vasant', '2027-02-11', 1, 0, 'Vasant Panchami', 'spring', ['vasantpanchami', 'saraswati']],
    ['hanuman', '2027-04-22', 1, 0, 'Hanuman Jayanti', 'sunset', ['hanumanjayanti', 'devotional']],
    ['mahavir', '2027-04-19', 0, 0, 'Mahavir Jayanti', 'calm', ['mahavirjayanti']],
    ['akshaya', '2027-05-09', 0, 0, 'Akshaya Tritiya', 'golden', ['akshayatritiya']],
    ['vesak', '2027-05-20', 1, 0, 'Buddha Purnima', 'lanterns', ['buddhapurnima', 'vesak']],
    ['rathyatra', '2027-07-05', 1, 1, 'Rath Yatra', 'sunset', ['rathyatra', 'jagannath']],
    ['gurupurnima', '2027-07-18', 0, 0, 'Guru Purnima', 'calm', ['gurupurnima']],
    ['naagpanchami', '2027-08-07', 0, 0, 'Nag Panchami', 'cosmos', ['nagpanchami']],
    ['teej', '2027-08-09', 0, 0, 'Hariyali Teej', 'rain', ['hariyaliteej']]
  ];

  /* ---- dates the calendar itself can work out (no table to keep up to date) ---- */
  function nthWeekday(y, m, wd, n) { var d = new Date(y, m, 1), off = (wd - d.getDay() + 7) % 7; return new Date(y, m, 1 + off + 7 * (n - 1)); }
  function easter(y) {      /* Western Easter (Meeus / Jones / Butcher) */
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, mo - 1, da);
  }
  function calPart(cal, d, o) { try { var r = {}; new Intl.DateTimeFormat('en-u-ca-' + cal, o).formatToParts(d).forEach(function (x) { r[x.type] = x.value; }); return r; } catch (_) { return null; } }
  var hanuCache = {};
  function hanukkahStart(y) {   /* the Gregorian day of 25 Kislev (Hebrew calendar built into the browser) */
    if (hanuCache[y] !== undefined) return hanuCache[y];
    var out = null; for (var dd = new Date(y, 10, 20); dd.getMonth() >= 10 && dd.getTime() < new Date(y, 11, 31).getTime() + DAY; dd = new Date(dd.getTime() + DAY)) { var p = calPart('hebrew', dd, { day: 'numeric', month: 'long' }); if (p && p.month === 'Kislev' && +p.day === 25) { out = dayNum(dd); break; } }
    hanuCache[y] = out; return out;
  }
  function computedDays(y, cc) {   /* [{k, at (day number), before, after, name, mood, topics}] */
    var out = [], mk = function (date) { return dayNum(date); };
    var e = easter(y); out.push({ k: 'easter', at: mk(e), before: 3, after: 1, name: 'Easter', mood: 'spring', topics: ['easter', 'spring'] });
    out.push({ k: 'mothers', at: mk(nthWeekday(y, 4, 0, 2)), before: 1, after: 0, name: 'Mother’s Day', mood: 'bokeh', topics: ['mothersday', 'mom'] });
    if (cc === 'US') out.push({ k: 'thanksgiving', at: mk(nthWeekday(y, 10, 4, 4)), before: 2, after: 0, name: 'Thanksgiving', mood: 'autumn', topics: ['thanksgiving', 'family'] });
    var h = hanukkahStart(y); if (h) out.push({ k: 'hanukkah', at: h, before: 0, after: 7, name: 'Hanukkah', mood: 'hanukkah', topics: ['hanukkah', 'menorah'] });
    return out;
  }
  /* ---- moon: a simple synodic-month count from a known new moon (6 Jan 2000, 18:14 UTC); good to about a day ---- */
  function moon(d) {
    var days = (d.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / DAY, ph = (((days / 29.530588853) % 1) + 1) % 1, ill = (1 - Math.cos(ph * 2 * Math.PI)) / 2;
    return { phase: ph, illum: ill, full: ph > 0.455 && ph < 0.545, newm: ph < 0.03 || ph > 0.97, name: ph < 0.03 || ph > 0.97 ? 'new moon' : ph < 0.47 ? 'waxing' : ph <= 0.53 ? 'full moon' : 'waning' };
  }
  function islamic(d) {      /* Eid / Ramadan from the browser's own Islamic calendar (can be a day off; windows are wide enough) */
    try {
      var p = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric' }).formatToParts(d), m = 0, dd = 0;
      p.forEach(function (x) { if (x.type === 'month') m = +x.value; if (x.type === 'day') dd = +x.value; });
      if (m === 10 && dd <= 3) return { k: 'eid', name: 'Eid al-Fitr', mood: 'eid', topics: ['eid', 'eidmubarak', 'festival'] };
      if (m === 12 && dd >= 9 && dd <= 12) return { k: 'eid', name: 'Eid al-Adha', mood: 'eid', topics: ['eid', 'eidmubarak', 'festival'] };
      if (m === 9) return { k: 'ramadan', name: 'Ramadan', mood: 'eid', topics: ['ramadan', 'iftar'] };
    } catch (_) {}
    return null;
  }
  function lunarNewYear(d) {      /* Chinese calendar from the browser: eve to day 3 */
    var p = calPart('chinese', d, { day: 'numeric', month: 'numeric' }); if (!p) return null; var m = parseInt(p.month, 10), dd = +p.day;
    if ((m === 1 && dd <= 3) || (m === 12 && dd >= 29)) return { k: 'lunar', name: 'Lunar New Year', mood: 'lunar', topics: ['lunarnewyear', 'chinesenewyear'] };
    return null;
  }
  var holCache = {};          /* "CC-year" -> [{d:'YYYY-MM-DD', n:'name'}] from Nager.Date (optional, best effort) */
  function holidayMood(name) {
    var n = String(name || '').toLowerCase();
    if (/diwali|deepavali/.test(n)) return { k: 'diwali', mood: 'diwali', topics: ['diwali', 'festival'] };
    if (/holi\b|dolyatra/.test(n)) return { k: 'holi', mood: 'holi', topics: ['holi', 'festival'] };
    if (/christmas|noel|navidad|weihnacht/.test(n)) return { k: 'christmas', mood: 'christmas', topics: ['christmas'] };
    if (/new year|nouvel an|a(ñ|n)o nuevo|neujahr/.test(n)) return { k: 'newyear', mood: 'newyear', topics: ['newyear', 'party'] };
    if (/easter/.test(n)) return { k: 'easter', mood: 'spring', topics: ['easter'] };
    if (/janmashtami|krishna/.test(n)) return { k: 'janmashtami', mood: 'notes', topics: ['janmashtami', 'krishna'] };
    if (/ganesh|vinayaka/.test(n)) return { k: 'ganesh', mood: 'ganesh', topics: ['ganesh', 'ganpati'] };
    if (/navratri|durga|dussehra|vijayadashami|dasara/.test(n)) return { k: /dussehra|vijaya|dasara/.test(n) ? 'dussehra' : 'navratri', mood: /dussehra|vijaya|dasara/.test(n) ? 'campfire' : 'navratri', topics: ['navratri', 'dussehra'] };
    if (/onam|thiruvonam/.test(n)) return { k: 'onam', mood: 'onam', topics: ['onam', 'pookalam'] };
    if (/pongal|sankranti|lohri|uttarayan/.test(n)) return { k: 'pongal', mood: 'pongal', topics: ['pongal', 'sankranti', 'kites'] };
    if (/raksha|rakhi/.test(n)) return { k: 'rakhi', mood: 'candy', topics: ['rakshabandhan'] };
    if (/shivaratri|shivratri/.test(n)) return { k: 'shivratri', mood: 'cosmos', topics: ['mahashivratri'] };
    if (/ram navami|rama navami/.test(n)) return { k: 'ramnavami', mood: 'lanterns', topics: ['ramnavami'] };
    if (/guru nanak|gurpurab|gurupurab|guru gobind|baisakhi|vaisakhi/.test(n)) return { k: 'gurpurab', mood: 'lanterns', topics: ['gurpurab', 'kirtan'] };
    if (/buddha|vesak|wesak/.test(n)) return { k: 'vesak', mood: 'lanterns', topics: ['buddhapurnima', 'vesak'] };
    if (/mahavir|mahavira/.test(n)) return { k: 'mahavir', mood: 'calm', topics: ['mahavirjayanti'] };
    if (/ugadi|gudi padwa|navreh/.test(n)) return { k: 'ugadi', mood: 'spring', topics: ['ugadi', 'gudipadwa'] };
    if (/independence|national day|republic|freedom/.test(n)) return { k: 'national', mood: 'independence', topics: ['nationalday', 'patriotic'] };
    if (/thanksgiving/.test(n)) return { k: 'thanksgiving', mood: 'autumn', topics: ['thanksgiving'] };
    if (/eid|id al|ramadan|ramzan|bakrid|muharram/.test(n)) return { k: 'eid', mood: 'eid', topics: ['eid', 'festival'] };
    if (/halloween/.test(n)) return { k: 'halloween', mood: 'halloween', topics: ['halloween'] };
    if (/lunar|spring festival|chinese new year|tet\b|seollal/.test(n)) return { k: 'lunar', mood: 'lunar', topics: ['lunarnewyear'] };
    if (/hanukkah|chanukah/.test(n)) return { k: 'hanukkah', mood: 'hanukkah', topics: ['hanukkah'] };
    return { k: 'holiday', mood: '', topics: ['holiday'] };
  }
  function loadHolidays(cc, year) {
    if (!cc || !/^[A-Z]{2}$/.test(cc)) return;
    var key = cc + '-' + year; if (holCache[key] !== undefined) return;
    var ls = jget('vnctx_hol_' + key); if (ls && ls.length !== undefined) { holCache[key] = ls; return; }
    holCache[key] = null;
    try {
      var ctl = typeof AbortController === 'function' ? new AbortController() : null, t = setTimeout(function () { try { ctl && ctl.abort(); } catch (_) {} }, 7000);
      fetch('https://date.nager.at/api/v3/PublicHolidays/' + year + '/' + cc, ctl ? { signal: ctl.signal } : undefined).then(function (r) { clearTimeout(t); return r.ok ? r.json() : []; }).then(function (a) {
        var list = (Array.isArray(a) ? a : []).map(function (h) { return { d: h.date, n: h.name || h.localName || '' }; }).filter(function (h) { return h.d; });
        holCache[key] = list; jput('vnctx_hol_' + key, list);   /* an empty answer is cached too: no repeat calls */
        put('vnctx_hol_' + key + '_at', String(Date.now()));
        recheck(true);
      }).catch(function () { holCache[key] = []; });
    } catch (_) { holCache[key] = []; }
  }
  function festivals(d, cc) {
    var out = [], today = dayNum(d), y = d.getFullYear();
    FIXED.forEach(function (f) {
      if (f[8] && cc && f[8] !== cc) return;
      if (f[8] && !cc) return;
      [y - 1, y, y + 1].forEach(function (yy) {
        var at = Math.floor(Date.UTC(yy, f[0] - 1, f[1]) / DAY), diff = today - at;
        if (diff >= -f[2] && diff <= f[3]) out.push({ k: f[4], name: f[5], mood: f[6], topics: f[7], dist: diff });
      });
    });
    VAR.forEach(function (f) {
      var diff = today - dayNumOf(f[1]);
      if (diff >= -f[2] && diff <= f[3]) out.push({ k: f[0], name: f[4], mood: f[5], topics: f[6], dist: diff });
    });
    [y - 1, y, y + 1].forEach(function (yy) { computedDays(yy, cc).forEach(function (f) { var diff = today - f.at; if (diff >= -f.before && diff <= f.after) out.push({ k: f.k, name: f.name, mood: f.mood, topics: f.topics, dist: diff }); }); });
    var isl = islamic(d); if (isl) out.push({ k: isl.k, name: isl.name, mood: isl.mood, topics: isl.topics, dist: 0 });
    var lny = lunarNewYear(d); if (lny && cc !== 'IN') out.push({ k: lny.k, name: lny.name, mood: lny.mood, topics: lny.topics, dist: 0 });
    if (cc) {
      loadHolidays(cc, y);
      (holCache[cc + '-' + y] || []).forEach(function (h) {
        var diff = today - dayNumOf(h.d); if (diff < -1 || diff > 0) return;
        var m = holidayMood(h.n); if (out.some(function (x) { return x.k === m.k; })) return;
        out.push({ k: m.k, name: h.n, mood: m.mood, topics: m.topics, dist: diff });
      });
    }
    var seenK = {}; out = out.filter(function (x) { if (seenK[x.k]) return false; seenK[x.k] = 1; return true; });
    out.sort(function (a, b) { return Math.abs(a.dist) - Math.abs(b.dist); });
    return out;
  }
  /* what is coming up in the next `days` days (first day each festival starts being noticed -> its real date) */
  function upcoming(days, from) {
    var base = from || new Date(), cc = place && place.cc || TZ_CC[tz()] || '', out = [], seen = {}, today0 = dayNum(base);
    festivals(base, cc).forEach(function (f) { seen[f.k] = 1; });
    for (var i = 1; i <= (days || 75); i++) {
      var d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      festivals(d, cc).forEach(function (f) { if (seen[f.k]) return; seen[f.k] = 1; var at = dayNum(d) - f.dist; out.push({ k: f.k, name: f.name, mood: f.mood, in: at - today0, on: new Date((at) * DAY + 12 * 3600e3), topics: f.topics }); });
    }
    return out.sort(function (a, b) { return a.in - b.in; });
  }

  /* ---------- place ---------- */
  var STATE_LANG = { 'tamil nadu': 'ta', 'kerala': 'ml', 'karnataka': 'kn', 'telangana': 'te', 'andhra pradesh': 'te', 'maharashtra': 'mr', 'west bengal': 'bn', 'gujarat': 'gu', 'punjab': 'pa', 'odisha': 'or', 'assam': 'as',
    'uttar pradesh': 'hi', 'bihar': 'hi', 'madhya pradesh': 'hi', 'rajasthan': 'hi', 'delhi': 'hi', 'national capital territory of delhi': 'hi', 'haryana': 'hi', 'jharkhand': 'hi', 'chhattisgarh': 'hi', 'uttarakhand': 'hi', 'himachal pradesh': 'hi', 'jammu and kashmir': 'ur', 'goa': 'mr' };
  var TZ_CC = { 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Los_Angeles': 'US', 'Europe/London': 'GB', 'Asia/Dubai': 'AE', 'Asia/Singapore': 'SG', 'Australia/Sydney': 'AU', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD', 'Asia/Kathmandu': 'NP', 'Asia/Colombo': 'LK' };
  var place = jget('vnctx_place'), wx = jget('vnctx_wx_cache'), placeBusy = null, wxBusy = null;
  function tz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) { return ''; } }
  function jfetch(url, ms) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null, t = setTimeout(function () { try { ctl && ctl.abort(); } catch (_) {} }, ms || 7000);
    return fetch(url, ctl ? { signal: ctl.signal } : undefined).then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('http'); return r.json(); });
  }
  function permState() { try { return navigator.permissions && navigator.permissions.query ? navigator.permissions.query({ name: 'geolocation' }).then(function (p) { return p.state; }, function () { return 'unknown'; }) : Promise.resolve('unknown'); } catch (_) { return Promise.resolve('unknown'); } }
  function gps(timeout) {
    return new Promise(function (res, rej) {
      if (!navigator.geolocation) return rej(new Error('nogeo'));
      navigator.geolocation.getCurrentPosition(function (p) { res(p.coords); }, function (e) { rej(e); }, { enableHighAccuracy: false, timeout: timeout || 9000, maximumAge: 30 * MIN });
    });
  }
  /* v134: reverse geocoding tries BigDataCloud, then OpenStreetMap Nominatim (both free, no key); a failure of both still keeps the coordinates + country from the time zone */
  function reverse(lat, lng) {
    return jfetch('https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + lat + '&longitude=' + lng + '&localityLanguage=en', 7000).then(function (j) {
      return { city: String(j.city || j.locality || '').slice(0, 40), state: String(j.principalSubdivision || '').slice(0, 40), cc: String(j.countryCode || '').toUpperCase().slice(0, 2) };
    }).then(function (r) { if (!r.city && !r.state && !r.cc) throw new Error('empty'); return r; }).catch(function () {
      return jfetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&addressdetails=1&lat=' + lat + '&lon=' + lng, 7000).then(function (j) {
        var a = (j && j.address) || {}; return { city: String(a.city || a.town || a.village || a.suburb || a.county || '').slice(0, 40), state: String(a.state || a.region || '').slice(0, 40), cc: String(a.country_code || '').toUpperCase().slice(0, 2) };
      });
    });
  }
  function km(a, b) { var R = 6371, rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad, x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2); return 2 * R * Math.asin(Math.sqrt(x)); }
  function resolveGps(coords) {      /* coarse on purpose: 0.1 degree is about 10 km */
    var lat = Math.round(coords.latitude * 10) / 10, lng = Math.round(coords.longitude * 10) / 10, base = { lat: lat, lng: lng, src: 'gps', at: Date.now(), tz: tz() };
    /* same spot as the saved fix (within 5 km): reuse the saved city, no lookup call */
    if (place && place.src === 'gps' && place.city && km(place, base) < 5) { base.city = place.city; base.state = place.state; base.cc = place.cc; return Promise.resolve(base); }
    return reverse(lat, lng).then(function (r) { base.city = r.city; base.state = r.state; base.cc = r.cc; return base; }, function () { base.cc = TZ_CC[base.tz] || ''; return base; });
  }
  /* v134: no GPS permission? the network address gives a much better city than the time zone does (a whole country shares one zone). Used only when
     location is switched on and GPS is not available; the address is not stored, only the rounded city position. */
  function resolveIp() {
    return jfetch('https://ipwho.is/', 6000).then(function (j) {
      if (!j || j.success === false || typeof j.latitude !== 'number') throw new Error('ip');
      return { lat: Math.round(j.latitude * 10) / 10, lng: Math.round(j.longitude * 10) / 10, cc: String(j.country_code || '').toUpperCase().slice(0, 2), city: String(j.city || '').slice(0, 40), state: String(j.region || '').slice(0, 40), src: 'ip', at: Date.now(), tz: tz() };
    }).catch(function () {
      return jfetch('https://ipapi.co/json/', 6000).then(function (j) {
        if (!j || typeof j.latitude !== 'number') return null;
        return { lat: Math.round(j.latitude * 10) / 10, lng: Math.round(j.longitude * 10) / 10, cc: String(j.country_code || '').toUpperCase().slice(0, 2), city: String(j.city || '').slice(0, 40), state: String(j.region || '').slice(0, 40), src: 'ip', at: Date.now(), tz: tz() };
      }, function () { return null; });
    });
  }
  /* v134: type a city by hand (Open-Meteo geocoding, no key). A hand-picked place always wins over GPS / network / time zone until cleared. */
  function searchPlaces(q) {
    q = String(q || '').trim(); if (q.length < 2) return Promise.resolve([]);
    return jfetch('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(q) + '&count=6&language=en&format=json', 7000).then(function (j) {
      return ((j && j.results) || []).map(function (r) { return { name: String(r.name || ''), state: String(r.admin1 || ''), cc: String(r.country_code || '').toUpperCase(), country: String(r.country || ''), lat: Math.round(r.latitude * 100) / 100, lng: Math.round(r.longitude * 100) / 100 }; });
    }, function () { return []; });
  }
  function setManualPlace(p) {
    if (!p || typeof p.lat !== 'number') return Promise.resolve(place);
    place = { lat: p.lat, lng: p.lng, cc: p.cc || '', city: String(p.name || '').slice(0, 40), state: String(p.state || '').slice(0, 40), src: 'manual', at: Date.now(), tz: tz() }; jput('vnctx_place', place); wx = null; del('vnctx_wx_cache');
    return ensureWeather(true).then(function () { return recheck(true); }).then(function () { return place; });
  }
  function clearManualPlace() { if (place && place.src === 'manual') { place = null; del('vnctx_place'); } return refresh(true); }
  function resolveTz() {            /* no permission needed: the city of the phone's time zone, used for WEATHER only (no city / state is assumed) */
    var z = tz(), city = z.split('/').pop().replace(/_/g, ' ');
    if (!city || z === 'UTC') return Promise.resolve(null);
    return jfetch('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(city) + '&count=1&language=en&format=json', 7000).then(function (j) {
      var r = j && j.results && j.results[0]; if (!r) return null;
      return { lat: Math.round(r.latitude * 10) / 10, lng: Math.round(r.longitude * 10) / 10, cc: String(r.country_code || TZ_CC[z] || '').toUpperCase(), city: '', state: '', src: 'tz', at: Date.now(), tz: z };
    }, function () { return null; });
  }
  function ensurePlace(force) {
    if (place && place.src === 'manual') return Promise.resolve(place);                     /* the person chose it */
    if (placeBusy) return placeBusy;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(place);
    /* a real fix is good for 3 hours (people move); a network / time-zone guess for a day */
    var gpsLike = place && (place.src === 'gps' || place.src === 'ip'), ttl = place && place.src === 'gps' ? 3 * 3600e3 : place && place.src === 'ip' ? DAY : 7 * DAY;
    var fresh = place && Date.now() - (place.at || 0) < ttl && (gpsLike === locOn());
    if (fresh && !force) return Promise.resolve(place);
    var guess = function () { return place && gpsLike ? Promise.resolve(place) : resolveIp().then(function (p) { return p || resolveTz(); }); };
    placeBusy = (locOn() ? permState().then(function (st) {
      if (st === 'denied') return guess();
      if (st === 'prompt' && !force) return guess();                       /* never pop the permission dialog on its own */
      return gps().then(resolveGps, function () { return guess(); });
    }) : resolveTz()).then(function (p) {
      if (p) { place = p; jput('vnctx_place', p); } else if (!locOn() && place && (place.src === 'gps' || place.src === 'ip')) { place = null; del('vnctx_place'); }
      return place;
    }).catch(function () { return place; }).then(function (p) { placeBusy = null; return p; });
    return placeBusy;
  }

  /* ---------- weather ---------- */
  function kindOf(code, t) {
    var k = code >= 95 ? 'storm' : (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snow' : (code >= 51 && code <= 67) || (code >= 80 && code <= 82) ? 'rain' : code === 45 || code === 48 ? 'fog' : code === 3 || code === 2 ? 'cloud' : 'clear';
    return k;
  }
  /* WorldWeatherOnline codes (wttr.in) -> the WMO codes the rest of the app understands */
  var WWO = { 113: 0, 116: 2, 119: 3, 122: 3, 143: 45, 176: 80, 179: 85, 182: 67, 185: 56, 200: 95, 227: 73, 230: 75, 248: 45, 260: 48, 263: 51, 266: 53, 281: 56, 284: 57, 293: 61, 296: 61, 299: 63, 302: 63, 305: 65, 308: 65, 311: 66, 314: 67, 317: 67, 320: 67, 323: 71, 326: 71, 329: 73, 332: 73, 335: 75, 338: 75, 350: 77, 353: 80, 356: 81, 359: 82, 362: 85, 365: 85, 368: 85, 371: 86, 374: 77, 377: 77, 386: 95, 389: 96, 392: 95, 395: 86 };
  function clock12(s) { var m = /(\d+):(\d+)\s*(AM|PM)/i.exec(String(s || '')); if (!m) return null; var h = +m[1] % 12 + (/pm/i.test(m[3]) ? 12 : 0); return h * 60 + (+m[2]); }
  function wxOpenMeteo() {
    var u = 'https://api.open-meteo.com/v1/forecast?latitude=' + place.lat + '&longitude=' + place.lng + '&current=temperature_2m,apparent_temperature,weather_code,is_day,precipitation,wind_speed_10m,cloud_cover,relative_humidity_2m&daily=sunrise,sunset,temperature_2m_max,temperature_2m_min,uv_index_max&hourly=precipitation_probability&forecast_hours=12&forecast_days=1&timezone=auto';
    return jfetch(u, 7000).then(function (j) {
      var c = j && j.current; if (!c) throw new Error('nowx');
      var dl = j.daily || {}, mins = function (a) { var s = a && a[0]; return typeof s === 'string' && /T\d\d:\d\d/.test(s) ? (+s.slice(11, 13)) * 60 + (+s.slice(14, 16)) : null; };
      var pp = (j.hourly && j.hourly.precipitation_probability) || [], soon = null; for (var i = 0; i < Math.min(pp.length, 6); i++) if (pp[i] >= 60) { soon = i; break; }
      return { code: +c.weather_code || 0, t: Math.round(+c.temperature_2m), feels: Math.round(+c.apparent_temperature), wind: Math.round(+c.wind_speed_10m) || 0, cloud: +c.cloud_cover || 0, day: c.is_day === 1, rain: +c.precipitation || 0, hum: Math.round(+c.relative_humidity_2m) || 0,
        hi: dl.temperature_2m_max ? Math.round(dl.temperature_2m_max[0]) : null, lo: dl.temperature_2m_min ? Math.round(dl.temperature_2m_min[0]) : null, uv: dl.uv_index_max ? Math.round(dl.uv_index_max[0]) : null, soon: soon, sr: mins(dl.sunrise), ss: mins(dl.sunset), via: 'open-meteo' };
    });
  }
  function wxWttr() {      /* keyless backup (CORS enabled) used only when Open-Meteo is unreachable */
    return jfetch('https://wttr.in/' + place.lat + ',' + place.lng + '?format=j1', 8000).then(function (j) {
      var c = j && j.current_condition && j.current_condition[0]; if (!c) throw new Error('nowx');
      var d0 = j.weather && j.weather[0] || {}, a = (d0.astronomy && d0.astronomy[0]) || {}, sr = clock12(a.sunrise), ss = clock12(a.sunset), nowMin = new Date().getHours() * 60 + new Date().getMinutes();
      return { code: WWO[+c.weatherCode] != null ? WWO[+c.weatherCode] : 0, t: Math.round(+c.temp_C), feels: Math.round(+c.FeelsLikeC), wind: Math.round(+c.windspeedKmph) || 0, cloud: +c.cloudcover || 0, day: sr != null && ss != null ? nowMin >= sr && nowMin < ss : true, rain: +c.precipMM || 0, hum: Math.round(+c.humidity) || 0,
        hi: d0.maxtempC != null ? Math.round(+d0.maxtempC) : null, lo: d0.mintempC != null ? Math.round(+d0.mintempC) : null, uv: c.uvIndex != null ? Math.round(+c.uvIndex) : null, soon: null, sr: sr, ss: ss, via: 'wttr.in' };
    });
  }
  /* air quality (Open-Meteo, no key): best effort, never blocks the weather */
  function aqiFor() {
    return jfetch('https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + place.lat + '&longitude=' + place.lng + '&current=us_aqi,pm2_5', 6000).then(function (j) { var c = j && j.current; return c && typeof c.us_aqi === 'number' ? { aqi: Math.round(c.us_aqi), pm: Math.round(+c.pm2_5 || 0) } : null; }, function () { return null; });
  }
  var wxFail = 0, wxRetryAt = 0;
  function ensureWeather(force) {
    if (!wxOn() || !place || typeof place.lat !== 'number') return Promise.resolve(wx);
    if (wxBusy) return wxBusy;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(wx);
    var near = wx && Math.abs(wx.lat - place.lat) < 0.35 && Math.abs(wx.lng - place.lng) < 0.35;
    if (!force && wx && near && Date.now() - wx.at < 30 * MIN) return Promise.resolve(wx);
    if (!force && wxFail && Date.now() < wxRetryAt) return Promise.resolve(wx);                     /* back off after failures: 2, 4, 8 ... 30 minutes */
    var p = place;
    wxBusy = Promise.all([wxOpenMeteo().catch(function () { return wxWttr(); }).catch(function () { return null; }), aqiFor()]).then(function (r) {
      var w = r[0], a = r[1]; if (!w) { wxFail++; wxRetryAt = Date.now() + Math.min(30, Math.pow(2, wxFail)) * MIN; return wx; }
      wxFail = 0; wx = Object.assign({ at: Date.now(), lat: p.lat, lng: p.lng, sd: ymd(new Date()) }, w, a ? { aqi: a.aqi, pm: a.pm } : {});
      jput('vnctx_wx_cache', wx); return wx;
    }).then(function (w) { wxBusy = null; return w; }, function () { wxBusy = null; return wx; });
    return wxBusy;
  }

  /* v134: units. Weather is kept in Celsius / km/h inside; "units" only changes how it is shown. */
  function units() { var u = get('vnctx_units', 'auto'); if (u === 'c' || u === 'f') return u; var cc = (place && place.cc) || TZ_CC[tz()] || ''; return /^(US|LR|BS|BZ|KY|PW)$/.test(cc) ? 'f' : 'c'; }
  function fmtTemp(c) { if (typeof c !== 'number' || isNaN(c)) return '--'; return units() === 'f' ? Math.round(c * 9 / 5 + 32) + '\u00B0F' : Math.round(c) + '\u00B0C'; }
  function aqiLabel(a) { return typeof a !== 'number' ? '' : a <= 50 ? 'Good' : a <= 100 ? 'Moderate' : a <= 150 ? 'Poor for sensitive groups' : a <= 200 ? 'Unhealthy' : a <= 300 ? 'Very unhealthy' : 'Hazardous'; }
  var WX_WORDS = { clear: 'Clear', cloud: 'Cloudy', rain: 'Rain', storm: 'Thunderstorm', snow: 'Snow', fog: 'Fog' };
  /* one object the UI (widgets, settings) can paint without knowing about providers */
  function summary() {
    if (!wx) return null; var k = kindOf(wx.code, wx.t), stale = Date.now() - wx.at > 3 * 3600e3;
    return { kind: k, word: WX_WORDS[k] || 'Clear', temp: fmtTemp(wx.t), feels: fmtTemp(typeof wx.feels === 'number' ? wx.feels : wx.t), hi: fmtTemp(wx.hi), lo: fmtTemp(wx.lo), hum: wx.hum, wind: wx.wind, uv: wx.uv, aqi: wx.aqi, aqiWord: aqiLabel(wx.aqi),
      rainSoon: typeof wx.soon === 'number' ? (wx.soon === 0 ? 'Rain now or very soon' : 'Rain likely in about ' + wx.soon + ' h') : '', day: !!wx.day, place: place ? (place.city || '') + (place.state && place.city ? ', ' + place.state : place.state || '') : '', where: place ? place.src : '', ago: Math.round((Date.now() - wx.at) / MIN), stale: stale, via: wx.via || 'open-meteo', unit: units() };
  }

  /* ---------- sun: real sunrise / sunset make "sunrise", "golden hour", "sunset" and "night" honest in every season ----------
     Returns the part of the day, or null when the sun times are unknown (then the plain clock rule is used). */
  function sunPart(min, hour, clockPart, sun) {
    if (!sun) return null;
    if (min < sun.rise - 30) return 'late';
    if (min < sun.rise + 45) return 'dawn';
    if (min >= sun.set + 45) return 'night';
    if (min >= sun.set - 10) return 'evening';
    if (min >= sun.set - 80) return 'golden';
    return clockPart === 'dawn' || clockPart === 'late' || clockPart === 'night' || clockPart === 'evening' ? (min < 720 ? 'morning' : 'afternoon') : clockPart;
  }
  /* ---------- snapshot ---------- */
  function snapshot(date) {
    var d = date || new Date(), h = d.getHours(), cc = place && place.cc || TZ_CC[tz()] || '', wd = d.getDay();
    var w = wxOn() && wx && Date.now() - wx.at < 3 * 3600e3 ? { code: wx.code, t: wx.t, feels: typeof wx.feels === 'number' ? wx.feels : wx.t, wind: wx.wind || 0, day: wx.day, kind: kindOf(wx.code, wx.t), hot: (typeof wx.feels === 'number' ? wx.feels : wx.t) >= 37, cold: wx.t <= 8, windy: (wx.wind || 0) >= 35, rain: wx.rain, hum: wx.hum, aqi: wx.aqi, uv: wx.uv, hi: wx.hi, lo: wx.lo, soon: wx.soon } : null;
    var cityKnown = !!(place && (place.src === 'manual' || ((place.src === 'gps' || place.src === 'ip') && locOn()))), min = h * 60 + d.getMinutes();
    var sun = wxOn() && wx && wx.sd === ymd(d) && typeof wx.sr === 'number' && typeof wx.ss === 'number' && wx.ss > wx.sr ? { rise: wx.sr, set: wx.ss } : null;
    return {
      at: d.getTime(), hour: h, min: min, sun: sun, part: sunPart(min, h, dayPart(h), sun) || dayPart(h), weekday: wd, weekend: wd === 0 || wd === 6, fri_sat_night: (wd === 5 || wd === 6) && h >= 19,
      season: season(d, place), cc: cc, festivals: festOn() ? festivals(d, cc) : [], moon: moon(d), weather: w,
      place: cityKnown ? { city: place.city || '', state: place.state || '', cc: place.cc || cc } : null, approx: !!(place && place.src !== 'gps' && place.src !== 'manual'), hasWeatherPlace: !!place
    };
  }

  /* ---------- mood (used by Mood & ambience → Auto) ---------- */
  function mood(c) {
    c = c || snapshot();
    /* 1. a festival or public day (strongest) */
    var f = c.festivals.filter(function (x) { return x.mood; })[0];
    if (f) return { key: f.mood, why: f.name, kind: 'festival', festival: f.k };
    var w = c.weather;
    /* 2. weather that changes how the day feels */
    if (w) {
      if (w.kind === 'storm') return { key: 'storm', why: 'Thunderstorm nearby', kind: 'weather' };
      if (w.kind === 'rain') return { key: 'rain', why: 'It’s raining', kind: 'weather' };
      if (w.kind === 'snow') return { key: 'snow', why: 'Snowing', kind: 'weather' };
      if (w.kind === 'fog') return { key: 'fog', why: 'Misty out', kind: 'weather' };
      if (w.hot && (c.part === 'midday' || c.part === 'afternoon')) return { key: 'desert', why: 'Hot afternoon (feels ' + w.feels + '°)', kind: 'weather' };
      if (w.cold && c.part !== 'late') return { key: 'cozy', why: 'Chilly outside', kind: 'weather' };
      if (w.windy && c.part !== 'night' && c.part !== 'late') return { key: c.season === 'autumn' ? 'autumn' : 'clouds', why: 'Windy day', kind: 'weather' };
    }
    /* 3. the sky: a bright moon on a clear night */
    var night = c.part === 'night' || c.part === 'late';
    if (night && c.moon && c.moon.full && !(w && (w.kind === 'cloud'))) return { key: 'night', why: 'Full moon tonight', kind: 'calendar' };
    /* 4. the rhythm of the week */
    if (c.weekday === 1 && c.part === 'morning') return { key: 'energy', why: 'Monday morning boost', kind: 'calendar' };
    if (c.weekday === 0 && (c.part === 'evening' || c.part === 'golden')) return { key: 'calm', why: 'Slow Sunday evening', kind: 'calendar' };
    if (c.weekday === 5 && (c.part === 'evening' || c.part === 'golden' || c.part === 'afternoon') && c.hour >= 17) return { key: 'party', why: 'It’s Friday evening', kind: 'calendar' };
    /* 5. the season and the time of day */
    var cloudy = w && w.kind === 'cloud';
    switch (c.part) {
      case 'dawn': return { key: 'sunrise', why: 'Early morning', kind: 'time' };
      case 'morning': return c.season === 'spring' ? { key: 'spring', why: 'Spring morning', kind: 'season' } : { key: cloudy ? 'clouds' : 'birds', why: 'Morning', kind: 'time' };
      case 'midday': return c.season === 'autumn' && c.cc !== 'IN' ? { key: 'autumn', why: 'Autumn day', kind: 'season' } : c.season === 'monsoon' && cloudy ? { key: 'clouds', why: 'Monsoon clouds', kind: 'season' } : { key: cloudy ? 'clouds' : 'meadow', why: 'Daytime', kind: 'time' };
      case 'golden': return { key: 'golden', why: 'Golden hour', kind: 'time' };
      case 'afternoon': return { key: !c.sun && c.hour >= 16 ? 'golden' : 'meadow', why: !c.sun && c.hour >= 16 ? 'Golden hour' : 'Afternoon', kind: 'time' };
      case 'evening': return { key: 'sunset', why: 'Evening', kind: 'time' };
      case 'night': return c.fri_sat_night ? { key: 'neon', why: 'Weekend night', kind: 'time' } : { key: 'night', why: 'Night', kind: 'time' };
      default: return { key: 'cosmos', why: 'Late night', kind: 'time' };
    }
  }

  /* ---------- hints for Reels: topics + search phrases, strongest first ---------- */
  var PART_TOPICS = { golden: ['travel', 'music', 'photography'], dawn: ['yoga', 'motivation', 'devotional'], morning: ['news', 'motivation', 'fitness'], midday: ['food', 'funny', 'tech'], afternoon: ['comedy', 'facts', 'sports'], evening: ['music', 'travel', 'cricket'], night: ['lofi', 'romance', 'comedy'], late: ['lofi', 'chill', 'stories'] };
  function hints(c) {
    c = c || snapshot();
    var out = [], push = function (topic, q, why, w) { if (!out.some(function (x) { return x.topic === topic; })) out.push({ topic: topic, q: q, why: why, w: w }); };
    c.festivals.slice(0, 2).forEach(function (f) { push(f.topics[0], f.topics[0] + ' shorts', f.name, 1); f.topics.slice(1, 3).forEach(function (t) { push(t, t + ' shorts', f.name, 0.8); }); });
    var w = c.weather;
    if (w) {
      if (w.kind === 'rain' || w.kind === 'storm') { push('rain', 'rainy day aesthetic shorts', 'Rainy right now', 0.9); push('chai', 'chai and rain shorts', 'Rainy right now', 0.6); }
      else if (w.kind === 'snow') push('snow', 'snowfall shorts', 'Snowy out', 0.9);
      else if (w.hot) push('summer', 'summer heat drinks shorts', 'Hot day', 0.7);
      else if (w.cold) push('winter', 'winter cozy shorts', 'Chilly day', 0.7);
    }
    c.weekend ? ['travel', 'vlog', 'gaming'].forEach(function (t, i) { push(t, t + ' shorts', 'Weekend', 0.5 - i * 0.05); }) : null;
    (PART_TOPICS[c.part] || []).forEach(function (t, i) { push(t, t + ' shorts', c.part === 'late' ? 'Late night' : c.part[0].toUpperCase() + c.part.slice(1), 0.45 - i * 0.05); });
    return out.sort(function (a, b) { return b.w - a.w; });
  }
  /* language order for "regional by state, not country": state language first, then Hindi / the phone's languages */
  function langs() {
    var out = [], add = function (l) { l = String(l || '').toLowerCase().split('-')[0]; if (/^[a-z]{2,3}$/.test(l) && out.indexOf(l) < 0) out.push(l); };
    if (place && place.src === 'gps' && locOn() && place.cc === 'IN') add(STATE_LANG[String(place.state || '').toLowerCase()]);
    try { (navigator.languages || [navigator.language]).forEach(add); } catch (_) {}
    if (place && place.cc === 'IN') add('hi');
    add('en'); return out.slice(0, 3);
  }
  /* local-flavour phrases (only when the person turned location on) */
  function localHints(c) {
    c = c || snapshot(); var p = c.place; if (!p || (!p.city && !p.state)) return [];
    var out = [], where = p.city || p.state;
    out.push({ topic: 'local', q: where + ' shorts', why: 'Near ' + where, w: 0.9 });
    if (p.state && p.city && p.state !== p.city) out.push({ topic: 'local', q: p.state + ' news shorts', why: 'In ' + p.state, w: 0.6 });
    out.push({ topic: 'local', q: where + ' food shorts', why: 'Near ' + where, w: 0.5 });
    return out;
  }

  /* ---------- change detection + events ---------- */
  var lastSig = '', listeners = [], tick = 0;
  function signature(c) { var m = mood(c); return [m.key, m.why, c.part, c.weather ? c.weather.kind : '', c.festivals[0] ? c.festivals[0].k : '', c.place ? c.place.city : '', c.weekend ? 'w' : ''].join('|'); }
  function recheck(force) {
    var c = snapshot(), sig = signature(c);
    if (sig === lastSig && !force) return c;
    var changed = sig !== lastSig; lastSig = sig;
    if (changed) { try { D.dispatchEvent(new CustomEvent('vn:context', { detail: { context: c, mood: mood(c) } })); } catch (_) {} listeners.forEach(function (f) { try { f(c); } catch (_) {} }); }
    return c;
  }
  function refresh(force) {
    return ensurePlace(!!force).then(function () { return ensureWeather(!!force); }).then(function () { return recheck(!!force); }, function () { return recheck(); });
  }
  function schedule() {
    clearTimeout(tick);
    tick = setTimeout(function () { if (!D.hidden) refresh(false); schedule(); }, 10 * MIN);
  }
  D.addEventListener('visibilitychange', function () { if (!D.hidden) refresh(false); });
  W.addEventListener('online', function () { wxFail = 0; wxRetryAt = 0; refresh(false); });
  var idle = W.requestIdleCallback || function (f) { setTimeout(f, 800); };
  idle(function () { refresh(false); schedule(); }, { timeout: 4000 });

  W.VNContext = {
    snapshot: snapshot, mood: mood, sunPart: sunPart, hints: hints, localHints: localHints, langs: langs, refresh: refresh,
    place: function () { return place; }, weather: function () { return wx; }, on: function (f) { listeners.push(f); },
    locationOn: locOn, weatherOn: wxOn, summary: summary, units: units, setUnits: function (u) { put('vnctx_units', u === 'c' || u === 'f' ? u : 'auto'); try { D.dispatchEvent(new CustomEvent('vn:context-units')); } catch (_) {} }, fmtTemp: fmtTemp,
    searchPlaces: searchPlaces, setPlace: setManualPlace, clearPlace: clearManualPlace, festivalsOn: festOn, upcoming: upcoming, moon: moon,
    setFestivals: function (on) { put('vnctx_fest', on ? '1' : '0'); return refresh(true); },
    /* asking for location is always an explicit tap; this is the only place that can show the permission dialog */
    enableLocation: function () { put('vnctx_loc', '1'); return ensurePlace(true).then(function () { return refresh(true); }).then(function () { return place; }); },
    disableLocation: function () { put('vnctx_loc', '0'); del('vnctx_place'); place = null; wx = null; del('vnctx_wx_cache'); return refresh(true); },
    setWeather: function (on) { put('vnctx_wx', on ? '1' : '0'); if (!on) { wx = null; del('vnctx_wx_cache'); } return refresh(true); },
    _t: { upcoming: upcoming, easter: easter, moon: moon, hanukkahStart: hanukkahStart, holidayMood: holidayMood, festivals: festivals, season: season, dayPart: dayPart, kindOf: kindOf, STATE_LANG: STATE_LANG, _setPlace: function (p) { place = p; }, _setWx: function (w) { wx = w; }, WWO: WWO, wxWttr: wxWttr, km: km, aqiLabel: aqiLabel }
  };
})();
