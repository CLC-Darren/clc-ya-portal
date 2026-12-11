const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createOfflineReading} = require('./public-reading.v1.js');
const base = new URL('https://example.test/lf/');
const path = base.href + 'read';
const req = (url=path, mode='navigate', headers={}) => ({url, mode, method:'GET', headers:new Headers(headers)});
const page = (status=200, extra={}) => new Response('<html><body>hello</body></html>', {status, headers:{'content-type':'text/html','cache-control':'public, max-age=0','x-clc-offline-public':'1',...extra}});
function setup() {
  const stored = new Map();
  global.caches = {open:async()=>({put:async(k,v)=>stored.set(k,v.clone()),match:async k=>stored.get(k)?.clone(),delete:async k=>stored.delete(k)})};
  const reader = createOfflineReading([{path:'read',kind:'page'}],base,'test');
  global.fetch = async()=>page();
  return {reader,stored};
}
test('exact URLs, GET only, no auth or range, reject cross-scope and private paths',()=>{
  const {reader}=setup();
  assert(reader.matches(req()));
  for (const r of [req(path+'?x=1'),req(base.href+'admin'),req(path,'navigate',{Authorization:'x'}),req(path,'navigate',{Range:'bytes=0-1'}),{...req(),method:'POST'}]) assert(!reader.matches(r));
  for (const p of ['https://other.test/read','../read','admin/a','api/x','login']) assert.throws(()=>createOfflineReading([{path:p,kind:'page'}],base,'test'));
});
test('network first, credential omission, offline copy includes timestamp',async()=>{
  const {reader,stored}=setup();
  global.fetch=async(url,opts)=>{assert.equal(url,path);assert.equal(opts.credentials,'omit');return page()};
  assert.equal((await reader.handle(req())).status,200);assert(stored.has(path));
  global.fetch=async()=>{throw Error('offline')};
  const html=await (await reader.handle(req())).text();assert.match(html,/離線閱讀/);assert.match(html,/hello/);
});
test('403, 404, private or missing marker remove stale cache',async()=>{
  const {reader,stored}=setup();
  for(const r of [page(403),page(404),page(200,{'cache-control':'private'}),page(200,{'x-clc-offline-public':''})]) {
    global.fetch=async()=>page();await reader.handle(req());assert(stored.has(path));
    global.fetch=async()=>r;assert.equal((await reader.handle(req())).status,r.status);assert(!stored.has(path));
  }
});
test('expired entries and cache misses never return stale content',async()=>{
  const {reader,stored}=setup();
  await reader.handle(req());stored.set(path,page(200,{'x-clc-cached-at':String(Date.now()-8*86400000)}));
  global.fetch=async()=>{throw Error('offline')};assert.equal(await reader.handle(req()),null);assert(!stored.has(path));assert.equal(await reader.handle(req()),null);
});
test('redirect clears cache and delegates original request; quota error keeps online available',async()=>{
  const {reader,stored}=setup();await reader.handle(req());
  global.fetch=async(u)=>typeof u==='string'?new Response(null,{status:302}):page();
  assert.equal((await reader.handle(req())).status,200);assert(!stored.has(path));
  global.caches={open:async()=>{throw Error('quota')}};global.fetch=async()=>page();assert.equal((await reader.handle(req())).status,200);
});

test('offline library lists only approved, fresh, HTML pages, and expires stale entries',async()=>{
  const {reader,stored}=setup();
  assert.deepEqual(await reader.availablePages(),[]);
  await reader.handle(req());
  stored.set(base.href+'private',page(200,{'x-clc-cached-at':String(Date.now())}));
  const list=await reader.availablePages();
  assert.equal(list.length,1);assert.equal(list[0].url,path);assert(list[0].updatedAt>0);
  stored.set(path,page(200,{'x-clc-cached-at':String(Date.now()-8*86400000)}));
  assert.deepEqual(await reader.availablePages(),[]);assert(!stored.has(path));
});

test('wrong MIME and oversized public copies do not persist',async()=>{const {reader,stored}=setup();global.fetch=async()=>page();await reader.handle(req());assert(stored.has(path));global.fetch=async()=>page(200,{'content-type':'application/json'});await reader.handle(req());assert(!stored.has(path));global.fetch=async()=>page(200,{'content-length':String(5*1024*1024)});await reader.handle(req());assert(!stored.has(path));});

test('release migration preserves only fresh allowed public copy, never changes timestamp',async()=>{
 const {reader,stored}=setup();await reader.handle(req());const stamp=stored.get(path).headers.get('x-clc-cached-at');
 stored.set(base.href+'old-asset.js',page());stored.set(base.href+'private',page(200,{'x-clc-cached-at':String(Date.now())}));
 global.caches.has=async()=>true;const open=global.caches.open;global.caches.open=async()=>{const c=await open();return {...c,keys:async()=>[...stored.keys()].map(url=>({url})),match:async r=>stored.get(r.url||r)?.clone(),delete:async r=>stored.delete(r.url||r)}};
 await reader.prune();assert.deepEqual([...stored.keys()],[path]);assert.equal(stored.get(path).headers.get('x-clc-cached-at'),stamp);
 stored.set(path,page(200,{'x-clc-cached-at':String(Date.now()-8*86400000)}));await reader.prune();assert.equal(stored.size,0);
});
