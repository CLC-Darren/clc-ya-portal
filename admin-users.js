// CLC YA 全站設定：畫面用 LF 共用後台（shared/admin/admin.v1.js），這裡只寫設定與資料讀寫。
// Superuser（header.js 的 ADMIN_WHITELIST）與 Admin 可以改；Viewer 唯讀。
// notifyReview：接收每日 09:00 審核摘要、有人申請加入時的 Email（Viewer 不能開）。
// 會員（member）：用小組邀請連結申請、在「待審核」核准（DX shared/auth/join-requests.v1.js）；小組來自 system_config/groups_registry（沒有時用 header.js 的 CLC_OFFICIAL_GROUPS）。
(function () {
  'use strict';
  const SUPERUSERS = (window.ADMIN_WHITELIST || []).map(x => String(x).trim().toLowerCase());
  const db = window.db, now = () => firebase.firestore.FieldValue.serverTimestamp();
  const users = () => db.collection('admin_users'), names = () => db.collection('admin_user_names');
  let me = { email: '', role: '', active: false }, groups = [], gotGroups = null;
  // 小組全名「CA101.璟佑牧區-稏倫小組」→ id＝全名、名稱＝稏倫小組、牧區＝璟佑牧區
  const toGroup = f => ({ id: f, name: f.split('-').pop(), districtId: (String(f).split('.')[1] || '').split('-')[0] });
  function loadGroups() {
    if (!gotGroups) gotGroups = db.collection('system_config').doc('groups_registry').get().then(s => {
      const list = s.exists && Array.isArray(s.data().list) ? s.data().list.map(g => g && g.fullName).filter(Boolean) : [];
      groups = (list.length ? list : window.CLC_OFFICIAL_GROUPS || []).map(toGroup);
    }).catch(() => { groups = (window.CLC_OFFICIAL_GROUPS || []).map(toGroup); });
    return gotGroups;
  }
  const join = CLCJoin.categories({
    db, groups: () => groups, me: () => me, roles: ['member', 'admin'], storeGroupName: true,
    districts: () => [...new Set(groups.map(g => g.districtId).filter(Boolean))].map(d => ({ id: d, name: d })),
    scope: () => ({}), ready: loadGroups
  });
  const ui = LFAdmin.mount(document.getElementById('clcAdmin'), {
    brand: 'DX', title: '全站設定', backHref: 'index.html', underHeader: true, themeToggle: false,
    categories: [{
      id: 'users', icon: '👤', title: '權限管理', type: 'users',
      desc: '新增 YA 授權管理員。新增者需使用相同 Google Email 登入；這裡不會建立密碼或寄送邀請信。',
      superusers: SUPERUSERS,
      roles: [
        { value: 'admin', label: '管理員（可編輯）', short: 'Admin' },
        { value: 'member', label: '會員（可看需要登入的內容）', short: '會員' },
        { value: 'viewer', label: '檢視者（唯讀）', short: 'Viewer' }
      ],
      extraSwitches: [{ key: 'notifyReview', label: '接收每日 09:00 審核摘要', hint: '有待審核資料時寄 Email', showIf: r => r === 'admin' || r === 'superuser' }],
      async load() {
        const [u, n] = await Promise.all([users().get(), names().get().catch(() => null)]);
        const nm = new Map(n ? n.docs.map(d => [d.id, d.data().name]) : []);
        const byEmail = new Map(u.docs.map(d => [d.id.trim().toLowerCase(), d.data() || {}]));
        const list = [...byEmail].map(([email, d]) => Object.assign({ email }, d, { name: nm.get(email) || '', role: ['admin', 'member', 'viewer'].includes(d.role) ? d.role : 'admin', notifyReview: d.notifyReview === true }));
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
    }].concat(join.list)
  });

  if (!window.auth) return ui.setAccess(false, '登入服務尚未載入，請重新整理。');
  window.auth.onAuthStateChanged(async u => {
    const role = u ? await window.clcGetAdminRole(u) : null;
    me = { email: u ? u.email.toLowerCase() : '', role, active: true };
    if (role === 'admin' || role === 'viewer') { ui.setAccess(true, '', { readOnly: role !== 'admin' }); if (role === 'admin') join.attach(ui); return; }
    ui.setAccess(false, '請先從右上角使用已授權的 Google 管理員帳號登入。');
  });
})();
