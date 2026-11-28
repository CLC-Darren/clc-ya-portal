// admin-venues 拆檔：venue-admin-data → venues → groups，共用全域範圍，載入順序不能換。
// =========================================================================
// 小組管理 Table 與連動邏輯
// =========================================================================
async function loadGroupsRegistry() {
  try {
    const doc = await window.db.collection("system_config").doc("groups_registry").get();
    if (doc.exists && doc.data().list && Array.isArray(doc.data().list) && doc.data().list.length > 0) {
      currentGroupsList = doc.data().list;
    } else {
      currentGroupsList = JSON.parse(JSON.stringify(DEFAULT_OFFICIAL_GROUPS));
    }
  } catch (e) {
    currentGroupsList = JSON.parse(JSON.stringify(DEFAULT_OFFICIAL_GROUPS));
  }
  updateGroupZoneFilterOptions();
  renderGroupsTable();
  renderVenuesTable();
}

function updateGroupZoneFilterOptions() {
  const sel = document.getElementById('groupZoneFilter');
  if (!sel) return;
  const zones = Array.from(new Set(currentGroupsList.map(g => g.zone || "社青小組")));
  const cur = sel.value;
  sel.innerHTML = '<option value="all">全部牧區</option>' + zones.map(z => `<option value="${z}">${z}</option>`).join('');
  if (zones.includes(cur)) sel.value = cur;
  document.getElementById('badgeGroupCount').innerText = currentGroupsList.length;
}

// 不更動完整名稱或 Firebase 文件 ID；排序只改 currentGroupsList 陣列位置。
function moveGroupByDrag(from, to, visibleIndices) {
  if (from === to || from < 0 || to < 0 || from >= visibleIndices.length || to >= visibleIndices.length) return;
  const fromGlobal = visibleIndices[from];
  const toGlobal = visibleIndices[to];
  const [entry] = currentGroupsList.splice(fromGlobal, 1);
  currentGroupsList.splice(toGlobal, 0, entry);
  renderGroupsTable();
}

function setupGroupDrag(containerId, visibleIndices) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (typeof Sortable === 'undefined') {
    console.warn('SortableJS 未載入，手機拖曳排序暫不可用；電腦仍可使用 ▲ ▼ 排序');
    return;
  }
  Sortable.create(el, {
    animation: 170,
    handle: '.group-drag-handle',
    draggable: '.group-sort-item',
    ghostClass: 'group-drag-ghost',
    chosenClass: 'group-drag-chosen',
    delayOnTouchOnly: true,
    delay: 180,
    touchStartThreshold: 5,
    onEnd(evt) { moveGroupByDrag(evt.oldDraggableIndex, evt.newDraggableIndex, visibleIndices); }
  });
}

function renderGroupsTable() {
  const container = document.getElementById('groupsTableArea');
  if (!container) return;
  const selZone = document.getElementById('groupZoneFilter').value;
  const visibleIndices = currentGroupsList.map((g,i) => i).filter(i => selZone === 'all' || currentGroupsList[i].zone === selZone);
  const rows = visibleIndices.map(i => ({g:currentGroupsList[i],i}));
  const escapeHtml = (value) => String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const venueText = g => (!g.venue || ['常態空間','n/a','未設定'].includes(g.venue.trim())) ? 'n/a' : `${g.loc} · ${g.venue}`;
  const slotSelect = (g,i) => `<select onchange="updateGroupSlot(${i}, this.value)" class="bg-transparent border border-slate-200 dark:border-white/10 rounded-lg px-1.5 py-1 text-xs text-slate-800 dark:text-slate-200 font-bold focus:outline-none shrink-0"><option value="night" ${g.slot === 'night' ? 'selected' : ''}>週六晚上</option><option value="afternoon" ${g.slot === 'afternoon' ? 'selected' : ''}>週六下午</option></select>`;
  const controls = i => `<button onclick="moveGroupItem(${i}, -1)" ${i===0?'disabled':''} title="向上移動" class="w-7 h-7 rounded bg-slate-200 dark:bg-white/10 disabled:opacity-20 text-xs">▲</button><button onclick="moveGroupItem(${i}, 1)" ${i===currentGroupsList.length-1?'disabled':''} title="向下移動" class="w-7 h-7 rounded bg-slate-200 dark:bg-white/10 disabled:opacity-20 text-xs">▼</button>`;
  container.innerHTML = `
    <div class="mb-2 text-[11px] text-slate-500 dark:text-slate-400">按住左側 ⠿ 拖曳排序，調整後請按「儲存小組名冊」。<span class="hidden sm:inline">電腦版也可使用 ▲ ▼ 按鈕。</span></div>
    <div class="sm:hidden bg-white dark:bg-[#11131B] border border-slate-200 dark:border-brand-border rounded-xl overflow-hidden shadow-lg">
      <div id="groupMobileList">${rows.map(({g,i}) => `
        <div class="group-sort-item group-mobile-card px-2 py-3" data-index="${i}">
          <div class="flex items-start gap-2">
            <span class="group-drag-handle text-xl leading-8 text-slate-400 dark:text-slate-500 shrink-0 px-1" title="拖曳排序" aria-label="拖曳排序">⠿</span>
            <div class="min-w-0 flex-1">
              <div contenteditable="true" spellcheck="false" onblur="updateGroupField(${i}, 'fullName', this.innerText)" class="wysiwyg-cell font-bold text-sm text-slate-900 dark:text-white leading-snug">${escapeHtml(g.fullName)}</div>
            </div>
            ${slotSelect(g,i)}
            <button onclick="removeGroupItem(${i})" title="刪除此小組" class="shrink-0 text-rose-500 w-7 h-7 rounded hover:bg-rose-500/10 font-bold text-sm">✕</button>
          </div>
          <div class="pl-9 pr-1 mt-1 flex items-start gap-2">
            <span class="text-slate-400 text-sm shrink-0">⌖</span>
            <div contenteditable="true" spellcheck="false" onblur="updateGroupVenue(${i}, this.innerText)" class="wysiwyg-cell text-sm text-slate-600 dark:text-slate-300 leading-relaxed flex-1 min-w-0">${escapeHtml(venueText(g))}</div>
          </div>
          
        </div>`).join('')}</div>
    </div>
    <div class="hidden sm:block matrix-table-container bg-white dark:bg-[#11131B] border border-slate-200 dark:border-brand-border shadow-xl">
      <table class="matrix-table text-xs sm:text-sm">
        <thead><tr><th class="w-12 text-center">排序</th><th class="w-36">小組全名</th><th class="w-32">聚會時段</th><th>固定預設場地</th><th class="w-24 text-center">操作</th></tr></thead>
        <tbody id="groupDesktopList">${rows.map(({g,i}) => `<tr class="group-sort-item" data-index="${i}">
          <td class="text-center"><span class="group-drag-handle inline-block text-xl text-slate-400 dark:text-slate-500 px-1" title="拖曳排序" aria-label="拖曳排序">⠿</span><span class="text-[10px] block text-slate-400">${i+1}</span></td>
          <td class="font-bold text-slate-900 dark:text-white"><div contenteditable="true" spellcheck="false" onblur="updateGroupField(${i}, 'fullName', this.innerText)" class="wysiwyg-cell leading-tight">${escapeHtml(g.fullName)}</div></td>
          <td>${slotSelect(g,i)}</td>
          <td><div contenteditable="true" spellcheck="false" onblur="updateGroupVenue(${i}, this.innerText)" class="wysiwyg-cell text-xs text-slate-600 dark:text-slate-300">${escapeHtml(venueText(g))}</div></td>
          <td><div class="flex items-center justify-center gap-1">${controls(i)}<button onclick="removeGroupItem(${i})" title="刪除此小組" class="w-7 h-7 rounded text-rose-500 hover:bg-rose-500/10 font-bold">✕</button></div></td>
        </tr>`).join('')}</tbody>
      </table>
    </div>`;
  applyReadOnlyView(container);
  if (window.isAdmin) setupGroupDrag('groupMobileList', visibleIndices);
  if (window.isAdmin) setupGroupDrag('groupDesktopList', visibleIndices);
}

function updateGroupField(idx, field, val) {
  if (currentGroupsList[idx]) {
    currentGroupsList[idx][field] = val.trim();
    updateGroupZoneFilterOptions();
  }
}
function updateGroupSlot(idx, slot) {
  if (currentGroupsList[idx]) {
    currentGroupsList[idx].slot = slot;
    currentGroupsList[idx].time = slot === 'afternoon' ? '週六下午 (16:00~18:00)' : '週六晚上 (20:00~22:00)';
  }
}
function updateGroupVenue(idx, text) {
  if (currentGroupsList[idx]) {
    if (['n/a', 'na', '常態空間', '未設定', ''].includes(text.trim().toLowerCase())) {
      currentGroupsList[idx].venue = '常態空間';
      return;
    }
    const parts = text.split('·').map(s => s.trim());
    if (parts.length >= 2) {
      currentGroupsList[idx].loc = parts[0];
      currentGroupsList[idx].venue = parts.slice(1).join('·');
    } else {
      currentGroupsList[idx].venue = text.trim();
    }
  }
}
function moveGroupItem(idx, dir) {
  const newIdx = idx + dir;
  if (newIdx < 0 || newIdx >= currentGroupsList.length) return;
  const item = currentGroupsList.splice(idx, 1)[0];
  currentGroupsList.splice(newIdx, 0, item);
  renderGroupsTable();
}
function removeGroupItem(idx) {
  const target = currentGroupsList[idx];
  if (confirm(`確定要從名冊中刪除小組「${target.fullName}」嗎？\n刪除後記得點擊右上角「儲存小組名冊」送出。`)) {
    currentGroupsList.splice(idx, 1);
    updateGroupZoneFilterOptions();
    renderGroupsTable();
  }
}

function openGroupEditModal() {
  document.getElementById('inputModalZone').value = "";
  document.getElementById('inputModalCode').value = "";
  document.getElementById('inputModalName').value = "";
  document.getElementById('inputModalVenue').value = "n/a";
  document.getElementById('groupEditModal').classList.remove('hidden');
}
function closeGroupEditModal() {
  document.getElementById('groupEditModal').classList.add('hidden');
}
function confirmSaveGroupModal() {
  const zone = document.getElementById('inputModalZone').value.trim();
  const code = document.getElementById('inputModalCode').value.trim();
  let name = document.getElementById('inputModalName').value.trim();
  const slot = document.getElementById('inputModalSlot').value;
  const loc = document.getElementById('inputModalLoc').value;
  const inputVenue = document.getElementById('inputModalVenue').value.trim();
  const venue = (!inputVenue || ["n/a", "na", "常態空間"].includes(inputVenue.toLowerCase())) ? "常態空間" : inputVenue;

  if (!zone || !name) {
    alert("請填寫「所屬牧區」與「小組名稱」！");
    return;
  }
  if (!name.endsWith('小組')) name += '小組';

  const prefix = code ? `${code}.${zone}-` : `${zone}-`;
  const fullName = `${prefix}${name}`;

  const newGroup = {
    fullName: fullName,
    zone: zone,
    shortName: name,
    slot: slot,
    time: slot === 'afternoon' ? '週六下午 (16:00~18:00)' : '週六晚上 (20:00~22:00)',
    loc: loc,
    venue: venue
  };

  currentGroupsList.push(newGroup);
  updateGroupZoneFilterOptions();
  closeGroupEditModal();
  renderGroupsTable();
  alert(`已成功將「${fullName}」加入名冊！請記得點擊右上角「💾 儲存小組名冊」同步至雲端。`);
}

async function saveGroupsRegistry() {
  if (!window.isAdmin) { alert('唯讀權限無法儲存。'); return; }
  const btn = document.getElementById('saveGroupsBtn');
  btn.innerText = "儲存中...";
  btn.disabled = true;

  try {
    await window.db.collection("system_config").doc("groups_registry").set({
      list: currentGroupsList,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    alert(`✅ 成功儲存！共 ${currentGroupsList.length} 個社青小組。\n小組登記頁面 (signup.html) 與後台統計已即時同步更新！`);
  } catch (e) {
    console.error(e);
    alert("儲存失敗，請確認管理員權限與網路連線。");
  } finally {
    btn.innerText = "💾 儲存小組名冊";
    btn.disabled = false;
  }
}

window.addEventListener('DOMContentLoaded', () => {
  loadCurrentConfig();
  loadGroupsRegistry();
});
