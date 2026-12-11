'use strict';
// Superuser-only chord credit cleanup; preserves credit in ignored ChordPro metadata.
(()=>{
function findCredits(src) {
  const lines=src.split(/(\r?\n)/);
  const found=[]; let title=false;
  for(let i=0;i<lines.length;i+=2){
    const raw=lines[i], s=raw.trim();
    if(/^\{(?:title|t)\s*:/i.test(s)){title=true;continue;}
    if(!title || !s || s.startsWith('#')) continue;
    if(/^\||^\{(?:start_of_grid|sog|start_of_verse|sov|start_of_chorus|soc|start_of_bridge|sob|clc_notes|end_of_grid|eog)\b/i.test(s))break;
    if(/^\{(?!comment\s*:|c\s*:)/i.test(s))continue;
    const v=s.replace(/^\{(?:comment|c)\s*:\s*(.*?)\}$/i,'$1').trim();
    if(!v || /©|copyright|CCLI|版權|版权|授權|授权|all rights reserved/i.test(v))continue;
    if(/(?:\b(?:key|bpm|tempo|capo|time|meter)\s*[:：=]|\b\d{1,3}\s*(?:BPM|\/\s*[248])\b|(?:原調|原调|調性|调性|拍號|拍号|速度|節奏|节奏|移調|移调|變調夾|变调夹|前奏|間奏|间奏|尾奏|段落|演奏|備註|备注|反覆|重复|重複)\s*[:：=]|[|\[\]{}])/i.test(v))continue;
    if(/^(?:Intro|Verse|Chorus|Bridge|Ending|Pray|Outro|Pre[- ]?Chorus|Interlude)(?:\s*[\dA-Z]+)?$/i.test(v))break;
    const explicit=/^(?:(?:詞\s*[曲／/&、及與和]\s*曲?|词\s*[曲／/&、及与和]\s*曲?|作[詞词曲]|填[詞词]|編曲|编曲|譯[詞词]|译[詞词]|[詞词曲]|作者|演唱|主唱|原唱|曲作者|詞作者|词作者)\s*[:：=]\s*\S|(?:words(?:\s*(?:&|and|\/)\s*music)?|lyrics|music|composer|lyricist|author|arranged|arrangement|written|translated|sung|artist|performed)\s*(?:by\s+|[:：=]\s*)\S)/i.test(v);
    const nameLike=/^(?:[\p{Script=Han}]{2,5}(?:\s*[、／/&，,]\s*[\p{Script=Han}]{2,5})*|[A-Z][\p{L}.'’-]+(?:\s+[A-Z][\p{L}.'’-]+){1,4})$/u.test(v);
    if(explicit||nameLike)found.push({i,raw,explicit});
  }
  return found;
}
function cleanCredits(src, selected) {
 const lines=src.split(/(\r?\n)/);
 for(const f of selected){
  if(lines[f.i]!==f.raw)throw Error('原始行已變動');
  lines[f.i]='{clc_credit: '+encodeURIComponent(f.raw)+'}';
 }
 return lines.join('');
}
function mount(){
 const role=()=>window.isSuperuser===true&&window.clcSiteRoleState==='superuser'&&window.auth?.currentUser&&window.db;
 const anchor=document.getElementById('tabBtnUsage');
 if(!anchor||document.getElementById('hcCreditCleanup'))return;
 const make=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt)e.textContent=txt;if(cls)e.className=cls;return e;};
 const btn=make('li','','lfa-nav-item hidden');btn.id='hcCreditCleanup';btn.tabIndex=0;btn.setAttribute('role','button');const left=make('div','','lfa-nav-left'),right=make('div','','lfa-nav-right');left.append(make('span','🧹 歌譜署名清理','ha-nav-label'));right.append(make('span','›','lfa-chev'));btn.append(left,right);anchor.insertAdjacentElement('afterend',btn);btn.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();btn.click();}});
 const show=()=>{btn.classList.toggle('hidden',!role());btn.style.display=role()?'':'none';if(!role()&&dialog.open)dialog.close();};
 const dialog=make('dialog','','lfa-card');dialog.style.cssText='width:min(760px,94vw);max-height:90vh;overflow:auto;padding:18px;margin:auto;color:inherit;background:var(--lfa-card-bg,Canvas);';
 const title=make('h2','歌譜署名清理','lfa-card-title');
 const info=make('p','只檢查歌名後、第一個音樂段落前的署名。正式署名保存在不顯示的原始資料標記中；版權、授權、調性及和弦不會改動。未標示的人名須手動勾選。','lfa-hint');
 const toolbar=make('div','','flex flex-wrap gap-2');const action=(label)=>{const b=make('button',label,'lfa-btn lfa-btn-secondary lfa-btn-sm');b.type='button';return b;};
 const scan=action('掃描所有歌曲'), backup=action('下載清理前備份'), apply=action('清理勾選項目'), restore=action('從備份還原'), close=action('關閉');
 const status=make('p','','lfa-hint');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const results=make('div');results.style.cssText='max-height:50vh;overflow:auto;';const file=make('input');file.type='file';file.accept='.json,application/json';file.hidden=true;
 toolbar.append(scan,backup,apply,restore,close);dialog.append(title,info,toolbar,status,results,file);document.body.append(dialog);
 let rows=[],errors=[],busy=false,uid='',saved=null,completed=false;
 const user=()=>{if(!role()||window.auth.currentUser.uid!==uid)throw Error('登入狀態已變更');return window.auth.currentUser;};
 const plan=()=>rows.map(r=>({...r,selected:r.hits.filter(h=>h.checked?.checked)})).filter(r=>r.selected.length).map(r=>({id:r.id,title:r.title,source:r.source,next:cleanCredits(r.source,r.selected)}));
 const refresh=()=>{const count=rows.reduce((n,r)=>n+r.hits.filter(h=>h.checked?.checked).length,0);scan.disabled=busy;restore.disabled=busy;close.disabled=busy;backup.disabled=busy||!completed||!count;apply.disabled=busy||!completed||!count||!saved;};
 function report(text){status.textContent=text;}
 function clear(){rows=[];errors=[];saved=null;completed=false;results.replaceChildren();refresh();}
 function draw(){
  results.replaceChildren();
  for(const r of rows){
   const group=make('div','','lfa-card-body');group.append(make('strong',r.title));
   for(const h of r.hits){const label=make('label');label.style.cssText='display:flex;gap:8px;padding:5px 0;align-items:flex-start;';const cb=make('input');cb.type='checkbox';cb.checked=h.explicit;h.checked=cb;cb.addEventListener('change',()=>{saved=null;refresh();});label.append(cb,make('span',(h.explicit?'署名：':'待確認：')+h.raw));group.append(label);}
   results.append(group);
  }
  if(errors.length)results.append(make('p','未能掃描：'+errors.join('、')));
 }
 btn.onclick=()=>{if(role()){if(uid!==window.auth.currentUser.uid)clear();uid=window.auth.currentUser.uid;dialog.showModal();refresh();}};
 close.onclick=()=>dialog.close();
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 scan.onclick=async()=>{
  if(!role())return;uid=window.auth.currentUser.uid;clear();busy=true;refresh();
  try{
   const songs=await window.db.collection('hymn_songs').get({source:'server'});user();
   const ids=new Map(songs.docs.map(d=>[d.id,String(d.data().title||d.id)]));
   const index=await window.db.collection('hymn_meta').doc('index').get({source:'server'});user();
   if(!index.exists||!Array.isArray(index.data().songs))throw Error('無法確認完整歌曲索引');
   for(const s of index.data().songs)if(typeof s.i==='string'&&!ids.has(s.i))ids.set(s.i,String(s.t||s.i));
   const entries=[...ids];let charts=0,checked=0;
   for(let i=0;i<entries.length;i+=12){
    user();
    const out=await Promise.all(entries.slice(i,i+12).map(async([id,t])=>{
     if(!/^[a-f0-9]{24}$/.test(id))return {error:t+'（ID 無效）'};
     try{const d=await window.db.collection('hymn_chord_layouts').doc(id).get({source:'server'});if(!d.exists)return {};
      const src=d.data().source;if(typeof src!=='string')return {error:t+'（來源格式不符）'};
      return {chart:true,row:{id,title:String(d.data().title||t),source:src,hits:findCredits(src)}};
     }catch(e){return {error:t+'（'+(e.code||e.message)+'）'};}
    }));
    user();for(const item of out){if(item.error)errors.push(item.error);if(item.chart){charts++;if(item.row.hits.length)rows.push(item.row);}}
    checked+=out.length;report('已掃描 '+checked+' / '+entries.length+' 首；歌譜 '+charts+' 份；待處理 '+rows.length+' 首。');
   }
   completed=true;draw();report('已掃描 '+entries.length+' 首；歌譜 '+charts+' 份；候選 '+rows.length+' 首；失敗 '+errors.length+' 首。'+(errors.length?'有未掃描項目，不能視為全庫清理。':''));
  }catch(e){report('掃描失敗：'+e.message);}
  finally{busy=false;refresh();}
 };
 backup.onclick=()=>{
  try{user();const data=plan();if(!data.length)return;const blob=new Blob([JSON.stringify({format:'hymn-credit-cleanup-v1',project:'clc-ya-portal',date:new Date().toISOString(),rows:data},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=make('a');a.href=url;a.download='hymn-credit-backup-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);saved=data;report('已發起備份下載。確認檔案已保存後，按「清理勾選項目」。');refresh();}catch(e){report(e.message);}
 };
 async function write(data,undo){
  let ok=0;const failures=[];
  busy=true;refresh();
  try{
   for(const r of data){
    try{const u=user(),ref=window.db.collection('hymn_chord_layouts').doc(r.id);
     const before=undo?r.next:r.source,after=undo?r.source:r.next;
     await window.db.runTransaction(async tx=>{user();const snap=await tx.get(ref);user();if(!snap.exists||snap.data().source!==before)throw Error('來源已變更，跳過');tx.update(ref,{source:after,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedBy:u.email});});
     user();const verify=await ref.get({source:'server'});if(!verify.exists||verify.data().source!==after)throw Error('回讀驗證失敗');ok++;
    }catch(e){failures.push(r.title+'：'+e.message);}
    report('已驗證 '+ok+' / '+data.length+' 首；失敗 '+failures.length+' 首。');
    if(!role()||window.auth.currentUser.uid!==uid)break;
   }
   results.replaceChildren();if(failures.length)results.append(make('pre',failures.join('\n')));
   report((undo?'還原':'清理')+'完成：回讀驗證 '+ok+' 首；失敗 '+failures.length+' 首；未執行 '+(data.length-ok-failures.length)+' 首。'+(!undo&&errors.length?' 原掃描另有 '+errors.length+' 首失敗。':''));
  }finally{rows=[];saved=null;completed=false;busy=false;refresh();}
 }
 apply.onclick=async()=>{if(!saved||busy)return;const data=saved;if(!confirm('已確認備份檔案保存？將清理 '+data.length+' 首歌譜，只改署名行。'))return;await write(data,false);};
 restore.onclick=()=>{if(role()&&!busy)file.click();};
 file.onchange=async()=>{try{user();if(!file.files.length)return;const v=JSON.parse(await file.files[0].text());user();
  if(v.format!=='hymn-credit-cleanup-v1'||v.project!=='clc-ya-portal'||!Array.isArray(v.rows)||!v.rows.every(r=>/^[a-f0-9]{24}$/.test(r.id)&&typeof r.title==='string'&&typeof r.source==='string'&&typeof r.next==='string'&&r.source.length<=50000&&r.next.length<=50000))throw Error('備份格式不正確');
  for(const r of v.rows){const hits=findCredits(r.source);const selected=hits.filter(h=>r.next.split(/(\r?\n)/)[h.i]==='{clc_credit: '+encodeURIComponent(h.raw)+'}');if(!selected.length||cleanCredits(r.source,selected)!==r.next)throw Error('備份內容與清理規則不符');}
  if(confirm('還原 '+v.rows.length+' 首？只還原目前仍與清理結果相同的歌譜。'))await write(v.rows,true);
 }catch(e){report(e.message);}finally{file.value='';}};
 window.addEventListener('clc-admin-changed',show);show();refresh();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
