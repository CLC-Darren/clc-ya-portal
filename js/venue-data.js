/* venue.html：資料讀取、週次、管理選單、釋出場地選單。一般 script（非 module），載入順序不能換。 */
    const BROTHER_GROUPS = [
      "稏倫", "祐嘉", "秉恩", "家豪",
      "學洋", "政憲", "佳翰", "圻燐",
      "建宇", "威勛", "忠雄", "書豪"
    ];

    // 小組改名對照（來自小組名冊）。寫死的名單與舊紀錄用的是舊名，一律經這裡對到現名。
    let groupAliases = []; // [{ current: '漢威小組', former: ['建宇小組'], gender: 'brother' }]

    // 名冊可個別指定；未指定時依牧區判定（與 venue-admin-groups.js 相同）。
    function groupGender(g) {
      return g.gender || (/^[^-]*(漢威|彥伯|璟佑)/.test(g.zone || g.fullName || '') ? 'brother' : 'sister');
    }

    async function loadGroupAliases() {
      try {
        const doc = await window.db.collection('system_config').doc('groups_registry').get();
        const list = (doc.exists && doc.data().list) || [];
        const short = value => String(value || '').split('-').pop().trim();
        const rows = list.map(g => {
          const current = short(g.fullName) || short(g.shortName);
          return { current, gender: groupGender(g), former: [...(g.formerNames || []), short(g.shortName)].filter(n => n && n !== current) };
        });
        // 舊名若已被別的小組拿去用，就不再視為舊名
        const taken = new Set(rows.map(r => r.current));
        groupAliases = rows.map(r => ({ ...r, former: r.former.filter(n => !taken.has(n)) }));
      } catch (e) {
        console.warn('小組名冊讀取失敗，沿用原名稱', e);
      }
    }

    function currentGroupName(name) {
      return groupAliases.find(g => g.former.includes(name))?.current || name;
    }

    // 現名在前、舊名在後，改名前送出的登記仍對得到。
    function findGroupBooking(name, matches = () => true) {
      const names = [name, ...(groupAliases.find(g => g.current === name)?.former || [])];
      for (const n of names) {
        const found = cloudBookings.find(b => String(b.groupId || '').includes(n) && matches(b));
        if (found) return found;
      }
    }

    function isUpcomingDate(weekDate) {
      return `${activeMonth.slice(0, 4)}-${weekDate.replace('/', '-')}` >= window.clcToday();
    }

    // 名冊讀不到時的姊妹小組備援名單
    const SISTER_GROUPS = [
      "文雅", "盈汝", "之穎", "薏芳", "秀華", "芷萍", "沛澄", "家慈", "紀如", "奕芬", "淑珠",
      "鄭瑜", "薏翎", "宜君", "宇新", "莛雅", "婉萱", "霈縈", "雅慧", "雅惠", "才瑋"
    ];
    let cellColors = {}; // 管理員右鍵指定的格子顏色：{ key: { text, color } }

    function listedGroups(name) {
      return groupAliases.filter(g => [g.current, ...g.former]
        .some(n => n && name.includes(n.replace('小組', ''))));
    }

    function isBrotherGroup(name) {
      if (!name || name === 'n/a') return false;
      // 以小組名冊為準；名冊查不到（已刪除、讀取失敗）才用內建名單
      const listed = listedGroups(name);
      if (listed.length) return listed.some(g => g.gender === 'brother');
      return BROTHER_GROUPS.some(bg => name.includes(bg));
    }

    function isSisterGroup(name) {
      if (!name || name === 'n/a') return false;
      // 認不得的文字兩邊都不算，顯示白字
      if (isBrotherGroup(name) || /休會|裝修|暫停/.test(name)) return false;
      return listedGroups(name).length > 0 || SISTER_GROUPS.some(sg => name.includes(sg));
    }

    // ★ 強制正規化函數：保證無論 Firestore 存入何種歷史舊名稱或缺少屬性，一律轉正為最新名稱與 sharedGroup ★
    function normalizeVenueItem(v) {
      if (!v) return v;
      let name = (v.name || "").trim();

      // 1. 主會堂 (7組)
      if (name.includes("主堂") || name.includes("主會堂")) {
        v.sharedGroup = "main_hall";
        if (name.includes("控") || name.includes("音控")) {
          v.name = "主會堂(控台前)";
        } else if (name.includes("講員")) {
          v.name = "主會堂(講員前)";
        } else if (name.includes("前門") && !name.includes("側門") && !name.includes("旁")) {
          v.name = "主會堂(靠前門)";
        } else if (name.includes("側門") || name.includes("門旁") || name.includes("旁邊")) {
          v.name = "主會堂(側門旁)";
        } else if (name.includes("舞台")) {
          v.name = "主會堂(舞台上)";
        } else if (name.includes("後段前")) {
          v.name = "主會堂(後段前)";
        } else if (name.includes("後門") || name.includes("後靠門") || name.includes("後段靠後門")) {
          v.name = "主會堂(靠後門)";
        } else {
          v.name = "主會堂(控台前)";
        }
      }
      // 2. 兒主 (2組)
      else if (name.includes("兒主")) {
        v.sharedGroup = "children_room";
        if (name.includes("前")) v.name = "兒主(前)";
        else if (name.includes("後")) v.name = "兒主(後)";
      }
      // 3. 餐廳 (2組)
      else if (name.includes("餐廳")) {
        v.sharedGroup = "cafeteria";
        if (name.includes("1") || name.includes("一") || name.includes("區1")) v.name = "餐廳(區1)";
        else if (name.includes("2") || name.includes("二") || name.includes("區2")) v.name = "餐廳(區2)";
      }
      // 4. 沙發 (2組)
      else if (name.includes("沙發")) {
        v.sharedGroup = "sofa_zone";
        if (name.includes("窗")) v.name = "沙發(靠窗)";
        else if (name.includes("內")) v.name = "沙發(內側)";
      }
      // 5. 教室 (2組，排除幼幼教室)
      else if (name.includes("教室") && !name.includes("幼幼")) {
        v.sharedGroup = "annex_classroom";
        if (name.includes("前")) v.name = "教室(前)";
        else if (name.includes("後")) v.name = "教室(後)";
      } else {
        delete v.sharedGroup;
      }

      // 預設保留 hidden 旗標
      v.hidden = (v.hidden === true);
      return v;
    }

    const OFFICIAL_SHEET_DEFAULTS = {
      // 1. 教會本堂 · 週六晚上
      venues_church_night: [
        { name: "幼幼教室", defaultGroup: "之穎小組", clean: "1. 幼幼教室(舞蹈教室)打掃\n2. 幼幼教室旁後方女廁清潔\n3. 幼幼教室旁親子廁所清潔" },
        { name: "圖書室", defaultGroup: "淑珠小組", clean: "1. 圖書室打掃\n2. 兒主前洗手台清潔，掃+拖" },
        { name: "親子室(大)", defaultGroup: "薏芳小組", clean: "1. 親子室(大)打掃\n2. 椅子靠電視機對齊\n3. 桌子要上講台擺設\n4. 主堂後廊掃拖(殘障廁所到小組長辦公室)" },
        { name: "親子室(小)", defaultGroup: "才瑋小組", clean: "1. 親子室(小)打掃\n2. 大門樓梯，掃+拖" },
        { name: "講員休息室", defaultGroup: "雅惠小組", clean: "1. 講員休息室打掃\n2. 茶水間整理(垃圾清空)\n3. 餐廳旁前方女廁清潔" },
        { name: "交誼廳", defaultGroup: "文雅小組", clean: "1. 交誼廳打掃\n2. 桌椅位置復原\n3. 桌椅、地面清潔\n4. 主堂右側走廊" },
        { name: "兒主(前)", defaultGroup: "建宇小組", clean: "1. 兒主教室打掃\n2. 排兒主教室椅子\n3. 兒主前垃圾桶垃圾清空", sharedGroup: "children_room" },
        { name: "兒主(後)", defaultGroup: "忠雄小組", clean: "1. 兒主教室打掃\n2. 排兒主教室椅子\n3. 幼幼教室旁後方男廁清潔\n*倒垃圾至B5", sharedGroup: "children_room" },
        { name: "小組長辦公室", defaultGroup: "霈縈小組", clean: "1. 小組長辦公室打掃\n2. 教會大廳，掃+拖(辦公室、櫃台、樓梯)" },
        { name: "主會堂(控台前)", defaultGroup: "稏倫小組", clean: "排主會堂椅子(前半段+打掃)\n† 主會堂敬拜", sharedGroup: "main_hall" },
        { name: "主會堂(講員前)", defaultGroup: "", clean: "排主會堂椅子(前半段)", sharedGroup: "main_hall" },
        { name: "主會堂(靠前門)", defaultGroup: "", clean: "排主會堂椅子(前半段)", sharedGroup: "main_hall" },
        { name: "主會堂(側門旁)", defaultGroup: "", clean: "排主會堂椅子(前半段)", sharedGroup: "main_hall" },
        { name: "主會堂(舞台上)", defaultGroup: "", clean: "排主會堂椅子(前半段)", sharedGroup: "main_hall" },
        { name: "主會堂(後段前)", defaultGroup: "祐嘉小組", clean: "1. 排主會堂椅子(後半段+打掃)\n2. 飲水機旁空地、洗手台清潔\n3. 餐廳旁前方男廁清潔", sharedGroup: "main_hall" },
        { name: "主會堂(靠後門)", defaultGroup: "", clean: "排主會堂椅子(後半段)", sharedGroup: "main_hall" },
        { name: "大倉庫", defaultGroup: "家慈小組", clean: "1. 桌椅打掃恢復\n2. 桌面清潔用抹布擦拭\n3. 地面掃除拖地" },
        { name: "餐廳(區1)", defaultGroup: "學洋小組", clean: "1. 餐廳打掃\n2. 廚房垃圾清空\n3. 桌面清潔用抹布擦拭\n4. 地面掃除拖地\n5. 吧檯洗手槽濾網清潔", sharedGroup: "cafeteria" },
        { name: "餐廳(區2)", defaultGroup: "圻燐小組", clean: "1. 餐廳打掃\n2. 廚房垃圾清空\n3. 桌面清潔用抹布擦拭\n4. 地面掃除拖地\n5. 吧檯洗手槽濾網清潔", sharedGroup: "cafeteria" }
      ],

      // 2. 文化路副堂 · 週六晚上
      venues_annex_night: [
        { name: "沙發(靠窗)", defaultGroup: "", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走", sharedGroup: "sofa_zone" },
        { name: "沙發(內側)", defaultGroup: "", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走", sharedGroup: "sofa_zone" },
        { name: "教室(前)", defaultGroup: "宜君小組", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走", sharedGroup: "annex_classroom" },
        { name: "教室(後)", defaultGroup: "宜君小組", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走", sharedGroup: "annex_classroom" },
        { name: "交誼廳", defaultGroup: "", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走" },
        { name: "會議室", defaultGroup: "佳翰小組", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走\n3. 男廁清潔\n*倒垃圾至B1" },
        { name: "圓弧區", defaultGroup: "", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走" }
      ],

      // 3. 教會本堂 · 週六下午
      venues_church_afternoon: [
        { name: "幼幼教室", defaultGroup: "鄭瑜小組", clean: "幼幼教室打掃、恢復" },
        { name: "圖書室", defaultGroup: "薏翎小組", clean: "圖書室打掃、恢復" },
        { name: "兒主(前)", defaultGroup: "盈汝小組", clean: "兒主教室打掃、恢復", sharedGroup: "children_room" },
        { name: "兒主(後)", defaultGroup: "珮玲小組", clean: "兒主教室打掃、恢復", sharedGroup: "children_room" },
        { name: "辦公室", defaultGroup: "莛雅小組", clean: "小組長辦公室打掃、恢復" },
        { name: "餐廳(區1)", defaultGroup: "政憲小組", clean: "1. 餐廳打掃\n2. 廚房垃圾清空\n3. 桌面清潔用抹布\n4. 地面掃除拖地", sharedGroup: "cafeteria" },
        { name: "餐廳(區2)", defaultGroup: "秉恩小組", clean: "1. 餐廳打掃\n2. 廚房垃圾清空\n3. 桌面清潔用抹布\n4. 地面掃除拖地", sharedGroup: "cafeteria" }
      ],

      // 4. 文化路副堂 · 週六下午
      venues_annex_afternoon: [
        { name: "沙發(靠窗)", defaultGroup: "雅慧小組", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走\n3. 女廁清潔", sharedGroup: "sofa_zone" },
        { name: "沙發(內側)", defaultGroup: "雅慧小組", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走\n3. 女廁清潔", sharedGroup: "sofa_zone" },
        { name: "教室(前)", defaultGroup: "威勛小組", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走", sharedGroup: "annex_classroom" },
        { name: "教室(後)", defaultGroup: "威勛小組", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走", sharedGroup: "annex_classroom" },
        { name: "交誼廳", defaultGroup: "婉萱小組", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走" },
        { name: "會議室", defaultGroup: "沛澄小組", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走" },
        { name: "圓弧區", defaultGroup: "", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走" },
        { name: "電梯大廳", defaultGroup: "", clean: "1. 桌椅打掃歸位\n2. 禁止食物，垃圾帶走" }
      ]
    };

    const MONTH_WEEKS_MAP = {
      "2026-10": [
        { date: "10/03", title: "10/03", isPaused: false, reason: "正常聚會" },
        { date: "10/10", title: "10/10", isPaused: true, reason: "雙十連假\n小組暫停" },
        { date: "10/17", title: "10/17", isPaused: true, reason: "CLC特會\n小組暫停" },
        { date: "10/24", title: "10/24", isPaused: false, reason: "正常聚會" },
        { date: "10/31", title: "10/31", isPaused: false, reason: "正常聚會" }
      ],
      "2026-11": [
        { date: "11/07", title: "11/07", isPaused: false, reason: "正常聚會" },
        { date: "11/14", title: "11/14", isPaused: false, reason: "正常聚會" },
        { date: "11/21", title: "11/21", isPaused: false, reason: "正常聚會" },
        { date: "11/28", title: "11/28", isPaused: false, reason: "正常聚會" }
      ],
      "2026-12": [
        { date: "12/05", title: "12/05", isPaused: false, reason: "正常聚會" },
        { date: "12/12", title: "12/12", isPaused: false, reason: "正常聚會" },
        { date: "12/19", title: "12/19", isPaused: false, reason: "聖誕活動" },
        { date: "12/26", title: "12/26", isPaused: false, reason: "年終聚會" }
      ]
    };

    const CHURCH_NIGHT_ROTATION_GROUPS = [
      "建宇小組", "忠雄小組", "稏倫小組", "祐嘉小組", "學洋小組", "圻燐小組"
    ];

    const AUTO_GARBAGE_TIMELINE = {
      "2026-10": { "10/03": "忠雄小組", "10/24": "建宇小組", "10/31": "忠雄小組" },
      "2026-11": { "11/07": "稏倫小組", "11/14": "祐嘉小組", "11/21": "學洋小組", "11/28": "圻燐小組" },
      "2026-12": { "12/05": "建宇小組", "12/12": "忠雄小組", "12/19": "稏倫小組", "12/26": "祐嘉小組" }
    };

    let cloudGarbageDuty = {};
    let cloudWeeksOverride = null;
    let activeMonth = window.clcVenueMonth();
    let availableMonths = [];
    let defaultVenueMonth = activeMonth;
    let loadingMonth = false;
    let activeTimeSlot = 'night';
    let activeLocation = 'church';
    let currentVenuesList = [];
    let cellOverrides = {};
    let cloudBookings = [];
    let isAdmin = window.isAdmin || false;
    const linkedMonthParam = new URLSearchParams(location.search).get('m') || '';
    let linkedMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(linkedMonthParam) ? linkedMonthParam : null;

    function calculateDynamicMonths() {
      const defaultMonth = window.clcVenueMonth();
      const wasShowingDefault = activeMonth === defaultVenueMonth;
      defaultVenueMonth = defaultMonth;
      availableMonths = [-2, -1, 0].map(offset => window.clcShiftMonth(defaultMonth, offset));
      // 下個月總表：「登記開放」當天起所有人都看得到（例：1月總表 12/20 起出現）。
      // 管理員另外可先看本月（總表還沒切換時）。
      const calendarMonth = window.clcToday().slice(0, 7);
      const registration = window.clcRegistration();
      const extra = [...(isAdmin ? [calendarMonth] : []), ...(registration.isOpen ? [registration.targetMonth] : [])];
      for (const month of extra) {
        if (month > defaultMonth && !availableMonths.includes(month)) availableMonths.push(month);
      }
      availableMonths.sort();
      if (wasShowingDefault || !availableMonths.includes(activeMonth)) activeMonth = defaultMonth;
      // 短網址帶的月份（?m=2027-01）：管理員權限確認後月份才會出現，所以等列出時再切過去。
      if (linkedMonth && availableMonths.includes(linkedMonth)) { activeMonth = linkedMonth; linkedMonth = null; }
    }

    function getActiveMonthWeeks() {
      if (cloudWeeksOverride && Array.isArray(cloudWeeksOverride) && cloudWeeksOverride.length > 0) {
        return cloudWeeksOverride;
      }
      return MONTH_WEEKS_MAP[activeMonth] || window.clcSaturdayWeeks(activeMonth).map(week => ({
        ...week, isPaused: false, reason: "正常聚會"
      }));
    }


    let hasProcessedOpenHoliday = false;
    let holidayWeeksReady = false;
    function maybeOpenHolidayFromLink() {
      if ((!isAdmin && !window.isViewer) || !holidayWeeksReady || hasProcessedOpenHoliday) return;
      if (new URLSearchParams(window.location.search).get('openHoliday') !== '1') return;
      if (typeof window.openWeeksHolidayModal !== 'function') return;
      hasProcessedOpenHoliday = true;
      // 消除一次性連結參數，避免重新整理後再次開啟。
      const url = new URL(window.location.href);
      url.searchParams.delete('openHoliday');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      window.openWeeksHolidayModal();
    }

    window.addEventListener('clc-admin-changed', (e) => {
      isAdmin = e.detail.isAdmin;
      const editBtn = document.getElementById('adminGarbageEditBtn');

      if (editBtn) editBtn.classList.toggle('hidden', !isAdmin);
      document.getElementById('publishNoticeMenuBtn')?.classList.toggle('hidden', !isAdmin);
      renderVenueAnnouncement();
      refreshVenueMonths();

      // 已授權管理員從選單登記；一般使用者仍保留頁面右上角登記捷徑。
      document.getElementById('venueSignupShortcut')?.classList.toggle('hidden', (e.detail.canView ?? isAdmin));
      // ★ 同步右上角管理選單顯示狀態
      const pageAdminMenuContainer = document.getElementById('pageAdminMenuContainer');
      if (pageAdminMenuContainer) {
        pageAdminMenuContainer.classList.toggle('hidden', !(e.detail.canView ?? isAdmin));
        if (!(e.detail.canView ?? isAdmin)) closePageAdminMenu();
      }
      
      // Firebase 週次資料與管理員權限均完成後才開啟跨頁休會設定。
      maybeOpenHolidayFromLink();
      
      renderContent();
    });

    // 初始載入若已在 admin-changed 之前驗證完，確保介面同步
    window.addEventListener('DOMContentLoaded', () => {
      if (window.isAdmin || window.isViewer) {
        document.getElementById('venueSignupShortcut')?.classList.add('hidden');
        const pageAdminMenuContainer = document.getElementById('pageAdminMenuContainer');
        if (pageAdminMenuContainer) pageAdminMenuContainer.classList.remove('hidden');
      }
    });

    // ★ 新增右上角管理選單開關邏輯
    window.togglePageAdminMenu = function() {
      const menu = document.getElementById('pageAdminDropdown');
      const btn = document.getElementById('pageAdminMenuBtn');
      if (!menu) return;
      const isHidden = menu.classList.contains('hidden');
      menu.classList.toggle('hidden');
      if (btn) btn.setAttribute('aria-expanded', !isHidden);
    };

    window.closePageAdminMenu = function() {
      const menu = document.getElementById('pageAdminDropdown');
      const btn = document.getElementById('pageAdminMenuBtn');
      if (menu) menu.classList.add('hidden');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    };

    document.addEventListener('click', function(e) {
      const btn = document.getElementById('pageAdminMenuBtn');
      const menu = document.getElementById('pageAdminDropdown');
      if (btn && menu && !btn.contains(e.target) && !menu.contains(e.target)) {
        window.closePageAdminMenu();
      }
    });
    
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') window.closePageAdminMenu();
    });

    // --- REPLACING THE ORIGINAL clc-admin-changed handler with the one above by commenting the old one ---


    function renderMonthSelectors() {
      const container = document.getElementById('monthSelectorContainer');
      container.innerHTML = "";

      availableMonths.forEach(mStr => {
        const [y, m] = mStr.split('-');
        const isCurrentActive = (mStr === activeMonth);
        const btn = document.createElement('button');
        btn.className = isCurrentActive
          ? "px-2.5 py-1 md:px-3.5 md:py-1.5 rounded text-xs md:text-sm font-bold bg-[#007E8A] text-white shadow transition"
          : "px-2.5 py-1 md:px-3.5 md:py-1.5 rounded text-xs md:text-sm font-medium text-slate-600 dark:text-brand-muted hover:text-slate-900 dark:hover:text-white transition";
        btn.innerText = `${parseInt(m, 10)}月總表`;
        btn.dataset.month = mStr; // 右鍵／長按複製短網址用（venue-link-menu.js）
        btn.classList.add('select-none');
        btn.style.webkitTouchCallout = 'none';
        btn.onclick = async () => {
          linkedMonth = null;
          activeMonth = mStr;
          renderMonthSelectors();
          await loadMonthData();
        };
        container.appendChild(btn);
      });
    }

    function switchTimeSlot(slot) {
      activeTimeSlot = slot;
      const btnNight = document.getElementById('btnTimeNight');
      const btnAfternoon = document.getElementById('btnTimeAfternoon');

      if (slot === 'night') {
        btnNight.className = "px-2.5 py-1 md:px-3.5 md:py-1.5 rounded text-xs md:text-sm font-bold bg-[#007E8A] text-white shadow transition";
        btnAfternoon.className = "px-2.5 py-1 md:px-3.5 md:py-1.5 rounded text-xs md:text-sm font-medium text-slate-600 dark:text-brand-muted hover:text-slate-900 dark:hover:text-white transition";
      } else {
        btnAfternoon.className = "px-2.5 py-1 md:px-3.5 md:py-1.5 rounded text-xs md:text-sm font-bold bg-[#007E8A] text-white shadow transition";
        btnNight.className = "px-2.5 py-1 md:px-3.5 md:py-1.5 rounded text-xs md:text-sm font-medium text-slate-600 dark:text-brand-muted hover:text-slate-900 dark:hover:text-white transition";
      }
      updatePageTitle();
      loadCloudVenues();
    }

    function switchLocation(loc) {
      activeLocation = loc;
      const btnChurch = document.getElementById('btnLocChurch');
      const btnAnnex = document.getElementById('btnLocAnnex');

      if (loc === 'church') {
        btnChurch.className = "px-2.5 py-1 md:px-3.5 md:py-1.5 rounded text-xs md:text-sm font-bold bg-[#007E8A] text-white shadow transition";
        btnAnnex.className = "px-2.5 py-1 md:px-3.5 md:py-1.5 rounded text-xs md:text-sm font-medium text-slate-600 dark:text-brand-muted hover:text-slate-900 dark:hover:text-white transition";
      } else {
        btnAnnex.className = "px-2.5 py-1 md:px-3.5 md:py-1.5 rounded text-xs md:text-sm font-bold bg-[#007E8A] text-white shadow transition";
        btnChurch.className = "px-2.5 py-1 md:px-3.5 md:py-1.5 rounded text-xs md:text-sm font-medium text-slate-600 dark:text-brand-muted hover:text-slate-900 dark:hover:text-white transition";
      }
      updatePageTitle();
      loadCloudVenues();
    }

    function updatePageTitle() {
      const title = document.getElementById('currentLocationTitle');
      const locText = (activeLocation === 'church') ? "教會本堂" : "文化路副堂";
      const timeText = (activeTimeSlot === 'night') ? "週六晚上" : "週六下午";
      const mNum = parseInt(activeMonth.split('-')[1], 10);
      title.innerText = `${locText}場地分配 (${timeText} · ${mNum}月總表)`;
    }

    function openCleaningBubble(venueName, cleanRules) {
      document.getElementById('bubbleVenueTitle').innerText = venueName;
      document.getElementById('bubbleContent').innerText = cleanRules || "此空間暫無特殊打掃說明，聚會結束請將桌椅復原並帶走垃圾。";
      document.getElementById('cleaningBubbleModal').classList.remove('hidden');
    }

    function closeCleaningBubble(e) {
      if (e && e.target !== e.currentTarget && e.target.tagName !== 'BUTTON') return;
      document.getElementById('cleaningBubbleModal').classList.add('hidden');
    }

    function handleWysiwygKeyDown(e, el) {
      if (e.key === 'Enter') {
        e.preventDefault();
        el.blur();
      }
    }

    async function handleWysiwygBlur(el, venueName, weekDate, defaultGroup) {
      if (!isAdmin) return;
      // 未修改文字時不要建立覆寫；否則自動休會的 n/a 會被誤寫成永久手動釋出。
      if ((el.innerText || '').trim() === (el.dataset.initialValue || '').trim()) return;
      let rawText = el.innerText || "";
      let cleanText = rawText
        .replace(/#\s*調動/g, '')
        .replace(/★\s*聯合/g, '')
        .replace(/🛑\s*暫停/g, '')
        .replace(/\*倒垃圾[^\n]*/g, '')
        .replace(/[\r\n\t]+/g, '')
        .trim();

      const overrideKey = `${activeTimeSlot}_${activeLocation}_${weekDate}_${venueName}`;
      const normClean = cleanText.replace(/小組$/, '');
      const normDefault = (defaultGroup || '').replace(/小組$/, '');

      // n/a 是「明確釋出此場地」，不可刪除覆寫；否則常態小組會立即回到畫面。
      const pausedBooking = defaultGroup && findGroupBooking(currentGroupName(defaultGroup),
        b => /休會|暫停/.test(String(b.weeks?.[weekDate] || '')));
      if (/^n\s*\/?\s*a$/i.test(cleanText)) {
        cellOverrides[overrideKey] = 'n/a';
      } else if (!cleanText || cleanText === '恢復' || cleanText === 'reset' ||
        (normClean === normDefault && !pausedBooking)) {
        delete cellOverrides[overrideKey];
      } else {
        // 若原登記是「自動核准休會」，管理員仍可指定場地顯示文字。
        cellOverrides[overrideKey] = cleanText;
      }

      try {
        await window.db.collection("system_config").doc(`overrides_${activeMonth}`).set({
          data: cellOverrides,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { mergeFields: ['data', 'updatedAt'] });
        renderContent();
      } catch (err) {
        console.error("即時儲存失敗:", err);
      }
    }

    // 管理員釋出指定週次的單一場地；保留小組名冊及 venue_bookings 正式登記。
    // 使用明確的 n/a 覆寫，重新整理後不會回復為常態預設。
    // 釋出場地：電腦按右鍵、手機長按格子，跳出與 header 相同樣式的小選單（✕ 按鈕已隱藏，只當資料來源）。
    let venueMenu = null, venueSuppressClickUntil = 0;
    function cellReleaseButton(target) {
      return isAdmin ? target.closest?.('td')?.querySelector('button[data-venue][data-week]') : null;
    }
    function closeVenueMenu() { if (venueMenu) { venueMenu.remove(); venueMenu = null; } }
    function showVenueMenu(x, y, btn) {
      closeVenueMenu();
      venueMenu = document.createElement('div');
      venueMenu.className = 'clc-hmenu'; venueMenu.setAttribute('role', 'menu');
      venueMenu.style.width = 'auto'; venueMenu.style.minWidth = '120px';
      const item = (act, label, cls = '') => `<button type="button" role="menuitem" data-act="${act}" class="${cls}" style="display:block;width:100%">${label}</button>`;
      venueMenu.innerHTML = item('brother', '藍色字', 'font-bold !text-blue-600 dark:!text-sky-400')
        + item('sister', '粉紅色字', 'font-bold !text-pink-600 dark:!text-pink-400')
        + item('auto', '自動顏色') + item('release', '刪除');
      venueMenu.addEventListener('click', (e) => {
        const act = e.target.closest('button')?.dataset.act;
        if (!act) return;
        closeVenueMenu();
        if (act === 'release') releaseVenueCell(e, btn);
        else setCellColor(btn, act === 'auto' ? '' : act);
      });
      document.body.appendChild(venueMenu);
      const r = venueMenu.getBoundingClientRect();
      venueMenu.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
      venueMenu.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
      venueMenu.querySelector('button').focus({ preventScroll: true });
      if (navigator.vibrate) navigator.vibrate(10);
    }
    // 電腦：右鍵
    document.addEventListener('contextmenu', (e) => {
      const btn = cellReleaseButton(e.target);
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      if (Date.now() < venueSuppressClickUntil) return; // 手機長按已開過選單
      showVenueMenu(e.clientX, e.clientY, btn);
    }, true);
    // 手機：長按約 550ms
    (() => {
      let press = null;
      const cancel = () => { if (press) { clearTimeout(press.timer); press = null; } };
      document.addEventListener('touchstart', (e) => {
        const btn = cellReleaseButton(e.target);
        if (!btn || e.touches.length !== 1) return;
        const t = e.touches[0];
        cancel();
        press = { x: t.clientX, y: t.clientY, timer: setTimeout(() => {
          if (!press) return;
          venueSuppressClickUntil = Date.now() + 700;
          showVenueMenu(press.x, press.y + 12, btn);
          press = null;
        }, 550) };
      }, { passive: true });
      document.addEventListener('touchmove', (e) => {
        if (press && Math.hypot(e.touches[0].clientX - press.x, e.touches[0].clientY - press.y) > 10) cancel();
      }, { passive: true });
      document.addEventListener('touchend', cancel);
      document.addEventListener('touchcancel', cancel);
    })();
    document.addEventListener('click', (e) => {
      if (Date.now() < venueSuppressClickUntil && !(venueMenu && venueMenu.contains(e.target))) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    // 關閉：點旁邊、Esc、捲動、縮放視窗
    document.addEventListener('pointerdown', (e) => { if (venueMenu && !venueMenu.contains(e.target)) closeVenueMenu(); }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeVenueMenu(); });
    window.addEventListener('scroll', closeVenueMenu, { passive: true });
    window.addEventListener('resize', closeVenueMenu);

    async function setCellColor(button, color) {
      if (!isAdmin || !window.auth?.currentUser) return;
      const { venue, week, text } = button.dataset;
      const key = `${activeTimeSlot}_${activeLocation}_${week}_${venue}`;
      const previous = cellColors[key];
      // 連同文字一起記，格子換成別的名稱後顏色自動失效
      if (color) cellColors[key] = { text, color };
      else delete cellColors[key];
      try {
        await window.db.collection('system_config').doc(`overrides_${activeMonth}`).set({
          colors: cellColors,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { mergeFields: ['colors', 'updatedAt'] });
      } catch (err) {
        if (previous) cellColors[key] = previous;
        else delete cellColors[key];
        console.error('儲存顏色失敗', err);
        alert('儲存顏色失敗，請確認管理員權限與網路連線。');
      }
      renderContent();
    }

    async function releaseVenueCell(e, button) {
      e.preventDefault();
      e.stopPropagation();
      if (!isAdmin || !window.auth?.currentUser) return;
      const venueName = button.dataset.venue;
      const weekDate = button.dataset.week;
      if (!venueName || !weekDate) return;
      const key = `${activeTimeSlot}_${activeLocation}_${weekDate}_${venueName}`;
      const previous = Object.prototype.hasOwnProperty.call(cellOverrides, key)
        ? cellOverrides[key] : undefined;
      button.disabled = true;
      cellOverrides[key] = 'n/a';
      try {
        await window.db.collection('system_config').doc(`overrides_${activeMonth}`).set({
          data: cellOverrides,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        renderContent();
      } catch (err) {
        if (previous === undefined) delete cellOverrides[key];
        else cellOverrides[key] = previous;
        button.disabled = false;
        console.error('釋出場地失敗', err);
        alert('釋出失敗，請確認管理員權限與網路連線。');
        renderContent();
      }
    }

    function handleCellDoubleClick(venueName, weekDate, defaultGroup) {
      if (!isAdmin) return;
      const overrideKey = `${activeTimeSlot}_${activeLocation}_${weekDate}_${venueName}`;
      if (cellOverrides[overrideKey]) {
        if (confirm(`確定要將【${venueName}】在 ${weekDate} 的狀態還原回預設（${defaultGroup || '空空間'}）嗎？`)) {
          delete cellOverrides[overrideKey];
          window.db.collection("system_config").doc(`overrides_${activeMonth}`).set({
            data: cellOverrides,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
          }, { mergeFields: ['data', 'updatedAt'] }).then(() => {
            renderContent();
          });
        }
      }
    }

    function formatGroupName(name, picked) {
      if (!name || name === 'n/a') return '<span class="text-slate-400 dark:text-slate-500 font-normal text-xs md:text-sm">n/a</span>';
      if (name.includes('休會')) return '<span class="text-slate-400 dark:text-slate-500 text-[11px] md:text-xs leading-tight block font-semibold">休會<br>釋出</span>';
      
      let colorClass = "text-slate-800 dark:text-white";
      if (picked === 'brother' || (!picked && isBrotherGroup(name))) {
        colorClass = "text-blue-600 dark:text-sky-400";
      } else if (picked === 'sister' || isSisterGroup(name)) {
        colorClass = "text-pink-600 dark:text-pink-400";
      }

      if (name.includes('+')) {
        const joint = picked ? colorClass : 'text-emerald-600 dark:text-emerald-400';
        const parts = name.split('+');
        return `<div class="leading-tight">
                  <div class="text-[14px] sm:text-base md:text-lg font-black ${joint} tracking-tight">${parts[0]}+</div>
                  <div class="text-[14px] sm:text-base md:text-lg font-black ${joint} tracking-tight">${parts[1]}</div>
                </div>`;
      }

      if (name.endsWith('小組')) {
        const prefix = name.replace('小組', '');
        return `<div class="leading-tight">
                  <div class="text-[15px] sm:text-base md:text-lg font-black tracking-tight ${colorClass}">${prefix}</div>
                  <div class="text-[10px] sm:text-[11px] md:text-xs font-semibold text-slate-500 dark:text-slate-400">小組</div>
                </div>`;
      }
      return `<div class="leading-tight text-[15px] sm:text-base md:text-base font-bold ${colorClass}">${name}</div>`;
    }

    function getCurrentTargetWeekDate(weeks) {
      const nowStr = window.clcToday().slice(5).replace("-", "/");

      for (let i = 0; i < weeks.length; i++) {
        if (weeks[i].date >= nowStr) return weeks[i].date;
      }
      return weeks.length > 0 ? weeks[weeks.length - 1].date : "";
    }

    function getGarbageDutyForWeek(monthStr, dateStr) {
      if (activeTimeSlot !== 'night' || activeLocation !== 'church') return null;

      if (cloudGarbageDuty[monthStr] && cloudGarbageDuty[monthStr][dateStr]) {
        return cloudGarbageDuty[monthStr][dateStr];
      }

      if (AUTO_GARBAGE_TIMELINE[monthStr] && AUTO_GARBAGE_TIMELINE[monthStr][dateStr]) {
        return AUTO_GARBAGE_TIMELINE[monthStr][dateStr];
      }

      return null;
    }

    function renderGarbageDutyBar() {
      const bar = document.getElementById('garbageDutyBar');
      const listText = document.getElementById('garbageDutyListText');

      if (activeTimeSlot !== 'night' || activeLocation !== 'church') {
        bar.classList.add('hidden');
        return;
      }

      bar.classList.remove('hidden');
      const weeks = getActiveMonthWeeks();
      const dutyItems = [];

      weeks.forEach(w => {
        if (!w.isPaused) {
          const dutyGroup = getGarbageDutyForWeek(activeMonth, w.date);
          if (dutyGroup) {
            const dutyName = isUpcomingDate(w.date) ? currentGroupName(dutyGroup) : dutyGroup;
            dutyItems.push(`<span class="inline-flex items-center"><span class="text-slate-400 font-normal mr-1">${w.date}:</span><span class="text-blue-600 dark:text-sky-400">${dutyName}</span></span>`);
          }
        }
      });

      listText.innerHTML = dutyItems.join('<span class="text-slate-400 font-normal">｜</span>') || "暫無排程";
    }

