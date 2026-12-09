/* Shared Offline Engine: explicitly saved public text documents, no auth data.
 * Storage is per browser origin AND exact station scope; never store private material.
 * UI adapters must only pass text verified through their existing public access path. */
(function(root){
  'use strict';
  const TTL=7*86400000, MAX=40, MAX_TEXT=20000, MAX_BYTES=800000;
  function createTextSnapshotStore(storage,scope,collection){
    const u=new URL(scope);
    if(!/^https?:$/.test(u.protocol)||u.search||u.hash||!u.pathname.endsWith('/')||!/^[a-z0-9-]{1,40}$/.test(collection))throw Error('Invalid snapshot scope');
    const key='clc-offline-text-v1:'+u.origin+u.pathname+':'+collection;
    const valid=(d,now)=>d&&typeof d.id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(d.id)&&typeof d.title==='string'&&d.title.trim()&&d.title.length<=200&&typeof d.text==='string'&&d.text.trim()&&d.text.length<=MAX_TEXT&&Number.isFinite(d.savedAt)&&d.savedAt>0&&d.savedAt<=now&&now-d.savedAt<=TTL;
    function read(now=Date.now()){
      const raw=storage.getItem(key);
      if(!raw)return [];
      let arr;try{arr=JSON.parse(raw)}catch(_){storage.removeItem(key);return []}
      if(!Array.isArray(arr)){storage.removeItem(key);return []}
      const seen=new Set();const clean=arr.filter(d=>valid(d,now)&&!seen.has(d.id)&&seen.add(d.id)).slice(0,MAX).map(({id,title,text,savedAt})=>({id,title,text,savedAt}));
      if(clean.length!==arr.length)storage.setItem(key,JSON.stringify(clean));
      return clean;
    }
    function save(doc,now=Date.now()){
      const item={id:doc?.id,title:doc?.title,text:doc?.text,savedAt:now};
      if(!valid(item,now))throw Error('Invalid public text snapshot');
      const all=read(now),next=[item,...all.filter(d=>d.id!==item.id)];
      if(next.length>MAX)throw Error('離線清單已滿，請先移除不需要的項目。');
      const raw=JSON.stringify(next);
      if(new TextEncoder().encode(raw).byteLength>MAX_BYTES)throw Error('離線清單容量已滿，請先移除不需要的項目。');
      storage.setItem(key,raw);return item;
    }
    function remove(id){storage.setItem(key,JSON.stringify(read().filter(d=>d.id!==id)))}
    function clear(){storage.removeItem(key)}
    return {key,read,save,remove,clear};
  }
  const api={createTextSnapshotStore,TTL,MAX};
  if(typeof module!=='undefined')module.exports=api;else root.CLCOfflineText=api;
})(typeof window!=='undefined'?window:globalThis);
