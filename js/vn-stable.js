/* VNmessenger Stable Core Enhancements (header icons, reply navigation, composer).
   Settings now live in vn-settings.js / vn-features.js.
   Deliberately defensive: no database writes, no MutationObservers, no DOM replacement. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const safe = fn => { try { return fn(); } catch (e) { console.error('[VN stable]', e); return null; } };

  function toast(msg){ safe(() => typeof showToast === 'function' && showToast(msg)); }

  const svg = inner => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const ICON = {
    features:'<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    account:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    notifications:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
    appearance:'<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
    privacy:'<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    chat:'<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    storage:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
    back:'<polyline points="15 18 9 12 15 6"/>',
    more:'<circle cx="12" cy="5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="19" r="1.2" fill="currentColor"/>',
    chevron:'<polyline points="9 18 15 12 9 6"/>',
    bolt:'<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    reply:'<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
    smile:'<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/>',
    image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
    edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    wifi:'<path d="M5 12.55a11 11 0 0 1 14 0"/><path d="M1.4 9a16 16 0 0 1 21.2 0"/><path d="M8.5 16a6 6 0 0 1 7 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
    keyboard:'<rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="10" x2="6.01" y2="10"/><line x1="10" y1="10" x2="10.01" y2="10"/><line x1="14" y1="10" x2="14.01" y2="10"/><line x1="18" y1="10" x2="18.01" y2="10"/><line x1="7" y1="14" x2="17" y2="14"/>',
    motion:'<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
    phone:'<rect x="6" y="2" width="12" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>',
    save:'<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
    lock:'<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    layout:'<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/>',
    download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    menu:'<line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="14" y2="18"/>',
    pen:'<path d="M12 19l7-7 3 3-7 7z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18z"/>'
  };

  /* Real icons for the chat header (these were plain text characters, which never
     lined up with the SVG icons next to them). */
  function initChrome(){
    const back = $('backChat'); if(back) { back.innerHTML = svg(ICON.back); back.setAttribute('aria-label','Back'); }
    const more = $('chatMenuBtn'); if(more) { more.innerHTML = svg(ICON.more); more.setAttribute('aria-label','More options'); }
  }

  function findMessageRow(id){
    if(!id) return null;
    return document.querySelector(`#messages [data-message-id="${CSS.escape(String(id))}"]`);
  }
  function focusReply(row){
    const msgId=row?.getAttribute('data-message-id');
    if(!msgId) return;
    const targetId=row.querySelector('.reply-preview')?.dataset.replyToId;
    if(!targetId){ toast('Original message reference is unavailable.'); return; }
    const target=findMessageRow(targetId);
    if(!target){ toast('Original message is not loaded yet.'); return; }
    target.scrollIntoView({behavior:'smooth',block:'center'});
    target.classList.remove('vn-reply-target'); void target.offsetWidth; target.classList.add('vn-reply-target');
    setTimeout(()=>target.classList.remove('vn-reply-target'),1200);
  }

  function initChatReliability(){
    const messages=$('messages'); if(!messages) return;
    messages.addEventListener('dblclick',e=>{const preview=e.target.closest('.reply-preview'); if(!preview) return; e.preventDefault(); e.stopPropagation(); focusReply(preview.closest('.message-row'));},true);
    messages.addEventListener('click',e=>{
      const btn=e.target.closest('.reply-preview');
      if(btn && window.matchMedia && matchMedia('(pointer:coarse)').matches){ const now=Date.now(); if(now-(btn._vnLastTap||0)<320){e.preventDefault();e.stopPropagation();focusReply(btn.closest('.message-row'));} btn._vnLastTap=now; }
    },true);
    const fab=$('scrollBottomFab'); if(fab) fab.addEventListener('click',()=>messages.scrollTo({top:messages.scrollHeight,behavior:'smooth'}),{passive:true});
  }

  function initComposer(){
    const ta=$('messageInput'); if(!ta) return;
    let rq=0,prevLen=0;const resize=()=>{if(rq)return;rq=requestAnimationFrame(()=>{rq=0;
      /* v126: only touch layout when the box really has to grow or shrink (no forced reflow of the whole chat on every key) */
      const len=ta.value.length; const grow=ta.scrollHeight>ta.clientHeight+1; const shrink=len<prevLen||len===0; prevLen=len;
      if(!grow&&!shrink&&ta.style.height) return;
      ta.style.height='auto';ta.style.height=Math.min(140,Math.max(42,ta.scrollHeight))+'px';});};
    ta.addEventListener('input',resize,{passive:true}); resize();
  }

  /* v105: the chat header shows only two buttons. The people button opens Voice call / Video call / Together /
     Colosseum; the dots button keeps the chat options. The old buttons stay in the DOM (hidden by CSS) because
     other modules bind to them, and the menu simply forwards to them or to the module APIs. */
  function initPeopleMenu(){
    const act=document.querySelector('.chat-actions'); if(!act||$('chatPeopleBtn')) return;
    const b=document.createElement('button');
    b.id='chatPeopleBtn'; b.type='button'; b.className='icon-btn'; b.title='Call, Together, Colosseum';
    b.setAttribute('aria-label','Call, Together and games'); b.setAttribute('aria-haspopup','menu'); b.setAttribute('aria-expanded','false');
    b.innerHTML=svg('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>');
    act.insertBefore(b, act.querySelector('.chat-menu-wrap')||null);
    let pop=null;
    const closeMenu=()=>{ if(pop){ pop.remove(); pop=null; } b.setAttribute('aria-expanded','false'); document.removeEventListener('click',onDoc,true); document.removeEventListener('keydown',onKey,true); };
    const onDoc=e=>{ if(pop&&!pop.contains(e.target)&&!b.contains(e.target)) closeMenu(); };
    const onKey=e=>{ if(e.key==='Escape') closeMenu(); };
    const conv=()=>{ try{ return typeof currentConversation!=='undefined'?currentConversation:null; }catch(_){ return null; } };
    const ic={
      voice:'<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.68 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.32 1.85.55 2.81.68A2 2 0 0 1 22 16.92z"/>',
      video:'<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>',
      together:'<path d="M3 14v-2a9 9 0 0 1 18 0v2"/><path d="M21 15a2 2 0 0 1-2 2h-1v-5h1a2 2 0 0 1 2 2zM3 15a2 2 0 0 0 2 2h1v-5H5a2 2 0 0 0-2 2z"/>',
      listen:'<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
      watch:'<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/><polygon points="10 7 15 10 10 13" fill="currentColor"/>',
      screen:'<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/><path d="M9 11l3-3 3 3M12 8v6"/>',
      games:'<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="16" cy="11.5" r=".6"/><circle cx="18.5" cy="13.5" r=".6"/>',
      back:'<polyline points="15 18 9 12 15 6"/>'
    };
    const item=(icon,label,fn,sub)=>{ const x=document.createElement('button'); x.type='button'; x.setAttribute('role','menuitem'); x.innerHTML=svg(icon)+'<span>'+label+(sub?'<small>'+sub+'</small>':'')+'</span>'; x.onclick=e=>{ e.stopPropagation(); fn(); }; return x; };
    const forward=id=>{ closeMenu(); const t=$(id); if(t) t.click(); else toast('That is still loading. Try again in a moment.'); };
    function render(view){
      pop.innerHTML='';
      const c=conv(), group=!!(c&&c.type==='group');
      if(view==='together'){
        pop.appendChild(item(ic.back,'Together',()=>render('main')));
        [['listen','Listen together','Same song, same moment'],['watch','Watch together','Videos in sync'],['screen','Share screen','Show your screen']].forEach(k=>{
          pop.appendChild(item(ic[k[0]],k[1],()=>{ closeMenu(); const cc=conv(); if(!cc){ return; } if(window.VNTogether&&VNTogether.start) VNTogether.start(k[0],cc.id); else toast('Together is still loading. Try again in a moment.'); },k[2]));
        });
        return;
      }
      if(!group){
        pop.appendChild(item(ic.voice,'Voice call',()=>forward('chatVoiceBtn')));
        pop.appendChild(item(ic.video,'Video call',()=>forward('chatVideoBtn')));
      }
      pop.appendChild(item(ic.together,'Together',()=>render('together'),'Listen, watch, share screen'));
      pop.appendChild(item(ic.games,'Colosseum',()=>{ closeMenu(); const cc=conv(); if(window.VNColosseum&&VNColosseum.open) VNColosseum.open(cc&&cc.id?{id:cc.id}:null); else forward('chatGamesBtn'); },'Play a game in this chat'));
    }
    b.addEventListener('click',e=>{
      e.stopPropagation();
      if(pop){ closeMenu(); return; }
      try{ const dd=$('chatDropdown'); if(dd) dd.classList.remove('show'); }catch(_){}
      pop=document.createElement('div'); pop.className='vn-cpm'; pop.setAttribute('role','menu'); document.body.appendChild(pop);
      render('main');
      const r=b.getBoundingClientRect(); pop.style.top=(r.bottom+6)+'px'; pop.style.right=Math.max(8,innerWidth-r.right)+'px';
      b.setAttribute('aria-expanded','true');
      setTimeout(()=>{ document.addEventListener('click',onDoc,true); document.addEventListener('keydown',onKey,true); },0);
    });
    /* opening the dots menu, or leaving the chat, closes this one */
    const mb=$('chatMenuBtn'); if(mb) mb.addEventListener('click',closeMenu,true);
    const bk=$('backChat'); if(bk) bk.addEventListener('click',closeMenu,true);
    window.addEventListener('popstate',closeMenu);
  }

  function init(){ safe(initChrome); safe(initPeopleMenu); safe(initChatReliability); safe(initComposer); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
})();
