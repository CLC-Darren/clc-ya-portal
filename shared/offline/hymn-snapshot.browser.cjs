const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),origin='https://fixture.test',id='a'.repeat(24);
(async()=>{const browser=await chromium.launch();try{
 for(const base of ['/','/dx/ya/']){
  const ctx=await browser.newContext(),page=await ctx.newPage();const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('fixture page error',e.message)});let denied=false,reads=0;
  await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin||!u.pathname.startsWith(base))return r.abort();const rel=u.pathname.slice(base.length);
   if(rel==='api/hymn-search'){reads++;assert.equal(u.searchParams.get('id'),id);assert.equal(r.request().headers().authorization,undefined);return r.fulfill({status:denied?403:200,contentType:'application/json; charset=utf-8',body:JSON.stringify({found:true,id,title:'測試歌曲',lyrics:'First line\n<script>window.bad=true</script>',privateNote:'do not persist'})})}
   if(rel==='hymn-lyrics')return r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><html><head><meta charset="utf-8"></head><body><button id="hymnOfflineSave">儲存公開歌詞供離線閱讀</button><span id="hymnOfflineStatus"></span><script>let currentSong={};</script><script src="shared/offline/text-snapshots.v1.js"></script><script src="js/hymn-offline-adapter.v1.js"></script><script>CLCHymnOffline.select({id:"'+id+'"},currentSong)</script></body></html>'});
   if(rel==='offline/')return r.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(path.join(root,'offline/index.html'))});
   if(['shared/offline/text-snapshots.v1.js','js/hymn-offline-adapter.v1.js'].includes(rel))return r.fulfill({contentType:'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,rel))});return r.abort();
  });
  await page.goto(origin+base+'hymn-lyrics');assert.equal(reads,0);assert.equal(await page.evaluate(()=>typeof window.CLCHymnOffline),'object');assert.equal(await page.locator('#hymnOfflineSave').isEnabled(),true);
  denied=true;await page.click('#hymnOfflineSave');await page.waitForFunction(()=>document.getElementById('hymnOfflineStatus').textContent.includes('未儲存'),null,{timeout:18000}).catch(async e=>{console.error('denial diagnostic',JSON.stringify({reads,errors,status:await page.locator('#hymnOfflineStatus').innerText(),url:page.url()}));throw e});assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('clc-offline-text')).length),0);
  denied=false;await page.click('#hymnOfflineSave');await page.waitForURL('**/offline/');await page.getByText('測試歌曲',{exact:true}).click();assert(await page.getByText('First line',{exact:false}).isVisible());assert.equal(await page.evaluate(()=>window.bad),undefined);
  assert.equal(await page.evaluate(()=>Object.values(localStorage).some(x=>x.includes('do not persist'))),false);
  await page.reload();await page.getByText('測試歌曲',{exact:true}).click();await page.getByRole('button',{name:'移除此首'}).click();await page.getByText('尚未儲存任何詩歌').waitFor();assert.deepEqual(errors,[]);await ctx.close();console.log('PASS public hymn explicit save, credentialless denial, inert text and deletion '+base);
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
