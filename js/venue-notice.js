/* venue.html：覆寫存檔、公告、休會月份、發布通知。一般 script（非 module），載入順序不能換。 */
    let currentGlobalNote = "";

    async function loadCloudOverrides() {
      try {
        const doc = await window.db.collection("system_config").doc(`overrides_${activeMonth}`).get();
        if (doc.exists) {
          if (doc.data().data) {
            cellOverrides = doc.data().data;
            
            let dirtyFound = false;
            for (const key of Object.keys(cellOverrides)) {
              const val = cellOverrides[key];
              if (typeof val === 'string' && (val.includes('調動') || val.includes('#'))) {
                delete cellOverrides[key];
                dirtyFound = true;
              }
            }
            if (dirtyFound) {
              await window.db.collection("system_config").doc(`overrides_${activeMonth}`).set({
                data: cellOverrides,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
              }, { merge: true });
            }
          } else {
            cellOverrides = {};
          }

          // 讀取全月備註
          currentGlobalNote = doc.data().globalNote || "";
          cellColors = doc.data().colors || {};
        } else {
          cellOverrides = {};
          cellColors = {};
          currentGlobalNote = "";
        }
      } catch (e) {
        cellOverrides = {};
        cellColors = {};
        currentGlobalNote = "";
      }
      renderGlobalNote();
      await loadVenueAnnouncement();
    }

    let venueAnnouncementValue = '';
    let venueAnnouncementMonth;
    let editingAnnouncementMonth;

    async function loadVenueAnnouncement() {
      const month = activeMonth;
      try {
        const snap = await window.db.collection('system_config').doc(`announcement_${month}`).get();
        venueAnnouncementValue = snap.exists ? (snap.data().text || '') : '';
      } catch (error) {
        console.error('公告讀取失敗', error);
        venueAnnouncementValue = '';
      }
      venueAnnouncementMonth = month;
      renderVenueAnnouncement();
    }

    function renderVenueAnnouncement() {
      if (!isAdmin || editingAnnouncementMonth !== activeMonth) editingAnnouncementMonth = undefined;
      const editing = Boolean(editingAnnouncementMonth);
      const loaded = venueAnnouncementMonth === activeMonth;
      const hasText = loaded && Boolean(venueAnnouncementValue.trim());
      const text = document.getElementById('announcementText');
      text.textContent = hasText ? venueAnnouncementValue : '';
      text.classList.toggle('hidden', editing);
      document.getElementById('venueAnnouncement').classList.toggle('hidden', !hasText && !editing);
      document.getElementById('announcementEditor').classList.toggle('hidden', !editing);
      document.getElementById('announcementEditBtn').classList.toggle('hidden', !isAdmin || editing);
      document.getElementById('announcementAddBtn').classList.toggle('hidden', !isAdmin || !loaded || hasText || editing);
    }

    window.editVenueAnnouncement = function() {
      if (!isAdmin || venueAnnouncementMonth !== activeMonth) return;
      editingAnnouncementMonth = activeMonth;
      const input = document.getElementById('announcementInput');
      input.value = venueAnnouncementValue;
      renderVenueAnnouncement();
      input.focus();
    };

    window.cancelVenueAnnouncement = function() {
      editingAnnouncementMonth = undefined;
      renderVenueAnnouncement();
      const buttonId = venueAnnouncementValue.trim() ? 'announcementEditBtn' : 'announcementAddBtn';
      document.getElementById(buttonId).focus();
    };

    window.saveVenueAnnouncement = async function(event) {
      event.preventDefault();
      const month = editingAnnouncementMonth;
      if (!isAdmin || !month || month !== activeMonth) return;
      const form = event.currentTarget;
      const input = document.getElementById('announcementInput');
      const text = input.value.trim();
      const buttons = form.querySelectorAll('button');
      buttons.forEach(button => { button.disabled = true; });
      input.readOnly = true;
      try {
        await window.db.collection('system_config').doc(`announcement_${month}`).set({
          text,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, {merge: true});
        if (month === activeMonth) {
          venueAnnouncementValue = text;
          window.cancelVenueAnnouncement();
        }
      } catch (error) {
        console.error('公告儲存失敗', error);
        alert('公告儲存失敗，請檢查權限與連線。');
      } finally {
        buttons.forEach(button => { button.disabled = false; });
        input.readOnly = false;
      }
    };

    function renderGlobalNote() {
      const container = document.getElementById('globalNoteContainer');
      const display = document.getElementById('globalNoteDisplay');
      if (!container || !display) return;

      display.innerText = currentGlobalNote;

      // 需求：如果沒有輸入就不用顯示（無論是否為管理員）
      if (currentGlobalNote.trim() !== "") {
        container.classList.remove('hidden');
      } else {
        container.classList.add('hidden');
      }
    }

    function toggleGlobalNoteEdit(open) {
      document.getElementById('globalNoteContainer').classList.toggle('hidden', open);
      document.getElementById('globalNoteEditBox').classList.toggle('hidden', !open);
      if (open) {
        document.getElementById('globalNoteInput').value = currentGlobalNote;
        document.getElementById('globalNoteInput').focus();
      } else {
        renderGlobalNote();
      }
    }

    async function saveGlobalNote() {
      const btn = document.getElementById('saveGlobalNoteBtn');
      const input = document.getElementById('globalNoteInput').value.trim();
      
      btn.innerText = "儲存中...";
      btn.disabled = true;

      try {
        await window.db.collection("system_config").doc(`overrides_${activeMonth}`).set({
          globalNote: input,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });

        currentGlobalNote = input;
        toggleGlobalNoteEdit(false);
      } catch (err) {
        console.error("儲存備註失敗:", err);
        alert("儲存失敗，請確認管理員權限！");
      } finally {
        btn.innerHTML = "💾 儲存備註";
        btn.disabled = false;
      }
    }

    async function loadCloudVenues() {
      const docKey = `venues_${activeLocation}_${activeTimeSlot}`;
      let isDirty = false;
      try {
        const doc = await window.db.collection("system_config").doc(docKey).get();
        if (doc.exists && doc.data().list && doc.data().list.length > 0) {
          currentVenuesList = doc.data().list.map(rawItem => {
            const oldName = rawItem.name;
            const hadSharedGroup = !!rawItem.sharedGroup;
            const item = normalizeVenueItem(rawItem);
            if (item.name !== oldName || !hadSharedGroup && item.sharedGroup) {
              isDirty = true;
            }
            return item;
          });
        } else {
          currentVenuesList = (OFFICIAL_SHEET_DEFAULTS[docKey] || []).map(v => normalizeVenueItem(v));
          isDirty = true;
        }
      } catch (e) {
        currentVenuesList = (OFFICIAL_SHEET_DEFAULTS[docKey] || []).map(v => normalizeVenueItem(v));
      }

      if (isDirty && window.isAdmin) {
        try {
          window.db.collection("system_config").doc(docKey).set({
            list: currentVenuesList,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
        } catch (err) {
          console.warn("Auto sync normalized venues to cloud:", err);
        }
      }

      renderContent();
    }

    function refreshVenueMonths() {
      if (!availableMonths.length || loadingMonth) return;
      const previousMonth = activeMonth;
      calculateDynamicMonths();
      renderMonthSelectors();
      if (activeMonth !== previousMonth) return loadMonthData();
    }

    window.addEventListener('clc-config-changed', refreshVenueMonths);

    async function loadMonthData(loadVenues = false) {
      loadingMonth = true;
      renderVenueAnnouncement();
      document.querySelectorAll('#monthSelectorContainer button').forEach(button => { button.disabled = true; });
      try {
        updatePageTitle();
        await loadCloudWeeksConfig();
        holidayWeeksReady = true;
        maybeOpenHolidayFromLink();
        if (loadVenues) await loadCloudVenues();
        await loadCloudOverrides();
        await loadCloudGarbageDuty();
        await loadGroupAliases();
        await fetchMatrixData();
      } finally {
        loadingMonth = false;
        await refreshVenueMonths();
      }
    }

    window.addEventListener('DOMContentLoaded', async () => {
      await window.clcScheduleReady;
      activeMonth = defaultVenueMonth = window.clcVenueMonth();
      calculateDynamicMonths();
      renderMonthSelectors();
      await loadMonthData(true);
      // 短網址 /pm、/v/2701pa 會帶 ?t=afternoon、?l=annex，直接切到該時段與地點。
      const params = new URLSearchParams(location.search);
      if (params.get('t') === 'afternoon') switchTimeSlot('afternoon');
      if (params.get('l') === 'annex') switchLocation('annex');
    });

    // ===== 發布通知（登記通知／確認通知）=====
    const NOTICE_SITE = 'https://clc-ya-portal.pages.dev';
    let noticeTab = 'signup';
    let noticeGenerated = '';

    // 通知一律發「登記目標月」（開放登記後即為下個月），公告也抓該月份。
    let noticeMonth = '';
    let noticeNews = '';

    function buildNotice(tab) {
      const [year, month] = noticeMonth.split('-');
      const m = Number(month);
      const news = noticeNews.trim() || '（本月無特別異動）';
      if (tab === 'signup') {
        const {end} = window.clcRegistrationDates(window.clcShiftMonth(noticeMonth, -1));
        const starred = news.split('\n').map(line => !line.trim() || line.startsWith('⭐️') ? line : '⭐️' + line).join('\n');
        return `【${year}.${m}月 社青江翠小組場地登記】
${starred}

小組長們平安！
📋場地登記：${window.clcDateLabel(end)} 前完成。
${NOTICE_SITE}/signup

📇場地查詢：
${NOTICE_SITE}/venue

***登記如果有問題請直接跟 Darren 聯繫。新版登記原則：若沿用原場地、每週小組皆無異動，可不用填寫！`;
      }
      return `【${year}.${m}月 週六社青教會小組場地分配】
⭐️${m}月小組異動如下：
${news}

週六下午　${NOTICE_SITE}/pm
週六晚上　${NOTICE_SITE}/night

❗提醒大家如果有當週一次性換場地的時候，請記得協調打掃區域，原則上就是維持原本分配的掃區，如果是因為不在教會就要麻煩牧區其他小組代理，謝謝！

🗑️ 弟兄小組標黃色週次負責倒垃圾到B5，請將垃圾集中，22:00 從車庫對面的電梯下B5，垃圾倒完後請小組不要再丟食物垃圾到垃圾桶！

🙏 主會堂小組會一起敬拜，敬拜輪值小組請事先預備歌詞。

*請各小組確實進行環境清潔，如有問題請私 LINE Darren，謝謝大家! 打掃注意事項: https://bit.ly/2Zs7p3J

**特別提醒
「文化路副堂」小組，務必提醒組員：垃圾一定要帶走，不可以留在辦公室垃圾桶喔!!!!

文化路副堂公約：https://bit.ly/3QIDb3C

`;
    }

    function noticeEdited() {
      return document.getElementById('noticeText').value !== noticeGenerated;
    }

    window.switchNoticeTab = function(tab, force) {
      if (!force && tab === noticeTab) return;
      if (!force && noticeEdited() && !confirm('切換分頁會放棄目前的修改，確定嗎？')) return;
      noticeTab = tab;
      noticeGenerated = buildNotice(tab);
      document.getElementById('noticeText').value = noticeGenerated;
      for (const [id, key] of [['noticeTabSignup', 'signup'], ['noticeTabConfirm', 'confirm']]) {
        const on = key === tab;
        document.getElementById(id).className = `flex-1 py-1.5 rounded font-bold ${on ? 'bg-[#007E8A] text-white shadow' : 'text-slate-500 dark:text-brand-muted'}`;
      }
    };

    window.openNoticeDialog = async function() {
      if (!isAdmin) return;
      noticeMonth = window.clcRegistration().targetMonth;
      if (noticeMonth === activeMonth && venueAnnouncementMonth === activeMonth) {
        noticeNews = venueAnnouncementValue;
      } else {
        try {
          const snap = await window.db.collection('system_config').doc(`announcement_${noticeMonth}`).get();
          noticeNews = snap.exists ? (snap.data().text || '') : '';
        } catch (error) {
          console.error('公告讀取失敗', error);
          noticeNews = '';
        }
      }
      window.switchNoticeTab(noticeTab, true);
      document.getElementById('noticeDialog').showModal();
    };

    window.closeNoticeDialog = function() {
      if (noticeEdited() && !confirm('放棄目前的修改？')) return;
      document.getElementById('noticeDialog').close();
    };

    document.getElementById('noticeDialog').addEventListener('cancel', (e) => {
      e.preventDefault();
      window.closeNoticeDialog();
    });

    window.copyNoticeText = async function() {
      const input = document.getElementById('noticeText');
      const btn = document.getElementById('noticeCopyBtn');
      try {
        await navigator.clipboard.writeText(input.value);
      } catch {
        input.select();
        document.execCommand('copy');
      }
      btn.textContent = '已複製 ✓';
      setTimeout(() => { btn.textContent = '複製'; }, 1500);
    };
