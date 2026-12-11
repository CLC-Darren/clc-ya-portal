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
  const resumeKey='clc-offline-resume:'+canonical.pathname;
  const controlled=()=>navigator.serviceWorker.controller?.scriptURL===worker.href;
  function resumeStamp(){try{return Number(sessionStorage.getItem(resumeKey))||0}catch(_){return 0}}
  function clearResume(){try{sessionStorage.removeItem(resumeKey)}catch(_){}}
  function rememberResume(stamp){try{sessionStorage.setItem(resumeKey,String(stamp));return true}catch(_){return false}}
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
    if(item&&navigator.onLine&&!controlled()){
      status.textContent='副本已寫入，但此頁尚未由離線程式接管。請按儲存進行接管驗證。';
      return;
    }
    if(controlled())clearResume();
    status.textContent=(navigator.onLine?'目前有網路連線（以實際下載結果為準）':'目前離線')+' · '+(item?'已儲存副本：'+new Date(item.updatedAt).toLocaleString('zh-TW'):'尚無有效離線副本');
  }
  async function ensureWorker(){
    const reg=await navigator.serviceWorker.register(worker.href,{scope:scope.href,updateViaCache:'none'});
    if(reg.scope!==scope.href)throw error('離線範圍不符。');
    const until=Date.now()+20000;
    while(Date.now()<until){
      const current=await navigator.serviceWorker.getRegistration(canonical.href);
      if(current&&current.scope!==scope.href){
        // The active parent may still match while this exact child registration starts.
        const matched=new URL(current.scope);
        const isAncestor=matched.origin===scope.origin&&scope.pathname.startsWith(matched.pathname)&&matched.pathname!==scope.pathname;
        if(!isAncestor)throw error('離線範圍衝突：'+matched.pathname+'；未清除任何資料。');
      }
      if(current?.scope===scope.href&&reg.active?.state==='activated'&&reg.active.scriptURL===worker.href)return;
      await new Promise(r=>setTimeout(r,100));
    }
    const stage=reg.installing?.state||reg.waiting?.state||reg.active?.state||'無作用中的離線程式';
    throw error('離線程式未啟用（'+stage+'）；尚未下載，未清除任何資料。');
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
      if(!controlled()){
        // An existing active worker may not control a tab loaded before it activated
        // or a bypassed navigation. Save first; perform one ordinary canonical
        // navigation, never unregister a worker or clear unrelated site data.
        if(!rememberResume(item.updatedAt))throw error('副本已寫入，但瀏覽器無法保存接管驗證狀態。');
        status.textContent='副本已寫入，正在重新進入頁面驗證離線接管…';
        location.replace(canonical.href);
        return;
      }
      clearResume();busy=false;await state();
    }catch(e){status.textContent=e.guide?e.message:'目前無法儲存離線副本（瀏覽器拒絕或下載失敗）。';}
    finally{busy=false;clear.disabled=false;save.disabled=!navigator.onLine||!supported()||!valid}
  };
  async function start(){
    const stamp=resumeStamp();
    if(stamp&&Date.now()-stamp>=0&&Date.now()-stamp<120000){
      clearResume();
      // Navigation happened once. Wait briefly for controllerchange; no reload loop.
      for(let i=0;i<20&&!controlled();i++)await new Promise(r=>setTimeout(r,100));
      if(!controlled()){
        status.textContent='副本已寫入，但重新進入後仍未接管。請確認瀏覽器沒有略過 Service Worker。';
        save.disabled=!navigator.onLine||!supported()||!valid;
        return;
      }
    }
    await state();
  }
  addEventListener('online',state);addEventListener('offline',state);start();
})();
