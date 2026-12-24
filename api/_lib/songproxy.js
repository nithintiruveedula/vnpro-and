/* VNmessenger v119 — song proxy core (ONE source for Vercel, Cloudflare Pages and any other fetch-style host).
   Written against web-standard Request / Response / fetch only, so the same code runs in:
     · Vercel Edge Functions        api/saavn.js, api/dl.js            (import this file)
     · Cloudflare Pages Functions   functions/api/saavn.js, dl.js      (import this file)
     · Cloudflare Pages "advanced"  dist/_worker.js                    (tools/make-site.js inlines this file, so a drag-and-drop upload needs no bundler)

   /api/saavn  asks the JioSaavn-compatible hosts from the SERVER (no CORS, no browser blocking, several hosts raced, answer cached).
   /api/dl     streams ONE song file from JioSaavn's CDN through your own site: the browser may read it (download) and seek in it (Range).

   Optional environment variable (Vercel: Settings → Environment Variables · Cloudflare: Settings → Variables and Secrets):
     SAAVN_UPSTREAM   comma separated list of your OWN deployed JioSaavn API bases, tried first, e.g.  https://my-saavn.vercel.app
   Nothing secret is stored or sent. GET/HEAD only, fixed path list, fixed CDN host list. */

const DEFAULT_UPSTREAMS = [
  'https://saavn.dev',
  'https://jiosaavn-api-privatecvc2.vercel.app',
  'https://jio.shnwaz.dev',
  'https://saavnapi-nine.vercel.app',
  'https://api-jio-saavan.vercel.app'
];
const ALLOWED_PATH = /^\/(api|result|album|playlist|song|songs)(\/|\?|$)/;
const STAGGER_MS = 700;        // start the next host this long after the previous one if it has not answered yet
const HOST_TIMEOUT_MS = 5500;
const TOTAL_MS = 9000;
const CDN_OK = /(^|\.)(saavncdn\.com|jiosaavn\.com|saavn\.com)$/i;
const MAX_HOPS = 3;
const CDN_HEADER_TIMEOUT_MS = 15000;

let lastGood = '';             // survives between calls while the instance stays warm

function jsonRes(body, status, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }, extra || {})
  });
}

function envOf(env) {
  if (env && typeof env === 'object') return env;
  try { if (typeof process !== 'undefined' && process.env) return process.env; } catch (_) {}
  return {};
}

function upstreams(env) {
  const mine = String(envOf(env).SAAVN_UPSTREAM || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(s => /^https:\/\//i.test(s));
  const all = mine.concat(DEFAULT_UPSTREAMS).filter((h, i, a) => a.indexOf(h) === i);
  return lastGood && all.includes(lastGood) ? [lastGood].concat(all.filter(h => h !== lastGood)) : all;
}

/* a usable answer: a JSON object/array that is not an explicit failure */
function usable(j) {
  if (!j || typeof j !== 'object') return false;
  if (j.success === false || j.status === 'FAILED') return false;
  return true;
}

async function tryHost(base, path, outer) {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), HOST_TIMEOUT_MS);
  const onOuter = () => ctl.abort();
  outer.addEventListener('abort', onOuter, { once: true });
  try {
    const r = await fetch(base + path, { method: 'GET', headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; VNmessenger)' }, signal: ctl.signal, redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const text = await r.text();
    let j; try { j = JSON.parse(text); } catch (_) { throw new Error('not-json'); }
    if (!usable(j)) throw new Error('unusable');
    return { base, text };
  } finally { clearTimeout(to); outer.removeEventListener('abort', onOuter); }
}

/* "hedged" race: host 1 starts now, host 2 after STAGGER_MS, ... the first good answer wins and the rest are cancelled */
function race(path, hosts) {
  return new Promise((resolve, reject) => {
    const all = new AbortController();
    let pending = hosts.length, done = false, lastErr = null;
    const timers = [];
    const finish = (ok, v) => { if (done) return; done = true; clearTimeout(cap); timers.forEach(clearTimeout); all.abort(); ok ? resolve(v) : reject(v); };
    const cap = setTimeout(() => finish(false, lastErr || new Error('timeout')), TOTAL_MS);
    if (!hosts.length) { finish(false, new Error('no hosts')); return; }
    hosts.forEach((base, i) => {
      timers.push(setTimeout(() => {
        if (done) return;
        tryHost(base, path, all.signal).then(v => finish(true, v)).catch(e => { lastErr = e; if (--pending === 0) finish(false, e); });
      }, i * STAGGER_MS));
    });
  });
}

/* ---------------------------------------------------------------- v125: JioSaavn's own web API as the LAST fallback
   When every community host is down (they often are), the server asks jiosaavn.com directly and answers in the same shape
   as the community hosts, so the browser code is unchanged. Stream links come back DES-encrypted; decrypted here (pure JS, no Node crypto, so it
   also runs on Vercel Edge and Cloudflare). Only used after the hosts above failed. */
const DES_KEY = '38346591';
const DES_PC1 = [57,49,41,33,25,17,9,1,58,50,42,34,26,18,10,2,59,51,43,35,27,19,11,3,60,52,44,36,63,55,47,39,31,23,15,7,62,54,46,38,30,22,14,6,61,53,45,37,29,21,13,5,28,20,12,4];
const DES_PC2 = [14,17,11,24,1,5,3,28,15,6,21,10,23,19,12,4,26,8,16,7,27,20,13,2,41,52,31,37,47,55,30,40,51,45,33,48,44,49,39,56,34,53,46,42,50,36,29,32];
const DES_SH = [1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1];
const DES_IP = [58,50,42,34,26,18,10,2,60,52,44,36,28,20,12,4,62,54,46,38,30,22,14,6,64,56,48,40,32,24,16,8,57,49,41,33,25,17,9,1,59,51,43,35,27,19,11,3,61,53,45,37,29,21,13,5,63,55,47,39,31,23,15,7];
const DES_FP = [40,8,48,16,56,24,64,32,39,7,47,15,55,23,63,31,38,6,46,14,54,22,62,30,37,5,45,13,53,21,61,29,36,4,44,12,52,20,60,28,35,3,43,11,51,19,59,27,34,2,42,10,50,18,58,26,33,1,41,9,49,17,57,25];
const DES_E = [32,1,2,3,4,5,4,5,6,7,8,9,8,9,10,11,12,13,12,13,14,15,16,17,16,17,18,19,20,21,20,21,22,23,24,25,24,25,26,27,28,29,28,29,30,31,32,1];
const DES_P = [16,7,20,21,29,12,28,17,1,15,23,26,5,18,31,10,2,8,24,14,32,27,3,9,19,13,30,6,22,11,4,25];
const DES_S = [
  [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
  [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
  [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
  [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
  [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
  [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
  [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
  [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11]
];
function desBits(bytes) { const b = []; for (let i = 0; i < bytes.length; i++) for (let j = 7; j >= 0; j--) b.push((bytes[i] >> j) & 1); return b; }
function desPerm(bits, t) { const o = new Array(t.length); for (let i = 0; i < t.length; i++) o[i] = bits[t[i] - 1]; return o; }
function desSubKeys(keyBytes) {
  const k = desPerm(desBits(keyBytes), DES_PC1); let c = k.slice(0, 28), d = k.slice(28); const out = [];
  for (let r = 0; r < 16; r++) { for (let s = 0; s < DES_SH[r]; s++) { c.push(c.shift()); d.push(d.shift()); } out.push(desPerm(c.concat(d), DES_PC2)); }
  return out;
}
function desBlock(block, subs, decrypt) {
  const ip = desPerm(desBits(block), DES_IP); let L = ip.slice(0, 32), R = ip.slice(32);
  for (let r = 0; r < 16; r++) {
    const key = subs[decrypt ? 15 - r : r], e = desPerm(R, DES_E), x = new Array(48);
    for (let i = 0; i < 48; i++) x[i] = e[i] ^ key[i];
    const s = [];
    for (let i = 0; i < 8; i++) {
      const o = i * 6, row = (x[o] << 1) | x[o + 5], col = (x[o + 1] << 3) | (x[o + 2] << 2) | (x[o + 3] << 1) | x[o + 4], v = DES_S[i][row * 16 + col];
      s.push((v >> 3) & 1, (v >> 2) & 1, (v >> 1) & 1, v & 1);
    }
    const f = desPerm(s, DES_P), nr = new Array(32);
    for (let i = 0; i < 32; i++) nr[i] = L[i] ^ f[i];
    L = R; R = nr;
  }
  const bits = desPerm(R.concat(L), DES_FP), out = new Uint8Array(8);
  for (let i = 0; i < 64; i++) out[i >> 3] = (out[i >> 3] << 1) | bits[i];
  return out;
}
/* DES-ECB, PKCS#5 padding, base64 in -> text out */
function desEcbDecryptB64(b64, key) {
  const bin = atob(String(b64 || '').replace(/\s+/g, '')), data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  if (!data.length || data.length % 8) throw new Error('bad-cipher');
  const kb = new Uint8Array(8); for (let i = 0; i < 8; i++) kb[i] = String(key).charCodeAt(i) & 255;
  const subs = desSubKeys(kb), out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 8) out.set(desBlock(data.subarray(i, i + 8), subs, true), i);
  const pad = out[out.length - 1]; if (pad < 1 || pad > 8) throw new Error('bad-pad');
  let s = ''; for (let i = 0; i < out.length - pad; i++) s += String.fromCharCode(out[i]); return s;
}
function desEcbEncryptText(text, key) {            // used by the self-test only
  const raw = []; for (let i = 0; i < text.length; i++) raw.push(text.charCodeAt(i) & 255);
  const pad = 8 - (raw.length % 8); for (let i = 0; i < pad; i++) raw.push(pad);
  const kb = new Uint8Array(8); for (let i = 0; i < 8; i++) kb[i] = String(key).charCodeAt(i) & 255;
  const subs = desSubKeys(kb), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 8) out.set(desBlock(Uint8Array.from(raw.slice(i, i + 8)), subs, false), i);
  let s = ''; for (let i = 0; i < out.length; i++) s += String.fromCharCode(out[i]); return btoa(s);
}
const JS_HEAD = { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36', 'accept-language': 'en-IN,en;q=0.9' };
const JS_HOSTS = ['https://www.jiosaavn.com/api.php', 'https://www.jiosaavn.com/api.php?cc=in'];
async function jsGet(qs) {
  let last = null;
  for (const base of JS_HOSTS) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 6000);
    try {
      const r = await fetch(base + (base.includes('?') ? '&' : '?') + qs, { headers: JS_HEAD, signal: ctl.signal, redirect: 'follow' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const t = await r.text(), i = t.indexOf('{'), j = JSON.parse(i > 0 ? t.slice(i) : t); return j;
    } catch (e) { last = e; } finally { clearTimeout(to); }
  }
  throw last || new Error('jiosaavn');
}
function jsStreams(enc, hq) {
  let u = ''; try { u = desEcbDecryptB64(enc, DES_KEY); } catch (_) { return []; }
  if (!/^https?:\/\//i.test(u)) return [];
  u = u.replace(/^http:/i, 'https:').replace(/^https:\/\/[a-z0-9-]+\.saavncdn\.com/i, 'https://aac.saavncdn.com');
  const mk = (q, k) => ({ quality: k + 'kbps', url: u.replace(/_\d+\.mp4/i, '_' + q + '.mp4') });
  const out = [mk(96, 96), mk(160, 160)]; if (hq) out.push(mk(320, 320)); return out;
}
function jsSong(r) {
  const m = r && (r.more_info || {}), enc = m.encrypted_media_url || r.encrypted_media_url || '';
  const art = (m.artistMap && m.artistMap.primary_artists) || [], names = art.length ? art.map(a => a.name) : String(m.music || r.subtitle || '').split(',').map(x => x.trim()).filter(Boolean);
  const img = String(r.image || '').replace(/\d+x\d+/, '500x500');
  return {
    id: String(r.id || ''), name: r.title || r.song || '', type: 'song', year: String(r.year || ''), duration: Number(m.duration || r.duration || 0) || null,
    language: String(r.language || m.language || '').toLowerCase(), explicitContent: String(r.explicit_content || m.explicit_content || '0') === '1',
    album: { id: m.album_id || '', name: m.album || '' }, artists: { primary: names.map(n => ({ name: n })) },
    image: img ? [{ quality: '500x500', url: img }] : [], downloadUrl: jsStreams(enc, String(m['320kbps'] || '') === 'true')
  };
}
async function jsonSongs(p) {
  const u = new URL(p, 'https://x.invalid'), pth = u.pathname;
  if (pth === '/api/search/songs') {
    const q = (u.searchParams.get('query') || '').trim(); if (q.length < 2) throw new Error('bad-query');
    const lim = Math.max(1, Math.min(30, Number(u.searchParams.get('limit')) || 20)), pg = Math.max(0, Number(u.searchParams.get('page')) || 0) + 1;
    const j = await jsGet('__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=' + lim + '&p=' + pg + '&q=' + encodeURIComponent(q));
    const rows = (j && (j.results || (j.data && j.data.results))) || []; if (!Array.isArray(rows)) throw new Error('shape');
    return { success: true, data: { total: Number(j.total) || rows.length, start: pg, results: rows.map(jsSong).filter(s => s.id && s.name) } };
  }
  let id = '';
  const m = /^\/api\/songs\/([^/?]+)/.exec(pth); if (m) id = decodeURIComponent(m[1]); else if (pth === '/api/songs') id = (u.searchParams.get('ids') || '').split(',')[0];
  if (id && /^[\w-]{3,30}$/.test(id)) {
    const j = await jsGet('__call=song.getDetails&cc=in&_marker=0&_format=json&api_version=4&pids=' + encodeURIComponent(id));
    const row = (j && j.songs && j.songs[0]) || (j && j[id]) || (j && Array.isArray(j) && j[0]); if (!row) throw new Error('no-song');
    return { success: true, data: [jsSong(row)] };
  }
  throw new Error('unsupported');
}

/* ---------------------------------------------------------------- /api/saavn */
export async function handleSaavn(request, env, ctx) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-max-age': '86400' } });
  if (request.method !== 'GET' && request.method !== 'HEAD') return jsonRes({ success: false, error: 'GET only' }, 405);

  const url = new URL(request.url);
  if (url.searchParams.get('ping') === '1') return jsonRes({ ok: true, proxy: 'vn-saavn', hosts: upstreams(env).length, runtime: typeof caches !== 'undefined' && caches.default ? 'cloudflare' : 'edge' }, 200);

  const p = url.searchParams.get('p') || '';
  if (p.length > 600 || p[0] !== '/' || p.startsWith('//') || p.includes('..') || p.includes('\\') || /[\u0000-\u001f]/.test(p) || !ALLOWED_PATH.test(p)) {
    return jsonRes({ success: false, error: 'bad path' }, 400);
  }

  // search / album / playlist answers are fine to share for a few minutes; a single song (stream links) for a minute
  const isSong = /^\/api\/songs/.test(p);
  const ttl = isSong ? 60 : 300;
  const cc = 'public, max-age=0, s-maxage=' + ttl + ', stale-while-revalidate=' + (ttl * 4);

  /* Cloudflare has no automatic edge cache for Functions: use its Cache API there (Vercel caches through s-maxage instead) */
  let cache = null, key = null;
  try { if (typeof caches !== 'undefined' && caches.default) { cache = caches.default; key = new Request(url.origin + '/__vn_saavn_cache?p=' + encodeURIComponent(p), { method: 'GET' }); } } catch (_) { cache = null; }
  if (cache) { try { const hit = await cache.match(key); if (hit) { const h = new Headers(hit.headers); h.set('x-vn-cache', 'hit'); return new Response(hit.body, { status: 200, headers: h }); } } catch (_) {} }

  try {
    let hit;
    try { hit = await race(p, upstreams(env)); }
    catch (e0) {
      /* v125: every community host failed -> ask JioSaavn's own web API (search and single-song links only) */
      let own = null; try { own = await jsonSongs(p); } catch (_) { own = null; }
      if (!own) throw e0;
      hit = { base: 'https://www.jiosaavn.com', text: JSON.stringify(own) };
    }
    if (hit.base !== 'https://www.jiosaavn.com') lastGood = hit.base;
    const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': cc, 'access-control-allow-origin': '*', 'x-vn-upstream': hit.base.replace(/^https:\/\//, '') };
    if (cache) { try { const put = cache.put(key, new Response(hit.text, { status: 200, headers })); if (ctx && ctx.waitUntil) ctx.waitUntil(put); } catch (_) {} }
    return new Response(request.method === 'HEAD' ? null : hit.text, { status: 200, headers });
  } catch (e) {
    return jsonRes({ success: false, error: 'all song servers failed', detail: String((e && e.message) || e).slice(0, 120) }, 502);
  }
}

/* ---------------------------------------------------------------- /api/dl */
function bad(status, msg) {
  return new Response(JSON.stringify({ error: msg }), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
function okTarget(raw) {
  let t; try { t = new URL(raw); } catch (_) { return null; }
  if (t.protocol === 'http:') t.protocol = 'https:';
  if (t.protocol !== 'https:' || t.username || t.password || (t.port && t.port !== '443')) return null;
  if (!CDN_OK.test(t.hostname)) return null;
  return t;
}
const safeName = s => String(s || 'song').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'song';

export async function handleDl(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return bad(405, 'GET only');
  const q = new URL(request.url).searchParams;
  if (q.get('ping') === '1') return new Response(JSON.stringify({ ok: true, proxy: 'vn-dl' }), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  let target = okTarget(q.get('u') || '');
  if (!target) return bad(400, 'not a JioSaavn audio link');

  const headers = { accept: '*/*', 'user-agent': 'Mozilla/5.0 (compatible; VNmessenger)' };
  const range = request.headers.get('range'); if (range && /^bytes=\d*-\d*$/.test(range)) headers.range = range;

  let res = null;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), CDN_HEADER_TIMEOUT_MS);   // only waits for the response headers; the body then streams freely
    try { res = await fetch(target.toString(), { method: request.method, headers, redirect: 'manual', signal: ctl.signal }); }
    catch (e) { return bad(502, 'song server unreachable'); }
    finally { clearTimeout(to); }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {   // follow redirects ourselves so every hop stays on a JioSaavn host
      const next = okTarget(new URL(res.headers.get('location'), target).toString());
      if (!next) return bad(400, 'redirected away from JioSaavn');
      target = next; continue;
    }
    break;
  }
  if (!res || (!res.ok && res.status !== 206)) return bad(res && (res.status === 404 || res.status === 403) ? res.status : 502, 'song file not available');

  const out = new Headers();
  let type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!/^(audio|video)\//.test(type) && type !== 'application/octet-stream') type = '';
  out.set('content-type', type && type !== 'application/octet-stream' ? type.replace(/^video\//, 'audio/') : 'audio/mp4');
  const encoded = !!res.headers.get('content-encoding');          // a re-encoded body has a different length than the one the CDN announced
  ['content-range', 'etag', 'last-modified'].concat(encoded ? [] : ['content-length']).forEach(h => { const v = res.headers.get(h); if (v) out.set(h, v); });
  out.set('accept-ranges', 'bytes');
  out.set('cache-control', 'public, max-age=3600');
  out.set('x-content-type-options', 'nosniff');
  out.set('cross-origin-resource-policy', 'same-origin');
  if (q.get('dl') === '1') {
    const ext = /mp3|mpeg/.test(out.get('content-type')) ? 'mp3' : 'm4a';
    const nm = safeName(q.get('name')) + '.' + ext;
    out.set('content-disposition', 'attachment; filename="' + nm.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '') + '"; filename*=UTF-8\'\'' + encodeURIComponent(nm));
  }
  return new Response(request.method === 'HEAD' ? null : res.body, { status: res.status, headers: out });
}

export { desEcbDecryptB64, desEcbEncryptText, jsonSongs, jsSong };
