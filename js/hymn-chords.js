/* Hymn chord-grid: superuser preview, cloud presets and JSON batch import. */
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
function blankChart(title='未命名歌譜'){
 const row='| . | . | . | . |';
 return ['{title: '+String(title).replace(/[{}\r\n]/g,'')+'}','{time: 4/4}','{start_of_grid: Intro}',row,'{end_of_grid}','{start_of_grid: Verse}',...Array(4).fill(row),'{end_of_grid}','{start_of_grid: Chorus}',...Array(4).fill(row),'{end_of_grid}'].join('\n');
}
const pitch = {C:0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,F:5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11};
const flat = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const sharp = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
function transpose(chord,n,preferSharp=false) {
 if (!n) return chord;
 return chord.replace(/(^|\/)([A-G][#b]?)/g,(all,prefix,note)=>prefix+(preferSharp?sharp:flat)[(pitch[note]+n+120)%12]);
}
function catalogOriginal(title,entries){const k=chordNameKey(title);const hits=(entries||[]).filter(x=>chordNameKey(x.title)===k);return hits.length===1&&originalLink('{clc_original: '+hits[0].originalFolderUrl+'}')?hits[0].originalFolderUrl:'';}
function addOriginalLink(src,url){if(originalLink(src)||!url)return src;if(!originalLink('{clc_original: '+url+'}'))throw Error('原譜連結格式不正確');return src+(src.endsWith('\n')?'':'\n')+'{clc_original: '+url+'}';}
function originalLink(source){const m=String(source).match(/^\{clc_original:\s*(https:\/\/drive\.google\.com\/drive\/folders\/[A-Za-z0-9_-]+(?:\/view)?(?:\?[^\s{}]*)?)\s*\}$/m);return m?m[1]:'';}
function parse(source) {
 const rows=[]; let title='未命名歌譜', grid=false;
 for(const [lineIndex,raw] of source.split(/\r?\n/).entries()){
  const line=raw.trim(); if(!line || line.startsWith('#'))continue;
  const m=line.match(/^\{([\w]+)(?::\s*(.*?))?\}$/);
  if(m){const [,tag,v='']=m;
   if(tag==='title'||tag==='t')title=v;
   else if(tag==='key')rows.push({type:'key',value:v,lineIndex});
   else if(tag==='clc_notes'){try{const cells=JSON.parse(decodeURIComponent(v));if(Array.isArray(cells)&&cells.length===4&&cells.every(x=>typeof x==='string'))rows.push({type:'notes',cells,lineIndex});}catch(_){rows.push({type:'comment',value:line,lineIndex});}}
   else if(tag==='time'||tag==='tempo')rows.push({type:tag,value:v,lineIndex});
   else if(tag==='start_of_grid'||tag==='sog'){grid=true;rows.push({type:'section',value:v,lineIndex});}
   else if(tag==='end_of_grid'||tag==='eog')grid=false;
   else if(tag==='comment'||tag==='c')rows.push({type:'comment',value:v,lineIndex});
   continue;
  }
  if(grid && /^\|/.test(line)){
   const repeat=line.endsWith(':|'); const startRepeat=line.startsWith('|:');
   const bars=line.replace(/^\|:?\s*/,'').replace(/\s*(?::\||\|)\s*$/,'').split('|').map(s=>s.trim());
   rows.push({type:'bars',bars,repeat,startRepeat,lineIndex});
  }else rows.push({type:'comment',value:line});
 }
 return {title,rows};
}
// Source-preserving editor: only replace the affected line; unknown directives/comments survive.
function patchLine(source,index,value){const lines=source.split(/\r?\n/);if(index<0||index>=lines.length)throw Error('Invalid source line');lines[index]=value;return lines.join('\n');}
function cleanText(value){return String(value).replace(/[\r\n]/g,' ').trim();}
const meters=['2/4','3/4','4/4','5/4','6/4','7/4','3/8','6/8','7/8','9/8','12/8'];
const barStyles=['single','double','final','repeatStart','repeatEnd','repeatBoth','none'];
function measureData(raw){
 let text=raw,meta=Object.create(null);
 const ending=text.match(/^([12])\.\s*/);if(ending)text=text.slice(ending[0].length);
 const tag=text.match(/^\[clc:([^\]]*)\]\s*/);
 if(tag){for(const field of tag[1].split(';')){const [k,v]=field.split('=');if(k&&v)meta[k]=v;}text=text.slice(tag[0].length);}
 return {ending:ending?.[1]||'',meta,text};
}
function encodeMeasure(d){const tags=Object.entries(d.meta).filter(([k,v])=>v).map(([k,v])=>k+'='+v).join(';');return (d.ending?d.ending+'. ':'')+(tags?'[clc:'+tags+'] ':'')+(d.text||'.');}
function meterCount(m){return meters.includes(m)?Number(m.split('/')[0]):0;}
function beatData(text,meter){const n=meterCount(meter),tokens=text.trim().split(/\s+/).filter(Boolean);if(!n)return {slots:[],legacy:true};
 if(text.includes('~')){const slots=text.split('~').map(x=>x.trim());return {slots,legacy:slots.length!==n};}
 if(tokens.length<=1)return {slots:[tokens[0]||'.',...Array(n-1).fill('.')],legacy:false};
 return {slots:tokens,legacy:true};
}
function changeMeasure(source,index,measure,fn){const row=parse(source).rows.find(r=>r.type==='bars'&&r.lineIndex===index);if(!row||measure<0||measure>=row.bars.length)throw Error('Invalid measure');const bars=row.bars.slice();bars[measure]=encodeMeasure(fn(measureData(bars[measure])));return patchLine(source,index,barLine(row,bars));}
function setBoundary(source,index,measure,side,meter,style){if(meter&&meter!=='hidden'&&!meters.includes(meter))throw Error('拍號無效');if(!barStyles.includes(style))throw Error('小節線無效');return changeMeasure(source,index,measure,d=>{if(side==='left'){if(meter==='hidden'){d.meta.hideTime='1';}else{delete d.meta.hideTime;if(meter)d.meta.time=meter;else delete d.meta.time;}}d.meta[side]=style;return d;});}
function setBeat(source,index,measure,meter,beat,value){const n=meterCount(meter);if(!n||beat<0||beat>=n)throw Error('拍子位置無效');const v=normalizeChord(cleanText(value));if(/[|~]/.test(v))throw Error('不可輸入小節或拍子分隔符號');return changeMeasure(source,index,measure,d=>{const b=beatData(d.text,meter);if(b.legacy)throw Error('請先確認舊譜的拍子位置');b.slots[beat]=v||'.';d.text=b.slots.join(' ~ ');return d;});}
function normalizeChord(value){return String(value).normalize('NFKC').replace(/♭/g,'b').replace(/♯/g,'#').replace(/♮/g,'').replace(/Δ/g,'maj').replace(/ø/g,'m7b5').replace(/°/g,'dim').replace(/−/g,'-').replace(/(^|[\s~])([a-g])/g,(_,sep,c)=>sep+c.toUpperCase()).replace(/\/([a-g])(?=[#b\s~]|$)/g,(_,c)=>'/'+c.toUpperCase()).replace(/\b([A-G][#b]?)(MAJ|Maj|MIN|Min|DIM|Dim|AUG|Aug|SUS|Sus|ADD|Add|ALT|Alt|NO|No)(?=[0-9(#b+-]|$)/g,(_,root,q)=>root+q.toLowerCase());}
function chordParts(value){const text=normalizeChord(value),m=text.match(/^([A-G])([#b]?)([^/\s]*)(?:\/([A-G])([#b]?))?$/);if(!m||! /^(?:(?:maj|min|m|M|dim|aug|sus|add|no|alt|[0-9+#b()-])*)$/.test(m[3]))return null;const q=m[3].match(/^(min|m)(?!aj)/);return {root:m[1],acc:m[2],quality:q?'m':'',extension:q?m[3].slice(q[0].length):m[3],bass:m[4]||'',bassAcc:m[5]||''};}
function shiftText(value,n,preferSharp=false){if(!n)return value;return String(value).split(/(\s+)/).map(t=>chordParts(t)?transpose(normalizeChord(t),n,preferSharp):t).join('');}
function chordIssue(chord,key){chord=normalizeChord(chord).trim();if(!chord||/^(?:N\.?C\.?|%|\.|-+|—+)$/i.test(chord))return null;const m=chord.match(/^([A-G][#b]?)(?:(?:maj|min|m|M|dim|aug|sus|add|no|alt|[0-9+#b°øΔ()-])*)(?:\/[A-G][#b]?)?$/);if(!m)return {kind:'syntax',message:'無法辨識和弦記法：'+chord+'；請核對原譜'};const root=normalizeChord(key||'').match(/^([A-G][#b]?)(m?)$/);if(!root||!(root[1] in pitch)||!(m[1] in pitch))return null;const scale=root[2]?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];return scale.includes((pitch[m[1]]-pitch[root[1]]+12)%12)?null:{kind:'harmony',message:chord+' 的根音不在 '+key+' 的自然音階；可能是正常借用和弦，並非錯誤'};}
function chordWarning(chord,key){return chordIssue(chord,key)?.message||'';}
function chordIssues(text,key){return String(text).split(/\s+/).map(t=>chordIssue(t,key)).filter(Boolean);}
function fitChordFont(size,actual,available){return actual>available&&available>0?size*available/actual:size;}
function barLine(row,bars){return (row.startRepeat?'|: ':'| ')+bars.join(' | ')+(row.repeat?' :|':' |');}
function editMeasure(source,index,measure,value,operation='edit'){
 const row=parse(source).rows.find(r=>r.type==='bars'&&r.lineIndex===index);
 if(!row||measure<0||measure>=row.bars.length)throw Error('Invalid measure');
 const bars=row.bars.slice();
 if(operation==='insert')bars.splice(measure+1,0,'.');
 else if(operation==='delete'){if(bars.length===1)throw Error('至少保留一個小節');bars.splice(measure,1);}
 else if(operation==='duplicate')bars.splice(measure+1,0,bars[measure]);
 else {const v=cleanText(value);if(v.includes('|'))throw Error('請勿在小節內輸入小節分隔線 |');const d=measureData(bars[measure]);d.text=v||'.';bars[measure]=encodeMeasure(d);}
 return patchLine(source,index,barLine(row,bars));
}
function editTag(source,index,tag,value){const v=cleanText(value);if(/[{}]/.test(v))throw Error('名稱不可包含大括號');return patchLine(source,index,'{'+tag+': '+v+'}');}
function appendSection(source,name){const v=cleanText(name);if(!v||/[{}]/.test(v))throw Error('段落名稱不正確');return source.trimEnd()+'\n{start_of_grid: '+v+'}\n| . | . | . | . |\n{end_of_grid}';}
function setVolta(source,selection,number){
 if(!['','1','2','3'].includes(number))throw Error('結尾編號無效');
 const all=parse(source).rows.flatMap(r=>r.type==='bars'?r.bars.map((_,measure)=>({line:r.lineIndex,measure})):[]);
 const keys=new Set(selection.map(t=>t.line+':'+t.measure));const indexes=all.map((t,i)=>keys.has(t.line+':'+t.measure)?i:-1).filter(i=>i>=0);
 if(!indexes.length||indexes[indexes.length-1]-indexes[0]+1!==indexes.length)throw Error('請選取連續小節');
 let next=source;for(const i of indexes){const t=all[i];next=changeMeasure(next,t.line,t.measure,d=>{d.ending='';d.meta.volta=number||'off';return d;});}return next;
}
function voltaRuns(bars){const runs=[];for(let i=0;i<bars.length;i++){const d=measureData(bars[i]),v=d.meta.volta;if(!v||v==='off'){if(!v&&d.ending)runs.push({start:i,end:i,number:d.ending});continue;}const last=runs[runs.length-1];if(last&&last.number===v&&last.end===i-1&&last.explicit)last.end=i;else runs.push({start:i,end:i,number:v,explicit:true});}return runs;}
function deleteMeasure(source,line,measure){
 const r=parse(source).rows.find(x=>x.lineIndex===line&&x.type==='bars');if(!r||measure<0||measure>=r.bars.length)throw Error('小節不存在');
 const bars=r.bars.slice();bars.splice(measure,1);if(!bars.length)return rowOperation(source,line,measure,'delete');
 return patchLine(source,line,barLine(r,bars));
}
function rowOperation(source,line,measure,op){
 const lines=source.split(/\r?\n/),r=parse(source).rows.find(x=>x.lineIndex===line&&['bars','notes'].includes(x.type));
 if(!r)throw Error('請先選取小節');
 if(r.type==='notes'){if(op==='notes'||op==='duplicate')lines.splice(line+1,0,op==='notes'?notesLine(['','','','']):lines[line]);else if(op==='delete')lines.splice(line,1);else if(op==='insert')lines.splice(line+1,0,'| . | . | . | . |');return lines.join('\n');}
 const offset=Math.floor(measure/4)*4,chunk=r.bars.slice(offset,offset+4);
 if(!chunk.length)throw Error('小節不存在');
 const pieces=[];for(let i=0;i<r.bars.length;i+=4)pieces.push(barLine({startRepeat:i===0&&r.startRepeat,repeat:i+4>=r.bars.length&&r.repeat},r.bars.slice(i,i+4)));
 const index=offset/4;
 if(op==='insert')pieces.splice(index+1,0,'| . | . | . | . |');
 else if(op==='duplicate')pieces.splice(index+1,0,pieces[index]);
 else if(op==='delete')pieces.splice(index,1);
 else if(op==='notes')pieces.splice(index+1,0,notesLine(['','','','']));
 else throw Error('未知操作');
 lines.splice(line,1,...pieces);return lines.join('\n');
}
function notesLine(cells){return '{clc_notes: '+encodeURIComponent(JSON.stringify(cells))+'}';}
function setNote(source,line,index,value){const r=parse(source).rows.find(x=>x.type==='notes'&&x.lineIndex===line);if(!r||index<0||index>3)throw Error('備註不存在');const cells=r.cells.slice();cells[index]=String(value).slice(0,1000);return patchLine(source,line,notesLine(cells));}
function addBlock(source,name,line,measure){
 if(name!=='轉調')return appendSection(source,name);
 // A modulation after the last existing measure is a standalone key directive.
 return source.trimEnd()+'\n{key: }';
}
function setMeta(source,tag,value){const v=cleanText(value);if(/[{}]/.test(v))throw Error('內容不可包含大括號');const lines=source.split(/\r?\n/);const firstBar=lines.findIndex(l=>/^\s*\|/.test(l));const limit=firstBar<0?lines.length:firstBar;const index=lines.findIndex((l,i)=>i<limit&&new RegExp('^\\s*\\{'+tag+'(?:\\s*:|\\s*\\})').test(l));if(index>=0){if(v)lines[index]='{'+tag+': '+v+'}';else lines.splice(index,1);}else if(v){const title=lines.findIndex(l=>/^\s*\{(?:title|t):/.test(l));lines.splice(title+1,0,'{'+tag+': '+v+'}');}return lines.join('\n');}
function bpmValue(value){const v=String(value??'').trim().replace(/[–—～~]/g,'-').replace(/\s+/g,'');if(!/^\d{1,3}(?:-\d{1,3})?$/.test(v))throw Error('BPM 必須為正整數或速度區間');const n=v.split('-').map(Number);if(n.some(x=>x<=0)||n.length===2&&n[1]<n[0])throw Error('BPM 區間無效');return n.join('-');}
function patchHeaderBpm(src,value){const v=bpmValue(value);const parsed=parse(src),bar=parsed.rows.find(r=>r.type==='bars');if(!bar)throw Error('既有和弦譜無小節');const lines=src.split(/(\r?\n)/);const first=parsed.rows.find(r=>r.type==='tempo'&&r.lineIndex<bar.lineIndex);if(first){if(first.value===v)return src;lines[first.lineIndex*2]=lines[first.lineIndex*2].replace(/^\s*\{tempo(?::.*)?\}\s*$/,'{tempo: '+v+'}');return lines.join('');}const title=lines.findIndex((l,i)=>i%2===0&&/^\s*\{(?:title|t):/.test(l));if(title<0)throw Error('既有歌譜缺少標題');const key=parsed.rows.find(r=>r.type==='key'&&r.lineIndex<bar.lineIndex);const at=key?key.lineIndex*2:title;const nl=lines[at+1]||'\n';lines[at]+=(nl+'{tempo: '+v+'}');return lines.join('');}
if(typeof module!=='undefined' && module.exports){module.exports={sample,blankChart,parse,transpose,editMeasure,editTag,appendSection,setMeta,measureData,beatData,setBoundary,setBeat,changeMeasure,chordWarning,normalizeChord,chordParts,shiftText,rowOperation,notesLine,setNote,addBlock,deleteMeasure,setVolta,voltaRuns,bpmValue,patchHeaderBpm,chordIssue,chordIssues,fitChordFont,catalogOriginal,addOriginalLink};return;}
const $=id=>document.getElementById(id);
const allowed=()=>window.isSuperuser===true && !!window.auth?.currentUser && window.clcSiteRoleState==='superuser';
const viewIdentity=()=>String(window.auth?.currentUser?.uid||'visitor')+'|'+(allowed()?'editor':'reader');
let fontPt=16, spacing=1.25, lastYtTitle='', deepOpened=false, videoHome=null, videoNext=null, observer=null;
let selectedSongKey='',selectedSongId='',loadGeneration=0,loadingSong=false;const drafts=new Map();
let multiMode=false,checkMode=false,wholeMeasure=false,wholeRow=false,rangeAnchor=null,rangeKeys=new Set(),cursorKey='',dragging=false,dragMoved=false,clip=null;
let editing=false, selected=null, editSession=null, undoStack=[],redoStack=[],defaultState=null,sliderState=null,downloadMedia=null;
let active=false, ready=false, shift=0, lastMode='print', uid='', panel, tab, source, paper, status, oldHidden=[];
const key=()=> 'hymn-chords-mvp-01:'+uid;
function node(tag,cls,value){const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e;}
function repeatMark(side){
 const mark=node('span','hc-repeat-mark hc-repeat-'+side);
 mark.setAttribute('role','img');mark.setAttribute('aria-label',side==='start'?'開始反覆':'結束反覆');
 mark.append(node('span','hc-repeat-thick'),node('span','hc-repeat-thin'),node('span','hc-repeat-dot hc-repeat-dot-upper'),node('span','hc-repeat-dot hc-repeat-dot-lower'));
 return mark;
}
function markIssues(el,issues,location){if(!issues.length)return;const kinds=[...new Set(issues.map(x=>x.kind))];el.classList.add('hc-warning');for(const k of kinds)el.classList.add('hc-issue-'+k);el._hcIssues=issues;el._hcIssueLocation=location;el.title=issues.map(x=>x.message).join('\n');}
function refreshDebugSummary(){const b=$('hc-debug-summary');if(!b)return;const items=[...paper.querySelectorAll('.hc-warning')];b.hidden=!editing||!checkMode;b.textContent='除錯說明（'+items.length+'）';}
function showDebugSummary(){editorDialog('除錯說明',(body)=>{body.append(node('p','','紅色波浪線：和弦語法無法辨識。橙色虛線：舊譜拍位待確認。藍色虛線：非調內根音，可能是正常借用和弦。只作提示，不會自動改譜。'));const items=[...paper.querySelectorAll('.hc-warning')];if(!items.length)body.append(node('p','','未發現上述問題；不代表原譜已經完整校對。'));for(const el of items){const b=makeAction(el._hcIssueLocation+'｜'+el._hcIssues.map(x=>x.message).join('；'),()=>{b.closest('dialog')?.close();el.scrollIntoView({block:'center',behavior:'smooth'});chooseTarget(el);el.focus({preventScroll:true});status.textContent=el.title;});b.classList.add('hc-debug-item');body.append(b);}});}
function chordLabel(text){const label=node('span','hc-measure-label');for(const [i,token] of String(text).split(/\s+/).filter(Boolean).entries()){if(i)label.append(document.createTextNode(' '));const c=chordParts(token);if(!c){label.append(document.createTextNode(token));continue;}label.append(document.createTextNode(c.root));if(c.acc)label.append(node('span','hc-chord-acc',c.acc==='b'?'♭':'♯'));if(c.quality)label.append(document.createTextNode(c.quality));if(c.extension)label.append(node('sup','hc-chord-ext',c.extension.replace(/b(?=\d)/g,'♭').replace(/#(?=\d)/g,'♯')));if(c.bass){label.append(document.createTextNode('/'+c.bass));if(c.bassAcc)label.append(node('span','hc-chord-acc',c.bassAcc==='b'?'♭':'♯'));}}return label;}
function meterLabel(meter){const e=node('span','hc-meter-label');const [top,bottom]=meter.split('/');e.append(node('span','',top),node('span','',bottom));return e;}
function boundaryNode(style,line,measure,side,explicitMeter,effectiveMeter){
 const e=node(editing?'button':'span','hc-boundary hc-boundary-'+style);
 if(style==='repeatStart'||style==='repeatEnd')e.append(repeatMark(style==='repeatStart'?'start':'end'));
 else if(style==='repeatBoth'){e.append(repeatMark('end'),repeatMark('start'));}
 else if(style!=='none'){e.append(node('span','hc-boundary-stroke'));if(style!=='single')e.append(node('span','hc-boundary-stroke hc-boundary-second'));}
 if(editing){e.type='button';e.setAttribute('aria-label','小節線設定');bindTarget(e,{line,measure,kind:'bar',side,meter:effectiveMeter,style,explicitMeter},()=>openBoundary(line,measure,side,explicitMeter,effectiveMeter,style));}
 return e;
}
function editorDialog(title,build){
 if(!active||!allowed()||!editing)return;finishInline();
 const dialog=node('dialog','hc-dialog');const head=node('h3','',title);dialog.append(head);const body=node('div','hc-dialog-body');dialog.append(body);const foot=node('div','hc-dialog-foot');dialog.append(foot);
 const close=()=>{dialog.close();dialog.remove();targets().find(el=>el.dataset.hcTarget===cursorKey)?.focus({preventScroll:true});};const cancel=makeAction('取消',close);foot.append(cancel);
 const save=fn=>foot.append(makeAction('完成',()=>{try{fn();close();}catch(e){const err=dialog.querySelector('.hc-dialog-error')||node('p','hc-dialog-error');err.textContent=e.message;body.append(err);}}));
 build(body,save);dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
}
function selectField(body,label,options,value){const wrap=node('label','hc-dialog-field',label);const sel=node('select');for(const [v,t] of options){const opt=node('option','',t);opt.value=v;sel.append(opt);}sel.value=value;wrap.append(sel);body.append(wrap);return sel;}
function openBoundary(line,measure,side,explicitMeter,effectiveMeter,style){
 editorDialog('小節線設定',(body,save)=>{const time=side==='left'?selectField(body,'Time Signature',[['','自動／沿用前一拍號'],['hidden','隱藏拍號（保留有效拍數）'],...meters.map(x=>[x,x])],explicitMeter):null;
 if(!time)body.append(node('p','','結尾小節線；拍號請從下一小節左側設定。'));
 else if(effectiveMeter)body.append(node('p','','目前有效拍號：'+effectiveMeter));
 const type=selectField(body,'Barline', [['single','單線'],['double','雙線'],['final','終止線'],['repeatStart','開始反覆'],['repeatEnd','結束反覆'],['repeatBoth','雙向反覆'],['none','不顯示']],style);
 save(()=>applySource(setBoundary(source.value,line,measure,side,time?.value||'',type.value)));});
}
function chordKeyboard(body,fields,key){
 let input=fields[0];const preview=node('div','hc-chord-live');body.append(preview);
 const opts=node('div','hc-chord-keyboard'),warn=node('p','hc-dialog-error');
 const rows=[['C','D','E','F','G','A','B','♭','♯','♮'],['m','maj','dim','m7b5','sus','alt','add','no','N.C.','%','()'],['2','3','4','5','6','7','9','11','13','/','⌫']];
 const validate=()=>{warn.textContent=input.value.trim().split(/\s+/).map(t=>chordWarning(t,key)).find(Boolean)||'';preview.replaceChildren(chordLabel(input.value));};
 const focusField=f=>{input=f;fields.forEach(x=>x.classList.toggle('hc-active-chord-field',x===f));validate();};
 for(const f of fields){f.autocomplete='off';f.spellcheck=false;f.addEventListener('focus',()=>focusField(f));f.addEventListener('input',()=>focusField(f));}
 const insert=k=>{let start=input.selectionStart??input.value.length,end=input.selectionEnd??start,v=input.value;
  if(k==='⌫'){if(start===end&&start>0)start--;input.setRangeText('',start,end,'end');}
  else if(k==='N.C.'||k==='%'){input.value=k;input.setSelectionRange(k.length,k.length);}
  else if(/^[A-G]$/.test(k)&&start===end&&start===v.length&&v&&!v.endsWith('/')&&!v.endsWith(' ')){input.value=k;input.setSelectionRange(1,1);}
  else if(k==='♮'){if(start===end&&/[#b♯♭]$/.test(v.slice(0,start)))input.setRangeText('',start-1,start,'end');}
  else if(k==='()'){const selected=v.slice(start,end);input.setRangeText('('+selected+')',start,end,'end');if(!selected)input.setSelectionRange(start+1,start+1);}
  else input.setRangeText(k==='♭'?'b':k==='♯'?'#':k,start,end,'end');
  input.dispatchEvent(new Event('input'));input.focus();
 };
 for(const keys of rows){const row=node('div','hc-chord-keyrow');for(const k of keys){const b=makeAction(k,()=>insert(k));b.addEventListener('pointerdown',e=>e.preventDefault());row.append(b);}opts.append(row);}
 body.append(opts,warn);focusField(input);
}
function chordField(body,value,key){const input=node('input','hc-chord-field');input.type='text';input.value=value==='.'?'':value;input.placeholder='輸入和弦';body.append(input);chordKeyboard(body,[input],key);return input;}
function openBeatEditor(line,measure,meter,beat,value,key,sourceSharp=false){
 const shown=shiftText(value,shift,/[#]|^[GDAEB]m?$/.test(key));const initial=shown==='.'?'':shown;
 editorDialog(meter?'第 '+(beat+1)+' 拍和弦':'小節和弦',(body,save)=>{const input=chordField(body,shown,key);save(()=>{if(input.value.trim()===initial)return;const v=shiftText(normalizeChord(input.value),-shift,sourceSharp);if(meter)applySource(setBeat(source.value,line,measure,meter,beat,v));else applySource(editMeasure(source.value,line,measure,v));});});
}
function openLegacyEditor(line,measure,meter,text,key,sourceSharp=false,seed=null){
 editorDialog('確認舊譜拍子位置',(body,save)=>{body.append(node('p','','目前和弦：'+shiftText(text,shift,/[#]|^[GDAEB]m?$/.test(key))+'。請逐格確認實際拍位。'));const n=meterCount(meter),fields=[];for(let i=0;i<n;i++){const wrap=node('label','hc-dialog-field','第 '+(i+1)+' 拍');const input=node('input','hc-chord-field');input.placeholder='空白／延續';const old=beatData(text,meter).slots;const at=old.findIndex((_,k)=>Math.floor(k*n/old.length)===i);if(old.length<=n&&at>=0){input.value=old[at]==='.'?'':shiftText(old[at],shift,/[#]|^[GDAEB]m?$/.test(key));input.dataset.original=old[at];input.dataset.initial=input.value;}wrap.append(input);body.append(wrap);fields.push(input);}chordKeyboard(body,fields,key);if(seed&&beatData(text,meter).slots.length<=n&&fields[seed.beat]){const field=fields[seed.beat];field.value=seed.first;queueMicrotask(()=>{field.focus();field.setSelectionRange(field.value.length,field.value.length);field.dispatchEvent(new Event('input'));});}save(()=>{const values=fields.map(x=>x.dataset.original&&x.value.trim()===x.dataset.initial?x.dataset.original:shiftText(normalizeChord(cleanText(x.value)),-shift,sourceSharp)||'.');if(values.some(x=>/[|~]/.test(x)))throw Error('不可輸入分隔符號');if(beatData(text,meter).slots.length>n&&!confirm('原譜內容超出拍格，確認以目前輸入取代原小節？'))throw Error('已取消');if(values.every(x=>x==='.')&&!confirm('確定清空這個小節？'))throw Error('已取消');applySource(changeMeasure(source.value,line,measure,d=>{d.text=values.join(' ~ ');return d;}));});});
}
function render(){
 if(!active)return;
 const data=parse(source.value);paper.replaceChildren();const original=$('hc-original-link');if(original){const href=originalLink(source.value)||catalogOriginal(data.title,window.HymnOriginalFolders);original.hidden=!href&&!allowed();original.textContent=href?'原譜資料夾 ↗':'原譜資料夾';original.title=href?'開啟原譜資料夾':'原譜資料夾';if(href)original.href=href;else original.removeAttribute('href');}
 panel.classList.toggle('hc-readonly',!allowed());$('hc-sidebar').classList.toggle('hc-readonly',!allowed());const importer=$('hc-batch-import');if(importer)importer.hidden=!allowed();
 $('hc-downloads').hidden=!data.rows.some(r=>r.type==='bars');
 paper.classList.toggle('hc-editing',editing&&allowed());paper.classList.toggle('hc-check-mode',editing&&checkMode);
 paper.style.setProperty('--hc-font',fontPt+'pt');paper.style.setProperty('--hc-spacing',spacing);
 const firstKey=data.rows.find(r=>r.type==='key'),firstTempo=data.rows.find(r=>r.type==='tempo');
 const firstBar=data.rows.find(r=>r.type==='bars');
 const headerKey=firstKey&&(!firstBar||firstKey.lineIndex<firstBar.lineIndex)?firstKey:null;
 const headerTempo=firstTempo&&(!firstBar||firstTempo.lineIndex<firstBar.lineIndex)?firstTempo:null;
 const header=node('div','hc-song-header'),title=node('h2','hc-title',data.title),meta=node('div','hc-song-meta');
 for(const [tag,name,val] of [['key','Key',headerKey?transpose(headerKey.value,shift):''],['tempo','BPM',headerTempo?.value||'']]){
  if(val||editing){const e=metaField(name,val,v=>{if(tag==='tempo'){return setMeta(source.value,tag,v.trim()?bpmValue(v):'');}return setMeta(source.value,tag,shiftText(normalizeChord(v),-shift));});if(tag==='key'){const line=node('div','hc-key-inline');line.append(e);if(editing){const keys=node('span','hc-key-actions');keys.append(makeAction('＋',()=>changeShift(1)),makeAction('原 Key',()=>changeShift(0)),makeAction('−',()=>changeShift(-1)));line.append(keys);}meta.append(line);}else meta.append(e);}
 }
 header.append(meta,title);const elements=[header];
 const ytKey=data.title+'|'+selectedSongId;if(ytKey!==lastYtTitle){lastYtTitle=ytKey;window.dispatchEvent(new CustomEvent('hymn-chord-song',{detail:{title:data.title,id:selectedSongId}}));}
 let preferSharp=false,sourceSharp=false,meter='4/4',currentKey='',sectionName='',measureNumber=0;
 for(const r of data.rows){
  if(r.type==='key'){const k=transpose(r.value,shift);currentKey=k;sourceSharp=['G','D','A','E','B','F#'].includes(r.value.replace(/m$/,''));preferSharp=['G','D','A','E','B','F#'].includes(k);if(r!==headerKey){const el=metaField('轉調 Key',k,v=>editTag(source.value,r.lineIndex,'key',shiftText(normalizeChord(v),-shift,sourceSharp)));el.classList.add('hc-key','hc-modulation');elements.push(el);}}
  else if(r.type==='time'){meter=r.value;}
  else if(r.type==='tempo'){if(r!==headerTempo&&r.value)elements.push(node('div','hc-key','BPM：'+r.value));}
  else if(r.type==='notes'){const row=node('div','hc-notes-row');for(const [i,value] of r.cells.entries()){const cell=node('div','hc-note',value);if(editing){cell.tabIndex=0;cell.setAttribute('role','button');bindTarget(cell,{line:r.lineIndex,measure:i,kind:'note'},()=>beginNote(cell,r.lineIndex,i,value));}row.append(cell);}rowHandle(row,r.lineIndex,0);elements.push(row);}
  else if(r.type==='bars'){
   for(let offset=0;offset<r.bars.length;offset+=4){
    const bars=r.bars.slice(offset,offset+4),row=node('div','hc-row');row.style.gridTemplateColumns='repeat(4,minmax(0,1fr)) 1.2em';
    for(const [i,raw] of bars.entries()){
     const idx=offset+i,d=measureData(raw),previous=meter;measureNumber++;const issueLocation=(sectionName?sectionName+' · ':'')+'第 '+measureNumber+' 小節';if(d.meta.time)meter=d.meta.time;
     const cell=node('div','hc-cell hc-boundary-cell'),content=node('div','hc-measure-content');
     const prev=idx>0?measureData(r.bars[idx-1]):null;const style=d.meta.left||prev?.meta.right||(idx===0&&r.startRepeat?'repeatStart':'single');
     cell.append(boundaryNode(style, r.lineIndex,idx,'left',d.meta.hideTime==='1'?'hidden':d.meta.time||'',meter));
     if(d.meta.hideTime!=='1'&&meterCount(meter)&&(d.meta.time||(idx===0&&i===0&&r===firstBar))){cell.append(meterLabel(meter));cell.classList.add('hc-has-meter');}
     const b=beatData(d.text,meter),localMeter=meter,localKey=currentKey,sharp=preferSharp,originalSharp=sourceSharp;
     const display=t=>t.split(/\s+/).map(c=>c==='.'?'':shiftText(c,shift,sharp)).join(' ');
     const bind=(el,fn,beat)=>{if(!editing)return;el.tabIndex=0;el.setAttribute('role','button');bindTarget(el,{line:r.lineIndex,measure:idx,kind:beat===undefined?'measure':'beat',beat,meter:localMeter,sourceSharp:originalSharp,key:localKey},fn);};
     if(meterCount(meter)&&!b.legacy){
      content.classList.add('hc-beat-grid');content.style.gridTemplateColumns='repeat('+b.slots.length+',minmax(0,1fr))';
      b.slots.forEach((token,j)=>{const slot=node('div','hc-beat'),label=chordLabel(display(token));slot.append(label);if(editing){markIssues(slot,chordIssues(display(token),localKey),issueLocation+' · 第 '+(j+1)+' 拍');bind(slot,()=>openBeatEditor(r.lineIndex,idx,localMeter,j,token,localKey,originalSharp),j);}content.append(slot);});
     }else{
      if(meterCount(localMeter)&&b.legacy){
      const n=meterCount(localMeter),tokens=b.slots;
      if(tokens.length<=n){content.classList.add('hc-beat-grid');content.style.gridTemplateColumns='repeat('+n+',minmax(0,1fr))';for(let j=0;j<n;j++){const slot=node('div','hc-beat');slot.dataset.legacyBeat=String(j);const at=tokens.findIndex((_,k)=>Math.floor(k*n/tokens.length)===j);slot.append(chordLabel(at<0?'':display(tokens[at])));content.append(slot);}}
      else content.append(chordLabel(display(d.text.replace(/~/g,' '))));
     }else content.append(chordLabel(display(d.text.replace(/~/g,' '))));
      if(editing){const issues=chordIssues(display(d.text.replace(/~/g,' ')),localKey);if(meterCount(meter)&&b.legacy)issues.unshift({kind:'timing',message:'舊譜未標明拍子位置；目前等距預覽，請雙擊小節核對原譜'});markIssues(content,issues,issueLocation);bind(content,()=>{if(meterCount(localMeter))openLegacyEditor(r.lineIndex,idx,localMeter,d.text,localKey,originalSharp);else openBeatEditor(r.lineIndex,idx,'',0,d.text,localKey,originalSharp);});}
     }
     if(editing&&selected?.line===r.lineIndex&&selected?.measure===idx)content.classList.add('hc-selected');
     cell.append(content);
     row.append(cell);
     // A boundary shared by adjacent measures is rendered once; right-edge override applies to the next measure's left edge visually.
     if(i+1<bars.length&&d.meta.right){cell.dataset.rightStyle=d.meta.right;}
    }
    const last=measureData(bars[bars.length-1]),edge=last.meta.right||(r.repeat&&offset+4>=r.bars.length?'repeatEnd':'single');
    const end=node('div','hc-repeat hc-end-boundary');end.append(boundaryNode(edge,r.lineIndex,offset+bars.length-1,'right','',meter));end.style.gridColumn=String(bars.length+1);row.append(end);for(const run of voltaRuns(bars)){row.classList.add('hc-row-ending');const v=node('span','hc-volta',run.number+'.');v.style.left=(run.start*25)+'%';v.style.width=((run.end-run.start+1)*25)+'%';if(editing){v.tabIndex=0;v.setAttribute('role','button');v.setAttribute('aria-label','編輯反覆結尾 '+run.number);const edit=()=>openVolta(Array.from({length:run.end-run.start+1},(_,i)=>({line:r.lineIndex,measure:offset+run.start+i})),run.number);v.addEventListener('dblclick',edit);v.addEventListener('keydown',e=>{if(e.key==='Enter')edit();});v.addEventListener('click',()=>{if(matchMedia('(pointer:coarse)').matches)edit();});}row.append(v);}rowHandle(row,r.lineIndex,offset);elements.push(row);
   }
  }
  else {if(r.type==='section')sectionName=r.value;const el=node('div',r.type==='section'?'hc-section':'hc-comment',r.value);if(editing&&['section','comment'].includes(r.type)&&Number.isInteger(r.lineIndex)){el.tabIndex=0;el.setAttribute('role','button');el.addEventListener('click',()=>beginInline(el,r.value,v=>editTag(source.value,r.lineIndex,r.type==='section'?'start_of_grid':'comment',v)));el.addEventListener('keydown',e=>{if(e.target===el&&e.key==='Enter')beginInline(el,r.value,v=>editTag(source.value,r.lineIndex,r.type==='section'?'start_of_grid':'comment',v));});}elements.push(el);}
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
 fitLabels();fit();paintSelection();refreshDebugSummary();
 updateHistoryButtons();
}
function fitLabels(){
 for(const content of paper.querySelectorAll('.hc-measure-content')){
  const labels=[...content.querySelectorAll('.hc-measure-label')];
  for(const l of labels){l.style.fontSize='';l.style.maxWidth='';}
  const used=labels.filter(l=>l.textContent.trim());
  for(let i=0;i<used.length;i++){
   const el=used[i],parent=el.parentElement;
   const box=content.getBoundingClientRect(),start=parent.getBoundingClientRect().left;
   const edge=i+1<used.length?Math.min(box.right,used[i+1].parentElement.getBoundingClientRect().left):box.right;
   const zoom=content.clientWidth?box.width/content.clientWidth:1;
   const available=Math.max(0,edge-start-2*(zoom||1));
   if(available<=0)continue;
   let size=parseFloat(getComputedStyle(el).fontSize);
   // A chord may occupy empty beats only; never cross the next occupied beat or bar.
   for(let j=0;j<5;j++){const actual=el.getBoundingClientRect().width;if(actual<=available+.05||!actual)break;size=fitChordFont(size,actual,available)*.995;el.style.fontSize=size+'px';}
  }
 }
}
function fit(){if(!active||!paper)return;const w=paper.parentElement.clientWidth;if(w>0)paper.style.zoom=String(Math.min(1,w/(210*96/25.4)));}
function makeAction(label,fn){const b=node('button','hc-edit-action',label);b.type='button';b.addEventListener('click',fn);return b;}
function targetKey(t){return [t.line,t.measure,t.kind,t.side||'',t.beat??''].join(':');}
function targets(){return [...paper.querySelectorAll('[data-hc-target]')];}
function paintSelection(){if(!paper)return;for(const el of targets()){el.classList.toggle('hc-range-selected',rangeKeys.has(el.dataset.hcTarget));el.classList.toggle('hc-caret',el.dataset.hcTarget===cursorKey);}}
function resetSelection(){wholeMeasure=false;wholeRow=false;rangeAnchor=null;rangeKeys.clear();cursorKey='';selected=null;}
function chooseTarget(el,extend=false,toggle=false){
 const t=el._hcTarget,k=el.dataset.hcTarget;if(!t)return;wholeMeasure=false;wholeRow=false;
 if(extend&&rangeAnchor){const all=targets(),a=all.findIndex(x=>x.dataset.hcTarget===rangeAnchor),b=all.indexOf(el);if(a>=0&&b>=0)rangeKeys=new Set(all.slice(Math.min(a,b),Math.max(a,b)+1).map(x=>x.dataset.hcTarget));}
 else if(toggle){if(rangeKeys.has(k))rangeKeys.delete(k);else rangeKeys.add(k);rangeAnchor=k;}
 else{rangeKeys=new Set([k]);rangeAnchor=k;}
 cursorKey=k;selected={line:t.line,measure:t.measure};paintSelection();
}
function insertAfterCursor(line,measure,op){
 const next=rowOperation(source.value,line,measure,op),targetLine=line+Math.floor(measure/4)+1;
 resetSelection();applySource(next);
 const el=targets().find(e=>e._hcTarget.line===targetLine&&e._hcTarget.kind!=='bar');
 if(el){chooseTarget(el);el.focus({preventScroll:true});}
}
function rowHandle(row,line,measure){
 if(!editing)return;const h=node('button','hc-row-handle');h.type='button';h.title='選取整行（Delete 刪除）';h.setAttribute('aria-label','選取整行');h.addEventListener('click',()=>{const els=[...row.querySelectorAll('[data-hc-target]')];if(!els.length)return;rangeKeys=new Set(els.map(e=>e.dataset.hcTarget));cursorKey=els[0].dataset.hcTarget;rangeAnchor=cursorKey;selected={line,measure};wholeMeasure=false;wholeRow=true;paintSelection();h.focus({preventScroll:true});});row.append(h);
}
function selectedMeasures(){return chosenTargets().filter(t=>t.kind!=='note').map(t=>({line:t.line,measure:t.measure}));}
function openVolta(selection=selectedMeasures(),number='1'){if(!selection.length){status.textContent='請先選取小節';return;}editorDialog('反覆結尾 Volta',(body,save)=>{const sel=selectField(body,'結尾',[['1','第一結尾'],['2','第二結尾'],['3','第三結尾'],['','移除']],number);save(()=>applySource(setVolta(source.value,selection,sel.value)));});}
function toggleMeasure(el){const t=el._hcTarget;if(t.kind==='note'){chooseTarget(el,false,true);return;}const group=targets().filter(x=>x._hcTarget.kind!=='note'&&x._hcTarget.line===t.line&&x._hcTarget.measure===t.measure);const remove=group.every(x=>rangeKeys.has(x.dataset.hcTarget));for(const x of group){if(remove)rangeKeys.delete(x.dataset.hcTarget);else rangeKeys.add(x.dataset.hcTarget);}wholeRow=false;wholeMeasure=false;cursorKey=el.dataset.hcTarget;selected={line:t.line,measure:t.measure};paintSelection();}
function beginChordTyping(el,first,fromTouch=false){
 if(!active||!editing||!allowed()||editSession||multiMode)return;
 const t=el._hcTarget;if(!t||!['beat','measure'].includes(t.kind))return;
 const base=source.value,k=el.dataset.hcTarget,content=el.closest('.hc-measure-content');
 if(!fromTouch&&t.kind==='measure'&&meterCount(t.meter)){const r=parse(base).rows.find(x=>x.lineIndex===t.line);const raw=measureData(r.bars[t.measure]).text;openLegacyEditor(t.line,t.measure,t.meter,raw,t.key,t.sourceSharp,{beat:Number(el._hcLegacyBeat||0),first});return;}
 const input=node('input','hc-direct-input');input.type='text';input.autocomplete='off';input.spellcheck=false;const current=readTarget(t)?.text||'';input.value=fromTouch?(current==='.'?'':current):first;input.setAttribute('aria-label','直接輸入和弦');input.setAttribute('inputmode','text');input.setAttribute('autocapitalize','none');
 const box=content.getBoundingClientRect(),slot=el.getBoundingClientRect(),z=content.clientWidth?box.width/content.clientWidth:1;
 const siblings=[...content.querySelectorAll('.hc-beat')],at=siblings.indexOf(el);
 let edge=box.right;if(at>=0){for(const sib of siblings.slice(at+1)){if(sib.querySelector('.hc-measure-label')?.textContent.trim()){edge=sib.getBoundingClientRect().left;break;}}}
 const width=Math.max(8,(edge-slot.left)/(z||1)-2);input.style.width=width+'px';
 el.classList.add('hc-direct-open');el.append(input);let done=false;
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),baseSize=parseFloat(getComputedStyle(el).fontSize);
 function preview(){const v=normalizeChord(input.value);if(ctx){ctx.font='600 '+baseSize+'px Arial';const w=ctx.measureText(v).width;input.style.fontSize=Math.max(6,fitChordFont(baseSize,w,width-5))+'px';}const issues=chordIssues(v,'');input.title=issues.map(x=>x.message).join('；');}
 function close(save,move=0){if(done)return;done=true;editSession=null;
  if(!active||!allowed()||source.value!==base){input.remove();el.classList.remove('hc-direct-open');return;}
  let msg='';try{if(save){const v=normalizeChord(input.value.trim());const issues=chordIssues(v.replace(/~/g,' '),'');const next=fromTouch&&input.value===(current==='.'?'':current)?base:writeTarget(base,t,{kind:t.kind,text:v||'.'});if(next!==base)applySource(next);else render();if(issues.length)msg='已保留輸入，請核對：'+issues.map(x=>x.message).join('；');}else render();}catch(e){render();msg=e.message;}
  const list=targets().filter(x=>['beat','measure'].includes(x._hcTarget.kind));const i=list.findIndex(x=>x.dataset.hcTarget===k);const next=move?list[i+move]:list[i];if(next){chooseTarget(next);next.focus({preventScroll:true});}if(msg)status.textContent=msg;
 }
 editSession={direct:true,commit:()=>close(true),cancel:()=>close(false)};
 input.addEventListener('input',preview);input.addEventListener('pointerdown',e=>e.stopPropagation());input.addEventListener('click',e=>e.stopPropagation());input.addEventListener('dblclick',e=>e.stopPropagation());
 input.addEventListener('keydown',e=>{e.stopPropagation();if(e.isComposing)return;if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();close(true,e.shiftKey?-1:1);}else if(e.key==='Escape'){e.preventDefault();close(false);}});
 input.addEventListener('blur',()=>close(true));input.focus();if(fromTouch){if(t.kind==='measure'&&meterCount(t.meter)){const n=meterCount(t.meter),tokens=[...input.value.matchAll(/[^\s~]+/g)],beat=Number(el._hcLegacyBeat||0),idx=tokens.findIndex((_,i)=>Math.floor(i*n/tokens.length)===beat);if(idx>=0)input.setSelectionRange(tokens[idx].index,tokens[idx].index+tokens[idx][0].length);else input.setSelectionRange(input.value.length,input.value.length);}else input.select();}else input.setSelectionRange(first.length,first.length);preview();
}
function bindTarget(el,t,fn){el._hcTarget=t;el.dataset.hcTarget=targetKey(t);el._hcEdit=fn;
 el.addEventListener('click',e=>{if(t.kind==='measure')el._hcLegacyBeat=e.target.closest('[data-legacy-beat]')?.dataset.legacyBeat||'0';if(multiMode){toggleMeasure(el);return;}if(dragMoved||e.shiftKey||e.ctrlKey||e.metaKey){dragMoved=false;return;}chooseTarget(el);if(t.kind==='bar'){rangeKeys=new Set(targets().filter(x=>x._hcTarget.line===t.line&&x._hcTarget.measure===t.measure).map(x=>x.dataset.hcTarget));wholeMeasure=true;paintSelection();}el.focus({preventScroll:true});});
 el.addEventListener('dblclick',e=>{e.preventDefault();if(multiMode)return;chooseTarget(el);fn();});
 el.addEventListener('keydown',e=>{if(e.target!==el)return;if(!multiMode&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.isComposing&&/^[a-gA-GnN.%\-]$/.test(e.key)&&['beat','measure'].includes(t.kind)){e.preventDefault();e.stopPropagation();chooseTarget(el);beginChordTyping(el,e.key);return;}if(e.key==='Enter'||e.key==='F2'){e.preventDefault();e.stopPropagation();chooseTarget(el);if(e.key==='Enter'&&t.kind==='bar'&&t.side==='right'){insertAfterCursor(t.line,t.measure,'insert');}else fn();}});
}
function beginNote(el,line,index,value){
 finishInline();const input=node('textarea','hc-note-input');input.value=value;el.replaceChildren(input);let done=false;const base=source.value;
 const size=()=>{input.style.height='0px';input.style.height=input.scrollHeight+'px';};input.addEventListener('input',size);
 const close=save=>{if(done)return;done=true;editSession=null;if(!active||!allowed()||source.value!==base)return;if(save){const next=setNote(base,line,index,input.value);if(next!==base){applySource(next);return;}}render();};
 editSession={commit:()=>close(true),cancel:()=>close(false)};input.addEventListener('blur',()=>close(true));input.addEventListener('keydown',e=>{e.stopPropagation();if(e.isComposing)return;if(e.key==='Escape'){e.preventDefault();close(false);}else if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();close(true);}});input.focus();input.setSelectionRange(value.length,value.length);size();
}
function readTarget(t){
 const r=parse(source.value).rows.find(x=>x.lineIndex===t.line);if(!r)return null;
 if(t.kind==='note')return {kind:'note',text:r.cells[t.measure]};
 const d=measureData(r.bars[t.measure]);if(t.kind==='bar')return {kind:'bar',style:t.style,time:t.explicitMeter,side:t.side};
 if(t.kind==='beat'){const b=beatData(d.text,t.meter);return {kind:'beat',text:shiftText(b.slots[t.beat]||'.',shift,true)};}
 return {kind:'measure',text:shiftText(d.text,shift,true)};
}
function writeTarget(src,t,v,clear=false){
 if(t.kind==='bar'){if(clear||v.kind!=='bar')return src;return setBoundary(src,t.line,t.measure,t.side,t.side==='left'?v.time||'':'',v.style);}
 if(t.kind==='note')return setNote(src,t.line,t.measure,clear?'':v.text||'');
 if(v.kind==='bar'||v.kind==='note')return src;
 const raw=clear?'.':shiftText(normalizeChord(String(v.text||'.')),-shift,t.sourceSharp);if(/[|\r\n]/.test(raw))throw Error('貼上內容含不支援的小節分隔符');
 if(t.kind==='beat'){if(raw.includes('~'))throw Error('不能將多拍內容貼入單拍');return setBeat(src,t.line,t.measure,t.meter,t.beat,raw);}
 return changeMeasure(src,t.line,t.measure,d=>{d.text=raw;return d;});
}
function chosenTargets(){return targets().filter(e=>rangeKeys.has(e.dataset.hcTarget)).map(e=>e._hcTarget);}
function clearChosen(){if(wholeMeasure&&selected){const next=deleteMeasure(source.value,selected.line,selected.measure);resetSelection();applySource(next);return;}if(wholeRow&&selected){const next=rowOperation(source.value,selected.line,selected.measure,'delete');resetSelection();applySource(next);return;}let next=source.value;for(const t of chosenTargets())next=writeTarget(next,t,{kind:t.kind,text:'.'},true);applySource(next);}
function copyChosen(e){const ts=chosenTargets();if(!ts.length)return;const values=ts.map(readTarget).filter(Boolean);clip=values;e.clipboardData.setData('application/x-clc-chords',JSON.stringify(values));e.clipboardData.setData('text/plain',values.map(v=>v.kind==='bar'?'|':v.text==='.'?'':v.text).join('\t'));e.preventDefault();}
function pasteChosen(e){const all=targets(),start=all.findIndex(x=>x.dataset.hcTarget===cursorKey);if(start<0)return;let values;try{values=JSON.parse(e.clipboardData.getData('application/x-clc-chords'));}catch(_){values=null;}if(!Array.isArray(values)){const txt=e.clipboardData.getData('text/plain');if(!txt)return;const previous=clip?.map(v=>v.kind==='bar'?'|':v.text==='.'?'':v.text).join('\t');values=previous===txt?clip:txt.split(/\t|\r?\n/).map(text=>({kind:'beat',text}));}if(values.length>500)return;e.preventDefault();let next=source.value;try{let pos=start;for(const v of values){while(pos<all.length&&((all[pos]._hcTarget.kind==='bar')!==(v.kind==='bar')||(all[pos]._hcTarget.kind==='note')!==(v.kind==='note')))pos++;if(pos>=all.length)throw Error('貼上位置不足，請先新增小節');next=writeTarget(next,all[pos++]._hcTarget,v);}applySource(next);}catch(err){status.textContent=err.message;}}
function snapshot(){return {source:source.value,fontPt,spacing,shift};}
function remember(before=snapshot()){undoStack.push(before);if(undoStack.length>100)undoStack.shift();redoStack=[];}
function updateHistoryButtons(){for(const [op,stack] of [['undo',undoStack],['redo',redoStack]]){const b=panel?.querySelector('[data-edit="'+op+'"]');if(b)b.disabled=!stack.length;}const restore=panel?.querySelector('[data-edit="restore"]');if(restore)restore.disabled=!defaultState;}
function restoreState(d){source.value=d.source;fontPt=d.fontPt;spacing=d.spacing;shift=d.shift;resetSelection();sliderState=null;$('hc-font').value=fontPt;$('hc-font-label').textContent=fontPt+' pt';$('hc-spacing').value=spacing;$('hc-spacing-label').textContent=spacing.toFixed(2)+' 倍';render();}
function applySource(next){if(!active||!allowed()||next===source.value)return;remember();source.value=next;render();status.textContent='已修改，尚未儲存雲端';if(!document.querySelector('dialog.hc-dialog[open]'))targets().find(el=>el.dataset.hcTarget===cursorKey)?.focus({preventScroll:true});}
function historyStep(redo){if(!active||!allowed())return;finishInline();const from=redo?redoStack:undoStack,to=redo?undoStack:redoStack;if(!from.length)return;to.push(snapshot());restoreState(from.pop());status.textContent=redo?'已重做':'已復原';}
function changeShift(delta){if(!active||!allowed())return;finishInline();const next=delta===0?0:Math.max(-11,Math.min(11,shift+delta));if(next===shift)return;remember();shift=next;render();}
function resetDefault(){if(!active||!allowed()||!defaultState)return;finishInline();if(!confirm('回復此歌曲的預設值？'))return;remember();restoreState(defaultState);status.textContent='已回復此歌曲預設值';}
function moveDownloads(){const d=$('hc-downloads');if(!d||!downloadMedia)return;(downloadMedia.matches?$('hc-sidebar'):panel).append(d);}
function finishInline(){if(editSession)editSession.commit();}
function metaField(name,value,transform){
 const el=node('div','hc-meta-value');el.append(node('span','hc-meta-label',name+'：'));const field=node('span','hc-meta-field',value||'—');el.append(field);
 if(editing){field.tabIndex=0;field.setAttribute('role','button');field.setAttribute('aria-label','編輯 '+name);const edit=()=>beginInline(field,value,transform);field.addEventListener('click',edit);field.addEventListener('keydown',e=>{if(e.target===field&&e.key==='Enter'){e.preventDefault();edit();}});}
 return el;
}
function beginInline(el,value,transform){
 if(!editing||!active||!allowed())return;if(editSession){finishInline();return;}
 const input=node('input','hc-inline-input');input.type='text';input.value=value;input.autocomplete='off';input.spellcheck=false;el.classList.add('hc-inline-open');el.replaceChildren(input);
 let done=false;const base=source.value;
 const close=(save)=>{if(done)return;done=true;editSession=null;if(!active||!allowed()||source.value!==base)return;try{if(save){const next=transform(input.value);if(next!==base){applySource(next);return;}}}catch(e){status.textContent=e.message;}render();};
 editSession={commit:()=>close(true),cancel:()=>close(false)};
 input.addEventListener('click',e=>e.stopPropagation());input.addEventListener('keydown',e=>{e.stopPropagation();if(e.isComposing)return;if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();close(true);}else if(e.key==='Escape'){e.preventDefault();close(false);}});input.addEventListener('blur',()=>close(true));input.focus();input.select();
}
function beginMeasure(el,line,measure,value){
 if(!editing||shift!==0)return;
 if(editSession)finishInline();el=paper.querySelector('[data-hc-line="'+line+'"][data-hc-measure="'+measure+'"]')||el;
 selected={line,measure};for(const c of paper.querySelectorAll('.hc-selected'))c.classList.remove('hc-selected');el.classList.add('hc-selected');const content=value.replace(/^([12])\.\s*/,'')==='.'?'':value.replace(/^([12])\.\s*/,'');beginInline(el,content,v=>editMeasure(source.value,line,measure,v));
}
function editMeta(tag){
 finishInline();const parsed=parse(source.value),bar=parsed.rows.find(r=>r.type==='bars');const first=parsed.rows.find(r=>r.type===tag&&(!bar||r.lineIndex<bar.lineIndex));const v=prompt(tag==='key'?'歌曲 Key（可留空）':'BPM（可留空）',first?.value||'');if(v===null)return;
 try{const next=setMeta(source.value,tag,tag==='tempo'&&v.trim()?bpmValue(v):v);if(tag==='key'&&next!==source.value){remember();source.value=next;shift=0;render();status.textContent='已修改原始 Key，尚未儲存雲端';}else applySource(next);}catch(e){status.textContent=e.message;}
}
function restoreVideo(){const v=$('ytSuggestVideo');if(v&&videoHome){videoHome.insertBefore(v,videoNext?.parentNode===videoHome?videoNext:null);videoHome=null;videoNext=null;}}
function close(restore=true){
 if(!active)return;
 if(editSession){if(allowed())finishInline();else editSession.cancel();}cacheDraft();++loadGeneration;loadingSong=false;editing=false;resetSelection();undoStack=[];redoStack=[];sliderState=null;
 active=false;document.body.classList.remove('hc-active');panel.hidden=true;$('hc-sidebar').hidden=true;restoreVideo();lastYtTitle='';window.dispatchEvent(new CustomEvent('hymn-chord-song',{detail:null}));
 for(const [e,was] of oldHidden)e.classList.toggle('hc-suppressed',was);
 oldHidden=[];tab.setAttribute('aria-selected','false');
 if(restore && typeof switchLyricsTab==='function')switchLyricsTab(lastMode);
}
function sync(){
 if(!tab)return;
 tab.hidden=false;
 if(ready&&uid!==viewIdentity()){const title=active?parse(source.value).title:'';const id=selectedSongId;if(editSession)editSession.cancel();for(const d of document.querySelectorAll('dialog.hc-dialog'))d.remove();++loadGeneration;loadingSong=false;drafts.clear();selectedSongKey='';selectedSongId='';defaultState=null;undoStack=[];redoStack=[];resetSelection();uid=viewIdentity();editing=active&&allowed();if(active)loadNamed(title||'神本為大',id);else source.value='';}
 if(!deepOpened){const initial=window.HymnInitialWorkspace;const q=new URLSearchParams(location.search),title=q.get('chord');if(initial?.mode==='chords'||q.get('mode')==='chords'||(title&&title.length<=120)){deepOpened=true;open(initial?.mode==='chords'?initial:null);}}
}
function open(initial=null){
 if(active)return;
 if(typeof addSongMode!=='undefined'&&addSongMode)exitAddSongMode();
 if(!ready)build();
 const nextUid=viewIdentity();
 if(uid!==nextUid){uid=nextUid;source.value=blankChart('神本為大');shift=0;fontPt=16;spacing=1.25;defaultState=snapshot();}
 lastMode=$('tabPpt').getAttribute('aria-selected')==='true'?'ppt':'print';
 if(typeof isPaperEditorActive==='function'&&isPaperEditorActive())document.activeElement.blur();
 active=true;editing=allowed();
 const ppt=$('pptWorkspace');if(ppt&&!ppt.classList.contains('hidden'))switchLyricsTab('print');
 for(const id of ['addSongBody','backToSearchRow','addSongLinkRow','pptExtraSongs','printWorkspace','pptWorkspace','rightPreview']){
  const e=$(id);if(e){oldHidden.push([e,e.classList.contains('hc-suppressed')]);e.classList.add('hc-suppressed');}
 }
 $('tabPrint').setAttribute('aria-selected','false');$('tabPpt').setAttribute('aria-selected','false');tab.setAttribute('aria-selected','true');
 document.body.classList.add('hc-active');panel.hidden=false;$('hc-sidebar').hidden=false;const v=$('ytSuggestVideo');if(v){videoHome=v.parentNode;videoNext=v.nextSibling;$('hc-video-home').append(v);}const q=new URLSearchParams(location.search);const requested=initial?.title||q.get('song')||q.get('chord');const requestedId=initial?.id||q.get('songId')||'';const u=new URL(location.href);u.searchParams.set('mode','chords');if(requested){u.searchParams.set('song',requested);if(/^[a-f0-9]{24}$/.test(requestedId))u.searchParams.set('songId',requestedId);else u.searchParams.delete('songId');}u.searchParams.delete('chord');history.replaceState(history.state,'',u.href);if(requested&&requested.length<=120)loadNamed(requested,requestedId);else if(typeof currentSong!=='undefined'&&currentSong._loaded)syncCurrentSong();else loadNamed('神本為大');document.fonts?.ready?.then(()=>{if(active&&!editSession)render();});
}
// Exact library match only: never attach a preset to an ambiguous version.
function chordNameKey(t){return String(t||'').normalize('NFKC').toLowerCase().replace(/[【】《》\s]/g,'').replace(/祢/g,'你');}
function matchChordEntries(title,rows){const key=chordNameKey(title);return rows.filter(e=>[e.t,...(Array.isArray(e.a)?e.a:[])].some(n=>chordNameKey(n)===key));}
async function librarySongId(title){
 const q=chordNameKey(title);if(!q||q==='未命名歌譜')throw Error('請先填寫歌名');
 const idx=await window.db.collection('hymn_meta').doc('index').get();
 if(!idx.exists||!Array.isArray(idx.data().songs))throw Error('歌曲索引未能讀取，停止操作');
 const rows=matchChordEntries(title,idx.data().songs);
 if(rows.length>1)throw Error('歌詞庫有同名版本，暫不能自動選定');
 if(rows.length===1){if(rows[0].on!==true||!/^[a-f0-9]{24}$/.test(rows[0].i))throw Error('歌曲已停用或 ID 不正確');return rows[0].i;}
 throw Error('找不到歌曲，可由批次匯入建立待補歌詞資料');
}
async function preset(action,btn){
 if(!active||!allowed()||!window.db)return;
 const user=window.auth.currentUser, original=source.value,title=parse(original).title;
 const payload={title:title.slice(0,120),source:addOriginalLink(original,catalogOriginal(title,window.HymnOriginalFolders)),fontPt,spacing,format:'A4'};
 if(action==='preset-save'&&!confirm('將「'+title+'」的原 Key 和弦譜及目前 A4 字級、行距存為雲端預設？'+(shift?'（本次移調僅供預覽／下載，不覆寫原 Key。）':'')))return;
 btn.disabled=true;status.textContent='處理中…';
 try{
  const id=selectedSongId||await librarySongId(title);
  if(!active||!allowed()||window.auth.currentUser.uid!==user.uid||source.value!==original)throw Error('歌曲或登入狀態已變更，請重試');
  const ref=window.db.collection('hymn_chord_layouts').doc(id);
  if(action==='preset-save'){
   if(!parse(original).rows.some(r=>r.type==='bars'))throw Error('歌譜沒有小節');
   if(payload.source.length>50000)throw Error('歌譜太長');
   await ref.set({...payload,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedBy:user.email});
   if(active&&allowed()&&source.value===original){source.value=payload.source;defaultState={source:payload.source,fontPt:payload.fontPt,spacing:payload.spacing,shift:0};render();}
   status.textContent='已存為雲端和弦譜預設（A4）';
  }else{
   const snap=await ref.get();if(!snap.exists)throw Error('尚無雲端和弦譜預設');
   if(!active||!allowed()||window.auth.currentUser.uid!==user.uid||source.value!==original)throw Error('歌曲或登入狀態已變更，請重試');
   const d=snap.data();if(typeof d.source!=='string'||!parse(d.source).rows.some(r=>r.type==='bars'))throw Error('預設格式不完整');
   if(!confirm('載入雲端預設？目前未儲存的編輯將被取代。')){status.textContent='已取消';return;}
   undoStack=[];redoStack=[];selected=null;source.value=d.source;shift=0;fontPt=Math.max(10,Math.min(36,Number(d.fontPt)||16));spacing=Math.max(1,Math.min(2.5,Number(d.spacing)||1.25));
   defaultState=snapshot();restoreState(defaultState);
   status.textContent='已載入雲端和弦譜預設';
  }
 }catch(err){status.textContent=err.code==='permission-denied'?'雲端權限尚未開放，請確認 hymn_chord_layouts 線上規則；可先儲存本機。':err.message||'預設操作失敗';}
 finally{btn.disabled=false;}
}
// Use existing song IDs and Superuser Firestore rules; never overwrite an existing chart during batch import.
function songIdentity(title,id){return id||String(title).normalize('NFKC').replace(/[【】《》\s]/g,'');}
function cacheDraft(){if(active&&allowed()&&selectedSongKey&&defaultState&&source)drafts.set(selectedSongKey,{state:snapshot(),baseline:defaultState,undo:undoStack.slice(),redo:redoStack.slice()});}
function syncCurrentSong(){if(!active||typeof currentSong==='undefined'||!currentSong._loaded)return;const title=String(currentSong.title||'').replace(/[【】]/g,'').trim();if(title)loadNamed(title,currentSong._id||'');}
async function loadNamed(title,songId=''){
 if(!active)return;
 const identity=songIdentity(title,songId);if(identity===selectedSongKey&&(defaultState||loadingSong))return;
 cacheDraft();const run=++loadGeneration;loadingSong=false;selectedSongKey=identity;selectedSongId=/^[a-f0-9]{24}$/.test(songId)?songId:'';
 const cached=drafts.get(identity);if(cached){defaultState=cached.baseline;undoStack=cached.undo.slice();redoStack=cached.redo.slice();restoreState(cached.state);status.textContent='已載入本次編輯';return;}
 const user=viewIdentity();
 resetSelection();source.value='{title: '+title.replace(/[{}\r\n]/g,'')+'}';shift=0;defaultState=null;undoStack=[];redoStack=[];selected=null;fontPt=16;spacing=1.25;restoreState(snapshot());
 loadingSong=true;status.textContent='讀取和弦譜…';
 const original=source.value;
 try{
  const id=selectedSongId||await librarySongId(title);
  const snap=await window.db.collection('hymn_chord_layouts').doc(id).get();
  if(run!==loadGeneration||!active||viewIdentity()!==user||source.value!==original)return;
  selectedSongId=id;
  if(!snap.exists){if(!allowed()){render();status.textContent='此歌曲尚未建立和弦譜。';return;}if(title==='信心英雄'){source.value=sample;defaultState=snapshot();render();status.textContent='原始測試範本';return;}source.value=blankChart(title);defaultState=snapshot();render();status.textContent='尚無和弦譜，已建立空白預設模板。';return;}
  const d=snap.data();if(typeof d.source!=='string'||!parse(d.source).rows.some(r=>r.type==='bars'))throw Error('和弦譜資料不完整');
  undoStack=[];redoStack=[];selected=null;source.value=d.source;fontPt=Math.max(10,Math.min(36,Number(d.fontPt)||16));spacing=Math.max(1,Math.min(2.5,Number(d.spacing)||1.25));
  defaultState=snapshot();restoreState(defaultState);
  status.textContent='已載入雲端和弦譜';
 }catch(e){if(run===loadGeneration&&active&&source.value===original)status.textContent=e.code==='permission-denied'?'和弦譜讀取權限尚未發布，請聯絡管理者。':'讀取失敗：'+(e.message||e);}finally{if(run===loadGeneration)loadingSong=false;}
}
async function syncOriginalFolders(){
 if(!active||!allowed()||!window.db)return;finishInline();
 const button=$('hc-sync-folders'),result=$('hc-import-result'),catalog=window.HymnOriginalFolders||[];
 const dirty=(a,b)=>!!a&&!!b&&(a.source!==b.source||a.fontPt!==b.fontPt||a.spacing!==b.spacing);
 if(dirty(snapshot(),defaultState)||[...drafts.values()].some(d=>dirty(d.state,d.baseline))){result.textContent='請先儲存未完成的歌譜編輯，再同步原譜連結。';return;}
 if(!catalog.length){result.textContent='原譜對照表尚未載入';return;}
 if(!confirm('同步 '+catalog.length+' 首原譜資料夾連結？只補缺少的連結，保留原有歌譜及連結。'))return;
 const user=window.auth.currentUser,idxRef=window.db.collection('hymn_meta').doc('index'),updated=[],same=[],fail=[];button.disabled=true;let currentChanged=false;
 try{for(const entry of catalog){if(!active||!allowed()||window.auth.currentUser.uid!==user.uid){fail.push('登入狀態變更，停止');break;}try{
 const outcome=await window.db.runTransaction(async tx=>{const idx=await tx.get(idxRef);if(!idx.exists||!Array.isArray(idx.data().songs))throw Error('索引無法讀取');const hits=matchChordEntries(entry.title,idx.data().songs);if(hits.length!==1||!hits[0].on||!/^[a-f0-9]{24}$/.test(hits[0].i))throw Error('無唯一有效歌曲');const id=hits[0].i,ref=window.db.collection('hymn_chord_layouts').doc(id),snap=await tx.get(ref);if(!snap.exists||typeof snap.data().source!=='string')throw Error('尚無儲存歌譜');const old=snap.data().source;if(!matchChordEntries(parse(old).title,[hits[0]]).length)throw Error('歌譜名稱不一致');const next=addOriginalLink(old,entry.originalFolderUrl);if(next.length>50000)throw Error('歌譜過長');if(next!==old)tx.update(ref,{source:next,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedBy:user.email});return {id,changed:next!==old};});
 (outcome.changed?updated:same).push(entry.title);if(outcome.changed&&selectedSongId===outcome.id)currentChanged=true;
 }catch(e){fail.push(entry.title+'：'+e.message);}result.textContent='原譜連結：補齊 '+updated.length+'，已存在 '+same.length+'，未成功 '+fail.length;}
 if(updated.length){const title=parse(source.value).title,id=selectedSongId;drafts.clear();if(currentChanged){selectedSongKey='';defaultState=null;await loadNamed(title,id);}}
 result.textContent=['已補齊 '+updated.length+' 首：'+updated.join('、'),'保留既有 '+same.length+' 首：'+same.join('、'),'未成功 '+fail.length+' 項：'+fail.join('\n')].join('\n');
 }finally{button.disabled=false;}
}
async function importBpmBatch(batch,user,result){
 const items=batch.songs;if(!Array.isArray(items)||!items.length||items.length>100)throw Error('請使用 1–100 首 BPM 更新檔');
 finishInline();
 const dirty=(a,b)=>!!a&&!!b&&(a.source!==b.source||a.fontPt!==b.fontPt||a.spacing!==b.spacing);
 if(dirty(snapshot(),defaultState)||[...drafts.values()].some(d=>dirty(d.state,d.baseline)))throw Error('有尚未儲存的歌譜編輯；請先儲存，再匯入 BPM 更新檔。');
 const seen=new Set();const list=items.map(x=>{if(typeof x.title!=='string'||!x.title.trim()||x.title.length>120||seen.has(chordNameKey(x.title)))throw Error('歌名空白、過長或重複');seen.add(chordNameKey(x.title));return {title:x.title,bpm:bpmValue(x.bpm)};});
 if(!confirm('更新 '+list.length+' 首的既有歌譜標題 BPM（包含已有速度）；僅修改 BPM，不新增歌曲、不覆蓋和弦、歌詞或排版。確定？')){result.textContent='已取消';return;}
 const idxRef=window.db.collection('hymn_meta').doc('index');
 const updated=[],same=[],fail=[],changedIds=new Set();let currentChanged=false;
 for(const song of list){
  if(!active||!allowed()||window.auth.currentUser.uid!==user.uid){fail.push('登入狀態已變更，停止剩餘更新');break;}
  try{
   const outcome=await window.db.runTransaction(async tx=>{
    const idx=await tx.get(idxRef);if(!idx.exists||!Array.isArray(idx.data().songs))throw Error('歌曲索引無法讀取');
    const hits=matchChordEntries(song.title,idx.data().songs);if(hits.length!==1||hits[0].on!==true||!/^[a-f0-9]{24}$/.test(hits[0].i))throw Error('無唯一有效歌曲 ID');
    const id=hits[0].i,ref=window.db.collection('hymn_chord_layouts').doc(id),snap=await tx.get(ref);
    if(!snap.exists||typeof snap.data().source!=='string')throw Error('尚無已儲存的歌譜，不建立空白資料');
    const old=snap.data().source;if(chordNameKey(parse(old).title)!==chordNameKey(song.title)&&!matchChordEntries(parse(old).title,[hits[0]]).length)throw Error('歌譜名稱不一致');
    const next=patchHeaderBpm(old,song.bpm);if(next.length>50000)throw Error('歌譜過長');
    if(next!==old)tx.update(ref,{source:next,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedBy:user.email});
    return {id,changed:next!==old};
   });
   (outcome.changed?updated:same).push(song.title+'：'+song.bpm);if(outcome.changed){changedIds.add(outcome.id);if(selectedSongId===outcome.id)currentChanged=true;}
  }catch(e){fail.push(song.title+'：'+e.message);}
  result.textContent='BPM 已更新 '+updated.length+'；相同 '+same.length+'；未成功 '+fail.length;
 }
 // All cached drafts were clean before import. Avoid showing stale tempo after returning to a song.
 if(changedIds.size){const title=parse(source.value).title,id=selectedSongId;drafts.clear();if(currentChanged){selectedSongKey='';defaultState=null;await loadNamed(title,id);}}
 result.textContent=['BPM 已更新 '+updated.length+' 首：'+updated.join('、'),'原本相同 '+same.length+' 首：'+same.join('、'),'未成功 '+fail.length+' 項：'+fail.join('\n'),'待查速度：'+(Array.isArray(batch.unresolved)?batch.unresolved.map(x=>x.title).join('、'):'')].join('\n');
}
async function importBatch(file){
 if(!file||!active||!allowed()||!window.db)return;
 const user=window.auth.currentUser, input=$('hc-import-file'), result=$('hc-import-result'); input.disabled=true;
 try{
  if(file.size>3000000)throw Error('檔案過大');
  const batch=JSON.parse(await file.text());
  if(batch.kind==='bpm-update-v1'){await importBpmBatch(batch,user,result);return;}
  if(!Array.isArray(batch.songs)||!batch.songs.length||batch.songs.length>100)throw Error('請使用 1–100 首的批次 JSON');
  const seen=new Set(), ids=new Set(), candidates=[], failures=[];
  const idxRef=window.db.collection('hymn_meta').doc('index');const index=await idxRef.get();if(!index.exists||!Array.isArray(index.data().songs))throw Error('歌曲索引未能讀取，禁止新增');const entries=index.data().songs;
  const randomSongId=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
  for(const song of batch.songs){
   if(!active||!allowed()||window.auth.currentUser.uid!==user.uid)throw Error('登入狀態已變更');
   if(typeof song.title!=='string'||!song.title||song.title.length>120||typeof song.source!=='string'||song.source.length>50000||parse(song.source).title!==song.title||!parse(song.source).rows.some(r=>r.type==='bars')||seen.has(chordNameKey(song.title)))throw Error('歌譜格式錯誤或歌名重複');
   seen.add(chordNameKey(song.title));
   result.textContent='比對 '+seen.size+'/'+batch.songs.length+'：'+song.title;
   try{const allMatches=matchChordEntries(song.title,entries);const matches=allMatches.filter(e=>e.on===true);if(allMatches.length&&!matches.length)throw Error('歌曲已停用，請先恢復原紀錄');if(matches.some(e=>!/^[a-f0-9]{24}$/.test(e.i)))throw Error('歌曲 ID 不正確');const create=!matches.length;const targetIds=create?[randomSongId()]:matches.map(e=>e.i);if(create&&song.title.length>100)throw Error('新歌歌名超過100字');if(new Set(targetIds).size!==targetIds.length||targetIds.some(id=>ids.has(id)))throw Error('歌曲 ID 重複');const raw=String(song.originalFolderUrl||'');const directive='{clc_original: '+raw+'}';const original=originalLink(directive);if(raw&&!original)throw Error('原譜連結格式不正確');const enriched=original&&!originalLink(song.source)?song.source+'\n'+directive:song.source;if(enriched.length>50000)throw Error('歌譜太長');const lyrics=typeof song.lyrics==='string'&&song.lyrics.trim()?window.HymnCore.analyze(song.title,song.lyrics):null;if(lyrics?.errors.length)throw Error(lyrics.errors.join('；'));for(const id of targetIds){const target=matches.find(e=>e.i===id);const multi=matches.length>1;const targetTitle=target?.t||song.title;const label=multi?targetTitle+' ['+id.slice(-6)+']':song.title;ids.add(id);candidates.push({...song,source:enriched,id,create,targetTitle,label,matchedIds:matches.map(e=>e.i).sort(),multi,lyrics:lyrics?.normalized||'',review:[song.review&&song.review!=='無'?song.review:'',multi?'同名／別名多筆，依授權同步補入同一原譜；保留版本原歌詞及既有譜面':''].filter(Boolean).join('；')});}}catch(e){failures.push(song.title+'：'+e.message);}
  }
  const review=candidates.filter(x=>x.review&&x.review!=='無');
  if(!candidates.length){result.textContent=failures.join('\n');return;}
  const newSongs=candidates.filter(x=>x.create&&!x.lyrics);if(!confirm('可匯入 '+candidates.length+' 筆歌曲紀錄（同名／別名多筆會同步處理），其中 '+newSongs.length+' 首須建立待補歌詞：'+newSongs.map(x=>x.title).join('、')+'。\n'+failures.length+' 首無法比對；'+review.length+' 首有待確認事項。既有和弦譜不覆蓋。確認匯入？')){result.textContent='已取消';return;}
  if(!active||!allowed()||window.auth.currentUser.uid!==user.uid)throw Error('登入狀態已變更');
  const imported=[], skipped=[], created=[], filled=[], lyricsKept=[],changedIds=new Set();
  // One transaction per song: read before write, skip already saved charts even if another admin saves concurrently.
  for(const song of candidates){
   if(!active||!allowed()||window.auth.currentUser.uid!==user.uid){failures.push('登入狀態已變更，停止剩餘匯入');break;}
   try{
    const ref=window.db.collection('hymn_chord_layouts').doc(song.id);
    const saved=await window.db.runTransaction(async tx=>{
     const idx=await tx.get(idxRef);if(!idx.exists||!Array.isArray(idx.data().songs))throw Error('索引無法讀取');
     const rows=idx.data().songs;const allMatches=matchChordEntries(song.title,rows),matches=allMatches.filter(e=>e.on===true);const target=matches.find(e=>e.i===song.id);
     if(song.create?allMatches.length:!target||JSON.stringify(matches.map(e=>e.i).sort())!==JSON.stringify(song.matchedIds))throw Error('歌名比對已變更，請重新匯入');
     const songRef=window.db.collection('hymn_songs').doc(song.id);
     const songSnap=await tx.get(songRef);const snap=await tx.get(ref);
     if(snap.exists&&song.create)throw Error('歌曲 ID 衝突');const ts=()=>firebase.firestore.FieldValue.serverTimestamp();let didFill=false;let kept=false;
     if(song.create){
       if(songSnap.exists)throw Error('歌曲 ID 衝突');
       const category=['快歌','慢歌','其他'].includes(song.category)?song.category:'其他';
       const fields={title:song.title,aliases:[],category,note:'',lyrics:song.lyrics,active:true};
       tx.set(songRef,{...fields,origin:'custom',version:1,createdAt:ts(),createdBy:user.email,updatedAt:ts(),updatedBy:user.email});
       tx.set(songRef.collection('revisions').doc(),{...fields,action:song.lyrics?'create-lyrics-and-chords':'create-chord-only',version:1,editedAt:ts(),editedBy:user.email});
       const songs=[...rows,{i:song.id,t:song.title,a:[],c:category,m:'',lc:window.HymnCore.charCount(song.lyrics),on:true,b:'',bt:'',v:Date.now()}];
       tx.set(idxRef,{songs,rev:Math.max(Date.now(),Number(idx.data().rev||0)+1),count:songs.length,updatedAt:ts(),updatedBy:user.email});
     }else{
       if(!songSnap.exists||songSnap.data().active!==true)throw Error('歌曲資料不存在或已停用');
       const prior=songSnap.data();
       // Never copy the source-language lyrics into a distinct variant with no verified lyrics.
       if(song.multi&&chordNameKey(target.t)!==chordNameKey(song.title)&&!String(prior.lyrics||'').trim())throw Error('別名版本缺少專屬歌詞，先保留待確認');
       if(song.lyrics){
         if(typeof prior.lyrics!=='string')throw Error('既有歌詞欄位異常');
         if(!prior.lyrics.trim()){
           const version=Number(prior.version||0)+1;
           tx.update(songRef,{lyrics:song.lyrics,version,updatedAt:ts(),updatedBy:user.email});
           tx.set(songRef.collection('revisions').doc(),{title:prior.title,aliases:prior.aliases||[],category:prior.category||'',note:prior.note||'',lyrics:song.lyrics,active:true,action:'fill-missing-lyrics',version,editedAt:ts(),editedBy:user.email});
           const songs=rows.map(e=>e.i===song.id?{...e,lc:window.HymnCore.charCount(song.lyrics),v:Date.now()}:e);
           tx.set(idxRef,{songs,rev:Math.max(Date.now(),Number(idx.data().rev||0)+1),count:songs.length,updatedAt:ts(),updatedBy:user.email});didFill=true;
         }else kept=true;
       }
     }
     if(song.create&&song.lyrics)didFill=true;
     if(snap.exists){const old=snap.data().source;if(typeof old==='string'&&matchChordEntries(parse(old).title,[target]).length){const next=addOriginalLink(old,originalLink(song.source)||catalogOriginal(song.title,window.HymnOriginalFolders));if(next!==old){if(next.length>50000)throw Error('歌譜太長');tx.update(ref,{source:next,updatedAt:ts(),updatedBy:user.email});}}return {chart:false,filled:didFill,kept};}
     tx.set(ref,{title:song.title,source:song.source,fontPt:16,spacing:1.25,format:'A4',updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedBy:user.email});return {chart:true,filled:didFill,kept};
    });
    (saved.chart?imported:skipped).push(song.label);changedIds.add(song.id);if(saved.chart&&song.create&&!song.lyrics)created.push(song.label);if(saved.filled)filled.push(song.label);if(saved.kept)lyricsKept.push(song.label);
   }catch(e){failures.push(song.label+'：'+e.message);}
   result.textContent='已匯入 '+imported.length+'；已存在 '+skipped.length+'；未成功 '+failures.length;
  }
  result.textContent=['已匯入 '+imported.length+' 首：'+imported.join('、'),'已存在（不覆蓋）'+skipped.length+' 首：'+skipped.join('、'),'未成功 '+failures.length+' 項：'+failures.join('\n'), '已補入歌詞 '+filled.length+' 首：'+filled.join('、'),'既有歌詞保留 '+lyricsKept.length+' 首：'+lyricsKept.join('、'),'新建待補歌詞 '+created.length+' 首：'+created.join('、'),'待確認：\n'+review.map(x=>x.label+'：'+x.review).join('\n')].join('\n');
  const title=parse(source.value).title;const currentId=selectedSongId;if(changedIds.has(currentId)){drafts.delete(selectedSongKey);selectedSongKey='';defaultState=null;await loadNamed(title,currentId);}
 }catch(e){result.textContent='匯入失敗：'+(e.message||e);}finally{input.disabled=false;input.value='';}
}
function build(){
 panel=node('section','hc-panel');panel.id='hymnChordPanel';panel.hidden=true;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','tabChords');
 panel.innerHTML='<div class="hc-preview-head no-print"><div id="hc-edit-tools"><div class="hc-history"><button type="button" data-edit="undo" title="復原（Ctrl+Z）" aria-label="復原" disabled>↶</button><button type="button" data-edit="redo" title="重做（Ctrl+Shift+Z 或 Ctrl+Y）" aria-label="重做" disabled>↷</button><button type="button" data-edit="restore"><span class="hc-desktop-label">⟲ 回復預設值</span><span class="hc-mobile-label">回復預設值</span></button></div><div class="hc-structure-tools"><select id="hc-add-menu" aria-label="新增"><option value="">＋ 新增</option><option value="insert">四小節</option><option value="notes">備註</option><option>Intro</option><option>Verse</option><option>Chorus</option><option>Bridge</option><option>Ending</option><option>Pray</option><option>轉調</option><option value="other">其他</option></select><button type="button" data-edit="duplicate">複製</button><button type="button" data-edit="delete">刪除</button></div><button type="button" id="hc-multi" aria-pressed="false">多選</button><button type="button" id="hc-edit-selected">編輯</button><button type="button" id="hc-volta-tool"><span class="hc-desktop-label">反覆結尾</span><span class="hc-mobile-label">反覆結尾</span></button><a id="hc-original-link" class="hc-original-link" target="_blank" rel="noopener noreferrer" hidden>原譜資料夾 ↗</a><label class="hc-check-toggle"><input type="checkbox" id="hc-check-mode"> <span class="hc-desktop-label">除錯模式</span><span class="hc-mobile-label">除錯模式</span></label><button type="button" id="hc-debug-summary" hidden>除錯說明</button><strong id="hc-pages" hidden>A4 直向</strong></div></div><div class="hc-viewport"><article id="hc-paper" class="hc-paper"></article></div>';
 document.querySelector('main.hymn-main').append(panel);
 const side=node('div','hc-sidebar no-print');side.id='hc-sidebar';side.hidden=true;
 side.innerHTML='<div class="hc-controls"><div class="hc-adjust"><label for="hc-font">和弦字級 <span id="hc-font-label">16 pt</span></label><input id="hc-font" type="range" min="10" max="36" value="16" class="hymn-thumb-only w-full accent-[#007E8A]"><label for="hc-spacing">行距 <span id="hc-spacing-label">1.25 倍</span></label><input id="hc-spacing" type="range" min="1" max="2.5" step="0.05" value="1.25" class="hymn-thumb-only w-full accent-[#007E8A]"></div><div class="rounded-xl border border-sky-500/40 p-2 space-y-1"><button data-act="preset-save" type="button" class="w-full py-2 rounded-xl bg-sky-600 text-white text-xs font-bold">🔒 存為預設排版（A4）</button><p>可儲存已建立歌曲的歌譜；批次匯入可建立待補歌詞歌曲。</p></div><details id="hc-batch-import" open hidden><summary>Superuser｜批次匯入 JSON</summary><p>選擇歌譜批次 JSON（既有歌譜不覆蓋），或 BPM 專用更新 JSON（僅更新速度）。</p><button type="button" id="hc-sync-folders" class="hc-edit-action">同步已知原譜連結（50 首）</button><button type="button" id="hc-audit-export" class="hc-edit-action">歌曲完整度稽核／下載 JSON</button><p id="hc-audit-status" role="status" class="text-xs"></p><input type="file" id="hc-import-file" accept=".json,application/json" class="w-full text-xs"><pre id="hc-import-result" style="white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;font-size:12px" role="status"></pre></details><details hidden><summary>編輯 ChordPro</summary><textarea id="hc-source" rows="16" aria-label="ChordPro 原始碼" spellcheck="false"></textarea><div class="hc-buttons"><button data-act="save">儲存本機</button><button data-act="reset">還原範本</button><button data-act="copy">複製原始碼</button></div></details><p id="hc-status" role="status"></p></div><div id="hc-video-home"></div><div id="hc-downloads" class="hc-controls space-y-2"><button data-act="print" class="w-full py-3 rounded-2xl bg-[#007E8A] text-white font-extrabold text-sm">🖨️ 一鍵列印 (可選另存 PDF)</button><button data-act="jpg" class="w-full py-2.5 rounded-2xl border border-teal-500/50 bg-teal-500/10 text-[#007E8A] dark:text-teal-300 font-bold text-xs">🖼️ 下載 JPG（A4 直向）</button><button data-act="pdf" class="w-full py-2.5 rounded-2xl border border-teal-500/50 bg-teal-500/10 text-[#007E8A] dark:text-teal-300 font-bold text-xs">📥 直接下載 PDF</button></div>';
 $('leftSidebar').append(side);side.prepend($('hc-video-home'));
 downloadMedia=window.matchMedia('(min-width:1024px)');downloadMedia.addEventListener?.('change',moveDownloads);moveDownloads();
 $('hc-font').addEventListener('input',e=>{finishInline();if(!sliderState)sliderState=snapshot();fontPt=Number(e.target.value);$('hc-font-label').textContent=fontPt+' pt';render();});
 $('hc-spacing').addEventListener('input',e=>{finishInline();if(!sliderState)sliderState=snapshot();spacing=Number(e.target.value);$('hc-spacing-label').textContent=spacing.toFixed(2)+' 倍';render();});
 for(const id of ['hc-font','hc-spacing'])$(id).addEventListener('change',()=>{if(sliderState){remember(sliderState);sliderState=null;updateHistoryButtons();}});
 if(window.ResizeObserver){observer=new ResizeObserver(fit);observer.observe(panel);}else window.addEventListener('resize',fit);
 source=$('hc-source');paper=$('hc-paper');status=$('hc-status');
 source.addEventListener('input',()=>{resetSelection();undoStack=[];redoStack=[];render();});
 
 $('hc-edit-tools').addEventListener('click',e=>{const op=e.target.closest('button[data-edit]')?.dataset.edit;if(!op||!editing||!allowed())return;finishInline();try{if(op==='undo'||op==='redo'){historyStep(op==='redo');return;}if(op==='restore'){resetDefault();return;}if(!wholeRow){if(op==='delete'){clearChosen();return;}if(op==='duplicate'){const values=chosenTargets().map(readTarget).filter(Boolean);if(!values.length)throw Error('請先選取內容');const focus=targets().find(el=>el.dataset.hcTarget===cursorKey);focus?.focus({preventScroll:true});if(document.execCommand?.('copy')){status.textContent='已複製，請選取貼上位置';return;}const txt=values.map(v=>v.kind==='bar'?'|':v.text==='.'?'':v.text).join('\t');clip=values;navigator.clipboard.writeText(txt).then(()=>{status.textContent='已複製，請選取貼上位置';}).catch(()=>{status.textContent='無法存取剪貼簿，請使用 Ctrl+C';});return;}}if(!selected){status.textContent='請先點擊要操作的小節';return;}if(op==='delete'&&!confirm('刪除目前整行？'))return;const next=rowOperation(source.value,selected.line,selected.measure,op);resetSelection();applySource(next);}catch(err){status.textContent=err.message;}});
 $('hc-multi').addEventListener('click',()=>{multiMode=!multiMode;$('hc-multi').setAttribute('aria-pressed',String(multiMode));if(multiMode)resetSelection();paintSelection();});
 $('hc-edit-selected').addEventListener('click',()=>{const el=targets().find(x=>x.dataset.hcTarget===cursorKey);if(!el){status.textContent='請先選取編輯位置';return;}el._hcEdit?.();});
 $('hc-volta-tool').addEventListener('click',()=>openVolta());
 paper.addEventListener('contextmenu',e=>{if(!e.target.closest('[data-hc-target]')||!rangeKeys.size||matchMedia('(pointer:coarse)').matches)return;e.preventDefault();openVolta();});
 $('hc-check-mode').addEventListener('change',e=>{checkMode=e.target.checked;paper.classList.toggle('hc-check-mode',checkMode);refreshDebugSummary();});
 $('hc-debug-summary').addEventListener('click',showDebugSummary);
 paper.addEventListener('click',e=>{if(!checkMode)return;const issue=e.target.closest('.hc-warning');if(issue)status.textContent=issue._hcIssueLocation+'：'+issue.title;});
 $('hc-add-menu').addEventListener('change',e=>{const op=e.target.value;e.target.value='';if(!op||!active||!allowed())return;finishInline();try{let next;if(op==='insert'||op==='notes'){if(selected){insertAfterCursor(selected.line,selected.measure,op);return;}else if(op==='insert')next=appendSection(source.value,'Verse');else throw Error('請先選取一行');}else if(op==='other'){next=source.value.trimEnd()+'\n{comment: }';}else next=addBlock(source.value,op);resetSelection();applySource(next);}catch(err){status.textContent=err.message;}});
 panel.addEventListener('pointerdown',e=>{if(editSession?.direct&&!e.target.closest('.hc-direct-input')){const k=e.target.closest('[data-hc-target]')?.dataset.hcTarget;if(k){e.preventDefault();e.stopPropagation();finishInline();const next=targets().find(x=>x.dataset.hcTarget===k);if(next){chooseTarget(next);next.focus({preventScroll:true});}return;}finishInline();}if(editSession&&e.target.closest('.hc-measure-content,.hc-section,#hc-edit-tools,.hc-key-inline,.hc-song-meta,.hc-boundary')&&!e.target.matches('input,select,option'))e.preventDefault();});
 // Touch: tap to native keyboard, hold to the existing chord/bar editor. Scrolling cancels the gesture.
 let touch=null,ignoreClickUntil=0;
 const cancelTouch=()=>{if(touch){clearTimeout(touch.timer);touch=null;}};
 const touchTarget=(g)=>targets().find(x=>x.dataset.hcTarget===g.key);
 const activateTouch=(g,hold)=>{if(!editing||!allowed())return;finishInline();const el=touchTarget(g);if(!el)return;const t=el._hcTarget;el._hcLegacyBeat=g.beat;chooseTarget(el);if(hold){el._hcEdit?.();return;}if(t.kind==='beat'||t.kind==='measure')beginChordTyping(el,'',true);else if(t.kind==='note')el._hcEdit?.();else if(t.kind==='bar'){rangeKeys=new Set(targets().filter(x=>x._hcTarget.line===t.line&&x._hcTarget.measure===t.measure).map(x=>x.dataset.hcTarget));wholeMeasure=true;paintSelection();el.focus({preventScroll:true});}};
 paper.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'||!editing||!allowed()||e.target.closest('input,textarea,.hc-row-handle'))return;const el=e.target.closest('[data-hc-target]');if(!el)return;e.stopPropagation();cancelTouch();const g={id:e.pointerId,key:el.dataset.hcTarget,beat:e.target.closest('[data-legacy-beat]')?.dataset.legacyBeat||'0',x:e.clientX,y:e.clientY,fired:false};touch=g;g.timer=setTimeout(()=>{if(touch!==g)return;g.fired=true;ignoreClickUntil=Date.now()+1000;activateTouch(g,true);},500);},true);
 paper.addEventListener('pointermove',e=>{if(touch&&e.pointerId===touch.id&&Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>9)cancelTouch();},true);
 paper.addEventListener('pointercancel',cancelTouch,true);
 window.addEventListener('pointerup',e=>{if(!touch||touch.id!==e.pointerId)return;const g=touch;cancelTouch();ignoreClickUntil=Date.now()+700;if(!g.fired){e.preventDefault();activateTouch(g,false);}},true);
 paper.addEventListener('click',e=>{if(Date.now()<ignoreClickUntil&&!e.target.closest('input,textarea,.hc-row-handle')){e.preventDefault();e.stopImmediatePropagation();}},true);
 paper.addEventListener('contextmenu',e=>{if(touch||Date.now()<ignoreClickUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
 paper.addEventListener('pointerdown',e=>{if(editSession?.direct&&!e.target.closest('.hc-direct-input')){const k=e.target.closest('[data-hc-target]')?.dataset.hcTarget;if(k){e.preventDefault();e.stopPropagation();finishInline();const next=targets().find(x=>x.dataset.hcTarget===k);if(next){chooseTarget(next);next.focus({preventScroll:true});}return;}}const el=e.target.closest('[data-hc-target]');if(!el||multiMode||e.target.matches('input,textarea'))return;dragging=e.pointerType==='mouse'&&e.button===0;dragMoved=false;chooseTarget(el,e.shiftKey,e.ctrlKey||e.metaKey);});
 paper.addEventListener('pointerover',e=>{if(!dragging||!(e.buttons&1))return;const el=e.target.closest('[data-hc-target]');if(el&&el.dataset.hcTarget!==cursorKey){dragMoved=true;chooseTarget(el,true);}});
 window.addEventListener('pointerup',()=>{dragging=false;});
 paper.addEventListener('copy',e=>{if(!e.target.matches('input,textarea'))copyChosen(e);});
 paper.addEventListener('paste',e=>{if(!e.target.matches('input,textarea'))pasteChosen(e);});
 panel.addEventListener('keydown',e=>{if(!editing||!allowed()||e.target.matches('input,textarea,select'))return;
 if(['Delete','Backspace'].includes(e.key)&&paper.contains(e.target)&&(wholeRow||rangeKeys.size)){e.preventDefault();try{clearChosen();}catch(err){status.textContent=err.message;}return;}
 if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&paper.contains(e.target)){const all=targets(),i=all.findIndex(x=>x.dataset.hcTarget===cursorKey);if(i>=0){const dir=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;const next=all[i+dir];if(next){e.preventDefault();chooseTarget(next,e.shiftKey);next.focus({preventScroll:true});}}return;}
if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();historyStep(e.key.toLowerCase()==='y'||e.shiftKey);}});

 $('hc-original-link').addEventListener('click',e=>{if(originalLink(source.value)||catalogOriginal(parse(source.value).title,window.HymnOriginalFolders))return;e.preventDefault();if(!active||!allowed())return;const url=prompt('貼上這首歌曲的 Google Drive 原譜資料夾網址');if(!url)return;const tag='{clc_original: '+url.trim()+'}';if(!originalLink(tag)){status.textContent='請輸入有效的 Google Drive 資料夾連結';return;}applySource(source.value+'\n'+tag);status.textContent='已加入原譜資料夾，請存為預設排版。';});
 $('hc-import-file').addEventListener('change',e=>importBatch(e.target.files[0]));
 $('hc-audit-export').addEventListener('click',exportHymnCompleteness);
 $('hc-sync-folders').addEventListener('click',syncOriginalFolders);
 document.querySelector('main.hymn-main').addEventListener('click',async e=>{if(!e.target.closest('#hc-sidebar,#hc-downloads'))return;
  const a=e.target.closest('button[data-act]')?.dataset.act;if(!a||!active)return;if(!allowed()&&!['print','pdf','jpg'].includes(a))return;
  
  finishInline();
  if(['preset-save','preset-load'].includes(a)){await preset(a,e.target.closest('button'));return;}
  if(['print','pdf','jpg'].includes(a)){await exportChart(a,e.target.closest('button'));return;}
  if(a==='reset'&&confirm('還原範本？未儲存的修改將被取代。')){source.value=sample;shift=0;selected=null;undoStack=[];redoStack=[];}
  if(a==='save'){try{localStorage.setItem(key(),source.value);status.textContent='已儲存在此瀏覽器';}catch{status.textContent='本機儲存失敗';}}
  if(a==='copy'){try{await navigator.clipboard.writeText(source.value);status.textContent='已複製';}catch{status.textContent='複製失敗，請手動選取原始碼';}}
  render();
 });
 ready=true;
}
async function exportChart(kind,btn){
 if(!active||!parse(source.value).rows.some(r=>r.type==='bars'))return;
 btn.disabled=true;const label=btn.textContent;btn.textContent='處理中…';
 try{
  finishInline();await document.fonts?.ready;if(!active)return;const wasEditing=editing;editing=false;render();editing=wasEditing;
  const pages=[...paper.querySelectorAll('.hc-page')].map(p=>{const c=p.cloneNode(true);c.style.setProperty('--hc-font',fontPt+'pt');c.style.setProperty('--hc-spacing',spacing);return c;});
  if(wasEditing)render();
  const name=parse(source.value).title.replace(/[\\/:*?"<>|]/g,'').trim()||'和弦譜';
  if(kind==='print'){
   const frame=node('iframe');frame.style.cssText='position:fixed;width:0;height:0;border:0;right:0;bottom:0';document.body.append(frame);
   const d=frame.contentDocument;d.open();d.write('<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><title>和弦譜</title></head><body></body></html>');d.close();
   const link=d.createElement('link');link.rel='stylesheet';link.href=new URL('js/hymn-chords.css?v=22',location.href).href;d.head.append(link);
   const style=d.createElement('style');style.textContent='@page{size:A4 portrait;margin:0}html,body{margin:0;padding:0} .hc-page{margin:0!important;box-shadow:none!important;break-after:page}.hc-page:last-child{break-after:auto}';d.head.append(style);
   for(const p of pages)d.body.append(d.importNode(p,true));
   await Promise.race([new Promise(resolve=>{link.onload=link.onerror=resolve;}),new Promise(resolve=>setTimeout(resolve,1500))]);await d.fonts?.ready;
   if(!active){frame.remove();return;}
   frame.contentWindow.addEventListener('afterprint',()=>frame.remove(),{once:true});frame.contentWindow.focus();frame.contentWindow.print();setTimeout(()=>frame.remove(),60000);return;
  }
  if(typeof html2pdf!=='function')throw Error('下載套件未載入，請改用列印');
  const opt={margin:0,image:{type:'jpeg',quality:.98},html2canvas:{scale:2,useCORS:true,backgroundColor:'#fff',scrollX:0,scrollY:0},jsPDF:{unit:'mm',format:'a4',orientation:'portrait'},pagebreak:{mode:[]}};
  let pdf=null, canvases=[];
  for(const p of pages){
   if(!active)return;
   const worker=html2pdf().set(opt).from(p);
   if(kind==='pdf'&&!pdf){pdf=await worker.toPdf().get('pdf');while(pdf.getNumberOfPages()>1)pdf.deletePage(pdf.getNumberOfPages());}
   else{const c=await worker.toCanvas().get('canvas');if(kind==='pdf'){pdf.addPage('a4','p');pdf.addImage(c.toDataURL('image/jpeg',.98),'JPEG',0,0,210,297);}else canvases.push(c);}
  }
  if(!active)return;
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

async function exportHymnCompleteness(){
 if(!allowed())return;
 const button=$('hc-audit-export'), msg=$('hc-audit-status'), uid=window.auth.currentUser.uid;
 const authorized=()=>allowed()&&window.auth.currentUser.uid===uid;
 button.disabled=true;
 try{
  const idxRef=window.db.collection('hymn_meta').doc('index');
  const idx=await idxRef.get({source:'server'});
  if(!idx.exists||!Array.isArray(idx.data().songs))throw Error('歌曲索引無法讀取');
  const entries=idx.data().songs.filter(e=>e.on===true);
  const songs=[];
  for(let i=0;i<entries.length;i+=12){
   if(!authorized())throw Error('登入狀態已變更');
   const rows=await Promise.all(entries.slice(i,i+12).map(async e=>{
    const [s,c]=await Promise.all([
     window.db.collection('hymn_songs').doc(e.i).get({source:'server'}),
     window.db.collection('hymn_chord_layouts').doc(e.i).get({source:'server'})
    ]);
    const song=s.data()||{},chart=c.data()||{},src=typeof chart.source==='string'?chart.source:'';
    const hasLyrics=s.exists&&song.active===true&&typeof song.lyrics==='string'&&!!song.lyrics.trim();
    const hasChord=!!src&&parse(src).rows.some(r=>r.type==='bars'&&r.bars.some(b=>/[A-G]/.test(b)));
    const originalFolderUrl=originalLink(src)||catalogOriginal(e.t,window.HymnOriginalFolders)||'';
    return {id:e.i,title:e.t,aliases:e.a||[],category:e.c||'',active:s.exists&&song.active===true,hasLyrics,hasChord,hasOriginalFolder:!!originalFolderUrl,originalFolderUrl,originalFolderStored:!!originalLink(src),complete:hasLyrics&&hasChord&&!!originalFolderUrl};
   }));
   songs.push(...rows);msg.textContent='稽核 '+songs.length+' / '+entries.length;
  }
  const end=await idxRef.get({source:'server'});
  if(!authorized())throw Error('登入狀態已變更');
  if(end.data()?.rev!==idx.data()?.rev)throw Error('稽核期間歌曲索引有變更，請重試');
  const totals={total:songs.length,hasLyrics:songs.filter(s=>s.hasLyrics).length,hasChord:songs.filter(s=>s.hasChord).length,missingChord:songs.filter(s=>!s.hasChord).length,complete:songs.filter(s=>s.complete).length};
  const report={kind:'hymn-completeness-audit-v1',exportedAt:new Date().toISOString(),indexRevision:idx.data().rev??null,totals,songs};
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='hymn-completeness-'+report.exportedAt.slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  msg.textContent='共 '+totals.total+' 首｜已有譜 '+totals.hasChord+'｜缺譜 '+totals.missingChord+'｜三項完整 '+totals.complete+'；已產生唯讀稽核 JSON。';
 }catch(e){msg.textContent='稽核未完成：'+(e.message||e)+'（未匯出不完整結果）';}finally{button.disabled=false;}
}

function init(){
 const tabs=$('workTabs');if(!tabs)return;
 tab=node('button','mode-tab rounded-lg border px-2.5 py-1.5 font-bold text-xs','🎸 和弦譜');
 tab.type='button';tab.id='tabChords';tab.hidden=true;tab.setAttribute('role','tab');tab.setAttribute('aria-selected','false');tab.setAttribute('aria-controls','hymnChordPanel');tabs.append(tab);
 tab.addEventListener('click',()=>{if(!active){window.HymnInitialWorkspace=null;window.dispatchEvent(new Event('hymn-tab-changed'));open();}});
 window.addEventListener('hymn-song-selected',syncCurrentSong);
 window.HymnChordView={isActive:()=>active,open,selection:()=>active?{title:parse(source.value).title,id:selectedSongId,selected:!!selectedSongKey}:null};
 // Capture before existing inline handlers; restore original view without altering existing functions.
 for(const id of ['tabPrint','tabPpt'])$(id).addEventListener('click',()=>{if($(id).getAttribute('aria-selected')!=='true')window.dispatchEvent(new Event('hymn-tab-changed'));window.HymnInitialWorkspace=null;close(false);},true);
 window.addEventListener('clc-admin-changed',sync);
 window.auth?.onAuthStateChanged(sync);
 // Shared SSO can populate role state after Firebase auth fires. Retry only during initial restoration; never bypass allowed().
 const started=Date.now();const restoreTimer=setInterval(()=>{if(active||Date.now()-started>30000){clearInterval(restoreTimer);return;}sync();},250);
 sync();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();