const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const m={exports:{}};
new Function('module',fs.readFileSync(__dirname+'/Code.gs','utf8'))(m);
const {hsValidateJob,hsPlan,hsHeaderBpm,hsPatchChart,hsMatches,hsBpm}=m.exports;
const id='a'.repeat(24),actor='test@example.invalid',now='2026-12-04T13:00:00.000Z';
const src='{title: Test}\n{key: C}\n{start_of_grid: Verse}\n| C | F | G | C |\n{end_of_grid}';
const folder='https://drive.google.com/drive/folders/abc',url='https://docs.google.com/document/d/abc/edit';
const item=hsValidateJob({kind:'hymn-sync-v1',songs:[{title:'Test',lyrics:'first line of the song\nsecond line of the song',source:src,bpm:72,originalFolderUrl:folder,lyricsSourceUrl:url}]})[0];
const create=()=>hsPlan(item,{songs:[]},null,null,id,actor,now);
test('create both with metadata and index',()=>{const p=create();assert.equal(p.song.lyrics,item.lyrics);assert.equal(p.index.songs[0].i,id);assert.match(p.chart.source,/\{tempo: 72\}/);assert.ok(p.chart.source.includes(folder));});
test('idempotent repeat',()=>{const p=create();const n=hsPlan(item,p.index,p.song,p.chart,id,actor,now);assert.equal(n.song,null);assert.equal(n.chart,null);assert.equal(n.index,null);});
test('existing versions never overwritten',()=>{const p=create(),n=hsPlan({...item,lyrics:'different valid lyrics\nanother changed line of lyrics',bpm:'68',source:src.replace('C | F','C | G')},p.index,p.song,p.chart,id,actor,now);assert.equal(n.song,null);assert.equal(n.chart,null);assert.equal(n.summary.lyricsConflict,true);assert.equal(n.summary.existingChartKept,true);});
test('missing lyrics use existing ID',()=>{const p=create();const n=hsPlan(item,p.index,{...p.song,lyrics:''},p.chart,id,actor,now);assert.equal(n.song.version,2);assert.equal(n.index.songs[0].i,id);assert.equal(n.chart,null);});
test('only absent BPM added, range retained',()=>{assert.equal(hsHeaderBpm(src,'68-70').replace('\n{tempo: 68-70}',''),src);assert.equal(hsHeaderBpm(hsHeaderBpm(src,'68-70'),'74'),hsHeaderBpm(src,'68-70'));});
test('metadata patch keeps chart',()=>{const p=hsPatchChart(src,item);assert.equal(p.replace('\n{tempo: 72}','').replace('\n{clc_original: '+folder+'}',''),src);});
test('reject ambiguous names',()=>{const p=create();assert.throws(()=>hsPlan(item,{songs:[...p.index.songs,...p.index.songs]},p.song,p.chart,id,actor,now),/ambiguous/);});
test('reject disabled song',()=>{const p=create();assert.throws(()=>hsPlan(item,{songs:[{...p.index.songs[0],on:false}]},p.song,p.chart,id,actor,now),/inactive/);});
test('reject malformed sources and duplicate songs',()=>{for(const songs of [[{title:'Test',source:'garbage',originalFolderUrl:folder}],[{title:'Test',lyrics:item.lyrics}],[{title:'Test',source:src,originalFolderUrl:'https://example.com/x'}],[{title:'Test',bpm:60},{title:'test',bpm:70}]])assert.throws(()=>hsValidateJob({kind:'hymn-sync-v1',songs}));});
test('never create a metadata-only song',()=>assert.throws(()=>hsPlan({...item,source:'',lyrics:''},{songs:[]},null,null,id,actor,now),/metadata-only/));
test('normalize name variants',()=>assert.equal(hsMatches('祢愛我',[{t:'你愛我'}]).length,1));
test('BPM validates range',()=>{assert.equal(hsBpm('68–70'),'68-70');for(const x of ['0','70-60','abc'])assert.throws(()=>hsBpm(x));});

const auto={exports:{}};
new Function('module',fs.readFileSync(__dirname+'/Code.gs','utf8')+'\n'+fs.readFileSync(__dirname+'/AutoSync.gs','utf8'))(auto);
const {haEvent,haHeader,haParse,haNeedsWork}=auto.exports;
const fixture='【測試歌曲】(背) F升G，138\n走法：1-C-B\n1.這是測試的第一段歌詞文字，不是正式詩歌\n第二行測試文字保留原來的字元\n(C1)測試的副段內容在此\n(B)最後一段測試內容';
test('AutoSync accepts three branches and youth Sunday, rejects invalid dates and other events',()=>{assert.equal(haEvent('261213林口青崇主日').service,'青崇主日');assert.equal(haEvent('261206新莊主日').branch,'新莊');assert.equal(haEvent('261206江翠主日').date,'2026-12-06');assert.equal(haEvent('261202禱告會'),null);assert.equal(haEvent('261331江翠主日'),null);});
test('AutoSync preserves transposition and BPM ranges',()=>{assert.deepEqual(haHeader('【測試】(背) D/Eb/F，68–70'),{title:'測試',key:'D/Eb/F',bpm:'68-70'});assert.ok(haHeader('【測試】任意格式').error);});
test('AutoSync strips walk and heading, preserves actual lines and section structure',()=>{const p=haParse(fixture);assert.equal(p.issues.length,0);assert.equal(p.songs.length,1);assert.equal(p.songs[0].key,'F升G');assert.match(p.songs[0].lyrics,/^Verse 1\n/);assert.match(p.songs[0].lyrics,/\nChorus 1\n/);assert.match(p.songs[0].lyrics,/\nBridge\n/);assert.ok(!p.songs[0].lyrics.includes('走法'));});
test('AutoSync does not guess missing metadata, ambiguous labels, or duplicate titles',()=>{assert.equal(haParse(fixture.replace('F升G，138','')).songs.length,0);assert.equal(haParse(fixture.replace('走法：1-C-B','')).songs.length,0);assert.equal(haParse(fixture+'\n(X)未知段落').songs.length,0);assert.equal(haParse(fixture+'\n'+fixture).songs.length,0);});
test('AutoSync only revisits changed or incomplete records',()=>{assert.equal(haNeedsWork({modified:100,complete:true},100),false);assert.equal(haNeedsWork({modified:100,complete:true},101),true);assert.equal(haNeedsWork({modified:100,complete:false},100),true);assert.equal(haNeedsWork(null,100),true);});

const gem={exports:{}};
new Function('module',['Code.gs','AutoSync.gs','Gemini.gs'].map(f=>fs.readFileSync(__dirname+'/'+f,'utf8')).join('\n'))(gem);
const {hgChooseModel,hgSelectScore,hgCanonicalChart,hgValidateAnswer,hgPending}=gem.exports;
const scoreFile=(name)=>({name,mime:'application/pdf',size:1024});
test('Gemini only selects available approved Flash models',()=>{assert.equal(hgChooseModel([{name:'models/gemini-pro',supportedGenerationMethods:['generateContent']}]),'');assert.equal(hgChooseModel([{name:'models/gemini-3.1-flash-lite',supportedGenerationMethods:['generateContent']}]),'gemini-3.1-flash-lite');});
test('score choice prioritizes exact requested key; ambiguity stops',()=>{const a=scoreFile('Test-A-和弦譜.pdf'),c=scoreFile('Test-C-和弦譜.pdf');assert.equal(hgSelectScore([a,c],'C').file,c);assert.equal(hgSelectScore([a,c],'D').file,null);});
test('chart validation preserves actual bars and rejects count or syntax mismatch',()=>{assert.equal(hgCanonicalChart(src,'Test',4),src);assert.throws(()=>hgCanonicalChart(src,'Test',5));assert.throws(()=>hgCanonicalChart(src.replace('| C | F','| H | F'),'Test',4));assert.throws(()=>hgCanonicalChart(src.replace('| C | F','| C |'),'Test',4));});
test('AI uncertainty is never treated as verified',()=>{assert.throws(()=>hgValidateAnswer({source:src,measureCount:4,complete:false,issues:[]},'Test'));assert.throws(()=>hgValidateAnswer({source:src,measureCount:4,complete:true,issues:['unclear']},'Test'));assert.equal(hgValidateAnswer({source:src,measureCount:4,complete:true,issues:[]},'Test'),src);});
test('only songs with pending charts and IDs enter the Gemini queue',()=>{assert.equal(hgPending({songs:[{id,pendingChart:true},{id,pendingChart:false},{pendingChart:true},{id,pendingChart:true,error:'failed'}]}).length,1);});

test('Verified alias can fill metadata without replacing canonical chart',()=>{const p=create();p.index.songs[0].a=['Test alias'];const n=hsPlan({...item,title:'Test alias',source:'',lyrics:'',bpm:'72'},p.index,p.song,p.chart,id,actor,now);assert.equal(n.song,null);assert.equal(n.chart,null);});
test('Full trigger plan includes scanner, AI worker, and direct-song queue',()=>{assert.deepEqual(auto.exports.haTriggerPlan(),[{handler:'runHymnAutoSync',hour:6},{handler:'runHymnAutoSync',hour:18},{handler:'runHymnGemini',hours:2},{handler:'runHymnSync',minutes:15}]);});
test('Unparseable songs retain their original setlist position',()=>{const p=haParse(fixture+'\n【待確認歌曲】無速度\n走法：1-C\n'+fixture.replace('測試歌曲','後續歌曲'));assert.equal(p.setlist.length,3);assert.equal(p.issues[0].position,2);assert.equal(p.songs[1].position,3);});
test('Failed score fingerprint shared across branches, with manual review taking priority',()=>{const a={id,aiFingerprint:'v:file:1',aiStatus:'retry',aiDay:'2026-12-05'},b={...a,aiStatus:'review-required',aiDay:'2026-12-04'};const m=gem.exports.hgPreviousAttempts([{songs:[a]},{songs:[b]}]);assert.equal(m.get(gem.exports.hgAttemptKey(id,a.aiFingerprint)).aiStatus,'review-required');});
test('Sheet music is a conservative fallback only when chord sheets are absent',()=>{const a=scoreFile('Test-C-五線譜.pdf'),b=scoreFile('Test-G-和弦譜.pdf');assert.equal(hgSelectScore([a],'C').file,a);assert.equal(hgSelectScore([a,b],'C').file,b);assert.equal(hgSelectScore([scoreFile('Test01-C-五線譜.pdf'),scoreFile('Test02-C-五線譜.pdf')],'C').file,null);});

test('all branches and evening services supported',()=>{for(const b of ['江翠','新莊','林口'])for(const svc of ['主日','青崇主日','晚崇主日'])assert.equal(auto.exports.haEvent('261206'+b+svc).service,svc);});
test('configurable daily score budget',()=>{const f=gem.exports.hgDailyLimit;assert.equal(f(null),12);assert.equal(f('30'),30);for(const v of ['0','51','1.5','abc'])assert.throws(()=>f(v));});


// Optional ranked batch: test the real source snapshot and safe selection/read-back rules.
const ranked={exports:{}};
new Function('module',['Code.gs','AutoSync.gs','Gemini.gs','RankedBatch.gs'].map(f=>fs.readFileSync(__dirname+'/'+f,'utf8')).join('\n'))(ranked);
const {rbClassify,rbState,rbRunnable,RB_RANK,RB_PRIOR}=ranked.exports;
test('Ranked batch snapshot is the actual one-year 352-title ranking and 50-title prior registry',()=>{
 assert.equal(RB_RANK.length,352);assert.equal(RB_RANK.reduce((n,r)=>n+r[1],0),1293);assert.equal(RB_PRIOR.length,50);
 assert.equal(new Set(RB_PRIOR).size,50);assert.deepEqual(RB_RANK[0].slice(0,2),['耶和華是應當稱頌的',23]);
});
test('Ranked batch trusts database categories, excludes prior Song IDs and never guesses unknown categories',()=>{
 const e=(i,t,c,a=[])=>({i:i.repeat(24),t,c,a,on:true});
 const index=[e('a','Old','快歌',['Old alias']),e('b','Fast','快歌'),e('c','Slow','慢歌'),e('d','Unknown','其他')];
 const rows=[['Old alias',10,[],''],['Fast',9,[],''],['Slow',8,[],''],['Unknown',7,[],''],['Missing',6,[],'']];
 const p=rbClassify(rows,index,['Old']);
 assert.deepEqual(p.candidates['快歌'].map(x=>[x.title,x.categoryRank]),[['Fast',2]]);
 assert.deepEqual(p.candidates['慢歌'].map(x=>x.title),['Slow']);assert.equal(p.unclassified.length,2);
});
test('Ranked audit counts completion only when lyrics, chart and original Drive folder are present',()=>{
 const e={i:id,t:'Test',a:[],on:true,c:'快歌'};
 const song={title:'Test',active:true,lyrics:'first valid line of the song\nsecond valid line of the song'};
 const completeChart={format:'A4',source:src+'\n{clc_original: '+folder+'}'};
 assert.equal(rbState(e,song,completeChart).complete,true);
 assert.equal(rbState(e,song,{format:'A4',source:src}).complete,false);
 assert.equal(rbState(e,song,null).complete,false);
 assert.equal(rbState(e,{...song,lyrics:''},completeChart).complete,false);
 assert.ok(rbState(e,song,{format:'A4',source:'malformed'}).review);
 assert.ok(rbState(e,{...song,lyrics:'bad'},completeChart).review);
 assert.equal(rbState(e,song,{format:'A4',source:src+'\n{clc_original: https://example.com/x}'}).complete,false);
});
test('Ranked batch does not repeat a same-day failed AI attempt or completed task',()=>{
 assert.equal(rbRunnable({status:'retry',aiDay:'2026-12-05'},'2026-12-05'),false);
 assert.equal(rbRunnable({status:'retry',aiDay:'2026-12-05'},'2026-12-06'),true);
 assert.equal(rbRunnable({status:'complete'},'2026-12-05'),false);
 assert.equal(rbRunnable({status:'review-required'},'2026-12-05'),false);
 assert.equal(rbRunnable({status:'pending'},'2026-12-05'),true);
});

test('setlist date parser rejects ambiguous ranges and carries merged date',()=>{
 const x={exports:{}};new Function('module',fs.readFileSync(__dirname+'/AutoSync.gs','utf8'))(x);
 assert.equal(x.exports.slDateCell('12月6日','2026'),'2026-12-06');
 assert.equal(x.exports.slDateCell('2026/02/30',''),'');
 assert.equal(x.exports.slDateCell('12/6.12/7','2026'),'');
 const parsed=x.exports.slParseRows([['年份','日期','','','','詩歌'],['2026','12月6日','','','1','甲','D，70','1-C'],['','','','','2','乙','E，140','C'],['','12/6.12/7','','','1','不明'],['','','','','2','不得沿用日期']], '江翠主日',1396603695);
 assert.deepEqual(parsed.records.map(r=>[r[0],r[2],r[4],r[5]]),[['甲','2026-12-06',70,'1'],['乙','2026-12-06',140,'2']]);
});
test('setlist week groups Saturday and Sunday; ranking does not count future plans',()=>{
 const x={exports:{}};new Function('module',fs.readFileSync(__dirname+'/../../js/hymn-admin-setlists.js','utf8'))(x);
 assert.deepEqual(x.exports.slBounds('2026-12-06'),['2026-11-30','2026-12-06']);
 assert.equal(x.exports.slMatches('@江翠','江翠青晚崇'),true);
 assert.deepEqual(x.exports.slRank([['甲','江翠主日','2026-12-06','2026-12-06'],['甲','江翠主日','2026-12-13','2026-12-13']], '2026-12-06'),[{title:'甲',count:1,last:'2026-12-06',rank:1}]);
});
test('setlist private entry is admin-gated and legacy asset relocated',()=>{
 const worker=fs.readFileSync(__dirname+'/../../_worker.js','utf8');
 assert.match(worker,/api\/hymn-admin-setlists[\s\S]{0,250}adminRole\(request, env\)\) !== 'admin'/);
 assert.match(worker,/lyrics-db\/hymn-ranking-snapshot/);
 const old=fs.readFileSync(__dirname+'/../../reference/hymn-ranking/index.html','utf8');
 assert.doesNotMatch(old,/"records":/);assert.match(old,/admin-hymns\.html#setlists/);
 const rules=fs.readFileSync(__dirname+'/../../firestore.rules','utf8');
 assert.match(rules,/match \/hymn_setlists\/\{docId\} \{\s*allow get: if isAdmin\(\);\s*allow list, write: if false;/);
});

test('rolling rank starts with original 1293 occurrences; old period expires and previews never count',()=>{
 const x=auto.exports;
 const base=x.slRollingRank(x.SL_RANK_SEED,[],'2026-12-04');
 assert.equal(base.records,1293);assert.equal(base.ranking.length,352);
 assert.deepEqual(base.period,['2025-12-05','2026-12-04']);
 const live=[['甲','江翠主日','2026-12-06','2026-12-06',70],['乙','林口主日','2026-12-06','2026-12-06',80,'','','',null,'',null,'docs-only'],['丙','林口主日','2026-12-13','2026-12-13',90]];
 const rank=x.slRollingRank(x.SL_RANK_SEED,live,'2026-12-06');
 assert.deepEqual(rank.period,['2025-12-07','2026-12-06']);assert.ok(rank.ranking.some(r=>r[0]==='甲'));assert.ok(!rank.ranking.some(r=>['乙','丙'].includes(r[0])));
 assert.equal(x.slRollingRank(x.SL_RANK_SEED,[],'2027-12-05').records,0);
});
test('same service Sheet and Docs are not double counted; docs-only preview kept',()=>{
 const x=ranked.exports;
 const sheet=[['甲','江翠主日','2026-12-06','2026-12-06',70,'1','D','1-C',2,'',1]];
 const doc=[['甲','江翠主日','2026-12-06','2026-12-06',70,'1','D','1-C',null,'https://docs.google.com/document/d/abc/edit',null,'docs-only']];
 const other=[['乙','林口青崇','2026-12-13','2026-12-13',120,'1','A','1-C',null,'https://docs.google.com/document/d/def/edit',null,'docs-only']];
 const notes=[],out=x.slMergeDocs(sheet,[doc,other],notes);
 assert.equal(out.length,2);assert.equal(out[0][9],doc[0][9]);assert.equal(out[1][11],'docs-only');assert.equal(notes.length,0);
 const duplicate=x.slMergeDocs([], [doc,doc], []);assert.equal(duplicate.length,0);
});
test('Worker rejects unauthorized and viewer requests before reading protected historical assets',async()=>{
 const source=fs.readFileSync(__dirname+'/../../_worker.js','utf8');
 const project='clc-ya-portal',jwt=role=>['x',Buffer.from(JSON.stringify({email:role+'@example.invalid',email_verified:true,aud:project,iss:'https://securetoken.google.com/'+project,exp:Math.floor(Date.now()/1000)+1000})).toString('base64url'),'x'].join('.');
 const mockFetch=async(url,opts)=>{const token=opts?.headers?.authorization||'';const email=JSON.parse(Buffer.from(token.split('.')[1],'base64url')).email;const role=email.split('@')[0];return new Response(JSON.stringify({fields:{role:{stringValue:role},active:{booleanValue:true},email:{stringValue:email}}}),{status:200});};
 const app=new Function('fetch',source.replace(/export default\s*\{/,'const exportedWorker = {')+'\nreturn exportedWorker;')(mockFetch);
 const snapshot=fs.readFileSync(__dirname+'/../../lyrics-db/hymn-ranking-snapshot.html','utf8');let reads=0;
 const env={ASSETS:{fetch:async()=>{reads++;return new Response(snapshot);}}};
 const origin='https://example.invalid';
 for(const auth of ['', 'Bearer '+jwt('viewer')]){const r=await app.fetch(new Request(origin+'/api/hymn-admin-setlists',{headers:{authorization:auth}}),env);assert.equal(r.status,401);}
 assert.equal(reads,0);assert.equal((await app.fetch(new Request(origin+'/lyrics-db/hymn-ranking-snapshot.html'),env)).status,404);assert.equal(reads,0);
 const r=await app.fetch(new Request(origin+'/api/hymn-admin-setlists',{headers:{authorization:'Bearer '+jwt('admin')}}),env);
 assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal((await r.json()).records.length,14449);assert.ok(reads>0);
});

test('source-specific new zhuang youth year rollover and sacrament / ending cues',()=>{
 const x=auto.exports;
 const dates=[['2022/12/17','','','1','甲','A，120'],['12月24日','','','1','甲','A，120'],['1月7日','','','1','甲','A，120'],['12月30日','','','1','甲','A，120'],['1月6日','','','1','甲','A，120'],['12月28日','','','1','甲','A，120'],['1月4日','','','1','甲','A，120'],['12月27日','','','1','甲','A，120'],['1月3日','','','1','甲','A，120'],['12月5日','','','1','尊貴全能神','F，146'],['','','','2','勝過這世界','G，144'],['','','','3','穿越時空的愛','F，63'],['','','','4','Ending worship 第1首','F，146']];
 const rows=x.slParseRows(dates,'新莊青崇',1).records;
 assert.equal(rows.length,4);assert.equal(rows[0][2],'2026-12-05');assert.equal(rows[3][0],'尊貴全能神');assert.equal(rows[3][11],'cue-only');
 const sr=x.slParseRows([['2026','12月5日','','','聖','你愛永不變','D，72']], '江翠青晚崇',1);assert.equal(sr.records.length,1);
 const rank=x.slRollingRank([],rows,'2026-12-06');assert.equal(rank.records,3);
});
test('source filename 林口青崇主日 matches unique same-branch 林口主日 song list',()=>{
 const x=ranked.exports;
 const names=['一同齊聲宣揚','願讚美充滿','耶穌基督'];
 const sheet=names.map((n,i)=>[n,'林口主日','2026-12-13','2026-12-13',null,String(i+1),'','',i+10,'',1270186868,'sheet']);
 const doc=names.map((n,i)=>[n,'林口青崇','2026-12-13','2026-12-13',null,String(i+1),'','',null,'https://docs.google.com/document/d/abc/edit',null,'docs-only']);
 const notes=[],out=x.slMergeDocs(sheet,[doc],notes);
 assert.equal(out.length,3);assert.ok(out.every(r=>r[9]===doc[0][9]&&r[1]==='林口主日'));assert.equal(notes.length,1);
});
test('all historical unknown ranges stay available while future live songs are excluded',()=>{
 const x={exports:{}};new Function('module',fs.readFileSync(__dirname+'/../../js/hymn-admin-setlists.js','utf8'))(x);
 const rows=[['歷史','活動','2026-01-01','2026-12-31',null,null,null,null,null,null,null,'historical'],['預排','江翠主日','2026-12-13','2026-12-13',null]];
 assert.deepEqual(x.exports.slRank(rows,'2026-12-06').map(r=>r.title),['歷史']);
});

test('live Sheets reader uses read-only GET metadata and formatted batch ranges; preserves row offsets',()=>{
 const source=fs.readFileSync(__dirname+'/AutoSync.gs','utf8');
 const calls=[],tabs=['江翠主日','新莊主日','林口主日','禱告會','江翠青晚崇','新莊青崇','林口青崇','全職同工會議','特會','活動','敬拜團總聚','節慶','輔聚敬拜','線上敬拜團','婚姻祝福禮'];
 const props=tabs.map((title,sheetId)=>({properties:{title,sheetId,gridProperties:{columnCount:8}}}));
 const resp=body=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(body)});
 const fetch=(url,opts)=>{calls.push({url,opts});if(!url.includes('values:batchGet'))return resp({sheets:props});
  const ranges=new URL(url).searchParams.getAll('ranges');
  return resp({valueRanges:ranges.map(range=>({range,values:range.includes('江翠主日')?[['年份','日期'],[],['2026','12月6日','','','1','甲','D，70','1-C']]:[]}))});};
 const reader=new Function('module','UrlFetchApp','ScriptApp','hsAssert',source+'\nreturn slReadSource;')({exports:{}},{fetch},{getOAuthToken:()=> 'mock-token'},(ok,msg)=>{if(!ok)throw Error(msg);});
 const data=reader();assert.equal(data.records.length,1);assert.equal(data.records[0][8],3);assert.equal(data.records[0][10],0);assert.ok(data.notes.some(x=>x.includes('婚姻祝福禮')));assert.equal(calls.length,4);
 assert.ok(calls.every(c=>c.opts.method==='get'&&c.opts.headers.Authorization==='Bearer mock-token'&&c.url.startsWith('https://sheets.googleapis.com/v4/spreadsheets/')));
 assert.ok(calls.slice(1).every(c=>c.url.includes('valueRenderOption=FORMATTED_VALUE')));
 props.pop();props.pop();assert.throws(()=>reader(),/missing source tab/);
});
test('Sheets API disabled error exposes only diagnostic reason and project, no credentials',()=>{
 const source=fs.readFileSync(__dirname+'/AutoSync.gs','utf8');
 const fetch=()=>({getResponseCode:()=>403,getContentText:()=>JSON.stringify({error:{status:'PERMISSION_DENIED',details:[{reason:'SERVICE_DISABLED',metadata:{consumer:'projects/123'}}]}})});
 const reader=new Function('module','UrlFetchApp','ScriptApp',source+'\nreturn slReadSource;')({exports:{}},{fetch},{getOAuthToken:()=> 'mock-secret'});
 assert.throws(()=>reader(),/403 SERVICE_DISABLED \(projects\/123\)/);
});
