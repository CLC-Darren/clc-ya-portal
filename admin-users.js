// CLC YA 權限管理：保留既有兩位初始管理員，動態名單與收信設定存放於 Firestore。
// 不把「無權限讀取」誤認為「管理員名單為空」。
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const baseAdmins = (window.ADMIN_WHITELIST || []).map(x => String(x).trim().toLowerCase());
  let busy = false;
  let canEdit = false; // 只有 admin 可編輯；viewer 為唯讀
  let reviewLinkOpened = false;

  // 寄信改由 Firestore queue + Google Apps Script 處理。
  // 不直接從瀏覽器呼叫 GAS Web App，避免跨域、權限及公開寄信端點問題。
  async function queueTestEmail(recipient, statusElement) {
    const signedIn = window.auth && window.auth.currentUser;
    if (!signedIn || !canEdit) throw new Error('唯讀權限無法寄送測試信。');
    const requestedBy = String(signedIn.email || '').trim(); // 與 Firebase Auth token 原值一致以通過 Rules 驗證
    const ref = await window.db.collection('mail_jobs').add({
      type: 'test',
      recipientEmail: String(recipient).trim().toLowerCase(),
      requestedBy,
      status: 'pending',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    statusElement.textContent = `測試信已排入佇列（${recipient}）；Apps Script 通常在約 5 分鐘內處理。`;
    // 管理員留在本頁時，自動顯示寄送結果。離開頁面不影響佇列執行。
    let unsubscribe;
    let completed = false;
    unsubscribe = ref.onSnapshot(snapshot => {
      if (!snapshot.exists || completed) return;
      const data = snapshot.data() || {};
      if (data.status === 'sent' || data.status === 'failed' || data.status === 'rejected') {
        completed = true;
        statusElement.textContent = data.status === 'sent'
          ? `測試信已由 Google Apps Script 寄給 ${recipient}（請查收信件）。`
          : `測試信未成功寄出（${recipient}）：${data.error || '請查看 Apps Script 執行紀錄。'}`;
        if (unsubscribe) unsubscribe();
      }
    }, err => {
      statusElement.textContent = `佇列已提交，但無法讀取寄信結果：${err.message}`;
      if (unsubscribe) unsubscribe();
    });
    return ref.id;
  }

  async function maybeOpenReviewLink() {
    const month = new URLSearchParams(window.location.search).get('reviewMonth');
    if (reviewLinkOpened || !month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return;
    if (!await allowed() || typeof window.openGroupRegistrationStatusModal !== 'function') return;
    reviewLinkOpened = true;
    try {
      await window.openGroupRegistrationStatusModal(month);
      if (typeof window.filterStatusDisplay === 'function') window.filterStatusDisplay('pending');
    } catch (e) {
      reviewLinkOpened = false;
      console.warn('無法直接開啟審核列表：', e);
    }
  }

  function baseRows(records, loaded) {
    const rows = [];
    const used = new Set();
    // 原本兩位管理員永遠顯示：不依賴 Firestore 查詢成功才呈現。
    baseAdmins.forEach(email => {
      const data = records && records.get(email);
      rows.push({email, bootstrap:true, active:true, role:'superuser',
        notifyReview: data ? data.notifyReview === true : false,
        exists: !!data, known:loaded});
      used.add(email);
    });
    if (records) {
      [...records.values()].sort((a,b)=>a.email.localeCompare(b.email)).forEach(data => {
        if (used.has(data.email)) return;
        rows.push({...data,bootstrap:false,exists:true,known:true});
      });
    }
    return rows;
  }

  async function createWithName(ref, data) {
    const name = $('newName').value.trim();
    if (!name) return ref.set(data);
    const batch = window.db.batch();
    batch.set(ref, data);
    batch.set(window.db.collection('admin_user_names').doc(ref.id), { name });
    await batch.commit();
  }

  async function deleteWithName(ref) {
    if (!accountNames) return ref.delete();
    const batch = window.db.batch();
    batch.delete(ref);
    batch.delete(window.db.collection('admin_user_names').doc(ref.id));
    await batch.commit();
  }

  let accountNames = null;
  async function loadAccountNames() {
    try {
      const snap = await window.db.collection('admin_user_names').get();
      accountNames = new Map(snap.docs.map(doc => [doc.id, doc.data().name]));
    } catch (err) {
      accountNames = null;
      console.warn('無法讀取姓名備註', err);
    }
  }

  function nameMarkup(email, editable) {
    if (!accountNames) return '';
    const name = accountNames.get(email) || '';
    return `<div class="text-sm break-words">姓名：${esc(name || '未填寫')}
      ${editable ? `<button type="button" class="rounded-md border px-2 py-1 text-xs" data-edit-name="${esc(email)}">編輯姓名</button>` : ''}</div>`;
  }

  function showRows(records, loaded) {
    const rows = baseRows(records, loaded);
    const editable = loaded && canEdit;
    $('usersCount').textContent = `${rows.length} 位管理員`;
    $('usersList').innerHTML = rows.map(u => {
      const active = u.bootstrap || u.active === true;
      const notice = !u.known ? '無法讀取' : (u.role === 'viewer' ? '檢視者・不寄信' : !active ? '帳號停用・不寄信' : (u.notifyReview ? '接收 Email' : '不接收 Email'));
      return `<div class="rounded-xl border border-slate-700 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div class="min-w-0">
          <div class="font-semibold break-all">${esc(u.email)}</div>
          ${nameMarkup(u.email, editable)}
          <div class="text-xs text-slate-400 mt-1">${u.bootstrap ? '🔒 Superuser · 永久保留（不可刪除、不可降權）' : ((u.role==='viewer'?'檢視者（唯讀）':'管理員')+(active?' · 已啟用':' · 已停用'))}</div>
        </div>
        <div class="flex flex-wrap items-center gap-2 sm:justify-end">
          <label class="flex items-center gap-1.5 text-xs ${editable && u.role!=='viewer'?'':'opacity-60'}">
            <input type="checkbox" data-notify="${esc(u.email)}" ${u.known && u.notifyReview && u.role!=='viewer'?'checked':''} ${editable && u.role!=='viewer'?'':'disabled'} aria-label="${esc(u.email)} 接收每日 09:00 審核摘要">接收審核 Email
          </label>
          <span class="text-[11px] ${u.known?(u.notifyReview?'text-emerald-400':'text-slate-400'):'text-amber-400'}">${notice}</span>
          <button type="button" class="rounded-md px-2.5 py-1.5 border border-teal-700 text-xs text-teal-300 hover:bg-teal-500/10 disabled:opacity-40" data-test-recipient="${esc(u.email)}" ${editable && active && u.role!=='viewer'?'':'disabled'} title="寄送測試信給 ${esc(u.email)}">✉️ 測試寄信</button>
          ${u.bootstrap?'':`<button type="button" class="rounded-md px-2.5 py-1.5 border border-slate-600 text-xs text-teal-300" data-role="${esc(u.email)}" ${editable?'':'disabled'}>${u.role==='viewer'?'改為管理員':'改為檢視者'}</button><button type="button" class="rounded-md px-2.5 py-1.5 border border-slate-600 text-xs ${active?'text-rose-400':'text-emerald-400'}" data-toggle="${esc(u.email)}" ${editable?'':'disabled'}>${active?'停用':'啟用'}</button><button type="button" class="rounded-md px-2.5 py-1.5 border border-rose-700/70 text-xs text-rose-400 hover:bg-rose-500/10" data-delete="${esc(u.email)}" ${editable?'':'disabled'} title="永久移除 ${esc(u.email)} 的管理員權限">刪除</button>`}
        </div>
      </div>`;
    }).join('');
    if (!loaded) return;
    $('usersList').querySelectorAll('[data-notify]').forEach(el=>el.addEventListener('change',async()=>{
      if(busy)return;
      const email=el.dataset.notify;
      const row=rows.find(r=>r.email===email);
      if(!row)return;
      busy=true;el.disabled=true;
      $('usersListStatus').textContent='正在儲存 Email 通知設定…';
      try {
        const ref=window.db.collection('admin_users').doc(email);
        if(row.exists && row.bootstrap) {
          // 初始管理員權限不可停用；兼容先前可能儲存過 active:false 的舊文件。
          await ref.set({role:'admin',active:true,notifyReview:el.checked,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});
        } else if(row.exists) {
          // 只變更寄信設定；不能因勾選收信而不小心啟用已停用的管理員。
          await ref.update({notifyReview:el.checked,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
        } else {
          // 初始管理員原本可能只有固定白名單，第一次勾選時建立寄信偏好文件。
          await ref.set({role:'admin',active:true,notifyReview:el.checked,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
        }
        await render();
        $('usersListStatus').textContent='Email 通知設定已儲存。';
      }catch(e){
        $('usersListStatus').textContent='設定儲存失敗：'+e.message;
        alert('Email 通知設定儲存失敗：'+e.message+'\n請先更新 Firestore Security Rules。');
        await render();
      }finally{busy=false;}
    }));
    // 單獨測試寄信：後端會再次確認收件者仍是有效管理員，不能寄給任意信箱。
    $('usersList').querySelectorAll('[data-test-recipient]').forEach(el=>el.addEventListener('click',async()=>{
      if(busy)return;
      const email=el.dataset.testRecipient;
      const row=rows.find(r=>r.email===email);
      if(!row || (!row.bootstrap && row.active!==true))return;
      busy=true;el.disabled=true;
      $('usersListStatus').textContent=`正在寄送測試信給 ${email}…`;
      try {
        await queueTestEmail(email, $('usersListStatus'));
      }catch(e){
        $('usersListStatus').textContent=`測試信排入失敗（${email}）：${e.message||String(e)}。請確認 mail_jobs Firestore Rules。`;
      }finally{busy=false;el.disabled=false;}
    }));
    // 僅允許刪除新增的管理員；初始兩位不顯示刪除按鈕，Rules 也禁止刪除。
    $('usersList').querySelectorAll('[data-delete]').forEach(el=>el.addEventListener('click',async()=>{
      if(busy)return;
      const email=el.dataset.delete;
      const row=rows.find(r=>r.email===email);
      if(!row || row.bootstrap)return;
      if(!confirm(`確定永久刪除管理員「${email}」？\n\n將移除其後台權限與審核 Email 設定；日後如需恢復，必須重新新增。`))return;
      busy=true;el.disabled=true;
      $('usersListStatus').textContent=`正在刪除 ${email}…`;
      try {
        await deleteWithName(window.db.collection('admin_users').doc(email));
        await render();
        $('usersListStatus').textContent=`已刪除 ${email} 的管理員設定。`;
      }catch(e){
        alert('刪除失敗：'+e.message);
        await render();
      }finally{busy=false;}
    }));
    // 變更權限等級（管理員 <-> 檢視者）；檢視者一律不接收審核信（信中連結具核准權限）。
    $('usersList').querySelectorAll('[data-role]').forEach(el=>el.addEventListener('click',async()=>{
      if(busy||!canEdit)return;
      const row=rows.find(r=>r.email===el.dataset.role);
      if(!row||row.bootstrap)return;
      const next=row.role==='viewer'?'admin':'viewer';
      if(!confirm(`確定將「${row.email}」改為${next==='viewer'?'檢視者（唯讀）':'管理員（可編輯）'}？`))return;
      busy=true;el.disabled=true;
      try{
        const data={role:next,updatedAt:firebase.firestore.FieldValue.serverTimestamp()};
        if(next==='viewer') data.notifyReview=false;
        await window.db.collection('admin_users').doc(row.email).update(data);
        await render();
        $('usersListStatus').textContent='權限等級已更新，對方需重新整理以同步畫面。';
      }catch(e){alert('權限等級更新失敗：'+e.message);await render();}
      finally{busy=false;}
    }));
    $('usersList').querySelectorAll('[data-toggle]').forEach(el=>el.addEventListener('click',async()=>{
      if(busy)return;
      const row=rows.find(r=>r.email===el.dataset.toggle);
      if(!row || row.bootstrap || !confirm(`確定要${row.active?'停用':'啟用'}「${row.email}」？`)) return;
      busy=true;el.disabled=true;
      try {
        await window.db.collection('admin_users').doc(row.email).update({active:!row.active,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
        await render();
        $('usersListStatus').textContent='管理員權限已更新，對方需重新整理以同步畫面。';
      }catch(e){alert('權限更新失敗：'+e.message);await render();}
      finally{busy=false;}
    }));
  }

  async function allowed() {
    return !!(window.auth && window.auth.currentUser && await window.clcIsAuthorizedAdmin(window.auth.currentUser));
  }

  async function render() {
    const roleNow = (window.auth && window.auth.currentUser) ? await window.clcGetAdminRole(window.auth.currentUser) : null;
    canEdit = roleNow === 'admin';
    if(!roleNow) {
      $('access').classList.remove('hidden');
      $('access').textContent='請先從右上角使用已授權的 Google 管理員帳號登入。';
      $('mainPanel').classList.add('hidden');
      return;
    }
    $('access').classList.add('hidden');
    $('mainPanel').classList.remove('hidden');
    $('addForm').classList.toggle('hidden', !canEdit);
    $('viewerNote').classList.toggle('hidden', canEdit);
    // 即使 Firestore 權限尚未開放，也要先顯示原本的管理員。
    showRows(null,false);
    $('usersListStatus').textContent='正在讀取 Firestore 管理員及收信設定…';
    try {
      const snap=await window.db.collection('admin_users').get();
      await loadAccountNames();
      const records=new Map(snap.docs.map(d=> {
        const email=d.id.trim().toLowerCase();
        const data = d.data() || {};
        return [email,{...data,email,active:data.active !== false}];
      }));
      showRows(records,true);
      $('usersListStatus').textContent='勾選或取消勾選後會立即儲存；新管理員使用相同 Google Email 登入。';
      await maybeOpenReviewLink();
    }catch(e){
      showRows(null,false);
      $('usersListStatus').innerHTML='<span class="text-amber-400 font-semibold">Firestore 權限尚未設定：</span>原本兩位管理員仍可登入，但無法讀取其他管理員或儲存通知設定。請合併並發布更新包中的 Firestore Rules。錯誤：'+esc(e.message);
    }
  }

  document.addEventListener('DOMContentLoaded',()=>{
    $('usersList').addEventListener('click', async event => {
      const button = event.target.closest('[data-edit-name]');
      if (!button || !accountNames || !canEdit || busy) return;
      const email = button.dataset.editName;
      const name = prompt('姓名', accountNames.get(email) || '');
      if (name === null) return;
      const value = name.trim();
      if (value.length > 100) { alert('姓名最多 100 個字元。'); return; }
      button.disabled = true;
      try {
        await window.db.collection('admin_user_names').doc(email).set({ name: value });
        await render();
      } catch (err) {
        alert('姓名儲存失敗：' + err.message);
        button.disabled = false;
      }
    });
    $('addForm').addEventListener('submit',async event=>{
      event.preventDefault();
      if(busy || !canEdit)return;
      const input=$('newEmail');
      const email=input.value.trim().toLowerCase();
      if(!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email)){alert('請輸入有效的 Google 帳號 Email。');return;}
      if(baseAdmins.includes(email)){alert('這個帳號已是初始管理員，請在下方直接設定是否接收 Email。');return;}
      busy=true;
      try {
        const ref=window.db.collection('admin_users').doc(email);
        const old=await ref.get();
        if(old.exists){alert('管理員已存在，請在下方名單啟用或調整寄信設定。');return;}
        const newRole=$('newRole').value==='viewer'?'viewer':'admin';
        await createWithName(ref, {role:newRole,active:true,notifyReview:newRole==='admin'&&$('newNotify').checked,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
        input.value='';
        $('newName').value='';
        await render();
        alert('管理員已新增：'+email+'\n對方可使用此 Google 帳號登入。請確認 Firestore 規則也允許動態管理員編輯現有資料。');
      }catch(e){alert('新增失敗：'+e.message+'\n請先更新 Firestore Security Rules。');await render();}
      finally{busy=false;}
    });
    $('newRole').addEventListener('change',()=>{const v=$('newRole').value==='viewer';$('newNotify').disabled=v;if(v)$('newNotify').checked=false;});
    window.addEventListener('clc-admin-changed',render);
    render();
  });
})();
