/* Shared system links; optional song identity only, never private drafts. */
(function(){
 'use strict';
 const modes={print:'紙本歌詞',ppt:'PPT 製作',chords:'和弦譜'};
 const ids={print:'tabPrint',ppt:'tabPpt',chords:'tabChords'};
 function shareUrl(mode,s){
  return 'https://clc-ya-portal.pages.dev/hymn-lyrics.html?mode='+encodeURIComponent(mode)+(s?.selected&&s.title?'&song='+encodeURIComponent(s.title.slice(0,120))+(/^[a-f0-9]{24}$/.test(s.id||'')?'&songId='+s.id:''):'');
 }
 if(typeof module!=='undefined'&&module.exports){module.exports={shareUrl};return;}
 const $=id=>document.getElementById(id);
 function selection(){const chord=window.HymnChordView?.selection();if(chord)return chord;const s=typeof currentSong!=='undefined'?currentSong:null;return {title:String(s?.title||'').replace(/[【】]/g,'').trim(),id:s?._id||'',selected:!!s?._loaded};}
 function init(){
  const tabs=$('workTabs');if(!tabs)return;
  const wrap=document.createElement('div');wrap.className='relative shrink-0 ml-auto';wrap.id='hymnShareWrap';
  const button=document.createElement('button');button.type='button';button.className='mode-tab rounded-lg border px-2 py-1.5 font-bold text-xs';button.title='分享系統';button.setAttribute('aria-label','分享系統');button.setAttribute('aria-expanded','false');button.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m9 10 6-3M9 14l6 3"/></svg>';
  const menu=document.createElement('div');menu.className='absolute right-0 top-full mt-2 z-50 min-w-[190px] rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#161924] p-1 shadow-xl';menu.hidden=true;menu.setAttribute('role','menu');
  const status=document.createElement('span');status.className='sr-only';status.setAttribute('role','status');wrap.append(button,menu,status);tabs.append(wrap);
  const hide=()=>{menu.hidden=true;button.setAttribute('aria-expanded','false');};
  async function copy(mode){const url=shareUrl(mode,selection());hide();try{await navigator.clipboard.writeText(url);status.textContent='已複製'+modes[mode]+'連結';button.title=status.textContent;button.animate?.([{opacity:.4},{opacity:1}],{duration:450});}catch(_){prompt('複製'+modes[mode]+'連結',url);}}
  function show(mode){menu.replaceChildren();for(const m of mode?[mode]:Object.keys(modes)){if(m==='chords'&&$('tabChords')?.hidden)continue;const b=document.createElement('button');b.type='button';b.className='block w-full text-left whitespace-nowrap px-3 py-2 text-xs rounded-lg hover:bg-teal-500/10';b.textContent='複製'+modes[m]+'連結';b.setAttribute('role','menuitem');b.onclick=()=>copy(m);menu.append(b);}menu.hidden=false;button.setAttribute('aria-expanded','true');}
  button.onclick=()=>menu.hidden?show():hide();
  tabs.addEventListener('contextmenu',e=>{const t=e.target.closest('[role="tab"]');const mode=Object.keys(ids).find(m=>ids[m]===t?.id);if(mode){e.preventDefault();show(mode);}});
  document.addEventListener('pointerdown',e=>{if(!wrap.contains(e.target))hide();});document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();});
  const q=new URLSearchParams(location.search),mode=q.get('mode'),title=q.get('song')||q.get('chord')||'',id=q.get('songId')||'';
  if(mode==='ppt')switchLyricsTab('ppt');else if(mode==='print')switchLyricsTab('print');
  if(title&&title.length<=120){(async()=>{try{if(/^[a-f0-9]{24}$/.test(id))await loadLibrarySong({id,title},false);else{$('hymnSearchInput').value=title;await searchAndFetchLyrics();}}catch(e){showStatus('分享歌曲載入失敗：'+e.message,'rose');}})();}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();