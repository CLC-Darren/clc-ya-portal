// CLC Hymn Sync v1. Google Apps Script V8. No paid AI API or external write endpoint.
// Only a private, owner-controlled Drive queue may initiate writes.
const HS_PROJECT='clc-ya-portal';
const HS_FOLDER='1DcDr4wbWAUotAyu0ql5EJEbwba3UFkrF';
const HS_ROOT='projects/'+HS_PROJECT+'/databases/(default)/documents';
const HS_API='https://firestore.googleapis.com/v1/'+HS_ROOT;
const HS_NORM=t=>String(t||'').normalize('NFKC').toLowerCase().replace(/[祢袮妳]/g,'你').replace(/[【】《》\s]/g,'');
const HS_ID=/^[a-f0-9]{24}$/;
function hsAssert(ok,msg){if(!ok)throw Error(msg);}
function hsBpm(v){const s=String(v??'').trim().replace(/[–—～~]/g,'-').replace(/\s/g,'');hsAssert(/^\d{1,3}(?:-\d{1,3})?$/.test(s),'invalid BPM');const n=s.split('-').map(Number);hsAssert(n.every(x=>x>0)&&(n.length===1||n[0]<=n[1]),'invalid BPM range');return n.join('-');}
function hsFolderLink(v){return /^https:\/\/drive\.google\.com\/drive\/folders\/[A-Za-z0-9_-]+(?:\?resourcekey=[A-Za-z0-9_-]+)?$/.test(v);}
function hsLyricsLink(v){return /^https:\/\/docs\.google\.com\/document\/d\/[A-Za-z0-9_-]+\/edit(?:\?[^{}\s]*)?$/.test(v)||/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+\/view(?:\?[^{}\s]*)?$/.test(v);}
function hsTitle(s){return (s.match(/^\s*\{(?:title|t):\s*([^{}\r\n]+)\}\s*$/m)||[])[1]?.trim()||'';}
function hsBars(s){return /^\s*\{(?:start_of_grid|sog)(?::[^{}\r\n]*)?\}\s*$/m.test(s)&&/^\s*\|[^|\r\n]+(?:\|[^\r\n]*)?\|\s*$/m.test(s);}
function hsHeaderBpm(src,bpm){
 const lines=src.split(/\r?\n/),firstBar=lines.findIndex(x=>/^\s*\|/.test(x));
 hsAssert(firstBar>=0,'chart has no measures');
 const i=lines.findIndex((x,k)=>k<firstBar&&/^\s*\{tempo(?::[^{}\r\n]*)?\}\s*$/.test(x));
 if(i>=0){if(lines[i].match(/^\s*\{tempo:\s*(.+?)\}\s*$/)?.[1]?.trim())return src;lines[i]='{tempo: '+bpm+'}';}
 else{const k=lines.findIndex((x,k)=>k<firstBar&&/^\s*\{key:/.test(x)),t=lines.findIndex(x=>/^\s*\{(?:title|t):/.test(x));hsAssert(t>=0,'chart title missing');lines.splice((k>=0?k:t)+1,0,'{tempo: '+bpm+'}');}
 return lines.join(src.includes('\r\n')?'\r\n':'\n');
}
function hsValidateJob(job){
 hsAssert(job&&job.kind==='hymn-sync-v1'&&Array.isArray(job.songs)&&job.songs.length>=1&&job.songs.length<=20,'invalid job schema');
 const seen=new Set();
 return job.songs.map(x=>{
  hsAssert(x&&typeof x.title==='string'&&x.title.trim()&&x.title.length<=100&&!/[{}\r\n]/.test(x.title),'invalid title');
  const title=x.title.trim(),key=HS_NORM(title);hsAssert(key&&!seen.has(key),'duplicate title');seen.add(key);
  const lyrics=x.lyrics??'',source=x.source??'',bpm=x.bpm==null||x.bpm===''?'':hsBpm(x.bpm),folder=x.originalFolderUrl??'',lyricsUrl=x.lyricsSourceUrl??'';
  hsAssert(typeof lyrics==='string'&&lyrics.length<=20000&&(!lyrics.trim()||(lyrics.trim().length>=25&&lyrics.trim().split(/\r?\n/).filter(t=>t.trim().length>=3).length>=2)),'invalid lyrics');
  hsAssert(typeof source==='string'&&source.length<=49000&&(!source||(HS_NORM(hsTitle(source))===key&&hsBars(source))),'invalid chart');
  hsAssert(typeof folder==='string'&&(!folder||hsFolderLink(folder)),'invalid original folder');
  hsAssert(typeof lyricsUrl==='string'&&(!lyricsUrl||hsLyricsLink(lyricsUrl)),'invalid lyrics source');
  hsAssert(!lyrics.trim()||lyricsUrl,'lyrics require original source URL');
  hsAssert(!source||folder,'chart requires original folder URL');
  hsAssert(lyrics.trim()||source||bpm||folder,'empty song job');
  return {title,lyrics:lyrics.trim(),source,bpm,folder,lyricsUrl,category:['快歌','慢歌','其他'].includes(x.category)?x.category:'其他'};
 });
}
function hsMatches(title,rows){const k=HS_NORM(title);return rows.filter(x=>[x.t,...(Array.isArray(x.a)?x.a:[])].some(t=>HS_NORM(t)===k));}
function hsPatchChart(old,item){
 let src=old||item.source;if(!src)return '';
 hsAssert(HS_NORM(hsTitle(src))===HS_NORM(item.title),'chart title mismatch');
 if(item.bpm)src=hsHeaderBpm(src,item.bpm);
 const orig=src.match(/^\s*\{clc_original:\s*([^{}\r\n]*)\}\s*$/m);
 if(orig)hsAssert(hsFolderLink(orig[1].trim()),'invalid stored original folder');
 else if(item.folder)src+=(src.endsWith('\n')?'':'\n')+'{clc_original: '+item.folder+'}';
 hsAssert(src.length<=50000,'chart exceeds limit');
 return src;
}
function hsPlan(item,index,prior,chart,id,actor,now){
 const rows=index.songs;hsAssert(Array.isArray(rows),'index unavailable');
 const hits=hsMatches(item.title,rows);hsAssert(hits.length<=1,'ambiguous title');
 const isNew=!hits.length;
 if(!isNew)hsAssert(hits[0].on===true&&hits[0].i===id&&HS_ID.test(id)&&prior&&prior.active===true,'inactive or missing song');
 else hsAssert(!prior&&!chart&&(item.lyrics||item.source),'cannot create metadata-only song');
 if(prior)hsAssert(typeof prior.lyrics==='string'&&hsMatches(prior.title,[hits[0]]).length===1,'existing song identity mismatch');
 const addedLyrics=!!item.lyrics&&(!prior||!prior.lyrics.trim());
 const lyricsConflict=!!item.lyrics&&!!prior?.lyrics?.trim()&&prior.lyrics.trim()!==item.lyrics;
 const song=isNew?{title:item.title,aliases:[],category:item.category,note:'',lyrics:item.lyrics,active:true,origin:'custom',version:1,createdAt:now,createdBy:actor,updatedAt:now,updatedBy:actor}:addedLyrics?{...prior,lyrics:item.lyrics,version:Number(prior.version||0)+1,updatedAt:now,updatedBy:actor}:null;
 let nextIndex=null;
 if(song){
  const nextRows=isNew?[...rows,{i:id,t:item.title,a:[],c:item.category,m:'',lc:[...item.lyrics].length,on:true,b:'',bt:'',v:Date.parse(now)}]:rows.map(e=>e.i===id?{...e,lc:[...item.lyrics].length,v:Date.parse(now)}:e);
  nextIndex={...index,songs:nextRows,rev:Math.max(Date.parse(now),Number(index.rev||0)+1),count:nextRows.length,updatedAt:now,updatedBy:actor};
 }
 if(chart)hsAssert(typeof chart.source==='string'&&chart.format==='A4','invalid existing chart');
 const canonical=prior?.title||item.title;
 // Match existing chart and new source against the verified identity, not only its query alias.
 const accepted=hits.length?[hits[0]]:[{t:canonical,a:[]}];
 if(chart)hsAssert(hsMatches(hsTitle(chart.source),accepted).length===1,'existing chart title mismatch');
 if(item.source)hsAssert(hsMatches(hsTitle(item.source),accepted).length===1,'incoming chart title mismatch');
 const src=chart?.source||item.source;
 const patched=src?hsPatchChart(chart?.source||'',{...item,title:hsTitle(src)}):'';
 const newChart=!chart&&!!patched;
 const chartChange=patched&&patched!==chart?.source?{...(chart||{title:item.title,fontPt:16,spacing:1.25,format:'A4'}),source:patched,updatedAt:now,updatedBy:actor}:null;
 const chartConflict=!!chart&&!!item.source&&chart.source!==item.source;
 return {song,index:nextIndex,chart:chartChange,summary:{title:item.title,id,newSong:isNew,lyricsAdded:addedLyrics,lyricsConflict,newChart,existingChartKept:chartConflict,bpmOrLinkFilled:!!chart&&!!chartChange,pendingLyrics:!item.lyrics&&!prior?.lyrics?.trim(),pendingChart:!patched,lyricsSourceUrl:item.lyricsUrl,originalFolderUrl:item.folder}};
}
function hsDecode(v){if(!v)return null;if('stringValue'in v)return v.stringValue;if('integerValue'in v)return Number(v.integerValue);if('doubleValue'in v)return v.doubleValue;if('booleanValue'in v)return v.booleanValue;if('timestampValue'in v)return v.timestampValue;if('nullValue'in v)return null;if('arrayValue'in v)return (v.arrayValue.values||[]).map(hsDecode);if('mapValue'in v)return hsDecodeFields(v.mapValue.fields);throw Error('unsupported Firestore field type');}
function hsDecodeFields(f){return Object.fromEntries(Object.entries(f||{}).map(([k,v])=>[k,hsDecode(v)]));}
function hsEncode(v,k=''){if(v===null)return {nullValue:null};if(Array.isArray(v))return {arrayValue:{values:v.map(x=>hsEncode(x))}};if(typeof v==='boolean')return {booleanValue:v};if(typeof v==='number'){hsAssert(Number.isFinite(v),'invalid number');return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};}if(typeof v==='string')return /^(createdAt|updatedAt|editedAt)$/.test(k)?{timestampValue:v}:{stringValue:v};if(v&&typeof v==='object')return {mapValue:{fields:hsEncodeFields(v)}};throw Error('invalid Firestore field');}
function hsEncodeFields(o){return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,hsEncode(v,k)]));}
function hsRequest(path,method='get',body){const options={method,muteHttpExceptions:true,headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()}};if(body){options.contentType='application/json';options.payload=JSON.stringify(body);}const res=UrlFetchApp.fetch(HS_API+path,options),status=res.getResponseCode();if(method==='get'&&status===404)return null;hsAssert(status>=200&&status<300,'Firestore HTTP '+status);return JSON.parse(res.getContentText());}
function hsRead(path){const d=hsRequest('/'+path);return d?{name:d.name,data:hsDecodeFields(d.fields),updateTime:d.updateTime}:null;}
function hsWrite(path,data,prior,mask){const w={update:{name:HS_ROOT+'/'+path,fields:hsEncodeFields(data)},currentDocument:prior?{updateTime:prior.updateTime}:{exists:false}};if(mask)w.updateMask={fieldPaths:mask};return w;}
function hsVerify(doc){return {verify:doc.name,currentDocument:{updateTime:doc.updateTime}};}
function hsUuid(){return Utilities.getUuid().replace(/-/g,'').slice(0,24);}
function hsSyncOne(item,actor){
 const idx=hsRead('hymn_meta/index');hsAssert(idx&&Array.isArray(idx.data.songs),'existing index unavailable');
 const matches=hsMatches(item.title,idx.data.songs);hsAssert(matches.length<=1,'ambiguous title');
 if(!matches.length)hsAssert(idx.data.songs.length<3000,'song index capacity reached; administrator review required');
 const id=matches.length?matches[0].i:hsUuid();hsAssert(HS_ID.test(id),'invalid song ID');
 const songPath='hymn_songs/'+id,chartPath='hymn_chord_layouts/'+id;
 const prior=hsRead(songPath),chart=hsRead(chartPath),now=new Date().toISOString();
 const plan=hsPlan(item,idx.data,prior?.data,chart?.data,id,actor,now),writes=[];
 if(plan.song){
  const fields=prior?{lyrics:plan.song.lyrics,version:plan.song.version,updatedAt:now,updatedBy:actor}:plan.song;
  writes.push(hsWrite(songPath,fields,prior,prior?Object.keys(fields):undefined));
  const p=plan.song;writes.push(hsWrite(songPath+'/revisions/'+hsUuid(),{title:p.title,aliases:p.aliases||[],category:p.category||'',note:p.note||'',lyrics:p.lyrics,active:true,action:prior?'fill-missing-lyrics':'create-hymn-sync',version:p.version,editedAt:now,editedBy:actor},null));
 }else if(prior&&plan.chart)writes.push(hsVerify(prior));
 if(plan.index){const d={songs:plan.index.songs,rev:plan.index.rev,count:plan.index.count,updatedAt:now,updatedBy:actor};writes.push(hsWrite('hymn_meta/index',d,idx,Object.keys(d)));}
 else if(plan.chart)writes.push(hsVerify(idx));
 if(plan.chart){const d=chart?{source:plan.chart.source,updatedAt:now,updatedBy:actor}:plan.chart;writes.push(hsWrite(chartPath,d,chart,chart?Object.keys(d):undefined));}
 if(writes.length)hsRequest(':commit','post',{writes});
 return {...plan.summary,wrote:writes.length>0};
}
function hsQueue(){
 const folder=DriveApp.getFolderById(HS_FOLDER),actor=Session.getEffectiveUser().getEmail();
 hsAssert(actor&&folder.getSharingAccess()===DriveApp.Access.PRIVATE,'queue must be private');
 hsAssert(folder.getOwner()?.getEmail()===actor,'queue owner must install trigger');
 hsAssert(folder.getEditors().every(u=>u.getEmail()===actor),'queue must not have other editors');
 return {folder,actor};
}
function checkHymnSync(){const {actor}=hsQueue(),idx=hsRead('hymn_meta/index');hsAssert(idx&&Array.isArray(idx.data.songs),'index unavailable');console.log(JSON.stringify({ok:true,actor,songs:idx.data.songs.length,writeTest:false}));}
function installHymnSync(){checkHymnSync();for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='runHymnSync')ScriptApp.deleteTrigger(t);ScriptApp.newTrigger('runHymnSync').timeBased().everyMinutes(5).create();}
function stopHymnSync(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='runHymnSync')ScriptApp.deleteTrigger(t);}
function runHymnSync(){
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
 try{
  const {folder,actor}=hsQueue(),files=folder.getFiles();let count=0;
  while(files.hasNext()&&count<3){
   const f=files.next(),name=f.getName();if(!/^hymn-sync-[A-Za-z0-9_-]+\.json$/.test(name)||f.getOwner()?.getEmail()!==actor)continue;
   count++;const resultName=name.replace(/\.json$/,'.result.json');if(folder.getFilesByName(resultName).hasNext())continue;
   let report;
   try{hsAssert(f.getSize()<=1000000,'job too large');const list=hsValidateJob(JSON.parse(f.getBlob().getDataAsString('UTF-8')));const results=list.map(item=>{try{return hsSyncOne(item,actor);}catch(e){return {title:item.title,error:String(e.message||e).slice(0,160)};}});report={jobId:f.getId(),at:new Date().toISOString(),ok:results.every(x=>!x.error),results};}
   catch(e){report={jobId:f.getId(),at:new Date().toISOString(),ok:false,error:String(e.message||e).slice(0,160)};}
   folder.createFile(resultName,JSON.stringify(report,null,2),'application/json');f.setName(name.replace(/\.json$/,'.processed.json'));
  }
 }finally{lock.releaseLock();}
}
if(typeof module!=='undefined'&&module.exports)module.exports={hsValidateJob,hsPlan,hsHeaderBpm,hsPatchChart,hsMatches,hsBpm};
