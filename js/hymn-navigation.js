/* Shared system links; optional song identity only, never private drafts. */
(function(){
 'use strict';
 const modes={print:'紙本歌詞',ppt:'PPT 製作',chords:'和弦譜'};
 const ids={print:'tabPrint',ppt:'tabPpt',chords:'tabChords'};
 function shareUrl(mode,s){
 const path={print:'l',ppt:'p',chords:'c'}[mode];
 if(!path)throw new Error('Invalid hymn mode');
 const base='https://clc-ya-portal.pages.dev/h/'+path;
 if(!s?.selected||!s.title)return base;
 if(/^[a-f0-9]{24}$/.test(s.id||''))return base+'/'+s.id;
 return base+'?s='+encodeURIComponent(s.title.slice(0,120));
}
 if(typeof module!=='undefined'&&module.exports){module.exports={shareUrl};return;}
 const $=id=>document.getElementById(id);
 function selection(){const chord=window.HymnChordView?.selection();if(chord)return chord;const s=typeof currentSong!=='undefined'?currentSong:null;return {title:String(s?.title||'').replace(/[【】]/g,'').trim(),id:s?._id||'',selected:!!s?._loaded};}
 function init(){
  const tabs=$('workTabs');if(!tabs)return;
  const wrap=document.createElement('div');wrap.className='relative shrink-0 ml-auto';wrap.id='hymnShareWrap';
  const button=document.createElement('button');button.type='button';button.className='p-2 text-[#007E8A] dark:text-teal-400 hover:opacity-75';button.style.cssText='border:0;background:transparent;box-shadow:none;display:grid;place-items:center';button.title='分享系統';button.setAttribute('aria-label','分享系統');button.setAttribute('aria-expanded','false');button.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m9 10 6-3M9 14l6 3"/></svg>';
  const menu=document.createElement('div');menu.className='';menu.style.cssText='position:fixed;z-index:10000;background:#2b2b2b;color:#f5f5f5;border:1px solid #454545;border-radius:10px;box-shadow:0 8px 24px #0005;padding:5px 0;min-width:220px;max-width:calc(100vw - 16px);font:14px Arial,sans-serif';menu.hidden=true;menu.setAttribute('role','menu');
  const status=document.createElement('span');status.className='sr-only';status.setAttribute('role','status');wrap.append(button,status);tabs.append(wrap);document.body.append(menu);
  const hide=()=>{menu.hidden=true;button.setAttribute('aria-expanded','false');};
  async function copy(mode){const url=shareUrl(mode,selection());hide();try{await navigator.clipboard.writeText(url);status.textContent='已複製'+modes[mode]+'連結';button.title=status.textContent;button.animate?.([{opacity:.4},{opacity:1}],{duration:450});}catch(_){prompt('複製'+modes[mode]+'連結',url);}}
  function show(mode,event){
   menu.replaceChildren();
   function item(label,action,url){
    const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');
    b.style.cssText='display:flex;align-items:center;gap:12px;width:100%;padding:10px 16px;text-align:left;border:0;background:transparent;color:inherit;font:inherit;white-space:nowrap;cursor:pointer';
    b.append(document.createTextNode(label));
    if(url){const hint=document.createElement('span');hint.style.cssText='color:#aaa;font-size:11px;overflow:hidden;text-overflow:ellipsis;max-width:180px';hint.textContent=url.replace(/^https:\/\//,'').split('?')[0];b.append(hint);}
    b.onpointerenter=()=>b.style.background='#414141';b.onpointerleave=()=>b.style.background='transparent';b.onfocus=()=>b.style.background='#414141';b.onblur=()=>b.style.background='transparent';b.onclick=action;menu.append(b);
   }
   for(const m of mode?[mode]:Object.keys(modes)){
    if(m==='chords'&&$('tabChords')?.hidden)continue;
    item('複製'+modes[m]+'連結',()=>copy(m),mode?shareUrl(m,selection()):null);
    if(mode)item('在新視窗開啟',()=>{const url=shareUrl(m,selection());hide();window.open(url,'_blank','noopener,noreferrer');});
   }
   menu.hidden=false;button.setAttribute('aria-expanded','true');
   const r=button.getBoundingClientRect(),x=event?.clientX??(r.right-menu.offsetWidth),y=event?.clientY??(r.bottom+6);
   menu.style.left=Math.max(8,Math.min(x,innerWidth-menu.offsetWidth-8))+'px';
   menu.style.top=Math.max(8,Math.min(y,innerHeight-menu.offsetHeight-8))+'px';
  }
  button.onclick=()=>menu.hidden?show():hide();
  tabs.addEventListener('contextmenu',e=>{const t=e.target.closest('[role="tab"]');const mode=Object.keys(ids).find(m=>ids[m]===t?.id);if(mode){e.preventDefault();show(mode,e);}});
  document.addEventListener('pointerdown',e=>{if(!wrap.contains(e.target)&&!menu.contains(e.target))hide();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();});
  window.addEventListener('resize',hide);
  // Keep the current workspace in the URL, so browser/PWA refresh restores it.
  const q=new URLSearchParams(location.search),initial=window.HymnInitialWorkspace,mode=initial?.mode||q.get('mode'),title=initial?.title||q.get('song')||q.get('chord')||'',id=initial?.id||q.get('songId')||'';
  function activeMode(){return window.HymnChordView?.isActive()?'chords':$('tabPpt')?.getAttribute('aria-selected')==='true'?'ppt':'print';}
  function persist(which,chosen){
   const u=new URL(location.href);u.searchParams.set('mode',which);u.searchParams.delete('chord');u.searchParams.delete('song');u.searchParams.delete('songId');
   if(chosen?.selected&&chosen.title){u.searchParams.set('song',chosen.title.slice(0,120));if(/^[a-f0-9]{24}$/.test(chosen.id||''))u.searchParams.set('songId',chosen.id);}
   if(u.href!==location.href)history.replaceState(history.state,'',u.href);try{sessionStorage.setItem('clc:hymn:workspace',JSON.stringify({mode:which,title:u.searchParams.get('song')||'',id:u.searchParams.get('songId')||''}));}catch(_){}
  }
  tabs.addEventListener('click',e=>{
   const tab=e.target.closest('[role="tab"]');const next=Object.keys(ids).find(m=>ids[m]===tab?.id);if(!next)return;
   queueMicrotask(()=>{if(activeMode()!==next)return;const chosen=selection();if(!chosen.selected&&next==='chords'){const old=new URLSearchParams(location.search),name=old.get('song')||old.get('chord');if(name){persist(next,{selected:true,title:name,id:old.get('songId')||''});return;}}persist(next,chosen);});
  });
  window.addEventListener('hymn-chord-song',e=>{if(window.HymnChordView?.isActive()&&e.detail?.title&&e.detail.title!=='未命名歌譜'){const pending=new URLSearchParams(location.search);if((pending.get('song')||pending.get('chord'))&&e.detail.title==='神本為大'&& (pending.get('song')||pending.get('chord'))!=='神本為大')return;persist('chords',{selected:true,title:e.detail.title,id:e.detail.id||''});}});
  window.addEventListener('hymn-song-selected',()=>{
   // Do not replace an incoming chord link with the temporary paper tab before authorization.
   if(window.HymnInitialWorkspace?.mode==='chords'&&!window.HymnChordView?.isActive())return;
   const chosen=selection();if(chosen.selected&&chosen.title)persist(activeMode(),chosen);
  });
  if(mode==='ppt')switchLyricsTab('ppt');else if(mode==='print')switchLyricsTab('print');
  if(mode!=='chords'&&title&&title.length<=120){(async()=>{try{if(/^[a-f0-9]{24}$/.test(id))await loadLibrarySong({id,title},false);else{$('hymnSearchInput').value=title;await searchAndFetchLyrics();}}catch(e){showStatus('分享歌曲載入失敗：'+e.message,'rose');}})();}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();