/* VNmessenger v45: interface language (English, Hindi, Telugu, Tamil).
   One central table of user-facing strings for the main screens. English is the source text in the page; this
   layer swaps in a translation when a language is chosen (Settings > Appearance > Language). Text that people
   write (messages, names, bios) is never touched. Translations should be reviewed by a native speaker. */
(function () {
  'use strict';
  var KEY = 'vn_ui_lang', LANGS = { hi: 0, te: 1, ta: 2 }, T = {
    /* en: [hi, te, ta] */
    'Friends': ['दोस्त', 'స్నేహితులు', 'நண்பர்கள்'], 'Hub': ['हब', 'హబ్', 'ஹப்'], 'Music': ['संगीत', 'సంగీతం', 'இசை'],
    'Chats': ['चैट', 'చాట్‌లు', 'அரட்டைகள்'], 'People': ['लोग', 'వ్యక్తులు', 'நபர்கள்'], 'AI': ['एआई', 'AI', 'AI'],
    'Settings': ['सेटिंग्स', 'సెట్టింగ్‌లు', 'அமைப்புகள்'], 'Together': ['साथ में', 'కలిసి', 'சேர்ந்து'], 'Find': ['खोजें', 'కనుగొను', 'தேடு'],
    'Username': ['उपयोगकर्ता नाम', 'వినియోగదారు పేరు', 'பயனர்பெயர்'], 'Password': ['पासवर्ड', 'పాస్‌వర్డ్', 'கடவுச்சொல்'],
    'Display name': ['प्रदर्शित नाम', 'ప్రదర్శన పేరు', 'காட்சிப் பெயர்'], 'Login': ['लॉग इन', 'లాగిన్', 'உள்நுழை'],
    'Create account': ['खाता बनाएँ', 'ఖాతా సృష్టించండి', 'கணக்கை உருவாக்கு'],
    'Enter username': ['उपयोगकर्ता नाम दर्ज करें', 'వినియోగదారు పేరు నమోదు చేయండి', 'பயனர்பெயரை உள்ளிடவும்'],
    'Enter password': ['पासवर्ड दर्ज करें', 'పాస్‌వర్డ్ నమోదు చేయండి', 'கடவுச்சொல்லை உள்ளிடவும்'],
    'Your display name': ['आपका प्रदर्शित नाम', 'మీ ప్రదర్శన పేరు', 'உங்கள் காட்சிப் பெயர்'],
    'By continuing you agree to the': ['जारी रखकर आप सहमत होते हैं', 'కొనసాగించడం ద్వారా మీరు అంగీకరిస్తున్నారు', 'தொடர்வதன் மூலம் நீங்கள் ஒப்புக்கொள்கிறீர்கள்'],
    'Terms': ['शर्तें', 'నిబంధనలు', 'விதிமுறைகள்'], 'Privacy Policy': ['गोपनीयता नीति', 'గోప్యతా విధానం', 'தனியுரிமைக் கொள்கை'],
    'Skip to content': ['सामग्री पर जाएँ', 'కంటెంట్‌కు వెళ్లండి', 'உள்ளடக்கத்திற்குச் செல்'],
    'Search chats...': ['चैट खोजें...', 'చాట్‌లను శోధించండి...', 'அரட்டைகளைத் தேடு...'],
    'Message...': ['संदेश...', 'సందేశం...', 'செய்தி...'], 'Message Jarvis...': ['Jarvis को संदेश...', 'Jarvis కు సందేశం...', 'Jarvisக்கு செய்தி...'],
    'Search message text...': ['संदेश में खोजें...', 'సందేశాల్లో శోధించండి...', 'செய்தியில் தேடு...'],
    'Start new conversation': ['नई बातचीत शुरू करें', 'కొత్త సంభాషణ ప్రారంభించండి', 'புதிய உரையாடலைத் தொடங்கு'],
    'Select a conversation': ['बातचीत चुनें', 'సంభాషణను ఎంచుకోండి', 'உரையாடலைத் தேர்ந்தெடுக்கவும்'],
    'New chat': ['नई चैट', 'కొత్త చాట్', 'புதிய அரட்டை'], 'Calling...': ['कॉल हो रहा है...', 'కాల్ చేస్తోంది...', 'அழைக்கிறது...'],
    'Bio': ['परिचय', 'పరిచయం', 'அறிமுகம்'], 'Upload a photo': ['फ़ोटो अपलोड करें', 'ఫోటో అప్‌లోడ్ చేయండి', 'புகைப்படத்தை பதிவேற்று'],
    'Light': ['हल्का', 'లైట్', 'வெளிச்சம்'], 'Dark': ['गहरा', 'డార్క్', 'இருண்ட'], 'Glass': ['ग्लास', 'గ్లాస్', 'கண்ணாடி'], 'System': ['सिस्टम', 'సిస్టమ్', 'கணினி'],
    'Dismiss': ['हटाएँ', 'మూసివేయి', 'மூடு'], 'Explain': ['समझाएँ', 'వివరించు', 'விளக்கு'], 'Write': ['लिखें', 'రాయి', 'எழுது'],
    'Ideas': ['विचार', 'ఆలోచనలు', 'யோசனைகள்'], 'Translate': ['अनुवाद', 'అనువదించు', 'மொழிபெயர்'], 'Step by step': ['चरण दर चरण', 'దశలవారీగా', 'படிப்படியாக'],
    'Cancel': ['रद्द करें', 'రద్దు చేయి', 'ரத்துசெய்'], 'OK': ['ठीक है', 'సరే', 'சரி'], 'Delete': ['हटाएँ', 'తొలగించు', 'நீக்கு'],
    'Remove': ['हटाएँ', 'తీసివేయి', 'அகற்று'], 'Save': ['सहेजें', 'సేవ్ చేయి', 'சேமி'], 'Send': ['भेजें', 'పంపు', 'அனுப்பு'],
    'Close': ['बंद करें', 'మూసివేయి', 'மூடு'], 'Reply': ['उत्तर दें', 'ప్రత్యుత్తరం', 'பதிலளி'], 'Copy': ['कॉपी करें', 'కాపీ చేయి', 'நகலெடு'],
    'Forward': ['आगे भेजें', 'ఫార్వర్డ్', 'முன்னனுப்பு'], 'Create': ['बनाएँ', 'సృష్టించు', 'உருவாக்கு'], 'Rename': ['नाम बदलें', 'పేరు మార్చు', 'மறுபெயரிடு'],
    'Online': ['ऑनलाइन', 'ఆన్‌లైన్', 'ஆன்லைன்'], 'Offline': ['ऑफ़लाइन', 'ఆఫ్‌లైన్', 'ஆஃப்லைன்'],
    'Typing...': ['टाइप कर रहा है...', 'టైప్ చేస్తోంది...', 'தட்டச்சு செய்கிறது...'], 'Log out': ['लॉग आउट', 'లాగ్ అవుట్', 'வெளியேறு'],
    'Account': ['खाता', 'ఖాతా', 'கணக்கு'], 'Privacy': ['गोपनीयता', 'గోప్యత', 'தனியுரிமை'], 'Notifications': ['सूचनाएँ', 'నోటిఫికేషన్‌లు', 'அறிவிப்புகள்'],
    'Appearance': ['रूप-रंग', 'రూపం', 'தோற்றம்'], 'Accessibility': ['सुगम्यता', 'సులభ ప్రాప్యత', 'அணுகல்தன்மை'],
    'Storage and data': ['स्टोरेज और डेटा', 'నిల్వ మరియు డేటా', 'சேமிப்பு மற்றும் தரவு'], 'Help and about': ['सहायता और जानकारी', 'సహాయం మరియు సమాచారం', 'உதவி மற்றும் தகவல்'],
    'Advanced': ['उन्नत', 'అధునాతన', 'மேம்பட்டவை'], 'Language': ['भाषा', 'భాష', 'மொழி'], 'Theme': ['थीम', 'థీమ్', 'தீம்'],
    'Accent colour': ['एक्सेंट रंग', 'యాక్సెంట్ రంగు', 'உச்சரிப்பு நிறம்'],
    'Profile, passkey, log out': ['प्रोफ़ाइल, पासकी, लॉग आउट', 'ప్రొఫైల్, పాస్‌కీ, లాగ్ అవుట్', 'சுயவிவரம், பாஸ்கீ, வெளியேறு'],
    'Last seen, read receipts, app lock': ['अंतिम बार देखा, रीड रसीदें, ऐप लॉक', 'చివరిగా చూసినది, రీడ్ రసీదులు, యాప్ లాక్', 'கடைசியாகப் பார்த்தது, படித்த ரசீதுகள், ஆப் பூட்டு'],
    'Alerts, sounds, vibration': ['अलर्ट, ध्वनि, कंपन', 'అలర్ట్‌లు, శబ్దాలు, వైబ్రేషన్', 'எச்சரிக்கைகள், ஒலிகள், அதிர்வு'],
    'Wallpaper, message colours, media, backup': ['वॉलपेपर, संदेश रंग, मीडिया, बैकअप', 'వాల్‌పేపర్, సందేశ రంగులు, మీడియా, బ్యాకప్', 'வால்பேப்பர், செய்தி நிறங்கள், மீடியா, காப்புப்பிரதி'],
    'Theme, accent, mood effects, fonts': ['थीम, एक्सेंट, मूड इफ़ेक्ट, फ़ॉन्ट', 'థీమ్, యాక్సెంట్, మూడ్ ఎఫెక్ట్‌లు, ఫాంట్‌లు', 'தீம், உச்சரிப்பு, மனநிலை விளைவுகள், எழுத்துருக்கள்'],
    'Text size, motion, screen': ['टेक्स्ट आकार, गति, स्क्रीन', 'అక్షర పరిమాణం, చలనం, స్క్రీన్', 'எழுத்து அளவு, இயக்கம், திரை'],
    'Cache, connection, data saver': ['कैश, कनेक्शन, डेटा सेवर', 'కాష్, కనెక్షన్, డేటా సేవర్', 'கேச், இணைப்பு, டேட்டா சேவர்'],
    'Health check, privacy policy, what’s new': ['हेल्थ चेक, गोपनीयता नीति, नया क्या है', 'హెల్త్ చెక్, గోప్యతా విధానం, కొత్తవి ఏమిటి', 'ஆரோக்கிய சோதனை, தனியுரிமைக் கொள்கை, புதியவை என்ன'],
    'Together, AI assistant, efficiency tools, shortcuts': ['साथ में, एआई सहायक, दक्षता उपकरण, शॉर्टकट', 'కలిసి, AI సహాయకుడు, సామర్థ్య సాధనాలు, షార్ట్‌కట్‌లు', 'சேர்ந்து, AI உதவியாளர், திறன் கருவிகள், குறுக்குவழிகள்']
  };
  var lang = ''; try { lang = localStorage.getItem(KEY) || ''; } catch (_) {}
  if (!(lang in LANGS)) lang = '';
  var SKIP = '[class*="bubble"],[class*="msg-text"],[contenteditable],textarea,pre,code,script,style,.vn-user-text';
  function tr(s) {
    var t = s.trim(); if (!t) return null;
    var e = T[t]; if (!e) return null;
    var v = e[LANGS[lang]]; return v ? s.replace(t, v) : null;
  }
  function node(n) {
    if (n.nodeType === 3) {
      var p = n.parentElement; if (!p || p.closest(SKIP)) return;
      var r = tr(n.nodeValue); if (r !== null && r !== n.nodeValue) n.nodeValue = r;
    } else if (n.nodeType === 1) {
      if (n.closest(SKIP)) return;
      ['placeholder', 'aria-label', 'title'].forEach(function (a) {
        var v = n.getAttribute && n.getAttribute(a); if (!v) return;
        var r = tr(v); if (r !== null && r !== v) n.setAttribute(a, r);
      });
      for (var c = n.firstChild; c; c = c.nextSibling) node(c);
    }
  }
  var queue = [], raf = 0;
  function flush() { raf = 0; var q = queue; queue = []; q.forEach(function (n) { if (n.isConnected) node(n); }); }
  function start() {
    document.documentElement.lang = lang;
    node(document.body);
    new MutationObserver(function (ms) {
      ms.forEach(function (m) {
        if (m.type === 'childList') m.addedNodes.forEach(function (n) { queue.push(n); });
        else if (m.type === 'characterData') queue.push(m.target);
      });
      if (!raf && queue.length) raf = requestAnimationFrame(flush);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  window.VNI18N = {
    get: function () { return lang; },
    options: [['', 'English'], ['hi', 'हिन्दी (Hindi)'], ['te', 'తెలుగు (Telugu)'], ['ta', 'தமிழ் (Tamil)']],
    /* Changing language reloads the page so every screen is rebuilt from the English source text. */
    set: function (v) { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch (_) {} location.reload(); },
    strings: T
  };
  if (lang) { if (document.body) start(); else document.addEventListener('DOMContentLoaded', start); }
})();
