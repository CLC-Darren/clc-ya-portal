/* signup.html：登記表單送出與檢查。一般 script（非 module），載入順序不能換。 */
    // ★ 需求 3：移除獨立的「聯合聚會」，統一作為申請調動/異動處理 ★
    function renderBookingWeeks() {
      const container = document.getElementById('dynamicWeeksContainer');
      container.innerHTML = "";
      const weeks = window.clcSaturdayWeeks(targetMonth);

      const onlyRequest = !!document.getElementById('groupSelect').value && !groupHasPreset(document.getElementById('groupSelect').value);
      weeks.forEach(w => {
        const key = w.date.replace('/', '');
        const card = document.createElement('div');
        card.dataset.weekDate = w.date;
        card.className = "p-3 rounded-xl bg-slate-50 dark:bg-[#161924] border border-slate-300 dark:border-brand-border space-y-1.5";
        card.innerHTML = `
          <div class="flex items-center justify-between">
            <span class="font-extrabold text-xs text-slate-800 dark:text-white">${w.title}</span>
            ${onlyRequest ? `<label data-week-controls class="flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400"><input type="checkbox" id="request_${key}" onchange="toggleRequestWeek('${key}')" class="w-4 h-4 accent-teal-600">申請此週</label>` : ''}
            <select data-week-controls id="status_${key}" onchange="toggleWeekCustomInput('${key}')" class="bg-white dark:bg-[#11131B] border border-slate-300 dark:border-brand-border rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200 font-bold focus:outline-none">
              ${onlyRequest ? '<option value="申請調動">申請異動／申請場地</option>' : `
              <option value="正常聚會" selected>正常聚會 (依預設時段與場地)</option>
              <option value="不申請">本週不申請場地</option>
              <option value="小組休會">小組休會 (直接釋出場地，免審核)</option>
              <option value="申請調動">申請調動／申請場地（填寫週次與場地）</option>`}
            </select>
          </div>
          <div data-week-notice hidden aria-label="本週說明" class="whitespace-pre-wrap break-words text-xs font-bold rounded focus:outline-none focus:ring-1 focus:ring-teal-500"
            onfocus="this.dataset.original = this.innerText" onblur="saveSignupWeekNotice(this)"
            onkeydown="handleSignupWeekNoticeKey(event)"></div>
          <!-- 需求 3：小組異動申請 底下格子提示與說明引導 -->
          <div data-week-controls id="customBox_${key}" class="hidden pt-2 space-y-1">
            <div class="text-[11px] font-bold text-amber-600 dark:text-amber-400 flex items-center">
              <span>⚠️ 請具體說明申請日期、場地、時段及用途：</span>
            </div>
            <input type="text" id="customInput_${key}" placeholder="例如：改至週六下午 16:00 / 需借用大投影設備 / 與某小組聯合聚會" class="w-full bg-white dark:bg-[#11131B] border border-amber-500/60 focus:border-amber-500 rounded-lg px-3 py-1.5 text-xs text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none">
          </div>
        `;
        container.appendChild(card);
      });
      applyBookingWeekPauses();
    }

    function toggleRequestWeek(key) {
      const checked = document.getElementById(`request_${key}`)?.checked;
      const box = document.getElementById(`customBox_${key}`);
      const input = document.getElementById(`customInput_${key}`);
      if(box) box.classList.toggle('hidden', !checked);
      if(!checked && input) input.value='';
      if(checked && input) input.focus();
    }

    function toggleWeekCustomInput(key) {
      signupMatchedRequests.delete(key);
      updatePresetMatchNotice();
      const selectVal = document.getElementById(`status_${key}`).value;
      const customBox = document.getElementById(`customBox_${key}`);
      const inputEl = document.getElementById(`customInput_${key}`);

      if (selectVal === "申請調動") {
        customBox.classList.remove('hidden');
        if (!inputEl.value) inputEl.value = "";
        inputEl.focus();
      } else {
        // 需求 2：小組休會免填寫說明，直接隱藏
        customBox.classList.add('hidden');
        inputEl.value = "";
      }
    }

    let signupGroupLoad = 0;
    const signupMatchedRequests = new Map();
    function updatePresetMatchNotice() {
      document.getElementById('presetMatchNotice')?.classList.toggle('hidden', signupMatchedRequests.size === 0);
    }
    function handleGroupChange(preserveDraft = false) {
      const fullGroupId = document.getElementById('groupSelect').value;
      const infoCard = document.getElementById('defaultInfoCard');
      const loadId = preserveDraft ? signupGroupLoad : ++signupGroupLoad;
      const draft = preserveDraft ? window.clcSaturdayWeeks(targetMonth).map(w => {
        const key = w.date.replace('/', '');
        const status = document.getElementById(`status_${key}`)?.value;
        const request = document.getElementById(`request_${key}`);
        return [w.date, key, request && !request.checked ? '不申請' : status, document.getElementById(`customInput_${key}`)?.value || ''];
      }) : [];
      if (!preserveDraft) {
        document.getElementById('bookingNote').value = '';
        signupMatchedRequests.clear();
        updatePresetMatchNotice();
      }

      if (!fullGroupId) {
        infoCard.classList.add('hidden');
        currentPreset = null;
        document.getElementById('newVenueRequestNotice').classList.add('hidden');
        return;
      }

      const needsVenueRequest = !groupHasPreset(fullGroupId);
      document.getElementById('newVenueRequestNotice').classList.toggle('hidden',!needsVenueRequest);
      currentPreset = getSignupPreset(fullGroupId);

      document.getElementById('presetCategoryBadge').innerText = (currentPreset.slot === 'afternoon') ? '☀️ 週六下午小組' : '🌙 週六晚上小組';
      document.getElementById('presetTimeText').innerText = currentPreset.time;
      document.getElementById('presetVenueText').innerText = `${currentPreset.loc} · ${currentPreset.venue}`;
      infoCard.classList.toggle('hidden', needsVenueRequest);

      renderBookingWeeks(); // 切換小組時清除上一小組的週次與申請欄位
      if (needsVenueRequest) {
        (window.clcSaturdayWeeks(targetMonth)).forEach(w=>{
          const el=document.getElementById(`status_${w.date.replace('/','')}`);
          if(el) el.value='申請調動';
        });
      }
      if (preserveDraft) {
        for (const [date, key, draftStatus, draftValue] of draft) {
          const statusEl = document.getElementById(`status_${key}`);
          const request = document.getElementById(`request_${key}`);
          const input = document.getElementById(`customInput_${key}`);
          const box = document.getElementById(`customBox_${key}`);
          if (!statusEl || !draftStatus) continue;
          let status = draftStatus, value = draftValue;
          // Keep the original text until submission, so a second preset change can restore it.
          const original = signupMatchedRequests.get(key);
          if (status === '正常聚會' && original) { status = '申請調動'; value = original; }
          if (!needsVenueRequest && status === '申請調動' && venuePresets.matchesCurrentRequest(value, date, currentPreset)) {
            signupMatchedRequests.set(key, value);
            status = '正常聚會'; value = '';
          } else signupMatchedRequests.delete(key);
          if (request) request.checked = status === '申請調動';
          else statusEl.value = status;
          input.value = status === '申請調動' ? value : '';
          box.classList.toggle('hidden', status !== '申請調動');
        }
        updatePresetMatchNotice();
        return;
      }
      window.db.collection("venue_bookings").doc(`${targetMonth}_${fullGroupId}`).get().then(doc => {
        if (loadId !== signupGroupLoad || fullGroupId !== document.getElementById('groupSelect').value) return;
        const needsVenueRequest = !groupHasPreset(fullGroupId);
        if (doc.exists) {
          const data = doc.data();
          const weeks = window.clcSaturdayWeeks(targetMonth);
          if (data.weeks) {
            weeks.forEach(w => {
              const key = w.date.replace('/', '');
              const statusEl = document.getElementById(`status_${key}`);
              const inputEl = document.getElementById(`customInput_${key}`);
              const customBox = document.getElementById(`customBox_${key}`);
              
              if (data.weeks[w.date]) {
                const recorded = data.weeks[w.date];
                if (needsVenueRequest) {
                  const reqEl = document.getElementById(`request_${key}`);
                  const applied = recorded !== '未申請' && recorded !== '不申請' && recorded !== '正常聚會' && !recorded.includes('休會');
                  if(reqEl) reqEl.checked = applied;
                  statusEl.value = '申請調動';
                  inputEl.value = applied ? recorded : '';
                  customBox.classList.toggle('hidden', !applied);
                } else if (["正常聚會", "未申請", "不申請"].includes(recorded)) {
                  statusEl.value = recorded === "正常聚會" ? "正常聚會" : "不申請";
                  customBox.classList.add('hidden');
                } else if (venuePresets.matchesCurrentRequest(recorded, w.date, currentPreset)) {
                  // Same request as the newly assigned fixed room: no change is needed.
                  signupMatchedRequests.set(key, recorded);
                  statusEl.value = "正常聚會";
                  inputEl.value = '';
                  customBox.classList.add('hidden');
                } else {
                  statusEl.value = recorded.includes("休會") ? "小組休會" : "申請調動";
                  inputEl.value = recorded;
                  customBox.classList.remove('hidden');
                }
              }
            });
          }
          if (data.note) document.getElementById('bookingNote').value = data.note;
        }
        updatePresetMatchNotice();
      });
    }

    async function submitBooking() {
      const schedule = window.clcRegistration();
      if (schedule.targetMonth !== targetMonth || (!schedule.isOpen && !isAdmin)) {
        checkRegistrationTimeWindow();
        return;
      }
      const fullGroupId = document.getElementById('groupSelect').value;
      if (!fullGroupId) {
        alert("請先選擇您所屬的小組！");
        return;
      }

      if (!signupPresetsReady) {
        alert('小組場地設定尚未同步，請重新整理後再送出。');
        return;
      }
      if (!bookingWeeksReady) {
        alert('休會設定尚未載入，請稍候或重新整理後再送出。');
        return;
      }

      const isNewVenueRequest = !groupHasPreset(fullGroupId);
      const note = document.getElementById('bookingNote').value.trim();
      const weeksData = {};
      let hasChanges = false;
      let hasPendingReview = false;
      const weeks = window.clcSaturdayWeeks(targetMonth);

      for (let i = 0; i < weeks.length; i++) {
        const w = weeks[i];
        if (bookingWeekSettings.get(w.date)?.isPaused === true) continue;
        const key = w.date.replace('/', '');
        const statusVal = document.getElementById(`status_${key}`).value;
        const requestCheckbox = document.getElementById(`request_${key}`);
        const customDetail = document.getElementById(`customInput_${key}`).value.trim();

        if (isNewVenueRequest && requestCheckbox && !requestCheckbox.checked) {
          weeksData[w.date] = '未申請';
        } else if (statusVal === '不申請') {
          weeksData[w.date] = '未申請';
        } else if (statusVal === "正常聚會") {
          weeksData[w.date] = "正常聚會";
        } else if (statusVal === "小組休會") {
          // 需求 2：小組休會直接更新，無需審核
          hasChanges = true;
          weeksData[w.date] = "小組休會";
        } else if (statusVal === "申請調動") {
          if (!customDetail) {
            alert(`請在「${w.title}」填寫申請調動的具體說明（例如時段、借用空間或事由）！`);
            document.getElementById(`customInput_${key}`).focus();
            return;
          }
          hasChanges = true;
          hasPendingReview = true; // 調動需要管理員審核
          weeksData[w.date] = customDetail;
        }
      }

      if (Object.keys(weeksData).length === 0) {
        alert('這個月的週次均已暫停，無需送出登記。');
        return;
      }
      if (isNewVenueRequest && !Object.values(weeksData).some(v=>v !== '未申請' && v !== '小組休會')) {
        alert('請至少選擇一個週次申請場地，並填寫希望借用的空間與時段。');
        return;
      }
      if (note !== "") {
        hasChanges = true;
        hasPendingReview = true;
      }

      // 若僅休會或正常聚會，直接核准；若有申請調動則進入待審核
      const isApproved = !hasPendingReview;

      const payload = {
        month: targetMonth,
        groupId: fullGroupId,
        timeSlot: currentPreset ? currentPreset.time : "週六聚會",
        defaultLocation: currentPreset ? currentPreset.loc : "教會本堂",
        defaultVenue: isNewVenueRequest ? '' : (currentPreset ? currentPreset.venue : "常態空間"),
        weeks: weeksData,
        note: note,
        hasChanges: hasChanges,
        approved: isNewVenueRequest ? false : isApproved, // 無固定場地的申請一定要管理員核准
        venueRequest: isNewVenueRequest,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      };

      const btn = document.getElementById('submitBtn');
      const btnText = document.getElementById('submitBtnText');
      btn.disabled = true;
      btnText.innerText = "儲存中...";

      try {
        const bookingRef = window.db.collection("venue_bookings").doc(`${targetMonth}_${fullGroupId}`);
        if (weeks.some(week => bookingWeekSettings.get(week.date)?.isPaused === true)) {
          await window.db.runTransaction(async transaction => {
            const existing = await transaction.get(bookingRef);
            const savedWeeks = existing.data()?.weeks || {};
            const retainedChange = Object.entries(savedWeeks).some(([date, value]) =>
              !Object.prototype.hasOwnProperty.call(weeksData, date)
              && !['正常聚會', '未申請', '小組休會'].includes(value));
            transaction.set(bookingRef, retainedChange
              ? {...payload, approved: false, hasChanges: true} : payload, {merge: true});
          });
        } else {
          await bookingRef.set(payload, {merge: true});
        }
        
        // 送出申請不等於核准場地；需等待管理員確認可使用空間
        if (isNewVenueRequest) {
          alert(`【場地申請已送出・等待審核】\n「${fullGroupId}」的場地申請已送交管理員。\n目前尚未核准，請勿視為已取得場地；待管理員確認可使用場地後才算核准。`);
        } else {
          alert(`【登記已完成】\n「${fullGroupId}」已順利儲存，即將為您跳轉至場地總表！`);
        }
        window.location.href = "venue.html";
      } catch (err) {
        console.error(err);
        alert("儲存失敗，請檢查網路連線。");
        btn.disabled = false;
        btnText.innerText = "確認送出登記";
      }
    }

    window.addEventListener('DOMContentLoaded', async () => {
      await window.clcScheduleReady;
      targetMonth = window.clcRegistration().targetMonth;
      watchBookingWeekPauses();
      startSignupPendingBadge();
      initGroupsDropdown();
      loadSignupGroupRegistry();
      document.getElementById('formMonthTitle').textContent = `${Number(targetMonth.split('-')[1])} 月份小組聚會登記`;
      renderBookingWeeks();
      await loadNoticeGuidelines();
      checkRegistrationTimeWindow();
    });
