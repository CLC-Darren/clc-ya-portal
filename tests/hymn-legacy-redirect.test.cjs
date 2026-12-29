const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const source=fs.readFileSync(path.join(__dirname,'../_worker.js'),'utf8');
const ya='https://clc-ya-portal.pages.dev';
const hymn='https://hymn-system.pages.dev';
async function run(route, method='GET') {
 const mod=await import(pathToFileURL(path.join(__dirname,'../_worker.js')).href);
 return mod.default.fetch(new Request(ya+route,{method}),{ASSETS:{fetch:async()=>new Response('YA asset',{status:200})}});
}
test('retired pages redirect to the independent site and preserve query parameters',async()=>{
 for (const page of ['hymn-lyrics','admin-hymns']) for (const suffix of ['', '.html', '/']) {
  const q='?songId=0123456789abcdef01234567&mode=chords&app=1&s=%E6%84%9B';
  const r=await run('/'+page+suffix+q);
  assert.equal(r.status,302);
  assert.equal(r.headers.get('location'),hymn+'/'+page+'.html'+q);
 }
 assert.equal((await run('/hymn-lyrics','HEAD')).status,302);
 assert.equal((await run('/admin-hymns','POST')).status,405);
});
test('legacy short shares redirect, retain song ID and validated title; preserve app context',async()=>{
 const from=source.indexOf('    const hymnShort ='),to=source.indexOf('    // 場地查詢短網址',from);
 assert.ok(from>=0&&to>from);
 const fn=new Function('request','env','firestoreIndex','fsState','response','hymnOrigin','return (async()=>{const url=new URL(request.url);'+source.slice(from,to)+'})()');
 const id='0123456789abcdef01234567';
 const fake=async()=>({songs:[{id,title:'同名歌曲',active:true}]});
 const req=(p,m='GET')=>new Request(ya+p,{method:m});
 const json=(v,status)=>new Response(JSON.stringify(v),{status});
 const call=(p,index=fake,method='GET')=>fn(req(p,method),{},index,{},json,hymn);
 for(const [code,mode] of [['l','print'],['p','ppt'],['c','chords']]){
  const r=await call('/h/'+code+'/'+id+'?neutral=1&app=1&openExternalBrowser=1');
  assert.equal(r.status,302);
  const dest=new URL(r.headers.get('location'));
  assert.equal(dest.origin,hymn);assert.equal(dest.pathname,'/hymn-lyrics.html');
  assert.equal(dest.searchParams.get('mode'),mode);
  assert.equal(dest.searchParams.get('songId'),id);
  assert.equal(dest.searchParams.get('song'),'同名歌曲');
  for(const key of ['neutral','app','openExternalBrowser']) assert.equal(dest.searchParams.get(key),'1');
 }
 const p=await call('/h/p?s='+encodeURIComponent('愛 & 盼望'));
 assert.equal(new URL(p.headers.get('location')).searchParams.get('song'),'愛 & 盼望');
 assert.equal((await call('/h/l/'+id,async()=>({songs:[]}))).status,404);
 assert.equal((await call('/h/l/'+id,async()=>null)).status,503);
 assert.equal((await call('/h/l',fake,'POST')).status,405);
 const real=await run('/h/l?s=Example');
 assert.equal(new URL(real.headers.get('location')).origin,hymn);
});
test('archive and private assets stay blocked; unrelated YA routes remain available',async()=>{
 for(const p of ['/archive','/archive/hymn-system-legacy-20261229/README.md','/%61rchive/hymn-system-legacy-20261229/admin-hymns.html','/lyrics-db/pinyin-map.json']) assert.equal((await run(p)).status,404,p);
 assert.equal((await run('/admin-users.html')).status,200);
 assert.equal((await run('/signup.html')).status,200);
 for(const [p,expected] of [['/pm','/venue?t=afternoon'],['/night','/venue?t=night'],['/v/2701na','/venue?m=2027-01&t=night&l=annex']]) {
  const r=await run(p);assert.equal(r.status,302);assert.equal(r.headers.get('location'),ya+expected);
 }
 assert.equal((await run('/api/hymn-suggest')).status,200);
 assert.equal((await run('/api/hymn-admin-setlists')).status,401);
});
test('YA default home entry targets canonical site',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.match(html,/id: 'hymns'[^\n]+url: 'https:\/\/hymn-system\.pages\.dev\/hymn-lyrics\.html'/);
});
