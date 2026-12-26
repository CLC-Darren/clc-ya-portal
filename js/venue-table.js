/* venue.html：場地總表渲染與資料載入。一般 script（非 module），載入順序不能換。 */
    // =========================================================================
    // ★ 總表渲染：過濾隱藏空間、電腦版單行拓寬、上下雙隔線、徹底修復未定義變數 ★
    // =========================================================================
    function renderContent() {
      const displayArea = document.getElementById('viewDisplayArea');
      const weeks = getActiveMonthWeeks();
      const current = activeMonth === window.clcToday().slice(0, 7);
      const currentTargetWeek = current ? getCurrentTargetWeekDate(weeks) : "";

      renderGarbageDutyBar();

      // 需求：過濾出未被隱藏的空間清單進行表格渲染
      const displayVenues = currentVenuesList.filter(v => !v.hidden);

      if (displayVenues.length === 0) {
        displayArea.innerHTML = `
          <div class="p-12 text-center bg-white dark:bg-[#11131B] border border-slate-200 dark:border-brand-border rounded-xl shadow">
            <div class="text-3xl mb-2">🙈</div>
            <div class="text-sm font-bold text-slate-600 dark:text-slate-300">目前所有空間皆被設定為隱藏</div>
            <div class="text-xs text-slate-400 mt-1">管理員可點選右上角「↕️ 排序 / 顯示管理」重新開啟空間顯示。</div>
          </div>
        `;
        return;
      }

      displayArea.innerHTML = `
        <div class="matrix-table-container bg-white dark:bg-[#11131B] border border-slate-200 dark:border-brand-border shadow-xl">
          <table class="matrix-table text-xs md:text-sm">
            <thead>
              <tr>
                <th class="col-venue text-left">空間</th>
                <th class="col-cleaning">打掃區域</th>
                ${weeks.map(w => {
                  const isCurrent = w.date === currentTargetWeek;
                  return `
                    <th class="col-week ${isCurrent ? 'current-week-header' : ''} ${w.isPaused ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' : ''}" 
                        title="${isAdmin ? '管理員可點擊編輯週次休會狀態' : ''}"
                        ${isAdmin ? `style="cursor: pointer;" onclick="openWeeksHolidayModal()"` : ''}>
                      ${isCurrent ? '<span class="text-[9px] md:text-[11px] bg-white text-[#007E8A] px-1.5 md:px-2 py-0.2 rounded font-black block mx-auto w-fit mb-0.5 shadow-sm">當週</span>' : ''}
                      <span class="text-xs md:text-base font-extrabold">${window.clcWeekLabel(w.date, activeMonth)}</span>
                      ${w.isPaused ? '<span class="text-[9px] md:text-xs block text-rose-500 dark:text-rose-400 font-normal">🛑 暫停</span>' : ''}
                    </th>
                  `;
                }).join('')}
              </tr>
            </thead>
            <tbody>
              ${displayVenues.map((v, idx) => {
                const nextVenue = displayVenues[idx + 1];
                const prevVenue = displayVenues[idx - 1];

                const isShared = !!v.sharedGroup;
                const isFirstOfGroup = isShared && (!prevVenue || prevVenue.sharedGroup !== v.sharedGroup);
                const isLastOfGroup = isShared && (!nextVenue || nextVenue.sharedGroup !== v.sharedGroup);
                const isMiddleOfGroup = isShared && !isLastOfGroup;
                const isPrecedingSharedGroup = nextVenue && nextVenue.sharedGroup && (!v.sharedGroup || v.sharedGroup !== nextVenue.sharedGroup);

                // 邊框樣式設定：
                // 1. 同一共享空間內部各列為細虛線 (shared-inner-border)
                // 2. 共享空間頂部 (首列) 上方為雙隔線 (space-group-start)
                // 3. 共享空間底部 (末列) 下方為雙隔線 (space-group-end)
                // 4. 前一列消除底線以防與雙隔線貼合 (no-border-bottom)
                let rowClasses = [];
                if (isMiddleOfGroup) {
                  rowClasses.push("shared-inner-border");
                } else if (isLastOfGroup) {
                  rowClasses.push("space-group-end");
                } else if (!isShared) {
                  rowClasses.push("room-divider");
                }

                if (isFirstOfGroup) {
                  rowClasses.push("space-group-start");
                }
                if (isPrecedingSharedGroup) {
                  rowClasses.push("no-border-bottom");
                }

                const venueColBorder = isShared ? "shared-col-venue" : "";

                return `
                  <tr class="${rowClasses.join(' ')}">
                    <td class="col-venue text-left ${venueColBorder}">
                      <div class="font-extrabold text-slate-900 dark:text-white text-[13px] sm:text-[14px] md:text-base leading-tight md:whitespace-nowrap">${v.name.replace('(', '<br class="md:hidden">(')}</div>
                      <button type="button" data-venue="${window.clcEscapeHtml(v.name)}" data-clean="${window.clcEscapeHtml(v.clean || '')}"
                        onclick="openCleaningBubble(this.dataset.venue, this.dataset.clean)"
                        class="cleaning-bubble-trigger text-[10px] sm:text-[11px] md:text-sm text-[#007E8A] dark:text-[#2DD4BF] hover:underline flex items-center mt-1 font-bold">
                        <span>🧹 打掃</span>
                      </button>
                    </td>
                    <td class="col-cleaning whitespace-pre-line break-words">${window.clcEscapeHtml(v.clean || '—')}</td>

                    ${weeks.map(w => {
                      const isCurrent = w.date === currentTargetWeek;
                      const currentCellClass = isCurrent ? 'current-week-cell' : '';

                      if (w.isPaused) {
                        if (idx === 0) {
                          return `<td rowspan="${displayVenues.length}" class="bg-rose-50/50 dark:bg-[#161924] border-l border-slate-200 dark:border-brand-border align-middle ${currentCellClass}"><div class="cell-paused">${window.clcEscapeHtml(w.reason)}</div></td>`;
                        }
                        return '';
                      }

                      const overrideKey = `${activeTimeSlot}_${activeLocation}_${w.date}_${v.name}`;
                      let cellText = v.defaultGroup || "n/a";
                      let badge = "";
                      let style = (cellText === "n/a") ? "cell-na" : "cell-normal";

                      if (Object.prototype.hasOwnProperty.call(cellOverrides, overrideKey)) {
                        cellText = cellOverrides[overrideKey];
                        if (String(cellText).toLowerCase() === 'n/a') {
                          cellText = 'n/a';
                          style = 'cell-na';
                          badge = '<div class="text-[8px] md:text-[10px] text-emerald-600 dark:text-emerald-400 leading-none mt-0.5 md:mt-1 pointer-events-none">手動釋出</div>';
                        } else if (cellText.includes("裝修") || cellText.includes("暫停") || cellText.includes("休會")) {
                          style = "cell-paused";
                          badge = '<div class="text-[8px] md:text-[10px] leading-none mt-0.5 md:mt-1 font-bold pointer-events-none">🛑 暫停</div>';
                        } else {
                          style = "cell-changed";
                          badge = '<div class="text-[8px] md:text-[10px] leading-none mt-0.5 md:mt-1 font-bold pointer-events-none"># 調動</div>';
                        }
                      } else {
                        const booking = findGroupBooking(currentGroupName(v.defaultGroup));
                        if (booking && v.defaultGroup !== "") {
                          const weekStatus = booking.weeks ? booking.weeks[w.date] : "正常聚會";
                          if (weekStatus && (weekStatus.includes("休會") || weekStatus.includes("暫停") || weekStatus === "配合公休暫停")) {
                            cellText = "n/a";
                            style = "cell-na";
                            badge = '<div class="text-[8px] md:text-[10px] text-slate-400 leading-none mt-0.5 md:mt-1 pointer-events-none">休會釋出</div>';
                          } else if (booking.approved === false) {
                            style = "cell-changed";
                            badge = '<div class="text-[8px] md:text-[10px] text-amber-500 leading-none mt-0.5 md:mt-1 font-bold pointer-events-none">審核中</div>';
                          }
                        }

                        const dutyGroup = getGarbageDutyForWeek(activeMonth, w.date);
                        if (dutyGroup && cellText !== "n/a" && currentGroupName(cellText).includes(currentGroupName(dutyGroup).replace('小組',''))) {
                          style = "cell-garbage";
                          badge = '<div class="text-[8px] md:text-[10px] text-amber-600 dark:text-amber-300 font-bold leading-none mt-0.5 md:mt-1 pointer-events-none">*倒垃圾至B5</div>';
                        }
                      }

                      // 今天起的格子顯示現名；過去的紀錄維持原樣
                      if (isUpcomingDate(w.date)) cellText = currentGroupName(cellText);

                      const picked = cellColors[overrideKey]?.text === cellText ? cellColors[overrideKey].color : '';

                      return `
                        <td class="col-week ${currentCellClass}" ondblclick="handleCellDoubleClick('${v.name}', '${w.date}', '${v.defaultGroup}')" title="${isAdmin && cellOverrides[overrideKey] ? '提示：雙擊滑鼠可一鍵還原預設' : ''}">
                          <div class="relative group inline-flex flex-col items-center px-1 md:px-2 py-1 rounded ${style}">
                            <div class="min-w-0">
                              <div ${isAdmin ? `contenteditable="true" spellcheck="false" onfocus="this.dataset.initialValue=this.innerText.trim()" onkeydown="handleWysiwygKeyDown(event, this)" onblur="handleWysiwygBlur(this, '${v.name}', '${w.date}', '${v.defaultGroup}')" title="點擊修改名稱，按 Enter 存檔；雙擊還原"` : ''}
                                   class="outline-none ${isAdmin ? 'focus:ring-1 focus:ring-amber-400 focus:bg-amber-500/20 rounded cursor-text' : ''}">
                                ${formatGroupName(cellText, picked)}
                              </div>
                              ${badge}
                            </div>
                            ${isAdmin && cellText !== 'n/a' ? `<button type="button"
                              data-venue="${window.clcEscapeHtml(v.name)}" data-week="${window.clcEscapeHtml(w.date)}" data-text="${window.clcEscapeHtml(cellText)}"
                              onmousedown="event.preventDefault()" onclick="releaseVenueCell(event,this)"
                              aria-label="釋出${window.clcEscapeHtml(v.name)} ${window.clcEscapeHtml(w.date)} 場地為 n/a"
                              title="釋出此週場地為 n/a（不刪除登記）"
                              class="hidden"
                              contenteditable="false">✕</button>` : ''}
                          </div>
                        </td>
                      `;
                    }).join('')}
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    const KNOWN_WEBSITE_PROGRESS = {
      "2026-10": [
        { start: "10/06", end: "10/11", text: "雙十節連假(小組暫停)", isPaused: true },
        { start: "10/13", end: "10/18", text: "信心(二)挪亞的信心", isPaused: false },
        { start: "10/20", end: "10/25", text: "歸納法查經【申20】當孩子問你信仰問題？", isPaused: false },
        { start: "10/27", end: "11/01", text: "信心(三)亞伯拉罕的信心(上)", isPaused: false }
      ],
      "2026-11": [
        { start: "11/03", end: "11/08", text: "保羅喜樂的秘訣", isPaused: false },
        { start: "11/10", end: "11/15", text: "信心(四)亞伯拉罕的信心(下)", isPaused: false },
        { start: "11/17", end: "11/22", text: "歸納法查經【申21】", isPaused: false },
        { start: "11/24", end: "11/29", text: "信心(五)以撒、雅各的信心", isPaused: false }
      ]
    };

    const GOOGLE_CALENDAR_EVENTS = {
      "2026-10": [
        "10/09~10/11: 雙十連假（全教會小組暫停）",
        "10/16~10/18: CLC 年度特會（小組暫停）"
      ],
      "2026-11": [
        "11/06 (五) ~ 11/08 (日): 經歷神營會 (三)",
        "11/14 (六): 10:00 AM 受洗禮拜",
        "11/21 (六): 08:00 AM 宣教課程 L1.2.3",
        "11/26 (四): 感恩節",
        "11/28 (六): 08:00 AM 宣教課程 L4.5.6"
      ],
      "2026-12": [
        "12/05 (六): 兒童聖誕慶祝會 (江翠場)",
        "12/19 (六): 聖誕慶祝活動",
        "12/26 (六): 年終感恩聚會"
      ]
    };

    window.openWeeksHolidayModal = function() {
      const container = document.getElementById('weeksHolidayList');
      container.innerHTML = "";
      const weeks = getActiveMonthWeeks();

      weeks.forEach((w, i) => {
        const row = document.createElement('div');
        row.className = "p-3 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/10 space-y-2";
        row.innerHTML = `
          <div class="flex items-center justify-between">
            <div class="flex items-center space-x-2">
              <span class="font-extrabold text-slate-900 dark:text-white text-xs sm:text-sm">${w.title}</span>
              <span id="webMatchedTag_${i}" class="text-[10px] text-slate-400"></span>
            </div>
            <label class="flex items-center space-x-1.5 cursor-pointer font-bold text-xs text-rose-600 dark:text-rose-400">
              <input type="checkbox" id="pauseWeekCheck_${i}" ${w.isPaused ? 'checked' : ''} onchange="toggleWeekReasonBox(${i})" class="w-4 h-4 text-rose-600 rounded">
              <span>此週小組暫停</span>
            </label>
          </div>
          <div id="pauseWeekReasonBox_${i}" class="${w.isPaused ? '' : 'hidden'}">
            <input type="text" id="pauseWeekReason_${i}" value="${window.clcEscapeHtml(w.reason || '小組暫停')}" placeholder="請填寫暫停原因（如：雙十連假小組暫停、CLC特會）" class="w-full bg-white dark:bg-[#161924] border border-rose-500/50 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-white">
          </div>
        `;
        container.appendChild(row);
      });

      const calBox = document.getElementById('calendarRefItems');
      const events = GOOGLE_CALENDAR_EVENTS[activeMonth] || ["此月份無大型衝突活動，週六下午與晚上聚會正常"];
      calBox.innerHTML = events.map(ev => `<div class="py-0.5">• ${ev}</div>`).join('');

      // 唯讀檢視者：只能查看，不能修改或儲存
      const holidayReadOnly = !window.isAdmin;
      container.querySelectorAll('input').forEach(el => el.disabled = holidayReadOnly);
      const fetchBtnEl = document.getElementById('fetchWebBtn'); if (fetchBtnEl) fetchBtnEl.disabled = holidayReadOnly;
      const saveWeeksBtnEl = document.getElementById('saveWeeksBtn'); if (saveWeeksBtnEl) saveWeeksBtnEl.style.display = holidayReadOnly ? 'none' : '';
      toggleWeeksHolidayModal(true);
    };

    async function fetchWebsiteCellProgress() {
      const btn = document.getElementById('fetchWebBtn');
      const spinner = document.getElementById('fetchBtnSpinner');
      const statusText = document.getElementById('fetchStatusText');
      spinner.classList.remove('hidden');
      statusText.innerText = "連線官網抓取中...";

      let fetchedList = [];
      const targetUrl = "https://www.changelife.org.tw/serviceCellGroup.php";
      const proxyUrl = "https://api.allorigins.win/get?url=" + encodeURIComponent(targetUrl);

      try {
        const response = await fetch(proxyUrl, { cache: 'no-cache' });
        if (response.ok) {
          const json = await response.json();
          const html = json.contents || "";
          
          const regex = /(\d{1,2}\/\d{1,2})\s*-\s*(\d{1,2}\/\d{1,2})\s*([^<\r\n]+)/g;
          let match;
          while ((match = regex.exec(html)) !== null) {
            const rawContent = match[3].trim();
            const isPaused = rawContent.includes('暫停') || rawContent.includes('休會') || rawContent.includes('連假');
            fetchedList.push({
              start: match[1],
              end: match[2],
              text: rawContent,
              isPaused: isPaused
            });
          }
        }
      } catch (err) {
        console.warn("Proxy 抓取受限，改由備援進度比對:", err);
      }

      if (fetchedList.length === 0) {
        fetchedList = KNOWN_WEBSITE_PROGRESS[activeMonth] || [];
      }

      const weeks = getActiveMonthWeeks();
      let pauseCount = 0;

      weeks.forEach((w, i) => {
        const checkEl = document.getElementById(`pauseWeekCheck_${i}`);
        const reasonEl = document.getElementById(`pauseWeekReason_${i}`);
        const reasonBox = document.getElementById(`pauseWeekReasonBox_${i}`);
        const tagEl = document.getElementById(`webMatchedTag_${i}`);

        const [wMonth, wDay] = w.date.split('/').map(Number);
        
        const matched = fetchedList.find(item => {
          const [sM, sD] = item.start.split('/').map(Number);
          const [eM, eD] = item.end.split('/').map(Number);
          if (sM === wMonth && eM === wMonth) {
            return wDay >= sD && wDay <= eD;
          }
          if (sM === wMonth) return wDay >= sD;
          if (eM === wMonth) return wDay <= eD;
          return false;
        });

        if (matched) {
          if (matched.isPaused) {
            checkEl.checked = true;
            reasonEl.value = matched.text;
            reasonBox.classList.remove('hidden');
            tagEl.innerHTML = `<span class="text-rose-500 font-bold">🛑 官網已公告：${window.clcEscapeHtml(matched.text)}</span>`;
            pauseCount++;
          } else {
            checkEl.checked = false;
            reasonBox.classList.add('hidden');
            tagEl.innerHTML = `<span class="text-emerald-600 dark:text-emerald-400 font-semibold">✓ 官網教材：${window.clcEscapeHtml(matched.text)}</span>`;
          }
        } else {
          tagEl.innerHTML = `<span class="text-slate-400 font-normal">正常聚會</span>`;
        }
      });

      spinner.classList.add('hidden');
      statusText.innerHTML = `<span class="text-emerald-600 dark:text-emerald-400 font-bold">比對完成！(${pauseCount > 0 ? `偵測到 ${pauseCount} 週暫停` : '全月小組均有進度'})</span>`;
    }

    function toggleWeekReasonBox(idx) {
      const checked = document.getElementById(`pauseWeekCheck_${idx}`).checked;
      document.getElementById(`pauseWeekReasonBox_${idx}`).classList.toggle('hidden', !checked);
    }

    function toggleWeeksHolidayModal(open) {
      document.getElementById('weeksHolidayModal').classList.toggle('hidden', !open);
    }

    async function saveWeeksHolidayConfig() {
      if (!window.isAdmin) { alert('唯讀權限無法修改。'); return; }
      const currentWeeks = JSON.parse(JSON.stringify(getActiveMonthWeeks()));
      currentWeeks.forEach((w, i) => {
        const isPaused = document.getElementById(`pauseWeekCheck_${i}`).checked;
        const reasonVal = document.getElementById(`pauseWeekReason_${i}`).value.trim();
        w.reason = isPaused ? (reasonVal || "小組暫停")
          : (!w.isPaused && w.reason ? w.reason : "正常聚會");
        w.isPaused = isPaused;
      });

      try {
        await window.db.collection("system_config").doc(`weeks_${activeMonth}`).set({
          weeks: currentWeeks,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });

        cloudWeeksOverride = currentWeeks;
        toggleWeeksHolidayModal(false);
        renderContent();
        alert(`已成功更新【${activeMonth}】之週次休會排程！全表已同步。`);
      } catch (err) {
        console.error("儲存週次失敗:", err);
        alert("儲存失敗，請確認管理員權限。");
      }
    }

    async function loadCloudWeeksConfig() {
      try {
        const doc = await window.db.collection("system_config").doc(`weeks_${activeMonth}`).get();
        if (doc.exists && doc.data().weeks) {
          cloudWeeksOverride = doc.data().weeks;
        } else {
          cloudWeeksOverride = null;
        }
      } catch (e) {
        cloudWeeksOverride = null;
      }
    }

    function openGarbageModal() {
      const listContainer = document.getElementById('garbageModalList');
      listContainer.innerHTML = "";
      const weeks = getActiveMonthWeeks();

      weeks.forEach(w => {
        if (!w.isPaused) {
          // 選單用現名，已刪除的小組不再列出；該週已排定的值一定保留，避免儲存時被改掉
          const registered = new Set(groupAliases.map(g => g.current));
          const rotation = CHURCH_NIGHT_ROTATION_GROUPS.map(currentGroupName)
            .filter(g => !registered.size || registered.has(g));
          const saved = getGarbageDutyForWeek(activeMonth, w.date);
          const currentDuty = saved ? (isUpcomingDate(w.date) ? currentGroupName(saved) : saved) : rotation[0];
          const options = rotation.includes(currentDuty) ? rotation : [currentDuty, ...rotation];
          const row = document.createElement('div');
          row.className = "flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/10";
          row.innerHTML = `
            <span class="font-extrabold text-slate-800 dark:text-white text-xs">${w.title}</span>
            <select id="dutySelect_${w.date.replace('/','')}" class="bg-white dark:bg-[#161924] border border-slate-300 dark:border-brand-border rounded-lg px-2.5 py-1 text-xs text-blue-600 dark:text-sky-400 font-bold focus:outline-none">
              ${options.map(g => `
                <option value="${g}" ${g === currentDuty ? 'selected' : ''}>${g}</option>
              `).join('')}
            </select>
          `;
          listContainer.appendChild(row);
        }
      });

      toggleGarbageModal(true);
    }

    function toggleGarbageModal(open) {
      document.getElementById('garbageModal').classList.toggle('hidden', !open);
    }

    async function saveGarbageDutyConfig() {
      const weeks = getActiveMonthWeeks();
      const updatedDuty = {};

      weeks.forEach(w => {
        if (!w.isPaused) {
          const key = w.date.replace('/', '');
          const val = document.getElementById(`dutySelect_${key}`).value;
          updatedDuty[w.date] = val;
        }
      });

      try {
        await window.db.collection("system_config").doc(`garbage_duty_${activeMonth}`).set({
          list: updatedDuty,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });

        if (!cloudGarbageDuty[activeMonth]) cloudGarbageDuty[activeMonth] = {};
        cloudGarbageDuty[activeMonth] = updatedDuty;

        toggleGarbageModal(false);
        renderContent();
        alert(`已成功更新【${activeMonth}】晚上教會倒垃圾輪值排程！`);
      } catch (err) {
        console.error("儲存輪值失敗:", err);
        alert("儲存失敗，請確認管理員權限與網路。");
      }
    }

    async function loadCloudGarbageDuty() {
      try {
        const doc = await window.db.collection("system_config").doc(`garbage_duty_${activeMonth}`).get();
        if (doc.exists && doc.data().list) {
          cloudGarbageDuty[activeMonth] = doc.data().list;
        }
      } catch (e) {
        console.warn("使用預設自動倒垃圾輪值");
      }
    }

    

    async function fetchMatrixData() {
      try {
        const snapshot = await window.db.collection("venue_bookings").where("month", "==", activeMonth).get();
        cloudBookings = [];
        snapshot.forEach(doc => cloudBookings.push(doc.data()));

        const pendingCount = cloudBookings.filter(b => b.hasChanges === true && b.approved !== true).length;
        
        const badgeSmall = document.getElementById('pendingBadgeSmall');
        if (badgeSmall) {
            badgeSmall.innerText = pendingCount;
            if (pendingCount > 0) badgeSmall.classList.remove('hidden');
            else badgeSmall.classList.add('hidden');
        }
      } catch (e) {
        console.error("讀取失敗:", e);
      }
      renderContent();
    }
    // 讓共用 Header 的管理員週次編輯在儲存後能立即刷新場地總表。
    window.fetchMatrixData = fetchMatrixData;

