/* =========================================================
   VNmessenger v29 — Music core (no server calls except the cached song search)
   · Library of your own songs (folder rescan on Chrome/desktop, file picker everywhere)
   · Mood sorting: AI (Gemini, batched, titles/artists only) when allowed, else on-device analysis (tempo / loudness / brightness + title words)
   · Playlists, shuffle, repeat, speed, volume to 300 % (local files), bass, sleep timer
   · One engine: local files + direct audio links (HTMLAudio) and YouTube (IFrame API)
========================================================= */
(function () {
  'use strict';
  if (window.VNMusic) return;
  const YTID = /^[\w-]{11}$/;
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} } };
  const jget = (k, d) => { try { const v = JSON.parse(ls.get(k)); return v == null ? d : v; } catch (_) { return d; } };
  const jset = (k, v) => ls.set(k, JSON.stringify(v));
  const toast = (m, t) => { try { typeof showToast === 'function' && showToast(m, t); } catch (_) {} };
  const bus = new EventTarget();
  const emit = (n, d) => bus.dispatchEvent(new CustomEvent(n, { detail: d }));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const hid = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const uid = () => Math.random().toString(36).slice(2, 9);
  const nap = ms => new Promise(r => setTimeout(r, ms));
  async function pmap(list, n, fn) {                    // bounded-parallel map (keeps order)
    const out = new Array(list.length); let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; try { out[k] = await fn(list[k], k); } catch (_) { out[k] = null; } } }));
    return out;
  }

  /* ---------------- moods ---------------- */
  const MOODS = ['Chill', 'Happy', 'Energetic', 'Party', 'Sad', 'Romantic', 'Focus', 'Devotional', 'Workout', 'Sleep', 'Nostalgic', 'Road Trip', 'Morning', 'Heartbreak', 'Peaceful', 'Gaming', 'Dreamy', 'Rainy Day', 'Confidence', 'Dance', 'Meditation', 'Jazz', 'Classical', 'Indie', 'Acoustic', 'Festival', 'Nature', 'Folk'];
  const KW = [
    ['Devotional', /bhajan|aarti|mantra|bhakti|devotional|chalisa|krishna|hanuman|ganesh|gayatri|kirtan|shiv |allah|naat|qawwali|hymn|worship|gospel/i],
    ['Meditation', /meditation|mindful|mindfulness|breathing|pranayama|binaural|inner peace/i],
    ['Rainy Day', /rainy day|rain|rainfall|monsoon|drizzle|thunderstorm|petrichor/i],
    ['Sleep', /sleep|lullaby|bedtime|insomnia|white noise|good ?night/i],
    ['Workout', /workout|gym|pump|cardio|sweat|beast mode|training|marathon|hustle/i],
    ['Gaming', /gaming|gamer|8-bit|chiptune|nightcore|phonk|montage/i],
    ['Festival', /festival|festive|diwali|holi|navratri|ganpati|celebration|celebrate/i],
    ['Dance', /dance|dancer|dancefloor|zumba|groove|club mix/i],
    ['Party', /\bdj\b|remix|party|club|dhol|edm|nonstop|mashup|bhangra|bass boosted/i],
    ['Road Trip', /road ?trip|highway|long drive|\bdrive\b|journey|musafir|safar|travel/i],
    ['Nostalgic', /nostalgi|throwback|old is gold|retro|evergreen|purane|golden era|\b(?:70|80|90)s\b|oldies/i],
    ['Nature', /nature|forest|waterfall|birds|ocean|waves|wildlife|rainforest/i],
    ['Peaceful', /peace|serene|tranquil|\bzen\b|calming|calm down/i],
    ['Morning', /good morning|morning|sunrise|subah|suprabhat|rise and shine/i],
    ['Heartbreak', /heartbreak|breakup|break up|bewafa|judaai|broken heart|toota|dhokha|betray/i],
    ['Sad', /\bsad\b|broken|heartbreak|cry|tears|miss you|judaai|bewafa|dard|lonely|goodbye|alvida|breakup|pain|alone/i],
    ['Romantic', /love|ishq|pyar|pyaar|mohabbat|romantic|kiss|valentine|humsafar|sajna|tum hi|dil se/i],
    ['Dreamy', /dreamy|dream|ethereal|floaty|幻想|sleepy haze|stargazing/i],
    ['Confidence', /confidence|confident|motivation|motivational|inspiration|inspiring|self belief|attitude|boss|power anthem/i],
    ['Jazz', /\bjazz\b|swing|bebop|big band|smooth jazz/i],
    ['Classical', /classical|orchestra|symphony|sonata|opera|carnatic|hindustani classical/i],
    ['Indie', /\bindie\b|independent music|indie pop|indie rock/i],
    ['Acoustic', /acoustic|unplugged|stripped back|singer songwriter/i],
    ['Folk', /\bfolk\b|folksong|bluegrass|baul|lok geet|janapada/i],
    ['Chill', /lofi|lo-fi|chill|relax|slowed|reverb|piano|ambient|unplugged|instrumental/i],
    ['Focus', /focus|concentrat|study|deep work|study beats/i],
    ['Energetic', /workout|gym|pump|power|rock|metal|rap|drill|hustle|beast|fire\b|run\b/i],
    ['Happy', /happy|sunshine|joy|smile|good vibes|summer|celebrat|fun\b/i]
  ];
  const GENRE = [[/lullaby|sleep/i, 'Sleep'], [/video game|chiptune/i, 'Gaming'], [/oldies|retro|vintage/i, 'Nostalgic'], [/nature|\bzen\b/i, 'Nature'], [/classical|orchestra|symphony|sonata|opera|carnatic|hindustani/i, 'Classical'], [/jazz|swing|bebop/i, 'Jazz'], [/indie/i, 'Indie'], [/acoustic|unplugged/i, 'Acoustic'], [/folk|bluegrass/i, 'Folk'], [/meditat|binaural/i, 'Meditation'], [/dance|electro|edm|house|techno/i, 'Dance'], [/devot|spirit|religio|bhajan/i, 'Devotional'], [/blues|\bsad\b/i, 'Sad'], [/rock|metal|punk|hip[\s-]?hop|rap/i, 'Energetic'], [/romant|r&b|soul/i, 'Romantic']];
  function moodFromText(s) {
    s = String(s || ''); if (!s) return '';
    for (const [m, re] of KW) if (re.test(s)) return m;
    return '';
  }
  /* keyword hits for these moods use specific words (bhajan, remix, lofi, binaural…) and are trusted;
     the others match everyday words ("love", "run", "alone") and are only a first guess */
  const STRONG = new Set(['Devotional', 'Party', 'Chill', 'Focus', 'Sleep', 'Gaming', 'Peaceful', 'Meditation', 'Rainy Day', 'Festival', 'Dance', 'Jazz', 'Classical', 'Indie', 'Acoustic', 'Folk', 'Nature']);
  const moodFromGenre = g => { for (const [re, m] of GENRE) if (re.test(g || '')) return m; return ''; };
  /* features -> mood (also unit-tested in the build) */
  function moodFromFeatures(e, t, b) {
    if (e < .22 && t < 85) return 'Sleep';
    if (e >= .82 && t >= 128 && b < .5) return 'Workout';
    if (e >= .70) return t >= 118 ? (b >= .5 ? 'Party' : 'Energetic') : 'Energetic';
    if (e < .32) return b < .4 ? 'Sad' : 'Chill';
    if (t < 100) return e < .5 ? (b < .45 ? 'Romantic' : 'Chill') : 'Romantic';
    if (b >= .45) return 'Happy';
    return 'Focus';
  }
  function featuresOf(x, sr) {                    // x: mono Float32Array (≈30 s)
    const hop = 512, nb = Math.floor(x.length / hop); if (nb < 60) return null;
    const env = new Float32Array(nb); let zc = 0, sum = 0;
    for (let b = 0; b < nb; b++) {
      let s = 0, z = 0; const o = b * hop;
      for (let i = 0; i < hop; i++) { const v = x[o + i]; s += v * v; if (i && (v >= 0) !== (x[o + i - 1] >= 0)) z++; }
      env[b] = Math.sqrt(s / hop); zc += z / hop; sum += env[b];
    }
    const mean = sum / nb, db = 20 * Math.log10(mean + 1e-6);
    const energy = clamp((db + 38) / 24, 0, 1), bright = clamp(zc / nb / .18, 0, 1);
    const on = new Float32Array(nb); for (let i = 1; i < nb; i++) on[i] = Math.max(0, env[i] - env[i - 1]);
    const fps = sr / hop; let best = 0, bl = 0;
    for (let lag = Math.floor(fps * 60 / 180); lag <= Math.ceil(fps * 60 / 60); lag++) {
      let r = 0; for (let i = 0; i + lag < nb; i++) r += on[i] * on[i + lag];
      r /= (nb - lag); if (r > best) { best = r; bl = lag; }
    }
    let tempo = bl ? 60 * fps / bl : 100; while (tempo < 75) tempo *= 2; while (tempo > 165) tempo /= 2;
    return { energy, bright, tempo: Math.round(tempo) };
  }

  /* ---------------- IndexedDB ---------------- */
  let dbp;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('vnmusic', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('songs', { keyPath: 'id' }); r.result.createObjectStore('kv'); };
    r.onsuccess = () => res(r.result); r.onerror = () => { dbp = null; rej(r.error); };
  }));
  const tx = (st, mode, fn) => db().then(d => new Promise((res, rej) => {
    const t = d.transaction(st, mode); let out; try { out = fn(t.objectStore(st)); } catch (e) { rej(e); return; }
    t.oncomplete = () => res(out && out.result); t.onerror = t.onabort = () => rej(t.error);
  }));
  const kvGet = k => tx('kv', 'readonly', s => s.get(k)).catch(() => null);
  const kvPut = (k, v) => tx('kv', 'readwrite', s => s.put(v, k)).catch(() => null);
  const kvDel = k => tx('kv', 'readwrite', s => s.delete(k)).catch(() => null);
  const putSongs = a => tx('songs', 'readwrite', s => { a.forEach(r => s.put(r)); return { result: 1 }; });
  const delSongs = ids => tx('songs', 'readwrite', s => { ids.forEach(i => s.delete(i)); return { result: 1 }; });

  /* ---------------- library ---------------- */
  let LIB = [], libReady = null;
  const byId = new Map();
  const reindex = () => { byId.clear(); LIB.forEach(r => byId.set(r.id, r)); };
  const loadLib = () => libReady || (libReady = tx('songs', 'readonly', s => s.getAll()).then(a => { LIB = (a || []).sort((x, y) => (x.title || x.name).localeCompare(y.title || y.name)); reindex(); return cleanDupes().catch(() => 0).then(() => LIB); }).catch(() => { LIB = []; return LIB; }));
  const AUD = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|weba)$/i;
  const caps = { folder: typeof window.showDirectoryPicker === 'function' };

  async function readTags(file) {
    const o = {};
    try {
      const buf = new Uint8Array(await file.slice(0, 262144).arrayBuffer());
      if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
        const ver = buf[3], end = Math.min(buf.length, 10 + (((buf[6] & 127) << 21) | ((buf[7] & 127) << 14) | ((buf[8] & 127) << 7) | (buf[9] & 127)));
        const dec = a => { const enc = a[0], b = a.subarray(1); try { return new TextDecoder(enc === 1 ? 'utf-16' : enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : 'iso-8859-1').decode(b).replace(/\0/g, '').trim(); } catch (_) { return ''; } };
        let p = 10;
        while (p + 10 < end) {
          const id = String.fromCharCode(buf[p], buf[p + 1], buf[p + 2], buf[p + 3]);
          const fs = ver === 4 ? ((buf[p + 4] & 127) << 21) | ((buf[p + 5] & 127) << 14) | ((buf[p + 6] & 127) << 7) | (buf[p + 7] & 127) : ((buf[p + 4] << 24) | (buf[p + 5] << 16) | (buf[p + 6] << 8) | buf[p + 7]) >>> 0;
          if (!fs || !/^[A-Z0-9]{4}$/.test(id) || p + 10 + fs > buf.length) break;
          const body = buf.subarray(p + 10, p + 10 + fs);
          if (id === 'TIT2') o.title = dec(body);
          else if (id === 'TPE1') o.artist = dec(body);
          else if (id === 'TALB') o.album = dec(body);
          else if (id === 'TCON') o.genre = dec(body);
          else if (id === 'TXXX') {
            /* ID3 user text can explicitly carry a Movie/Film/Soundtrack name. */
            try {
              const enc = body[0], payload = body.subarray(1);
              const codec = enc === 1 ? 'utf-16' : enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : 'iso-8859-1';
              const parts = new TextDecoder(codec).decode(payload).split('\0').map(v => v.trim()).filter(Boolean);
              if (parts.length > 1 && /^(movie|film|soundtrack|movie name|film name)$/i.test(parts[0])) o.movie = parts.slice(1).join(' ').trim();
            } catch (_) {}
          }
          p += 10 + fs;
        }
      }
    } catch (_) {}
    return o;
  }
  async function coverOf(file) {                       // embedded picture (ID3v2 APIC) -> object URL, or ''
    try {
      const buf = new Uint8Array(await file.slice(0, 1500000).arrayBuffer());
      if (!(buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33)) return '';
      const ver = buf[3], end = Math.min(buf.length, 10 + (((buf[6] & 127) << 21) | ((buf[7] & 127) << 14) | ((buf[8] & 127) << 7) | (buf[9] & 127)));
      let p = 10;
      while (p + 10 < end) {
        const id = String.fromCharCode(buf[p], buf[p + 1], buf[p + 2], buf[p + 3]);
        const fs = ver === 4 ? ((buf[p + 4] & 127) << 21) | ((buf[p + 5] & 127) << 14) | ((buf[p + 6] & 127) << 7) | (buf[p + 7] & 127) : ((buf[p + 4] << 24) | (buf[p + 5] << 16) | (buf[p + 6] << 8) | buf[p + 7]) >>> 0;
        if (!fs || !/^[A-Z0-9]{4}$/.test(id)) break;
        if (id === 'APIC') {
          const b = buf.subarray(p + 10, p + 10 + fs); const enc = b[0]; let i = 1; while (i < b.length && b[i]) i++; const mime = String.fromCharCode(...b.subarray(1, i)); i += 2;
          if (enc === 1 || enc === 2) { while (i + 1 < b.length && (b[i] || b[i + 1])) i += 2; i += 2; } else { while (i < b.length && b[i]) i++; i++; }
          return URL.createObjectURL(new Blob([b.subarray(i)], { type: /png/i.test(mime) ? 'image/png' : 'image/jpeg' }));
        }
        p += 10 + fs;
      }
    } catch (_) {}
    return '';
  }
  const nameParts = name => {
    const base = name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/^\d{1,3}[\s.\-)]+/, '').trim();
    const m = base.split(/\s+-\s+/); return m.length > 1 ? { artist: m[0].trim(), title: m.slice(1).join(' - ').trim() } : { title: base, artist: '' };
  };
  /* v34: no duplicate songs. Two songs are the same when they have the same title + artist, or the same file name (ignoring " (1)", "copy", punctuation) and size. */
  const dnorm = s => tidy(s).toLowerCase().replace(/\s*(?:\(\d{1,2}\)|\[\d{1,2}\]|[\s_-]+copy(?:\s*\d{0,2})?)\s*$/i, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  function dupKeys(r) {
    const nm = r.name || '', t = dnorm(r.title || nameParts(nm).title), a = dnorm(r.artist), ks = [];
    if (t && a) ks.push('t:' + t + '|' + a);
    ks.push('f:' + dnorm(nm.replace(/\.[^.]+$/, '')) + '|' + (r.size || 0));
    if (t && r.size) ks.push('s:' + t + '|' + r.size);                // same title and byte size = same file, even if one name lacks the artist
    return ks;
  }
  const rank = r => (r.moodSrc === 'user' ? 3 : r.moodSrc === 'ai' ? 2 : r.mood ? 1 : 0);
  /* splits `list` into { keep, dupes } against a Set of keys already taken (the set is updated) */
  function uniqueOnly(list, taken) {
    const keep = [], dupes = [];
    for (const r of list) { const ks = dupKeys(r); if (ks.some(k => taken.has(k))) dupes.push(r); else { ks.forEach(k => taken.add(k)); keep.push(r); } }
    return { keep, dupes };
  }
  /* removes duplicates that are already in the library (keeps the copy you sorted / the AI sorted) */
  async function cleanDupes() {
    const order = LIB.slice().sort((x, y) => rank(y) - rank(x)), { dupes } = uniqueOnly(order, new Set());
    if (!dupes.length) return 0;
    const gone = new Set(dupes.map(r => r.id)); await delSongs([...gone]); LIB = LIB.filter(r => !gone.has(r.id)); reindex(); emit('library'); return gone.size;
  }
  async function makeRec(file, extra) {
    const tags = await readTags(file), np = nameParts(file.name);
    const rec = Object.assign({ id: hid((extra.path || file.name) + '|' + file.size + '|' + file.lastModified), name: file.name, size: file.size, mtime: file.lastModified, title: tags.title || np.title, artist: tags.artist || np.artist, album: tags.album || '', movie: tags.movie || '', genre: tags.genre || '' }, extra);
    const kw = moodFromText(rec.title + ' ' + rec.artist + ' ' + rec.name), m = kw || moodFromGenre(rec.genre);
    if (m) { rec.mood = m; rec.moodSrc = kw && STRONG.has(kw) ? 'tag' : 'kw'; }   // instant first guess; AI / audio refine it
    return rec;
  }
  async function walk(dir, path, depth, out) {
    /* Read one directory at a time, then traverse its subfolders with bounded concurrency.
       This shortens folder refreshes on desktops without opening an unbounded number of handles. */
    const dirs = [];
    for await (const [name, h] of dir.entries()) {
      if (h.kind === 'file' && AUD.test(name)) out.push({ h, path: path + name });
      else if (h.kind === 'directory' && depth < 5 && !name.startsWith('.')) dirs.push({ h, path: path + name + '/' });
    }
    await pmap(dirs, 6, d => walk(d.h, d.path, depth + 1, out));
  }
  let busy = false;
  async function refreshFolder() {                      // REAL rescan: new files appear, deleted files disappear
    if (busy) return { busy: true }; busy = true;
    try {
      await loadLib(); const root = await kvGet('dir');
      if (!root) return { err: 'nofolder' };
      let p = await root.queryPermission({ mode: 'read' }); if (p !== 'granted') p = await root.requestPermission({ mode: 'read' });
      if (p !== 'granted') return { err: 'perm' };
      const found = []; await walk(root, '', 0, found);
      const have = new Map(LIB.filter(r => r.fh).map(r => [r.path, r])), seen = new Set(), drop = [], fresh = [];
      const files = await pmap(found, 20, async f => ({ f, file: await f.h.getFile() }));
      for (const x of files) {
        if (!x) continue; const { f, file } = x;
        seen.add(f.path); const ex = have.get(f.path);
        if (ex && ex.size === file.size && ex.mtime === file.lastModified) { ex.fh = f.h; continue; }
        if (ex) drop.push(ex.id);
        fresh.push({ f, file });
      }
      const made = (await pmap(fresh, 12, ({ f, file }) => makeRec(file, { path: f.path, fh: f.h }))).filter(Boolean);
      const failed = new Set(found.filter((f, i) => !files[i]).map(f => f.path));
      for (const r of have.values()) if (!seen.has(r.path) && !failed.has(r.path)) drop.push(r.id);
      const dropSet0 = new Set(drop), taken = new Set(); LIB.filter(r => !dropSet0.has(r.id)).forEach(r => dupKeys(r).forEach(k => taken.add(k)));
      const { keep: add, dupes } = uniqueOnly(made, taken);                   // v34: skip files that are already in the library
      if (drop.length) await delSongs(drop);
      if (add.length) await putSongs(add);
      const dropSet = new Set(drop); LIB = LIB.filter(r => !dropSet.has(r.id)).concat(add); const cleaned = await cleanDupes(); sortLib(); reindex();
      emit('library'); classifyAll();
      return { added: add.length, removed: drop.length, dupes: dupes.length + cleaned, total: LIB.length };
    } catch (e) { return { err: e && e.name === 'AbortError' ? 'abort' : 'fail' }; } finally { busy = false; }
  }
  const sortLib = () => LIB.sort((x, y) => (x.title || x.name).localeCompare(y.title || y.name));
  async function pickFolder() {
    try { const h = await window.showDirectoryPicker({ mode: 'read' }); await kvPut('dir', h); } catch (e) { return { err: e && e.name === 'AbortError' ? 'abort' : 'fail' }; }
    return refreshFolder();
  }
  async function addFiles(files) {
    await loadLib(); const taken = new Set(); let dupes = 0; LIB.forEach(r => dupKeys(r).forEach(k => taken.add(k)));
    const supported = Array.from(files || []).filter(f => AUD.test(f.name) || /^audio\//.test(f.type));
    /* Metadata reads are independent; bounded parallelism avoids waiting for every file in series. */
    const seenIds = new Set();
    const results = await pmap(supported, 12, async f => {
      const id = hid(f.name + '|' + f.size + '|' + f.lastModified);
      if (byId.has(id) || seenIds.has(id)) { dupes++; return null; }
      seenIds.add(id);
      return makeRec(f, { path: f.name, blob: f });
    });
    const made = results.filter(Boolean);
    const { keep: add, dupes: d2 } = uniqueOnly(made, taken); dupes += d2.length;
    if (add.length) { await putSongs(add); LIB = LIB.concat(add); sortLib(); reindex(); emit('library'); classifyAll(); }
    return { added: add.length, dupes, total: LIB.length };
  }
  async function removeSong(id) { await delSongs([id]); LIB = LIB.filter(r => r.id !== id); reindex(); emit('library'); }
  async function clearLib() { await delSongs(LIB.map(r => r.id)); await kvDel('dir'); LIB = []; reindex(); emit('library'); }
  async function fileOf(rec) {
    if (rec.blob) return rec.blob;
    if (rec.fh) { try { return await rec.fh.getFile(); } catch (_) { try { const p = await rec.fh.requestPermission({ mode: 'read' }); if (p === 'granted') return await rec.fh.getFile(); } catch (_) {} } }
    throw new Error('nofile');
  }

  /* ---------------- mood sorting ----------------
     1. instant first guess from title words / genre tag (makeRec)
     2. AI (Gemini through the vnstudy-ai function): ~50 songs per request, text only (titles, artists, albums)
     3. on-device audio analysis (tempo / loudness / brightness) for anything the AI could not label
     Priority of a stored mood:  you (moodSrc 'user')  >  AI ('ai')  >  specific title words ('tag')  >  audio ('audio')  >  weak guess ('kw') */
  let cls = { run: false, stop: false, done: 0, total: 0, mode: '', ai: 0, err: '', last: '' };
  const AI_OK = 'vn_music_ai_ok', AI_BATCH = 30;      // v34: 30 per request (50 + a thinking model was timing out)
  const aiOn = () => ls.get(AI_OK) === 'yes';
  async function aiConsent(ask) {
    if (aiOn()) return true; if (!ask) return false;
    let ok = false;
    try { ok = await vnConfirm('Only song titles, artists, albums and genres (plain text — no audio, no files) are sent to the AI service through your Supabase function. You can switch this off again at any time.', { title: 'Sort your songs by mood with AI?', confirmText: 'Sort with AI' }); } catch (_) {}
    if (ok) ls.set(AI_OK, 'yes'); return ok;
  }
  const aiRevoke = () => { ls.set(AI_OK, 'no'); try { localStorage.removeItem('vn_music_aic'); AIC = null; } catch (_) {} emit('classify', cls); };
  const needsAi = r => r.moodSrc !== 'user' && r.moodSrc !== 'ai';
  const needsAudio = r => r.moodSrc !== 'user' && r.moodSrc !== 'ai' && r.energy == null && !r.moodTried;
  const pending = () => LIB.filter(aiOn() ? needsAi : needsAudio).length;
  const MOOD_BY = new Map(MOODS.map(m => [m.toLowerCase(), m]));
  const cell = (s, n) => String(s || '').replace(/[|\r\n]+/g, ' ').trim().slice(0, n);
  /* v34: file names carry junk that hides the song from the model ("(Official Video)", "320kbps", "- PagalWorld.com"); strip it before asking */
  const JUNK = /[\[(][^\])]*(official|video|audio|lyric|lyrics|hd|4k|hq|full song|remaster|visualizer|mv|kbps|free download|out now)[^\])]*[\])]|\b\d{2,3}\s?kbps\b|\bwww\.\S+|\b\S+\.(com|net|in|pk|co)\b|\bofficial (music )?(video|audio)\b/gi;
  const tidy = s => String(s || '').replace(JUNK, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s\-–_.]+|[\s\-–_.]+$/g, '');
  const lenOf = r => r.dur ? Math.floor(r.dur / 60) + ':' + String(r.dur % 60).padStart(2, '0') : '';
  function aiPrompt(batch, strict) {
    const rows = batch.map((r, i) => [i, cell(tidy(r.title || nameParts(r.name).title), 80), cell(tidy(r.artist), 50), cell(r.album, 40), cell(r.genre, 20), r.tempo || '', r.energy != null ? r.energy : '', lenOf(r)].join('|')).join('\n');
    return 'You are a music expert labelling songs by MOOD for a music player.\n' +
      'Allowed moods (use these exact words): ' + MOODS.join(', ') + '.\n' +
      'Meaning: Chill = relaxed, lo-fi, soft, slow background; Happy = cheerful, feel-good, upbeat pop; Energetic = intense, powerful, rock/rap/EDM drops, motivational; Party = dance, club, DJ, remix, item songs, wedding dance; Sad = loss, melancholy, lonely, slow emotional; Heartbreak = breakup, betrayal, bitter love; Romantic = love songs, tender, duets; Focus = instrumental, classical, study, deep work; Devotional = bhajan, aarti, religious, spiritual, gospel; Workout = gym, running, high-tempo drive; Sleep = lullaby, very soft and slow, bedtime; Nostalgic = old classics, retro, golden-era; Road Trip = travel, journey, sing-along drive; Morning = fresh, bright, sunrise, easy start; Peaceful = calm, nature, meditation, gentle; Gaming = chiptune, phonk, nightcore, intense gaming.\n' +
      'How to decide: 1) if you recognise the song, use how it actually sounds and feels (lyrics theme, film/album, language, usual tempo); 2) otherwise use the artist\'s usual style, then genre, bpm (beats per minute) and energy (0 calm to 1 intense) when given. The mood is the FEELING of the whole song, not one word in its title (a song called "Love Me Not" can be Heartbreak). Spread your answers: a normal library uses many different moods, so never answer Chill or Happy just because you are unsure; choose the closest specific mood. Songs may be in any language (Hindi, Punjabi, Tamil, Telugu, English, Arabic, Korean...).\n' +
      (strict ? 'IMPORTANT: your previous answer used almost the same mood for every song. Think about each song separately and use a variety of moods where they truly differ.\n' : '') +
      'Songs, one per line as index|title|artist|album|genre|bpm|energy|length:\n' + rows + '\n' +
      'Reply with ONLY a JSON array like [{"i":0,"m":"Sad"},{"i":1,"m":"Party"}] containing every index from 0 to ' + (batch.length - 1) + ' exactly once.';
  }
  /* v33: the model sometimes answers with a synonym ("Upbeat"), a longer label ("Road trip vibes"), 1-based numbers, an object wrapper,
     or a reply cut off by the token limit. Accept all of those instead of throwing the whole batch away. */
  const MOOD_ALIAS = { upbeat: 'Happy', cheerful: 'Happy', joyful: 'Happy', fun: 'Happy', energy: 'Energetic', intense: 'Energetic', powerful: 'Energetic', dance: 'Party', club: 'Party', melancholy: 'Sad', melancholic: 'Sad', sorrow: 'Sad', love: 'Romantic', calm: 'Peaceful', relaxing: 'Chill', relaxed: 'Chill', lofi: 'Chill', 'lo-fi': 'Chill', study: 'Focus', instrumental: 'Focus', spiritual: 'Devotional', religious: 'Devotional', bhajan: 'Devotional', gym: 'Workout', running: 'Workout', lullaby: 'Sleep', bedtime: 'Sleep', retro: 'Nostalgic', throwback: 'Nostalgic', roadtrip: 'Road Trip', travel: 'Road Trip', 'road-trip': 'Road Trip', breakup: 'Heartbreak', 'heart break': 'Heartbreak', gamer: 'Gaming', game: 'Gaming' };
  function moodOf(v) {
    const t = String(v || '').trim().toLowerCase().replace(/[^a-z\- ]/g, '').trim(); if (!t) return null;
    if (MOOD_BY.has(t)) return MOOD_BY.get(t); if (MOOD_ALIAS[t]) return MOOD_ALIAS[t];
    for (const [k, m] of MOOD_BY) if (t.startsWith(k)) return m;
    for (const [k, m] of MOOD_BY) if (t.includes(k)) return m;
    for (const k in MOOD_ALIAS) if (t.includes(k)) return MOOD_ALIAS[k];
    return null;
  }
  function parseAi(text, n) {
    const t = String(text || '').replace(/```(?:json)?/gi, ''); let pairs = [];
    const fromObj = x => { if (!x || typeof x !== 'object') return; const i = x.i ?? x.index ?? x.id ?? x.n, m = x.m ?? x.mood ?? x.label; if (i != null && m != null && /^\d+$/.test(String(i).trim())) pairs.push([+i, m]); };
    const a = t.indexOf('['), b = t.lastIndexOf(']'); let parsed = null;
    if (a >= 0 && b > a) { try { parsed = JSON.parse(t.slice(a, b + 1)); } catch (_) {} }
    if (!parsed) { const c = t.indexOf('{'), d = t.lastIndexOf('}'); if (c >= 0 && d > c) { try { parsed = JSON.parse(t.slice(c, d + 1)); } catch (_) {} } }
    if (Array.isArray(parsed)) parsed.forEach(fromObj);
    else if (parsed && typeof parsed === 'object') { const arr = Object.values(parsed).find(Array.isArray); if (arr) arr.forEach(fromObj); else Object.keys(parsed).forEach(k => { if (/^\d+$/.test(k)) pairs.push([+k, parsed[k]]); }); }
    if (!pairs.length) {                                  // cut-off or slightly malformed reply: pull out every complete {"i":N,"m":"X"} that is there
      const re = /\{\s*"?(?:i|index|id)"?\s*:\s*"?(\d+)"?\s*,\s*"?(?:m|mood|label)"?\s*:\s*"([^"]+)"/gi; let k; while ((k = re.exec(t))) pairs.push([+k[1], k[2]]);
    }
    if (!pairs.length) return null;
    const mx = Math.max(...pairs.map(p => p[0])), mn = Math.min(...pairs.map(p => p[0])), shift = (mx === n && mn >= 1) ? 1 : 0;   // numbered from 1 instead of 0
    const out = new Map();
    for (const [i0, v] of pairs) { const i = i0 - shift, m = moodOf(v); if (Number.isInteger(i) && i >= 0 && i < n && m && !out.has(i)) out.set(i, m); }
    return out;
  }
  async function aiCall(prompt) {                       // -> { text } | { code }
    const base = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '', key = typeof SUPABASE_ANON_KEY !== 'undefined' ? SUPABASE_ANON_KEY : '';
    const who = (typeof currentProfile !== 'undefined' && currentProfile && currentProfile.id) || 'anon';
    for (let at = 0; at < 3; at++) {
      if (navigator.onLine === false) return { code: 'OFFLINE' };
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 50000);
      try {
        const r = await fetch(base + '/functions/v1/vnstudy-ai', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + key }, body: JSON.stringify({ prompt, uid: who, json: true, temperature: 0.1, labels: MOODS }) });
        clearTimeout(to);
        if (!r.ok) { cls.last = 'HTTP' + r.status; if (at < 2) { await nap(800 * (at + 1)); continue; } return { code: 'HTTP' + r.status }; }
        const j = await r.json();
        if (j && j.ok && j.text) return { text: j.text };
        const c = (j && j.code) || 'AI_REQUEST_FAILED'; cls.last = c;
        if (c === 'AI_NOT_CONFIGURED' || c === 'AI_DAILY_LIMIT' || c === 'INVALID_PROMPT') return { code: c };
        if (c === 'AI_RATE_LIMITED') return { code: c };            // v35: the server already tried every model + key; the sorter cools down and re-queues the batch instead of sleeping here
        await nap(700 * (at + 1));
      } catch (_) { clearTimeout(to); cls.last = 'NETWORK'; await nap(700 * (at + 1)); }
    }
    return { code: 'AI_REQUEST_FAILED' };
  }
  const FATAL = /^(AI_NOT_CONFIGURED|AI_DAILY_LIMIT|OFFLINE)$/;
  /* v38: moods the AI already gave are remembered per title+artist on this phone, so re-sorting / re-importing / duplicates never ask again */
  const AIC_K = 'vn_music_aic'; let AIC = null;
  const aicMap = () => AIC || (AIC = (() => { const o = jget(AIC_K, {}); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; })());
  const aicKey = r => (tidy(r.title || nameParts(r.name).title) + '|' + tidy(r.artist)).toLowerCase().slice(0, 90);
  const aicSave = () => { const o = aicMap(), ks = Object.keys(o); if (ks.length > 4000) ks.slice(0, ks.length - 3500).forEach(k => delete o[k]); jset(AIC_K, o); };
  /* v34: one batch -> labels. Retries a reply that is "all one mood" (a common lazy answer) once with a stricter prompt. */
  async function labelBatch(batch, done) {
    let res = await aiCall(aiPrompt(batch, false)), map = res.text ? parseAi(res.text, batch.length) : null;
    if (map && batch.length >= 12 && map.size >= 12) {
      const cnt = {}; map.forEach(m => { cnt[m] = (cnt[m] || 0) + 1; }); const top = Math.max(...Object.values(cnt));
      if (top / map.size > .75) { const r2 = await aiCall(aiPrompt(batch, true)), m2 = r2.text ? parseAi(r2.text, batch.length) : null; if (m2 && m2.size >= map.size * .8) { map = m2; res = r2; } }
    }
    if (!map || !map.size) return { fatal: res.code && FATAL.test(res.code) ? res.code : '', ok: false, rate: res.code === 'AI_RATE_LIMITED' };
    const upd = [];
    batch.forEach((r, i) => { const m = map.get(i); if (m && r.moodSrc !== 'user') { r.mood = m; r.moodSrc = 'ai'; upd.push(r); done.add(r); } });
    if (upd.length) { upd.forEach(r => { aicMap()[aicKey(r)] = r.mood; }); aicSave(); await putSongs(upd); }
    cls.ai += upd.length; cls.done = done.size; cls.wait = false; emit('classify', cls);
    return { fatal: '', ok: true };
  }
  async function aiSort(todo) {                         // -> { left: records the AI did not label, fatal: reason }
    /* same title+artist (duplicates, remasters) are asked once */
    const keyOf = r => (tidy(r.title || nameParts(r.name).title) + '|' + tidy(r.artist)).toLowerCase();
    const cachedRecs = [];
    todo = todo.filter(r => { const m = r.moodSrc !== 'user' && aicMap()[aicKey(r)]; if (m && moodOf(m)) { r.mood = moodOf(m); r.moodSrc = 'ai'; cachedRecs.push(r); return false; } return true; });
    if (cachedRecs.length) { await putSongs(cachedRecs); cls.ai += cachedRecs.length; cls.done = cachedRecs.length; emit('classify', cls); }
    const seen = new Map(), uniq = []; todo.forEach(r => { const k = keyOf(r); if (!seen.has(k)) { seen.set(k, []); uniq.push(r); } seen.get(k).push(r); });
    const pass = async (list, size, workers, done) => {
      const queue = []; for (let i = 0; i < list.length; i += size) queue.push({ b: list.slice(i, i + size), n: 0 });
      let fatal = '', cool = 0;
      /* v35: a batch that failed (busy / bad reply) goes back in the queue (up to 3 more tries) after a short cool-down, so sorting no longer stops in the middle */
      const worker = async () => {
        while (!cls.stop && !fatal) {
          const it = queue.shift(); if (!it) return;
          if (cool > Date.now()) { cls.wait = true; emit('classify', cls); await nap(cool - Date.now()); cls.wait = false; if (cls.stop) return; }
          const r = await labelBatch(it.b, done);
          if (r.fatal) fatal = r.fatal;
          else if (!r.ok && it.n < 3) { it.n++; if (r.rate) cool = Date.now() + 10000 * it.n; else await nap(500); queue.push(it); }
        }
      };
      await Promise.all(Array.from({ length: workers }, worker)); return fatal;
    };
    const done = new Set(cachedRecs);
    let fatal = await pass(uniq, AI_BATCH, 3, done);                         // v38: three at a time (the server now falls back across models, so it copes)
    let miss = uniq.filter(r => !done.has(r));
    if (miss.length && !fatal && !cls.stop) fatal = await pass(miss, 12, 2, done);   // missed songs: one more try in small batches
    /* copy each answer to its duplicates */
    const upd = [];
    for (const r of uniq) if (done.has(r)) for (const d of seen.get(keyOf(r))) if (d !== r && d.moodSrc !== 'user') { d.mood = r.mood; d.moodSrc = 'ai'; done.add(d); upd.push(d); cls.ai++; }
    if (upd.length) await putSongs(upd);
    cls.done = done.size; emit('classify', cls);
    if (!fatal && !done.size && cls.last) fatal = cls.last;
    return { left: todo.filter(r => !done.has(r)), fatal };
  }
  /* quick health check of the AI function: tells the user WHY sorting fell back */
  async function aiCheck() {
    const base = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '', key = typeof SUPABASE_ANON_KEY !== 'undefined' ? SUPABASE_ANON_KEY : '';
    try { const r = await fetch(base + '/functions/v1/vnstudy-ai', { headers: { apikey: key, Authorization: 'Bearer ' + key } }); if (!r.ok) return { ok: false, why: 'HTTP' + r.status }; const j = await r.json(); return j && j.ok ? { ok: !!j.keys, why: j.keys ? '' : 'AI_NOT_CONFIGURED', model: j.model } : { ok: false, why: 'BAD_REPLY' }; }
    catch (_) { return { ok: false, why: navigator.onLine === false ? 'OFFLINE' : 'NETWORK' }; }
  }
  const whyText = c => c === 'AI_NOT_CONFIGURED' ? 'AI sorting isn’t available right now. Sorted on this phone instead.'
    : c === 'AI_DAILY_LIMIT' ? 'Today’s AI limit is used up. The rest was sorted on this phone.'
    : c === 'OFFLINE' ? 'You’re offline. Sorted on this phone instead.'
    : c === 'HTTP404' || c === 'HTTP401' || c === 'HTTP403' ? 'Couldn’t reach AI sorting. Sorted on this phone instead.'
    : c === 'AI_RATE_LIMITED' ? 'The AI is busy. Sorted on this phone instead. Try again in a minute.'
    : c === 'INVALID_PROMPT' ? 'AI sorting couldn’t read that request. Sorted on this phone instead.'
    : 'AI sorting is unavailable right now (' + c + ') — used on-device sorting.';
  async function analyse(rec) {
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!AC) return null;
    const file = await fileOf(rec); let bytes;
    if (/\.mp3$/i.test(rec.name) && file.size > 3e6) bytes = await file.slice(Math.floor(file.size * .3), Math.floor(file.size * .3) + 1.4e6).arrayBuffer();   // mp3 frames resync, so a middle slice decodes fast
    else if (file.size <= 8e6) bytes = await file.arrayBuffer();
    else return null;                                    // too big to decode safely on a phone: AI / title words cover it
    const sr = 22050, ctx = new AC(1, sr, sr);
    const buf = await new Promise((res, rej) => { const p = ctx.decodeAudioData(bytes, res, rej); p && p.then && p.then(res, rej); });
    const ch = buf.getChannelData(0), r = buf.sampleRate, len = Math.min(ch.length, r * 30), from = ch.length > r * 40 ? Math.floor(ch.length * .15) : 0;
    const f = featuresOf(ch.subarray(from, from + len), r); if (!f) return null;
    return Object.assign(f, { dur: buf.duration });
  }
  async function classifyOne(rec) {
    const f = await analyse(rec).catch(() => null); if (!f) { rec.moodTried = 1; return false; }
    rec.energy = +f.energy.toFixed(2); rec.tempo = f.tempo; rec.dur = Math.round(f.dur);
    if (rec.moodSrc !== 'user' && rec.moodSrc !== 'ai' && rec.moodSrc !== 'tag') { rec.mood = moodFromFeatures(f.energy, f.tempo, f.bright); rec.moodSrc = 'audio'; }
    return true;
  }
  /* force = redo everything (except moods you set yourself); manual = the user pressed a button (may ask for AI consent, shows messages) */
  async function classifyAll(force, manual) {
    if (cls.run) return; await loadLib();
    const useAi = (await aiConsent(!!manual)) && navigator.onLine !== false;
    const todo = LIB.filter(r => r.moodSrc !== 'user' && (force || (useAi ? needsAi(r) : needsAudio(r))));
    if (!todo.length) { if (manual) toast('Everything is already sorted.'); return; }
    cls = { run: true, stop: false, done: 0, total: todo.length, mode: useAi ? 'ai' : 'device', ai: 0, err: '', last: '' }; emit('classify', cls);
    try {
      let rest = todo;
      if (useAi) { const r = await aiSort(todo); rest = r.left; cls.err = r.fatal; }
      const aud = useAi ? rest.filter(needsAudio) : (force ? rest.map(r => { delete r.moodTried; return r; }) : rest);
      if (useAi && rest.length) cls.mode = 'device';
      cls.done = todo.length - aud.length; emit('classify', cls);
      let n = 0;
      await pmap(aud, (window.VN34 && VN34.lite()) ? 1 : 2, async r => {
        if (cls.stop) return; await classifyOne(r); await putSongs([r]);
        cls.done++; if (++n % 3 === 0) emit('classify', cls); if (document.hidden) await nap(60); else if (window.VN34 && VN34.lite()) await nap(40);
      });
      if (manual && cls.err) toast(whyText(cls.err), 'warning');
      else if (manual && !cls.stop) toast(cls.ai ? 'Sorted ' + cls.ai + ' song' + (cls.ai > 1 ? 's' : '') + ' with AI' + (todo.length > cls.ai ? ' — ' + (todo.length - cls.ai) + ' used on-device sorting' : '') : 'Songs sorted');
    } finally {
      cls.run = false; cls.wait = false; emit('classify', cls); emit('library');
      incomplete = !!(aiOn() && !cls.stop && !cls.err && pending() > 0);   // v35: something is left (busy / offline moment) -> carry on by itself
      if (manual) resumes = 0;
      if (incomplete) resumeSoon(45000);
    }
  }
  let incomplete = false, resumes = 0, resumeT = 0;
  function resumeSoon(ms) {
    clearTimeout(resumeT); if (resumes >= 4) return;
    resumeT = setTimeout(() => { if (cls.run || !incomplete || !aiOn()) return; if (document.hidden || navigator.onLine === false) return; resumes++; classifyAll(false, false); }, ms);
  }
  window.addEventListener('online', () => { if (incomplete) resumeSoon(1500); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && incomplete && !cls.run) resumeSoon(1500); });
  const stopClassify = () => { cls.stop = true; };
  async function setMood(tr, mood) {
    tr.mood = mood;
    if (tr.k === 'l' && byId.get(tr.id)) { const r = byId.get(tr.id); r.mood = mood; r.moodSrc = 'user'; await putSongs([r]); emit('library'); }
    else if (tr.k === 'y') { const m = jget('vn_music_ym', {}); m[tr.id] = mood; const ks = Object.keys(m); if (ks.length > 200) delete m[ks[0]]; jset('vn_music_ym', m); }
    emit('track');
  }

  /* ---------------- tracks, titles ---------------- */
  const trackOfRec = r => ({ k: 'l', id: r.id, title: r.title || r.name, artist: r.artist || '', album: r.album || '', movie: r.movie || '', mood: r.mood || '', energy: r.energy, dur: r.dur });
  const titles = new Map(Object.entries(jget('vn_music_titles', {})));
  const saveTitles = (() => { let t; return () => { clearTimeout(t); t = setTimeout(() => { const o = Object.fromEntries([...titles].slice(-300)); jset('vn_music_titles', o); }, 1500); }; })();
  const ytTrack = (id, title, artist) => {
    const ym = jget('vn_music_ym', {});
    const tt = title || (titles.get(id) || {}).t || '';
    return { k: 'y', id, title: tt, artist: artist || (titles.get(id) || {}).a || '', mood: ym[id] || moodFromText(tt) || '' };
  };
  let hydrating = false, hydratePending = [];
  async function hydrate(list) {                       // titles for pasted links, via YouTube oEmbed (free, no API key, no quota)
    if (!Array.isArray(list) || !list.length) return;
    if (hydrating) { const have = new Set(hydratePending.map(x => x.id)); list.forEach(x => { if (x && !have.has(x.id)) { have.add(x.id); hydratePending.push(x); } }); return; }
    hydrating = true;
    try {
      const need = [];
      for (const t of list) {
        if (t.k !== 'y' || t.title) continue;
        const c = titles.get(t.id); if (c) { t.title = c.t; t.artist = c.a; t.mood = t.mood || moodFromText(c.t); continue; }
        need.push(t);
      }
      let ni = 0, got = 0;                                  // v38: three title lookups at a time instead of one after another with pauses
      const hw = async () => { while (ni < need.length) { const t = need[ni++];
        try {
          const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + t.id));
          if (r.ok) { const j = await r.json(); t.title = j.title || ''; t.artist = j.author_name || ''; t.mood = t.mood || moodFromText(t.title); titles.set(t.id, { t: t.title, a: t.artist }); got++; if (got % 4 === 0) { saveTitles(); emit('meta'); } }
        } catch (_) {} } };
      await Promise.all(LOW_MEMORY ? [hw(), hw()] : [hw(), hw(), hw()]); if (got) { saveTitles(); emit('meta'); }
    } finally { hydrating = false; const pending = hydratePending.splice(0, LOW_MEMORY ? 8 : 16); if (pending.length) hydrate(pending); }
  }
  /* Hydrate only the current item and the next few rows. A 300-song queue must not
     trigger hundreds of oEmbed requests just because the user opened a playlist. */
  function hydrateUpcoming() {
    const windowed = E.ord.slice(E.pos, E.pos + 8).map(i => E.q[i]).filter(Boolean);
    if (windowed.length) hydrate(windowed);
  }

  /* ---------------- playlists (device-local) ---------------- */
  let PL = jget('vn_music_pl', []); if (!Array.isArray(PL)) PL = [];
  const savePL = () => { jset('vn_music_pl', PL); emit('playlists'); };
  /* v155: online songs come from YouTube Music (src 'ytm', js/vn-ytm.js) or JioSaavn (src 'saavn'); both resolve their stream through the same ladder.
     A shared / restored song that lost its src is still recognised by its yt~ id. */
  const isYtm = c => !!c && (c.src === 'ytm' || /^yt~[\w-]{11}$/.test(String(c.sid || '')));
  const isNet = c => !!c && (c.src === 'saavn' || isYtm(c));
  const prov = c => (isYtm(c) ? window.VNYTM : window.VNSaavn);
  const slim = t => t.k === 'l' ? { k: 'l', id: t.id } : t.k === 'y' ? { k: 'y', id: t.id, t: t.title, a: t.artist } : t.src === 'ytm' ? { k: 'a', s: 'ytm', id: t.id, sid: t.sid, t: t.title, a: t.artist, c: t.cover, d: t.dur, p: t.page, l: t.lang, al: t.album, y: t.year || '', au: t.auto ? 1 : 0 } : t.src === 'saavn' ? { k: 'a', s: 'saavn', id: t.id, sid: t.sid, t: t.title, a: t.artist, c: t.cover, d: t.dur, p: t.page, l: t.lang, al: t.album, y: t.year || '', au: t.auto ? 1 : 0 } : { k: 'a', u: t.url, t: t.title };
  const unslim = s => {
    if (s.k === 'l') { const r = byId.get(s.id); return r ? trackOfRec(r) : null; }
    if (s.k === 'y') return ytTrack(s.id, s.t, s.a);
    if (s.s === 'ytm' && s.sid) return { k: 'a', src: 'ytm', id: 'ym:' + String(s.sid).replace(/^yt~/, ''), sid: s.sid, url: '', title: s.t || 'Song', artist: s.a || '', album: s.al || '', cover: s.c || '', dur: s.d || 0, page: s.p || '', lang: s.l || '', year: s.y || '', auto: s.au ? 1 : 0, mood: '' };
    if (s.s === 'saavn' && s.sid) return { k: 'a', src: 'saavn', id: 'sv:' + s.sid, sid: s.sid, url: '', title: s.t || 'Song', artist: s.a || '', album: s.al || '', cover: s.c || '', dur: s.d || 0, page: s.p || '', lang: s.l || '', year: s.y || '', auto: s.au ? 1 : 0, mood: '' };   // v59: stream URLs expire, so only the id is kept and a fresh URL is fetched on play
    return { k: 'a', url: s.u, title: s.t || 'Audio link', artist: '', mood: '' };
  };
  const pl = {
    list: () => PL,
    get: id => PL.find(p => p.id === id),
    create(name) { const p = { id: uid(), name: String(name || 'New playlist').trim().slice(0, 40) || 'New playlist', items: [] }; PL.push(p); savePL(); return p; },
    rename(id, name) { const p = pl.get(id); if (p) { p.name = String(name).trim().slice(0, 40) || p.name; savePL(); } },
    remove(id) { PL = PL.filter(p => p.id !== id); savePL(); },
    add(id, tr) { const p = pl.get(id); if (!p) return false; const s = slim(tr), key = x => x.k + (x.id || x.u); if (p.items.some(x => key(x) === key(s))) return 'dup'; p.items.push(s); savePL(); return true; },
    removeAt(id, i) { const p = pl.get(id); if (p) { p.items.splice(i, 1); savePL(); } },
    tracks(id) { const p = pl.get(id); return p ? p.items.map(unslim).filter(Boolean) : []; }
  };

  /* ---------------- engine ---------------- */
  const P = Object.assign({ shuf: false, rep: 'off', rate: 1, vol: 100, bass: 0, eq: 'flat', auto: true, spatial: 'off' }, jget('vn_music_prefs', {}));
  /* v57: admin-controlled limits (set by the Admin console from app_config.music; see VNMusic.setPolicy) */
  const policy = { youtube: true, autoplay: true, max_volume: 300, allow_downloads: true, hide_explicit: false, blocklist: [], cache_epoch: 0, home: true, type_suggest: true };
  const savePrefs = () => jset('vn_music_prefs', P);
  const E = { q: [], ord: [], pos: -1, qv: 0, playing: false, buffering: false, topping: false, loaded: false, tok: 0, fails: 0, sleepAt: 0, cover: '', resumeT: 0, yt: null, ytReady: false, needTap: false, tapT: 0, swap: 0 };
  const A = new Audio(), D = new Audio(), K = new Audio();
  /* Avoid buffering whole files before the user presses play; one active source is enough on phones. */
  [A, D].forEach(a => { a.preload = 'metadata'; a.setAttribute('playsinline', ''); });
  K.preload = 'none'; K.setAttribute('playsinline', '');
  A.crossOrigin = null;
  [A, D, K].forEach(a => { try { a.referrerPolicy = 'no-referrer'; } catch (_) {} });   // v119: some CDNs refuse audio requested with a foreign Referer
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}   // v119: iOS 17+: keep playing with the screen off / silent switch on
  let ctx = null, gfx = null, objUrl = '', sleepT = 0, watch = 0;
  /* v53: background-safe song changes. The next local song is resolved ahead of time (so the switch is
     synchronous inside the 'ended' event, which phones still deliver with the screen off) and the audio
     context is nudged awake instead of awaited (an awaited resume() can hang while the page is hidden). */
  let pre = { id: '', url: '', file: null };
  const dropPre = () => { if (pre.url) { try { URL.revokeObjectURL(pre.url); } catch (_) {} } pre = { id: '', url: '', file: null }; };
  const kickCtx = () => { try { if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); } catch (_) {} };
  async function prefetchNext() {
    try {
      if (E.pos < 0 || P.rep === 'one') return;
      let p = E.pos + 1; if (p >= E.ord.length) { if (P.rep === 'all' && E.ord.length > 1) p = 0; else return; }
      const n = E.q[E.ord[p]]; if (!n || n.k !== 'l' || pre.id === n.id) return;
      const rec = byId.get(n.id); if (!rec) return;
      const f = await fileOf(rec); const still = E.q[E.ord[p]]; if (!still || still.id !== n.id) return;
      dropPre(); pre = { id: n.id, url: URL.createObjectURL(f), file: f };
    } catch (_) {}
  }
  /* v65: the next JioSaavn song is resolved early and its audio warmed ~25 s before the end, so the change has no wait */
  const N = new Audio(); N.preload = 'auto'; N.setAttribute('playsinline', ''); let preS = '', pfDone = false;
  async function prefetchSaavn(warm) {
    try {
      if (E.pos < 0 || P.rep === 'one' || !(window.VNSaavn || window.VNYTM)) return;
      let p = E.pos + 1; if (p >= E.ord.length) { if (P.rep === 'all' && E.ord.length > 1) p = 0; else return; }
      const n = E.q[E.ord[p]]; if (!isNet(n) || !prov(n)) return;
      if (!n.url) { const r = await prov(n).resolveTrack(n); if (r) { n.url = r.url; if (r.track && r.track.sid && r.track.sid !== n.sid) { n.sid = r.track.sid; } if (!n.cover && r.track.cover) n.cover = r.track.cover; if (!n.dur && r.track.dur) n.dur = r.track.dur; emit('meta'); } }
      const sd = !!(navigator.connection && navigator.connection.saveData) || !!(window.VN && VN.net && VN.net.slow());   /* v81: no next-song pre-buffer on 2G / Data Saver */
      if (warm && n.url && preS !== n.url && !sd) { preS = n.url; N.src = srcOf(n); try { N.load(); } catch (_) {} }
    } catch (_) {}
  }
  /* v94: resolve the stream links of the next 3 JioSaavn songs ahead of time. A song change with the screen off then needs no
     network lookup (an awaited lookup in a hidden page is what used to leave a gap and let the phone stop the music). */
  let aheadBusy = false;
  async function resolveAhead(cnt) {
    if (aheadBusy || E.pos < 0 || !(window.VNSaavn || window.VNYTM)) return; aheadBusy = true;
    try {
      for (let k = 1; k <= cnt; k++) {
        const p = E.pos + k; if (p >= E.ord.length) break; const n = E.q[E.ord[p]];
        if (!isNet(n) || n.url || !prov(n)) continue;
        const r = await prov(n).resolveTrack(n); if (r) { n.url = r.url; if (r.track && r.track.sid && r.track.sid !== n.sid) { n.sid = r.track.sid; } if (!n.cover && r.track.cover) n.cover = r.track.cover; if (!n.dur && r.track.dur) n.dur = r.track.dur; }
      }
    } catch (_) {} finally { aheadBusy = false; }
  }
  const cur = () => E.q[E.ord[E.pos]] || null;
  const curEl = () => { const c = cur(); return !c ? null : c.k === 'l' ? A : c.k === 'a' ? D : null; };

  function ensureGraph() {
    if (ctx) return ctx; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try {
      ctx = new AC({ latencyHint: 'playback' });
      const src = ctx.createMediaElementSource(A), bass = ctx.createBiquadFilter(), mid = ctx.createBiquadFilter(), treble = ctx.createBiquadFilter(), gain = ctx.createGain(), comp = ctx.createDynamicsCompressor(), an = ctx.createAnalyser();
      bass.type = 'lowshelf'; bass.frequency.value = 160; mid.type = 'peaking'; mid.frequency.value = 1000; mid.Q.value = 0.85; treble.type = 'highshelf'; treble.frequency.value = 6000; comp.knee.value = 18; an.fftSize = 64; an.smoothingTimeConstant = .75;
      const sp = buildSpatial(ctx); src.connect(bass); bass.connect(mid); mid.connect(treble); treble.connect(sp.in); sp.out.connect(gain); gain.connect(comp); comp.connect(an); an.connect(ctx.destination);
      gfx = { bass, mid, treble, gain, comp, an, sp, bins: new Uint8Array(an.frequencyBinCount) };
      ctx.onstatechange = () => { if ((E.playing || E.swap) && ctx.state !== 'running') ctx.resume().catch(() => {}); };
    } catch (_) { ctx = null; gfx = null; }
    applyFx(); applySpatial(); return ctx;
  }

  /* ---------- v163: spatial audio ----------
     Everything runs in the Web Audio graph on this device (no server DSP): a mid/side widener, two HRTF virtual speakers (head-related transfer function = how
     ears hear direction), an orbiting variant (8D) and a generated room/hall reverb. "Auto" picks the room from the song's mood.
     Local files play through the graph directly. Online (JioSaavn) songs only go through it when read via this site's own /api/dl, because a browser mutes
     cross-origin audio that is sent through Web Audio: so the first time spatial audio is used on an online song, that song element stays on the proxy. */
  const SPATIAL = [['off', 'Off', 'Plain stereo'], ['auto', 'Auto', 'Picks the best room for the song’s mood'], ['wide', 'Wide stereo', 'Wider stage, same sound'], ['surround', 'Surround', 'Two virtual speakers in front of you (HRTF)'], ['8d', '8D orbit', 'The band slowly circles your head. Best with headphones'], ['hall', 'Concert hall', 'A real-sounding room around the music']];
  const MOOD_ROOM = { Chill: 'hall', Sleep: 'hall', Peaceful: 'hall', Dreamy: 'hall', 'Rainy Day': 'hall', Devotional: 'hall', Romantic: 'surround', Sad: 'surround', Heartbreak: 'surround', Nostalgic: 'surround', Morning: 'surround', Happy: 'wide', Party: 'wide', Energetic: 'wide', Workout: 'wide', Gaming: '8d', 'Road Trip': 'wide', Focus: 'off' };
  function buildSpatial(ac) {
    const inp = ac.createGain(), out = ac.createGain(), dry = ac.createGain(), wideOut = ac.createGain(), virt = ac.createGain(), wet = ac.createGain(), conv = ac.createConvolver();
    inp.channelCount = 2; inp.channelCountMode = 'explicit'; inp.channelInterpretation = 'speakers';
    const sp = ac.createChannelSplitter(2), mg = ac.createChannelMerger(2), W = 1.5, a = (1 + W) / 2, b = (1 - W) / 2, g = (v) => { const n = ac.createGain(); n.gain.value = v; return n; };
    const ll = g(a), rl = g(b), lr = g(b), rr = g(a);
    inp.connect(dry); dry.connect(out); inp.connect(sp);
    sp.connect(ll, 0); sp.connect(lr, 0); sp.connect(rl, 1); sp.connect(rr, 1); ll.connect(mg, 0, 0); rl.connect(mg, 0, 0); lr.connect(mg, 0, 1); rr.connect(mg, 0, 1); mg.connect(wideOut); wideOut.connect(out);
    const mkP = () => { const p = ac.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1; p.maxDistance = 20; p.rolloffFactor = .6; return p; };
    const pL = mkP(), pR = mkP(); sp.connect(pL, 0); sp.connect(pR, 1); pL.connect(virt); pR.connect(virt); virt.connect(out);
    const place = (p, az, d) => { const x = Math.sin(az) * d, z = -Math.cos(az) * d; try { if (p.positionX) { p.positionX.value = x; p.positionY.value = 0; p.positionZ.value = z; } else p.setPosition(x, 0, z); } catch (_) {} };
    /* a generated room: 2 channels of decaying noise (different per ear), a few early reflections, softened highs */
    const len = Math.floor(ac.sampleRate * 2.4), ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const t = i / ac.sampleRate; lp += (Math.random() * 2 - 1 - lp) * (0.55 - Math.min(.45, t * .35)); d[i] = lp * Math.pow(1 - i / len, 2.6) * Math.exp(-t * 1.7); } [.011, .019, .027, .041].forEach((t, k) => { const i = Math.floor((t + ch * .003) * ac.sampleRate); if (i < len) d[i] += (ch ? -1 : 1) * .5 / (k + 1); }); }
    conv.buffer = ir; inp.connect(conv); conv.connect(wet); wet.connect(out);
    place(pL, -Math.PI / 5.5, 1.4); place(pR, Math.PI / 5.5, 1.4);
    const set = (el, v, t) => { try { el.gain.setTargetAtTime(v, ac.currentTime, t || .12); } catch (_) { el.gain.value = v; } };
    let mode = 'off', orbit = 0, th = 0, last = 0;
    const stopOrbit = () => { if (orbit) { clearInterval(orbit); orbit = 0; } };
    const tick = () => { const now = ac.currentTime, dt = last ? now - last : .1; last = now; th += dt * (2 * Math.PI / 9); place(pL, th - .45, 1.4); place(pR, th + .45, 1.4); };
    function setMode(m) {
      mode = m; stopOrbit();
      const v = { off: [1, 0, 0, 0], wide: [0, .82, 0, .05], surround: [0, 0, 1, .2], '8d': [0, 0, 1, .12], hall: [1, 0, 0, .34] }[m] || [1, 0, 0, 0];
      set(dry, v[0]); set(wideOut, v[1]); set(virt, v[2]); set(wet, v[3], .25);
      if (m === 'surround') { place(pL, -Math.PI / 5.5, 1.4); place(pR, Math.PI / 5.5, 1.4); }
      if (m === '8d') { last = 0; orbit = setInterval(tick, 80); }
    }
    return { in: inp, out, setMode, mode: () => mode, stop: stopOrbit };
  }
  const spatialMode = () => { const m = P.spatial || 'off'; if (m !== 'auto') return m; const c = cur(), mood = (window.VNVibe && c ? (window.VNVibe.classify(c) || {}).mood : '') || (c && c.mood) || 'Chill'; return MOOD_ROOM[mood] || 'surround'; };
  const spatialOn = () => (P.spatial || 'off') !== 'off';
  function applySpatial() { try { if (gfx && gfx.sp) gfx.sp.setMode(spatialMode()); } catch (_) {} }
  function captureD() {                                  // online songs: only through the same-site proxy (see above)
    try {
      if (D._cap) return true; const V = window.VNSaavn; if (!ctx || !V || !V.audioProxy || !V.proxyState().dl) return false;
      const sd = ctx.createMediaElementSource(D); sd.connect(gfx.bass); D._cap = 1; return true;
    } catch (_) { return false; }
  }
  function setSpatial(m) { if (!SPATIAL.some(x => x[0] === m)) return false; P.spatial = m; savePrefs(); if (m !== 'off') { ensureGraph(); kickCtx(); const c = cur(); if (c && c.k === 'a' && isNet(c) && !D._cap && captureD()) { const at = D.currentTime || 0, was = E.playing; load(was, at, true); } } applySpatial(); applyFx(); emit('state'); return true; }
  function applyFx() {
    const v = clamp(P.vol, 0, Math.min(300, policy.max_volume));
    if (gfx) { const presets = { flat: [0, 0, 0], bass: [4, 0, -1], vocal: [-1, 3, 1], treble: [-1, 0, 4], acoustic: [2, 1.5, 2] }; const eq = presets[P.eq] || presets.flat; gfx.gain.gain.value = v / 100; gfx.bass.gain.value = clamp(P.bass + eq[0], 0, 12); gfx.mid.gain.value = clamp(eq[1], -6, 6); gfx.treble.gain.value = clamp(eq[2], -6, 6); gfx.comp.threshold.value = v > 100 ? -14 : 0; gfx.comp.ratio.value = v > 100 ? 10 : 1; }
    else A.volume = Math.min(1, v / 100);
    D.volume = D._cap && gfx ? 1 : Math.min(1, v / 100); A.playbackRate = D.playbackRate = P.rate;
    try { if (E.yt && E.ytReady) { E.yt.setVolume(Math.min(100, v)); E.yt.setPlaybackRate(P.rate); } } catch (_) {}
  }
  const level = () => {                               // 0..1 loudness for the ambience (local files only)
    if (!gfx || !E.playing || cur() == null || cur().k !== 'l') return -1;
    gfx.an.getByteFrequencyData(gfx.bins); let s = 0; for (let i = 0; i < 6; i++) s += gfx.bins[i]; return clamp(s / 6 / 255 * 1.25, 0, 1);
  };
  function silentWav() {
    const sr = 8000, n = sr, b = new ArrayBuffer(44 + n), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); new Uint8Array(b, 44).fill(128);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }
  let keepUrl = '';
  const keep = on => {
    try {
      if (on) {
        if (!K.src) { keepUrl = silentWav(); K.src = keepUrl; K.loop = true; K.volume = 0.01; }
        K.play().catch(() => {});
      } else {
        K.pause();
        /* Release the keep-alive buffer when YouTube is paused/stopped to avoid retaining audio memory. */
        if (K.src) { K.removeAttribute('src'); K.load(); }
        if (keepUrl) { try { URL.revokeObjectURL(keepUrl); } catch (_) {} keepUrl = ''; }
      }
    } catch (_) {}
  };

  /* YouTube */
  let ytLoad = null;
  const loadYT = () => (window.YT && YT.Player) ? Promise.resolve() : ytLoad || (ytLoad = new Promise((res, rej) => {
    const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { try { prev && prev(); } catch (_) {} res(); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { ytLoad = null; rej(new Error('yt')); }; document.head.appendChild(s);
    setTimeout(() => { if (!(window.YT && YT.Player)) { ytLoad = null; rej(new Error('timeout')); } }, 12000);
  }));
  let ytBox = null, ytPend = null;
  /* v156: ad-free. A song that came from YouTube (scroll music, pasted links) used to play inside the YouTube iframe, which shows ads. When the
     YouTube Music stream route is available it is played as plain audio instead (same queue, same controls); the iframe stays as the fallback. */
  function ytAudioSwap(c) {
    try {
      const V = window.VNYTM;
      if (c.k !== 'y' || c._noAd || !V || !V.on || !(V.on() || (V.mix && V.mix())) || !YTID.test(c.id || '')) return;
      c._ytId = c.id; c.k = 'a'; c.src = 'ytm'; c.sid = 'yt~' + c._ytId; c.id = 'ym:' + c._ytId; c.url = V.streamUrl(c); c.dur = c.dur || 0; c._yt = 0; if (!c.cover) c.cover = 'https://i.ytimg.com/vi/' + c._ytId + '/hqdefault.jpg';
    } catch (_) {}
  }
  /* v157: YouTube Music could not stream this song on any engine (YouTube often blocks hosting-provider addresses): play the same song from JioSaavn instead */
  function ytmToSaavn(c) {
    const V = window.VNSaavn; if (!isYtm(c) || c._svTried || cur() !== c || !V || !V.resolveTrack) return false;
    c._svTried = 1; const tok = E.tok, at = curEl() === D && D.currentTime > 1 ? D.currentTime : 0; E.buffering = true; emit('state');
    const mixed = window.VNYTM && window.VNYTM.mix && window.VNYTM.mix(), paused = !mixed && window.VNYTM && window.VNYTM.streamFail && window.VNYTM.streamFail();
    V.resolveTrack({ k: 'a', src: 'saavn', title: c.title, artist: c.artist, dur: c.dur, id: '', sid: '', album: c.album, lang: c.lang }).then(r => {
      if (tok !== E.tok || cur() !== c) return;
      if (!r || !r.url) { c._svTried = 2; onFail('nosource'); return; }
      c.src = 'saavn'; c.url = r.url; c._flip = c._re = 0; c._via = null; if (r.track) { c.id = r.track.id || c.id; c.sid = r.track.sid || ''; if (!c.cover && r.track.cover) c.cover = r.track.cover; }
      if (paused) toast('YouTube Music can’t stream from this server right now — using JioSaavn for a while.', 'warning');
      load(true, at, true);
    }).catch(() => { if (tok === E.tok && cur() === c) { c._svTried = 2; onFail('nosource'); } });
    return true;
  }
  function ytmFirst(c) { return !!(window.VNYTM && VNYTM.mix && VNYTM.mix() && isYtm(c) && !c._svTried); }   // v161: lists from YouTube Music, audio from JioSaavn
  function ytAudioBack(c) {                          // every stream route failed: go back to the iframe player for this song
    if (!c || !c._ytId || c.k !== 'a') return false;
    c.k = 'y'; c.id = c._ytId; c._noAd = 1; delete c.src; delete c.sid; c.url = ''; c._yt = 0; load(true, 0, true); return true;
  }
  function ensureYtBox() {
    if (ytBox) return ytBox;
    ytBox = document.createElement('div'); ytBox.id = 'vnmYt'; ytBox.className = 'vnm-yt'; ytBox.innerHTML = '<div id="vnmYtIn"></div>'; document.body.appendChild(ytBox); return ytBox;
  }
  /* One player, created once. Guarded by a shared promise (two quick taps must not build two players),
     by a timeout (a blocked/slow API used to leave the song "Loading…" forever) and it can be rebuilt after a failure. */
  let ytInit = null;
  function ytMake() {
    return ytInit || (ytInit = new Promise((res, rej) => {
      let fin = false, to = 0;
      const fail = e => { if (fin) return; fin = true; clearTimeout(to); try { E.yt && E.yt.destroy && E.yt.destroy(); } catch (_) {} E.yt = null; E.ytReady = false; ytInit = null; if (ytBox) ytBox.innerHTML = '<div id="vnmYtIn"></div>'; rej(e); };
      to = setTimeout(() => fail(new Error('ytinit')), 12000);
      try {
        E.yt = new YT.Player('vnmYtIn', { width: '100%', height: '100%', playerVars: { autoplay: 0, playsinline: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, modestbranding: 1, iv_load_policy: 3, enablejsapi: 1, origin: location.origin, widget_referrer: location.href.slice(0, 200) }, events: {
          onReady: () => { if (fin) return; fin = true; clearTimeout(to); E.ytReady = true; res(); },
          onStateChange: e => onYtState(e.data),
          onError: e => onYtError(e.data)
        } });
      } catch (e) { fail(e); }
    }));
  }
  async function ytPlay(id, start, autoplay, tok) {
    ensureYtBox(); await loadYT();
    if (!E.ytReady) await ytMake();
    if (tok !== E.tok) return;                           // a newer song was chosen while the player was starting
    applyFx();
    if (autoplay) E.yt.loadVideoById({ videoId: id, startSeconds: start || 0 }); else E.yt.cueVideoById({ videoId: id, startSeconds: start || 0 });
  }
  /* YouTube error codes: 2 bad id · 5 player error · 100 removed/private · 101/150/153 the owner blocks playing outside YouTube */
  function onYtError(code) {
    const c = cur(); if (!c || c.k !== 'y') return;
    if (code === 5 && !c._r) { c._r = 1; load(true, 0, true); return; }   // transient: try once more
    onFail('yt' + code);
  }
  function onYtState(s) {
    const c = cur(); if (!c || c.k !== 'y') return;
    if (s === 1) { setPlaying(true); E.fails = 0; clearTimeout(watch); clearTimeout(E.tapT); if (E.needTap) { E.needTap = false; emit('tap'); } const d = E.yt.getDuration(); if (d) c.dur = Math.round(d); const vd = E.yt.getVideoData && E.yt.getVideoData(); if (vd && vd.title && !c.title) { c.title = vd.title; c.artist = vd.author || c.artist; c.mood = c.mood || moodFromText(c.title); titles.set(c.id, { t: c.title, a: c.artist }); saveTitles(); emit('meta'); } }
    else if (s === 2) { if (!(E.swap && Date.now() - E.swap < 6000)) setPlaying(false); }
    else if (s === 0) onEnded();
  }
  /* v78b (F9): optional "keep screen on while playing"; released on pause, on hide and when the setting is off */
  let wl = null;
  const awakeOn = () => { try { return !!(window.VNX && VNX.get('musicKeepAwake')); } catch (_) { return false; } };
  function wakeSync() {
    try {
      if (E.playing && !document.hidden && awakeOn() && !wl && navigator.wakeLock) { wl = true; navigator.wakeLock.request('screen').then(s => { wl = s; s.addEventListener('release', () => { if (wl === s) wl = null; }); if (!(E.playing && awakeOn())) { s.release().catch(() => {}); wl = null; } }).catch(() => { wl = null; }); }
      else if ((!E.playing || document.hidden || !awakeOn()) && wl && wl !== true) { const s = wl; wl = null; s.release().catch(() => {}); }
    } catch (_) { wl = null; }
  }
  document.addEventListener('visibilitychange', wakeSync);
  function setPlaying(v) {
    if (v) E.buffering = false;
    if (E.playing === v) { if (v) emit('state'); return; } E.playing = v; if (v && E.needTap) { E.needTap = false; emit('tap'); }
    const c = cur(); keep(v && c && c.k === 'y'); wakeSync();
    try { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = v ? 'playing' : 'paused'; } catch (_) {}
    emit('state');
  }

  /* loading / playing */
  async function load(autoplay, seek, isRetry) {
    const c = cur(); if (!c) return; if (!isRetry) { c._re = c._flip = c._stall = c._r = c._yt = 0; c._via = null; if (isYtm(c)) c.url = ''; } if (autoplay && document.hidden && c.k !== 'y') { keep(true); setTimeout(() => { if (!E.playing) keepIfIdle(); }, 20000); } hydrateUpcoming(); const tok = ++E.tok; ensureYtWatch(); clearTimeout(watch); clearTimeout(E.tapT); E.needTap = false; E.swap = autoplay ? Date.now() : 0;
    [A, D].forEach(a => { try { a.pause(); } catch (_) {} }); try { E.yt && E.ytReady && E.yt.pauseVideo(); } catch (_) {}
    E.loaded = true; E.cover = ''; E.endFired = 0; E.buffering = !!autoplay; pfDone = false; if (!autoplay) setPlaying(false); applySpatial(); emit('track'); mediaMeta(); maybeTop(); setTimeout(() => { prefetchSaavn(false); resolveAhead(3); }, 2500);
    if (c.k === 'y' && policy.youtube === false) {
      setPlaying(false); E.swap = 0; E.fails++; toast('YouTube music is switched off right now.', 'warning');
      if (E.fails < 3 && E.q.length > 1) setTimeout(() => next(true, true), 400);
      return;
    }
    ytAudioSwap(c);
    if (ytmFirst(c) && ytmToSaavn(c)) return;            // v161 mix: find the JioSaavn copy straight away
    try {
      if (c.k === 'l') {
        const rec = byId.get(c.id); if (!rec) throw new Error('gone');
        let f, nu;
        if (pre.id === c.id && pre.url) { f = pre.file; nu = pre.url; pre = { id: '', url: '', file: null }; }
        else { f = await fileOf(rec); if (tok !== E.tok) return; nu = URL.createObjectURL(f); }
        if (objUrl) URL.revokeObjectURL(objUrl); objUrl = nu; A.src = objUrl; A.currentTime = seek || 0;
        ensureGraph(); applyFx(); kickCtx();
        if (autoplay) await A.play();
        coverOf(f).then(u => { if (tok === E.tok) { E.cover = u; emit('cover'); mediaMeta(); } else if (u) URL.revokeObjectURL(u); });
        if (rec.energy == null && !rec.moodTried) classifyOne(rec).then(() => { c.mood = rec.mood || c.mood; c.energy = rec.energy; putSongs([rec]); if (tok === E.tok) emit('track'); }).catch(() => {});
      } else if (c.k === 'a') {
        /* v59: Saavn songs keep only an id; the (expiring) stream URL is fetched when needed */
        if (isNet(c) && !c.url) {
          const r = prov(c) ? await prov(c).resolveTrack(c) : null; if (tok !== E.tok) return;
          if (!r) throw new Error('nosource'); c.url = r.url; c._dev = r.dev ? 1 : 0; if (r.track && r.track.src === 'ytm' && c.src !== 'ytm') { c.src = 'ytm'; c.id = r.track.id; } if (r.track && r.track.sid && r.track.sid !== c.sid) { c.sid = r.track.sid; } if (!c.cover && r.track.cover) c.cover = r.track.cover; if (!c.dur && r.track.dur) c.dur = r.track.dur; emit('meta'); mediaMeta();
        }
        if (spatialOn() && isNet(c)) { ensureGraph(); captureD(); applySpatial(); kickCtx(); }
        D.preload = isNet(c) ? 'auto' : 'metadata'; D.src = srcOf(c); if (seek) D.addEventListener('loadedmetadata', () => { try { D.currentTime = seek; } catch (_) {} }, { once: true });   // seeking before metadata is ignored by browsers
        applyFx(); if (autoplay) await D.play();
      } else {
        await ytPlay(c.id, seek, autoplay, tok); if (tok !== E.tok) return;
        /* phones often refuse to autostart a YouTube iframe that wasn't tapped itself: after a moment show it so one tap starts it */
        if (autoplay) E.tapT = setTimeout(() => { const n = cur(); if (tok === E.tok && !E.playing && n && n.k === 'y') { E.needTap = true; emit('tap'); } }, 3500);
      }
      /* one automatic retry, then give up (this used to retry forever because the flag was reset right after being set) */
      if (autoplay) watch = setTimeout(() => { if (tok === E.tok && !E.playing) { if (!isRetry && !isNet(c)) load(true, seek, true); else onFail('stuck'); } }, 10000);
    } catch (e) { if (tok === E.tok) { if (e && e.name === 'NotAllowedError') { setPlaying(false); toast('Tap play to start.'); } else onFail(e && e.message); } }
  }
  /* v119: which address the <audio> gets for a JioSaavn song. Direct CDN first (no server traffic); the same-site proxy (/api/dl) when this
     browser/CDN pair is known not to work (VNSaavn.audioPrefersProxy) or after a failure. Ladder per song: first route -> other route -> fresh
     stream link (same two routes again) -> skip. The flags reset whenever the song is chosen again. */
  function srcOf(c) {
    if (isYtm(c)) return c.url;                          // v155: the same-site YouTube Music stream address (the server picks the engine)
    const V = window.VNSaavn; if (!c || c.src !== 'saavn' || !V || !V.audioProxy) return c ? c.url : '';
    if (D._cap) { const u = V.audioProxy(c.url); if (u) return u; }   // v163: a song element that feeds the spatial graph can only play same-site audio
    if (c._via == null) c._via = V.audioPrefersProxy() ? 'proxy' : 'direct';
    if (c._via === 'proxy') { const u = V.audioProxy(c.url); if (u) return u; c._via = 'direct'; }
    return c.url;
  }
  /* v159: the stream address is found from this phone (Piped / Invidious, NewPipe style) when the server's engines are refused by YouTube */
  function deviceRecover(c) {
    const V = window.VNYTM; if (!V || !V.deviceUrl || c._devBusy || c._dev) return false;
    c._devBusy = 1; const tok = E.tok, at = curEl() === D && D.currentTime > 1 ? D.currentTime : 0; E.buffering = true; emit('state');
    V.deviceUrl(c).then(d => {
      c._devBusy = 0; c._dev = 1; if (tok !== E.tok || cur() !== c) return;
      if (!d) { onFail('nosource'); return; } try { if (V.engine() === 'auto' && !d.native) V.markServerBad(); } catch (_) {} c.url = d.url; load(true, at, true);
    }).catch(() => { c._devBusy = 0; c._dev = 1; if (tok === E.tok && cur() === c) onFail('nosource'); });
    return true;
  }
  function saavnRecover(c) {                           // -> true when a retry was started
    if (isYtm(c) && cur() === c && window.VNYTM) {      // v155: retry 1 and 2 ask the server to start on the other engine / client order; then give up
      if (c._dev) return false;
      if ((c._yt || 0) >= 2) { const en = window.VNYTM.engine(); return (en === 'auto' || en === 'device') ? deviceRecover(c) : false; }   // v159: the server is blocked -> ask from this phone
      c._yt = (c._yt || 0) + 1;
      const at = curEl() === D && D.currentTime > 1 ? D.currentTime : 0; c.url = window.VNYTM.streamUrl(c, { n: c._yt }); load(true, at, true); return true;
    }
    const V = window.VNSaavn; if (!c || c.src !== 'saavn' || cur() !== c) return false;
    const at = curEl() === D && D.currentTime > 1 ? D.currentTime : 0;
    if (!c._flip && c.url) {
      const other = c._via === 'proxy' ? 'direct' : 'proxy';
      if (other === 'direct' || (V && V.audioProxy && V.audioProxy(c.url))) { c._flip = 1; c._via = other; load(true, at, true); return true; }
    }
    if (!c._re) { c._re = 1; c._flip = 0; c.url = ''; load(true, at, true); return true; }
    return false;
  }
  /* remember which route worked after a failure, so the next songs start on it */
  function saavnLearn() {
    const c = cur(), V = window.VNSaavn; if (!c || c.src !== 'saavn' || !c._flip || !V || !V.setAudioPrefersProxy) return;
    V.setAudioPrefersProxy(c._via === 'proxy'); c._flip = 0;
  }
  function onFail(why) {
    const c = cur(); clearTimeout(watch); clearTimeout(E.tapT); E.needTap = false; E.buffering = false;
    if (saavnRecover(c)) return;
    if (ytmToSaavn(c)) return;                         // v157
    if (ytAudioBack(c)) return;                        // v156
    // v119: other route (direct <-> same-site proxy), then a fresh stream link, before giving up
    E.fails++; E.swap = 0;
    const ec = /^yt(\d+)$/.exec(why || ''), n = ec ? +ec[1] : 0, why2 = n === 101 || n === 150 || n === 153 ? ' (the owner doesn’t allow playing it outside YouTube)' : n === 100 ? ' (removed or private)' : why === 'ytinit' ? ' (YouTube player didn’t load — check your connection)' : '';
    const skipping = E.fails < 3 && E.q.length > 1, why3 = why2 || (why === 'nosource' ? ' (couldn’t find a playable copy right now)' : isYtm(c) ? ' (YouTube Music couldn’t stream it — try another Playback engine in Settings → Music)' : '');
    /* v125: a song that fails while others are queued is skipped quietly; the popup only appears when playback actually stops */
    if (!skipping) toast(c ? 'Couldn’t play “' + (c.title || 'this song') + '”' + why3 : 'Couldn’t play this', 'warning');
    if (E.fails >= 3 || E.q.length < 2) { setPlaying(false); return; }
    setTimeout(() => next(true, true), 400);
  }
  function onEnded() {
    if (E.endFired === E.tok) return;                  // the player event and the watchdog below must not both advance
    E.endFired = E.tok; emit('ended', cur());
    if (P.rep === 'one') { E.endFired = 0; seek(0); play(); return; }
    if (E.stopAfter) { E.stopAfter = false; E.swap = 0; pause(); setPlaying(false); emit('state'); toast('Stopped after this song'); return; }
    next(true);
  }
  /* v57: a YouTube 'ended' event is sometimes never delivered (background tab, phone locked). Check the player itself. */
  let ytWatchT = 0;   // v75 P4: runs only while a YouTube track is current
  function ytWatchTick() {
    const c = cur(); if (!c || c.k !== 'y') { clearInterval(ytWatchT); ytWatchT = 0; return; }
    if (!E.ytReady || !E.loaded || E.endFired === E.tok) return;
    try {
      const st = E.yt.getPlayerState && E.yt.getPlayerState(), d = E.yt.getDuration && E.yt.getDuration(), t = E.yt.getCurrentTime && E.yt.getCurrentTime();
      if (st === 0 || (E.playing && d > 8 && t >= d - 0.4 && st !== 1 && st !== 3)) onEnded();
    } catch (_) {}
  }
  function ensureYtWatch() { const c = cur(); if (c && c.k === 'y' && !ytWatchT) ytWatchT = setInterval(ytWatchTick, 1500); }
  window.addEventListener('pagehide', () => { clearInterval(ytWatchT); ytWatchT = 0; });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ensureYtWatch(); });
  A.addEventListener('playing', () => { E.fails = 0; E.swap = 0; clearTimeout(watch); setPlaying(true); setTimeout(prefetchNext, 1500); });
  D.addEventListener('playing', () => { E.fails = 0; E.swap = 0; clearTimeout(watch); setPlaying(true); saavnLearn(); try { if (isYtm(cur()) && window.VNYTM && window.VNYTM.streamOk) window.VNYTM.streamOk(!cur()._dev); } catch (_) {} });
  ['waiting', 'stalled'].forEach(n => D.addEventListener(n, () => { if (curEl() === D && E.playing && !E.buffering) { E.buffering = true; emit('state'); } }));
  D.addEventListener('canplay', () => { clearTimeout(stallT); if (E.buffering && curEl() === D) { E.buffering = false; emit('state'); } });
  /* v94: if the stream stays stalled for 9 s, reload the same song from where it stopped (once per song) */
  let stallT = 0;
  ['waiting', 'stalled'].forEach(n => D.addEventListener(n, () => {
    if (curEl() !== D || !E.playing) return; clearTimeout(stallT);
    stallT = setTimeout(() => { const c = cur(); if (!c || curEl() !== D || D.readyState >= 3) return; if (isNet(c)) { saavnRecover(c); return; } if (c._stall) return; c._stall = 1; load(true, D.currentTime || 0, true); }, 9000);
  }));
  D.addEventListener('playing', () => { clearTimeout(stallT); keepIfIdle(); mediaPos(); });
  A.addEventListener('playing', () => { keepIfIdle(); mediaPos(); });
  D.addEventListener('timeupdate', () => { if (!pfDone && curEl() === D && isFinite(D.duration) && D.duration > 40 && D.duration - D.currentTime < 25) { pfDone = true; prefetchSaavn(true); } });
  /* v156: Android sometimes pauses the page's audio on its own while the screen is off (focus blip, memory trim). A pause nobody asked for, while the page is
     hidden, is undone once (at most every 8 s); a real pause from the notification card, headset or a call still sticks. */
  let userPauseAt = 0, bgTry = 0;
  const bgResume = a => {
    if (!document.hidden || !E.playing || Date.now() - userPauseAt < 1500 || Date.now() - bgTry < 8000) return false;
    bgTry = Date.now(); kickCtx();
    setTimeout(() => { try { if (curEl() === a && E.playing && a.paused && !a.ended) { const p = a.play(); p && p.catch(() => { if (curEl() === a && a.paused) setPlaying(false); }); } } catch (_) {} }, 250);
    return true;
  };
  [A, D].forEach(a => { a.addEventListener('pause', () => { if (!a.ended && curEl() === a && !(E.swap && Date.now() - E.swap < 6000)) { if (bgResume(a)) return; setPlaying(false); } }); a.addEventListener('ended', () => { if (curEl() === a) onEnded(); }); a.addEventListener('error', () => { if (curEl() === a && a.src) onFail('media'); }); a.addEventListener('durationchange', () => { const c = cur(); if (c && curEl() === a && isFinite(a.duration)) { c.dur = Math.round(a.duration); emit('meta'); } }); });

  function play() {
    const c = cur(); if (!c) return;
    if (!E.loaded) { load(true, E.resumeT); E.resumeT = 0; return; }
    if (c.k === 'y') { try { E.yt.playVideo(); } catch (_) { load(true, 0); } return; }
    const el = curEl(); if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    el.play().catch(e => { if (e && e.name !== 'AbortError') load(true, el.currentTime); });
  }
  function pause() { userPauseAt = Date.now(); const c = cur(); if (!c) return; if (c.k === 'y') { E.swap = 0; /* v153: a pause the person asked for must not be mistaken for the player's own hiccup right after a song change */ try { E.yt.pauseVideo(); } catch (_) {} } else { const el = curEl(); el && el.pause(); } }
  const toggle = () => (E.playing ? pause() : play());
  function seek(t) { const c = cur(); if (!c) return; t = Math.max(0, t); if (c.k === 'y') { try { E.yt.seekTo(t, true); } catch (_) {} } else { const el = curEl(); if (el) el.currentTime = t; } mediaPos(); }
  const time = () => { const c = cur(); if (!c) return 0; if (c.k === 'y') { try { return E.ytReady && E.yt.getCurrentTime ? E.yt.getCurrentTime() || 0 : 0; } catch (_) { return 0; } } const el = curEl(); return el ? el.currentTime || 0 : 0; };
  const dur = () => { const c = cur(); if (!c) return 0; if (c.k === 'y') { try { return E.ytReady && E.yt.getDuration ? E.yt.getDuration() || c.dur || 0 : c.dur || 0; } catch (_) { return c.dur || 0; } } const el = curEl(); return el && isFinite(el.duration) ? el.duration : c.dur || 0; };

  /* queue + order (shuffle never repeats a song until all were played) */
  function shuffled(n, first) { const a = []; for (let i = 0; i < n; i++) if (i !== first) a.push(i); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return first >= 0 ? [first].concat(a) : a; }
  function buildOrd(first) {
    const n = E.q.length; first = clamp(first, 0, Math.max(0, n - 1));
    if (P.shuf) { E.ord = shuffled(n, first); E.pos = 0; } else { E.ord = E.q.map((_, i) => i); E.pos = first; }
  }
  function setQueue(tracks, start, o) {
    banned.clear();
    if (!tracks || !tracks.length) return;
    o = o || {}; if (o.shuffle != null) { P.shuf = !!o.shuffle; savePrefs(); }
    if (E.q.length && cur()) emit('skipped', { at: time(), dur: dur() }); E.qv++; topFails = 0;
    /* v34: the same song never appears twice in the queue (the song you tapped keeps its place) */
    const tk = t => (t.k || 'l') + ':' + (t.id || t.url || ''), seenQ = new Map(), uq = []; let st = clamp(start || 0, 0, tracks.length - 1), ns = 0;
    tracks.forEach((t, i) => { const k = tk(t); if (!seenQ.has(k)) { seenQ.set(k, uq.length); uq.push(t); } if (i === st) ns = seenQ.get(k); });
    /* v58: window the queue around the tapped song so songs past #500 in a big library still play the one you touched */
    if (uq.length > 500) { const from = ns >= 500 ? ns : 0; E.q = uq.slice(from, from + 500); ns -= from; } else E.q = uq;
    const first = o.shuffle ? Math.floor(Math.random() * E.q.length) : clamp(ns, 0, E.q.length - 1);
    buildOrd(first); E.fails = 0; E.resumeT = 0; saveState(); emit('queue'); load(true, 0);
  }
  function jump(qi) { const p = E.ord.indexOf(qi); if (p < 0) return; if (cur()) emit('skipped', { at: time(), dur: dur() }); E.pos = p; E.fails = 0; saveState(); emit('queue'); load(true, 0); }
  /* v65: Autoplay keeps the queue full BEFORE it runs out (when 3 songs or fewer are left), so the music never stops to "find something".
     Saavn songs get songs like them (VNReco: host suggestions + artist + mood/genre/era + your taste); local and YouTube songs get
     library songs that fit what is playing. Added songs are marked auto so the queue can show them as "Autoplay". */
  const autoOn = () => P.auto !== false && policy.autoplay !== false && P.rep === 'off';
  const LOW_MEMORY = (() => { try { const n = Number(navigator.deviceMemory) || 0; return n > 0 && n <= 2; } catch (_) { return false; } })();
  const MAX_QUEUE = LOW_MEMORY ? 120 : 300; // keep queue DOM, saved state and hydration bounded on 1–2 GB phones.
  const AUTO_BATCH = LOW_MEMORY ? 6 : 10;
  const qkey = x => (x.k || 'l') + ':' + (x.id || x.url || '');
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  function libPicks(n) {
    const c = cur(), inQ = new Set(E.q.map(qkey)), pool = LIB.filter(r => !inQ.has('l:' + r.id)); if (!pool.length) return [];
    const R = window.VNReco; let tracks = pool.map(trackOfRec);
    if (R && R.score) { tracks.forEach(t => { t._s = R.score(t, { seed: c, jitter: 1.2, base: 0 }); }); return R.arrange(tracks, { last: c, n, cap: 3 }); }
    const same = c && c.mood ? pool.filter(r => r.mood === c.mood) : [], src = same.length >= 3 ? same : pool;
    return shuffled(src.length, -1).slice(0, n).map(i => trackOfRec(src[i]));
  }
  function autoFill() {                                // kept for compatibility: library songs appended synchronously
    if (!autoOn() || E.q.length >= MAX_QUEUE) return false; const picks = libPicks(Math.min(AUTO_BATCH, MAX_QUEUE - E.q.length)); if (!picks.length) return false;
    picks.forEach(t => { if (E.q.length >= MAX_QUEUE) return; t.auto = 1; E.q.push(t); E.ord.push(E.q.length - 1); }); emit('queue'); return true;
  }
  let topP = null, topFails = 0;
  const banned = new Set();                            /* songs the user threw away with "Refetch list" do not come straight back */
  function topUp(force) {
    if (topP) return topP; if ((!force && !autoOn()) || !cur() || E.q.length >= MAX_QUEUE) return Promise.resolve(false);
    const c = cur(), qv = E.qv; E.topping = true; emit('state');
    topP = (async () => {
      let list = [];
      try {
        if (isNet(c) && window.VNSaavn) {
          const ids = E.q.map(x => x.id);
          try { list = window.VNReco ? await withTimeout(window.VNReco.autoplay(c, ids, AUTO_BATCH, { recent: E.q.slice(-10) }), 14000) : []; } catch (_) { list = []; }
          if (!list.length) { try { list = await withTimeout(window.VNSaavn.similar(c, ids), 12000); } catch (_) { list = []; } }
        } else if (c.src !== 'local' && c.k !== 'l' && window.VNReco && window.VNReco.autoplayLoose) {
          /* v78: YouTube / other songs: find the same song on JioSaavn and use its neighbours before falling back to the library */
          try { list = await withTimeout(window.VNReco.autoplayLoose(c, E.q.map(x => x.id), 12), 14000); } catch (_) { list = []; }
        }
        if (!list.length) list = libPicks(Math.min(AUTO_BATCH, MAX_QUEUE - E.q.length));
        if (qv !== E.qv) return false;                    // the queue was replaced meanwhile: drop these
        const have = new Set(E.q.map(qkey)); banned.forEach(k => have.add(k)); list = list.filter(t => t && !have.has(qkey(t))).slice(0, Math.min(AUTO_BATCH, Math.max(0, MAX_QUEUE - E.q.length)));
        list.forEach(t => { t.auto = 1; E.q.push(t); E.ord.push(E.q.length - 1); });
        if (list.length) { topFails = 0; saveState(); emit('queue'); hydrate(list); return true; }
        topFails++; return false;
      } catch (_) { topFails++; return false; }
    })().finally(() => { topP = null; E.topping = false; emit('state'); });
    return topP;
  }
  const keepIfIdle = () => { const c = cur(); if (!(c && c.k === 'y')) keep(false); };   // the silent keep-alive is only for YouTube or while a gap is bridged
  const remaining = () => E.ord.length - E.pos - 1;
  const maybeTop = () => { if (autoOn() && remaining() <= (document.hidden ? 6 : 4) && topFails < 3) topUp(); };
  /* reached the end with Autoplay on: wait for the top-up (usually already done), then carry on */
  function continueAfterTop(auto) {
    E.waiting = true; emit('state'); if (document.hidden) { keep(true); setTimeout(() => { if (!E.playing) keepIfIdle(); }, 20000); }
    topUp().then(ok => {
      E.waiting = false;
      if (ok && E.pos + 1 < E.ord.length) { E.pos++; saveState(); emit('queue'); load(true, 0); return; }
      E.swap = 0; keepIfIdle(); if (auto) { pause(); setPlaying(false); E.pos = E.ord.length - 1; toast('Couldn’t find more songs right now. Press play to try again.', 'warning'); } else toast('End of the queue'); emit('state');
    });
  }
  function next(auto, skipping) {
    if (!E.q.length) return;
    if (auto === false) emit('skipped', { at: time(), dur: dur() });
    let p = E.pos + 1;
    if (p >= E.ord.length) {
      if (P.rep === 'all' || (skipping && E.q.length > 1 && P.rep !== 'off')) { if (P.shuf) E.ord = shuffled(E.q.length, -1); p = 0; }
      else if (autoOn() && !(skipping && E.fails >= 2)) { if (E.waiting) return; continueAfterTop(auto); return; }
      else { if (auto) { pause(); E.swap = 0; setPlaying(false); E.pos = E.ord.length - 1; emit('state'); } else toast('End of the queue'); return; }
    }
    E.pos = p; saveState(); emit('queue'); load(true, 0);
  }
  function prev() {
    if (!E.q.length) return; if (time() > 3) { seek(0); return; }
    let p = E.pos - 1; if (p < 0) { if (P.rep === 'all') p = E.ord.length - 1; else { seek(0); return; } }
    E.pos = p; saveState(); emit('queue'); load(true, 0);
  }
  function addNext(tr) {
    if (!tr) return; if (!E.q.length) return setQueue([tr], 0);
    const k = x => (x.k || 'l') + ':' + (x.id || x.url || ''), qi = E.q.findIndex(x => k(x) === k(tr));
    if (qi >= 0) { const cp = E.ord[E.pos]; if (qi === cp) { toast('That song is playing now'); return; } E.ord = E.ord.filter(i => i !== qi); E.pos = E.ord.indexOf(cp); E.ord.splice(E.pos + 1, 0, qi); saveState(); emit('queue'); toast('Moved to play next'); return; }   // v34: no duplicates, just move it
    if (E.q.length >= MAX_QUEUE) { toast('Queue is full (' + MAX_QUEUE + ' songs on this device). Remove a song before adding another.', 'warning'); return; }
    E.q.push(tr); E.ord.splice(E.pos + 1, 0, E.q.length - 1); saveState(); emit('queue'); hydrate([tr]); }
  function addEnd(tr) { if (!tr) return; if (!E.q.length) return setQueue([tr], 0); if (E.q.some(x => qkey(x) === qkey(tr))) { toast('Already in the queue'); return; } if (E.q.length >= MAX_QUEUE) { toast('Queue is full (' + MAX_QUEUE + ' songs on this device). Remove a song before adding another.', 'warning'); return; } E.q.push(tr); E.ord.push(E.q.length - 1); saveState(); emit('queue'); hydrate([tr]); }
  function removeQ(qi) {
    const wasCur = E.ord[E.pos] === qi, p = E.ord.indexOf(qi); if (p < 0) return;
    E.q.splice(qi, 1); E.ord = E.ord.filter(i => i !== qi).map(i => (i > qi ? i - 1 : i)); if (p < E.pos) E.pos--;
    if (!E.q.length) { stop(); return; }
    if (E.pos >= E.ord.length) E.pos = E.ord.length - 1;
    saveState(); emit('queue'); if (wasCur) load(E.playing, 0);
  }
  function stop() { dropPre(); E.swap = 0; E.tok++; E.qv++; E.waiting = false; E.buffering = false; topFails = 0; clearTimeout(watch); clearTimeout(E.tapT); E.needTap = false; pause(); [A, D].forEach(a => { try { a.removeAttribute('src'); a.load(); } catch (_) {} }); try { E.yt && E.ytReady && E.yt.stopVideo(); } catch (_) {} E.q = []; E.ord = []; E.pos = -1; E.loaded = false; E.stopAfter = false; setPlaying(false); keep(false); saveState(); emit('queue'); emit('track'); try { navigator.mediaSession.metadata = null; } catch (_) {} }
  /* v154: play options. Repeat has a direct setter; "reshuffle" mixes only what is still to come; "refetch" throws away the Autoplay picks that are still to come
     and fetches a fresh batch (works with any repeat mode; the dropped songs are not offered again for this queue). */
  function setRepeat(m) { if (!['off', 'all', 'one'].includes(m)) return P.rep; P.rep = m; savePrefs(); emit('state'); return P.rep; }
  function reshuffle() {
    if (E.pos < 0 || E.ord.length - E.pos - 1 < 2) return 0;
    const head = E.ord.slice(0, E.pos + 1), tail = E.ord.slice(E.pos + 1);
    for (let i = tail.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [tail[i], tail[j]] = [tail[j], tail[i]]; }
    E.ord = head.concat(tail); dropPre(); saveState(); emit('queue'); return tail.length;
  }
  async function refetch() {
    if (!E.q.length || E.pos < 0) return { dropped: 0, added: 0 };
    if (topP) { try { await topP; } catch (_) {} }
    const curIdx = E.ord[E.pos], upcoming = new Set(E.ord.slice(E.pos + 1)), keepIt = E.q.map((t, i) => !(upcoming.has(i) && t.auto)), dropped = keepIt.filter(k => !k).length;
    if (dropped) {
      const map = []; let k = 0; E.q.filter((t, i) => !keepIt[i]).forEach(t => banned.add(qkey(t)));
      E.q = E.q.filter((t, i) => { if (keepIt[i]) { map[i] = k++; return true; } return false; });
      E.ord = E.ord.filter(i => keepIt[i]).map(i => map[i]); E.pos = E.ord.indexOf(map[curIdx]); dropPre(); E.qv++; saveState(); emit('queue');
    }
    topFails = 0; const before = E.q.length; await topUp(true);
    return { dropped, added: Math.max(0, E.q.length - before) };
  }
  function setShuffle(v) { P.shuf = v == null ? !P.shuf : !!v; savePrefs(); if (E.q.length) { const c = E.ord[E.pos]; buildOrd(c); } emit('state'); return P.shuf; }
  function cycleRepeat() { P.rep = P.rep === 'off' ? 'all' : P.rep === 'all' ? 'one' : 'off'; savePrefs(); emit('state'); return P.rep; }
  function setRate(r) { P.rate = r; savePrefs(); applyFx(); emit('state'); }
  function setVol(v) { P.vol = clamp(Math.round(v), 0, Math.min(300, policy.max_volume)); savePrefs(); applyFx(); emit('state'); }
  function setBass(b) { P.bass = clamp(b, 0, 12); savePrefs(); applyFx(); emit('state'); }
  function setEq(name) { const allowed = ['flat', 'bass', 'vocal', 'treble', 'acoustic']; if (!allowed.includes(name)) return false; P.eq = name; savePrefs(); applyFx(); emit('state'); return true; }
  function setAutoplay(v) { P.auto = v == null ? P.auto === false : !!v; savePrefs(); emit('state'); return P.auto; }
  function toggleStopAfter() { E.stopAfter = !E.stopAfter; emit('state'); return E.stopAfter; }
  function setPolicy(o) {
    o = o || {}; if (o.youtube != null) policy.youtube = o.youtube !== false; if (o.autoplay != null) policy.autoplay = o.autoplay !== false;
    if (o.allow_downloads != null) policy.allow_downloads = o.allow_downloads !== false;
    if (o.max_volume != null) policy.max_volume = clamp(Math.round(Number(o.max_volume)) || 300, 50, 300);
    /* v64 */
    if (o.hide_explicit != null) policy.hide_explicit = o.hide_explicit === true;
    if (o.blocklist != null) policy.blocklist = (Array.isArray(o.blocklist) ? o.blocklist : String(o.blocklist).split(',')).map(x => String(x).trim().toLowerCase()).filter(Boolean);
    if (o.home != null) policy.home = o.home !== false;
    if (o.type_suggest != null) policy.type_suggest = o.type_suggest !== false;
    if (o.cache_epoch != null && Number(o.cache_epoch) !== policy.cache_epoch) {
      const prev = Number(localStorage.getItem('vn_music_epoch') || 0);
      policy.cache_epoch = Number(o.cache_epoch) || 0;
      if (policy.cache_epoch !== prev) { try { Object.keys(localStorage).filter(k => k.indexOf('vn_saavn_') === 0 && k !== 'vn_saavn_interest').forEach(k => localStorage.removeItem(k)); localStorage.setItem('vn_music_epoch', String(policy.cache_epoch)); } catch (_) {} }
    }
    if (P.vol > policy.max_volume) { P.vol = policy.max_volume; savePrefs(); applyFx(); } emit('state');
  }
  function setSleep(min) {
    clearTimeout(sleepT); E.sleepAt = min ? Date.now() + min * 60000 : 0;
    if (min) sleepT = setTimeout(() => { pause(); E.sleepAt = 0; emit('state'); toast('Sleep timer: music paused'); }, min * 60000);
    emit('state');
  }

  document.addEventListener('visibilitychange', () => {
    if (E.playing || E.swap) kickCtx();
    { const c = cur(); if (E.playing && isNet(c)) { if (document.hidden) keep(true); else keepIfIdle(); } }   // v156: keeps the audio session alive while the screen is off
    if (!document.hidden && E.playing) { const el = curEl(); if (el && el.paused && !el.ended) el.play().catch(() => {}); }
  });
  document.addEventListener('resume', () => { if (E.playing) { kickCtx(); const el = curEl(); if (el && el.paused && !el.ended) el.play().catch(() => {}); } });   // v119: Page Lifecycle unfreeze
  window.addEventListener('pageshow', e => { if (e.persisted && E.playing) { kickCtx(); const el = curEl(); if (el && el.paused && !el.ended) el.play().catch(() => {}); } });
  /* media session (lock screen / notification card) */
  let msHooked = false;
  function mediaMeta() {
    if (!('mediaSession' in navigator)) return; const c = cur(); if (!c) return;
    try {
      const cv = c.k === 'y' ? '' : (c.cover || E.cover || '');
      const art = c.k === 'y' ? [{ src: 'https://i.ytimg.com/vi/' + c.id + '/hqdefault.jpg', sizes: '480x360', type: 'image/jpeg' }]
        : cv ? ['96x96', '256x256', '512x512'].map(z => ({ src: cv, sizes: z })) : [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }];
      navigator.mediaSession.metadata = new MediaMetadata({ title: c.title || 'Music', artist: c.artist || 'VNmessenger', album: c.album || (c.mood ? c.mood + ' mood' : 'VNmessenger Music'), artwork: art });
      if (msHooked) return; msHooked = true;      // v119: the lock-screen handlers are registered once, not on every song change
      const h = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch (_) {} };
      h('play', play); h('pause', pause); h('previoustrack', prev); h('nexttrack', () => next(false)); h('stop', pause);
      h('seekto', d => seek(d.seekTime)); h('seekbackward', d => seek(time() - (d.seekOffset || 10))); h('seekforward', d => seek(time() + (d.seekOffset || 10)));
    } catch (_) {}
  }
  function mediaPos() { try { const d = dur(); if (d > 0 && isFinite(d) && navigator.mediaSession.setPositionState) navigator.mediaSession.setPositionState({ duration: d, playbackRate: P.rate, position: clamp(time(), 0, d) }); } catch (_) {} }
  setInterval(() => { if (E.playing) mediaPos(); }, 5000);
  [A, D].forEach(a => ['seeked', 'ratechange'].forEach(n => a.addEventListener(n, () => { if (curEl() === a) mediaPos(); })));
  /* v119: "playing" but the clock does not move (a socket that died with the screen off never fires 'waiting'). Three checks 4 s apart with the
     element short of data -> the same recovery as a stall. Runs only while a song is playing. */
  let wdT = -1, wdN = 0;
  setInterval(() => {
    const c = cur(), el = curEl();
    if (!E.playing || !c || !el || el.paused || el.ended || (E.swap && Date.now() - E.swap < 4000)) { wdN = 0; wdT = -1; return; }
    const t = el.currentTime;
    if (Math.abs(t - wdT) < 0.05 && el.readyState < 3) { if (++wdN >= 3) { wdN = 0; if (isNet(c)) saavnRecover(c); else if (!c._wd) { c._wd = 1; load(true, t, true); } } } else wdN = 0;
    wdT = t;
  }, 4000);

  /* remember the queue (not autoplayed on reopen) */
  const saveState = (() => { let t; return () => { clearTimeout(t); t = setTimeout(() => { try { jset('vn_music_q', { q: E.q.map(slim), ord: E.ord, pos: E.pos, t: Math.floor(time()) }); } catch (_) {} }, 800); }; })();
  setInterval(() => { if (E.playing && cur()) { const s = jget('vn_music_q', null); if (s) { s.t = Math.floor(time()); jset('vn_music_q', s); } } }, 15000);
  async function restore() {
    const s = jget('vn_music_q', null); if (!s || !s.q || !s.q.length) return false;
    await loadLib(); const tr = s.q.map(unslim); if (tr.some(x => !x)) { const keepI = []; s.q.forEach((x, i) => { if (tr[i]) keepI.push(i); }); if (!keepI.length) return false; }
    const raw = tr.filter(Boolean), deduped = [], seen = new Set(); raw.forEach(x => { const k = qkey(x); if (!seen.has(k)) { seen.add(k); deduped.push(x); } });
    if (!deduped.length) return false;
    const selectedOld = s.ord && s.ord[s.pos] != null ? Math.max(0, Number(s.ord[s.pos]) || 0) : 0;
    const selected = Math.min(selectedOld, deduped.length - 1), from = Math.max(0, Math.min(selected - MAX_QUEUE + 1, deduped.length - MAX_QUEUE));
    E.q = deduped.slice(from, from + MAX_QUEUE); buildOrd(clamp(selected - from, 0, E.q.length - 1)); E.resumeT = s.t || 0; E.loaded = false; emit('queue'); emit('track'); return true;
  }

  /* ---------------- online: search + links ---------------- */
  const recent = () => jget('vn_music_recent', []).filter(x => typeof x === 'string').slice(0, 20);
  function rememberSearch(q) { const l = [q].concat(recent().filter(x => x.toLowerCase() !== q.toLowerCase())).slice(0, 20); jset('vn_music_recent', l); }
  const SC_K = 'vn_music_sc', SC_TTL = 6 * 3600 * 1000, inflight = new Map();
  const scGet = q => { try { const c = (JSON.parse(localStorage.getItem(SC_K) || '{}'))[q.toLowerCase()]; if (c && Date.now() - c.t < SC_TTL) return c.items; } catch (_) {} return null; };
  const scPut = (q, items) => { try { const o = JSON.parse(localStorage.getItem(SC_K) || '{}'); o[q.toLowerCase()] = { t: Date.now(), items }; const ks = Object.keys(o); if (ks.length > 40) ks.sort((a, b) => o[a].t - o[b].t).slice(0, ks.length - 40).forEach(k => delete o[k]); localStorage.setItem(SC_K, JSON.stringify(o)); } catch (_) {} };
  let warmed = false;
  function warmSearch() { if (warmed) return; warmed = true; try { const u = (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '') + '/functions/v1/reels-feed'; fetch(u, { method: 'OPTIONS', headers: { apikey: typeof SUPABASE_ANON_KEY !== 'undefined' ? SUPABASE_ANON_KEY : '' } }).catch(() => {}); } catch (_) {} }
  /* v38: same words are answered from this phone for 6 h (the server also caches them), one request is shared when it is asked twice, and a network hiccup is retried once */
  async function searchOnline(q) {
    q = String(q || '').trim().replace(/\s+/g, ' ').slice(0, 100);
    if (q.length < 2) return { ok: false, msg: 'Type at least 2 letters.' };
    const hit = scGet(q); if (hit) { rememberSearch(q); return { ok: true, items: hit }; }
    const k = q.toLowerCase(); if (inflight.has(k)) return inflight.get(k);
    const p = (async () => {
      let r = await searchOnline0(q);
      if (!r.ok && /reach|HTTP5/.test(r.msg || '')) { await nap(700); r = await searchOnline0(q); }
      if (r.ok && r.items && r.items.length) scPut(q, r.items);
      return r;
    })().finally(() => inflight.delete(k));
    inflight.set(k, p); return p;
  }
  async function searchOnline0(q) {
    q = String(q || '').trim().replace(/\s+/g, ' ').slice(0, 100);
    if (q.length < 2) return { ok: false, msg: 'Type at least 2 letters.' };
    const ck = 'vnm_s_' + q.toLowerCase();
    try { const c = JSON.parse(sessionStorage.getItem(ck) || 'null'); if (c && Date.now() - c.t < 3600000) return { ok: true, items: c.items }; } catch (_) {}
    try {
      const url = (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '') + '/functions/v1/reels-feed', key = typeof SUPABASE_ANON_KEY !== 'undefined' ? SUPABASE_ANON_KEY : '';
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch(url, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + key }, body: JSON.stringify({ op: 'yt-music', params: { q, maxResults: 15 } }) });
      clearTimeout(to);
      if (!r.ok) return { ok: false, msg: r.status === 404 ? 'Song search needs the reels-feed function deployed in Supabase.' : 'Search is unavailable right now (HTTP ' + r.status + ').' };
      const j = await r.json();
      if (!j || !j.ok) return { ok: false, msg: j && j.code === 'quota' ? 'YouTube’s daily search limit is used up. Paste a link, or play your own songs.' : j && j.code === 'no_key' ? 'No YouTube key is set on the server.' : 'Search is unavailable right now.' };
      const d = document.createElement('textarea'), dec = t => { d.innerHTML = t || ''; return d.value; };
      const items = ((j.data && j.data.items) || []).filter(x => YTID.test(x.id || '')).map(x => ({ id: x.id, title: dec(x.title), channel: dec(x.channel) }));
      items.forEach(x => { titles.set(x.id, { t: x.title, a: x.channel }); }); saveTitles();
      try { sessionStorage.setItem(ck, JSON.stringify({ t: Date.now(), items })); } catch (_) {}
      rememberSearch(q); return { ok: true, items };
    } catch (_) { return { ok: false, msg: 'Couldn’t reach the search server. Check your connection.' }; }
  }
  /* v125: songs are played by NAME only (search). Pasting a link no longer starts playback. */
  const looksLikeLink = () => false;
  function parseLink(raw) {
    const t = String(raw || '').trim(); let u;
    try { u = new URL(/^[a-z]+:\/\//i.test(t) ? t : 'https://' + t); } catch (_) { return null; }
    const host = u.hostname.replace(/^www\.|^m\./, ''), lp = u.searchParams.get('list') || '', list = /^[\w-]{10,80}$/.test(lp) ? lp : '';
    if (host === 'youtu.be') { const id = u.pathname.slice(1).split('/')[0]; if (YTID.test(id)) return { prov: 'y', id, list }; }
    if (/(^|\.)youtube(-nocookie)?\.com$/.test(host) || host === 'music.youtube.com') {
      let id = u.searchParams.get('v'); const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([\w-]{11})/); if (m) id = m[2];
      if (id && YTID.test(id)) return { prov: 'y', id, list };
      if (list && /^\/playlist\/?$/.test(u.pathname)) return { prov: 'y', id: '', list };
    }
    if (/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|weba)(\?|#|$)/i.test(u.pathname + u.search)) return { prov: 'a', url: u.href };
    return { prov: 'x', host };
  }
  function ytListIds(listId, max) {
    return loadYT().then(() => new Promise(resolve => {
      const holder = document.createElement('div'); holder.setAttribute('aria-hidden', 'true');
      holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:200px;height:200px;opacity:0;pointer-events:none';
      const inner = document.createElement('div'); holder.appendChild(inner); document.body.appendChild(holder);
      let p = null, done = false, tries = 0, timer = null;
      const finish = ids => { if (done) return; done = true; clearInterval(timer); clearTimeout(cap); try { p && p.destroy(); } catch (_) {} holder.remove(); resolve(ids || []); };
      const cap = setTimeout(() => finish([]), 12000);
      try {
        p = new YT.Player(inner, { width: 200, height: 200, playerVars: { listType: 'playlist', list: listId, playsinline: 1, controls: 0, origin: location.origin }, events: {
          onReady: () => { try { p.mute(); } catch (_) {} timer = setInterval(() => { tries++; let ids = null; try { ids = p.getPlaylist(); } catch (_) {} if (ids && ids.length) finish(ids.filter(x => YTID.test(x)).slice(0, max)); else if (tries > 26) finish([]); }, 350); },
          onError: () => finish([])
        } });
      } catch (_) { finish([]); }
    })).catch(() => []);
  }
  async function resolveLink(raw) {                    // -> { tracks } | { err }
    return { err: 'Playing from links is turned off. Search the song name instead.' };
  }
  async function resolveLinkOld(raw) {                 // v125: kept unreachable for reference; not exported
    const s = parseLink(raw); if (!s) return { err: 'That doesn’t look like a link.' };
    if (s.prov === 'x') return { err: 'This player plays YouTube links and direct audio links (.mp3, .m4a …). ' + (s.host || '') + ' links can’t be played here.' };
    if (s.prov === 'a') return { tracks: [{ k: 'a', url: s.url, title: (() => { try { return decodeURIComponent(s.url.split('/').pop().split('?')[0]).replace(/\.[^.]+$/, '') || 'Audio link'; } catch (_) { return 'Audio link'; } })(), artist: '', mood: '' }] };
    if (s.list && !/^RD/.test(s.list)) {
      const ids = await ytListIds(s.list, 200);
      if (ids.length) { const out = []; if (s.id) out.push(ytTrack(s.id)); ids.forEach(i => { if (i !== s.id) out.push(ytTrack(i)); }); return { tracks: out }; }
      if (!s.id) return { err: 'Couldn’t read that playlist — it may be private.' };
    }
    return { tracks: [ytTrack(s.id)] };
  }

  /* ---------------- download (your own files and direct audio links) ----------------
     YouTube songs are deliberately NOT downloadable here: YouTube's terms and the YouTube API/Embed developer
     policies forbid saving or separating the audio of its videos, and doing it could get the app's API access revoked. */
  const safeName = s => String(s || 'song').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'song';
  function saveBlob(blob, name) {
    const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  /* v145: every direct-audio download is saved as MP3. Non-MP3 audio is decoded in the browser (Web Audio) and encoded with lamejs, a small
     pure-JS MP3 encoder loaded on first use; nothing is uploaded. If anything fails the original file is saved instead. */
  let lamePromise = null;
  const loadLame = () => lamePromise || (lamePromise = new Promise((res, rej) => { if (window.lamejs) return res(window.lamejs); const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js'; s.onload = () => window.lamejs ? res(window.lamejs) : rej(new Error('lame')); s.onerror = () => { lamePromise = null; rej(new Error('lame')); }; document.head.appendChild(s); }));
  async function toMp3(blob) {
    const lame = await loadLame(), AC = window.AudioContext || window.webkitAudioContext, ctx = new AC();
    try {
      const buf = await ctx.decodeAudioData(await blob.arrayBuffer()), ch = Math.min(2, buf.numberOfChannels), sr = buf.sampleRate, enc = new lame.Mp3Encoder(ch, sr, 192), out = [];
      const conv = a => { const r = new Int16Array(a.length); for (let i = 0; i < a.length; i++) { const v = Math.max(-1, Math.min(1, a[i])); r[i] = v < 0 ? v * 0x8000 : v * 0x7fff; } return r; };
      const L = conv(buf.getChannelData(0)), R = ch > 1 ? conv(buf.getChannelData(1)) : null, N = 1152 * 20;
      for (let i = 0; i < L.length; i += N) { const d = ch > 1 ? enc.encodeBuffer(L.subarray(i, i + N), R.subarray(i, i + N)) : enc.encodeBuffer(L.subarray(i, i + N)); if (d.length) out.push(d); if ((i / N) % 40 === 0) await new Promise(r => setTimeout(r, 0)); }
      const f = enc.flush(); if (f.length) out.push(f); return new Blob(out, { type: 'audio/mpeg' });
    } finally { try { ctx.close(); } catch (_) {} }
  }
  async function saveMp3(blob, name) {
    /* v158: M4A / AAC / MP3 / FLAC / WAV are saved as they are (instant, no decoding, original quality). Only WebM/Opus is converted, and everything
       is converted when "Convert downloads to MP3" is on in Settings. */
    const wantMp3 = (() => { try { return window.VNX && VNX.get('musicDlMp3') === true; } catch (_) { return false; } })();
    const native = /mpeg|mp3|mp4|m4a|aac|flac|wav/i.test(blob.type || '') || /\.(mp3|m4a|aac|flac|wav)$/i.test(name || '');
    const isMp3 = /mpeg|mp3/i.test(blob.type || '') || /\.mp3$/i.test(name || '');
    if (!isMp3 && (wantMp3 || !native)) { try { const m = await Promise.race([toMp3(blob), new Promise((_, r) => setTimeout(() => r(new Error('slow')), 180000))]); return saveBlob(m, String(name || 'song').replace(/\.[a-z0-9]{2,5}$/i, '') + '.mp3'); } catch (_) {} }
    saveBlob(blob, name);
  }
  const EXT = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'audio/opus': 'opus', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/flac': 'flac', 'audio/webm': 'weba' };
  /* v158: download manager. Files are read as a stream (real progress), a stalled or dropped connection resumes from the byte it reached (Range),
     engines rotate after two failures, two downloads run at a time and every one can be cancelled. */
  const DQ = { items: [], seq: 0, max: 2 }, sleep = ms => new Promise(r => setTimeout(r, ms));
  const dqView = it => ({ id: it.id, title: it.title, artist: it.artist, state: it.state, pct: it.pct || 0, got: it.got || 0, total: it.total || 0, err: it.err || '' });
  const dqList = () => DQ.items.map(dqView), dqEmit = () => emit('dl', dqList());
  async function pull(urlFor, it) {
    let have = 0, chunks = [], type = '', total = 0, lastRound = -1;
    for (let attempt = 0; attempt < 4; attempt++) {
      if (it && it.cancelled) throw new Error('cancelled');
      const round = Math.floor(attempt / 2); if (round !== lastRound) { if (lastRound >= 0) { have = 0; chunks = []; } lastRound = round; }   // a different engine cannot continue another one's bytes
      const ctl = new AbortController(); if (it) it.ctl = ctl; let last = Date.now();
      const guard = setInterval(() => { if (Date.now() - last > 25000) ctl.abort(); }, 2500);
      try {
        const hdr = {}; if (have) hdr.Range = 'bytes=' + have + '-';
        const r = await fetch(urlFor(round), { signal: ctl.signal, headers: hdr });
        if (!r.ok && r.status !== 206) throw new Error('http' + r.status);
        if (have && r.status !== 206) { have = 0; chunks = []; }
        type = (r.headers.get('content-type') || type).split(';')[0].trim().toLowerCase();
        if (/^(text\/|application\/json)/.test(type)) throw new Error('notaudio');
        const cr = r.headers.get('content-range'); total = cr ? Number(cr.split('/')[1]) || 0 : have + (Number(r.headers.get('content-length')) || 0);
        const rd = r.body && r.body.getReader && r.body.getReader();
        if (!rd) { const b = await r.blob(); return { blob: b, type: type || b.type }; }
        for (;;) {
          const { done, value } = await rd.read(); if (done) break; chunks.push(value); have += value.length; last = Date.now();
          if (it) { it.got = have; it.total = total; it.pct = total ? Math.min(.99, have / total) : 0; if (!it._t || last - it._t > 120) { it._t = last; dqEmit(); } }
        }
        if (!have) throw new Error('notaudio');
        return { blob: new Blob(chunks, { type }), type };
      } catch (e) {
        if (it && it.cancelled) throw new Error('cancelled');
        if (/notaudio|http4/.test(String(e && e.message))) throw e;
        await sleep(500 * (attempt + 1));
      } finally { clearInterval(guard); }
    }
    throw new Error('fail');
  }
  async function fetchAudio(url, nameUrl, it) {             // direct link -> { blob, name } (throws when the server blocks cross-site reads). nameUrl: where the file name comes from when url is a proxy address
    const got = await pull(() => url, it), blob = got.blob, type = (got.type || blob.type || '').split(';')[0].trim().toLowerCase();
    if (/^(text\/|application\/json)/.test(type) || !blob.size) throw new Error('notaudio');     // a proxy that is not there answers with a web page
    let base = ''; try { base = decodeURIComponent(new URL(nameUrl || url, location.href).pathname.split('/').pop() || ''); } catch (_) {}
    const m = /\.([a-z0-9]{2,5})$/i.exec(base), ext = (m && AUD.test('x.' + m[1])) ? m[1].toLowerCase() : (EXT[type] || 'mp3');
    return { blob, name: safeName(base.replace(/\.[^.]+$/, '') || 'audio') + '.' + ext, type };
  }
  /* v61/v119: JioSaavn songs -> a real audio file. The CDN does not send CORS headers, so the browser may not read it directly: the same-site
     proxy (/api/dl) is tried first, the direct link second. The stream URL may have expired, so it is refreshed once through VNSaavn.resolve(). */
  async function saavnAudio(tr, it) {
    const base = safeName((tr.title || 'song') + (tr.artist ? ' - ' + String(tr.artist).split(',')[0].trim() : ''));
    const attempt = async url => {
      const V = window.VNSaavn, cands = [V && V.audioProxy ? V.audioProxy(url) : '', url].filter((u, i, a) => u && a.indexOf(u) === i);
      let err = null;
      for (const u of cands) {
        try { const a = await fetchAudio(u, url, it); return { blob: a.blob, type: a.type, name: base + '.' + ((/\.([a-z0-9]{2,5})$/i.exec(a.name) || [0, 'm4a'])[1].replace(/^mp4$/i, 'm4a')) }; }
        catch (e) { err = e; }
      }
      throw err || new Error('fail');
    };
    /* v161: ask for the 320 kbps copy first (the saved link is usually the streaming quality), then the saved link */
    let hqR = null; try { hqR = window.VNSaavn && await VNSaavn.hq(() => VNSaavn.resolveTrack(tr)); } catch (_) {}
    if (hqR && hqR.url) { try { return await attempt(hqR.url); } catch (e) { if (e && e.message === 'cancelled') throw e; } }
    let first = null; try { first = tr.url ? await attempt(tr.url) : null; } catch (e) { if (e && e.message === 'cancelled') throw e; }
    if (first) return first;
    const r = window.VNSaavn && await VNSaavn.resolveTrack(tr);
    if (!r || !r.url) throw new Error('nofile');
    return attempt(r.url);
  }
  /* v64: server-side download limits (RPC vn_music_dl_check, migration 034). Counts n songs against the daily limit.
     Fails open on network/RPC errors so an offline or older database never blocks saving a song. */
  async function dlCheck(n) {                            // -> { ok, reason?, remaining?, limit?, max_tracks? }
    try {
      const c = typeof supabaseClient !== 'undefined' ? supabaseClient : null; if (!c || !c.rpc) return { ok: true, skipped: true };
      const r = await c.rpc('vn_music_dl_check', { p_tracks: Math.max(1, Number(n) || 1) });
      if (r.error || !r.data || typeof r.data !== 'object') return { ok: true, skipped: true };
      return r.data;
    } catch (_) { return { ok: true, skipped: true }; }
  }
  /* v155: YouTube Music songs download NewPipe style: the server resolves the audio stream with the chosen engine and names the file;
     the browser reads it same-site (no CORS problem), so it can be saved to the device or to the library. */
  async function ytmAudio(tr, fmt, it) {
    const V = window.VNYTM; if (!V) throw new Error('nofile');
    if (V.mix && V.mix()) { try { return await saavnAudio({ k: 'a', src: 'saavn', title: tr.title, artist: tr.artist, dur: tr.dur, album: tr.album, lang: tr.lang, url: '' }, it); } catch (e) { if (e && e.message === 'cancelled') throw e; } }   // v161: JioSaavn copy first, YouTube route as the fallback
    const f = fmt || V.dlFormat(); let last = null;
    const viaDevice = async () => {
      if (!V.deviceUrl || V.engine() === 'innertube' || V.engine() === 'pipe' || (it && it.cancelled)) return null;
      try { const d = await V.deviceUrl(tr, { fmt: f }); if (!d) return null; const a = await pull(() => d.url, it), type = a.type || a.blob.type || ''; if (/^(text\/|application\/json)/.test(type)) return null; return { blob: a.blob, type, name: V.fileBase(tr) + '.' + (/webm|opus/i.test(type) ? 'webm' : /mpeg/i.test(type) ? 'mp3' : 'm4a') }; } catch (e) { last = e; return null; }
    };
    if ((V.preferDevice && V.preferDevice()) || (V.isNative && V.isNative() && !V.BASE)) { const r0 = await viaDevice(); if (r0) return r0; }   // the route that worked last time goes first
    for (let n = 0; n < 2; n++) {                                   // two tries per engine route, then the other route
      try {
        const a = await pull(r => V.streamUrl(tr, { dl: true, fmt: f, name: V.fileBase(tr), n: n * 2 + r }), it), type = a.type || a.blob.type || '';
        if (/^(text\/|application\/json)/.test(type)) throw new Error('notaudio');
        const ext = /webm|opus/i.test(type) ? 'webm' : /mpeg/i.test(type) ? 'mp3' : 'm4a';
        return { blob: a.blob, type, name: V.fileBase(tr) + '.' + ext };
      } catch (e) { last = e; if (it && it.cancelled) throw e; }
    }
    { const r1 = await viaDevice(); if (r1) return r1; }
    throw last || new Error('fail');
  }
  async function downloadNow(tr, o, it) {                // -> { ok } | { err: 'youtube' | 'cors' | 'gone' | 'fail' | 'none' | 'limit' }
    if (!tr) return { err: 'none' };
    if (tr.k === 'y') return { err: 'youtube' };
    if (isNet(tr) && !(o && o.skipCheck)) { const g = await dlCheck(1); if (g && g.ok === false) return { err: 'limit', reason: g.reason, limit: g.limit }; }
    if (isYtm(tr)) { try { const a = await ytmAudio(tr, o && o.fmt, it); await saveMp3(a.blob, a.name); return { ok: true }; } catch (e) { return { err: e && e.message === 'cancelled' ? 'cancelled' : 'fail' }; } }
    try {
      if (tr.src === 'saavn') {                          // v61: Saavn songs download to the device (fresh URL when the saved one expired)
        const a = await saavnAudio(tr, it); await saveMp3(a.blob, a.name); return { ok: true };
      }
      if (tr.k === 'l') { const rec = byId.get(tr.id); if (!rec) return { err: 'gone' }; await saveMp3(await fileOf(rec), rec.name || safeName(tr.title) + '.mp3'); return { ok: true }; }
      const a = await fetchAudio(tr.url, null, it); await saveMp3(a.blob, a.name); return { ok: true };
    } catch (e) {
      if (e && e.message === 'cancelled') return { err: 'cancelled' };
      if (tr.src === 'saavn' && tr.url && e && e.message !== 'nofile' && window.VNSaavn && VNSaavn.audioProxy) {   // v119: let the browser save it itself (no memory use; the proxy sends Content-Disposition)
        const u = VNSaavn.audioProxy(tr.url, { name: safeName((tr.title || 'song') + (tr.artist ? ' - ' + String(tr.artist).split(',')[0].trim() : '')), dl: true });
        if (u) { try { const a = document.createElement('a'); a.href = u; a.download = ''; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); return { ok: true }; } catch (_) {} }
      }
      if (tr.k === 'a' && tr.url && e && e.message !== 'nofile') { try { const a = document.createElement('a'); a.href = tr.url; a.download = safeName(tr.title) + '.m4a'; a.rel = 'noopener'; a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove(); } catch (_) {} return { err: 'cors' }; }
      return { err: e && e.message === 'nofile' ? 'gone' : 'fail' };
    }
  }
  /* queue: add() returns a promise of the same { ok } | { err } the old download() gave; the first check (daily limit) happens once per song as before */
  function download(tr, o) {
    return new Promise(res => {
      if (!tr) return res({ err: 'none' });
      if (tr.k === 'l') return downloadNow(tr, o, null).then(res);               // a file already on the device: nothing to wait for
      const dupe = DQ.items.find(x => x.key === (tr.sid || tr.id) && (x.state === 'wait' || x.state === 'run')); if (dupe) return res({ ok: true, dup: true });
      const it = { id: ++DQ.seq, key: tr.sid || tr.id, title: tr.title || 'Song', artist: tr.artist || '', state: 'wait', pct: 0, tr, o, res }; DQ.items.push(it); dqEmit(); dqPump();
    });
  }
  function dqPump() {
    const running = DQ.items.filter(x => x.state === 'run').length; if (running >= DQ.max) return;
    const it = DQ.items.find(x => x.state === 'wait'); if (!it) return; it.state = 'run'; dqEmit();
    downloadNow(it.tr, it.o, it).then(r => {
      it.state = r.ok ? 'done' : r.err === 'cancelled' ? 'cancelled' : 'fail'; it.pct = r.ok ? 1 : it.pct; it.err = r.err || ''; dqEmit(); it.res(r);
      setTimeout(() => { DQ.items = DQ.items.filter(x => x !== it); dqEmit(); }, r.ok ? 2200 : 6000);
    }).catch(() => { it.state = 'fail'; dqEmit(); it.res({ err: 'fail' }); }).finally(dqPump);
    dqPump();
  }
  const dqCancel = id => { const it = DQ.items.find(x => x.id === id); if (!it) return; it.cancelled = true; if (it.ctl) try { it.ctl.abort(); } catch (_) {} if (it.state === 'wait') { it.state = 'cancelled'; dqEmit(); it.res({ err: 'cancelled' }); setTimeout(() => { DQ.items = DQ.items.filter(x => x !== it); dqEmit(); }, 600); } };
  async function saveToLibrary(tr) {                     // direct link -> your library (stored on this device, then sorted by mood)
    if (!tr || tr.k !== 'a') return { err: 'none' };
    try { const a = isYtm(tr) ? await ytmAudio(tr) : tr.src === 'saavn' ? await saavnAudio(tr) : await fetchAudio(tr.url), f = new File([a.blob], a.name, { type: a.type || 'audio/mpeg', lastModified: Date.now() }); const r = await addFiles([f]); return { ok: true, added: r.added }; }
    catch (_) { return { err: 'cors' }; }
  }

  window.VNMusic = {
    on: (n, f) => bus.addEventListener(n, f), off: (n, f) => bus.removeEventListener(n, f),
    MOODS, caps, P, E, loadLib, lib: () => LIB, libGet: id => byId.get(id), trackOfRec, ytTrack, cls: () => cls,
    pickFolder, refreshFolder, addFiles, cleanDupes, removeSong, clearLib, classifyAll, stopClassify, setMood, hasFolder: () => kvGet('dir').then(Boolean),
    pl, searchOnline, warmSearch, recent, resolveLink, looksLikeLink, hydrate, download, dlq: { list: dqList, cancel: dqCancel }, dlCheck, saveToLibrary, ai: () => ({ on: aiOn(), n: LIB.filter(r => r.moodSrc === 'ai').length }), aiRevoke, aiCheck, pending,
    setQueue, jump, next, prev, addNext, addEnd, removeQ, stop, topUp, remaining, play, pause, toggle, seek, time, dur, cur, curEl, restore, maxQueue: MAX_QUEUE,
    setShuffle, setRepeat, reshuffle, refetch, cycleRepeat, setRate, setVol, setBass, setEq, setSpatial, spatial: { modes: SPATIAL, mode: () => P.spatial || 'off', active: () => (gfx && gfx.sp ? gfx.sp.mode() : 'off'), online: () => !!(D._cap) }, setSleep, setAutoplay, toggleStopAfter, setPolicy, policy, autoFill, level, moodFromText, curMood: () => { const c = cur(); try { const V = window.VNVibe; if (c && V && V.classify) { const o = V.classify(c); if (o.conf >= .6) return o.mood; } } catch (_) {} return (c && c.mood) || (c && moodFromText(c.title + ' ' + c.artist)) || (c && window.VNVibe ? window.VNVibe.guess(c) : '') || 'Chill'; },   // v155: no more "Chill" for every streamed song
    ytBox: () => ensureYtBox(), playing: () => E.playing,
    _t: { parseAi, tidy, aiPrompt, aiSort, setLib: a => { LIB = a; reindex(); }, cls: () => cls, moodFromFeatures, featuresOf, moodFromText, shuffled, parseLink, nameParts }
  };
})();
