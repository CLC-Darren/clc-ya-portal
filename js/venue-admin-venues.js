// admin-venues 拆檔：venue-admin-data → venues → groups，共用全域範圍，載入順序不能換。
// 唯讀檢視者：可看後台，但所有編輯控制項隱藏/停用。
function applyAdminChrome() {
  document.querySelectorAll('[data-admin-only]').forEach(el => el.classList.toggle('hidden', !window.isAdmin));
  const banner = document.getElementById('readonlyBanner');
  if (banner) banner.classList.toggle('hidden', !window.isViewer);
}
function applyReadOnlyView(root) {
  applyAdminChrome();
  if (window.isAdmin || !root) return;
  root.querySelectorAll('[contenteditable]').forEach(el => el.setAttribute('contenteditable', 'false'));
  root.querySelectorAll('select,input').forEach(el => el.disabled = true);
  root.querySelectorAll('button').forEach(el => el.remove());
  root.querySelectorAll('.venue-drag-handle,.group-drag-handle').forEach(el => el.classList.add('hidden'));
}

// 監聽管理員身分
window.addEventListener('clc-admin-changed', (e) => {
  const canView = e.detail.canView ?? e.detail.isAdmin;
  if (!canView) {
    alert("此頁面僅限系統管理員存取！即將跳轉回總表。");
    window.location.href = "venue.html";
  } else {
    loadCurrentConfig();
    loadGroupsRegistry();
  }
});

// 切換分類後要做的事（外框切換由 js/admin-shell.js 負責）
AdminShell.onShow = (t) => { if (t === 'groups') renderGroupsTable(); };

// =========================================================================
// 空間管理 Table 與 Firestore
// =========================================================================
function getDocKey() { return `venues_${activeLocation}_${activeTimeSlot}`; }

function switchTimeSlot(slot) {
  activeTimeSlot = slot;
  document.getElementById('btnTimeNight').classList.toggle('lfa-on', slot === 'night');
  document.getElementById('btnTimeAfternoon').classList.toggle('lfa-on', slot === 'afternoon');
  updatePageTitle();
  loadCurrentConfig();
}

function switchLocation(loc) {
  activeLocation = loc;
  document.getElementById('btnLocChurch').classList.toggle('lfa-on', loc === 'church');
  document.getElementById('btnLocAnnex').classList.toggle('lfa-on', loc === 'annex');
  updatePageTitle();
  loadCurrentConfig();
}

function updatePageTitle() {
  const locText = (activeLocation === 'church') ? "教會本堂" : "文化路副堂";
  const timeText = (activeTimeSlot === 'night') ? "週六晚上" : "週六下午";
  document.getElementById('currentLocationTitle').innerText = `${locText}常態空間 (${timeText})`;
}

async function loadCurrentConfig() {
  const docKey = getDocKey();
  try {
    const doc = await window.db.collection("system_config").doc(docKey).get();
    if (doc.exists && doc.data().list && doc.data().list.length > 0) {
      currentList = doc.data().list.map(v => { const item = normalizeVenueItem(v); item.defaultGroup = shortGroupName(item.defaultGroup); return item; });
    } else {
      currentList = JSON.parse(JSON.stringify(OFFICIAL_SHEET_DEFAULTS[docKey])).map(v => { const item = normalizeVenueItem(v); item.defaultGroup = shortGroupName(item.defaultGroup); return item; });
    }
  } catch (e) {
    currentList = JSON.parse(JSON.stringify(OFFICIAL_SHEET_DEFAULTS[docKey])).map(v => { const item = normalizeVenueItem(v); item.defaultGroup = shortGroupName(item.defaultGroup); return item; });
  }
  renderVenuesTable();
}

function escapeAttr(s) { return String(s ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
// 使用正式小組名冊作為唯一的預設選單來源，僅顯示簡稱；保留舊資料時對照名稱。
function shortGroupName(value) {
  const raw = String(value || '').trim();
  return raw.includes('-') ? raw.split('-').pop().trim() : raw;
}
function presetGroupOptions(selected) {
  const chosen = shortGroupName(selected);
  const registry = groupRegistryLoaded ? currentGroupsList : DEFAULT_OFFICIAL_GROUPS;
  const names = Array.from(new Set(registry.map(g => shortGroupName(g.shortName || g.fullName || g.name || '')).filter(Boolean)));
  const isCustom = !!chosen && !names.includes(chosen);
  const options = names.map(n => `<option value="${escapeAttr(n)}" ${n===chosen?'selected':''}>${escapeAttr(n)}</option>`).join('');
  return `<option value="" ${!chosen?'selected':''}>— 無預設小組 —</option>` + options +
    (isCustom ? `<option value="__custom__" selected>✏️ 特例：${escapeAttr(chosen)}</option>` : `<option value="__custom__">✏️ 特例：自行輸入…</option>`);
}
function chooseRowGroup(idx, value) {
  if(value === '__custom__') {
    const input = document.getElementById(`customVenueGroup_${idx}`);
    input.classList.remove('hidden'); input.focus();
  } else {
    currentList[idx].defaultGroup = value;
    renderVenuesTable();
  }
}
function renderVenuesTable() {
  const container = document.getElementById('tableDisplayArea');
  container.innerHTML = `
    <div class="lfa-table-wrap">
      <table class="matrix-table lfa-table">
        <thead>
          <tr>
            <th class="col-venue">空間</th>
            <th class="col-group">預設小組</th>
            <th class="col-clean">打掃公約細則</th>
            <th class="col-action">設定</th>
          </tr>
        </thead>
        <tbody id="venueSortList">
          ${currentList.map((v, idx) => {
            const isBlank = !v.defaultGroup;
            const isHidden = v.hidden === true;
            return `
              <tr class="venue-sort-item ${isHidden ? 'venue-hidden' : ''}">
                <td class="col-venue" style="font-weight:700">
                  <div class="flex items-start gap-1">
                    <span class="venue-drag-handle inline-block shrink-0 lfa-grip" title="按住拖曳調整空間順序" aria-label="按住拖曳調整空間順序">⠿</span>
                    <div contenteditable="true" spellcheck="false" onblur="updateRowField(${idx}, 'name', this.innerText)" class="lfa-edit leading-tight min-w-0 flex-1 ${isHidden ? 'line-through text-slate-500' : ''}">${v.name}</div>
                  </div>
                </td>
                <td class="col-group">
                  <select onchange="chooseRowGroup(${idx}, this.value)" class="lfa-select" style="padding:5px 8px">${presetGroupOptions(v.defaultGroup)}</select>
                  <input id="customVenueGroup_${idx}" value="${escapeAttr(v.defaultGroup || '')}" onblur="if(this.value.trim()) updateRowGroup(${idx},this.value)" onkeydown="if(event.key==='Enter'){this.blur()}" placeholder="輸入特例小組名稱" class="lfa-input mt-1" style="padding:5px 8px">
                </td>
                <td class="col-clean whitespace-pre-line" style="color:var(--lfa-muted)">
                  <div contenteditable="true" spellcheck="false" onblur="updateRowField(${idx}, 'clean', this.innerText)" class="lfa-edit min-h-[1.2rem]">${v.clean || ''}</div>
                </td>
                <td class="col-action">
                  <div class="flex flex-col space-y-1 items-center justify-center">
                    <div class="flex items-center justify-center space-x-1">
                      <button onclick="moveVenueRow(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} title="向上移動" class="lfa-icon-btn">▲</button>
                      <button onclick="moveVenueRow(${idx}, 1)" ${idx === currentList.length - 1 ? 'disabled' : ''} title="向下移動" class="lfa-icon-btn">▼</button>
                      <button onclick="removeVenueRow(${idx})" title="刪除此空間" class="lfa-icon-btn lfa-icon-danger">✕</button>
                    </div>
                    <button onclick="toggleVenueVisibility(${idx})" class="lfa-btn lfa-btn-sm w-full ${isHidden ? 'lfa-btn-danger' : 'lfa-btn-secondary'}">
                      ${isHidden ? '🙈 顯示' : '👁️ 隱藏'}
                    </button>
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
  applyReadOnlyView(container);
  if (window.isAdmin) setupVenueDrag();
}

// 延用現有 SortableJS；空間排序只調整 currentList 的陣列順序，按原本儲存鍵寫入 Firebase。
function setupVenueDrag() {
  const list = document.getElementById('venueSortList');
  if (!list || typeof Sortable === 'undefined') return; // 失敗時保留原本 ▲ ▼ 功能
  Sortable.create(list, {
    animation: 170,
    handle: '.venue-drag-handle',
    draggable: '.venue-sort-item',
    ghostClass: 'group-drag-ghost',
    chosenClass: 'group-drag-chosen',
    delayOnTouchOnly: true,
    delay: 180,
    touchStartThreshold: 5,
    onEnd(evt) {
      const from = evt.oldDraggableIndex, to = evt.newDraggableIndex;
      if (from == null || to == null || from === to) return;
      if (from < 0 || to < 0 || from >= currentList.length || to >= currentList.length) return;
      const [item] = currentList.splice(from, 1);
      currentList.splice(to, 0, item);
      renderVenuesTable();
    }
  });
}

function toggleVenueVisibility(idx) {
  if (currentList[idx]) {
    currentList[idx].hidden = !currentList[idx].hidden;
    renderVenuesTable();
  }
}
function updateRowField(idx, field, value) {
  if (currentList[idx]) currentList[idx][field] = value.trim();
}
function updateRowGroup(idx, value) {
  if (!currentList[idx]) return;
  currentList[idx].defaultGroup = value.replace('n/a', '').trim();
  renderVenuesTable();
}
function moveVenueRow(idx, dir) {
  const newIdx = idx + dir;
  if (newIdx < 0 || newIdx >= currentList.length) return;
  const item = currentList.splice(idx, 1)[0];
  currentList.splice(newIdx, 0, item);
  renderVenuesTable();
}
function addNewVenueRow() {
  currentList.push({ name: "新空間", defaultGroup: "", clean: "桌椅復原，帶走垃圾。" });
  renderVenuesTable();
}
function removeVenueRow(idx) {
  if (confirm(`確定要刪除空間「${currentList[idx].name}」嗎？`)) {
    currentList.splice(idx, 1);
    renderVenuesTable();
  }
}
async function saveCurrentVenues() {
  if (!window.isAdmin) { alert('唯讀權限無法儲存。'); return; }
  const docKey = getDocKey();
  const btn = document.getElementById('saveBtn');
  btn.innerText = "儲存中...";
  btn.disabled = true;
  try {
    const config = window.db.collection("system_config");
    const savedList = JSON.parse(JSON.stringify(currentList));
    let updatedRoster = [];
    let affected = new Set();
    await window.db.runTransaction(async transaction => {
      const [roster, ...docs] = await Promise.all([transaction.get(config.doc("groups_registry")),
        ...adminVenuePresets.keys.map(key => transaction.get(config.doc(key)))]);
      const configs = adminVenuePresets.configLists(docs, OFFICIAL_SHEET_DEFAULTS);
      affected = adminVenuePresets.changedNames(configs[docKey], savedList);
      configs[docKey] = savedList;
      transaction.set(config.doc(docKey), {
        list: savedList,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      const list = roster.exists && Array.isArray(roster.data().list) ? roster.data().list : DEFAULT_OFFICIAL_GROUPS;
      updatedRoster = adminVenuePresets.updateRoster(list, configs, affected);
      if (JSON.stringify(updatedRoster) !== JSON.stringify(list)) {
        transaction.set(config.doc("groups_registry"), {
          list: updatedRoster,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      }
    });
    syncSavedGroupPresets(updatedRoster, affected);
    alert(`已成功儲存空間設定！總表與小組預設場地已同步更新。`);
  } catch (e) {
    alert("儲存失敗，請檢查權限與連線。");
  } finally {
    btn.innerText = "儲存空間設定";
    btn.disabled = false;
  }
}

