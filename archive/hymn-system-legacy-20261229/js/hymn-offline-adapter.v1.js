/* Only an explicitly selected public catalog item may be saved, not edited song data. */
(function(){
 'use strict';
 const button=document.getElementById('hymnOfflineSave');
 const status=document.getElementById('hymnOfflineStatus');
 const scope=new URL('./',location.href);
 let selected=null;
 function refresh(){button.disabled=!selected||selected.song!==currentSong||!navigator.onLine}
 window.CLCHymnOffline={
   select(item,song){selected=/^[a-f0-9]{24}$/.test(item?.id||'')?{id:item.id,song}:null;refresh();},
   reset(){selected=null;refresh();}
 };
 button.addEventListener('click',async()=>{
   const item=selected;if(!item||item.song!==currentSong)return;
   button.disabled=true;status.textContent='確認公開版本…';
   try{
     const url=new URL('api/hymn-search',scope);url.searchParams.set('source','1');url.searchParams.set('id',item.id);
     const r=await fetch(url,{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),headers:{Accept:'application/json'}});
     if(!r.ok||!(r.headers.get('content-type')||'').includes('application/json'))throw Error('無法確認公開資料');
     const d=await r.json();
     if(d.found!==true||d.lyricsMissing||typeof d.title!=='string'||typeof d.lyrics!=='string'||!d.lyrics.trim())throw Error('此歌曲沒有可離線閱讀的公開版本');
     if(selected!==item||item.song!==currentSong)throw Error('歌曲已切換，請重新選擇');
     const store=CLCOfflineText.createTextSnapshotStore(localStorage,scope.href,'hymns');
     store.save({id:item.id,title:d.title,text:d.lyrics});
     status.textContent='已儲存公開歌詞，正在開啟離線閱讀。';
     location.href=new URL('offline/',scope).href;
   }catch(e){status.textContent='未儲存：'+(e.message||'請重新連線再試');refresh()}
 });
 window.addEventListener('online',refresh);window.addEventListener('offline',refresh);
 refresh();
})();
