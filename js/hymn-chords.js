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
let fontPt=16, spacing=1.25, lastYtTitle='', videoHome=null, videoNext=null, observer=null;
let active=false, ready=false, shift=0, lastMode='print', uid='', panel, tab, source, paper, status, oldHidden=[];
const key=()=> 'hymn-chords-mvp-01:'+uid;
function node(tag,cls,value){const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e;}
function render(){
 if(!active||!allowed())return;
 const data=parse(source.value);paper.replaceChildren();
 paper.style.setProperty('--hc-font',fontPt+'pt');paper.style.setProperty('--hc-spacing',spacing);
 const elements=[node('h2','hc-title',data.title)];
 if(data.title!==lastYtTitle){lastYtTitle=data.title;window.dispatchEvent(new CustomEvent('hymn-chord-song',{detail:{title:data.title}}));}
 let preferSharp=false;
 for(const r of data.rows){
  if(r.type==='key'){const k=transpose(r.value,shift);preferSharp=['G','D','A','E','B','F#'].includes(k);elements.push(node('div','hc-key','Key：'+k));}
  else if(r.type==='bars'){const row=node('div','hc-row');row.style.gridTemplateColumns='repeat('+r.bars.length+',minmax(0,1fr)) 1.2em';for(const bar of r.bars){row.append(node('div','hc-cell',bar.split(/\s+/).map(c=>c==='.'?'':transpose(c,shift,preferSharp)).join(' ')));}row.append(node('span','hc-repeat',r.repeat?'𝄇':'│'));elements.push(row);}
  else elements.push(node('div',r.type==='section'?'hc-section':'hc-comment',r.value));
 }
 // Measure at actual A4 width; keep headings with the next row and never split a measure.
 let page=null, inner=null;
 const newPage=()=>{page=node('section','hc-page');inner=node('div','hc-page-inner');page.append(inner);paper.append(page);};
 newPage();
 for(let i=0;i<elements.length;i++){
  const el=elements[i];const group=[el];
  if(/hc-key|hc-section/.test(el.className)){while(i+1<elements.length&&/hc-key|hc-section/.test(elements[i+1].className))group.push(elements[++i]);if(i+1<elements.length)group.push(elements[++i]);}
  const had=inner.children.length>0;inner.append(...group);
  if(inner.scrollHeight>inner.clientHeight+1&&had){group.forEach(e=>e.remove());newPage();inner.append(...group);}
 }
 $('hc-pages').textContent=paper.children.length+' 頁 · A4 直向';
 fit();
 $('hc-shift').textContent=(shift>0?'+':'')+shift+' 半音';
}
function fit(){if(!active||!paper)return;const w=paper.parentElement.clientWidth;if(w>0)paper.style.zoom=String(Math.min(1,w/(210*96/25.4)));}
function restoreVideo(){const v=$('ytSuggestVideo');if(v&&videoHome){videoHome.insertBefore(v,videoNext?.parentNode===videoHome?videoNext:null);videoHome=null;videoNext=null;}}
function close(restore=true){
 if(!active)return;
 active=false;document.body.classList.remove('hc-active');panel.hidden=true;$('hc-sidebar').hidden=true;restoreVideo();lastYtTitle='';window.dispatchEvent(new CustomEvent('hymn-chord-song',{detail:null}));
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
 for(const id of ['searchModeBody','addSongBody','backToSearchRow','printWorkspace','pptWorkspace','rightPreview']){
  const e=$(id);if(e){oldHidden.push([e,e.classList.contains('hc-suppressed')]);e.classList.add('hc-suppressed');}
 }
 $('tabPrint').setAttribute('aria-selected','false');$('tabPpt').setAttribute('aria-selected','false');tab.setAttribute('aria-selected','true');
 document.body.classList.add('hc-active');panel.hidden=false;$('hc-sidebar').hidden=false;const v=$('ytSuggestVideo');if(v){videoHome=v.parentNode;videoNext=v.nextSibling;$('hc-downloads').append(v);}render();document.fonts?.ready?.then(()=>{if(active)render();});
}
function build(){
 panel=node('section','hc-panel');panel.id='hymnChordPanel';panel.hidden=true;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','tabChords');
 panel.innerHTML='<div class="hc-preview-head no-print"><strong id="hc-pages">A4 直向</strong></div><div class="hc-viewport"><article id="hc-paper" class="hc-paper"></article></div>';
 document.querySelector('main.hymn-main').append(panel);
 const side=node('div','hc-sidebar no-print');side.id='hc-sidebar';side.hidden=true;
 side.innerHTML='<div class="hc-controls"><h2>和弦譜 Beta</h2><p>A4 直向 · 自動分頁 · 本機草稿</p><div class="hc-buttons"><button data-act="minus">−</button><strong id="hc-shift"></strong><button data-act="plus">＋</button><button data-act="original">原 Key</button></div><div class="hc-adjust"><label for="hc-font">和弦字級 <span id="hc-font-label">16 pt</span></label><input id="hc-font" type="range" min="10" max="36" value="16" class="hymn-thumb-only w-full accent-[#007E8A]"><label for="hc-spacing">行距 <span id="hc-spacing-label">1.25 倍</span></label><input id="hc-spacing" type="range" min="1" max="2.5" step="0.05" value="1.25" class="hymn-thumb-only w-full accent-[#007E8A]"></div><details><summary>編輯 ChordPro</summary><textarea id="hc-source" rows="16" aria-label="ChordPro 原始碼" spellcheck="false"></textarea><div class="hc-buttons"><button data-act="save">儲存本機</button><button data-act="reset">還原範本</button><button data-act="copy">複製原始碼</button></div></details><p id="hc-status" role="status"></p></div><div id="hc-downloads" class="hc-controls space-y-2"><button data-act="print" class="w-full py-3 rounded-2xl bg-[#007E8A] text-white font-extrabold text-sm">🖨️ 一鍵列印 (可選另存 PDF)</button><button data-act="jpg" class="w-full py-2.5 rounded-2xl border border-teal-500/50 bg-teal-500/10 text-[#007E8A] dark:text-teal-300 font-bold text-xs">🖼️ 下載 JPG（A4 直向）</button><button data-act="pdf" class="w-full py-2.5 rounded-2xl border border-teal-500/50 bg-teal-500/10 text-[#007E8A] dark:text-teal-300 font-bold text-xs">📥 直接下載 PDF</button></div>';
 $('leftSidebar').append(side);
 $('hc-font').addEventListener('input',e=>{fontPt=Number(e.target.value);$('hc-font-label').textContent=fontPt+' pt';render();});
 $('hc-spacing').addEventListener('input',e=>{spacing=Number(e.target.value);$('hc-spacing-label').textContent=spacing.toFixed(2)+' 倍';render();});
 if(window.ResizeObserver){observer=new ResizeObserver(fit);observer.observe(panel);}else window.addEventListener('resize',fit);
 source=$('hc-source');paper=$('hc-paper');status=$('hc-status');
 source.addEventListener('input',render);
 side.addEventListener('click',async e=>{
  const a=e.target.closest('button[data-act]')?.dataset.act;if(!a||!allowed()||!active)return;
  if(a==='minus')shift=Math.max(-11,shift-1);
  if(a==='plus')shift=Math.min(11,shift+1);
  if(a==='original')shift=0;
  if(['print','pdf','jpg'].includes(a)){await exportChart(a,e.target.closest('button'));return;}
  if(a==='reset'&&confirm('還原範本？未儲存的修改將被取代。')){source.value=sample;shift=0;}
  if(a==='save'){try{localStorage.setItem(key(),source.value);status.textContent='已儲存在此瀏覽器';}catch{status.textContent='本機儲存失敗';}}
  if(a==='copy'){try{await navigator.clipboard.writeText(source.value);status.textContent='已複製';}catch{status.textContent='複製失敗，請手動選取原始碼';}}
  render();
 });
 ready=true;
}
async function exportChart(kind,btn){
 if(!active||!allowed())return;
 btn.disabled=true;const label=btn.textContent;btn.textContent='處理中…';
 try{
  await document.fonts?.ready;if(!active||!allowed())return;render();
  const pages=[...paper.querySelectorAll('.hc-page')].map(p=>{const c=p.cloneNode(true);c.style.setProperty('--hc-font',fontPt+'pt');c.style.setProperty('--hc-spacing',spacing);return c;});
  const name=parse(source.value).title.replace(/[\\/:*?"<>|]/g,'').trim()||'和弦譜';
  if(kind==='print'){
   const frame=node('iframe');frame.style.cssText='position:fixed;width:0;height:0;border:0;right:0;bottom:0';document.body.append(frame);
   const d=frame.contentDocument;d.open();d.write('<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><title>和弦譜</title></head><body></body></html>');d.close();
   const link=d.createElement('link');link.rel='stylesheet';link.href=new URL('js/hymn-chords.css?v=3',location.href).href;d.head.append(link);
   const style=d.createElement('style');style.textContent='@page{size:A4 portrait;margin:0}html,body{margin:0;padding:0} .hc-page{margin:0!important;box-shadow:none!important;break-after:page}.hc-page:last-child{break-after:auto}';d.head.append(style);
   for(const p of pages)d.body.append(d.importNode(p,true));
   await Promise.race([new Promise(resolve=>{link.onload=link.onerror=resolve;}),new Promise(resolve=>setTimeout(resolve,1500))]);await d.fonts?.ready;
   if(!active||!allowed()){frame.remove();return;}
   frame.contentWindow.addEventListener('afterprint',()=>frame.remove(),{once:true});frame.contentWindow.focus();frame.contentWindow.print();setTimeout(()=>frame.remove(),60000);return;
  }
  if(typeof html2pdf!=='function')throw Error('下載套件未載入，請改用列印');
  const opt={margin:0,image:{type:'jpeg',quality:.98},html2canvas:{scale:2,useCORS:true,backgroundColor:'#fff',scrollX:0,scrollY:0},jsPDF:{unit:'mm',format:'a4',orientation:'portrait'},pagebreak:{mode:[]}};
  let pdf=null, canvases=[];
  for(const p of pages){
   if(!active||!allowed())return;
   const worker=html2pdf().set(opt).from(p);
   if(kind==='pdf'&&!pdf){pdf=await worker.toPdf().get('pdf');while(pdf.getNumberOfPages()>1)pdf.deletePage(pdf.getNumberOfPages());}
   else{const c=await worker.toCanvas().get('canvas');if(kind==='pdf'){pdf.addPage('a4','p');pdf.addImage(c.toDataURL('image/jpeg',.98),'JPEG',0,0,210,297);}else canvases.push(c);}
  }
  if(!active||!allowed())return;
  if(kind==='pdf')pdf.save(name+'_和弦譜_A4.pdf');
  else{
   // Same convention as lyric tool: concatenate all pages into one JPG.
   const out=node('canvas');const width=Math.max(...canvases.map(c=>c.width)),height=canvases.reduce((n,c)=>n+c.height,0);
   const scale=Math.min(1,16384/height,Math.sqrt(32000000/(width*height)));out.width=Math.floor(width*scale);out.height=Math.ceil(height*scale);
   const ctx=out.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,out.width,out.height);let y=0;
   for(const c of canvases){ctx.drawImage(c,0,y,c.width*scale,c.height*scale);y+=c.height*scale;}
   const a=node('a');a.href=out.toDataURL('image/jpeg',.95);a.download=name+'_和弦譜_A4.jpg';document.body.append(a);a.click();a.remove();
  }
 }catch(err){status.textContent='輸出失敗：'+err.message;console.error(err);}finally{btn.disabled=false;btn.textContent=label;}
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