// CLC YA 全站設定：畫面用 LF 共用後台（shared/admin/admin.v1.js），這裡只寫設定與資料讀寫。
// Superuser（header.js 的 ADMIN_WHITELIST）與 Admin 可以改；Viewer 唯讀。
// notifyReview：接收每日 09:00 審核摘要 Email（Viewer 不能開）。
(function () {
  'use strict';
  const SUPERUSERS = (window.ADMIN_WHITELIST || []).map(x => String(x).trim().toLowerCase());
  const db = window.db, now = () => firebase.firestore.FieldValue.serverTimestamp();
  const users = () => db.collection('admin_users'), names = () => db.collection('admin_user_names');
  const ui = LFAdmin.mount(document.getElementById('clcAdmin'), {
    brand: 'DX', title: '全站設定', backHref: 'index.html', underHeader: true, themeToggle: false,
    categories: [{
      id: 'users', icon: '👤', title: '權限管理', type: 'users',
      desc: '新增 YA 授權管理員。新增者需使用相同 Google Email 登入；這裡不會建立密碼或寄送邀請信。',
      superusers: SUPERUSERS,
      roles: [
        { value: 'admin', label: '管理員（可編輯）', short: 'Admin' },
        { value: 'viewer', label: '檢視者（唯讀）', short: 'Viewer' }
      ],
      extraSwitches: [{ key: 'notifyReview', label: '接收每日 09:00 審核摘要', hint: '有待審核資料時寄 Email', showIf: r => r !== 'viewer' }],
      async load() {
        const [u, n] = await Promise.all([users().get(), names().get().catch(() => null)]);
        const nm = new Map(n ? n.docs.map(d => [d.id, d.data().name]) : []);
        const byEmail = new Map(u.docs.map(d => [d.id.trim().toLowerCase(), d.data() || {}]));
        const list = [...byEmail].map(([email, d]) => Object.assign({ email }, d, { name: nm.get(email) || '', role: d.role === 'viewer' ? 'viewer' : 'admin', notifyReview: d.notifyReview === true }));
        SUPERUSERS.forEach(e => { if (!byEmail.has(e)) list.push({ email: e, name: nm.get(e) || '', notifyReview: false }); });
        return list;
      },
      async add(d) {
        const ref = users().doc(d.email);
        if ((await ref.get()).exists) throw new Error('這個帳號已在名單中');
        const data = { role: d.role, active: d.active, notifyReview: d.role === 'admin' && !!d.notifyReview, updatedAt: now() };
        const batch = db.batch();
        batch.set(ref, data);
        if (d.name) batch.set(names().doc(d.email), { name: d.name });
        await batch.commit();
      },
      async update(email, p) {
        if ('name' in p) await names().doc(email).set({ name: p.name });
        const rest = Object.assign({}, p); delete rest.name;
        const sup = SUPERUSERS.includes(email);
        if (sup) { // Superuser 只能改「接收審核 Email」
          if ('notifyReview' in rest) await users().doc(email).set({ role: 'admin', active: true, notifyReview: rest.notifyReview, updatedAt: now() }, { merge: true });
          return;
        }
        if (rest.role && rest.role !== 'admin') rest.notifyReview = false;
        if (Object.keys(rest).length) await users().doc(email).update(Object.assign(rest, { updatedAt: now() }));
      },
      async remove(email) { const b = db.batch(); b.delete(users().doc(email)); b.delete(names().doc(email)); await b.commit(); },
      forceLogout: email => users().doc(email).update({ forceLogoutAt: now(), updatedAt: now() })
    }]
  });

  if (!window.auth) return ui.setAccess(false, '登入服務尚未載入，請重新整理。');
  window.auth.onAuthStateChanged(async u => {
    const role = u ? await window.clcGetAdminRole(u) : null;
    if (role === 'admin' || role === 'viewer') return ui.setAccess(true, '', { readOnly: role !== 'admin' });
    ui.setAccess(false, '請先從右上角使用已授權的 Google 管理員帳號登入。');
  });
})();
