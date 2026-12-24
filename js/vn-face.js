/* =========================================================
   VN Face (v40) — Jarvis's face: cuter, and yours to customise.
   One renderer used everywhere Jarvis appears (floating face, Talk live orb, chat-list contact, AI tab).
   Saved on this device only (localStorage "vnj_face_cfg"). No network, no database.
   Keeps the class names the animation CSS already uses: vnj-eyes, vnj-pupil, vnj-smile, vnj-mouth.
========================================================= */
(function () {
  'use strict';
  if (window.VNFace) return;

  var KEY = 'vnj_face_cfg';
  var THEMES = {
    aurora: ['#4f8cff', '#9b5cff', '#ff6fb5', 'Aurora'],
    sunset: ['#ffb36b', '#ff6f91', '#c86bff', 'Sunset'],
    mint:   ['#5ee7c0', '#4fc3f7', '#7c8cff', 'Mint'],
    candy:  ['#ffa6dc', '#ff8fc8', '#b79bff', 'Candy'],
    ocean:  ['#38bdf8', '#3b82f6', '#6366f1', 'Ocean'],
    latte:  ['#e8bd94', '#c98f66', '#9a6249', 'Latte'],
    night:  ['#7c86a2', '#434b66', '#1f2438', 'Night'],
    opal:   ['#7df9ff', '#b388ff', '#ff8ad8', 'Opal'],
    galaxy: ['#7a6cff', '#3b2aa8', '#140a4a', 'Galaxy'],
    lemon:  ['#fff29a', '#ffd34d', '#ffa94d', 'Lemon'],
    rose:   ['#ff9aa9', '#ff5c7a', '#c2185b', 'Rose'],
    snow:   ['#ffffff', '#f2f4fa', '#cfd5e6', 'Snow'],
    steel:  ['#d6e0f2', '#9fb0cf', '#6d7fa3', 'Steel'],
    moss:   ['#c8f58a', '#7fdc6e', '#2fb27a', 'Moss'],
    fox:    ['#ffbd7a', '#ff8f3f', '#e4621a', 'Ember'],
    cocoa:  ['#e0b184', '#bd8456', '#8c5833', 'Cocoa']
  };
  /* v50: Jarvis can wear a different face. Each species has its own head shape, ears and marks;
     eyes, mouth and accessories still come from the pickers below. [id, label, default colour theme] */
  var SPECIES = [['orb', 'Orb', 'aurora'], ['cat', 'Cat', 'sunset'], ['bear', 'Bear', 'cocoa'], ['panda', 'Panda', 'snow'], ['fox', 'Fox', 'fox'],
                 ['bunny', 'Bunny', 'candy'], ['robot', 'Robot', 'steel'], ['alien', 'Alien', 'moss'], ['owl', 'Owl', 'latte'], ['ghost', 'Ghost', 'opal']];
  var EYES = [['round', 'Round'], ['sparkle', 'Sparkle'], ['happy', 'Happy'], ['sleepy', 'Sleepy'], ['heart', 'Heart'], ['wink', 'Wink']];
  var MOUTHS = [['smile', 'Smile'], ['grin', 'Grin'], ['cat', 'Kitty'], ['tiny', 'Tiny'], ['tongue', 'Tongue']];
  var ACCS = [['none', 'None'], ['cat', 'Cat ears'], ['bunny', 'Bunny'], ['bow', 'Bow'], ['headphones', 'Headphones'], ['halo', 'Halo'], ['glasses', 'Glasses'], ['crown', 'Crown'], ['flower', 'Flower'], ['antenna', 'Antenna'], ['star', 'Star']];
  var DEF = { species: 'orb', theme: 'aurora', eyes: 'round', mouth: 'smile', acc: 'none', blush: true, name: 'Assistant' };
  var uid = 0;

  function read() {
    var c = {}; try { c = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { c = {}; }
    var o = {}; for (var k in DEF) o[k] = c[k] == null ? DEF[k] : c[k];
    if (!THEMES[o.theme]) o.theme = DEF.theme;
    if (!SPECIES.some(function (x) { return x[0] === o.species; })) o.species = DEF.species;
    if (!EYES.some(function (x) { return x[0] === o.eyes; })) o.eyes = DEF.eyes;
    if (!MOUTHS.some(function (x) { return x[0] === o.mouth; })) o.mouth = DEF.mouth;
    if (!ACCS.some(function (x) { return x[0] === o.acc; })) o.acc = DEF.acc;
    o.blush = o.blush !== false; o.name = String(o.name || 'Assistant').replace(/[<>&"']/g, '').slice(0, 14) || 'Assistant';
    return o;
  }

  var INK = '#1b1f3a';
  var CUR_INK = INK;
  function eyes(kind) {
    var L = 22.5, R = 41.5, y = 34;
    if (kind === 'happy') {
      return '<g class="vnj-eyes"><path d="M17.5 35 Q22.5 28 27.5 35" fill="none" stroke="' + CUR_INK + '" stroke-width="3.2" stroke-linecap="round"/><path d="M36.5 35 Q41.5 28 46.5 35" fill="none" stroke="' + CUR_INK + '" stroke-width="3.2" stroke-linecap="round"/></g>';
    }
    if (kind === 'sleepy') {
      return '<g class="vnj-eyes"><path d="M17.5 33 Q22.5 40 27.5 33 Z" fill="' + CUR_INK + '"/><path d="M36.5 33 Q41.5 40 46.5 33 Z" fill="' + CUR_INK + '"/><path d="M17 33 H28 M36 33 H47" stroke="' + CUR_INK + '" stroke-width="2.4" stroke-linecap="round"/></g>';
    }
    if (kind === 'heart') {
      var hp = function (cx) { return '<path d="M' + cx + ' 39.5 C' + (cx - 8) + ' 33 ' + (cx - 4.6) + ' 27.4 ' + cx + ' 31.6 C' + (cx + 4.6) + ' 27.4 ' + (cx + 8) + ' 33 ' + cx + ' 39.5 Z" fill="#ff3d77"/><ellipse cx="' + (cx - 2.4) + '" cy="32.2" rx="1.3" ry=".8" fill="#fff" opacity=".85" transform="rotate(-30 ' + (cx - 2.4) + ' 32.2)"/>'; };
      return '<g class="vnj-eyes">' + hp(L) + hp(R) + '</g>';
    }
    if (kind === 'wink') {
      return '<g class="vnj-eyes"><path d="M17.5 35 Q22.5 28 27.5 35" fill="none" stroke="' + CUR_INK + '" stroke-width="3.2" stroke-linecap="round"/><g class="vnj-pupil"><ellipse cx="' + R + '" cy="' + y + '" rx="4.6" ry="6" fill="' + CUR_INK + '"/><circle cx="' + (R + 1.6) + '" cy="' + (y - 2.5) + '" r="2" fill="#fff"/><circle cx="' + (R - 1.6) + '" cy="' + (y + 2.6) + '" r="1" fill="#fff" opacity=".85"/></g></g>';
    }
    var hl = kind === 'sparkle'
      ? function (cx, cy) { return '<path d="M' + cx + ' ' + (cy - 2.6) + ' L' + (cx + .8) + ' ' + (cy - .8) + ' L' + (cx + 2.6) + ' ' + cy + ' L' + (cx + .8) + ' ' + (cy + .8) + ' L' + cx + ' ' + (cy + 2.6) + ' L' + (cx - .8) + ' ' + (cy + .8) + ' L' + (cx - 2.6) + ' ' + cy + ' L' + (cx - .8) + ' ' + (cy - .8) + ' Z" fill="#fff"/>'; }
      : function (cx, cy) { return '<circle cx="' + cx + '" cy="' + cy + '" r="1.9" fill="#fff"/>'; };
    function eye(cx) {
      return '<g class="vnj-pupil"><ellipse cx="' + cx + '" cy="' + y + '" rx="4.5" ry="5.9" fill="' + CUR_INK + '"/>' + hl(cx + 1.5, y - 2.4) +
        '<circle cx="' + (cx - 1.6) + '" cy="' + (y + 2.6) + '" r=".95" fill="#fff" opacity=".85"/></g>';
    }
    return '<g class="vnj-eyes">' + eye(L) + eye(R) + '</g>';
  }
  function mouth(kind) {
    var smile, open = '<ellipse class="vnj-mouth" cx="32" cy="46" rx="5.6" ry="4.2" fill="' + CUR_INK + '"/><ellipse class="vnj-mouth" cx="32" cy="48" rx="3" ry="1.6" fill="#ff7a9c"/>';
    if (kind === 'tiny') return '<path class="vnj-smile" d="M28.6 44.4 Q32 47.6 35.4 44.4" fill="none" stroke="' + CUR_INK + '" stroke-width="2.4" stroke-linecap="round"/>';
    if (kind === 'tongue') return '<path class="vnj-smile" d="M25 43 Q32 51 39 43 Z" fill="' + CUR_INK + '" stroke="' + CUR_INK + '" stroke-width="1.6" stroke-linejoin="round"/><path d="M29 47 Q32 52.6 35 47 Q32 45.6 29 47 Z" fill="#ff6f97"/>';
    if (kind === 'cat') smile = '<path class="vnj-smile" d="M25.5 44 Q28.7 48.6 32 44 Q35.3 48.6 38.5 44" fill="none" stroke="' + CUR_INK + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>';
    else if (kind === 'grin') smile = '<path class="vnj-smile" d="M24.5 43 Q32 53 39.5 43 Z" fill="' + CUR_INK + '" stroke="' + CUR_INK + '" stroke-width="1.6" stroke-linejoin="round"/>';
    else smile = '<path class="vnj-smile" d="M26 44 Q32 49.5 38 44" fill="none" stroke="' + CUR_INK + '" stroke-width="2.6" stroke-linecap="round"/>';
    return smile + open;
  }
  function back(acc, c1, c3) {
    if (acc === 'cat') return '<path d="M10 24 L12 6 L27 13 Z" fill="' + c3 + '"/><path d="M54 24 L52 6 L37 13 Z" fill="' + c3 + '"/><path d="M14.5 19 L15.5 10.5 L22.5 14 Z" fill="#ffb3cf"/><path d="M49.5 19 L48.5 10.5 L41.5 14 Z" fill="#ffb3cf"/>';
    if (acc === 'bunny') return '<g transform="rotate(-14 22 22)"><ellipse cx="22" cy="12" rx="5.6" ry="12" fill="' + c3 + '"/><ellipse cx="22" cy="13" rx="2.8" ry="8.4" fill="#ffb3cf"/></g><g transform="rotate(14 42 22)"><ellipse cx="42" cy="12" rx="5.6" ry="12" fill="' + c3 + '"/><ellipse cx="42" cy="13" rx="2.8" ry="8.4" fill="#ffb3cf"/></g>';
    return '';
  }
  function front(acc) {
    if (acc === 'bow') return '<g transform="translate(47 12) rotate(14)"><path d="M0 0 L-9 -6 L-9 6 Z" fill="#ff5c93"/><path d="M0 0 L9 -6 L9 6 Z" fill="#ff5c93"/><circle r="3" fill="#ff86ad"/><circle r="1" cx="-1" cy="-1" fill="#fff" opacity=".6"/></g>';
    if (acc === 'headphones') return '<path d="M8.5 36 A23.5 23.5 0 0 1 55.5 36" fill="none" stroke="' + INK + '" stroke-width="3.4" stroke-linecap="round"/><rect x="4.5" y="31" width="8" height="14" rx="4" fill="' + INK + '"/><rect x="51.5" y="31" width="8" height="14" rx="4" fill="' + INK + '"/><rect x="6.3" y="33" width="2.4" height="6" rx="1.2" fill="#fff" opacity=".35"/><rect x="53.3" y="33" width="2.4" height="6" rx="1.2" fill="#fff" opacity=".35"/>';
    if (acc === 'halo') return '<ellipse cx="32" cy="7" rx="12" ry="3.4" fill="none" stroke="#ffd86b" stroke-width="2.6"/><ellipse cx="32" cy="6.4" rx="12" ry="3.4" fill="none" stroke="#fff" stroke-width=".8" opacity=".6"/>';
    if (acc === 'glasses') return '<g fill="rgba(255,255,255,.14)" stroke="' + INK + '" stroke-width="1.9"><circle cx="22.5" cy="34" r="8.4"/><circle cx="41.5" cy="34" r="8.4"/></g><path d="M30.9 33.5 Q32 32 33.1 33.5" fill="none" stroke="' + INK + '" stroke-width="1.9" stroke-linecap="round"/>';
    if (acc === 'flower') return '<g transform="translate(46 11)"><g fill="#ff9ec7"><circle cx="0" cy="-4" r="3.2"/><circle cx="3.8" cy="-1.2" r="3.2"/><circle cx="2.4" cy="3.2" r="3.2"/><circle cx="-2.4" cy="3.2" r="3.2"/><circle cx="-3.8" cy="-1.2" r="3.2"/></g><circle r="2.6" fill="#ffe27a"/></g>';
    if (acc === 'antenna') return '<path d="M32 10 Q31 5 34 2.6" fill="none" stroke="' + INK + '" stroke-width="2" stroke-linecap="round"/><circle cx="34.4" cy="2.8" r="2.8" fill="#ff5c93"/><circle cx="33.6" cy="2" r=".9" fill="#fff" opacity=".8"/>';
    if (acc === 'star') return '<path transform="translate(46 10)" d="M0 -6.5 L1.9 -2 L6.6 -1.8 L2.9 1.1 L4.1 5.8 L0 3.2 L-4.1 5.8 L-2.9 1.1 L-6.6 -1.8 L-1.9 -2 Z" fill="#ffd34d" stroke="#e0a800" stroke-width=".8" stroke-linejoin="round"/>';
    if (acc === 'crown') return '<path d="M20 15 L22 4 L27 10 L32 2 L37 10 L42 4 L44 15 Z" fill="#ffd34d" stroke="#e0a800" stroke-width="1" stroke-linejoin="round"/><circle cx="22" cy="4.6" r="1.5" fill="#ff6fb5"/><circle cx="32" cy="2.8" r="1.6" fill="#6fb7ff"/><circle cx="42" cy="4.6" r="1.5" fill="#ff6fb5"/>';
    return '';
  }

  /* ---- species ---- */
  var PINK = '#ffb3cf';
  function speciesBack(sp, t) {
    var c1 = t[0], c3 = t[2];
    if (sp === 'cat') return '<path d="M10 25 L11 5 L28 13 Z" fill="' + c3 + '"/><path d="M54 25 L53 5 L36 13 Z" fill="' + c3 + '"/><path d="M14.5 19 L15 10.5 L23 14 Z" fill="' + PINK + '"/><path d="M49.5 19 L49 10.5 L41 14 Z" fill="' + PINK + '"/>';
    if (sp === 'bear') return '<circle cx="13" cy="14" r="8.6" fill="' + c3 + '"/><circle cx="51" cy="14" r="8.6" fill="' + c3 + '"/><circle cx="13" cy="14.4" r="4.4" fill="#ffe2cc" opacity=".9"/><circle cx="51" cy="14.4" r="4.4" fill="#ffe2cc" opacity=".9"/>';
    if (sp === 'panda') return '<circle cx="12.5" cy="14" r="8.8" fill="#1b1f3a"/><circle cx="51.5" cy="14" r="8.8" fill="#1b1f3a"/>';
    if (sp === 'fox') return '<path d="M8 28 L9 2 L30 14 Z" fill="' + c3 + '"/><path d="M56 28 L55 2 L34 14 Z" fill="' + c3 + '"/><path d="M13 21 L13.6 9 L23 14.4 Z" fill="#fff3e3"/><path d="M51 21 L50.4 9 L41 14.4 Z" fill="#fff3e3"/>';
    if (sp === 'bunny') return '<g transform="rotate(-10 22 24)"><ellipse cx="21" cy="14" rx="5.6" ry="11" fill="' + c1 + '"/><ellipse cx="21" cy="15" rx="2.8" ry="7.6" fill="' + PINK + '"/></g><g transform="rotate(10 42 24)"><ellipse cx="43" cy="14" rx="5.6" ry="11" fill="' + c1 + '"/><ellipse cx="43" cy="15" rx="2.8" ry="7.6" fill="' + PINK + '"/></g>';
    if (sp === 'robot') return '<rect x="2.5" y="29" width="8" height="15" rx="4" fill="' + c3 + '"/><rect x="53.5" y="29" width="8" height="15" rx="4" fill="' + c3 + '"/><path d="M32 12 V5" stroke="' + c3 + '" stroke-width="2.4" stroke-linecap="round"/><circle cx="32" cy="4" r="3.2" fill="#ff5c7a"/><circle cx="31" cy="3" r="1" fill="#fff" opacity=".8"/>';
    if (sp === 'alien') return '<path d="M23 11 Q18 4 13 3.5 M41 11 Q46 4 51 3.5" fill="none" stroke="' + c3 + '" stroke-width="2.2" stroke-linecap="round"/><circle cx="12.6" cy="3.6" r="3" fill="' + c1 + '" stroke="' + c3 + '" stroke-width="1.2"/><circle cx="51.4" cy="3.6" r="3" fill="' + c1 + '" stroke="' + c3 + '" stroke-width="1.2"/>';
    if (sp === 'owl') return '<path d="M11 20 L7 3 L25 12 Z" fill="' + c3 + '"/><path d="M53 20 L57 3 L39 12 Z" fill="' + c3 + '"/>';
    return '';
  }
  function head(sp, fill, stroke) {
    var a = (fill ? ' fill="' + fill + '"' : ' fill="none"') + (stroke ? ' stroke="' + stroke + '" stroke-width="1.4"' : '');
    if (sp === 'robot') return '<rect x="7" y="11" width="50" height="49" rx="15"' + a + '/>';
    if (sp === 'ghost') return '<path d="M7 36 C7 19 17 9 32 9 C47 9 57 19 57 36 L57 57 Q54 62 50 57 Q46.5 52.5 43 57.5 Q39.5 62.5 36 57.5 Q32 52 28 57.5 Q24.5 62.5 21 57.5 Q17.5 52.5 14 57 Q10 62 7 57 Z"' + a + '/>';
    if (sp === 'alien') return '<path d="M32 7 C48 7 59 20 59 35 C59 50 47 61 32 61 C17 61 5 50 5 35 C5 20 16 7 32 7 Z"' + a + '/>';
    return '<circle cx="32" cy="35" r="26"' + a + '/>';
  }
  function speciesMarks(sp, t) {
    var c3 = t[2];
    if (sp === 'cat') return '<path d="M30.2 40 H33.8 L32 42.2 Z" fill="#ff7aa5"/><g stroke="' + INK + '" stroke-width="1.1" stroke-linecap="round" opacity=".45"><path d="M6.5 40 L15 41.4 M6 45.5 L15 44.6 M57.5 40 L49 41.4 M58 45.5 L49 44.6"/></g>';
    if (sp === 'bear') return '<ellipse cx="32" cy="46" rx="10.5" ry="8" fill="#fff1e2" opacity=".92"/><ellipse cx="32" cy="42" rx="3.4" ry="2.4" fill="' + INK + '"/>';
    if (sp === 'panda') return '<ellipse cx="32" cy="42.6" rx="3.3" ry="2.3" fill="' + INK + '"/>';
    if (sp === 'fox') return '<path d="M6.5 38 Q19 40 25 51 Q13 56 8 48.5 Z" fill="#fff6ea"/><path d="M57.5 38 Q45 40 39 51 Q51 56 56 48.5 Z" fill="#fff6ea"/><ellipse cx="32" cy="41.4" rx="3" ry="2.2" fill="' + INK + '"/>';
    if (sp === 'bunny') return '<path d="M30.3 40.2 H33.7 L32 42.2 Z" fill="#ff7aa5"/><rect x="29.4" y="49" width="2.5" height="3.8" rx="1" fill="#fff"/><rect x="32.1" y="49" width="2.5" height="3.8" rx="1" fill="#fff"/>';
    if (sp === 'robot') return '<rect x="12" y="21" width="40" height="30" rx="12" fill="#141a36"/><rect x="12" y="21" width="40" height="30" rx="12" fill="none" stroke="rgba(125,249,255,.35)" stroke-width="1"/>';
    if (sp === 'alien') return '<ellipse cx="32" cy="16" rx="2.2" ry="1.2" fill="' + c3 + '" opacity=".5"/><ellipse cx="24.5" cy="19" rx="1.6" ry=".9" fill="' + c3 + '" opacity=".4"/><ellipse cx="39.5" cy="19" rx="1.6" ry=".9" fill="' + c3 + '" opacity=".4"/>';
    return '';
  }
  function eyeBases(sp, t) {
    if (sp === 'panda') return '<ellipse cx="22.5" cy="34.5" rx="8.4" ry="9.8" transform="rotate(14 22.5 34.5)" fill="#1b1f3a"/><ellipse cx="41.5" cy="34.5" rx="8.4" ry="9.8" transform="rotate(-14 41.5 34.5)" fill="#1b1f3a"/><ellipse cx="22.5" cy="34.5" rx="5.8" ry="7.3" fill="#fff"/><ellipse cx="41.5" cy="34.5" rx="5.8" ry="7.3" fill="#fff"/>';
    if (sp === 'owl') return '<circle cx="22.5" cy="34" r="10" fill="#fff" stroke="' + t[2] + '" stroke-width="2"/><circle cx="41.5" cy="34" r="10" fill="#fff" stroke="' + t[2] + '" stroke-width="2"/>';
    return '';
  }

  function svg(_id, cfgIn) {
    var c = cfgIn || read(), t = THEMES[c.theme] || THEMES.aurora, g = 'vnjG' + (++uid) + (_id || ''), sp = c.species || 'orb';
    var robot = sp === 'robot', owl = sp === 'owl';
    var out = '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" data-vnface="1" data-species="' + sp + '"><defs>' +
      '<linearGradient id="' + g + '" x1="10" y1="8" x2="54" y2="62" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="' + t[0] + '"/><stop offset=".55" stop-color="' + t[1] + '"/><stop offset="1" stop-color="' + t[2] + '"/></linearGradient>' +
      '<radialGradient id="' + g + 's" cx="32" cy="24" r="40" gradientUnits="userSpaceOnUse"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></radialGradient></defs>' +
      speciesBack(sp, t) + back(c.acc, t[0], t[2]) +
      head(sp, 'url(#' + g + ')', 'rgba(255,255,255,.4)') +
      head(sp, 'url(#' + g + 's)') +
      '<ellipse cx="22" cy="19" rx="10" ry="5" fill="#fff" opacity=".34" transform="rotate(-24 22 19)"/><circle cx="14.6" cy="26.6" r="1.6" fill="#fff" opacity=".5"/>' +
      speciesMarks(sp, t);
    if (c.blush && !robot && !owl) out += '<ellipse cx="14.8" cy="43" rx="4.4" ry="2.8" fill="#ff8fb8" opacity=".6"/><ellipse cx="49.2" cy="43" rx="4.4" ry="2.8" fill="#ff8fb8" opacity=".6"/>';
    out += eyeBases(sp, t);
    CUR_INK = robot ? '#7df9ff' : INK;
    out += eyes(c.eyes);
    if (owl) out += '<path d="M28.6 41 H35.4 L32 48 Z" fill="#ffb347" stroke="#e08a1a" stroke-width="1" stroke-linejoin="round"/>';
    else out += mouth(c.mouth);
    CUR_INK = INK;
    return out + front(c.acc) + '</svg>';
  }

  /* swap the artwork inside every place Jarvis's face is drawn */
  function refresh() {
    var hosts = document.querySelectorAll('.vnj-face, .vnj-orb, [data-vnface-host]');
    for (var i = 0; i < hosts.length; i++) {
      var h = hosts[i], old = h.querySelector('svg'), tpl = document.createElement('div');
      tpl.innerHTML = svg('r');
      if (old) h.replaceChild(tpl.firstChild, old); else h.insertBefore(tpl.firstChild, h.firstChild);
    }
  }
  function set(patch) {
    var c = read(); for (var k in patch) c[k] = patch[k];
    try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {}
    refresh();
    try { document.dispatchEvent(new CustomEvent('vnface-change', { detail: c })); } catch (e) {}
    return c;
  }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) {} refresh(); try { document.dispatchEvent(new CustomEvent('vnface-change', { detail: read() })); } catch (e) {} }

  /* ---------------- editor sheet ---------------- */
  function chip(group, value, label, on) { return '<button type="button" class="vnn-chip' + (on ? ' on' : '') + '" data-g="' + group + '" data-v="' + value + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + label + '</button>'; }
  function openEditor() {
    var old = document.getElementById('vnnFaceSheet'); if (old) old.remove();
    var draft = read(), orig = read();
    var s = document.createElement('div'); s.id = 'vnnFaceSheet'; s.className = 'vnn-sheet'; s.setAttribute('role', 'dialog'); s.setAttribute('aria-modal', 'true'); s.setAttribute('aria-label', 'Customise ' + draft.name);
    function html() {
      return '<div class="vnn-card"><div class="vnn-handle"></div>' +
        '<div class="vnn-face-prev" data-vnface-host="1">' + svg('p', draft) + '</div>' +
        '<div class="vnn-face-name"><input type="text" maxlength="14" value="' + draft.name + '" aria-label="Name" placeholder="Name"></div>' +
        '<div class="vnn-lab">Face</div><div class="vnn-species" role="radiogroup" aria-label="Face">' + SPECIES.map(function (x) { var on = draft.species === x[0]; return '<button type="button" class="vnn-sp' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-g="species" data-v="' + x[0] + '"><span class="vnn-sp-art">' + svg('sp' + x[0], { species: x[0], theme: x[2], eyes: draft.eyes, mouth: draft.mouth, acc: 'none', blush: draft.blush }) + '</span><span>' + x[1] + '</span></button>'; }).join('') + '</div>' +
        '<div class="vnn-lab">Colour</div><div class="vnn-swatches">' + Object.keys(THEMES).map(function (k) { var t = THEMES[k]; return '<button type="button" class="vnn-sw' + (draft.theme === k ? ' on' : '') + '" data-g="theme" data-v="' + k + '" aria-label="' + t[3] + '" aria-pressed="' + (draft.theme === k) + '" style="background:linear-gradient(135deg,' + t[0] + ',' + t[1] + ' 55%,' + t[2] + ')"></button>'; }).join('') + '</div>' +
        '<div class="vnn-lab">Eyes</div><div class="vnn-chips">' + EYES.map(function (x) { return chip('eyes', x[0], x[1], draft.eyes === x[0]); }).join('') + '</div>' +
        '<div class="vnn-lab">Mouth</div><div class="vnn-chips">' + MOUTHS.map(function (x) { return chip('mouth', x[0], x[1], draft.mouth === x[0]); }).join('') + '</div>' +
        '<div class="vnn-lab">Accessory</div><div class="vnn-chips">' + ACCS.map(function (x) { return chip('acc', x[0], x[1], draft.acc === x[0]); }).join('') + '</div>' +
        '<label class="vnn-switch"><span>Rosy cheeks</span><input type="checkbox" data-blush' + (draft.blush ? ' checked' : '') + '><i></i></label>' +
        '<div class="vnn-actions"><button type="button" class="vnn-ghost" data-act="rand">Surprise me</button><button type="button" class="vnn-ghost" data-act="reset">Reset</button><button type="button" class="vnn-go" data-act="save">Save</button></div></div>';
    }
    function paint(keepFocus) { var v = s.scrollTop; var nameVal = draft.name; s.innerHTML = html(); s.scrollTop = v; }
    paint();
    document.body.appendChild(s);
    requestAnimationFrame(function () { s.classList.add('show'); });
    function close(apply) {
      if (!apply) { try { localStorage.setItem(KEY, JSON.stringify(orig)); } catch (e) {} }
      s.classList.remove('show'); setTimeout(function () { s.remove(); }, 200);
    }
    s.addEventListener('click', function (e) {
      if (e.target === s) return close(false);
      var b = e.target.closest('[data-g],[data-act]'); if (!b) return;
      if (b.dataset.act === 'save') { draft.name = (s.querySelector('.vnn-face-name input').value || 'Assistant').replace(/[<>&"']/g, '').slice(0, 14) || 'Assistant'; set(draft); close(true); try { window.VNNova && VNNova.toast(draft.name + ' looks great!'); } catch (_) {} return; }
      if (b.dataset.act === 'reset') { draft = JSON.parse(JSON.stringify(DEF)); paint(); return; }
      if (b.dataset.act === 'rand') {
        var ks = Object.keys(THEMES); function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
        var spp = pick(SPECIES); draft = { species: spp[0], theme: Math.random() > .5 ? spp[2] : pick(ks), eyes: pick(EYES)[0], mouth: pick(MOUTHS)[0], acc: pick(ACCS)[0], blush: Math.random() > .25, name: draft.name }; paint(); return;
      }
      if (b.dataset.g) { draft.name = s.querySelector('.vnn-face-name input').value || draft.name; draft[b.dataset.g] = b.dataset.v; if (b.dataset.g === 'species') { var sx = SPECIES.filter(function (x) { return x[0] === b.dataset.v; })[0]; if (sx) draft.theme = sx[2]; } paint(); }
    });
    s.addEventListener('change', function (e) { if (e.target.hasAttribute('data-blush')) { draft.name = s.querySelector('.vnn-face-name input').value || draft.name; draft.blush = e.target.checked; paint(); } });
  }

  window.VNFace = { get: read, set: set, reset: reset, svg: svg, refresh: refresh, openEditor: openEditor, THEMES: THEMES, SPECIES: SPECIES };
})();
