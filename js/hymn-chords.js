/* Hymn chord-grid MVP 0.1: isolated, browser-only, no Firebase writes. */
(() => {
'use strict';
const sample = [
'{title: 信心英雄}','{key: F}','{start_of_grid: Intro}',
'| F | D | Gm | C :|','{end_of_grid}','{start_of_grid: Verse}',
'| F | F | Gm | Gm |','| C | C | F | F :|','{end_of_grid}',
'{start_of_grid: Ch}','| F | F | Gm | Gm |','| Bb | Bb | F | F :|',
'| . | . | . | C/D |','{end_of_grid}','{key: G}',
'{start_of_grid: Verse}','| G | G | Am | Am |','| D | D | G | G :|','{end_of_grid}',
'{start_of_grid: Ch}','| G | G | Am | Am |','| C | C | G | G :|','{end_of_grid}'
].join('\n');
const pitch = {C:0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,F:5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11};
const flat = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const sharp = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
function transpose(chord,n,preferSharp=false) {
 if (!n) return chord;
 return chord.replace(/(^|\/)([A-G][#b]?)/g,(all,prefix,note)=>prefix+(preferSharp?sharp:flat)[(pitch[note]+n+120)%12]);
}
function parse(source) {
 const rows=[]; let title='未命名歌譜', grid=false;
 for(const raw of source.split(/\r?\n/)){
  const line=raw.trim(); if(!line || line.startsWith('#'))continue;
  const m=line.match(/^\{([\w]+)(?::\s*(.*?))?\}$/);
  if(m){const [,tag,v='']=m;
   if(tag==='title'||tag==='t')title=v;
   else if(tag==='key')rows.push({type:'key',value:v});
   else if(tag==='start_of_grid'||tag==='sog'){grid=true;rows.push({type:'section',value:v});}
   else if(tag==='end_of_grid'||tag==='eog')grid=false;
   else if(tag==='comment'||tag==='c')rows.push({type:'comment',value:v});
   continue;
  }
  if(grid && /^\|/.test(line)){
   const repeat=line.endsWith(':|');
   const bars=line.replace(/^\|\s*/,'').replace(/\s*(?::\||\|)\s*$/,'').split('|').map(s=>s.trim());
   rows.push({type:'bars',bars,repeat});
  }else rows.push({type:'comment',value:line});
 }
 return {title,rows};
}
if(typeof module!=='undefined' && module.exports){module.exports={sample,parse,transpose};return;}
const $=id=>document.getElementById(id);
const allowed=()=>window.isSuperuser===true && !!window.auth?.currentUser && window.clcSiteRoleState==='superuser';
let active=false, ready=false, shift=0, lastMode='print', uid='', panel, tab, source, paper, status, oldHidden=[];
const key=()=> 'hymn-chords-mvp-01:'+uid;
function node(tag,cls,value){const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e;}
function render(){
 if(!active||!allowed())return;
 const data=parse(source.value);paper.replaceChildren(node('h2','hc-title',data.title));
 let preferSharp=false;
 for(const r of data.rows){
  if(r.type==='key'){const k=transpose(r.value,shift);preferSharp=['G','D','A','E','B','F#'].includes(k);paper.append(node('div','hc-key','Key：'+k));}
  else if(r.type==='bars'){const row=node('div','hc-row');row.style.gridTemplateColumns='repeat('+r.bars.length+',minmax(0,1fr)) 1.2em';for(const bar of r.bars){row.append(node('div','hc-cell',bar.split(/\s+/).map(c=>c==='.'?'':transpose(c,shift,preferSharp)).join(' ')));}row.append(node('span','hc-repeat',r.repeat?'𝄇':'│'));paper.append(row);}
  else paper.append(node('div',r.type==='section'?'hc-section':'hc-comment',r.value));
 }
 $('hc-shift').textContent=(shift>0?'+':'')+shift+' 半音';
}
function close(restore=true){
 if(!active)return;
 active=false;document.body.classList.remove('hc-active');panel.hidden=true;
 for(const [e,was] of oldHidden)e.classList.toggle('hc-suppressed',was);
 oldHidden=[];tab.setAttribute('aria-selected','false');
 if(restore && typeof switchLyricsTab==='function')switchLyricsTab(lastMode);
}
function sync(){
 if(!tab)return;
 const ok=allowed();tab.hidden=!ok;
 if(!ok){close();if(ready){source.value='';paper.replaceChildren();uid='';}}
}
function open(){
 if(!allowed())return;
 if(active)return;
 if(!ready)build();
 const nextUid=window.auth.currentUser.uid;
 if(uid!==nextUid){uid=nextUid;try{source.value=localStorage.getItem(key())||sample;}catch{source.value=sample;}shift=0;}
 lastMode=$('tabPpt').getAttribute('aria-selected')==='true'?'ppt':'print';
 if(typeof isPaperEditorActive==='function'&&isPaperEditorActive())document.activeElement.blur();
 active=true;
 for(const id of ['searchModeBody','addSongBody','backToSearchRow','ytSuggestBar','printWorkspace','pptWorkspace','rightPreview']){
  const e=$(id);if(e){oldHidden.push([e,e.classList.contains('hc-suppressed')]);e.classList.add('hc-suppressed');}
 }
 $('tabPrint').setAttribute('aria-selected','false');$('tabPpt').setAttribute('aria-selected','false');tab.setAttribute('aria-selected','true');
 document.body.classList.add('hc-active');panel.hidden=false;render();
}
function build(){
 panel=node('section','hc-panel');panel.id='hymnChordPanel';panel.hidden=true;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','tabChords');
 panel.innerHTML='<div class="hc-controls no-print"><h2>和弦譜 Beta</h2><p>信心英雄 · ChordPro 小節譜 · 本機草稿</p><div class="hc-buttons"><button data-act="minus">−</button><strong id="hc-shift"></strong><button data-act="plus">＋</button><button data-act="original">原 Key</button><button data-act="size">字級</button><button data-act="print">列印 / PDF</button></div><details><summary>編輯 ChordPro</summary><textarea id="hc-source" rows="16" aria-label="ChordPro 原始碼" spellcheck="false"></textarea><div class="hc-buttons"><button data-act="save">儲存本機</button><button data-act="reset">還原範本</button><button data-act="copy">複製原始碼</button></div></details><p id="hc-status" role="status"></p></div><article id="hc-paper" class="hc-paper"></article>';
 document.querySelector('main.hymn-main').append(panel);
 source=$('hc-source');paper=$('hc-paper');status=$('hc-status');
 source.addEventListener('input',render);
 panel.addEventListener('click',async e=>{
  const a=e.target.closest('button[data-act]')?.dataset.act;if(!a||!allowed()||!active)return;
  if(a==='minus')shift=Math.max(-11,shift-1);
  if(a==='plus')shift=Math.min(11,shift+1);
  if(a==='original')shift=0;
  if(a==='size')paper.classList.toggle('hc-large');
  if(a==='print'){window.print();return;}
  if(a==='reset'&&confirm('還原範本？未儲存的修改將被取代。')){source.value=sample;shift=0;}
  if(a==='save'){try{localStorage.setItem(key(),source.value);status.textContent='已儲存在此瀏覽器';}catch{status.textContent='本機儲存失敗';}}
  if(a==='copy'){try{await navigator.clipboard.writeText(source.value);status.textContent='已複製';}catch{status.textContent='複製失敗，請手動選取原始碼';}}
  render();
 });
 ready=true;
}
function init(){
 const tabs=$('workTabs');if(!tabs)return;
 tab=node('button','mode-tab rounded-lg border px-2.5 py-1.5 font-bold text-xs','🎸 和弦譜');
 tab.type='button';tab.id='tabChords';tab.hidden=true;tab.setAttribute('role','tab');tab.setAttribute('aria-selected','false');tab.setAttribute('aria-controls','hymnChordPanel');tabs.append(tab);
 tab.addEventListener('click',open);
 // Capture before existing inline handlers; restore original view without altering existing functions.
 for(const id of ['tabPrint','tabPpt'])$(id).addEventListener('click',()=>close(false),true);
 window.addEventListener('clc-admin-changed',sync);
 window.auth?.onAuthStateChanged(sync);
 sync();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();