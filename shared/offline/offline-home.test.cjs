const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {offlineHomeURLs}=require('./offline-navigation.v2.js');
const source=fs.readFileSync(path.join(__dirname,'offline-navigation.v2.js'),'utf8');
const cases=[
 ['https://linfamily.pages.dev/','LinFamily',true],
 ['https://clc-dx04.pages.dev/','CLC DX04',false],
 ['https://clc-ya-portal.pages.dev/','CLC YA',false],
 ['https://clc-sr-portal.pages.dev/','CLC SR',false],
 ['https://linfamily.pages.dev/dx/','CLC DX04',false],
 ['https://linfamily.pages.dev/dx/ya/','CLC YA',false],
 ['https://linfamily.pages.dev/dx/sr/','CLC SR',false],
 ['https://clc-dx04.pages.dev/lf/','LinFamily',true],
 ['https://clc-dx04.pages.dev/ya/','CLC YA',false],
 ['https://clc-dx04.pages.dev/sr/','CLC SR',false],
 ['https://preview.clc-dx04.pages.dev/','CLC DX04',false],
 ['https://preview.linfamily.pages.dev/dx/ya/','CLC YA',false],
 ['https://example.test/dx/sr/','CLC SR',false]
];
function worker(scope,title,family){
 const handlers={};
 const context=vm.createContext({URL,Response,Headers,Date,fetch:async()=>{throw Error('offline')},
  self:{registration:{scope},addEventListener:(name,fn)=>handlers[name]=fn},
  createOfflineReading:()=>({matches:()=>false,availablePages:async()=>[]}),
  sessionStorage:{getItem:()=>{throw Error('must not read session storage')}}});
 vm.runInContext(source,context);
 context.config={title,family,version:'test',exclude:['child'],assets:family?['desktop.js']:[]};
 vm.runInContext('installOfflineNavigation(config)',context);
 return {context,request(url,opts={}){let result;handlers.fetch({request:{url,method:'GET',mode:'navigate',...opts},respondWith:p=>result=p});return result;}};
}
for(const [scope,title,family] of cases)test('offline home follows '+scope,async()=>{
 const result=offlineHomeURLs(new URL(scope));
 assert.equal(result.defaultHome,scope);assert.deepEqual(result.allowed,[scope]);
 const w=worker(scope,title,family);
 for(const relative of ['', 'index.html','detail.html','detail.html?lfhome='+encodeURIComponent('https://linfamily.pages.dev/'),'detail.html?lfhome='+encodeURIComponent('https://evil.example/')]){
  const res=await w.request(scope+relative),html=await res.text();
  const entrance=relative===''||relative==='index.html';
  assert.equal(res.status,entrance?200:503);
  assert.equal(res.headers.get('cache-control'),'no-store');
  assert.doesNotMatch(html,/sessionStorage|lfHome|lfhome|回本站入口/);
  if(family&&entrance){assert.match(html,/id="offline-desktop"/);assert.ok(html.includes(scope+'desktop.js'));assert.doesNotMatch(html,/id="offline-home"/);}
  else{assert.ok(html.includes('id="offline-home" href="'+scope+'">🏠 回 '+title+' 首頁'));assert.equal((html.match(/id="offline-home"/g)||[]).length,1);}
 }
 assert.equal(w.request(scope+'api/private'),undefined);assert.equal(w.request(scope+'child/'),undefined);assert.equal(w.request('https://evil.example/'),undefined);assert.equal(w.request(scope,{method:'POST'}),undefined);
 w.context.fetch=async()=>new Response('online',{status:200});assert.equal(await (await w.request(scope)).text(),'online');
});
