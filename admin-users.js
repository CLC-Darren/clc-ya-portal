// 權限管理僅保存 admin_users 設定；後端 Firestore Rules 必須限制寫入。
(function () {
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function allowed() {return !!(window.auth.currentUser && await window.clcIsAuthorizedAdmin(window.auth.currentUser));}
  async function render() {
    if (!await allowed()) { $('access').textContent='請先從右上角登入已授權的管理員帳號。';$('mainPanel').classList.add('hidden');return; }
    $('access').classList.add('hidden');$('mainPanel').classList.remove('hidden');
    try {
      const snap=await window.db.collection('admin_users').get();
      const rows=snap.docs.map(d=>({email:d.id,...d.data()}));
      const defaults=window.ADMIN_WHITELIST.filter(e=>!rows.some(r=>r.email===e)).map(email=>({email,role:'admin',active:true,notifyReview:false,bootstrap:true}));
      $('usersList').innerHTML=[...defaults,...rows].map(u=>`<div class="border border-slate-700 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2"><div><div class="font-semibold break-all">${esc(u.email)}</div><div class="text-xs text-slate-400">${u.active?'管理員':'已停用'}${u.bootstrap?' · 初始管理員':''}</div></div><div class="flex items-center gap-2"><label class="text-xs"><input type="checkbox" data-notify="${esc(u.email)}" ${u.notifyReview?'checked':''}> 每日寄信</label>${u.bootstrap?'':`<button class="text-rose-400 text-xs" data-toggle="${esc(u.email)}">${u.active?'停用':'啟用'}</button>`}</div></div>`).join('')||'<p>尚無管理員紀錄。</p>';
      $('usersList').querySelectorAll('[data-notify]').forEach(el=>el.addEventListener('change',async()=>{try {await window.db.collection('admin_users').doc(el.dataset.notify).set({role:'admin',active:true,notifyReview:el.checked,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});await render();}catch(e){alert('設定儲存失敗：'+e.message);await render();}}));
      $('usersList').querySelectorAll('[data-toggle]').forEach(el=>el.addEventListener('click',async()=>{const u=rows.find(r=>r.email===el.dataset.toggle);if(!u||!confirm(`確定${u.active?'停用':'啟用'} ${u.email}？`))return;try{await window.db.collection('admin_users').doc(u.email).update({active:!u.active,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});await render();}catch(e){alert('更新失敗：'+e.message);}}));
    }catch(e){$('usersList').textContent='讀取失敗，請確認 Firestore 安全規則：'+e.message;}
  }
  document.addEventListener('DOMContentLoaded',()=>{
    $('addForm').addEventListener('submit',async e=>{e.preventDefault();if(!await allowed())return;const email=$('newEmail').value.trim().toLowerCase();if(!email)return;try{await window.db.collection('admin_users').doc(email).set({role:'admin',active:true,notifyReview:$('newNotify').checked,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});$('newEmail').value='';await render();}catch(err){alert('新增失敗：'+err.message);}});
    $('sendTestEmailBtn').addEventListener('click',async()=>{
      const btn=$('sendTestEmailBtn'),status=$('testEmailStatus');
      if(!await allowed()){status.textContent='請先登入管理員。';return;}
      btn.disabled=true;
      status.textContent='正在寄送測試信…';
      try {
        const fn=firebase.app().functions('asia-east1').httpsCallable('sendTestReviewEmail');
        const result=await fn({});
        status.textContent=`已送出測試信至 ${result.data.recipient}，請檢查收件匣及垃圾郵件匣。`;
      }catch(e){status.textContent='寄送失敗：'+(e.message||String(e))+'（請確認後端已部署且寄信設定完成）';}
      finally{btn.disabled=false;}
    });
    window.addEventListener('clc-admin-changed',render);render();
  });
})();
