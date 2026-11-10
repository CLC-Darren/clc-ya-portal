import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../_worker.js', import.meta.url), 'utf8');
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const site = 'https://clc-ya-portal.pages.dev';
const assets = 'https://clc-assets.pages.dev';
const uuid = '6d34c9b3-81b4-4ae2-a2aa-27f87f098751';
const sha = 'a'.repeat(40);
const json = (data,status=200) => new Response(JSON.stringify(data), {status,headers:{'content-type':'application/json'}});
const createMp4 = (size = 128) => { const bytes=Buffer.alloc(size, 42); bytes.writeUInt32BE(24,0); bytes.write('ftyp',4); bytes.write('isom',8); return bytes; };
const mp4 = createMp4();
const token = (email='active@example.com', values={}) => [
  {alg:'RS256',typ:'JWT'},
  {email,email_verified:true,aud:'clc-ya-portal',iss:'https://securetoken.google.com/clc-ya-portal',exp:Math.floor(Date.now()/1000)+3600,...values}
].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).concat('signature').join('.');
const headers = (extra={}) => ({origin:site,authorization:'Bearer '+token(),...extra});
let checks = 0;
async function check(name, run) { await test(name, async()=>{ await run(); checks++; }); }

function mock(mode={}) {
  const calls=[];
  const commits=[];
  const local=[];
  const env={
    GITHUB_ASSETS_TOKEN:'new-assets-only-secret',
    HOME_VIDEO_ASSETS_ORIGIN:assets,
    ASSETS:{fetch:async request=>{local.push(request);return new Response('old-main-asset',{headers:{'x-source':'main-fallback'}});}},
    ...mode.env
  };
  globalThis.fetch=async (url, options={})=>{
    const address=String(url);
    calls.push({url:address,options});
    if(address.startsWith('https://firestore.googleapis.com/')) {
      if(mode.firestoreStatus) return new Response('',{status:mode.firestoreStatus});
      const role=mode.role ?? 'admin';
      const fields={role:{stringValue:role}};
      if(mode.active !== 'missing') fields.active={booleanValue:mode.active ?? true};
      return json({fields});
    }
    if(address.startsWith('https://api.github.com/')) {
      assert.match(address,/^https:\/\/api\.github\.com\/repos\/CLC-Darren\/clc-assets\/contents\/videos\/[a-f0-9-]{36}\.mp4$/);
      assert.equal(options.method,'PUT');
      assert.equal(options.headers.authorization,'Bearer new-assets-only-secret');
      assert.equal(options.redirect,'error');
      const body=await new Response(options.body).text();
      const data=JSON.parse(body);
      assert.equal(data.branch,'main');
      assert.equal(data.sha,undefined);
      assert.deepEqual(Buffer.from(data.content,'base64'),mode.expectedMp4 ?? mp4);
      if(mode.githubStatus) return json({message:'mock failed'},mode.githubStatus);
      commits.push({url:address,data});
      return new Response(JSON.stringify({commit:{sha:mode.commitSha ?? sha}}),{status:201,headers:{'content-type':'application/json'}});
    }
    assert.ok(address.startsWith(assets+'/videos/'),'must only use configured fixed asset path');
    assert.equal(options.headers.authorization,undefined);
    assert.equal(options.redirect,'manual');
    if(mode.assetError) throw new Error('network offline');
    if(mode.assetStatus === 302) return new Response(null,{status:302,headers:{location:'https://evil.test/steal'}});
    if(mode.assetStatus === 404) return new Response('missing',{status:404});
    if(mode.assetHtml) return new Response('<html>SPA fallback</html>',{headers:{'content-type':mode.fakeMime?'video/mp4':'text/html','content-length':'25'}});
    const resultHeaders={'content-type':'video/mp4','content-length':String(mp4.length),'accept-ranges':'bytes',etag:'"legacy-version"','cache-control':'public, max-age=120'};
    if(options.headers.range) {
      const parsed=/^bytes=(\d+)-(\d+)$/.exec(options.headers.range);
      assert.ok(parsed);
      const start=Number(parsed[1]),end=Number(parsed[2]);
      resultHeaders['content-range']=mode.badRange ?? `bytes ${start}-${end}/${mp4.length}`;
      resultHeaders['content-length']=String(end-start+1);
      return new Response(options.method==='HEAD'?null:mp4.subarray(start,end+1),{status:206,headers:resultHeaders});
    }
    return new Response(options.method==='HEAD'?null:mp4,{headers:resultHeaders});
  };
  return {env,calls,commits,local};
}
async function config(env={}, method='GET') {
  const state=mock({env});
  const result=await worker.fetch(new Request(site+'/api/home-video-config',{method}),state.env);
  return {state,result,data:await result.json()};
}
async function upload(mode={}, input={}) {
  const state=mock(mode);
  const body=input.body ?? mp4.toString('base64');
  const size=input.size ?? mp4.length;
  const chunk=input.chunk ?? 19;
  let at=0;
  const encoded=new TextEncoder().encode(body);
  const stream=new ReadableStream({pull(controller){if(at===encoded.length){controller.close();return;}controller.enqueue(encoded.subarray(at,at+chunk));at=Math.min(encoded.length,at+chunk);}});
  const request=new Request(site+'/api/home-video-upload'+(input.search ?? ''),{
    method:input.method ?? 'POST',
    headers:headers({'content-type':'text/plain','x-home-video-size':String(size),...(input.headers??{})}),
    body:(input.method ?? 'POST')==='POST'?stream:undefined,
    duplex:'half'
  });
  const result=await worker.fetch(request,state.env);
  return {state,result,data:await result.json()};
}
async function status(mode={}, input={}) {
  const state=mock(mode);
  const request=new Request(site+'/api/home-video-status'+(input.search ?? '?version='+uuid+'&commit='+sha),{headers:input.headers ?? headers(),method:input.method ?? 'GET'});
  const result=await worker.fetch(request,state.env);
  return {state,result,data:await result.json()};
}
async function bridge(mode={}, input={}) {
  const state=mock(mode);
  const request=new Request(site+'/home-background.mp4?v=old-version&ignored=1',{headers:input.headers ?? {},method:input.method ?? 'GET'});
  const result=await worker.fetch(request,state.env);
  return {state,result,bytes:Buffer.from(await result.arrayBuffer())};
}

await check('public config is read-only and never returns credentials',async()=>{
  const {data,state}=await config();
  assert.deepEqual(data,{ok:true,assetsOrigin:assets,uploadConfigured:true});
  assert.equal(state.calls.length,0);
  assert.equal((await config({},'POST')).result.status,405);
});
await check('only new secret enables upload',async()=>{
  const {data}=await config({GITHUB_ASSETS_TOKEN:'',GITHUB_VIDEO_TOKEN:'old-main-secret'});
  assert.equal(data.uploadConfigured,false);
  const {result,state}=await upload({env:{GITHUB_ASSETS_TOKEN:'',GITHUB_VIDEO_TOKEN:'old-main-secret'}});
  assert.equal(result.status,503);assert.equal(state.commits.length,0);
});
await check('strict Pages origin whitelist rejects URL bypasses',async()=>{
  for(const origin of ['', 'http://clc-assets.pages.dev', assets+'/', assets+':443',assets+'/path',assets+'?x=1',assets+'#x','https://preview.clc-assets.pages.dev','https://u:p@clc-assets.pages.dev','https://clc-assets.pages.dev.evil.test',' '+assets,'https://-bad.pages.dev']) {
    const {data}=await config({HOME_VIDEO_ASSETS_ORIGIN:origin});assert.equal(data.assetsOrigin,'',origin);assert.equal(data.uploadConfigured,false,origin);
  }
});
await check('upload commits unique fixed assets repo paths without overwrite SHA',async()=>{
  const one=await upload(),two=await upload();
  assert.equal(one.result.status,200);assert.equal(two.result.status,200);
  assert.equal(one.data.ok,true);assert.equal(one.data.deploying,true);assert.equal(one.data.commitSha,sha);
  assert.match(one.data.storagePath,/^videos\/[a-f0-9-]{36}\.mp4$/);
  assert.equal(one.data.videoUrl,assets+'/'+one.data.storagePath);
  assert.notEqual(one.data.storagePath,two.data.storagePath);
  assert.equal(one.state.commits.length,1);assert.equal(one.state.local.length,0);
});
await check('cross-site or anonymous upload rejected before GitHub',async()=>{
  for(const extra of [{origin:'https://evil.test'},{authorization:''},{origin:''}]) {
    const {result,state}=await upload({}, {headers:extra});assert.equal(result.status,403);assert.equal(state.commits.length,0);
  }
});
await check('Viewer, inactive and missing-active dynamic admins denied',async()=>{
  for(const mode of [{role:'viewer'},{active:false},{active:'missing'}]) {
    const {result,state}=await upload(mode);assert.equal(result.status,403);assert.equal(state.commits.length,0);
  }
});
await check('verified Firebase claims and Firestore acceptance are required',async()=>{
  for(const [claims,remote] of [[{email_verified:false},{}],[{aud:'wrong'},{}],[{exp:1},{}],[{}, {firestoreStatus:403}]]) {
    const {result,state}=await upload(remote,{headers:{authorization:'Bearer '+token('active@example.com',claims)}});assert.equal(result.status,403);assert.equal(state.commits.length,0);
  }
});
await check('bootstrap admin still requires Firestore to validate its ID token',async()=>{
  const result=await upload({firestoreStatus:404},{headers:{authorization:'Bearer '+token('darren710404@gmail.com')}});assert.equal(result.result.status,200);
  assert.equal((await upload({firestoreStatus:403},{headers:{authorization:'Bearer '+token('darren710404@gmail.com')}})).result.status,403);
});
await check('caller cannot select repo, path or branch',async()=>{
  const {result,state}=await upload({}, {search:'?repo=clc-ya-portal&path=home-background.mp4'});assert.equal(result.status,400);assert.equal(state.commits.length,0);
});
await check('bad MIME, body length, declared size and maximum are rejected',async()=>{
  assert.equal((await upload({}, {headers:{'content-type':'application/json'}})).result.status,415);
  assert.equal((await upload({}, {headers:{'content-length':'1'}})).result.status,400);
  assert.equal((await upload({}, {headers:{'x-home-video-size':'NaN'}})).result.status,400);
  assert.equal((await upload({}, {size:10*1024*1024+1})).result.status,413);
  assert.equal((await upload({}, {size:1})).result.status,413);
});
await check('exactly 10 MiB is accepted through chunked validation',async()=>{
  const large=createMp4(10*1024*1024);
  const {result,state}=await upload({expectedMp4:large}, {body:large.toString('base64'),size:large.length,chunk:65536});
  assert.equal(result.status,200);assert.equal(state.commits.length,1);
});
await check('full streamed Base64 validates characters beyond the MP4 prefix',async()=>{
  const good=mp4.toString('base64');
  for(const bad of [good.slice(0,40)+'"'+good.slice(41),good.slice(0,40)+'\n'+good.slice(41),good.slice(0,40)+'_'+good.slice(41),good.slice(0,40)+'='+good.slice(41),good.slice(0,-1),good+'A']) {
    const {result,state}=await upload({}, {body:bad,chunk:7});assert.equal(result.status,400);assert.equal(state.commits.length,0);
  }
});
await check('padding count and pad bits must match declared decoded size',async()=>{
  const wrongSize=createMp4(127).toString('base64');
  assert.equal((await upload({}, {body:wrongSize,size:128,chunk:1})).result.status,400);
  const good=mp4.toString('base64');
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const at=good.length-2;
  const bad=good.slice(0,at)+alphabet[alphabet.indexOf(good[at])+1]+good.slice(at+1);
  assert.equal((await upload({}, {body:bad,chunk:1})).result.status,400);
  const odd=createMp4(127);
  assert.equal((await upload({expectedMp4:odd},{body:odd.toString('base64'),size:127,chunk:1})).result.status,200);
});
await check('MP4 file signature is required',async()=>{
  const bad=Buffer.from(mp4);bad.write('html',4);
  const {result,state}=await upload({}, {body:bad.toString('base64')});assert.equal(result.status,400);assert.equal(state.commits.length,0);
});
await check('GitHub failure cannot touch main repo or existing homepage media',async()=>{
  const {result,state}=await upload({githubStatus:403});assert.equal(result.status,502);assert.equal(state.commits.length,0);assert.equal(state.local.length,0);
  assert.ok(state.calls.every(call=>!call.url.includes('/repos/CLC-Darren/clc-ya-portal/')));
});
await check('upload response requires a concrete commit SHA',async()=>{
  assert.equal((await upload({commitSha:'not-a-sha'})).result.status,502);
});
await check('readiness validates range, MIME, size and MP4 signature',async()=>{
  const {result,data,state}=await status();assert.equal(result.status,200);assert.equal(data.ready,true);assert.equal(data.videoUrl,assets+'/videos/'+uuid+'.mp4');assert.equal(data.storagePath,'videos/'+uuid+'.mp4');
  const remote=state.calls.at(-1);assert.equal(remote.options.headers.range,'bytes=0-23');assert.equal(remote.options.headers.authorization,undefined);
  for(const mode of [{assetStatus:404},{assetHtml:true},{assetHtml:true,fakeMime:true},{badRange:'bytes 4-27/128'},{assetStatus:302},{assetError:true}]) {
    const {result,data}=await status(mode);assert.equal(result.status,200);assert.equal(data.ready,false);assert.equal(data.videoUrl,assets+'/videos/'+uuid+'.mp4');
  }
});
await check('status allows same-origin GET fetch without an Origin header',async()=>{
  assert.equal((await status({}, {headers:{authorization:'Bearer '+token(),'sec-fetch-site':'same-origin'}})).data.ready,true);
  assert.equal((await status({}, {headers:{authorization:'Bearer '+token(),referer:site+'/index.html'}})).data.ready,true);
  assert.equal((await status({}, {headers:{authorization:'Bearer '+token(),'sec-fetch-site':'cross-site'}})).result.status,403);
});
await check('status rejects bad versions, commits, arbitrary URLs and wrong methods',async()=>{
  for(const search of ['?version=../../evil','?version='+uuid+'&commit=x','?version='+uuid+'&url=https://evil.test','?version='+uuid+'&version='+uuid,'?version='+uuid+'&commit=']) {
    const {result,state}=await status({}, {search});assert.equal(result.status,400);assert.equal(state.calls.filter(call=>call.url.startsWith(assets)).length,0);
  }
  assert.equal((await status({}, {method:'POST'})).result.status,405);
  assert.equal((await status({role:'viewer'})).result.status,403);
  assert.equal((await status({env:{HOME_VIDEO_ASSETS_ORIGIN:'https://evil.test'}})).result.status,503);
});
await check('legacy bridge streams the fixed external file and ignores query',async()=>{
  const {result,bytes,state}=await bridge({}, {headers:{authorization:'Bearer must-not-leak',cookie:'session=must-not-leak'}});
  assert.equal(result.status,200);assert.deepEqual(bytes,mp4);assert.equal(result.headers.get('etag'),'"legacy-version"');assert.equal(state.local.length,0);
  assert.equal(result.headers.get('x-home-video-source'),'assets');
  assert.equal(state.calls[0].url,assets+'/videos/home-background.mp4');assert.equal(state.calls[0].options.headers.authorization,undefined);assert.equal(state.calls[0].options.headers.cookie,undefined);
});
await check('legacy bridge preserves HEAD and Range / If-Range',async()=>{
  const head=await bridge({}, {method:'HEAD'});assert.equal(head.bytes.length,0);assert.equal(head.result.headers.get('content-length'),String(mp4.length));assert.equal(head.state.calls.at(-1).options.method,'HEAD');
  const ranged=await bridge({}, {headers:{Range:'bytes=4-9','If-Range':'"legacy-version"'}});assert.equal(ranged.result.status,206);assert.deepEqual(ranged.bytes,mp4.subarray(4,10));assert.equal(ranged.result.headers.get('content-range'),'bytes 4-9/128');assert.equal(ranged.state.calls.at(-1).options.headers['if-range'],'"legacy-version"');
});
await check('legacy bridge falls back on missing config, 404, redirect, non-video or fetch error',async()=>{
  for(const mode of [{env:{HOME_VIDEO_ASSETS_ORIGIN:''}},{assetStatus:404},{assetStatus:302},{assetHtml:true},{assetHtml:true,fakeMime:true},{assetError:true}]) {
    const {result,state}=await bridge(mode);assert.equal(result.headers.get('x-source'),'main-fallback');assert.equal(state.local.length,1);
    assert.equal(result.headers.get('x-home-video-source'),null);
  }
});
await check('unrelated static files and lyrics blocking are unchanged',async()=>{
  const state=mock();
  const blocked=await worker.fetch(new Request(site+'/lyrics-db/catalog.json'),state.env);assert.equal(blocked.status,404);
  const plain=await worker.fetch(new Request(site+'/signup.html'),state.env);assert.equal(plain.headers.get('x-source'),'main-fallback');assert.equal(state.calls.length,0);
});
console.log(`RESULT ${checks} mocked Worker scenarios passed; no remote writes performed`);
