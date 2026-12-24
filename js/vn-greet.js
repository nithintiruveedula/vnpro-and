/* v133: festival greeting screens. On the day of a festival (once per festival per year) a full-screen greeting opens with a warm wish,
   floating festival emoji and Share / Continue. Settings > Mood > "Festival greeting screens" turns it off; "Preview all" shows every one.
   Uses VNContext.snapshot().festivals; nothing is sent anywhere. */
(function () {
  'use strict';
  if (window.VNGreet) return;
  var D = document, LS = function () { try { return window.localStorage; } catch (e) { return null; } };
  var get = function (k) { try { return LS().getItem(k); } catch (e) { return null; } }, put = function (k, v) { try { LS().setItem(k, v); } catch (e) {} };
  /* mood colours (a, b, c) mirror the mood themes */
  var G = {
    diwali: ['#ff9a1f', '#d4380d', '#3b0a45'], holi: ['#ff2d95', '#7c4dff', '#00c2ff'], christmas: ['#c62828', '#1b5e20', '#0b1d3a'], eid: ['#0b6e4f', '#0b2a4a', '#1b1464'],
    newyear: ['#ffd76a', '#ff4d79', '#2a1060'], pongal: ['#ffb300', '#ef6c00', '#6a1b9a'], onam: ['#ffe082', '#f4511e', '#1b5e20'], navratri: ['#e91e63', '#ff9800', '#4a148c'],
    ganesh: ['#ffb300', '#e65100', '#880e4f'], independence: ['#ff9933', '#ffffff55', '#138808'], halloween: ['#ff6d00', '#4a148c', '#120022'], lunar: ['#d32f2f', '#ffb300', '#4e0000'],
    hanukkah: ['#1e88e5', '#0d47a1', '#0a1a3a'], spring: ['#66bb6a', '#f48fb1', '#fff59d'], candy: ['#f48fb1', '#ce93d8', '#80deea'], romance: ['#ff4d79', '#c2185b', '#4a0033'],
    lanterns: ['#ffb74d', '#e65100', '#311b92'], golden: ['#ffca28', '#ef6c00', '#4e342e'], sunset: ['#ff8a65', '#d84315', '#4527a0'], calm: ['#80cbc4', '#26a69a', '#1a237e'],
    cosmos: ['#7e57c2', '#311b92', '#0d0221'], campfire: ['#ff7043', '#bf360c', '#1b0a00'], autumn: ['#ff8f00', '#bf360c', '#3e2723'], balloons: ['#42a5f5', '#ec407a', '#ffd54f'],
    bokeh: ['#f48fb1', '#ce93d8', '#90caf9'], rain: ['#4fc3f7', '#0277bd', '#102a43'], notes: ['#7e57c2', '#26c6da', '#1a237e']
  };
  /* key -> [emojis, wish]. {n} = your name. Anything missing falls back to the festival name. */
  var W = {
    diwali: ['🪔✨🎆', 'May the lamps of Diwali light every corner of your life with joy, health and prosperity.'],
    holi: ['🎨💦🌈', 'Wishing you a Holi full of colour, laughter and sweet moments with the people you love.'],
    christmas: ['🎄⭐🎁', 'Merry Christmas! Warm wishes, good food and the people you love close by.'],
    xmaseve: ['🎄🌟', 'Christmas Eve is here. Wishing you a calm, cosy night.'],
    newyear: ['🎉🥂✨', 'Happy New Year! May this year bring you new beginnings, good health and happy surprises.'],
    nye: ['🥂🎆', 'The last night of the year. Thank you for being here. See you in the new one!'],
    eid: ['🌙⭐🕌', 'Eid Mubarak! May Allah bless you and your family with peace, happiness and good health.'],
    ramadan: ['🌙🕌', 'Ramadan Mubarak. Wishing you a blessed month of patience, kindness and peace.'],
    pongal: ['🌾☀️🪁', 'Happy Pongal and Makar Sankranti! May the harvest bring sweetness and the kites carry your dreams high.'],
    sankranti: ['🪁🌾☀️', 'Happy Makar Sankranti and Pongal! Sweet words, sweet days and high-flying kites.'],
    lohri: ['🔥🌾', 'Happy Lohri! May the bonfire warm your heart and the new year bring good harvests.'],
    republic: ['🇮🇳🕊️', 'Happy Republic Day! Proud of our constitution and the freedom it protects.'],
    independence: ['🇮🇳🕊️', 'Happy Independence Day! Wishing you freedom, pride and peace.'],
    onam: ['🏵️🌼🛶', 'Happy Onam! May the pookalam and the sadya bring joy and togetherness to your home.'],
    navratri: ['🪔🌺💃', 'Happy Navratri! Nine nights of devotion, garba and blessings for you and your family.'],
    dussehra: ['🏹🔥', 'Happy Dussehra! May good always win and every difficulty burn away like Ravana.'],
    ganesh: ['🌼🪷🔔', 'Ganpati Bappa Morya! May Lord Ganesha remove every obstacle and bless you with wisdom.'],
    rakhi: ['🧵🎁', 'Happy Raksha Bandhan! To the sibling bond that never breaks.'],
    janmashtami: ['🦚🎶', 'Happy Janmashtami! May Krishna’s flute fill your life with love and joy.'],
    shivratri: ['🔱🌙', 'Om Namah Shivaya. Wishing you a peaceful, blessed Maha Shivratri.'],
    ramnavami: ['🏹🪔', 'Happy Ram Navami! May Lord Rama’s blessings be with you and your family.'],
    ugadi: ['🌿🌸', 'Happy Ugadi and Gudi Padwa! A new year full of sweet, sour and happy days.'],
    tamilny: ['🌺🌿', 'Happy Puthandu, Vishu and Pohela Boishakh! A bright, prosperous new year.'],
    baisakhi: ['🌾🥁', 'Happy Baisakhi! Wishing you a joyful, golden harvest season.'],
    gurunanak: ['🪔🙏', 'Happy Guru Nanak Jayanti. May the Guru’s light guide you towards peace and kindness.'],
    devdiwali: ['🪔🌊', 'Happy Dev Deepawali! May thousands of diyas light up your life.'],
    loykrathong: ['🏮🌕', 'Happy Loy Krathong! Let go of worries and float your wishes.'],
    chhath: ['🌅🙏', 'Happy Chhath Puja! Blessings of the Sun for your health and happiness.'],
    karwachauth: ['🌙💍', 'Happy Karwa Chauth! Wishing you a moonlit evening full of love.'],
    bhaidooj: ['🎁🪔', 'Happy Bhai Dooj! Wishing every brother and sister a lifetime of love.'],
    vasant: ['🌼📚', 'Happy Vasant Panchami! May Saraswati bless you with knowledge and creativity.'],
    hanuman: ['🙏🚩', 'Happy Hanuman Jayanti! Strength, courage and devotion to you.'],
    mahavir: ['🕊️🙏', 'Happy Mahavir Jayanti. Peace, non-violence and kindness for all.'],
    akshaya: ['✨🪙', 'Happy Akshaya Tritiya! May your good fortune never end.'],
    vesak: ['🪷🏮', 'Happy Buddha Purnima. May you find peace and clarity today.'],
    rathyatra: ['🛕🎪', 'Jai Jagannath! Happy Rath Yatra.'],
    gurupurnima: ['🙏📖', 'Happy Guru Purnima! Thank you to every teacher who showed you the way.'],
    naagpanchami: ['🐍🥛', 'Happy Nag Panchami! Blessings and safety to you and your family.'],
    teej: ['🌧️🌿', 'Happy Hariyali Teej! Green fields, swings and joy for you.'],
    youth: ['💪🌟', 'Happy National Youth Day! Arise, awake, and keep going.'],
    netaji: ['🇮🇳⭐', 'Remembering Netaji Subhas Chandra Bose on his Jayanti.'],
    science: ['🔬🚀', 'Happy National Science Day! Stay curious.'],
    womens: ['💐👩', 'Happy Women’s Day! Celebrating every woman who inspires us.'],
    valentine: ['❤️🌹', 'Happy Valentine’s Day! Love, friends and kind words today.'],
    stpatrick: ['☘️🍀', 'Happy St Patrick’s Day! May luck follow you everywhere.'],
    easter: ['🐣🌷', 'Happy Easter! Wishing you a spring full of joy and new beginnings.'],
    aprilfools: ['🤡🎈', 'It’s April Fools’ Day. Be careful what you believe today!'],
    songkran: ['💦🌸', 'Happy Songkran! Splash, laugh and wash away the old year.'],
    earth: ['🌍🌱', 'Happy Earth Day! One small green thing today makes a difference.'],
    labour: ['🛠️🌟', 'Happy Labour Day! Thank you to everyone who works hard.'],
    cinco: ['🎉🌮', '¡Feliz Cinco de Mayo!'],
    mothers: ['💐🤍', 'Happy Mother’s Day! Thank you for everything, Mom.'],
    yoga: ['🧘☀️', 'Happy International Yoga Day! Breathe in, breathe out.'],
    july4: ['🎆🇺🇸', 'Happy Independence Day! Enjoy the fireworks.'],
    canada: ['🍁🇨🇦', 'Happy Canada Day!'],
    bastille: ['🇫🇷🎆', 'Joyeux 14 juillet!'],
    teachers: ['🍎📚', 'Happy Teachers’ Day! Thank you for every lesson.'],
    engineers: ['⚙️💡', 'Happy Engineers’ Day! Keep building things.'],
    oktober: ['🍺🥨', 'Prost! Happy Oktoberfest.'],
    gandhi: ['🕊️🇮🇳', 'Remembering Gandhi Jayanti: truth and non-violence.'],
    halloween: ['🎃👻🦇', 'Happy Halloween! Stay spooky, stay safe.'],
    dead: ['💀🌼', 'Feliz Día de Muertos. Remembering the ones we love.'],
    bonfire: ['🔥🎇', 'Happy Bonfire Night! Stay warm.'],
    childrens: ['🎈🧸', 'Happy Children’s Day! Stay curious and playful.'],
    thanksgiving: ['🦃🍂', 'Happy Thanksgiving! Grateful for you.'],
    hanukkah: ['🕎✨', 'Happy Hanukkah! Eight nights of light and joy.'],
    lunar: ['🏮🧧🐉', 'Happy Lunar New Year! Good fortune and happiness in the year ahead.']
  };
  var ALIAS = { gurpurab: 'gurunanak', national: 'independence', holiday: '' };
  var CURRENT = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function who() { try { return (window.currentProfile && (currentProfile.display_name || currentProfile.username)) || ''; } catch (e) { return ''; } }
  function glyphs(str) { try { return String(str).match(/[\u{1F1E6}-\u{1F1FF}]{2}|\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu) || []; } catch (e) { return Array.from(String(str)).filter(function (c) { return c.trim(); }); } }
  function info(f) {
    var k = ALIAS[f.k] !== undefined ? ALIAS[f.k] : f.k, w = W[k] || ['✨🎉', 'Wishing you a very happy ' + f.name + '!'];
    var cols = G[f.mood] || G.balloons;
    return { k: f.k, name: f.name, emoji: glyphs(w[0]), icon: glyphs(w[0])[0] || '✨', wish: w[1], cols: cols };
  }
  function close() {
    var o = D.getElementById('vnGreet'); if (!o) return;
    o.classList.add('out'); setTimeout(function () { if (o.parentNode) o.parentNode.removeChild(o); }, 260);
    try { D.removeEventListener('keydown', onKey, true); } catch (e) {}
    if (CURRENT && CURRENT.focus) { try { CURRENT.focus(); } catch (e) {} } CURRENT = null;
  }
  function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } }
  function share(g) {
    var n = who(), text = g.emoji.join('') + ' Happy ' + g.name + '! ' + g.wish + (n ? ' - ' + n : '') + ' (sent from VNmessenger)';
    try { if (navigator.share) { navigator.share({ title: g.name, text: text }).catch(function () {}); return; } } catch (e) {}
    try { navigator.clipboard.writeText(text).then(function () { toast('Greeting copied. Paste it in any chat.', 'success'); }); } catch (e) { toast('Could not copy the greeting.'); }
  }
  function toast(m, t) { try { window.showToast(m, t); } catch (e) {} }
  function show(f, o) {
    if (!f) return; var g = info(f); close(); CURRENT = D.activeElement;
    var el = D.createElement('div'); el.id = 'vnGreet'; el.className = 'vng'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', g.name + ' greeting');
    el.style.setProperty('--ga', g.cols[0]); el.style.setProperty('--gb', g.cols[1]); el.style.setProperty('--gc', g.cols[2]);
    var floats = ''; for (var i = 0; i < 12; i++) floats += '<span style="left:' + ((i * 83 + 7) % 100) + '%;animation-delay:' + (-(i * 1.7) % 14).toFixed(1) + 's;animation-duration:' + (11 + (i * 3) % 7) + 's;font-size:' + (18 + (i * 5) % 18) + 'px">' + esc(g.emoji[i % g.emoji.length]) + '</span>';
    var n = who();
    el.innerHTML = '<div class="vng-fl" aria-hidden="true">' + floats + '</div><div class="vng-card"><div class="vng-ic" aria-hidden="true">' + esc(g.icon) + '</div><p class="vng-sm">' + (n ? esc(n) + ', ' : '') + 'today is</p><h2>' + esc(g.name) + '</h2><p class="vng-wish">' + esc(g.wish) + '</p><div class="vng-bt"><button type="button" class="pri" data-a="share">Share greeting</button><button type="button" data-a="close">' + (o && o.preview ? 'Close' : 'Continue') + '</button></div></div>';
    D.body.appendChild(el);
    el.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-a]'); if (!b) { if (e.target === el) close(); return; } if (b.dataset.a === 'share') share(g); else close(); });
    D.addEventListener('keydown', onKey, true);
    setTimeout(function () { var b = el.querySelector('.pri'); if (b) b.focus({ preventScroll: true }); }, 60);
  }
  function list() {
    close(); CURRENT = D.activeElement; var keys = Object.keys(W);
    var el = D.createElement('div'); el.id = 'vnGreet'; el.className = 'vng vng-list'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Festival greetings');
    el.innerHTML = '<div class="vng-card"><h2>Festival greetings</h2><p class="vng-wish">Tap one to preview it.</p><div class="vng-grid">' + keys.map(function (k) { var i = info({ k: k, name: k.charAt(0).toUpperCase() + k.slice(1), mood: '' }); return '<button type="button" data-k="' + esc(k) + '"><span>' + esc(i.icon) + '</span>' + esc(nameOf(k)) + '</button>'; }).join('') + '</div><div class="vng-bt"><button type="button" data-a="close">Close</button></div></div>';
    D.body.appendChild(el);
    el.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('button'); if (!b) { if (e.target === el) close(); return; } if (b.dataset.a === 'close') { close(); return; } if (b.dataset.k) show(lookup(b.dataset.k), { preview: true }); });
    D.addEventListener('keydown', onKey, true);
  }
  var NAMES = { newyear: 'New Year', sankranti: 'Makar Sankranti', republic: 'Republic Day', independence: 'Independence Day', eid: 'Eid', xmaseve: 'Christmas Eve', nye: 'New Year’s Eve', tamilny: 'Tamil · Malayali · Bengali New Year', youth: 'Youth Day', science: 'Science Day', gurunanak: 'Guru Nanak Jayanti', devdiwali: 'Dev Deepawali', loykrathong: 'Loy Krathong', gurupurnima: 'Guru Purnima', rathyatra: 'Rath Yatra', naagpanchami: 'Nag Panchami', teej: 'Hariyali Teej', vasant: 'Vasant Panchami', july4: 'US Independence Day', dead: 'Día de Muertos', netaji: 'Netaji Jayanti', mothers: 'Mother’s Day', womens: 'Women’s Day', childrens: 'Children’s Day', teachers: 'Teachers’ Day', valentine: 'Valentine’s Day', ramnavami: 'Ram Navami', karwachauth: 'Karwa Chauth', bhaidooj: 'Bhai Dooj', akshaya: 'Akshaya Tritiya', mahavir: 'Mahavir Jayanti', hanuman: 'Hanuman Jayanti', shivratri: 'Maha Shivratri', engineers: 'Engineers’ Day', oktober: 'Oktoberfest', stpatrick: 'St Patrick’s Day', aprilfools: 'April Fools’ Day', cinco: 'Cinco de Mayo', gandhi: 'Gandhi Jayanti', earth: 'Earth Day', labour: 'Labour Day', yoga: 'Yoga Day', canada: 'Canada Day', bastille: 'Bastille Day', bonfire: 'Bonfire Night' };
  function nameOf(k) { return NAMES[k] || (k.charAt(0).toUpperCase() + k.slice(1)); }
  var MOOD = { diwali: 'diwali', holi: 'holi', christmas: 'christmas', xmaseve: 'christmas', newyear: 'newyear', nye: 'newyear', eid: 'eid', ramadan: 'eid', pongal: 'pongal', sankranti: 'pongal', onam: 'onam', navratri: 'navratri', ganesh: 'ganesh', halloween: 'halloween', dead: 'halloween', lunar: 'lunar', hanukkah: 'hanukkah', independence: 'independence', republic: 'independence', july4: 'independence', valentine: 'romance', easter: 'spring', gurunanak: 'lanterns', devdiwali: 'lanterns', vesak: 'lanterns', hanuman: 'sunset', chhath: 'sunset', mothers: 'bokeh', womens: 'bokeh', teej: 'rain', songkran: 'rain' };
  function lookup(k) { return { k: k, name: nameOf(k), mood: MOOD[k] || 'balloons' }; }
  function check() {
    if (get('vn_greet') === '0') return;
    try { if (!(window.VNX && VNX.get('x_decor') === true)) return; } catch (e) { return; }
    var VC = window.VNContext; if (!VC || !VC.festivalsOn || !VC.festivalsOn()) return;
    if (!D.getElementById('app') && !D.querySelector('.app-container,#chatList,main')) return;
    if (D.getElementById('vnGreet') || D.querySelector('.call-screen.active,#callScreen.active')) return;
    var snap; try { snap = VC.snapshot(); } catch (e) { return; }
    var yr = new Date().getFullYear(), fs = (snap && snap.festivals || []).filter(function (f) { return f.dist === 0 && !get('vn_greet_' + f.k + '_' + yr) && f.k !== 'holiday'; });
    if (!fs.length) return;
    var f = fs[0]; put('vn_greet_' + f.k + '_' + yr, '1'); show(f);
  }
  var t = 0; function later(ms) { clearTimeout(t); t = setTimeout(check, ms || 4000); }
  D.addEventListener('vn:context', function () { later(1500); });
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', function () { later(5000); }, { once: true }); else later(5000);
  window.VNGreet = { show: function (k) { show(lookup(k), { preview: true }); }, list: list, check: check, close: close };
})();
