const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'guide-save.v1.js'),'utf8');
function fixture(url,options={}){
 const elements=Object.fromEntries(['status','save','clear'].map(x=>[x,{textContent:'',disabled:false}]));
 const loc=new URL(url),scope=new URL('../',loc),worker=new URL('sw.js',scope);
 let called=0,register=0,matches=0,replaced=null,stamp=0,navigated=null;const session=new Map();loc.replace=x=>navigated=x;
 const storage={};
 const context={URL,Request,Date,setTimeout,clearTimeout,window:{caches:storage},caches:storage,location:loc,sessionStorage:{getItem:k=>session.get(k),setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)},history:{replaceState:(_a,_b,x)=>replaced=x},document:{getElementById:id=>elements[id]},navigator:{onLine:true,serviceWorker:{controller:options.uncontrolled?null:{scriptURL:worker.href},getRegistration:async()=>({scope:options.matches?.[matches++]??scope.href}),register:async()=>{register++;return{scope:scope.href,active:{state:'activated',scriptURL:worker.href}}}}},addEventListener(){},createOfflineReading:()=>({availablePages:async()=>stamp?[{url:new URL('offline/',scope).href,updatedAt:stamp}]:[],handle:async req=>{called++;assert.equal(req.url,new URL('offline/',scope).href);assert.equal(req.credentials,'omit');if(!options.fail)stamp=Date.now();return new Response('fixture',{headers:{'x-clc-offline-public':'1'}})}})};
 vm.runInNewContext(source,context);
 return {elements,get called(){return called},get register(){return register},get replaced(){return replaced},get navigated(){return navigated}};
}
test('explicit save works without reload, normalizes only ChatGPT tracking',async()=>{const f=fixture('https://example.test/dx/ya/offline/?utm_source=chatgpt.com');await f.elements.save.onclick();assert.equal(f.replaced,'https://example.test/dx/ya/offline/');assert.equal(f.called,1);assert.equal(f.register,1);assert.match(f.elements.status.textContent,/已儲存副本/);});
test('unknown query never saves or registers',async()=>{const f=fixture('https://example.test/offline/?token=fixture');await f.elements.save.onclick();assert.equal(f.replaced,null);assert.equal(f.called,0);assert.equal(f.register,0);assert.match(f.elements.status.textContent,/未支援/);});
test('failed actual cache write never reports success',async()=>{const f=fixture('https://example.test/offline/',{fail:true});await f.elements.save.onclick();assert.match(f.elements.status.textContent,/未成功寫入/);assert.doesNotMatch(f.elements.status.textContent,/已儲存副本/);});
test('already active but uncontrolled tab writes copy then makes one canonical navigation',async()=>{const f=fixture('https://example.test/offline/',{uncontrolled:true});await f.elements.save.onclick();assert.equal(f.called,1);assert.equal(f.navigated,'https://example.test/offline/');assert.doesNotMatch(f.elements.status.textContent,/已儲存副本/);});

test('active parent is temporary until the exact mounted child becomes selected',async()=>{
 const f=fixture('https://example.test/dx/ya/offline/',{matches:['https://example.test/dx/','https://example.test/dx/']});
 await f.elements.save.onclick();
 assert.equal(f.called,1);
 assert.match(f.elements.status.textContent,/已儲存副本/);
});
test('the wrong scope cannot write a copy',async()=>{
 for(const matched of ['https://example.test/dx/ya/offline/','https://other.test/dx/','https://example.test/other/']){
  const f=fixture('https://example.test/dx/ya/offline/',{matches:[matched]});
  await f.elements.save.onclick();
  assert.equal(f.called,0);
  assert.match(f.elements.status.textContent,/離線範圍衝突/);
 }
});
