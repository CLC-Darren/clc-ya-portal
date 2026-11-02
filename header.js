/**
 * CLC YA Portal - 共用 Header 元件 (header.js)
 * 統一管理全站頂部導航、登入驗證、深淺主題、管理員下拉選單與登記時間全域設定
 */

// 兩個原始帳號為永久受保護的 Superuser；後台不得新增、移除或變更其權限。
// Firestore Rules 也必須使用相同名單，前端設定本身不構成安全防護。
window.CLC_SUPERUSERS = Object.freeze([
  "darren710404@gmail.com",
  "darren.lin@twclc.org"
]);
// 保留舊變數名稱供可能存在的其他頁面相容使用（不是完整動態管理員清單）。
window.ADMIN_WHITELIST = window.CLC_SUPERUSERS;

window.firebaseConfig = {
  apiKey: "AIzaSyDAEOzDZQ4afNc4dWl2XuF9a-1x9Z1LeUA",
  authDomain: "clc-ya-portal.firebaseapp.com",
  projectId: "clc-ya-portal",
  storageBucket: "clc-ya-portal.firebasestorage.app",
  messagingSenderId: "503602694661",
  appId: "1:503602694661:web:3cc621cd62a21c50556a6c",
  measurementId: "G-GVLHE1PT24"
};

// 初始化 Firebase (保證只初始化一次)
if (!firebase.apps.length) {
  firebase.initializeApp(window.firebaseConfig);
}
window.auth = firebase.auth();
window.db = firebase.firestore();
window.auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);

window.isAdmin = false;
window.currentAdminEmail = "";
window.currentAdminRole = "";
window.isSuperuser = false;
window.configStartDay = 20;

// 取得當前頁面類型
function getCurrentPageType() {
  const path = window.location.pathname.toLowerCase();
  if (path.includes('admin-venues')) return 'admin-venues';
  if (path.includes('venue')) return 'venue';
  if (path.includes('signup')) return 'signup';
  return 'index';
}

// 建立並注入 Header HTML
function renderHeaderComponent() {
  const headerContainer = document.getElementById('clc-header') || document.querySelector('header');
  if (!headerContainer) return;

  // 固化頂部 Header 的專屬固定樣式，徹底避免不同頁面 html font-size 造成的放大縮小
  if (!document.getElementById('clc-header-fixed-style')) {
    const style = document.createElement('style');
    style.id = 'clc-header-fixed-style';
    style.textContent = `
      #clc-header { box-sizing: border-box !important; border-bottom-width: 1px !important; }
      #clc-header > div { max-width: 1024px !important; height: 46px !important; min-height: 46px !important; padding-left: 14px !important; padding-right: 14px !important; box-sizing: border-box !important; display: flex !important; align-items: center !important; justify-content: space-between !important; }
      #clc-header > div > a { display: flex !important; align-items: center !important; text-decoration: none !important; }
      #clc-header > div > a > div { font-size: 13.5px !important; height: 34px !important; line-height: 34px !important; box-sizing: border-box !important; padding: 0 12px !important; border-radius: 9px !important; letter-spacing: 0.05em !important; font-weight: 800 !important; }
      #clc-header > div > div { gap: 6px !important; display: flex !important; align-items: center !important; }
      #clc-header > div > div > * + * { margin-left: 0 !important; }
      #clc-header #adminLoginBtn,
      #clc-header button[aria-label="切換深淺模式"],
      #clc-header a[title="小組聚會登記"],
      #clc-header a[title="查看場地總表"] { width: 34px !important; height: 34px !important; min-width: 34px !important; border-radius: 9px !important; font-size: 15px !important; padding: 0 !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; }
      #clc-header #installAppBtn { height: 34px !important; box-sizing: border-box !important; font-size: 12px !important; padding: 0 10px !important; border-radius: 9px !important; }
      #clc-header #adminActiveDot { width: 7px !important; height: 7px !important; top: 6px !important; right: 6px !important; }
      @media (min-width: 640px) {
        #clc-header > div { padding-left: 20px !important; padding-right: 20px !important; height: 48px !important; min-height: 48px !important; }
        #clc-header > div > a > div { height: 36px !important; line-height: 36px !important; font-size: 14px !important; padding: 0 14px !important; border-radius: 10px !important; }
        #clc-header #adminLoginBtn,
        #clc-header button[aria-label="切換深淺模式"],
        #clc-header a[title="小組聚會登記"],
        #clc-header a[title="查看場地總表"] { width: 36px !important; height: 36px !important; min-width: 36px !important; border-radius: 10px !important; font-size: 16px !important; }
        #clc-header #installAppBtn { height: 36px !important; font-size: 13px !important; padding: 0 12px !important; border-radius: 10px !important; }
      }
`;
    document.head.appendChild(style);
  }

  const page = getCurrentPageType();

  // 導航動作按鈕 (依照頁面適應)
  let pageActionButtons = '';
  if (page === 'index') {
    pageActionButtons = `
      <button id="installAppBtn" onclick="window.triggerPwaInstall && window.triggerPwaInstall()" class="inline-flex items-center px-3.5 py-2 rounded-xl bg-slate-200/70 hover:bg-slate-300/70 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 border border-slate-300/60 dark:border-white/10 text-xs sm:text-sm font-semibold transition active:scale-95">
        <span class="mr-1">📲</span><span class="whitespace-nowrap">安裝</span>
      </button>
    `;
  } else if (page === 'venue') {
    pageActionButtons = `
      <a href="signup.html" title="小組聚會登記" class="w-10 h-10 rounded-xl bg-[#007E8A] hover:bg-[#006C77] text-white flex items-center justify-center text-sm shadow-sm transition active:scale-95">
        ✏️
      </a>
    `;
  } else if (page === 'signup') {
    pageActionButtons = `
      <a href="venue.html" title="查看場地總表" class="w-10 h-10 rounded-xl bg-slate-200/70 hover:bg-slate-300/70 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 border border-slate-300/60 dark:border-white/10 flex items-center justify-center text-sm transition active:scale-95">
        🔍
      </a>
    `;
  } else if (page === 'admin-venues') {
    pageActionButtons = `
      <a href="venue.html" title="查看場地總表" class="w-10 h-10 rounded-xl bg-slate-200/70 hover:bg-slate-300/70 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 border border-slate-300/60 dark:border-white/10 flex items-center justify-center text-sm transition active:scale-95">
        🔍
      </a>
      <a href="signup.html" title="小組聚會登記" class="w-10 h-10 rounded-xl bg-[#007E8A] hover:bg-[#006C77] text-white flex items-center justify-center text-sm shadow-sm transition active:scale-95">
        ✏️
      </a>
    `;
  }

  headerContainer.className = "border-b border-slate-200 dark:border-white/10 backdrop-blur-xl bg-white/70 dark:bg-[#090A0F]/70 sticky top-0 z-40";
  headerContainer.innerHTML = `
    <div class="max-w-5xl mx-auto px-4 sm:px-6 flex items-center justify-between">
      
      <!-- Logo 區塊 -->
      <a href="index.html" class="flex items-center group">
        <div class="px-3.5 py-1.5 rounded-xl bg-[#007E8A] flex items-center justify-center font-extrabold text-white text-sm sm:text-base tracking-wider shadow-sm">
          CLC YA
        </div>
      </a>

      <!-- 右側動作群 -->
      <div class="flex items-center space-x-2 relative">
        
        <!-- 管理員按鈕 (含登入後皇冠下拉選單) -->
        <div class="relative">
          <button id="adminLoginBtn" onclick="toggleAdminDropdown()" title="管理員登入 / 狀態" class="w-10 h-10 rounded-xl bg-slate-200/70 hover:bg-slate-300/70 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 border border-slate-300/60 dark:border-white/10 flex items-center justify-center text-sm transition relative active:scale-95">
            <span id="adminBtnIcon">🔐</span>
            <span id="adminActiveDot" class="hidden absolute top-2 right-2 w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
          </button>
          
                    <!-- ★ 管理員下拉選單：對齊指定順序與名稱 ★ -->
          <div id="adminDropdown" class="hidden absolute right-0 mt-2 w-56 bg-white dark:bg-[#161924] rounded-xl shadow-2xl border border-slate-200 dark:border-brand-border py-2 z-50 text-left">
            <div class="px-4 py-2 text-xs font-bold text-slate-400 border-b border-slate-100 dark:border-white/5 truncate" id="adminEmailDisplay">
              管理員已登入
            </div>
            
            <!-- 1. 查看場地 -->
            <a href="venue.html" class="block px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition">
              🔍 查看場地
            </a>

            <!-- 2. 休會設定 -->
            <button onclick="triggerHolidaySettings()" class="w-full text-left px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition flex items-center justify-between">
              <span>📅 休會設定</span>
            </button>

            <!-- 3. 異動審核 -->
            <button onclick="openGroupRegistrationStatusModal()" class="w-full text-left px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition flex items-center justify-between">
              <span>📋 異動審核</span>
              <span id="pendingBadgeSmall" class="ml-1 px-1.5 py-0.2 rounded-full bg-rose-500 text-white font-bold text-[11px] hidden">0</span>
            </button>

            <!-- 4. 預設維護 -->
            <a href="admin-venues.html" class="block px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition">
              ⚙️ 預設維護
            </a>

            <!-- 管理員名單：動態新增一般 Admin，原始兩位 Superuser 永久保留 -->
            <button onclick="openAdminManager()" class="w-full text-left px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition">
              👥 管理員管理
            </button>

            <div class="border-t border-slate-100 dark:border-white/5 my-1.5"></div>

            <!-- 5. 登出管理員 -->
            <button onclick="handleAdminLogout()" class="w-full text-left px-4 py-2.5 text-sm sm:text-[15px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 font-bold transition">
              🚪 登出管理員
            </button>
          </div>
        </div>

        <!-- 頁面專屬按鈕 -->
        ${pageActionButtons}

        <!-- 深淺模式切換 -->
        <button onclick="toggleTheme()" aria-label="切換深淺模式" class="w-10 h-10 rounded-xl bg-slate-200/70 hover:bg-slate-300/70 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 border border-slate-300/60 dark:border-white/10 flex items-center justify-center text-sm transition">
          <span class="dark:hidden">🌙</span>
          <span class="hidden dark:inline">☀️</span>
        </button>

      </div>

    </div>
  `;

  // 注入全域時間設定 Modal
  if (!document.getElementById('globalSettingsModal')) {
    const modalDiv = document.createElement('div');
    modalDiv.id = 'globalSettingsModal';
    modalDiv.className = "fixed inset-0 bg-black/75 backdrop-blur-sm z-50 hidden flex items-center justify-center p-4";
    modalDiv.innerHTML = `
      <div class="bg-white dark:bg-brand-surface border border-slate-200 dark:border-brand-border rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl">
        <div class="flex items-center justify-between border-b border-slate-200 dark:border-brand-border pb-3">
          <h3 class="text-base font-extrabold text-slate-900 dark:text-white flex items-center">
            <span>🕒 登記開放時間設定</span>
          </h3>
          <button onclick="closeGlobalSettings()" class="text-slate-400 hover:text-white text-lg font-bold">✕</button>
        </div>
        <p class="text-xs text-slate-500 dark:text-brand-muted leading-relaxed">
          設定每個月允許同工登入填表的時間區間（預設為每月 20 號至當月底）。
        </p>
        <div class="flex items-center space-x-3 text-sm font-bold text-slate-800 dark:text-white">
          <span>每月</span>
          <input type="number" id="startDayInput" min="1" max="31" class="w-16 bg-slate-50 dark:bg-[#161924] border border-slate-300 dark:border-brand-border rounded-lg px-2 py-1.5 text-center focus:outline-none font-bold">
          <span>號，至月底開放。</span>
        </div>
        <div class="flex justify-end space-x-2 pt-2 border-t border-slate-200 dark:border-brand-border">
          <button onclick="closeGlobalSettings()" class="px-4 py-2 rounded-xl border border-slate-300 dark:border-brand-border text-xs text-slate-600 dark:text-slate-300 font-bold">取消</button>
          <button onclick="saveGlobalSettings()" class="px-5 py-2 rounded-xl bg-[#007E8A] hover:bg-[#006C77] text-white text-xs font-extrabold shadow active:scale-95">儲存設定</button>
        </div>
      </div>
    `;
    document.body.appendChild(modalDiv);
  }

  // 為避免已被移除的管理員透過 localStorage 保留權限，改由 Firebase 驗證後再設定身分。
  localStorage.removeItem('clc_ya_admin_email');
}

function applyAdminState(active, email, role = "") {
  window.isAdmin = Boolean(active);
  window.currentAdminEmail = active ? email : "";
  window.currentAdminRole = active ? role : "";
  window.isSuperuser = active && role === 'superuser';
  const icon = document.getElementById('adminBtnIcon');
  const dot = document.getElementById('adminActiveDot');
  const emailDisp = document.getElementById('adminEmailDisplay');

  if (icon && dot) {
    if (active) {
      icon.innerText = '👑';
      dot.classList.remove('hidden');
      if (emailDisp) emailDisp.innerText = `${email} · ${role === 'superuser' ? 'Superuser' : 'Admin'}`;
    } else {
      icon.innerText = '🔐';
      dot.classList.add('hidden');
      const dropdown = document.getElementById('adminDropdown');
      if (dropdown) dropdown.classList.add('hidden');
    }
  }
  // 只使用經 Firebase 驗證過的管理員資料，不以本機快取授權。
  localStorage.removeItem('clc_ya_admin_email');
  window.dispatchEvent(new CustomEvent('clc-admin-changed', {
    detail: { isAdmin: Boolean(active), email: active ? email : '', role: active ? role : '' }
  }));
}

function clcVerifiedEmail(user) {
  return user && user.emailVerified && user.email ? user.email.trim().toLowerCase() : '';
}

async function clcGetAdminRole(user) {
  const email = clcVerifiedEmail(user);
  if (!email) return '';
  if (window.CLC_SUPERUSERS.includes(email)) return 'superuser';
  const doc = await window.db.collection('admin_users').doc(email).get();
  return doc.exists && doc.data().role === 'admin' && doc.data().email === email ? 'admin' : '';
}

// 透過即時訂閱在管理員被移除時撤銷前端權限；實際資料讀寫由 Firestore Rules 強制控管。
let clcAdminUnsubscribe = null;
window.auth.onAuthStateChanged(user => {
  if (clcAdminUnsubscribe) { clcAdminUnsubscribe(); clcAdminUnsubscribe = null; }
  const email = clcVerifiedEmail(user);
  if (!email) { applyAdminState(false, ''); return; }
  if (window.CLC_SUPERUSERS.includes(email)) {
    applyAdminState(true, email, 'superuser');
    return;
  }
  clcAdminUnsubscribe = window.db.collection('admin_users').doc(email).onSnapshot(
    doc => {
      if (window.auth.currentUser?.uid !== user.uid) return;
      const allowed = doc.exists && doc.data().role === 'admin' && doc.data().email === email;
      applyAdminState(allowed, allowed ? email : '', allowed ? 'admin' : '');
    },
    err => {
      console.error('檢查管理員權限失敗:', err);
      if (window.auth.currentUser?.uid === user.uid) applyAdminState(false, '');
    }
  );
});

function toggleAdminDropdown() {
  if (window.isAdmin) {
    const dropdown = document.getElementById('adminDropdown');
    if (dropdown) dropdown.classList.toggle('hidden');
  } else {
    triggerAdminLogin();
  }
}

async function triggerAdminLogin() {
  const provider = new firebase.auth.GoogleAuthProvider();
  try {
    const result = await window.auth.signInWithPopup(provider);
    const email = clcVerifiedEmail(result.user);
    const role = await clcGetAdminRole(result.user);
    if (window.auth.currentUser?.uid !== result.user.uid) return;
    if (role) {
      applyAdminState(true, email, role);
      alert(`歡迎回來，${role === 'superuser' ? '超級管理員' : '管理員'} ${result.user.displayName || email}！`);
    } else {
      await window.auth.signOut();
      applyAdminState(false, '');
      alert(`帳號【${email || '未驗證的 Email'}】非授權管理員！請先由現有管理員在「管理員管理」新增。`);
    }
  } catch (error) {
    console.error('登入錯誤:', error);
    alert('管理員登入失敗，請確認 Google 帳號與 Firebase 權限設定。');
  }
}

async function handleAdminLogout() {
  if (confirm("確定要登出管理員身分嗎？")) {
    await window.auth.signOut();
    applyAdminState(false, "");
    const page = getCurrentPageType();
    if (page === 'admin-venues') {
      window.location.href = "venue.html";
    }
  }
}

// ── 管理員管理：不改動既有小組／場地資料結構 ──
function clcEscapeAdminText(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function clcEnsureAdminManagerModal() {
  let modal = document.getElementById('clcAdminManagerModal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'clcAdminManagerModal';
  modal.className = 'fixed inset-0 hidden z-[100] bg-black/75 backdrop-blur-sm p-3 sm:p-6 flex items-center justify-center';
  modal.innerHTML = `
    <div role="dialog" aria-modal="true" aria-label="管理員管理" class="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#161924] border border-slate-200 dark:border-white/10 shadow-2xl p-4 sm:p-6 space-y-4">
      <div class="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
        <div><h2 class="font-extrabold text-lg text-slate-900 dark:text-white">👥 管理員管理</h2>
          <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-1">原始兩個 Superuser 永久保留，僅可新增／移除一般 Admin。</p></div>
        <button type="button" onclick="closeAdminManager()" aria-label="關閉" class="text-xl font-bold text-slate-500 px-2">✕</button>
      </div>
      <form id="clcAddAdminForm" onsubmit="event.preventDefault(); addClcAdmin();" class="space-y-2">
        <label for="clcNewAdminEmail" class="block font-bold text-sm text-slate-700 dark:text-slate-200">新增管理員 Google Email</label>
        <div class="flex gap-2">
          <input id="clcNewAdminEmail" type="email" required autocomplete="off" placeholder="name@example.com" class="min-w-0 flex-1 rounded-lg px-3 py-2 text-sm bg-slate-50 dark:bg-[#11131B] text-slate-900 dark:text-white border border-slate-300 dark:border-white/20" />
          <button id="clcAddAdminBtn" type="submit" class="shrink-0 px-4 py-2 text-sm font-bold text-white bg-[#007E8A] rounded-lg">新增</button>
        </div>
      </form>
      <div id="clcAdminManagerMessage" role="status" class="text-xs text-slate-500 dark:text-slate-400" aria-live="polite"></div>
      <div id="clcAdminManagerList" class="space-y-2"></div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', ev => { if (ev.target === modal) closeAdminManager(); });
  return modal;
}

function closeAdminManager() {
  const modal = document.getElementById('clcAdminManagerModal');
  if (modal) modal.classList.add('hidden');
}

async function openAdminManager() {
  if (!window.isAdmin || !window.auth.currentUser || clcVerifiedEmail(window.auth.currentUser) !== window.currentAdminEmail) {
    alert('請先使用管理員帳號登入。'); return;
  }
  const dropdown = document.getElementById('adminDropdown');
  if (dropdown) dropdown.classList.add('hidden');
  clcEnsureAdminManagerModal().classList.remove('hidden');
  await loadClcAdminManager();
}

async function loadClcAdminManager() {
  const container = document.getElementById('clcAdminManagerList');
  const msg = document.getElementById('clcAdminManagerMessage');
  if (!container || !window.isAdmin) return;
  container.innerHTML = '<p class="text-sm text-slate-500">載入管理員名單中…</p>';
  if (msg) msg.textContent = '';
  try {
    const snapshot = await window.db.collection('admin_users').get();
    if (!window.isAdmin) return;
    const users = new Map();
    window.CLC_SUPERUSERS.forEach(email => users.set(email, { email, role: 'superuser' }));
    snapshot.forEach(doc => {
      const entry = doc.data();
      const email = doc.id.toLowerCase();
      if (!users.has(email) && entry.email === email && entry.role === 'admin') {
        users.set(email, { email, role: 'admin' });
      }
    });
    container.innerHTML = Array.from(users.values()).map(user => {
      const protectedUser = user.role === 'superuser';
      const isSelf = user.email === window.currentAdminEmail;
      return `<div class="flex items-center justify-between gap-3 border border-slate-200 dark:border-white/10 rounded-xl p-3">
        <div class="min-w-0"><div class="text-xs sm:text-sm font-bold text-slate-900 dark:text-white break-all">${clcEscapeAdminText(user.email)}</div>
          <div class="text-[11px] mt-1 ${protectedUser ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}">${protectedUser ? '🔒 Superuser · 不可刪除、不可更動權限' : 'Admin · 完整後台管理權限'}</div>
        </div>${protectedUser || isSelf
          ? '<span class="shrink-0 text-xs text-slate-400">' + (protectedUser ? '永久保留' : '目前登入') + '</span>'
          : `<button type="button" data-remove-clc-admin="${clcEscapeAdminText(user.email)}" class="shrink-0 rounded-lg px-2 py-1.5 text-xs font-bold text-rose-600 bg-rose-500/10">移除</button>`
        }</div>`;
    }).join('');
    container.querySelectorAll('[data-remove-clc-admin]').forEach(btn => {
      btn.addEventListener('click', () => removeClcAdmin(btn.getAttribute('data-remove-clc-admin')));
    });
  } catch (err) {
    console.error('載入管理員名單失敗:', err);
    container.innerHTML = '<p class="text-rose-500 text-sm">管理員名單讀取失敗。請先完成 Firestore Rules 更新，並確認目前帳號具有管理員權限。</p>';
  }
}

async function addClcAdmin() {
  const input = document.getElementById('clcNewAdminEmail');
  const btn = document.getElementById('clcAddAdminBtn');
  const msg = document.getElementById('clcAdminManagerMessage');
  const email = (input?.value || '').trim().toLowerCase();
  if (!window.isAdmin || !window.auth.currentUser || clcVerifiedEmail(window.auth.currentUser) !== window.currentAdminEmail) return;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { if (msg) msg.textContent = '請輸入有效的 Email。'; return; }
  if (window.CLC_SUPERUSERS.includes(email)) { if (msg) msg.textContent = '此帳號已是不可更動的 Superuser。'; return; }
  if (btn) btn.disabled = true;
  try {
    // 只允許建立 role=admin 的新文件；禁止在後台升格為 superuser。
    await window.db.collection('admin_users').doc(email).set({
      email, role: 'admin', addedBy: window.currentAdminEmail,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (input) input.value = '';
    await loadClcAdminManager();
    if (msg) msg.textContent = `已授權 ${email} 為管理員。對方可使用該 Google 帳號登入。`;
  } catch (err) {
    console.error('新增管理員失敗:', err);
    if (msg) msg.textContent = '新增失敗：可能已經存在相同管理員，或 Firestore Rules 尚未正確設定。';
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function removeClcAdmin(email) {
  email = String(email || '').trim().toLowerCase();
  if (!window.isAdmin || !window.auth.currentUser || clcVerifiedEmail(window.auth.currentUser) !== window.currentAdminEmail) return;
  if (!email || window.CLC_SUPERUSERS.includes(email) || email === window.currentAdminEmail) return;
  if (!confirm(`確定移除管理員 ${email}？對方將失去 CLC YA 後台管理權限。`)) return;
  try {
    await window.db.collection('admin_users').doc(email).delete();
    await loadClcAdminManager();
  } catch (err) {
    console.error('移除管理員失敗:', err);
    alert('移除失敗，請確認 Firestore 權限。');
  }
}

document.addEventListener('click', function(e) {
  const btn = document.getElementById('adminLoginBtn');
  const dropdown = document.getElementById('adminDropdown');
  if (btn && dropdown && !btn.contains(e.target) && !dropdown.contains(e.target)) {
    dropdown.classList.add('hidden');
  }
});

function toggleTheme() {
  const html = document.documentElement;
  if (html.classList.contains('dark')) {
    html.classList.remove('dark');
    localStorage.setItem('theme', 'light');
  } else {
    html.classList.add('dark');
    localStorage.setItem('theme', 'dark');
  }
}

function openGlobalSettings() {
  const dropdown = document.getElementById('adminDropdown');
  if (dropdown) dropdown.classList.add('hidden');
  const input = document.getElementById('startDayInput');
  if (input) input.value = window.configStartDay;
  const modal = document.getElementById('globalSettingsModal');
  if (modal) modal.classList.remove('hidden');
}

function closeGlobalSettings() {
  const modal = document.getElementById('globalSettingsModal');
  if (modal) modal.classList.add('hidden');
}

async function saveGlobalSettings() {
  const input = document.getElementById('startDayInput');
  const val = parseInt(input.value, 10);
  if (isNaN(val) || val < 1 || val > 31) {
    alert("請輸入有效的日期 (1~31)");
    return;
  }

  try {
    await window.db.collection("system_config").doc("global_settings").set({
      startDay: val,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    
    window.configStartDay = val;
    closeGlobalSettings();
    alert(`設定成功！未來將於每月 ${val} 號開放登記。`);
    window.dispatchEvent(new CustomEvent('clc-config-changed', { detail: { startDay: val } }));
  } catch (err) {
    alert("儲存失敗，請檢查權限與連線。");
  }
}

async function fetchGlobalSettings() {
  try {
    const doc = await window.db.collection("system_config").doc("global_settings").get();
    if (doc.exists && doc.data().startDay) {
      window.configStartDay = parseInt(doc.data().startDay, 10);
      window.dispatchEvent(new CustomEvent('clc-config-changed', { detail: { startDay: window.configStartDay } }));
    }
  } catch (e) {
    console.warn("使用預設開放日期 20 號");
  }
}

document.addEventListener('DOMContentLoaded', () => {
  renderHeaderComponent();
  fetchGlobalSettings();
});


// Navigation to venue week-holiday editor (the modal exists only in venue.html).
window.triggerHolidaySettings = function() {
  const dropdown = document.getElementById('adminDropdown');
  if (dropdown) dropdown.classList.add('hidden');
  if (!window.isAdmin) {
    alert('請先使用管理員帳號登入。');
    return;
  }
  if (getCurrentPageType() === 'venue' && typeof window.openWeeksHolidayModal === 'function') {
    window.openWeeksHolidayModal();
  } else {
    window.location.href = 'venue.html?openHoliday=1';
  }
};

// =========================================================================
// ★ 全官方社青 33 小組名單與小組登記狀況查閱後台 ★
// =========================================================================
window.CLC_OFFICIAL_GROUPS = [
  "CA101.璟佑牧區-稏倫小組", "CA102.璟佑牧區-祐嘉小組", "CA103.璟佑牧區-秉恩小組", "CA104.璟佑牧區-家豪小組",
  "CA201.彥伯牧區-學洋小組", "CA203.彥伯牧區-政憲小組", "CA204.彥伯牧區-佳翰小組", "CA205.彥伯牧區-圻燐小組",
  "CA301.漢威牧區-建宇小組", "CA303.漢威牧區-威勛小組", "CA304.漢威牧區-忠雄小組", "CA308.漢威牧區-書豪小組",
  "DC102.名君牧區-文雅小組", "DC103.名君牧區-盈汝小組", "DC105.名君牧區-之穎小組", "DC106.名君牧區-薏芳小組", "DC107.名君牧區-秀華小組",
  "DC201.奕芬牧區-芷萍小組", "DC202.奕芬牧區-沛澄小組", "DC203.奕芬牧區-家慈小組", "DC204.奕芬牧區-紀如小組", "DC205.奕芬牧區-奕芬小組",
  "DD201.淑珠牧區-淑珠小組", "DD202.淑珠牧區-鄭瑜小組", "DD203.淑珠牧區-薏翎小組",
  "DE102.欣芳牧區-宜君小組", "DE103.欣芳牧區-宇新小組", "DE104.欣芳牧區-莛雅小組", "DE105.欣芳牧區-婉萱小組", "DE106.欣芳牧區-霈縈小組",
  "DE201.莛喻牧區-雅慧小組", "DE202.莛喻牧區-雅惠小組", "DE204.莛喻牧區-才瑋小組"
];

let currentStatusMonth = "";
let currentStatusFilter = "all";
let cachedStatusData = { registered: [], unregistered: [] };

window.openGroupRegistrationStatusModal = async function(targetMonthOverride) {
  const dropdown = document.getElementById('adminDropdown');
  if (dropdown) dropdown.classList.add('hidden');

  let modal = document.getElementById('groupStatusModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'groupStatusModal';
    modal.className = "fixed inset-0 bg-black/75 backdrop-blur-sm z-50 hidden flex items-center justify-center p-3 sm:p-5";
    modal.innerHTML = `
      <div class="bg-white dark:bg-[#11131B] border border-slate-200 dark:border-brand-border rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        
        <!-- 頂部標題與關閉 -->
        <div class="px-5 py-3.5 border-b border-slate-200 dark:border-brand-border flex items-center justify-between shrink-0 bg-slate-50/50 dark:bg-white/5">
          <div class="flex items-center space-x-2">
            <span class="text-xl">📋</span>
            <div>
              <h3 class="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center">
                <span>小組異動審核與登記名冊</span>
              </h3>
              <p class="text-[11px] text-slate-500 dark:text-brand-muted mt-0.5">即時統計已登記小組，並勾選核准異動需求</p>
            </div>
          </div>
          <button onclick="closeGroupRegistrationStatusModal()" class="text-slate-400 hover:text-slate-600 dark:hover:text-white text-lg font-bold p-1">✕</button>
        </div>

        <!-- 月份選擇與動作列 -->
        <div class="px-5 py-2.5 border-b border-slate-200 dark:border-brand-border flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div class="flex items-center space-x-2">
            <span class="text-xs font-bold text-slate-500 dark:text-slate-400">月份：</span>
            <div id="statusMonthTabs" class="flex p-0.5 bg-slate-200/80 dark:bg-[#161924] border border-slate-300 dark:border-brand-border rounded-lg"></div>
          </div>
          <div class="flex items-center space-x-2">
            <button onclick="copyUnregisteredList()" class="px-3 py-1.5 rounded-lg bg-teal-500/15 hover:bg-teal-500/25 text-[#007E8A] dark:text-[#2DD4BF] border border-teal-500/30 text-xs font-bold transition flex items-center">
              <span>📋 複製未登記名單</span>
            </button>
          </div>
        </div>

        <!-- 數據統計卡 -->
        <div class="px-5 py-3 grid grid-cols-4 gap-2 border-b border-slate-200 dark:border-brand-border shrink-0 bg-slate-50 dark:bg-[#161924]/60">
          <div class="text-center p-2 rounded-xl bg-white dark:bg-[#11131B] border border-slate-200 dark:border-white/5 shadow-sm">
            <div class="text-[10px] text-slate-400 font-bold">總小組數</div>
            <div class="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-0.5" id="statTotalCount">33</div>
          </div>
          <div class="text-center p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 shadow-sm">
            <div class="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">已登記</div>
            <div class="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5" id="statRegCount">0</div>
          </div>
          <div class="text-center p-2 rounded-xl bg-rose-500/10 border border-rose-500/25 shadow-sm">
            <div class="text-[10px] text-rose-600 dark:text-rose-400 font-bold">尚未登記</div>
            <div class="text-base sm:text-lg font-black text-rose-600 dark:text-rose-400 mt-0.5" id="statUnregCount">0</div>
          </div>
          <div class="text-center p-2 rounded-xl bg-amber-500/10 border border-amber-500/25 shadow-sm">
            <div class="text-[10px] text-amber-600 dark:text-amber-400 font-bold">待審 / 異動</div>
            <div class="text-base sm:text-lg font-black text-amber-600 dark:text-amber-400 mt-0.5" id="statPendingCount">0</div>
          </div>
        </div>

        <!-- 篩選 Tab 列 -->
        <div class="px-5 pt-3 pb-2 flex items-center justify-between gap-2 shrink-0">
          <div class="flex items-center space-x-1.5">
            <button id="tabBtnAll" onclick="filterStatusDisplay('all')" class="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#007E8A] text-white transition">全部</button>
            <button id="tabBtnPending" onclick="filterStatusDisplay('pending')" class="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-300 transition flex items-center">待審核<span id="tabPendingBadge" class="hidden ml-1 w-2 h-2 rounded-full bg-rose-500"></span></button>
            <button id="tabBtnReg" onclick="filterStatusDisplay('reg')" class="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-300 transition">已登記</button>
            <button id="tabBtnUnreg" onclick="filterStatusDisplay('unreg')" class="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-300 transition">未登記</button>
          </div>
          <input type="text" id="statusSearchInput" oninput="handleStatusSearch(this.value)" placeholder="搜尋小組..." class="bg-slate-100 dark:bg-[#161924] border border-slate-300 dark:border-brand-border rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none w-28 sm:w-36">
        </div>

        <!-- 小組名單滾動區 -->
        <div id="statusListContainer" class="px-5 py-2 flex-1 overflow-y-auto space-y-2 pr-2 text-xs">
          <div class="p-8 text-center text-slate-400">正在讀取雲端登記資料...</div>
        </div>

        <!-- 底部 -->
        <div class="px-5 py-3 border-t border-slate-200 dark:border-brand-border flex items-center justify-between shrink-0 bg-slate-50/50 dark:bg-white/5">
          <label class="flex items-center space-x-2 font-bold cursor-pointer text-slate-800 dark:text-slate-200 text-[11px]">
            <input type="checkbox" id="selectAllCheckbox" onchange="toggleSelectAllStatus(this)" class="w-4 h-4 text-[#007E8A] rounded focus:ring-0">
            <span>全選未核准</span>
          </label>
          <div class="flex items-center space-x-2">
            <button onclick="closeGroupRegistrationStatusModal()" class="px-4 py-2 rounded-xl border border-slate-300 dark:border-brand-border text-xs text-slate-600 dark:text-slate-300 font-bold transition">關閉</button>
            <button onclick="batchApproveGlobalSelected()" class="px-5 py-2 rounded-xl bg-[#007E8A] hover:bg-[#006C77] text-white text-xs font-bold transition shadow-md">批次核准已選</button>
          </div>
        </div>

      </div>
    `;
    document.body.appendChild(modal);
  }

  // 計算預設月份
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const curMonthStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const nextDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const nextMonthStr = `${nextDate.getFullYear()}-${pad(nextDate.getMonth() + 1)}`;
  
  currentStatusMonth = targetMonthOverride || (now.getDate() >= 20 ? nextMonthStr : curMonthStr);

  renderStatusMonthTabs(curMonthStr, nextMonthStr);
  modal.classList.remove('hidden');
  await loadStatusDataForMonth(currentStatusMonth);
};

window.closeGroupRegistrationStatusModal = function() {
  const modal = document.getElementById('groupStatusModal');
  if (modal) modal.classList.add('hidden');
};

function renderStatusMonthTabs(curM, nextM) {
  const container = document.getElementById('statusMonthTabs');
  if (!container) return;
  container.innerHTML = "";

  const months = [curM, nextM];
  months.forEach(mStr => {
    const [y, m] = mStr.split('-');
    const isActive = (mStr === currentStatusMonth);
    const btn = document.createElement('button');
    btn.className = isActive
      ? "px-3 py-1 rounded text-xs font-bold bg-[#007E8A] text-white shadow transition"
      : "px-3 py-1 rounded text-xs font-medium text-slate-600 dark:text-brand-muted hover:text-slate-900 dark:hover:text-white transition";
    btn.innerText = `${parseInt(m, 10)}月名冊`;
    btn.onclick = () => {
      currentStatusMonth = mStr;
      renderStatusMonthTabs(curM, nextM);
      loadStatusDataForMonth(currentStatusMonth);
    };
    container.appendChild(btn);
  });
}

async function loadStatusDataForMonth(monthStr) {
  const container = document.getElementById('statusListContainer');
  if (!container) return;
  container.innerHTML = `<div class="p-8 text-center text-slate-400 flex items-center justify-center space-x-2"><span>⏳</span><span>讀取【${monthStr}】登記紀錄中...</span></div>`;

  try {
    const snapshot = await window.db.collection("venue_bookings").where("month", "==", monthStr).get();
    const bookings = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));

    const registered = [];
    const unregistered = [];
    let duplicateCount = 0;
    let pendingCount = 0;

    let officialGroups = window.CLC_OFFICIAL_GROUPS;
    try {
      const registrySnap = await window.db.collection('system_config').doc('groups_registry').get();
      if(registrySnap.exists && Array.isArray(registrySnap.data().list) && registrySnap.data().list.length) {
        officialGroups = registrySnap.data().list.map(g=>g.fullName).filter(Boolean);
      }
    } catch(e) { console.warn('小組名冊使用預設資料',e); }
    window.CLC_OFFICIAL_GROUPS = officialGroups;
    officialGroups.forEach(fullGroupId => {
      const shortName = fullGroupId.split('-').pop();
      const matchedDocs = bookings.filter(b => b.groupId === fullGroupId || (b.groupId && b.groupId.includes(shortName)));

      if (matchedDocs.length > 0) {
        // 取最新一筆
        const latestDoc = matchedDocs[matchedDocs.length - 1];
        const subCount = latestDoc.submissionCount || matchedDocs.length;
        const isDuplicate = (subCount > 1 || matchedDocs.length > 1);

        if (isDuplicate) duplicateCount++;
        if (!latestDoc.approved) pendingCount++;

        let timeStr = "";
        if (latestDoc.updatedAt && latestDoc.updatedAt.toDate) {
          const dt = latestDoc.updatedAt.toDate();
          timeStr = `${window.clcWeekLabel(`${dt.getMonth()+1}/${dt.getDate()}`,`${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}`)} ${String(dt.getHours()).padStart(2,'0')}:${String(dt.getMinutes()).padStart(2,'0')}`;
        }

        // 解析週次簡報
        const escapeReviewText = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        // 只列出有實際異動的週次；正常聚會、未申請均不顯示。
        const reviewWeeks = latestDoc.weeks ? Object.entries(latestDoc.weeks).filter(([d, status]) => {
          const value = String(status ?? '').trim();
          return value !== '' && !['正常聚會', '正常', '未申請', '不申請'].includes(value);
        }) : [];
        const weeksSummary = reviewWeeks.map(([d, status]) => {
          const value = String(status).trim();
          const label = value === '小組休會' || value === '休會' ? '休會' : (latestDoc.venueRequest ? `申請場地：${value}` : `異動：${value}`);
          return `${escapeReviewText(window.clcWeekLabel(d, monthStr))}：${escapeReviewText(label)}`;
        }).join('<br>');
        registered.push({
          fullGroupId: fullGroupId,
          shortName: shortName,
          doc: latestDoc,
          timeStr: timeStr,
          isDuplicate: isDuplicate,
          subCount: subCount,
          weeksSummary: weeksSummary
        });
      } else {
        unregistered.push(fullGroupId);
      }
    });

    cachedStatusData = { registered, unregistered, pendingCount, duplicateCount };

    // 更新統計數據
    document.getElementById('statTotalCount').innerText = window.CLC_OFFICIAL_GROUPS.length;
    document.getElementById('statRegCount').innerText = registered.length;
    document.getElementById('statUnregCount').innerText = unregistered.length;
    document.getElementById('statPendingCount').innerText = pendingCount;
    
    const pb = document.getElementById('tabPendingBadge');
    if (pb) {
      if (pendingCount > 0) pb.classList.remove('hidden');
      else pb.classList.add('hidden');
    }

    document.getElementById('tabBtnAll').innerText = `全部`;
    document.getElementById('tabBtnReg').innerText = `已登記 (${registered.length})`;
    document.getElementById('tabBtnUnreg').innerText = `未登記 (${unregistered.length})`;

    renderStatusList();
  } catch (err) {
    console.error("載入小組登記統計失敗:", err);
    container.innerHTML = `<div class="p-8 text-center text-rose-500">讀取失敗，請確認管理員權限與網路連線。</div>`;
  }
}

function renderStatusList(keyword = "") {
  const container = document.getElementById('statusListContainer');
  if (!container) return;
  container.innerHTML = "";

  const kw = keyword.toLowerCase().trim();
  let itemsToRender = [];

  if (currentStatusFilter === 'all' || currentStatusFilter === 'reg' || currentStatusFilter === 'pending') {
    cachedStatusData.registered.forEach(r => {
      if (currentStatusFilter === 'pending' && r.doc.approved) return;
      if (kw && !r.fullGroupId.toLowerCase().includes(kw)) return;
      itemsToRender.push({ type: 'registered', data: r });
    });
  }

  if (currentStatusFilter === 'all' || currentStatusFilter === 'unreg') {
    cachedStatusData.unregistered.forEach(u => {
      if (kw && !u.toLowerCase().includes(kw)) return;
      itemsToRender.push({ type: 'unregistered', fullGroupId: u });
    });
  }

  if (itemsToRender.length === 0) {
    container.innerHTML = `<div class="p-8 text-center text-slate-400">沒有符合條件的小組。</div>`;
    return;
  }

  itemsToRender.forEach(item => {
    if (item.type === 'registered') {
      const r = item.data;
      const isApproved = r.doc.approved === true;
      const card = document.createElement('div');
      card.className = `p-3 rounded-xl border ${isApproved ? 'bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10' : 'bg-amber-500/10 border-amber-500/30'} flex items-start justify-between gap-2.5 transition`;
      card.innerHTML = `
        <div class="flex items-start space-x-2.5 w-full">
          <input type="checkbox" value="${r.fullGroupId}" ${isApproved ? 'disabled' : ''} class="global-review-checkbox mt-0.5 w-4 h-4 text-[#007E8A] rounded focus:ring-0 shrink-0">
          <div class="flex-1 min-w-0">
            <div class="flex items-center space-x-2 flex-wrap gap-y-1">
              <span class="font-extrabold text-slate-900 dark:text-white text-xs sm:text-sm">${r.fullGroupId}</span>
              ${r.isDuplicate ? `
                <span class="px-1.5 py-0.2 rounded font-bold text-[10px] bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                  ⚠️ 重複登記 ${r.subCount} 次
                </span>
              ` : ''}
            </div>
            ${r.weeksSummary ? `<div class="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              <strong>異動週次：</strong><div class="mt-1 leading-relaxed">${r.weeksSummary}</div>
            </div>` : ''}
            ${r.doc.venueRequest ? `<div class="text-amber-500 font-bold text-[11px]">📍 新增場地申請（${isApproved ? '已核准' : '待審核'}）</div>` : ''}
            ${r.doc.note ? `<div class="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5"><strong>備註：</strong> ${r.doc.note}</div>` : ''}
          </div>
          <div class="text-right shrink-0 flex flex-col items-end">
            <div class="text-[9px] text-slate-400">${r.timeStr ? r.timeStr : ''}</div>
            <span class="inline-block mt-1 text-[10px] px-1.5 py-0.2 rounded font-bold ${isApproved ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' : 'bg-rose-500/15 text-rose-500 border border-rose-500/20'}">
              ${isApproved ? '已核准' : '調動待審'}
            </span>
            <button type="button" class="mt-2 text-[10px] font-bold text-rose-500 underline" data-delete-booking="${r.doc.id}">刪除登記</button>
          </div>
        </div>
      `;
      const deleteBtn = card.querySelector('[data-delete-booking]');
      if(deleteBtn) deleteBtn.addEventListener('click',()=>window.deleteBookingToUnregistered(r.doc.id,r.fullGroupId));
      container.appendChild(card);
    } else {
      const u = item.fullGroupId;
      const card = document.createElement('div');
      card.className = "p-3 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40 flex items-center justify-between gap-2 transition";
      card.innerHTML = `
        <div class="flex items-center space-x-2 min-w-0">
          <span class="font-extrabold text-slate-900 dark:text-white text-xs sm:text-sm truncate">${u}</span>
          <span class="px-1.5 py-0.2 rounded font-bold text-[10px] bg-rose-500/15 text-rose-500 border border-rose-500/30 shrink-0">✕ 尚未登記</span>
        </div>
        <span class="text-[11px] text-slate-400 shrink-0">預設套用官方常態</span>
      `;
      container.appendChild(card);
    }
  });
}

function filterStatusDisplay(filterType) {
  currentStatusFilter = filterType;
  const btnMap = {
    all: document.getElementById('tabBtnAll'),
    pending: document.getElementById('tabBtnPending'),
    reg: document.getElementById('tabBtnReg'),
    unreg: document.getElementById('tabBtnUnreg')
  };

  Object.keys(btnMap).forEach(key => {
    const btn = btnMap[key];
    if (!btn) return;
    if (key === filterType) {
      btn.className = "px-2.5 py-1 rounded-lg text-xs font-bold bg-[#007E8A] text-white transition";
    } else {
      btn.className = "px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-300 transition";
    }
  });

  const kw = document.getElementById('statusSearchInput') ? document.getElementById('statusSearchInput').value : "";
  renderStatusList(kw);
}

function handleStatusSearch(val) {
  renderStatusList(val);
}

window.copyUnregisteredList = function() {
  if (!cachedStatusData.unregistered || cachedStatusData.unregistered.length === 0) {
    alert("太棒了！本月份所有 33 個社青小組均已全數完成登記！");
    return;
  }

  const [y, m] = currentStatusMonth.split('-');
  let copyText = `【CLC YA ${parseInt(m, 10)}月份小組聚會登記 - 尚未填報名單】\n目前尚有 ${cachedStatusData.unregistered.length} 個小組未完成登記：\n\n`;
  
  cachedStatusData.unregistered.forEach((g, idx) => {
    copyText += `${idx + 1}. ${g}\n`;
  });

  copyText += `\n請各小組長盡速至入口登記完成下月聚會排程，謝謝大家！\nhttps://clc-ya-portal.pages.dev/signup.html`;

  navigator.clipboard.writeText(copyText).then(() => {
    alert(`已成功複製 ${cachedStatusData.unregistered.length} 個未登記小組名單至剪貼簿！可直接貼至 LINE 群組提醒。`);
  }).catch(() => {
    prompt("請按 Ctrl+C / Cmd+C 複製以下未登記名單：", copyText);
  });
};


window.toggleSelectAllStatus = function(masterCheckbox) {
  const checkboxes = document.querySelectorAll('.global-review-checkbox:not(:disabled)');
  checkboxes.forEach(cb => cb.checked = masterCheckbox.checked);
};

window.batchApproveGlobalSelected = async function() {
  const selected = Array.from(document.querySelectorAll('.global-review-checkbox:checked')).map(cb => cb.value);
  if (selected.length === 0) {
    alert("請先勾選需核准的小組！");
    return;
  }

  try {
    const batch = window.db.batch();
    selected.forEach(fullGroupId => {
      const docRef = window.db.collection("venue_bookings").doc(`${currentStatusMonth}_${fullGroupId}`);
      batch.update(docRef, { approved: true, approvedAt: firebase.firestore.FieldValue.serverTimestamp() });
    });
    await batch.commit();

    alert(`已成功批次核准 ${selected.length} 個小組之異動申請！總表將即時更新。`);
    
    // Refresh modal data
    loadStatusDataForMonth(currentStatusMonth);
    
    // Trigger global refresh if we are on venue.html
    if (window.fetchMatrixData) {
      window.fetchMatrixData();
    }
  } catch (e) {
    console.error("批次核准失敗:", e);
    alert("核准失敗，請確認管理員權限。");
  }
};

// 回復未登記：刪除指定月份的正式登記文件，預設場地仍保留。
window.deleteBookingToUnregistered = async function(docId,groupId) {
  if (!window.isAdmin || !window.auth.currentUser || clcVerifiedEmail(window.auth.currentUser) !== window.currentAdminEmail) { alert('只有管理員可刪除登記'); return; }
  if (!confirm(`確定刪除「${groupId}」在 ${currentStatusMonth} 的登記紀錄？\n刪除後將恢復未登記，並套用常態預設。此動作無法直接復原。`)) return;
  try {
    await window.db.collection('venue_bookings').doc(docId).delete();
    await loadStatusDataForMonth(currentStatusMonth);
    if (typeof window.fetchMatrixData === 'function') await window.fetchMatrixData();
    alert('已刪除登記，恢復為未登記狀態。');
  } catch(e) { console.error(e); alert('刪除失敗，請確認 Firestore 權限。'); }
};

window.clcWeekLabel = function(date, monthStr) {
  const nums = String(date).match(/(\d{1,2})\/(\d{1,2})/);
  if (!nums) return date;
  const year = Number(String(monthStr).split('-')[0]) || new Date().getFullYear();
  const m=Number(nums[1]),d=Number(nums[2]);
  return `${m}/${String(d).padStart(2,'0')}(${['日','一','二','三','四','五','六'][new Date(year,m-1,d).getDay()]})`;
};
