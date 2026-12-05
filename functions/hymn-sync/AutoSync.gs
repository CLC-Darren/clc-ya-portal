// Hymn AutoSync v2. Native Drive/Docs parsing; no AI API, no public endpoint.
const HA_LYRICS='0B9m67CgdlSpeV29kS19QUTlJcGc',HA_LYRICS_KEY='0-TrTkxvvxBogy61a4BRqiJg';
const HA_SCORE='0B9m67CgdlSpeNWg1T29vdk1TUEU',HA_SCORE_KEY='0-TH5W-TW9lyRBSZbubpINoA';
const HA_TZ='Asia/Taipei',HA_DAY=86400000;
function haEvent(name){
 const m=String(name).normalize('NFKC').match(/^(\d{2})(\d{2})(\d{2})\s*(江翠|新莊|林口)(青崇|晚崇)?主日\s*$/);
 if(!m)return null;const y=2000+Number(m[1]),mo=Number(m[2]),d=Number(m[3]),stamp=Date.UTC(y,mo-1,d),date=new Date(stamp);
 if(date.getUTCFullYear()!==y||date.getUTCMonth()!==mo-1||date.getUTCDate()!==d)return null;
 return {date:date.toISOString().slice(0,10),stamp,branch:m[4],service:m[5]?m[5]+'主日':'主日'};
}
function haHeader(line){
 const m=line.match(/^【([^】]+)】\s*(.*)$/);if(!m)return null;
 const tail=m[2].normalize('NFKC').replace(/^\s*(?:\([^)]*\)\s*)*/,'').trim();
 const h=tail.match(/^(?:key\s*[:：]?\s*)?([A-G][#b♯♭]?(?:m)?(?:\s*(?:\/|升|轉|→)\s*[A-G][#b♯♭]?(?:m)?)*)\s*[,，、]\s*(?:BPM\s*[:：]?\s*)?(\d{1,3}(?:\s*[-–—～~]\s*\d{1,3})?)\s*$/i);
 if(!h)return {title:m[1].trim(),error:'Key/BPM 格式需確認'};
 try{return {title:m[1].trim(),key:h[1],bpm:hsBpm(h[2])};}catch(e){return {title:m[1].trim(),error:e.message};}
}
function haParse(text){
 const songs=[],issues=[],setlist=[];let cur=null;
 function close(){
  if(!cur)return;
  const lines=cur.sections.filter(x=>x.lines.length).map(x=>x.label+'\n'+x.lines.join('\n')).join('\n\n');
  const plain=cur.sections.flatMap(x=>x.lines).join('\n');
  if(cur.error||!cur.walk||plain.length<25||plain.split('\n').filter(x=>x.trim().length>=3).length<2||lines.length>20000||cur.bad.length){
   issues.push({title:cur.title,position:cur.position,reason:cur.error||(!cur.walk?'缺少走法':cur.bad.length?'未辨識提示或段落':'歌詞不完整'),details:cur.bad});cur=null;return;
  }
  songs.push({title:cur.title,position:cur.position,key:cur.key,bpm:cur.bpm,walk:cur.walk,lyrics:lines});cur=null;
 }
 for(const raw of String(text).replace(/^\uFEFF/,'').split(/\r\n?|\n/)){
  const l=raw.trim();if(!l)continue;
  if(l.startsWith('【')){close();const h=haHeader(l);if(!h){issues.push({reason:'不完整歌名標題'});continue;}const position=setlist.length+1;setlist.push({title:h.title,position,key:h.key||'',bpm:h.bpm||''});cur={...h,position,walk:'',sections:[],bad:[]};continue;}
  if(!cur)continue;
  if(/^走法\s*[:：]/.test(l)){if(cur.walk)cur.bad.push('重複走法');cur.walk=l.replace(/^走法\s*[:：]\s*/,'');continue;}
  if(!cur.walk){cur.bad.push('走法前有未辨識內容');continue;}
  let label='',body=l;const p=l.match(/^[（(]\s*(C|P|B|V)(\d*)\s*[）)]\s*(.*)$/i),v=l.match(/^(\d{1,2})[.、．]\s*(.+)$/),en=l.match(/^(Verse|Chorus|Bridge|Pre-?Chorus)\s*(\d*)\s*[:：]?\s*$/i);
  if(p){label=({C:'Chorus',P:'Pre-Chorus',B:'Bridge',V:'Verse'})[p[1].toUpperCase()]+(p[2]?' '+p[2]:'');body=p[3];}
  else if(v){label='Verse '+v[1];body=v[2];}
  else if(en){label=({verse:'Verse',chorus:'Chorus',bridge:'Bridge',prechorus:'Pre-Chorus'})[en[1].toLowerCase().replace('-','')]+(en[2]?' '+en[2]:'');body='';}
  else if(/^(?:[（(]\s*[A-Za-z]\d*\s*[）)]|(?:備註|注意|提醒|前奏|間奏|尾奏|演奏|主領|投影片)\s*[:：]|(?:Intro|Outro|Interlude|Ending|Tag)\s*\d*\s*[:：]?$)/i.test(l)){cur.bad.push('未辨識段落或演奏提示');continue;}
  if(/(主歌|副歌)/.test(body)){cur.bad.push('歌詞可能被前台誤認為標籤');continue;}
  if(label||!cur.sections.length)cur.sections.push({label:label||'Verse',lines:[]});
  if(body)cur.sections[cur.sections.length-1].lines.push(body);
 }
 close();const counts=new Map();for(const s of setlist){const k=HS_NORM(s.title);counts.set(k,(counts.get(k)||0)+1);}const unique=[];
 for(const s of songs){if(counts.get(HS_NORM(s.title))>1){issues.push({title:s.title,position:s.position,reason:'同一文件重複歌名，暫不匯入'});continue;}unique.push(s);}
 return {songs:unique,issues,setlist};
}
function haOpen(id,key){return DriveApp.getFolderByIdAndResourceKey(id,key);}
function haToday(){return Date.parse(Utilities.formatDate(new Date(),HA_TZ,'yyyy-MM-dd')+'T00:00:00Z');}
function haCandidates(root,today){
 const years=new Set([new Date(today-21*HA_DAY).getUTCFullYear(),new Date(today+21*HA_DAY).getUTCFullYear()]);
 const out=[];for(const y of years){const fs=root.getFoldersByName(String(y));while(fs.hasNext()){
  const files=fs.next().getFilesByType(MimeType.GOOGLE_DOCS);while(files.hasNext()){
   const f=files.next(),event=haEvent(f.getName());if(!event||event.stamp<today-21*HA_DAY||event.stamp>today+21*HA_DAY)continue;
   out.push({file:f,id:f.getId(),modified:f.getLastUpdated().getTime(),event});
  }
 }}
 return out.sort((a,b)=>a.event.stamp-b.event.stamp||a.id.localeCompare(b.id));
}
function haReadText(file){return DocumentApp.openById(file.getId()).getBody().getText();}
function haScoreGroups(){const root=haOpen(HA_SCORE,HA_SCORE_KEY),it=root.getFolders(),groups=[];while(it.hasNext()){const f=it.next();if(/^\d+個字$|英文歌名/.test(f.getName()))groups.push(f);}return groups;}
function haFindScore(title,groups,cache){
 const k=HS_NORM(title);if(cache.has(k))return cache.get(k);
 const names=[...new Set([title,title.replace(/[你妳袮]/g,'祢'),title.replace(/[祢妳袮]/g,'你')])],hits=new Map();
 // Only exact folder names, no score-image downloads or whole-library text scan.
 for(const g of groups)for(const n of names){const it=g.getFoldersByName(n);while(it.hasNext()){const f=it.next();hits.set(f.getId(),f);}}
 const values=[...hits.values()];let answer;
 if(values.length===1){const f=values[0],rk=f.getResourceKey();answer={url:'https://drive.google.com/drive/folders/'+f.getId()+(rk?'?resourcekey='+rk:''),status:'found'};}
 else answer={url:'',status:values.length?'ambiguous':'not-found'};
 cache.set(k,answer);return answer;
}
function haReportFolder(queue){const it=queue.getFoldersByName('AutoSync v2 reports');if(it.hasNext()){const f=it.next();hsAssert(!it.hasNext(),'duplicate report folder');hsAssert(f.getSharingAccess()===DriveApp.Access.PRIVATE&&f.getOwner()?.getEmail()===Session.getEffectiveUser().getEmail()&&f.getEditors().every(u=>u.getEmail()===Session.getEffectiveUser().getEmail()),'report folder must be private');return f;}return queue.createFolder('AutoSync v2 reports');}
function haPrior(folder,id){const it=folder.getFilesByName('event-'+id+'.json');if(!it.hasNext())return null;const f=it.next();hsAssert(!it.hasNext(),'duplicate report');return {file:f,data:JSON.parse(f.getBlob().getDataAsString('UTF-8'))};}
function haSave(folder,id,old,data){const value=JSON.stringify(data,null,2);if(old)old.file.setContent(value);else folder.createFile('event-'+id+'.json',value,'application/json');}
function haNeedsWork(old,modified){return !old||old.modified!==modified||old.complete!==true;}
function checkHymnAutoSync(){
 checkHymnSync();const root=haOpen(HA_LYRICS,HA_LYRICS_KEY),docs=haCandidates(root,haToday()),groups=haScoreGroups();
 const sample=docs.slice(-3).map(d=>({document:d.file.getName(),parsed:haParse(haReadText(d.file)).songs.map(s=>({title:s.title,key:s.key,bpm:s.bpm}))}));
 console.log(JSON.stringify({ok:true,mode:'read-only',candidates:docs.length,scoreGroups:groups.length,sample}));
}
function haTriggerPlan(){return [
 {handler:'runHymnAutoSync',hour:6},{handler:'runHymnAutoSync',hour:18},
 {handler:'runHymnGemini',hours:2},
 {handler:'runHymnSync',minutes:15}
];}
function installHymnAutoSync(){
 // Preflight all permissions/configuration before modifying any trigger.
 checkHymnAutoSync();checkHymnGemini();
 const plan=haTriggerPlan(),names=new Set(plan.map(x=>x.handler)),old=ScriptApp.getProjectTriggers().filter(t=>names.has(t.getHandlerFunction())),created=[];
 try{
  for(const x of plan){const b=ScriptApp.newTrigger(x.handler).timeBased();created.push(x.minutes?b.everyMinutes(x.minutes).create():x.hours?b.everyHours(x.hours).create():b.atHour(x.hour).everyDays(1).inTimezone(HA_TZ).create());}
 }catch(e){for(const t of created)ScriptApp.deleteTrigger(t);throw e;}
 for(const t of old)ScriptApp.deleteTrigger(t);
 console.log(JSON.stringify({ok:true,installed:plan}));
}
function stopHymnAutoSync(){const names=new Set(haTriggerPlan().map(x=>x.handler));for(const t of ScriptApp.getProjectTriggers())if(names.has(t.getHandlerFunction()))ScriptApp.deleteTrigger(t);}
function runHymnAutoSync(){const result=haRun(6);if(PropertiesService.getScriptProperties().getProperty('HYMN_SETLIST_SYNC_ENABLED')==='true'){try{syncHymnSetlists();}catch(e){console.log('Setlist sync failed: '+String(e.message||e).slice(0,200));}}return result;}
function testHymnAutoSyncOne(){checkHymnAutoSync();return haRun(1);}
function haRun(maxDocuments){
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
 const deadline=Date.now()+240000;
 try{
  const {folder,actor}=hsQueue(),reports=haReportFolder(folder),docs=haCandidates(haOpen(HA_LYRICS,HA_LYRICS_KEY),haToday()),cache=new Map();let groups=null,count=0;
  const pending=docs.map(d=>({d,old:haPrior(reports,d.id)})).filter(x=>haNeedsWork(x.old?.data,x.d.modified)).sort((a,b)=>(Date.parse(a.old?.data?.processedAt||'')||0)-(Date.parse(b.old?.data?.processedAt||'')||0)||b.d.event.stamp-a.d.event.stamp);
  for(const {d,old} of pending){
   if(count>=maxDocuments||Date.now()>deadline)break;
   count++;const parsed=haParse(haReadText(d.file)),results=[];
   let retry=false;
   if(!parsed.songs.length)parsed.issues.push({reason:'沒有可安全匯入的歌曲'});
   const docUrl='https://docs.google.com/document/d/'+d.id+'/edit';
   for(const s of parsed.songs){
    if(Date.now()>deadline||d.file.getLastUpdated().getTime()!==d.modified){retry=true;break;}
    try{
     if(!groups)groups=haScoreGroups();
     const score=haFindScore(s.title,groups,cache);
     const item=hsValidateJob({kind:'hymn-sync-v1',songs:[{title:s.title,lyrics:s.lyrics,bpm:s.bpm,originalFolderUrl:score.url,lyricsSourceUrl:docUrl,category:'其他'}]})[0];
     const outcome=hsSyncOne(item,actor);
     const previous=(old?.data?.songs||[]).find(x=>x.id===outcome.id&&x.aiFingerprint);const preserved=previous&&outcome.pendingChart?Object.fromEntries(Object.entries(previous).filter(([k])=>k.startsWith('ai')||k==='originalFileId')):{};
     results.push({...outcome,...preserved,position:s.position,key:s.key,bpm:s.bpm,walk:s.walk,scoreStatus:score.status,review:outcome.pendingChart?'待辨識原譜，禁止自動猜測':outcome.lyricsConflict?'既有歌詞不同，待確認':''});
    }catch(e){retry=true;results.push({title:s.title,position:s.position,key:s.key,bpm:s.bpm,error:String(e.message||e).slice(0,160)});}
   }
   const complete=!retry&&results.length===parsed.songs.length&&d.file.getLastUpdated().getTime()===d.modified;
   // One latest record per Drive file, so a revision never counts as a new service.
   haSave(reports,d.id,old,{kind:'hymn-autosync-report-v2',fileId:d.id,document:d.file.getName(),sourceUrl:docUrl,modified:d.modified,event:d.event,processedAt:new Date().toISOString(),complete,setlist:parsed.setlist,issues:parsed.issues,songs:results});
  }
  console.log(JSON.stringify({ok:true,candidates:docs.length,processed:count}));
 }finally{lock.releaseLock();}
}
if(typeof module!=='undefined'&&module.exports)module.exports={haEvent,haHeader,haParse,haNeedsWork,haTriggerPlan};

// ===== 管理員聚會歌單：在既有 AutoSync 專案內同步（需明確啟用） =====
// 歷史索引截止 2026-12-04，後續新增日期由原始 Google Sheet 取得；不改原表。
const SL_SHEET_ID='1ah7hS99pOelLnYGAPHLNKmvIFdMMsZizst7DwUjEWUA',SL_CUTOFF='2026-12-04';
// year/date/order/title/key-tempo/walk；無可靠日期欄的特殊分頁僅保留歷史索引。
const SL_MAP={
 '江翠主日':[0,1,4,5,6,7],'新莊主日':[0,1,4,5,6,7],'林口主日':[0,1,4,5,6,7],
 '禱告會':[0,1,3,4,5,6],'江翠青晚崇':[0,1,4,5,6,7],'新莊青崇':[-1,0,3,4,5,6],
 '林口青崇':[0,1,4,5,6,7],'全職同工會議':[-1,0,2,3,4,5],'特會':[0,1,4,5,6,7],
 '活動':[-1,0,2,3,4,5],'敬拜團總聚':[0,1,3,4,5,6],'節慶':[-1,0,2,3,4,5],
 '輔聚敬拜':[-1,0,2,3,4,5],'線上敬拜團':[0,1,4,5,6,7]
};
function slCell(v){return String(v??'').normalize('NFKC').trim();}
function slDateCell(value,year){
 const v=slCell(value);let m=v.match(/^(20\d{2})[年/.-](\d{1,2})[月/.-](\d{1,2})(?:日)?(?:\s|$)/);
 if(!m&&year){const p=v.match(/^(\d{1,2})[月/.-](\d{1,2})(?:日)?(?:\s|$)/);if(p)m=[p[0],year,p[1],p[2]];}
 if(!m)return '';const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]),t=new Date(Date.UTC(y,mo-1,d));if(t.getUTCFullYear()!==y||t.getUTCMonth()!==mo-1||t.getUTCDate()!==d)return '';return t.toISOString().slice(0,10);
}
function slParseRows(rows,scope,gid,cutoff=SL_CUTOFF){
 const map=SL_MAP[scope];if(!map)return {records:[],note:scope+' 無可靠日期欄'};
 const [yi,di,oi,si,ki,wi]=map;let year='',date='',records=[],unresolved=0;
 rows.forEach((row,index)=>{
  const at=i=>i<0?'':slCell(row[i]);const y=at(yi),d=at(di),title=at(si),order=at(oi);
  if(y){if(/^20\d{2}$/.test(y)){if(year!==y)date='';year=y;}else{year='';date='';}}
  if(d){date=slDateCell(d,year);if(date)year=date.slice(0,4);}
  // Require an explicit position token; avoid treating headers, sermon notes and empty rows as songs.
  if(!title||!/^(?:\d{1,2}|[開結尾前後]\s*\d{1,2})$/.test(order)||/^(?:同上|同第.+首|X|待定|詩歌)$/i.test(title))return;
  if(!date){unresolved++;return;}if(date<=cutoff)return;
  const kt=at(ki),walk=at(wi),bpm=kt.match(/(?:[,，、=]\s*|BPM\s*[:：]?\s*)(\d{2,3})\s*$/i);
  records.push([title,scope,date,date,bpm?Number(bpm[1]):null,order,kt,walk,index+1,'',gid]);
 });
 return {records,note:unresolved?scope+' 含無確定日期的列（不猜測）':''};
}
function slEventScope(event){return event.branch+(event.service==='主日'?'主日':event.branch==='江翠'?'青晚崇':'青崇');}
function slAttachLyrics(records,docs,reports){
 const links=new Map();for(const d of docs){const r=haPrior(reports,d.id)?.data;if(!r||r.modified!==d.modified||!Array.isArray(r.setlist))continue;for(const item of r.setlist){const key=[slEventScope(d.event),d.event.date,HS_NORM(item.title)].join('|');if(!links.has(key))links.set(key,new Set());links.get(key).add('https://docs.google.com/document/d/'+d.id+'/edit');}}
 for(const r of records){const matches=links.get([r[1],r[2],HS_NORM(r[0])].join('|'));if(matches?.size===1)r[9]=[...matches][0];}
}
function slReadSource(){
 const book=SpreadsheetApp.openById(SL_SHEET_ID),records=[],notes=[],seen=new Set();
 for(const sheet of book.getSheets()){const name=sheet.getName();if(!Object.prototype.hasOwnProperty.call(SL_MAP,name)){notes.push(name+'：無已驗證日期解析規格');continue;}seen.add(name);const last=sheet.getLastRow();if(!last)continue;const width=Math.min(sheet.getLastColumn(),Math.max(...SL_MAP[name])+1);if(width<1)continue;const parsed=slParseRows(sheet.getRange(1,1,last,width).getDisplayValues(),name,sheet.getSheetId());records.push(...parsed.records);if(parsed.note)notes.push(parsed.note);}
 // Never publish a partial workbook if a configured source tab vanished.
 for(const name of Object.keys(SL_MAP))hsAssert(seen.has(name),'missing source tab '+name);
 return {records,notes};
}
function checkHymnSetlists(){const data=slReadSource();console.log(JSON.stringify({ok:true,writeTest:false,cutoff:SL_CUTOFF,records:data.records.length,scopes:[...new Set(data.records.map(r=>r[1]))],notes:data.notes}));}
function syncHymnSetlists(){
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
 try{
  const {folder}=hsQueue(),data=slReadSource(),prior=hsRead('hymn_setlists/current');
  try{slAttachLyrics(data.records,haCandidates(haOpen(HA_LYRICS,HA_LYRICS_KEY),haToday()),haReportFolder(folder));}catch(e){data.notes.push('部分原始歌詞連結尚未確認');}
  // Versioned bounded chunks, then manifest in same atomic commit. No writes if unchanged.
  const fingerprint=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(data)));
  if(prior?.data?.fingerprint===fingerprint){console.log(JSON.stringify({ok:true,unchanged:true,records:data.records.length}));return;}
  const version=Date.now(),chunks=[],writes=[];let buf=[],size=0;
  const flush=()=>{if(!buf.length)return;const id='v'+version+'-'+chunks.length;chunks.push(id);writes.push(hsWrite('hymn_setlists/'+id,{version,recordsJson:JSON.stringify(buf)},null));buf=[];size=0;};
  for(const r of data.records){const len=JSON.stringify(r).length*4+4;hsAssert(len<400000,'oversize song row');if(size+len>400000)flush();buf.push(r);size+=len;}flush();
  hsAssert(chunks.length<=400,'setlist snapshot exceeds bounded capacity');
  // Prevent an unexpectedly empty parse from replacing a nonempty published snapshot.
  hsAssert(data.records.length>0||!(prior?.data?.count>0),'empty sync would discard previously parsed rows');
  writes.push(hsWrite('hymn_setlists/current',{kind:'hymn-setlists-v1',version,cutoff:SL_CUTOFF,syncedAt:new Date().toISOString(),count:data.records.length,chunks,notes:data.notes,fingerprint},prior));
  hsRequest(':commit','post',{writes});
  const verify=hsRead('hymn_setlists/current');hsAssert(verify?.data?.version===version&&verify.data.count===data.records.length,'setlist readback failed');
  // Remove only previous, now-unreferenced version chunks. If cleanup fails, manifest is still valid.
  try{const stale=(prior?.data?.chunks||[]).filter(id=>/^v[0-9]+-[0-9]+$/.test(id)&&!chunks.includes(id));if(stale.length)hsRequest(':commit','post',{writes:stale.map(id=>({delete:HS_ROOT+'/hymn_setlists/'+id}))});}catch(e){console.log('Setlist stale snapshot cleanup pending');}
  console.log(JSON.stringify({ok:true,records:data.records.length,chunks:chunks.length,notes:data.notes}));
 }finally{lock.releaseLock();}
}
if(typeof module!=='undefined'&&module.exports)Object.assign(module.exports,{slDateCell,slParseRows});
