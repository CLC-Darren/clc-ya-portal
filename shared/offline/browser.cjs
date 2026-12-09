const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const root=path.resolve(__dirname,'../..');
const mime={'.js':'application/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.json':'application/json'};
let denied=false,cut=false;
const server=http.createServer(async(req,res)=>{
 try{
 const u=new URL(req.url,'http://localhost'),rel=u.pathname.replace(/^\/dx\/sr\//,'/').slice(1);
 if(rel==='offline/'&&cut){req.socket.destroy();return}
 if(rel==='offline/'&&denied){res.writeHead(403,{'cache-control':'no-store'});res.end('Forbidden');return}
 const file=path.resolve(root,rel.endsWith('/')?rel+'index.html':rel);
 if(!file.startsWith(root+path.sep)){res.writeHead(404);res.end();return}
 const body=await fs.readFile(file);
 const headers={'content-type':mime[path.extname(file)]||'application/octet-stream','cache-control':'no-cache'};
 if(rel==='offline/'){headers['x-clc-offline-public']='1';headers['cache-control']='public, max-age=0'}
 res.writeHead(200,headers);res.end(body);
 }catch(e){res.writeHead(404);res.end()}
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
 browser=await chromium.launch({headless:true});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const base of ['/','/dx/sr/']){
  const context=await browser.newContext();const page=await context.newPage();page.setDefaultTimeout(15000);
  const url=origin+base+'offline/';
  await page.goto(url);await page.getByRole('button',{name:'儲存／更新此頁'}).click();
  await page.waitForFunction(()=>document.getElementById('status')?.textContent.includes('已儲存副本'));
  cut=true;await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('status').filter({hasText:'離線閱讀・上次更新'}).waitFor();
  assert.match(await page.locator('h1').innerText(),/離線閱讀/);
  const miss=await page.goto(url+'?not-approved=1');assert.equal(miss.status(),503);assert.match(await page.locator('main').innerText(),/可離線閱讀/);
  cut=false;await context.setOffline(false);denied=true;
  const forbidden=await page.goto(url);assert.equal(forbidden.status(),403);
  denied=false;cut=true;await context.setOffline(true);
  const revoked=await page.reload();assert.equal(revoked.status(),503);
  await context.close();cut=false;console.log('PASS browser scope '+base+': offline reload, unlisted miss, 403 purge');
 }
 }finally{if(browser)await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
