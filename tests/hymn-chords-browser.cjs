const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:920}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.route('https://test.invalid/**',route=>route.fulfill({contentType:'text/html',body:'<html><body><div id="workTabs"><button id="tabPrint" aria-selected="true">Print</button><button id="tabPpt" aria-selected="false">PPT</button></div><main class="hymn-main"><aside id="leftSidebar"></aside></main></body></html>'}));
  await page.goto('https://test.invalid/?mode=chords&song='+encodeURIComponent('愛中相遇')+'&songId='+'a'.repeat(24));
  const src='{title: 愛中相遇}\n{key: Bb}\n{start_of_grid: Verse}\n| Bb/Ab ~ F ~ . ~ . | Bb/Ab ~ . ~ . ~ . | Bb Eb | H7 | \n{end_of_grid}';
  await page.evaluate(src=>{window.isSuperuser=true;window.clcSiteRoleState='superuser';window.auth={currentUser:{uid:'test',email:'test@example.invalid'},onAuthStateChanged:fn=>fn()};window.db={collection:()=>({doc:()=>({get:async()=>({exists:true,data:()=>({source:src,fontPt:28,spacing:1.25,format:'A4'})})})})};},src);
  const root=path.join(__dirname,'..','js');
  await page.addStyleTag({path:path.join(root,'hymn-chords.css')});
  await page.addScriptTag({path:path.join(root,'hymn-original-folders.js')});
  await page.addScriptTag({path:path.join(root,'hymn-chords.js')});
  await page.waitForFunction(()=>document.querySelector('#hc-status')?.textContent.includes('已載入雲端'));
  await page.waitForTimeout(150);
  assert.equal(await page.locator('#hc-original-link').getAttribute('href'),'https://drive.google.com/drive/folders/1gNBHKrNQXjLNrxHbHhz0epZFkQnndzzJ');
  const fit=await page.locator('.hc-cell').evaluateAll(cells=>{const c=cells[0],a=c.querySelectorAll('.hc-beat'),first=a[0].querySelector('.hc-measure-label').getBoundingClientRect(),next=a[1].getBoundingClientRect();const long=cells[1].querySelector('.hc-measure-label').getBoundingClientRect(),bound=cells[1].querySelector('.hc-measure-content').getBoundingClientRect();return {first:first.right,next:next.left,long:long.right,bound:bound.right,shortFont:parseFloat(getComputedStyle(a[0].querySelector('.hc-measure-label')).fontSize),longFont:parseFloat(getComputedStyle(cells[1].querySelector('.hc-measure-label')).fontSize)};});
  assert.ok(fit.first<=fit.next+1,JSON.stringify(fit));assert.ok(fit.long<=fit.bound+1,JSON.stringify(fit));assert.ok(fit.shortFont<fit.longFont,JSON.stringify(fit));
  const first=page.locator('.hc-beat[data-hc-target]').first();await first.click();await page.keyboard.type('bb/ab');await page.keyboard.press('Enter');assert.match(await page.locator('#hc-source').inputValue(),/Bb\/Ab ~ F/);
  await first.click();await page.keyboard.type('bm');await page.keyboard.press('Enter');assert.match(await page.locator('#hc-source').inputValue(),/Bm ~ F/);
  await first.click();await page.keyboard.type('g');await page.keyboard.press('Escape');assert.match(await page.locator('#hc-source').inputValue(),/Bm ~ F/);
  await page.locator('.hc-cell').nth(2).locator('.hc-beat').first().click();await page.keyboard.type('c');await page.locator('dialog.hc-dialog[open]').waitFor();assert.equal(await page.locator('dialog input.hc-chord-field').first().inputValue(),'c');assert.equal(await page.locator('dialog input.hc-chord-field').nth(2).inputValue(),'Eb');await page.locator('dialog').getByRole('button',{name:'取消',exact:true}).click();
  await page.locator('#hc-check-mode').check();assert.ok(await page.locator('.hc-issue-syntax').count()>0);assert.ok(await page.locator('.hc-issue-timing').count()>0);await page.locator('#hc-debug-summary').click();assert.ok(await page.locator('dialog.hc-dialog[open]').innerText().then(t=>t.includes('紅色波浪線')));await page.locator('dialog').getByRole('button',{name:'取消',exact:true}).click();
  assert.deepEqual(errors,[]);console.log('Browser tests passed: original link, compact layout, typed edits, escape, legacy protection, diagnostics');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
