const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
test('versioned program assets change, stable approved reading remains, sibling scope untouched',async()=>{
 const buckets=new Map(),scope='https://example.test/dx/ya/',prefix='clc-offline-/dx/ya/-',publicKey=prefix+'5-integration',sibling='clc-offline-/dx/sr/-5-integration';
 const open=async k=>{if(!buckets.has(k))buckets.set(k,new Map());const m=buckets.get(k),key=x=>typeof x==='string'?x:x.url;return{put:async(k,v)=>m.set(key(k),v.clone()),match:async k=>m.get(key(k))?.clone(),delete:async k=>m.delete(key(k)),keys:async()=>[...m.keys()].map(url=>({url}))}};
 const caches={open,has:async k=>buckets.has(k),keys:async()=>[...buckets.keys()],delete:async k=>buckets.delete(k)};
 const stamp=Date.now()-1000,publicPage=new Response('<html><body>saved</body></html>',{headers:{'content-type':'text/html','cache-control':'public, max-age=0','x-clc-offline-public':'1','x-clc-cached-at':String(stamp)}});
 await(await open(publicKey)).put(scope+'offline/',publicPage);await(await open(publicKey)).put(scope+'obsolete.js',new Response('old'));
 await(await open(sibling)).put('https://example.test/dx/sr/offline/',publicPage);
 await(await open(prefix+'assets-old')).put(scope+'old.js',new Response('old'));
 const handlers={},self={registration:{scope},addEventListener:(k,f)=>handlers[k]=f,skipWaiting:async()=>{},clients:{claim:async()=>{}}};
 const sandbox={URL,Headers,Response,Blob,Date,caches,self,fetch:async()=>new Response('new',{headers:{'content-type':'application/javascript'}})};
 vm.createContext(sandbox);
 for(const file of ['public-reading.v1.js','offline-navigation.v2.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,file),'utf8'),sandbox);
 vm.runInContext("installOfflineNavigation({title:'fixture',version:'new',assets:['new.js'],publicReading:[{path:'offline/',kind:'page'}]})",sandbox);
 async function run(name){let p;handlers[name]({waitUntil:x=>p=x});await p;}
 await run('install');assert(buckets.has(prefix+'assets-old'));await run('activate');
 assert(!buckets.has(prefix+'assets-old'));assert(buckets.has(prefix+'assets-new'));assert(buckets.has(sibling));assert.deepEqual([...buckets.get(publicKey).keys()],[scope+'offline/']);assert.equal(buckets.get(publicKey).get(scope+'offline/').headers.get('x-clc-cached-at'),String(stamp));
 sandbox.fetch=async()=>{throw Error('offline')};let response;handlers.fetch({request:{url:scope+'offline/',method:'GET',mode:'navigate',headers:new Headers()},respondWith:p=>response=p});assert.match(await(await response).text(),/saved/);
});