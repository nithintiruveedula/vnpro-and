/* =========================================================
   Jarvis core — pure helpers (no DOM, no network), unit-tested in tests/jarvis.test.js
   Loaded in the browser as a classic script (window.VNJarvisCore) and in Node via require().
========================================================= */
(function (root) {
  'use strict';

  var WORD_NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, sixty: 60, half: 0.5 };
  var DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  var DAY_SHORT = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 };
  var PART = { morning: 9, afternoon: 15, evening: 18, tonight: 21, night: 21, noon: 12, midday: 12, midnight: 0 };

  function num(s) { s = String(s).toLowerCase().trim(); if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s); return WORD_NUM[s] != null ? WORD_NUM[s] : NaN; }

  /* -------- time phrases -> a Date (local time) --------
     parseWhen("tell Ravi happy birthday tomorrow at 9am") -> { date, rest:"tell Ravi happy birthday", phrase, atEnd }
     Returns null when no time phrase is found or the moment is already in the past. */
  function parseWhen(input, now) {
    now = now ? new Date(now) : new Date();
    var text = String(input || ''), low = text.toLowerCase(), removed = [];
    var date = null, h = null, mi = 0, mer = null, dayOffset = null, explicitTime = false, rel = null;

    function cut(re) {
      var m = re.exec(low); if (!m) return null;
      removed.push([m.index, m.index + m[0].length]);
      /* blank it out (same length) so later patterns cannot match it again and indexes stay valid */
      low = low.slice(0, m.index) + new Array(m[0].length + 1).join('\u0000') + low.slice(m.index + m[0].length);
      return m;
    }

    /* 1. relative: "in 10 minutes", "in an hour", "in half an hour", "in 2 days" */
    var m = cut(/\b(?:in|after)\s+(half an?|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty five|forty|sixty|\d+(?:\.\d+)?)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|hr|days?|weeks?)\b/);
    if (m) {
      var n = /^half/.test(m[1]) ? 0.5 : num(m[1]); var u = m[2][0] === 's' ? 's' : m[2][0] === 'm' ? 'm' : m[2][0] === 'h' ? 'h' : m[2][0] === 'd' ? 'd' : 'w';
      if (!isNaN(n)) rel = n * ({ s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 }[u]);
    }
    /* 2. day words */
    if (rel == null) {
      if ((m = cut(/\bday after tomorrow\b/))) dayOffset = 2;
      else if ((m = cut(/\btomorrow\b|\btmrw\b|\btmr\b/))) dayOffset = 1;
      else if ((m = cut(/\b(?:today|tonight|this evening|this morning|this afternoon)\b/))) { dayOffset = 0; if (/tonight|evening/.test(m[0])) h = 21 - (/evening/.test(m[0]) ? 3 : 0); else if (/morning/.test(m[0])) h = 9; else if (/afternoon/.test(m[0])) h = 15; }
      else if ((m = cut(/\b(?:on\s+|next\s+|this\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues?|wed|thur?s?|fri|sat)\b/))) {
        var wd = DAYS.indexOf(m[1]); if (wd < 0) wd = DAY_SHORT[m[1]];
        var diff = (wd - now.getDay() + 7) % 7; if (diff === 0) diff = 7;
        dayOffset = diff;
      }
      /* 3. clock time: "at 5pm", "5:30 pm", "at 17:45", "at noon", "at 8" */
      var tm = cut(/\b(?:at\s+|@\s*)?(\d{1,2})(?::|\.)(\d{2})\s*(a\.?m\.?|p\.?m\.?)?(?!\d)/) || cut(/\b(?:at\s+|@\s*)?(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)(?![a-z])/) || cut(/\bat\s+(\d{1,2})(?![\d:.])/);
      if (tm) {
        h = parseInt(tm[1], 10);
        if (tm[2] != null && /^\d{2}$/.test(tm[2])) { mi = parseInt(tm[2], 10); mer = tm[3] || null; }
        else { mer = tm[2] && /[ap]/.test(tm[2]) ? tm[2] : null; }
        if (mer) mer = mer[0] === 'p' ? 'pm' : 'am';
        if (h > 24 || mi > 59) return null;
        explicitTime = true;
      } else if ((tm = cut(/\b(?:at\s+)?(noon|midday|midnight)\b/))) { h = PART[tm[1]]; explicitTime = true; mer = 'x'; }
      else if (h == null && dayOffset != null && (tm = cut(/\b(?:in the |this )?(morning|afternoon|evening|night)\b/))) { h = PART[tm[1]]; }
    }
    if (rel == null && dayOffset == null && !explicitTime) return null;

    if (rel != null) date = new Date(now.getTime() + rel);
    else {
      date = new Date(now); date.setSeconds(0, 0);
      if (dayOffset != null) date.setDate(date.getDate() + dayOffset);
      if (h == null) h = 9;                              // a day with no time means 9 in the morning
      if (mer === 'pm' && h < 12) h += 12;
      else if (mer === 'am' && h === 12) h = 0;
      else if (!mer && explicitTime && h <= 12 && h >= 1 && dayOffset == null) {
        /* "at 5" with no am/pm: the next 5 o'clock, whichever of am/pm comes first */
        var cand = [h % 12, h % 12 + 12].map(function (x) { var d = new Date(now); d.setHours(x, mi, 0, 0); return d; }).filter(function (d) { return d > now; });
        if (cand.length) { date = cand[0]; h = null; }
        else { date.setDate(date.getDate() + 1); h = h % 12; }
      } else if (!mer && explicitTime && h >= 1 && h <= 7 && dayOffset != null) h += 12;   // "tomorrow at 5" means the afternoon
      if (h != null) date.setHours(h, mi, 0, 0);
      if (dayOffset == null && date <= now) date.setDate(date.getDate() + 1);              // a bare time that has passed means tomorrow
    }
    if (!(date > now)) return null;

    /* build the text without the time phrases */
    removed.sort(function (a, b) { return b[0] - a[0]; });
    var rest = text;
    removed.forEach(function (r) { rest = rest.slice(0, r[0]) + ' ' + rest.slice(r[1]); });
    rest = rest.replace(/\s+/g, ' ').replace(/\b(?:at|on|by|for|in|around|about|this|next|the)\s*([.,!?]*)\s*$/i, '$1').replace(/\s+([.,!?])/g, '$1').replace(/[\s,;:-]+$/g, '').replace(/^[\s,;:-]+/, '').trim();
    var firstCut = Math.min.apply(null, removed.map(function (r) { return r[0]; }));
    var atEnd = firstCut >= text.length * 0.5 && text.length - Math.max.apply(null, removed.map(function (r) { return r[1]; })) <= 6;
    return { date: date, rest: rest, atEnd: atEnd };
  }

  /* "5:00 PM today", "tomorrow 9:00 AM", "Fri 23 Oct, 8:30 AM" */
  function formatWhen(date, now) {
    now = now ? new Date(now) : new Date(); date = new Date(date);
    var t = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    var d0 = new Date(now); d0.setHours(0, 0, 0, 0); var d1 = new Date(date); d1.setHours(0, 0, 0, 0);
    var diff = Math.round((d1 - d0) / 86400000);
    if (diff === 0) return t + ' today'; if (diff === 1) return 'tomorrow at ' + t;
    return date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' + t;
  }

  /* -------- yes / no / stop for voice confirmations -------- */
  var YES = /^(?:yes|yeah|yep|yup|sure|ok|okay|go ahead|send it|send|do it|confirm|correct|right|please do|yes please|sounds good|schedule it|affirmative|haan|ha|avunu|aamam)\b/i;
  var NO = /^(?:no|nope|nah|cancel|stop|don'?t|do not|never ?mind|forget it|negative|leave it|nahi|kadu)\b/i;
  var NOW = /\b(?:send (?:it )?now|right now|immediately|now)\b/i;
  var END = /^(?:(?:ok(?:ay)?|that'?s all|thanks?|thank you),? ?)?(?:stop|end|exit|quit|close|goodbye|bye|good ?night|that'?s all|that is all|i'?m done|we'?re done)(?: (?:the )?(?:call|chat|session|talking|listening|jarvis|live))?[.! ]*$/i;
  function yesNo(t) { t = String(t || '').trim().toLowerCase(); if (NOW.test(t) && !NO.test(t)) return 'now'; if (YES.test(t)) return 'yes'; if (NO.test(t)) return 'no'; return null; }
  function wantsEnd(t) { return END.test(String(t || '').trim()); }

  /* -------- speech helpers -------- */
  function plainForSpeech(md) {
    var s = String(md || '');
    s = s.replace(/```[\s\S]*?```/g, ' (code is shown in the chat) ').replace(/`([^`]+)`/g, '$1');
    s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' link ');
    s = s.replace(/^\s{0,3}#{1,6}\s*/gm, '').replace(/^\s*[-*•]\s+/gm, '').replace(/^\s*\d+[.)]\s+/gm, '').replace(/[*_~>|]+/g, '');
    s = s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '');
    return s.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
  }
  /* split into short utterances so speech starts at the first sentence (speech engines also stall on long text) */
  function sentences(text, final) {
    var out = [], buf = String(text || '');
    var re = /[^.!?…।\n]+(?:[.!?…।]+["')\]]*|\n+)/g, m, last = 0;
    while ((m = re.exec(buf))) { out.push(m[0].trim()); last = re.lastIndex; }
    var rest = buf.slice(last);
    if (final && rest.trim()) out.push(rest.trim());
    var chunks = [];
    out.filter(Boolean).forEach(function (s) {
      while (s.length > 190) { var cut = s.lastIndexOf(',', 170); if (cut < 60) cut = s.lastIndexOf(' ', 170); if (cut < 40) cut = 170; chunks.push(s.slice(0, cut + 1).trim()); s = s.slice(cut + 1).trim(); }
      if (s) chunks.push(s);
    });
    return { chunks: chunks, consumed: final ? buf.length : last };
  }

  /* -------- greetings -------- */
  function firstName(profile) {
    var n = String((profile && (profile.display_name || profile.username)) || '').trim().split(/\s+/)[0] || '';
    return n.replace(/^@/, '');
  }
  /* Time slots: 5-8 early morning, 8-12 morning, 12-14 midday, 14-17 afternoon, 17-20 evening, 20-23 night, 23-5 late night. */
  function slotOf(now) {
    var h = now.getHours();
    if (h >= 5 && h < 8) return 'early';
    if (h >= 8 && h < 12) return 'morning';
    if (h >= 12 && h < 14) return 'midday';
    if (h >= 14 && h < 17) return 'afternoon';
    if (h >= 17 && h < 20) return 'evening';
    if (h >= 20 && h < 23) return 'night';
    return 'late';
  }
  var HELLO = {
    early: ['Good morning', '🌅'], morning: ['Good morning', '☀️'], midday: ['Good afternoon', '🌞'],
    afternoon: ['Good afternoon', '🌤️'], evening: ['Good evening', '🌇'], night: ['Good night', '🌙'], late: ['Still up', '🌌']
  };
  var HEADLINES = {
    early: ['Early start — what’s the plan today?', 'The day is just waking up. What shall we begin with?', 'Fresh air, fresh ideas. What’s first?', 'Early bird! How can I help you get ahead?'],
    morning: ['What’s the first thing on your list?', 'Ready for a fresh start?', 'Let’s plan your day together.', 'How may I help you this morning?'],
    midday: ['Midday check-in — need a quick hand?', 'Taking a lunch break? I can keep you company.', 'Halfway through the day. What’s next?', 'How may I help you right now?'],
    afternoon: ['What would make this afternoon easier?', 'Hope your day is going smoothly. Need a hand?', 'Let’s tackle the next thing together.', 'How may I help you this afternoon?'],
    evening: ['How did your day go?', 'Winding down, or building something?', 'Want to wrap up the day together?', 'How may I help you this evening?'],
    night: ['Anything to finish before you rest?', 'Want to plan tomorrow in two minutes?', 'A calm night to think things through.', 'How may I help you tonight?'],
    late: ['It’s late — let’s keep things simple.', 'Quiet hours. What’s on your mind?', 'Burning the midnight oil? One thing at a time.', 'Rest matters too — but I’m here if you need me.']
  };
  var WEEKDAY = ['Slow Sunday — ', 'Monday energy — ', 'Tuesday focus — ', 'Midweek already — ', 'Almost Friday — ', 'Happy Friday — ', 'Saturday vibes — '];

  function greeting(name, now, n) {
    now = now ? new Date(now) : new Date();
    var h = now.getHours(), nm = name ? ' ' + name : '', who = name || 'there', cm = name ? ', ' + name : '';
    var general = [
      'Hi' + nm + ' 👋',
      'Hello' + nm + '!',
      'Hey' + nm + ', how can I help today?',
      'Good to see you' + nm + ' ✨',
      'I’m here whenever you need me' + cm + '.',
      'Ready when you are' + cm + ' 💙',
      'What shall we work on today' + cm + '?',
      'Tap Live voice when you’d rather talk than type.'
    ];
    var day = WEEKDAY[now.getDay()], timePool;
    if (h >= 23 || h < 5) timePool = [
      'Hello' + nm + ', still up? 🌙 I’m here if you need a hand.',
      'Quiet hours, ' + who + ' — want to keep things calm and simple?',
      'Burning the midnight oil, ' + who + '? Let’s solve one thing at a time.',
      'Good night' + nm + '. Don’t forget to rest when you can 🌙',
      'The world is quiet right now, ' + who + '. What’s on your mind?',
      'Late-night check-in' + cm + ': need help planning tomorrow?',
      'Can’t sleep' + cm + '? Tell me what’s keeping you up 🌌',
      'The best ideas arrive late, ' + who + ' — but sleep is an idea too 😴',
      'Night owl mode on' + cm + ' 🦉 What are we making?',
      'Everything can wait until tomorrow, ' + who + ' — or we can sort it now.',
      'Late and quiet, just how focus likes it' + cm + '.',
      'Stars are out' + cm + ' ✨ How can I help?'
    ];
    else if (h < 8) timePool = [
      'Hi' + nm + ', good morning 🌅 You’re up early!',
      'Early bird' + nm + '! 🐦 What are we starting with today?',
      'Good morning' + nm + ' — the day is yours ☀️',
      'Rise and shine' + cm + '! Shall we plan the day?',
      'A calm early morning' + cm + ' — perfect for the first big thing.',
      'Fresh morning, fresh start' + cm + ' 🌤️',
      'Morning' + nm + '! Coffee first, then ideas ☕',
      'Up before the world, ' + who + ' — what’s the plan?',
      'Good morning' + nm + '. Want a quick look at today’s priorities?',
      'First light, first task' + cm + '. What shall it be?',
      'Early start' + cm + '! I’m ready when you are.',
      'Hope you slept well' + cm + ' 🌄'
    ];
    else if (h < 12) timePool = [
      'Hello' + nm + ', good morning ☀️ Ready for a fresh start?',
      'Morning' + nm + '! What’s the first thing on your list?',
      'Hope your morning is off to a lovely start' + cm + ' 🌤️',
      'New day, new possibilities' + cm + '. What can I help with?',
      'Good morning' + nm + '! Want to plan your day together?',
      'A fresh start looks good on you' + cm + ' ✨',
      'Good morning' + nm + ' — coffee, then big ideas ☕',
      'The morning is yours, ' + who + '. Where shall we begin?',
      'Morning momentum' + cm + '! Pick one thing and I’ll help.',
      'Sun’s up, so are we' + cm + ' 🌞',
      'Good morning' + nm + '. Need a summary of your chats first?',
      'Let’s make this morning count' + cm + '.'
    ];
    else if (h < 14) timePool = [
      'Hi' + nm + ', good afternoon 🌞 Taking a lunch break?',
      'Midday check-in' + cm + ': need a quick hand with anything?',
      'Halfway through the day' + cm + ' — what’s next on the list?',
      'Good afternoon' + nm + '! Hope lunch was good 🍽️',
      'Midday already' + cm + '. Want to reset and plan the afternoon?',
      'Take five, ' + who + '. I’ll keep your next thing ready.',
      'Noon already' + cm + '? Let’s make the second half count.',
      'Quick break' + cm + '? Chat with me or just say hi 😊',
      'Good afternoon' + nm + ' — how is the day treating you?',
      'Lunchtime thoughts' + cm + '? I’m all ears.',
      'Sun’s high, energy’s up' + cm + ' ☀️ What shall we do?',
      'A quick win before the afternoon' + cm + '?'
    ];
    else if (h < 17) timePool = [
      'Hello' + nm + ', good afternoon 🌤️ Need a quick break or a hand with something?',
      'Hope your day is going smoothly' + cm + '.',
      'Afternoon check-in' + cm + ': what would make today easier?',
      'You’ve made it this far, ' + who + ' — let’s tackle the next thing.',
      'Need help organising your tasks this afternoon' + cm + '?',
      'Take a breath, ' + who + '. I’m ready when you are.',
      'Afternoon slump' + cm + '? A quick chat might help ☕',
      'Good afternoon' + nm + '! One thing at a time and the day is done.',
      'Still plenty of day left' + cm + '. Where do we focus?',
      'Hi' + nm + ' — want a recap of your unread chats?',
      'The afternoon is a good time to finish things' + cm + '.',
      'Almost there' + cm + ' 💪 What can I take off your plate?'
    ];
    else if (h < 20) timePool = [
      'Hi' + nm + ', good evening 🌇 How did your day go?',
      'Evening' + nm + '! Want to catch up or plan what’s next?',
      'Hope you’ve found a little time for yourself' + cm + ' 💜',
      'Winding down or still building something, ' + who + '?',
      'Good evening' + nm + '. I can help you wrap up the day.',
      'What’s one thing you’d like to get done before the day ends' + cm + '?',
      'Golden hour' + cm + ' 🌅 Perfect time to reflect or plan.',
      'The day is nearly done, ' + who + ' — proud of anything today?',
      'Evening' + nm + '. Music, chats, or something new?',
      'Good evening' + nm + '! Shall we sort tomorrow’s to-do list?',
      'Time to slow down a little' + cm + ' 🌆',
      'Dinner plans' + cm + '? I can help you pick or just chat 🍲'
    ];
    else timePool = [
      'Hello' + nm + ', good night 🌙 Anything you want to finish before resting?',
      'It’s getting late' + cm + ' — want to make a quick plan for tomorrow?',
      'Hope you can end the day on a peaceful note' + cm + '.',
      'Night-time check-in' + cm + ': anything on your mind?',
      'You’ve done enough for today, ' + who + '. Rest matters too 💙',
      'Ready to wrap things up' + cm + '?',
      'Calm night' + cm + ' ✨ Want a little wind-down chat?',
      'Good night' + nm + ' — shall I set a reminder for the morning?',
      'The day is done, ' + who + '. How are you feeling about it?',
      'Cosy night in' + cm + '? Tell me what you’re up to 🌃',
      'Stars are out' + cm + ' 🌟 What’s on your mind tonight?',
      'Before you rest' + cm + ': anything I should remember for tomorrow?'
    ];
    var weekday = [day + 'hi' + nm + '! 👋', day + 'what are we doing today' + cm + '?'];
    var pool = timePool.concat(general, weekday);
    return pool[((Number(n) || 0) % pool.length + pool.length) % pool.length];
  }

  /* Heading for the Jarvis home screen: { hello: "Good evening, Nithin", emoji, headline, slot }. */
  function homeGreeting(name, now, n) {
    now = now ? new Date(now) : new Date();
    var slot = slotOf(now), hl = HEADLINES[slot], hi = HELLO[slot];
    var idx = (n == null) ? Math.floor(now.getTime() / 1800000) : Number(n) || 0;
    var hello = hi[0] + (name ? ', ' + name : '');
    if (slot === 'late') hello = name ? 'Still up, ' + name + '?' : 'Still up?';
    return { hello: hello, emoji: hi[1], headline: hl[((idx % hl.length) + hl.length) % hl.length], slot: slot };
  }

  var API = { parseWhen: parseWhen, formatWhen: formatWhen, yesNo: yesNo, wantsEnd: wantsEnd, plainForSpeech: plainForSpeech, sentences: sentences, firstName: firstName, greeting: greeting, homeGreeting: homeGreeting, slotOf: slotOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.VNJarvisCore = API;
})(typeof window !== 'undefined' ? window : globalThis);
