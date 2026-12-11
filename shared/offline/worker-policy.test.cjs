const {test}=require('node:test');const assert=require('node:assert/strict');const {pathToFileURL}=require('node:url');const path=require('node:path');
const root=path.resolve(__dirname,'../..'),base='https://clc-ya-portal.pages.dev';
const fixture=(headers={},status=200)=>new Response('<html><body>fixture</body></html>',{status,headers:{'content-type':'text/html','cache-control':'public, max-age=0',...headers}});
async function invoke(url,res,method='GET') {
 const request=new Request(base+url,{method});
 const m=await import(pathToFileURL(path.join(root,'_worker.js')).href);
 return m.default.fetch(request,{ASSETS:{fetch:async()=>res}},{});
}
test('exact public offline guide marked, query and unlisted route not marked',async()=>{
 const r=await invoke('/offline/',fixture());assert.equal(r.headers.get('x-clc-offline-public'),'1');assert.match(r.headers.get('cache-control'),/^public/);
 for(const u of ['/offline/?different=1','/index.html','/account.html','/admin-users.html']){const out=await invoke(u,fixture());assert.notEqual(out.headers.get('x-clc-offline-public'),'1',u)}
});
test('cookie/private/no-store/error/non-HTML responses not made cacheable',async()=>{
 for(const r of [fixture({'set-cookie':'test=1'}),fixture({'cache-control':'private'}),fixture({'cache-control':'no-store'}),fixture({},403),fixture({'content-type':'application/json'})])assert.notEqual((await invoke('/offline/',r)).headers.get('x-clc-offline-public'),'1');
});
