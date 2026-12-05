/* CLC YA｜管理員聚會歌單，唯讀。歷史快照與私有同步資料分離。 */
'use strict';
const sl = { request:0, uid:'', records:null, scopes:[], cutoff:'', synced:'', error:'', mode:'weekly', limit:100 };
const slDay = 86400000;
const slToday = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const slDate = ms => new Date(ms).toISOString().slice(0,10);
const slNorm = s => String(s||'').normalize('NFKC').replace(/[祢袮妳]/g,'你').replace(/[祂她]/g,'他').replace(/\s/g,'').toLowerCase();
function slBounds(d) { const ms=Date.parse(d+'T00:00:00Z'); if(!Number.isFinite(ms))return null;const day=new Date(ms).getUTCDay();const start=ms-((day+6)%7)*slDay;return [slDate(start),slDate(start+6*slDay)]; }
function slMatches(scope,group) { return !scope||(scope.startsWith('@')?group.startsWith(scope.slice(1)):scope===group); }
function slRank(rows,today) { const counts=new Map();for(const r of rows){if(r[11]==='docs-only'||r[11]==='cue-only'||(r[3]&&r[3]>today&&!(r[11]==='historical'&&r[2]!==r[3])))continue;const title=r[0];if(!counts.has(title))counts.set(title,{title,count:0,last:''});const item=counts.get(title);item.count++;if(r[2]&&r[2]===r[3]&&r[2]>item.last)item.last=r[2];}return [...counts.values()].sort((a,b)=>b.count-a.count||a.title.localeCompare(b.title,'zh-TW')).map((x,i)=>({...x,rank:i+1})); }
function clearSetlists(){++sl.request;sl.uid='';sl.records=null;sl.scopes=[];sl.synced='';sl.error='';if($('slResults')){$('slResults').replaceChildren();$('slSummary').textContent='';$('slStatus').textContent='';$('slSearch').value='';$('slMore').classList.add('hidden');}}
function slPeriod(){const mode=$('slPeriod').value,today=slToday();const date=new Date(today+'T00:00:00Z');const year=date.getUTCFullYear()-(mode==='3'?3:1),month=date.getUTCMonth(),day=date.getUTCDate();const end=new Date(Date.UTC(year,month+1,0)).getUTCDate();if(mode!=='custom'){$('slFrom').value=mode==='all'?'':slDate(Date.UTC(year,month,Math.min(day,end))+slDay);$('slTo').value=mode==='all'?'':today;}for(const id of ['slFrom','slTo'])$(id).disabled=mode!=='custom';}
function slMode(mode){sl.mode=mode;sl.limit=100;for(const b of document.querySelectorAll('[data-sl-mode]')){const on=b.dataset.slMode===mode;b.classList.toggle('lfa-btn-primary',on);b.classList.toggle('lfa-btn-secondary',!on);b.setAttribute('aria-pressed',String(on));}$('slWeekTools').classList.toggle('hidden',mode!=='weekly');$('slRankTools').classList.toggle('hidden',mode==='weekly');renderSetlists();}
function initializeSetlists(){
 $('slWeek').value=slToday();slPeriod();
 for(const b of document.querySelectorAll('[data-sl-mode]'))b.addEventListener('click',()=>slMode(b.dataset.slMode));
 for(const id of ['slPrev','slNext'])$(id).addEventListener('click',()=>{const t=Date.parse($('slWeek').value||slToday());$('slWeek').value=slDate(t+(id==='slPrev'?-7:7)*slDay);sl.limit=100;renderSetlists();});
 $('slThisWeek').addEventListener('click',()=>{$('slWeek').value=slToday();sl.limit=100;renderSetlists();});
 $('slRefresh').addEventListener('click',()=>loadSetlists(true));
 $('slMore').addEventListener('click',()=>{sl.limit+=100;renderSetlists();});
 $('slPeriod').addEventListener('change',()=>{slPeriod();sl.limit=100;renderSetlists();});
 for(const id of ['slScope','slWeek','slFrom','slTo'])$(id).addEventListener('change',()=>{sl.limit=100;renderSetlists();});
 $('slSearch').addEventListener('input',()=>{sl.limit=100;renderSetlists();});
}
async function loadSetlists(force=false){
 const uid=window.auth?.currentUser?.uid;if(!S.canEdit||!uid){clearSetlists();return;}
 if(!force&&sl.records&&sl.uid===uid){renderSetlists();return;}
 const run=++sl.request;sl.uid=uid;sl.records=null;sl.synced='';sl.error='';$('slResults').replaceChildren();$('slSummary').textContent='';$('slStatus').textContent='正在讀取歷史與同步歌單…';
 const valid=()=>run===sl.request&&S.canEdit&&window.auth?.currentUser?.uid===uid;
 try{
  const token=await window.auth.currentUser.getIdToken();
  const res=await fetch('/api/hymn-admin-setlists',{headers:{Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store'});
  if(!res.ok)throw Error('歷史歌單 HTTP '+res.status);const data=await res.json();
  if(!valid())return;
  if(!Array.isArray(data.records)||!Array.isArray(data.scopes))throw Error('歷史歌單格式錯誤');
  let live=[],synced='',error='';
  try{
   const coll=window.db.collection('hymn_setlists');
   const manifest=await coll.doc('current').get({source:'server'});
   if(manifest.exists){const d=manifest.data();if(d.kind!=='hymn-setlists-v1'||d.cutoff!==data.today||!Array.isArray(d.chunks)||d.chunks.length>400)throw Error('同步索引格式錯誤');
    for(let i=0;i<d.chunks.length;i+=10){
     if(!valid())return;
     const ids=d.chunks.slice(i,i+10);if(ids.some(x=>typeof x!=='string'||!/^v[0-9]+-[0-9]+$/.test(x)))throw Error('同步索引無效');
     const snaps=await Promise.all(ids.map(id=>coll.doc(id).get({source:'server'})));
     for(const snap of snaps){if(!snap.exists||snap.data().version!==d.version)throw Error('同步索引不完整');const rows=JSON.parse(snap.data().recordsJson);if(!Array.isArray(rows))throw Error('同步資料格式錯誤');live.push(...rows);}
    }synced=d.syncedAt||'';error=Array.isArray(d.notes)&&d.notes.length?'部分資料待對帳或日期待確認；保留原有歷史紀錄。':'';
   }else error='尚未執行首次正式歌單同步。';
  }catch(e){live=[];synced='';error='即時資料未能讀取（權限、同步或網路尚未確認）。';}
  if(!valid())return;
  if(synced&&!live.every(r=>Array.isArray(r)&&r.length>=5))throw Error('同步歌單列格式錯誤');
  sl.records=data.records.map(r=>{const copy=r.slice();copy[11]='historical';return copy;}).concat(live.filter(r=>Array.isArray(r)&&r[2]>data.today&&r[2]===r[3]));sl.scopes=data.scopes;sl.cutoff=data.today;sl.synced=synced;sl.error=error;
  const sel=$('slScope'),old=sel.value;
  sel.innerHTML='<option value="">全教會</option>'+['江翠','新莊','林口'].map(x=>'<option value="@'+x+'">'+x+'（全部聚會）</option>').join('')+sl.scopes.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');
  sel.value=[...sel.options].some(o=>o.value===old)?old:'';
  renderSetlists();
 }catch(e){if(valid())$('slStatus').textContent='讀取失敗：'+String(e.message||e);}
}
function slLink(r){
 const matches=(S.rows||[]).filter(x=>x.active&&[x.title,...(x.aliases||[])].some(t=>slNorm(t)===slNorm(r[0])));
 const song=matches.length===1&&/^[a-f0-9]{24}$/.test(matches[0].id)?'<a class="underline" href="/h/l/'+matches[0].id+'" target="_blank" rel="noopener">歌詞</a> <a class="underline" href="/h/c/'+matches[0].id+'" target="_blank" rel="noopener">歌譜</a>':'';
 const doc=typeof r[9]==='string'&&/^https:\/\/docs\.google\.com\/document\/d\/[\w-]+\/edit$/.test(r[9])?'<a class="underline" href="'+esc(r[9])+'" target="_blank" rel="noopener">原始歌詞文件</a>':'';
 const source=Number.isInteger(r[8])&&Number.isInteger(r[10])?'<a class="underline" href="https://docs.google.com/spreadsheets/d/1ah7hS99pOelLnYGAPHLNKmvIFdMMsZizst7DwUjEWUA/edit#gid='+r[10]+'&amp;range=A'+r[8]+'" target="_blank" rel="noopener">原始歌單</a>':'';
 return [song,doc,source].filter(Boolean).join(' · ')||'—';
}
function slTable(head,rows){return '<div class="lfa-table-wrap"><table class="lfa-table"><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>';}
function renderSetlists(){
 if(!S.canEdit||!sl.records)return;
 const scope=$('slScope').value,q=slNorm($('slSearch').value),today=slToday();
 $('slStatus').textContent='歷史資料截至 '+sl.cutoff+(sl.synced?'；最近同步 '+new Date(sl.synced).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}):'；目前僅歷史快照。')+(sl.error?' '+sl.error:'');
 let rows=sl.records.filter(r=>slMatches(scope,r[1]));let content='',total=0;
 if(sl.mode==='weekly'){
  const bounds=slBounds($('slWeek').value);if(!bounds){$('slSummary').textContent='請選擇日期。';$('slResults').replaceChildren();return;}
  const [from,to]=bounds;rows=rows.filter(r=>r[2]&&r[2]===r[3]&&r[2]>=from&&r[2]<=to&&slNorm(r[0]).includes(q)).sort((a,b)=>a[2].localeCompare(b[2])||a[1].localeCompare(b[1])||((a[8]||Number(a[5])||0)-(b[8]||Number(b[5])||0))||a[0].localeCompare(b[0],'zh-TW'));
  total=rows.length;const groups=new Map();for(const r of rows.slice(0,sl.limit)){const key=r[2]+'｜'+r[1];if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
  content=[...groups].map(([label,rs])=>'<h3 class="font-bold mt-4 mb-2">'+esc(label)+(rs[0][2]>today?'（預排）':'')+(rs.every(r=>r[11]==='docs-only')?'（敬拜文件／尚未對帳）':'')+'</h3>'+slTable(['順序','歌名','Key／BPM','走法','連結'],rs.map(r=>'<tr><td>'+esc(r[5]||'—')+'</td><td>'+esc(r[0])+(r[11]==='cue-only'?' <small>（'+esc(r[12]||'結尾重唱')+'）</small>':'')+'</td><td>'+esc(r[6]||r[4]||'—')+'</td><td>'+esc(r[7]||'—')+'</td><td>'+slLink(r)+'</td></tr>').join(''))).join('');
  $('slSummary').textContent=from+' ～ '+to+'｜'+total+' 筆歌單紀錄。歷史快照未保留原順序，未確認日期者不列入。';
 }else{
  const p=$('slPeriod').value,from=$('slFrom').value,to=$('slTo').value;
  if(p!=='all'&&(!from||!to||from>to||to>today)){$('slSummary').textContent='請選擇有效日期範圍（不得晚於今天）。';$('slResults').replaceChildren();$('slMore').classList.add('hidden');return;}
  rows=rows.filter(r=>r[11]!=='docs-only'&&r[11]!=='cue-only'&&((p==='all'&&r[11]==='historical'&&r[2]!==r[3])||(!r[3]||r[3]<=today))&&(p==='all'||(r[2]&&r[3]&&r[2]>=from&&r[3]<=to)));
  if(sl.mode==='ranking'){
   const ranked=slRank(rows,today).filter(x=>slNorm(x.title).includes(q));total=ranked.length;
   content=slTable(['排名','歌名','次數','最近使用'],ranked.slice(0,sl.limit).map(x=>'<tr><td>'+x.rank+'</td><td>'+esc(x.title)+'</td><td>'+x.count+'</td><td>'+esc(x.last||'—')+'</td></tr>').join(''));
   $('slSummary').textContent=total+' 首｜每筆原始歌單列出計一次；跨分頁同活動可能重複，非實際演唱證明。';
  }else{
   if(!q){$('slSummary').textContent='輸入歌名即可查詢歷年使用紀錄。';$('slResults').replaceChildren();$('slMore').classList.add('hidden');return;}
   rows=rows.filter(r=>slNorm(r[0]).includes(q)).sort((a,b)=>(b[2]||'').localeCompare(a[2]||'')||a[1].localeCompare(b[1]));
   total=rows.length;content=slTable(['日期','聚會','歌名','BPM／Key','連結'],rows.slice(0,sl.limit).map(r=>'<tr><td>'+esc(r[2]?(r[2]===r[3]?r[2]:r[2]+' ～ '+r[3]):'日期不明')+'</td><td>'+esc(r[1])+'</td><td>'+esc(r[0])+'</td><td>'+esc(r[6]||r[4]||'—')+'</td><td>'+slLink(r)+'</td></tr>').join(''));$('slSummary').textContent=total+' 筆歌曲紀錄。';
  }
 }
 $('slResults').innerHTML=total?content:'<p class="lfa-hint">沒有符合條件的紀錄。</p>';$('slMore').classList.toggle('hidden',total<=sl.limit);
}
if(typeof module!=='undefined'&&module.exports)module.exports={slBounds,slMatches,slRank,slNorm};
