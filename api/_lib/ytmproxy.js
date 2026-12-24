/* VNmessenger v155 — YouTube Music proxy core (ONE source for Vercel, Cloudflare Pages, Netlify and any fetch-style host).
   Web-standard Request / Response / fetch only. No eval, no Node APIs, so it runs on edge runtimes.

   It talks to YouTube Music the way the open source clients (Metrolist, OuterTune, InnerTune, ViMusic, Harmony, NewPipe) do:
   the private "InnerTube" API of music.youtube.com. It does NOT use the YouTube Data API and needs no API key or quota.

   GET /api/ytm?a=...
     ping                            health + which engines are configured
     search   q, t=songs|albums|playlists, limit
     suggest  q                      search suggestions
     next     id [, n]               radio / "up next" for a song (what the Autoplay list is built from)
     home                            shelves for the home screen
     browse   id                     one album or playlist (tracks)
     resolve  id [, engine, fmt, try]   which engine/format would play it (JSON, no audio)
     play     id [, engine, fmt, try, dl, name, po, vd]   the audio itself: resolved and streamed in ONE call (Range works, so seeking works)

   Playback engines (same three choices as the Metrolist-style "Playback Engine" dialog):
     innertube  "eXtended InnerTube": InnerTube /player with several clients, signature cipher deobfuscator, optional PoToken
     pipe       "BravePipe (NewPipe)": NewPipe Extractor through Piped servers, then Invidious as a second tier
     auto       InnerTube first, falls back to the NewPipe route when it fails (and the other way round on a retry)

   Optional environment variables
     PIPED_INSTANCES    comma separated Piped API bases (https only), tried before the built in list
     INVIDIOUS_INSTANCES comma separated Invidious bases
     YT_PO_TOKEN, YT_VISITOR_DATA   a PoToken pair, if you generate one yourself (see docs/YTM_SETUP.md)
   Nothing secret is stored or logged. GET/HEAD only, fixed action list, fixed host allow list for audio. */

const IT_KEY = 'AIzaSyC9XL3ZjWddXya6X74dJoCTL-WEYFDNX30';          // public key of the web player, not a secret
const YTM = 'https://music.youtube.com';
const YT = 'https://www.youtube.com';
const UA_WEB = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

const CLIENTS = {
  WEB_REMIX: { id: 67, ver: '1.20250310.01.00', ctx: { clientName: 'WEB_REMIX', clientVersion: '1.20250310.01.00' }, ua: UA_WEB, base: YTM, cipher: true },
  ANDROID_VR: {
    id: 28, ver: '1.65.10', ua: 'com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip', base: YT,
    ctx: { clientName: 'ANDROID_VR', clientVersion: '1.65.10', deviceMake: 'Oculus', deviceModel: 'Quest 3', osName: 'Android', osVersion: '12L', androidSdkVersion: 32 }
  },
  TV_EMBED: {
    id: 85, ver: '2.0', ua: 'Mozilla/5.0 (PlayStation; PlayStation 4/12.00) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.4 Safari/605.1.15', base: YT, cipher: true,
    ctx: { clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', clientVersion: '2.0' }, third: true
  },
  IOS: {
    id: 5, ver: '20.10.38', ua: 'com.google.ios.youtube/20.10.38 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)', base: YT,
    ctx: { clientName: 'IOS', clientVersion: '20.10.38', deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82' }
  }
};
CLIENTS.ANDROID_MUSIC = { id: 21, ver: '7.27.52', ua: 'com.google.android.apps.youtube.music/7.27.52 (Linux; U; Android 14; GB) gzip', base: YT,
  ctx: { clientName: 'ANDROID_MUSIC', clientVersion: '7.27.52', androidSdkVersion: 34, osName: 'Android', osVersion: '14' } };
CLIENTS.TVHTML5 = { id: 7, ver: '7.20250219.14.00', ua: 'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version', base: YT, cipher: true,
  ctx: { clientName: 'TVHTML5', clientVersion: '7.20250219.14.00' } };
const PLAYER_ORDER = ['ANDROID_VR', 'TV_EMBED', 'IOS', 'ANDROID_MUSIC', 'TVHTML5', 'WEB_REMIX'];

const PIPED_DEFAULT = ['https://pipedapi.kavin.rocks', 'https://api.piped.private.coffee', 'https://pipedapi.adminforge.de', 'https://pipedapi.leptons.xyz', 'https://piped-api.garudalinux.org'];
const INVIDIOUS_DEFAULT = ['https://inv.nadeko.net', 'https://yewtu.be', 'https://invidious.nerdvpn.de'];

const SEARCH_PARAMS = { songs: 'EgWKAQIIAWoMEA4QChADEAQQCRAF', albums: 'EgWKAQIYAWoMEA4QChADEAQQCRAF', playlists: 'EgeKAQQoADgBagwQDhAKEAMQBBAJEAU%3D', videos: 'EgWKAQIQAWoMEA4QChADEAQQCRAF' };
const ID_RE = /^[\w-]{11}$/;
const HEADER_TIMEOUT_MS = 9000;
const API_TIMEOUT_MS = 8000;
const URL_TTL_MS = 25 * 60 * 1000;

const memo = { visitor: '', visitorAt: 0, player: null, playerAt: 0, urls: new Map(), badHosts: new Map(), live: null, liveAt: 0 };

function jsonRes(body, status, extra) {
  return new Response(JSON.stringify(body), { status: status || 200, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }, extra || {}) });
}
const envOf = env => (env && typeof env === 'object' ? env : (() => { try { return (typeof process !== 'undefined' && process.env) || {}; } catch (_) { return {}; } })());
const list = (v, def) => { const mine = String(v || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(s => /^https:\/\//i.test(s)); return mine.concat(def).filter((h, i, a) => a.indexOf(h) === i); };

/* ------------------------------------------------------------------ small helpers */
async function timed(url, init, ms) {
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms || API_TIMEOUT_MS);
  try { return await fetch(url, Object.assign({}, init, { signal: ctl.signal })); } finally { clearTimeout(to); }
}
const dig = (o, path) => { for (const k of path) { if (o == null) return undefined; o = o[k]; } return o; };
function findAll(o, key, out, depth) {                       // every value stored under `key`, anywhere in the tree
  out = out || []; depth = depth || 0; if (!o || typeof o !== 'object' || depth > 14) return out;
  if (Array.isArray(o)) { for (const x of o) findAll(x, key, out, depth + 1); return out; }
  for (const k of Object.keys(o)) { if (k === key) out.push(o[k]); else findAll(o[k], key, out, depth + 1); }
  return out;
}
const runsText = r => (r && r.runs ? r.runs.map(x => x.text).join('') : '');
const bestThumb = t => { const a = (t && t.thumbnails) || []; if (!a.length) return ''; const b = a.reduce((m, x) => ((x.width || 0) > (m.width || 0) ? x : m), a[0]); return String(b.url || '').replace(/^http:/, 'https:'); };
const bigCover = u => String(u || '').replace(/=w\d+-h\d+[^&]*$/, '=w544-h544-l90-rj').replace(/=s\d+[^&]*$/, '=s544').replace(/\/(default|mqdefault|hqdefault|sddefault)\.jpg/, '/hqdefault.jpg');
const secs = s => { const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(String(s || '').trim()); return m ? (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) : 0; };
const tidy = s => String(s || '').replace(/\s+/g, ' ').trim();
const SEP = /^\s*[•·]\s*$/;

function ctxBody(client, extra) {
  const c = CLIENTS[client];
  const context = { client: Object.assign({ hl: 'en', gl: 'IN', utcOffsetMinutes: 330 }, c.ctx), user: { lockedSafetyMode: false }, request: { useSsl: true } };
  if (c.third) context.thirdParty = { embedUrl: 'https://www.youtube.com/' };
  return Object.assign({ context }, extra || {});
}
function headersFor(client, vd) {
  const c = CLIENTS[client], h = { 'content-type': 'application/json', 'user-agent': c.ua, 'x-goog-api-format-version': '1', 'x-youtube-client-name': String(c.id), 'x-youtube-client-version': c.ver, origin: c.base, referer: c.base + '/', 'accept-language': 'en-IN,en;q=0.9', cookie: 'SOCS=CAI; CONSENT=YES+1' };
  if (vd) h['x-goog-visitor-id'] = vd;
  return h;
}
async function innertube(endpoint, client, body, vd, o) {
  o = o || {};
  const c = CLIENTS[client], url = c.base + '/youtubei/v1/' + endpoint + '?prettyPrint=false' + (client === 'WEB_REMIX' ? '&key=' + IT_KEY : '');
  const r = await timed(url, { method: 'POST', headers: headersFor(client, vd), body: JSON.stringify(ctxBody(client, body)) }, o.timeout);
  if (!r.ok) throw new Error('innertube ' + endpoint + ' HTTP ' + r.status);
  return r.json();
}
async function visitorData(env) {
  const e = envOf(env); if (e.YT_VISITOR_DATA) return String(e.YT_VISITOR_DATA);
  if (memo.visitor && Date.now() - memo.visitorAt < 6 * 3600e3) return memo.visitor;
  try {
    const r = await timed(YTM + '/', { headers: { 'user-agent': UA_WEB, cookie: 'SOCS=CAI; CONSENT=YES+1', 'accept-language': 'en-IN,en;q=0.9' } }, 6000), t = await r.text(), m = /"VISITOR_DATA":"([^"]+)"/.exec(t) || /"visitorData":"([^"]+)"/.exec(t);
    if (m) { memo.visitor = m[1]; memo.visitorAt = Date.now(); }
  } catch (_) {}
  return memo.visitor;
}

/* ------------------------------------------------------------------ parsing music.youtube.com answers */
function flex(item, i) { const c = dig(item, ['flexColumns', i, 'musicResponsiveListItemFlexColumnRenderer', 'text']); return c || null; }
/* artist / album / duration live in one "A, B • Album • 3:45" run list */
function splitMeta(runs) {
  const parts = [[]]; (runs || []).forEach(r => { if (SEP.test(r.text)) parts.push([]); else parts[parts.length - 1].push(r); });
  const out = { artists: [], album: '', dur: 0, type: '', year: '' };
  parts.forEach(p => {
    const t = tidy(p.map(x => x.text).join('')); if (!t) return;
    if (/^\d{1,2}(:\d{2}){1,2}$/.test(t)) { out.dur = secs(t); return; }
    if (/^(19|20)\d{2}$/.test(t)) { out.year = t; return; }
    const ep = p.find(x => x.navigationEndpoint && x.navigationEndpoint.browseEndpoint);
    const pt = ep && dig(ep, ['navigationEndpoint', 'browseEndpoint', 'browseEndpointContextSupportedConfigs', 'browseEndpointContextMusicConfig', 'pageType']);
    if (pt === 'MUSIC_PAGE_TYPE_ALBUM') { out.album = t; return; }
    if (pt === 'MUSIC_PAGE_TYPE_ARTIST' || pt === 'MUSIC_PAGE_TYPE_USER_CHANNEL') { p.forEach(x => { if (x.text && !/^[,&\s]+$/.test(x.text) && x.navigationEndpoint) out.artists.push(tidy(x.text)); }); return; }
    if (/^(Song|Video|Single|Album|EP|Playlist|Artist|Podcast)$/i.test(t)) { out.type = t.toLowerCase(); return; }
    if (!out.artists.length) out.artists.push(...t.split(/\s*(?:,|&| and )\s*/).filter(Boolean)); else if (!out.album) out.album = t;
  });
  return out;
}
function songFromListItem(item) {
  item = item && item.musicResponsiveListItemRenderer ? item.musicResponsiveListItemRenderer : item; if (!item) return null;
  const vid = dig(item, ['playlistItemData', 'videoId']) || (findAll(item.overlay || {}, 'videoId')[0]) || (findAll(item.flexColumns || [], 'videoId')[0]);
  if (!vid || !ID_RE.test(vid)) return null;
  const title = tidy(runsText(flex(item, 0))); if (!title) return null;
  const meta = splitMeta((flex(item, 1) || {}).runs || []);
  if (!meta.dur) { const fx = dig(item, ['fixedColumns', 0, 'musicResponsiveListItemFixedColumnRenderer', 'text']); meta.dur = secs(runsText(fx)); }
  if (!meta.album && flex(item, 2)) meta.album = tidy(runsText(flex(item, 2)));
  const badges = JSON.stringify(item.badges || []), explicit = /MUSIC_EXPLICIT_BADGE/.test(badges);
  return { id: vid, title, artist: meta.artists.join(', '), album: meta.album, dur: meta.dur, cover: bigCover(bestThumb(dig(item, ['thumbnail', 'musicThumbnailRenderer', 'thumbnail']))), explicit, type: meta.type || 'song', year: meta.year };
}
function songFromPanel(p) {
  p = p && p.playlistPanelVideoWrapperRenderer ? dig(p, ['playlistPanelVideoWrapperRenderer', 'primaryRenderer', 'playlistPanelVideoRenderer']) : (p && p.playlistPanelVideoRenderer) || p; if (!p || !p.videoId || !ID_RE.test(p.videoId)) return null;
  const meta = splitMeta((p.longBylineText || p.shortBylineText || {}).runs || []);
  return { id: p.videoId, title: tidy(runsText(p.title)), artist: meta.artists.join(', '), album: meta.album, dur: secs(runsText(p.lengthText)) || meta.dur, cover: bigCover(bestThumb(p.thumbnail)), explicit: /MUSIC_EXPLICIT_BADGE/.test(JSON.stringify(p.badges || [])), type: 'song', year: meta.year };
}
function cardFromTwoRow(r) {
  r = r && r.musicTwoRowItemRenderer ? r.musicTwoRowItemRenderer : r; if (!r) return null;
  const title = tidy(runsText(r.title)), sub = tidy(runsText(r.subtitle)), cover = bigCover(bestThumb(dig(r, ['thumbnailRenderer', 'musicThumbnailRenderer', 'thumbnail'])));
  const w = dig(r, ['navigationEndpoint', 'watchEndpoint']), b = dig(r, ['navigationEndpoint', 'browseEndpoint']), wp = dig(r, ['navigationEndpoint', 'watchPlaylistEndpoint']);
  if (w && w.videoId && ID_RE.test(w.videoId)) return { kind: 'song', id: w.videoId, title, artist: sub.replace(/^(Song|Video)\s*•\s*/i, ''), cover };
  if (b && b.browseId) { const pt = dig(b, ['browseEndpointContextSupportedConfigs', 'browseEndpointContextMusicConfig', 'pageType']) || ''; if (/ARTIST|CHANNEL/.test(pt)) return null; return { kind: /ALBUM/.test(pt) ? 'album' : 'playlist', id: b.browseId, title, sub, cover }; }
  if (wp && wp.playlistId) return { kind: 'playlist', id: 'VL' + wp.playlistId, title, sub, cover };
  return null;
}
function parseSearch(j, type) {
  const items = [], cards = [];
  findAll(j, 'musicResponsiveListItemRenderer').forEach(r => {
    const pt = dig(r, ['navigationEndpoint', 'browseEndpoint', 'browseEndpointContextSupportedConfigs', 'browseEndpointContextMusicConfig', 'pageType']) || '';
    if (type === 'albums' || type === 'playlists') {
      const b = dig(r, ['navigationEndpoint', 'browseEndpoint', 'browseId']); if (!b) return;
      const m = splitMeta((flex(r, 1) || {}).runs || []);
      cards.push({ kind: type === 'albums' ? 'album' : 'playlist', id: b, title: tidy(runsText(flex(r, 0))), sub: tidy(runsText(flex(r, 1))), artist: m.artists.join(', '), cover: bigCover(bestThumb(dig(r, ['thumbnail', 'musicThumbnailRenderer', 'thumbnail']))), year: m.year });
      return;
    }
    if (/ARTIST|ALBUM|PLAYLIST|CHANNEL/.test(pt)) return;
    const s = songFromListItem(r); if (s) items.push(s);
  });
  return type === 'albums' || type === 'playlists' ? cards : items;
}
function parseHome(j) {
  const shelves = [];
  findAll(j, 'musicCarouselShelfRenderer').forEach(sh => {
    const title = tidy(runsText(dig(sh, ['header', 'musicCarouselShelfBasicHeaderRenderer', 'title'])));
    const songs = [], cards = [];
    (sh.contents || []).forEach(c => { if (c.musicResponsiveListItemRenderer) { const s = songFromListItem(c); if (s) songs.push(s); } else if (c.musicTwoRowItemRenderer) { const x = cardFromTwoRow(c); if (x) (x.kind === 'song' ? songs : cards).push(x.kind === 'song' ? { id: x.id, title: x.title, artist: x.artist, album: '', dur: 0, cover: x.cover, type: 'song' } : x); } });
    if (title && (songs.length || cards.length)) shelves.push({ title, songs, cards });
  });
  return shelves;
}
function parseCollection(j) {
  const tracks = [];
  findAll(j, 'musicResponsiveListItemRenderer').forEach(r => { const s = songFromListItem(r); if (s) tracks.push(s); });
  const hd = findAll(j, 'musicResponsiveHeaderRenderer')[0] || findAll(j, 'musicDetailHeaderRenderer')[0] || {};
  const title = tidy(runsText(hd.title)), sub = tidy(runsText(hd.subtitle)) || tidy(runsText(hd.straplineTextOne));
  const cover = bigCover(bestThumb(dig(hd, ['thumbnail', 'musicThumbnailRenderer', 'thumbnail']) || dig(hd, ['thumbnail', 'croppedSquareThumbnailRenderer', 'thumbnail'])));
  const albumName = /album|single|ep/i.test(sub) ? title : '';
  tracks.forEach(t => { if (!t.cover) t.cover = cover; if (!t.album && albumName) t.album = albumName; });
  return { title, sub, cover, tracks };
}
function parseNext(j) {
  const out = [];
  findAll(j, 'playlistPanelRenderer').forEach(pn => (pn.contents || []).forEach(c => { const s = songFromPanel(c); if (s) out.push(s); }));
  return out;
}
function parseSuggest(j) {
  const out = []; findAll(j, 'searchSuggestionRenderer').forEach(s => { const t = tidy(runsText(dig(s, ['suggestion']))); if (t) out.push(t); });
  return out.filter((x, i, a) => a.indexOf(x) === i).slice(0, 10);
}

/* ------------------------------------------------------------------ search / radio / home through the engines */
const dedupe = a => { const seen = new Set(); return a.filter(x => x && x.id && !seen.has(x.id) && seen.add(x.id)); };

async function pipedSearch(q, env) {
  let last = null;
  for (const base of list(envOf(env).PIPED_INSTANCES, PIPED_DEFAULT).slice(0, 3)) {
    try {
      const r = await timed(base + '/search?q=' + encodeURIComponent(q) + '&filter=music_songs', { headers: { accept: 'application/json', 'user-agent': UA_WEB } }, 5000);
      if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json();
      const items = (j.items || []).map(x => { const m = /[?&]v=([\w-]{11})/.exec(x.url || ''); return m ? { id: m[1], title: tidy(x.title), artist: tidy(String(x.uploaderName || '').replace(/ - Topic$/i, '')), album: '', dur: Number(x.duration) || 0, cover: bigCover(x.thumbnail || ''), type: 'song' } : null; }).filter(Boolean);
      if (items.length) return items;
    } catch (e) { last = e; }
  }
  throw last || new Error('piped search');
}
async function doSearch(q, type, limit, env, engine) {
  type = SEARCH_PARAMS[type] ? type : 'songs';
  const order = engine === 'pipe' && type === 'songs' ? ['pipe', 'it'] : ['it', 'pipe'];
  let last = null;
  for (const how of order) {
    try {
      if (how === 'it') {
        const j = await innertube('search', 'WEB_REMIX', { query: q, params: SEARCH_PARAMS[type] }, await visitorData(env));
        const a = dedupe(parseSearch(j, type)); if (a.length) return a.slice(0, limit);
      } else if (type === 'songs') { return (await pipedSearch(q, env)).slice(0, limit); }
    } catch (e) { last = e; }
  }
  throw last || new Error('no results');
}
async function doNext(id, n, env) {
  const j = await innertube('next', 'WEB_REMIX', { videoId: id, playlistId: 'RDAMVM' + id, isAudioOnly: true, params: 'wAEB', tunerSettingValue: 'AUTOMIX_SETTING_NORMAL' }, await visitorData(env));
  return dedupe(parseNext(j)).filter(s => s.id !== id).slice(0, n);
}
async function doHome(env) {
  const vd = await visitorData(env), j = await innertube('browse', 'WEB_REMIX', { browseId: 'FEmusic_home' }, vd);
  return parseHome(j);
}
async function doBrowse(id, env) {
  if (!/^(MPRE|VL|OLAK|RDCLAK|PL|RD|UC|FEmusic)[\w-]{4,80}$/.test(id)) throw new Error('bad id');
  const j = await innertube('browse', 'WEB_REMIX', { browseId: id }, await visitorData(env));
  return parseCollection(j);
}
async function doSuggest(q, env) {
  const j = await innertube('music/get_search_suggestions', 'WEB_REMIX', { input: q }, await visitorData(env), { timeout: 4000 });
  return parseSuggest(j);
}

/* ------------------------------------------------------------------ cipher deobfuscator (no eval: a tiny interpreter for the three ops) */
async function playerJs() {
  if (memo.player && Date.now() - memo.playerAt < 3 * 3600e3) return memo.player;
  const page = await (await timed(YTM + '/', { headers: { 'user-agent': UA_WEB, cookie: 'SOCS=CAI; CONSENT=YES+1' } }, 7000)).text();
  const m = /"jsUrl":"([^"]+base\.js)"/.exec(page) || /"PLAYER_JS_URL":"([^"]+base\.js)"/.exec(page); if (!m) throw new Error('player js not found');
  const url = new URL(m[1].replace(/\\\//g, '/'), YTM).toString();
  const js = await (await timed(url, { headers: { 'user-agent': UA_WEB } }, 9000)).text();
  memo.player = parsePlayer(js); memo.playerAt = Date.now(); return memo.player;
}
const esc = s => s.replace(/[$]/g, '\\$');
function parsePlayer(js) {
  const sts = (/(?:signatureTimestamp|sts)\s*[:=]\s*(\d{5})/.exec(js) || [])[1] || '';
  const fm = /([\w$]{1,4})\s*=\s*function\(\s*(\w)\s*\)\s*\{\s*\2\s*=\s*\2\.split\(\s*""\s*\)\s*;([\s\S]{10,700}?)return\s+\2\.join\(\s*""\s*\)\s*\}/.exec(js);
  let ops = null;
  if (fm) {
    const steps = fm[3].split(';').map(s => s.trim()).filter(Boolean), objName = (/^([\w$]{1,4})[.[]/.exec(steps.find(s => !/^\w\.(reverse|splice)/.test(s)) || '') || [])[1];
    const od = objName && new RegExp('var\\s+' + esc(objName) + '\\s*=\\s*\\{([\\s\\S]*?)\\};').exec(js), kinds = {};
    if (od) od[1].split(/\},\s*/).forEach(def => { const nm = /^\s*([\w$]+)\s*:\s*function/.exec(def); if (!nm) return; kinds[nm[1]] = /reverse/.test(def) ? 'r' : /splice/.test(def) ? 's' : /%\w+\.length/.test(def) || /\[0\]/.test(def) ? 'w' : ''; });
    ops = steps.map(s => { const mm = /^[\w$]{1,4}\.([\w$]+)\(\s*\w\s*,\s*(\d+)\s*\)$/.exec(s) || /^[\w$]{1,4}\[\"([\w$]+)\"\]\(\s*\w\s*,\s*(\d+)\s*\)$/.exec(s); if (mm) return [kinds[mm[1]] || '', +mm[2]]; if (/reverse\(\)/.test(s)) return ['r', 0]; const sp = /splice\((\d+)\)|slice\((\d+)\)/.exec(s); return sp ? ['s', +(sp[1] || sp[2])] : ['', 0]; });
    if (ops.some(o => !o[0])) ops = null;
  }
  return { sts, ops };
}
function decipher(sig, ops) {
  const a = String(sig).split('');
  for (const [k, n] of ops) { if (k === 'r') a.reverse(); else if (k === 's') a.splice(0, n); else if (k === 'w') { const c = a[0]; a[0] = a[n % a.length]; a[n % a.length] = c; } }
  return a.join('');
}
function fmtUrl(f, player) {
  if (f.url) return f.url;
  const cph = f.signatureCipher || f.cipher; if (!cph) return '';
  const q = new URLSearchParams(cph), u = q.get('url'), s = q.get('s'), sp = q.get('sp') || 'signature';
  if (!u) return ''; if (!s) return u;
  if (!player || !player.ops) throw new Error('cipher');
  return u + '&' + sp + '=' + encodeURIComponent(decipher(s, player.ops));
}

/* ------------------------------------------------------------------ stream resolution */
const isAudio = f => /^audio\//.test(f.mimeType || f.mime || '');
const mimeOf = f => String(f.mimeType || f.mime || '').split(';')[0] || 'audio/mp4';
function pickFormat(fmts, fmt) {
  const a = fmts.filter(f => f.url && isAudio(f)); if (!a.length) return null;
  const want = fmt === 'webm' ? /webm/ : fmt === 'm4a' ? /mp4|m4a/ : null, pool = want ? a.filter(f => want.test(mimeOf(f))) : a, from = pool.length ? pool : a;
  /* auto: AAC (itag 140/141) plays everywhere including Safari; opus is picked only when asked for (fmt=webm) */
  const aac = from.filter(f => /mp4/.test(mimeOf(f))), use = fmt === 'webm' || fmt === 'm4a' ? from : (aac.length ? aac : from);
  return use.slice().sort((x, y) => (Number(y.bitrate) || 0) - (Number(x.bitrate) || 0))[0];
}
async function viaInnerTube(id, o) {
  const vd = o.vd || await visitorData(o.env), errs = [], po = o.po || envOf(o.env).YT_PO_TOKEN || '';
  let player = null;
  for (const name of o.clients || PLAYER_ORDER) {
    try {
      let pl = null; if (CLIENTS[name].cipher) { try { pl = await playerJs(); } catch (_) { pl = null; } }
      const body = { videoId: id, contentCheckOk: true, racyCheckOk: true, playbackContext: { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS', signatureTimestamp: pl && pl.sts ? Number(pl.sts) : undefined } } };
      if (po && CLIENTS[name].cipher) body.serviceIntegrityDimensions = { poToken: po };
      const j = await innertube('player', name, body, vd);
      const st = dig(j, ['playabilityStatus', 'status']); if (st !== 'OK') throw new Error(name + ': ' + st + (dig(j, ['playabilityStatus', 'reason']) ? ' ' + String(j.playabilityStatus.reason).slice(0, 60) : ''));
      const raw = (dig(j, ['streamingData', 'adaptiveFormats']) || []).concat(dig(j, ['streamingData', 'formats']) || []);
      const fm = raw.map(f => { try { const u = fmtUrl(f, pl); return u ? Object.assign({}, f, { url: u + (po && !/[?&]pot=/.test(u) && CLIENTS[name].cipher ? '&pot=' + encodeURIComponent(po) : '') }) : null; } catch (_) { return null; } }).filter(Boolean);
      const f = pickFormat(fm, o.fmt); if (!f) throw new Error(name + ': no audio url');
      player = { engine: 'innertube', client: name, url: f.url, mime: mimeOf(f), itag: f.itag, bitrate: Number(f.bitrate) || 0, len: Number(f.contentLength) || 0, ua: CLIENTS[name].ua, dur: Number(dig(j, ['videoDetails', 'lengthSeconds'])) || 0, hosts: [] };
      break;
    } catch (e) { errs.push(String((e && e.message) || e).slice(0, 90)); }
  }
  if (!player) { const e = new Error('innertube failed'); e.detail = errs; throw e; }
  return player;
}
/* live instance discovery (v157): the public Piped / Invidious lists change weekly, so the healthy ones are asked for (cached 30 min); the built-in lists are the fallback */
async function liveInstances() {
  if (memo.live && Date.now() - memo.liveAt < 30 * 60e3) return memo.live;
  const out = { piped: [], inv: [] };
  await Promise.all([
    (async () => { try { const r = await timed('https://piped-instances.kavin.rocks/', { headers: { accept: 'application/json' } }, 3500); if (r.ok) { const a = await r.json(); out.piped = (Array.isArray(a) ? a : []).filter(x => x && /^https:\/\//.test(x.api_url || '') && (x.uptime_24h == null || x.uptime_24h > 70)).sort((x, y) => (y.uptime_24h || 0) - (x.uptime_24h || 0)).map(x => String(x.api_url).replace(/\/+$/, '')).slice(0, 8); } } catch (_) {} })(),
    (async () => { try { const r = await timed('https://api.invidious.io/instances.json?sort_type=health', { headers: { accept: 'application/json' } }, 3500); if (r.ok) { const a = await r.json(); out.inv = (Array.isArray(a) ? a : []).filter(x => x && x[1] && x[1].api === true && x[1].type === 'https' && /^https:\/\//.test(x[1].uri || '')).map(x => String(x[1].uri).replace(/\/+$/, '')).slice(0, 8); } } catch (_) {} })()
  ]);
  memo.live = out; memo.liveAt = Date.now(); return out;
}
/* first success wins; at most `width` instances are asked at the same time, so a dead instance does not hold the others up */
async function firstOf(tasks, width) {
  const errs = []; let i = 0, done = false;
  return await new Promise(res => {
    let active = 0;
    const next = () => {
      if (done) return;
      if (i >= tasks.length && active === 0) { done = true; return res({ ok: null, errs }); }
      while (active < width && i < tasks.length) {
        const t = tasks[i++]; active++;
        t().then(v => { if (!done) { done = true; res({ ok: v, errs }); } }).catch(er => { errs.push(String((er && er.message) || er).slice(0, 70)); }).finally(() => { active--; next(); });
      }
    };
    next();
  });
}
async function viaPipe(id, o) {
  const errs = [], e = envOf(o.env), live = await liveInstances();
  const ok = b => (memo.badHosts.get(b) || 0) <= Date.now();
  const pipedList = list(e.PIPED_INSTANCES, live.piped.concat(PIPED_DEFAULT)).filter(ok).slice(0, 8);
  const invList = list(e.INVIDIOUS_INSTANCES, live.inv.concat(INVIDIOUS_DEFAULT)).filter(ok).slice(0, 8);
  const bad = (base, er) => { memo.badHosts.set(base, Date.now() + 120e3); return new Error(hostOf(base) + ': ' + String((er && er.message) || er).slice(0, 50)); };
  const pipedTask = base => async () => {
    try {
      const r = await timed(base + '/streams/' + id, { headers: { accept: 'application/json', 'user-agent': UA_WEB } }, 6000);
      if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json();
      /* the raw googlevideo address is tied to the instance's own IP: it is fetched through the instance's media proxy instead, so it works from here */
      const px = /^https:\/\//.test(j.proxyUrl || '') ? String(j.proxyUrl).replace(/\/+$/, '') : '';
      const viaProxy = u => { if (!px) return u; try { const t = new URL(u); if (/googlevideo\.com$/.test(t.hostname)) { t.searchParams.set('host', t.hostname); return px + t.pathname + t.search; } } catch (_) {} return u; };
      const fm = (j.audioStreams || []).map(s => ({ url: s.url, mimeType: s.mimeType || (/opus|webm/i.test(s.format || '') ? 'audio/webm' : 'audio/mp4'), bitrate: s.bitrate, itag: s.itag, contentLength: s.contentLength })).filter(s => /^https:/.test(s.url || ''));
      const f = pickFormat(fm, o.fmt); if (!f) throw new Error('no audio');
      return { engine: 'pipe', client: 'Piped (NewPipe Extractor)', url: viaProxy(f.url), mime: mimeOf(f), itag: f.itag, bitrate: Number(f.bitrate) || 0, len: Number(f.contentLength) || 0, ua: UA_WEB, dur: Number(j.duration) || 0, hosts: [hostOf(base), hostOf(px)].filter(Boolean), via: hostOf(base) };
    } catch (er) { throw bad(base, er); }
  };
  const invTask = base => async () => {
    try {
      const r = await timed(base + '/api/v1/videos/' + id + '?local=true&fields=adaptiveFormats,lengthSeconds', { headers: { accept: 'application/json', 'user-agent': UA_WEB } }, 6000);
      if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json();
      const fm = (j.adaptiveFormats || []).map(s => ({ url: /^\//.test(s.url || '') ? base + s.url : s.url, mimeType: String(s.type || ''), bitrate: Number(s.bitrate) || 0, itag: s.itag, contentLength: s.clen })).filter(s => /^https:/.test(s.url || '') && /^audio\//.test(s.mimeType));
      const f = pickFormat(fm, o.fmt); if (!f) throw new Error('no audio');
      return { engine: 'pipe', client: 'Invidious', url: f.url, mime: mimeOf(f), itag: f.itag, bitrate: Number(f.bitrate) || 0, len: Number(f.contentLength) || 0, ua: UA_WEB, dur: Number(j.lengthSeconds) || 0, hosts: [hostOf(base)], via: hostOf(base) };
    } catch (er) { throw bad(base, er); }
  };
  const a = await firstOf(pipedList.map(pipedTask), 4); if (a.ok) return a.ok; errs.push(...a.errs.slice(0, 3));
  const b = await firstOf(invList.map(invTask), 4); if (b.ok) return b.ok; errs.push(...b.errs.slice(0, 3));
  const er = new Error('newpipe route failed'); er.detail = errs; throw er;
}
function hostOf(u) { try { return new URL(u).hostname; } catch (_) { return ''; } }
const regDomain = h => h.split('.').slice(-2).join('.');

/* engine order for one request. `try` rotates the order so a retry never repeats the route that just failed */
function engineOrder(engine, tryN) {
  const base = engine === 'innertube' ? ['innertube'] : engine === 'pipe' ? ['pipe'] : ['innertube', 'pipe'];
  if (base.length === 2 && tryN % 2 === 1) base.reverse();
  return base;
}
async function resolveStream(id, o) {
  const key = [id, o.engine, o.fmt, o.tryN % 2, o.po ? 'p' : ''].join('|'), hit = memo.urls.get(key);
  if (hit && Date.now() - hit.t < URL_TTL_MS && !o.fresh) return hit.v;
  const errs = []; let got = null;
  for (const eng of engineOrder(o.engine, o.tryN)) {
    try {
      got = eng === 'innertube' ? await viaInnerTube(id, Object.assign({}, o, { clients: o.tryN >= 2 ? PLAYER_ORDER.slice().reverse() : PLAYER_ORDER })) : await viaPipe(id, o);
      break;
    } catch (e) { errs.push((eng === 'innertube' ? 'InnerTube' : 'NewPipe') + ' → ' + ((e.detail && e.detail.join('; ')) || e.message)); }
  }
  if (!got) { const e = new Error('no engine could resolve this song'); e.detail = errs; throw e; }
  memo.urls.set(key, { t: Date.now(), v: got }); if (memo.urls.size > 300) memo.urls.delete(memo.urls.keys().next().value);
  return got;
}

/* only YouTube's own media hosts and the instance that answered may be fetched: a stream address comes from a third party answer */
function allowedAudioHost(host, st) {
  host = String(host || '').toLowerCase(); if (!host || /^[\d.]+$/.test(host) || host.includes(':') || host === 'localhost') return false;
  if (/(^|\.)(googlevideo\.com|youtube\.com|ytimg\.com|googleusercontent\.com)$/.test(host)) return true;
  return (st.hosts || []).some(h => host === h || regDomain(host) === regDomain(h));
}
const safeName = s => String(s || 'song').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'song';

async function handlePlay(request, q, env) {
  const id = q.get('id') || ''; if (!ID_RE.test(id)) return jsonRes({ error: 'bad id' }, 400);
  const engine = ['innertube', 'pipe', 'auto'].includes(q.get('engine')) ? q.get('engine') : 'auto', fmt = ['m4a', 'webm'].includes(q.get('fmt')) ? q.get('fmt') : 'auto', tryN = Math.max(0, Math.min(5, Number(q.get('try')) || 0));
  const o = { engine, fmt, tryN, env, po: (q.get('po') || '').slice(0, 600), vd: (q.get('vd') || '').slice(0, 200), fresh: tryN > 0 };
  let st; try { st = await resolveStream(id, o); } catch (e) { return jsonRes({ error: 'unresolved', detail: (e.detail || [e.message]).slice(0, 5) }, 502); }
  const range = request.headers.get('range'), clientAsked = !!(range && /^bytes=\d*-\d*$/.test(range));
  let res = null, cur = st;
  for (let hop = 0; hop < 4; hop++) {
    let t; try { t = new URL(cur.url); } catch (_) { return jsonRes({ error: 'bad stream url' }, 502); }
    if (t.protocol !== 'https:' || (t.port && t.port !== '443') || t.username || !allowedAudioHost(t.hostname, st)) return jsonRes({ error: 'stream host not allowed' }, 502);
    const h = { accept: '*/*', 'user-agent': st.ua || UA_WEB, range: clientAsked ? range : 'bytes=0-', origin: YTM, referer: YTM + '/' };
    try { res = await timed(t.toString(), { method: request.method, headers: h, redirect: 'manual' }, HEADER_TIMEOUT_MS); } catch (_) { memo.urls.delete([id, engine, fmt, tryN % 2, o.po ? 'p' : ''].join('|')); return jsonRes({ error: 'stream unreachable' }, 502); }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { cur = Object.assign({}, st, { url: new URL(res.headers.get('location'), t).toString() }); continue; }
    break;
  }
  if (!res || (!res.ok && res.status !== 206)) { memo.urls.delete([id, engine, fmt, tryN % 2, o.po ? 'p' : ''].join('|')); return jsonRes({ error: 'stream refused', status: res ? res.status : 0, engine: st.engine, client: st.client }, res && (res.status === 403 || res.status === 404 || res.status === 410) ? res.status : 502); }
  const out = new Headers(), type = mimeOf({ mime: res.headers.get('content-type') || st.mime });
  out.set('content-type', /webm/.test(type) ? 'audio/webm' : /mpeg/.test(type) ? 'audio/mpeg' : 'audio/mp4');
  let status = res.status;
  if (res.status === 206 && !clientAsked) {                      // we asked upstream for bytes=0-; the browser did not ask for a range, so answer a plain 200
    const cr = /\/(\d+)$/.exec(res.headers.get('content-range') || ''); status = 200; if (cr) out.set('content-length', cr[1]);
  } else { ['content-range', 'content-length'].forEach(k => { const v = res.headers.get(k); if (v) out.set(k, v); }); }
  out.set('accept-ranges', 'bytes'); out.set('cache-control', 'private, max-age=1200'); out.set('x-content-type-options', 'nosniff');
  out.set('x-vn-engine', st.engine); out.set('x-vn-client', st.client || ''); out.set('x-vn-bitrate', String(st.bitrate || 0)); out.set('access-control-expose-headers', 'x-vn-engine, x-vn-client, x-vn-bitrate');
  if (q.get('dl') === '1') {
    const ext = /webm/.test(out.get('content-type')) ? 'webm' : 'm4a', nm = safeName(q.get('name')) + '.' + ext;
    out.set('content-disposition', 'attachment; filename="' + nm.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '') + '"; filename*=UTF-8\'\'' + encodeURIComponent(nm));
  }
  return new Response(request.method === 'HEAD' ? null : res.body, { status, headers: out });
}

/* ------------------------------------------------------------------ router */
export async function handleYtm(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, OPTIONS', 'access-control-allow-headers': 'range', 'access-control-max-age': '86400' } });
  if (request.method !== 'GET' && request.method !== 'HEAD') return jsonRes({ ok: false, error: 'GET only' }, 405);
  const q = new URL(request.url).searchParams, a = q.get('a') || 'ping', e = envOf(env);
  try {
    if (a === 'ping') return jsonRes({ ok: true, proxy: 'vn-ytm', engines: ['innertube', 'pipe', 'auto'], clients: PLAYER_ORDER, piped: list(e.PIPED_INSTANCES, PIPED_DEFAULT).length, poToken: !!e.YT_PO_TOKEN });
    if (a === 'play') return await handlePlay(request, q, env);
    const cacheTtl = a === 'home' ? 600 : a === 'resolve' ? 0 : 300, cc = cacheTtl ? 'public, max-age=0, s-maxage=' + cacheTtl + ', stale-while-revalidate=' + cacheTtl * 3 : 'no-store';
    if (a === 'search') {
      const text = tidy(q.get('q')).slice(0, 120); if (text.length < 2) return jsonRes({ ok: false, error: 'bad query' }, 400);
      const type = q.get('t') || 'songs', lim = Math.max(1, Math.min(40, Number(q.get('limit')) || 20));
      const items = await doSearch(text, type, lim, env, q.get('engine') || 'auto'); return jsonRes({ ok: true, type, items }, 200, { 'cache-control': cc });
    }
    if (a === 'suggest') { const text = tidy(q.get('q')).slice(0, 80); if (text.length < 2) return jsonRes({ ok: true, items: [] }); return jsonRes({ ok: true, items: await doSuggest(text, env) }, 200, { 'cache-control': cc }); }
    if (a === 'next') { const id = q.get('id') || ''; if (!ID_RE.test(id)) return jsonRes({ ok: false, error: 'bad id' }, 400); return jsonRes({ ok: true, items: await doNext(id, Math.max(1, Math.min(50, Number(q.get('n')) || 25)), env) }, 200, { 'cache-control': cc }); }
    if (a === 'home') return jsonRes({ ok: true, shelves: await doHome(env) }, 200, { 'cache-control': cc });
    if (a === 'browse') { const r = await doBrowse(q.get('id') || '', env); return jsonRes({ ok: true, ...r }, 200, { 'cache-control': cc }); }
    if (a === 'resolve') {
      const id = q.get('id') || ''; if (!ID_RE.test(id)) return jsonRes({ ok: false, error: 'bad id' }, 400);
      const engine = ['innertube', 'pipe', 'auto'].includes(q.get('engine')) ? q.get('engine') : 'auto', st = await resolveStream(id, { engine, fmt: ['m4a', 'webm'].includes(q.get('fmt')) ? q.get('fmt') : 'auto', tryN: Math.max(0, Math.min(5, Number(q.get('try')) || 0)), env, po: '', vd: '', fresh: q.get('fresh') === '1' });
      return jsonRes({ ok: true, engine: st.engine, client: st.client, via: st.via || '', mime: st.mime, itag: st.itag, bitrate: st.bitrate, bytes: st.len, dur: st.dur });
    }
    return jsonRes({ ok: false, error: 'unknown action' }, 400);
  } catch (err) {
    return jsonRes({ ok: false, error: 'youtube music unavailable', detail: (err && err.detail ? err.detail : [String((err && err.message) || err)]).slice(0, 4) }, 502);
  }
}

export { parseSearch, parseHome, parseNext, parseCollection, parseSuggest, parsePlayer, decipher, pickFormat, engineOrder, allowedAudioHost, splitMeta, songFromListItem, resolveStream, memo as _memo };
