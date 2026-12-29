/* signup.html：管理員狀態、登記時間、場地與週次載入。一般 script（非 module），載入順序不能換。 */
    let currentAdminEmail = "";

    const DEFAULT_GUIDELINES_TEXT = `1. 廁所清潔
請不要拖到最後才打掃。負責倒垃圾的小組，需等廁所垃圾清出後才能一併拿去倒，因此請負責清潔廁所的小組務必準時清潔打掃，切勿耽誤到其他小組的清運時間。另外，廁所垃圾桶請靠牆角擺好，垃圾袋塞妥入縫、切勿外露露出一大截。

2. 主會堂排椅子
如果不清楚椅子的對位與擺法，務必先找值班全職同工（漢威）問清楚，切勿自行排妥後、星期日主日崇拜仍得重新排過，徒增人力消耗。

3. 倒垃圾（弟兄小組標黃色週次）
輪值之弟兄小組請於 22:00 後倒垃圾至 B5，直接從車庫對面的電梯下至 B5（無上鎖）。
垃圾拿下去前，請務必先確認：兒主前垃圾桶、廁所垃圾、小組愛宴垃圾均已全數集中拿出來。

⚠️ 垃圾桶專用塑膠袋注意：
• 一般垃圾：紅色新北市專用垃圾袋（75公升）
• 資源回收：大白色塑膠袋

4. 小組愛宴與外盒清理
小組慶生之蛋糕外盒，請務必「提前」丟入垃圾桶，以便讓倒垃圾的小組可以一併拿至 B5 丟棄。若慶生太晚拿出來，倒垃圾小組已清運完畢，則請務必「自行帶回家處理」或「親自拿至 B5 垃圾場丟棄」，切勿直接塞入已清空的垃圾桶中；因體積龐大會直接佔滿整個桶子，等同於沒清一樣。

** 全教會資源回收提醒：
目前江翠可回收物「僅有」：寶特瓶、鐵鋁罐、乾淨紙類。其他如便當盒、外帶咖啡紙杯、飲料杯等紙容器「一律不收」！請各小組丟垃圾時確實做好分類與環境清潔。如有任何問題請私訊 LINE 漢威，謝謝大家！
打掃注意事項：https://bit.ly/2Zs7p3J

*** 文化路副堂特別提醒：
「文化路副堂」小組，聚會完畢後請務必提醒組員：垃圾一定要全數自行帶走，絕對不可留在辦公室垃圾桶內喔！
文化路副堂公約：https://bit.ly/3QIDb3C`;

    let currentGuidelinesText = DEFAULT_GUIDELINES_TEXT;

    const DEFAULT_GROUPS = [
      "CA101.璟佑牧區-稏倫小組", "CA102.璟佑牧區-祐嘉小組", "CA103.璟佑牧區-秉恩小組", "CA104.璟佑牧區-家豪小組",
      "CA201.彥伯牧區-學洋小組", "CA203.彥伯牧區-政憲小組", "CA204.彥伯牧區-佳翰小組", "CA205.彥伯牧區-圻燐小組",
      "CA301.漢威牧區-建宇小組", "CA303.漢威牧區-威勛小組", "CA304.漢威牧區-忠雄小組", "CA308.漢威牧區-書豪小組",
      "DC102.名君牧區-文雅小組", "DC103.名君牧區-盈汝小組", "DC105.名君牧區-之穎小組", "DC106.名君牧區-薏芳小組", "DC107.名君牧區-秀華小組",
      "DC201.奕芬牧區-芷萍小組", "DC202.奕芬牧區-沛澄小組", "DC203.奕芬牧區-家慈小組", "DC204.奕芬牧區-紀如小組", "DC205.奕芬牧區-奕芬小組",
      "DD201.淑珠牧區-淑珠小組", "DD202.淑珠牧區-鄭瑜小組", "DD203.淑珠牧區-薏翎小組",
      "DE102.欣芳牧區-宜君小組", "DE103.欣芳牧區-宇新小組", "DE104.欣芳牧區-莛雅小組", "DE105.欣芳牧區-婉萱小組", "DE106.欣芳牧區-霈縈小組",
      "DE201.莛喻牧區-雅慧小組", "DE202.莛喻牧區-雅惠小組", "DE204.莛喻牧區-才瑋小組"
    ];

    // ★ 需求 1：主會堂括弧內名稱同步更新 ★
    const GROUP_PRESETS = {
      "政憲小組": { time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "餐廳(區1)", slot: "afternoon" },
      "秉恩小組": { time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "餐廳(區2)", slot: "afternoon" },
      "鄭瑜小組": { time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "幼幼教室", slot: "afternoon" },
      "薏翎小組": { time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "圖書室", slot: "afternoon" },
      "盈汝小組": { time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "兒主(前)", slot: "afternoon" },
      "珮玲小組": { time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "兒主(後)", slot: "afternoon" },
      "莛雅小組": { time: "週六下午 (16:00~18:00)", loc: "教會本堂", venue: "小組長辦公室", slot: "afternoon" },
      "雅慧小組": { time: "週六下午 (16:00~18:00)", loc: "文化路副堂", venue: "沙發(靠窗)", slot: "afternoon" },
      "威勛小組": { time: "週六下午 (16:00~18:00)", loc: "文化路副堂", venue: "教室(前)", slot: "afternoon" },
      "婉萱小組": { time: "週六下午 (16:00~18:00)", loc: "文化路副堂", venue: "交誼廳", slot: "afternoon" },
      "沛澄小組": { time: "週六下午 (16:00~18:00)", loc: "文化路副堂", venue: "會議室", slot: "afternoon" },
      "之穎小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "幼幼教室", slot: "night" },
      "淑珠小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "圖書室", slot: "night" },
      "薏芳小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "親子室(大)", slot: "night" },
      "才瑋小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "親子室(小)", slot: "night" },
      "雅惠小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "講員休息室", slot: "night" },
      "文雅小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "交誼廳", slot: "night" },
      "建宇小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "兒主(前)", slot: "night" },
      "忠雄小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "兒主(後)", slot: "night" },
      "霈縈小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "小組長辦公室", slot: "night" },
      "稏倫小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "主會堂(控台前)", slot: "night" },
      "祐嘉小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "主會堂(後段前)", slot: "night" },
      "家慈小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "大倉庫", slot: "night" },
      "學洋小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "餐廳(區1)", slot: "night" },
      "圻燐小組": { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "餐廳(區2)", slot: "night" },
      "宜君小組": { time: "週六晚上 (20:00~22:00)", loc: "文化路副堂", venue: "教室(前)", slot: "night" },
      "佳翰小組": { time: "週六晚上 (20:00~22:00)", loc: "文化路副堂", venue: "會議室", slot: "night" }
    };

    let targetMonth = window.clcRegistration().targetMonth;
    const venuePresets = window.clcVenuePresets;
    let signupVenueConfigs = {};
    let signupPresetsReady = false;
    function getSignupPreset(fullGroupId) {
      const short = venuePresets.short(fullGroupId);
      const registered = venuePresets.select(window.liveSignupRegistry || [], fullGroupId);
      const fallback = GROUP_PRESETS[short] || { time: "週六晚上 (20:00~22:00)", loc: "教會本堂", venue: "常態空間", slot: "night" };
      // A roster entry explicitly without a venue is never replaced by a hard-coded preset.
      return venuePresets.resolve(registered || { ...fallback, fullName: fullGroupId, shortName: short }, signupVenueConfigs);
    }
    function groupHasPreset(fullGroupId) {
      return venuePresets.fixed(getSignupPreset(fullGroupId).venue);
    }
    let currentPreset = null;
    let hasConfirmedGuidelines = false;

    // 與 venue.html 相同的待審條件；登出或停用時解除監聽。
    let signupPendingUnsubscribe = null;
    function stopSignupPendingBadge() {
      if (signupPendingUnsubscribe) {
        signupPendingUnsubscribe();
        signupPendingUnsubscribe = null;
      }
      const badge = document.getElementById('pendingBadgeSmall');
      if (badge) {
        badge.textContent = '0';
        badge.classList.add('hidden');
      }
    }
    function startSignupPendingBadge() {
      stopSignupPendingBadge();
      if (!window.isAdmin && !window.isViewer) return;
      signupPendingUnsubscribe = window.db.collection('venue_bookings')
        .where('month', '==', targetMonth).onSnapshot(snapshot => {
          const count = snapshot.docs.filter(doc => {
            const booking = doc.data();
            return booking.hasChanges === true && booking.approved !== true;
          }).length;
          const badge = document.getElementById('pendingBadgeSmall');
          if (badge) {
            badge.textContent = String(count);
            badge.classList.toggle('hidden', count === 0);
          }
        }, err => {
          console.warn('讀取登記頁待審件數失敗:', err);
          stopSignupPendingBadge();
        });
    }

    // 監聽來自共用 Header 的全域管理員狀態
    window.addEventListener('clc-admin-changed', (e) => {
      isAdmin = e.detail.isAdmin;
      currentAdminEmail = e.detail.email;
      const badge = document.getElementById('adminBadgeTag');
      const editBtn = document.getElementById('adminEditNoticeBtn');
      if (badge) badge.classList.toggle('hidden', !isAdmin);
      if (editBtn) editBtn.classList.toggle('hidden', !isAdmin);
      checkRegistrationTimeWindow();
      applyBookingWeekPauses();
      
      // ★ 同步右上角管理選單顯示狀態
      const pageAdminMenuContainer = document.getElementById('pageAdminMenuContainer');
      if (pageAdminMenuContainer) {
        pageAdminMenuContainer.classList.toggle('hidden', !(e.detail.canView ?? isAdmin));
        if (!(e.detail.canView ?? isAdmin)) closePageAdminMenu();
      }
      if (e.detail.canView ?? isAdmin) startSignupPendingBadge();
      else stopSignupPendingBadge();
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

    window.addEventListener('DOMContentLoaded', () => {
      if (window.isAdmin || window.isViewer) {
        const pageAdminMenuContainer = document.getElementById('pageAdminMenuContainer');
        if (pageAdminMenuContainer) pageAdminMenuContainer.classList.remove('hidden');
        startSignupPendingBadge();
      }
    });


    // 監聽全域登記日期變更
    window.addEventListener('clc-config-changed', checkRegistrationTimeWindow);

    function checkRegistrationTimeWindow() {
      const {start, end, isOpen, targetMonth: scheduledMonth} = window.clcRegistration();
      const desc = document.getElementById('lockedNoticeDesc');
      desc.textContent = `${window.clcDateLabel(start)} 至 ${window.clcDateLabel(end)} 開放登記。未填報的小組將依官方常態預設排入。`;
      const needsRefresh = scheduledMonth !== targetMonth;
      document.getElementById('signupScheduleRefresh').classList.toggle('hidden', !needsRefresh);
      document.getElementById('lockedNoticeTitle').textContent = needsRefresh ? '登記月份已更新' : '目前非小組登記時間';

      const lockedCard = document.getElementById('lockedNoticeCard');
      const guidelinesCard = document.getElementById('guidelinesNoticeCard');
      const formCard = document.getElementById('bookingFormCard');

      if (needsRefresh || (!isOpen && !isAdmin)) {
        lockedCard.classList.remove('hidden');
        guidelinesCard.classList.add('hidden');
        formCard.classList.add('hidden');
      } else {
        lockedCard.classList.add('hidden');
        guidelinesCard.classList.remove('hidden');
        if (hasConfirmedGuidelines) {
          formCard.classList.remove('hidden');
        }
      }
    }

    async function loadNoticeGuidelines() {
      try {
        const doc = await window.db.collection("system_config").doc("notice_guidelines").get();
        if (doc.exists && doc.data().content) {
          currentGuidelinesText = doc.data().content;
        }
      } catch (e) {
        console.warn("使用預設公約須知");
      }
      renderNoticeDisplay();
    }

    function renderNoticeDisplay() {
      const container = document.getElementById('noticeDisplayArea');
      let formattedHtml = currentGuidelinesText
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/\n\n/g, '<div class="my-3"></div>')
        .replace(/\n/g, '<br>')
        .replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer" class="text-[#007E8A] dark:text-[#2DD4BF] underline font-bold break-all inline-flex items-center">$1 ↗</a>');

      container.innerHTML = `
        <div class="p-3.5 sm:p-4 rounded-xl bg-slate-100/70 dark:bg-[#161924] border border-slate-200 dark:border-white/5 space-y-2">
          ${formattedHtml}
        </div>
      `;
    }

    function toggleEditNoticeMode(isEdit) {
      document.getElementById('noticeDisplayArea').classList.toggle('hidden', isEdit);
      document.getElementById('agreeNoticeActionBox').classList.toggle('hidden', isEdit);
      document.getElementById('noticeEditArea').classList.toggle('hidden', !isEdit);
      if (isEdit) {
        document.getElementById('noticeEditTextarea').value = currentGuidelinesText;
      }
    }

    async function saveNoticeGuidelines() {
      const newText = document.getElementById('noticeEditTextarea').value.trim();
      if (!newText) {
        alert("公約內容不可為空！");
        return;
      }

      try {
        await window.db.collection("system_config").doc("notice_guidelines").set({
          content: newText,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        currentGuidelinesText = newText;
        renderNoticeDisplay();
        toggleEditNoticeMode(false);
        alert("✅ 教會使用公約已成功儲存並同步！");
      } catch (err) {
        console.error(err);
        alert("儲存公約失敗，請確認管理員權限與網路連線。");
      }
    }

    function confirmReadNotice() {
      hasConfirmedGuidelines = true;
      const formCard = document.getElementById('bookingFormCard');
      formCard.classList.remove('hidden');

      const agreeBtn = document.getElementById('agreeNoticeBtn');
      agreeBtn.innerHTML = "<span>✓ 您已完成公約閱讀確認</span>";
      agreeBtn.className = "w-full py-2.5 rounded-xl bg-emerald-600/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-xs font-bold cursor-default flex items-center justify-center";
      agreeBtn.disabled = true;

      formCard.scrollIntoView({ behavior: 'smooth' });
    }

    function initGroupsDropdown() {
      const zones = {};
      const sourceGroups = window.liveSignupGroups || DEFAULT_GROUPS;
      sourceGroups.forEach(fullName => {
        const match = fullName.match(/^[A-Z0-9]+\.([^-]+)-(.+)$/);
        const zoneName = match && match[1] ? match[1] : "社青小組";
        if (!zones[zoneName]) zones[zoneName] = [];
        zones[zoneName].push(fullName);
      });

      const select = document.getElementById('groupSelect');
      const selected = select.value;
      select.innerHTML = '<option value="">-- 請先選擇您的小組 --</option>';

      Object.keys(zones).forEach(zone => {
        const optgroup = document.createElement('optgroup');
        optgroup.label = zone;
        zones[zone].forEach(item => {
          const opt = document.createElement('option');
          opt.value = item;
          opt.textContent = item;
          optgroup.appendChild(opt);
        });
        select.appendChild(optgroup);
      });
      if (sourceGroups.includes(selected)) select.value = selected;
    }

    function loadSignupGroupRegistry() {
      const select = document.getElementById('groupSelect');
      select.disabled = true;
      return new Promise(resolve => {
        // One query snapshot keeps the roster and venue documents in sync, including atomic admin writes.
        window.db.collection('system_config')
          .where(firebase.firestore.FieldPath.documentId(), 'in', ['groups_registry', ...venuePresets.keys])
          .onSnapshot({ includeMetadataChanges: true }, snapshot => {
            if (snapshot.metadata.fromCache) return; // Do not classify groups using stale offline defaults.
            const previous = select.value;
            const previousPreset = previous && signupPresetsReady ? JSON.stringify(getSignupPreset(previous)) : null;
            const byId = new Map(snapshot.docs.map(doc => [doc.id, doc]));
            const roster = byId.get('groups_registry')?.data()?.list;
            const nextGroups = Array.isArray(roster) ? roster.map(g => g.fullName || g.id || g.name || '').filter(Boolean) : DEFAULT_GROUPS;
            const namesChanged = JSON.stringify(window.liveSignupGroups || DEFAULT_GROUPS) !== JSON.stringify(nextGroups);
            window.liveSignupRegistry = Array.isArray(roster) ? roster : [];
            window.liveSignupGroups = nextGroups;
            signupVenueConfigs = venuePresets.configLists(venuePresets.keys.map(key => byId.get(key)));
            if (namesChanged) initGroupsDropdown();
            signupPresetsReady = true;
            select.disabled = false;
            if (previous && (!select.value || previousPreset !== JSON.stringify(getSignupPreset(previous)))) {
              handleGroupChange(!!select.value);
            }
            resolve();
          }, error => {
            console.error('場地設定讀取失敗', error);
            signupPresetsReady = false;
            select.disabled = true;
            alert('無法取得最新小組場地設定，請重新整理後再登記。');
            resolve();
          });
      });
    }
    let bookingWeekSettings = new Map();
    let bookingWeeksReady = false;

    function applyBookingWeekPauses() {
      for (const card of document.querySelectorAll('#dynamicWeeksContainer [data-week-date]')) {
        const week = bookingWeekSettings.get(card.dataset.weekDate);
        const isPaused = week?.isPaused === true;
        card.toggleAttribute('data-paused', isPaused);
        const notice = card.querySelector('[data-week-notice]');
        const editable = window.isAdmin && bookingWeeksReady;
        notice.contentEditable = editable && !notice.dataset.saving ? 'plaintext-only' : 'false';
        const reason = week?.reason?.trim();
        const defaultText = isPaused
          ? (reason && reason !== '小組暫停' ? `小組暫停｜${reason}` : '小組暫停')
          : (reason && !['正常聚會', '小組暫停'].includes(reason) ? reason : '');
        if (document.activeElement !== notice && !notice.dataset.saving) {
          notice.textContent = week?.signupNotice ?? defaultText;
        }
        notice.hidden = !editable && !notice.textContent;
        notice.classList.toggle('text-rose-600', isPaused);
        notice.classList.toggle('dark:text-rose-400', isPaused);
      }
    }

    function watchBookingWeekPauses() {
      window.db.collection('system_config').doc(`weeks_${targetMonth}`).onSnapshot(snapshot => {
        const weeks = snapshot.data()?.weeks;
        bookingWeekSettings = new Map((Array.isArray(weeks) ? weeks : [])
          .filter(week => week?.date)
          .map(week => [week.date, week]));
        bookingWeeksReady = true;
        applyBookingWeekPauses();
      }, error => {
        bookingWeeksReady = false;
        applyBookingWeekPauses();
        console.warn('無法讀取休會設定', error);
      });
    }

    function handleSignupWeekNoticeKey(event) {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        event.currentTarget.blur();
      }
    }

    async function saveSignupWeekNotice(notice) {
      if (!window.isAdmin || !bookingWeeksReady || notice.dataset.saving) return;
      const signupNotice = notice.innerText.trim();
      if (signupNotice === notice.dataset.original?.trim()) return;
      const weekDate = notice.closest('[data-week-date]').dataset.weekDate;
      const defaults = window.clcSaturdayWeeks(targetMonth);
      const defaultWeek = defaults.find(week => week.date === weekDate);
      if (!defaultWeek) return;
      const ref = window.db.collection('system_config').doc(`weeks_${targetMonth}`);

      notice.dataset.saving = 'true';
      notice.contentEditable = 'false';
      try {
        await window.db.runTransaction(async transaction => {
          const snapshot = await transaction.get(ref);
          const existing = snapshot.data()?.weeks;
          const weeks = Array.isArray(existing) && existing.length ? existing.slice() : defaults;
          const index = weeks.findIndex(week => week.date === weekDate);
          if (index === -1) {
            weeks.push({...defaultWeek, signupNotice});
            weeks.sort((a, b) => a.date.localeCompare(b.date));
          } else {
            weeks[index] = {...weeks[index], signupNotice};
          }
          transaction.set(ref, {weeks, updatedAt: firebase.firestore.FieldValue.serverTimestamp()}, {merge: true});
        });
      } catch (error) {
        console.warn('儲存本週說明失敗', error);
        alert('本週說明未儲存，請確認網路連線後再試一次。');
      } finally {
        delete notice.dataset.saving;
        applyBookingWeekPauses();
      }
    }

