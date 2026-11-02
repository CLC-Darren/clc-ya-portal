/**
 * CLC YA Portal - 共用 Header 元件 (header.js)
 * 統一管理全站頂部導航、登入驗證、深淺主題、管理員下拉選單與登記時間全域設定
 */

window.ADMIN_WHITELIST = [
  "darren710404@gmail.com",
  "darren.lin@twclc.org"
];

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
          
          <!-- ★ 管理員下拉選單：字體加大至 text-sm sm:text-[15px]，寬度調至 w-56 ★ -->
          <div id="adminDropdown" class="hidden absolute right-0 mt-2 w-56 bg-white dark:bg-[#161924] rounded-xl shadow-2xl border border-slate-200 dark:border-brand-border py-2 z-50 text-left">
            <div class="px-4 py-2 text-xs font-bold text-slate-400 border-b border-slate-100 dark:border-white/5 truncate" id="adminEmailDisplay">
              管理員已登入
            </div>
            <a href="venue.html" class="block px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition">
              🔍 前往場地總表
            </a>
            ${page === 'venue' ? `
              <button onclick="window.toggleReviewDrawer && window.toggleReviewDrawer(true)" class="w-full text-left px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition flex items-center justify-between">
                <span>📋 異動審核後台</span>
                <span id="pendingBadgeSmall" class="ml-1 px-1.5 py-0.2 rounded-full bg-rose-500 text-white font-bold text-[11px] hidden">0</span>
              </button>
              <button onclick="window.openWeeksHolidayModal && window.openWeeksHolidayModal()" class="w-full text-left px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition flex items-center justify-between">
                <span>📅 編輯週次休會/活動</span>
              </button>
              <button onclick="window.openReorderVenuesModal && window.openReorderVenuesModal()" class="w-full text-left px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition flex items-center justify-between">
                <span>↕️ 調整空間排序</span>
              </button>
            ` : ''}
            <a href="admin-venues.html" class="block px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition">
              ⚙️ 常態預設維護
            </a>
            <button onclick="openGlobalSettings()" class="w-full text-left px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition">
              🕒 登記時間設定
            </button>
            <div class="border-t border-slate-100 dark:border-white/5 my-1.5"></div>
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

  // 立即套用本機快取的管理員身分
  const cachedAdmin = localStorage.getItem('clc_ya_admin_email');
  if (cachedAdmin && window.ADMIN_WHITELIST.includes(cachedAdmin)) {
    applyAdminState(true, cachedAdmin);
  }
}

function applyAdminState(active, email) {
  window.isAdmin = active;
  window.currentAdminEmail = email;
  const icon = document.getElementById('adminBtnIcon');
  const dot = document.getElementById('adminActiveDot');
  const emailDisp = document.getElementById('adminEmailDisplay');

  if (icon && dot) {
    if (active) {
      localStorage.setItem('clc_ya_admin_email', email);
      icon.innerText = "👑";
      dot.classList.remove('hidden');
      if (emailDisp) emailDisp.innerText = email;
    } else {
      localStorage.removeItem('clc_ya_admin_email');
      icon.innerText = "🔐";
      dot.classList.add('hidden');
      const dropdown = document.getElementById('adminDropdown');
      if (dropdown) dropdown.classList.add('hidden');
    }
  }

  window.dispatchEvent(new CustomEvent('clc-admin-changed', {
    detail: { isAdmin: active, email: email }
  }));
}

window.auth.onAuthStateChanged(user => {
  if (user && window.ADMIN_WHITELIST.includes(user.email.toLowerCase())) {
    applyAdminState(true, user.email.toLowerCase());
  } else {
    const cached = localStorage.getItem('clc_ya_admin_email');
    if (!cached || !window.ADMIN_WHITELIST.includes(cached)) {
      applyAdminState(false, "");
    }
  }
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
    const email = result.user.email.toLowerCase();

    if (window.ADMIN_WHITELIST.includes(email)) {
      applyAdminState(true, email);
      await result.user.getIdToken(true);
      alert(`歡迎回來，管理員 ${result.user.displayName || email}！`);
    } else {
      await window.auth.signOut();
      applyAdminState(false, "");
      alert(`帳號【${email}】非授權管理員！`);
    }
  } catch (error) {
    console.error("登入錯誤:", error);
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
