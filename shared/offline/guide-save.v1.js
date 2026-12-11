/* Shared offline guide controller: explicit save, no reload race, exact public URL. */
(function(){
  'use strict';
  const status=document.getElementById('status'),save=document.getElementById('save'),clear=document.getElementById('clear');
  const scope=new URL('../',location.href),canonical=new URL('offline/',scope),worker=new URL('sw.js',scope);
  const key='clc-offline-'+scope.pathname+'-5-integration';
  const allowed=new URL(location.href);
  // Only known non-semantic source tracking is removed; unknown query remains denied.
  const trackingOnly=[...allowed.searchParams].every(([k,v])=>k==='utm_source'&&v==='chatgpt.com');
  const valid=allowed.origin===canonical.origin&&allowed.pathname===canonical.pathname&&trackingOnly;
  if(valid&&allowed.search)try{history.replaceState(history.state,'',canonical.href+allowed.hash)}catch(_){}
  const engine=createOfflineReading([{path:'offline/',kind:'page',label:'離線閱讀'}],scope,key);
  let busy=false;
  const supported=()=>('serviceWorker' in navigator)&&('caches' in window);
  const error=message=>{const e=new Error(message);e.guide=true;return e;};
  async function state(){
    if(busy)return;
    save.disabled=!navigator.onLine||!supported()||!valid;
    if(!valid){status.textContent='此網址帶有未支援的參數，請使用本站離線入口。';return}
    if(!supported()){status.textContent='此瀏覽器目前不支援離線儲存。';return}
    const pages=await engine.availablePages();
    if(busy)return;
    const item=pages.find(x=>x.url===canonical.href);
    status.textContent=(navigator.onLine?'目前有網路連線（以實際下載結果為準）':'目前離線')+' · '+(item?'已儲存副本：'+new Date(item.updatedAt).toLocaleString('zh-TW'):'尚無有效離線副本');
  }
  async function ensureWorker(){
    const reg=await navigator.serviceWorker.register(worker.href,{scope:scope.href,updateViaCache:'none'});
    if(reg.scope!==scope.href)throw error('離線範圍不符。');
    const until=Date.now()+20000;
    while(Date.now()<until){
      if(reg.active?.state==='activated'&&navigator.serviceWorker.controller?.scriptURL===worker.href)return;
      await new Promise(r=>setTimeout(r,100));
    }
    throw error('離線程式尚未接管此頁；請正常重新整理後再試。');
  }
  async function bounded(promise,ms,message){
    let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(error(message)),ms)})])}finally{clearTimeout(timer)}
  }
  clear.onclick=async()=>{
    if(busy)return;busy=true;save.disabled=true;clear.disabled=true;
    try{if(await caches.has(key)){const c=await caches.open(key);for(const req of await c.keys()){const r=await c.match(req);if(r?.headers.get('x-clc-offline-public')==='1')await c.delete(req)}}busy=false;await state()}
    catch(_){status.textContent='未能清除離線副本。'}finally{busy=false;clear.disabled=false;save.disabled=!navigator.onLine||!supported()||!valid}
  };
  save.onclick=async()=>{
    if(busy||!valid||!supported()||!navigator.onLine)return;
    busy=true;save.disabled=true;clear.disabled=true;status.textContent='準備離線功能…';
    try{
      await bounded(ensureWorker(),25000,'離線程式啟動逾時。');
      status.textContent='正在下載及驗證離線副本…';
      const start=Date.now();
      // Reuse the same credentialless exact-URL cache policy as the worker.
      // This explicitly downloads the guide even when browser reload bypasses the worker.
      const response=await bounded(engine.handle(new Request(canonical.href,{credentials:'omit',redirect:'error',cache:'no-store'})),30000,'離線下載逾時。');
      if(!response||response.status!==200)throw error('公開頁面下載失敗'+(response?'（HTTP '+response.status+'）':'')+'。');
      if(response.headers.get('x-clc-offline-public')!=='1')throw error('伺服器未標記此頁允許公開離線。');
      const item=(await engine.availablePages()).find(x=>x.url===canonical.href&&x.updatedAt>=start);
      if(!item)throw error('瀏覽器未成功寫入離線副本，可能是儲存空間或瀏覽器設定限制。');
      busy=false;await state();
    }catch(e){status.textContent=e.guide?e.message:'目前無法儲存離線副本（瀏覽器拒絕或下載失敗）。';}
    finally{busy=false;clear.disabled=false;save.disabled=!navigator.onLine||!supported()||!valid}
  };
  addEventListener('online',state);addEventListener('offline',state);state();
})();
