// admin-venues 拆檔：venue-admin-data → venues → groups，共用全域範圍，載入順序不能換。
// =========================================================================
// 小組管理 Table 與連動邏輯
// =========================================================================
// 載入當下各小組的簡稱（key 是名冊物件本身，改名、排序後仍認得是同一組），儲存時用來判斷改名與刪除。
let groupNameBaseline = new Map();

// 未指定時依牧區判定；與 venue-data.js 的 groupGender 規則相同。
function groupGender(g) {
  return g.gender || (/^[^-]*(漢威|彥伯|璟佑)/.test(g.zone || g.fullName || '') ? 'brother' : 'sister');
}
function updateGroupGender(idx, gender) {
  if (!currentGroupsList[idx]) return;
  currentGroupsList[idx].gender = gender;
  renderGroupsTable(); // 重畫讓文字顏色跟著換
}

// 回傳 { changes: Map(舊簡稱 → 新簡稱，'' 代表已刪除), list: 簡稱已同步的名冊 }
function planGroupNameChanges(groups, baseline) {
  const rows = groups.map(g => {
    const old = shortGroupName(baseline.get(g) || g.shortName || g.fullName);
    return { g, old, next: shortGroupName(g.fullName) || old };
  });
  const kept = new Set(rows.filter(r => r.old === r.next).map(r => r.old));
  const changes = new Map();
  rows.forEach(r => { if (r.old !== r.next && !kept.has(r.old)) changes.set(r.old, r.next); });
  const present = new Set(groups);
  const stillUsed = new Set(rows.map(r => r.next));
  baseline.forEach((name, g) => {
    const old = shortGroupName(name);
    if (!present.has(g) && !stillUsed.has(old) && !changes.has(old)) changes.set(old, '');
  });
  // formerNames 讓總表仍能把舊紀錄、性別顏色與倒垃圾輪值對到改名後的小組
  const list = rows.map(r => {
    const former = [...new Set([...(r.g.formerNames || []), ...(r.old !== r.next ? [r.old] : [])])].filter(n => n !== r.next);
    return former.length || r.g.formerNames ? { ...r.g, shortName: r.next, formerNames: former } : { ...r.g, shortName: r.next };
  });
  return { changes, list };
}

// 只換常態空間的預設小組；回傳有沒有任何一格被改到。
function applyGroupNameChanges(venues, changes) {
  let changed = false;
  venues.forEach(v => {
    const name = shortGroupName(v.defaultGroup);
    if (name && changes.has(name)) { v.defaultGroup = changes.get(name); changed = true; }
  });
  return changed;
}

async function loadGroupsRegistry() {
  let loaded = true;
  try {
    const doc = await window.db.collection("system_config").doc("groups_registry").get();
    if (doc.exists && doc.data().list && Array.isArray(doc.data().list) && doc.data().list.length > 0) {
      currentGroupsList = doc.data().list;
    } else {
      currentGroupsList = JSON.parse(JSON.stringify(DEFAULT_OFFICIAL_GROUPS));
    }
  } catch (e) {
    loaded = false; // 讀取失敗時不比對，避免誤判刪除而清掉常態空間
    currentGroupsList = JSON.parse(JSON.stringify(DEFAULT_OFFICIAL_GROUPS));
  }
  groupNameBaseline = new Map(loaded ? currentGroupsList.map(g => [g, g.shortName || g.fullName]) : []);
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
  const slotSelect = (g,i) => `<select onchange="updateGroupSlot(${i}, this.value)" class="lfa-select lfa-select-sm" style="font-size:13px;padding:5px 8px;min-width:0"><option value="night" ${g.slot === 'night' ? 'selected' : ''}>週六晚上</option><option value="afternoon" ${g.slot === 'afternoon' ? 'selected' : ''}>週六下午</option></select>`;
  const genderSelect = (g,i) => `<select onchange="updateGroupGender(${i}, this.value)" aria-label="弟兄或姊妹" class="lfa-select lfa-select-sm ${groupGender(g) === 'brother' ? '!text-blue-600 dark:!text-sky-400' : '!text-pink-600 dark:!text-pink-400'}" style="font-size:13px;padding:5px 8px;min-width:0;font-weight:700"><option value="brother" class="text-blue-600 dark:text-sky-400" ${groupGender(g) === 'brother' ? 'selected' : ''}>弟兄</option><option value="sister" class="text-pink-600 dark:text-pink-400" ${groupGender(g) === 'sister' ? 'selected' : ''}>姊妹</option></select>`;
  const controls = i => `<button onclick="moveGroupItem(${i}, -1)" ${i===0?'disabled':''} title="向上移動" class="lfa-icon-btn">▲</button><button onclick="moveGroupItem(${i}, 1)" ${i===currentGroupsList.length-1?'disabled':''} title="向下移動" class="lfa-icon-btn">▼</button>`;
  container.innerHTML = `
    <div class="lfa-hint" style="padding:10px 18px 0">按住左側 ⠿ 拖曳排序，調整後請按「儲存小組名冊」。<span class="hidden sm:inline">電腦版也可使用 ▲ ▼ 按鈕。</span></div>
    <div class="sm:hidden mt-2" style="border-top:1px solid var(--lfa-border)">
      <div id="groupMobileList">${rows.map(({g,i}) => `
        <div class="group-sort-item group-mobile-card px-3 py-3" data-index="${i}">
          <div class="flex items-start gap-2">
            <span class="group-drag-handle lfa-grip leading-8  shrink-0 px-1" title="拖曳排序" aria-label="拖曳排序">⠿</span>
            <div class="min-w-0 flex-1">
              <div contenteditable="true" spellcheck="false" onblur="updateGroupField(${i}, 'fullName', this.innerText)" class="lfa-edit leading-snug" style="font-weight:700;font-size:14px">${escapeHtml(g.fullName)}</div>
            </div>
            ${genderSelect(g,i)}
            ${slotSelect(g,i)}
            <button onclick="removeGroupItem(${i})" title="刪除此小組" class="lfa-icon-btn lfa-icon-danger">✕</button>
          </div>
          <div class="pl-9 pr-1 mt-1 flex items-start gap-2">
            <span class="text-slate-400 text-sm shrink-0">⌖</span>
            <div contenteditable="true" spellcheck="false" onblur="updateGroupVenue(${i}, this.innerText)" class="lfa-edit leading-relaxed flex-1 min-w-0" style="color:var(--lfa-muted);font-size:13px">${escapeHtml(venueText(g))}</div>
          </div>
          
        </div>`).join('')}</div>
    </div>
    <div class="hidden sm:block lfa-table-wrap mt-2" style="border-top:1px solid var(--lfa-border)">
      <table class="matrix-table lfa-table">
        <thead><tr><th class="w-12 text-center">排序</th><th class="w-36">小組全名</th><th class="w-24">弟兄／姊妹</th><th class="w-32">聚會時段</th><th>固定預設場地</th><th class="w-24 text-center">操作</th></tr></thead>
        <tbody id="groupDesktopList">${rows.map(({g,i}) => `<tr class="group-sort-item" data-index="${i}">
          <td class="text-center"><span class="group-drag-handle inline-block lfa-grip  px-1" title="拖曳排序" aria-label="拖曳排序">⠿</span><span class="block lfa-hint" style="font-size:10px">${i+1}</span></td>
          <td style="font-weight:700"><div contenteditable="true" spellcheck="false" onblur="updateGroupField(${i}, 'fullName', this.innerText)" class="lfa-edit leading-tight">${escapeHtml(g.fullName)}</div></td>
          <td>${genderSelect(g,i)}</td>
          <td>${slotSelect(g,i)}</td>
          <td><div contenteditable="true" spellcheck="false" onblur="updateGroupVenue(${i}, this.innerText)" class="lfa-edit" style="color:var(--lfa-muted);font-size:13px">${escapeHtml(venueText(g))}</div></td>
          <td><div class="flex items-center justify-center gap-1">${controls(i)}<button onclick="removeGroupItem(${i})" title="刪除此小組" class="lfa-icon-btn lfa-icon-danger">✕</button></div></td>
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
  if (confirm(`確定要從名冊中刪除小組「${target.fullName}」嗎？\n刪除後記得點擊右上角「儲存小組名冊」送出，該組的常態空間會一併釋放。`)) {
    currentGroupsList.splice(idx, 1);
    updateGroupZoneFilterOptions();
    renderGroupsTable();
  }
}

// 「DC104.名君牧區-名君(週六下午)小組」→ 代號、牧區、簡稱、時段。認不出的部分留空給人工填。
function parseGroupText(text) {
  let rest = String(text || '').normalize('NFKC').trim();
  const take = pattern => {
    const found = rest.match(pattern);
    if (found) rest = (rest.slice(0, found.index) + rest.slice(found.index + found[0].length)).trim();
    return found;
  };
  const time = take(/\(?\s*(?:週|周|星期)六\s*(下午|晚上|晚)\s*\)?/);
  const code = take(/^([A-Za-z]{1,4}\d{2,4})\s*[.、]?\s*/);
  const zone = take(/^([^-–—]*?牧區)\s*[-–—]?\s*/) || take(/^([^-–—]+)[-–—]\s*/);
  const name = rest.replace(/^[-–—.\s]+/, '');
  return {
    code: code ? code[1].toUpperCase() : '',
    zone: zone ? zone[1].trim() : '',
    name: name && !name.endsWith('小組') ? `${name}小組` : name,
    slot: time && time[1] === '下午' ? 'afternoon' : 'night'
  };
}

// 牧區用選單挑，名冊沒有的才手動輸入。實際值一律放在 inputModalZone。
function syncZoneSelect(zone) {
  const zones = Array.from(new Set(currentGroupsList.map(g => g.zone).filter(Boolean)));
  const select = document.getElementById('inputModalZoneSelect');
  const custom = !!zone && !zones.includes(zone);
  select.innerHTML = '<option value="">— 請選擇牧區 —</option>'
    + zones.map(z => `<option value="${escapeAttr(z)}">${escapeAttr(z)}</option>`).join('')
    + '<option value="__new__">＋ 新增牧區…</option>';
  select.value = custom ? '__new__' : zone;
  document.getElementById('inputModalZone').classList.toggle('hidden', !custom);
}
function chooseModalZone(value) {
  const input = document.getElementById('inputModalZone');
  input.value = value === '__new__' ? '' : value;
  input.classList.toggle('hidden', value !== '__new__');
  if (value === '__new__') input.focus();
  updateGroupPreview();
}

function applyPastedGroup(text) {
  const parsed = parseGroupText(text);
  document.getElementById('inputModalCode').value = parsed.code;
  document.getElementById('inputModalZone').value = parsed.zone;
  syncZoneSelect(parsed.zone);
  document.getElementById('inputModalName').value = parsed.name;
  document.getElementById('inputModalSlot').value = parsed.slot;
  updateGroupPreview();
}

// 加入前先顯示最後結果
function updateGroupPreview() {
  const value = id => document.getElementById(id).value.trim();
  const box = document.getElementById('groupModalPreview');
  const zone = value('inputModalZone'), code = value('inputModalCode');
  let name = value('inputModalName');
  if (!zone || !name) { box.innerText = ''; return; }
  if (!name.endsWith('小組')) name += '小組';
  const gender = groupGender({ zone, gender: value('inputModalGender') });
  const time = value('inputModalSlot') === 'afternoon' ? '週六下午' : '週六晚上';
  const duplicate = currentGroupsList.some(g => shortGroupName(g.fullName) === name);
  box.innerText = `將加入：${code ? `${code}.` : ''}${zone}-${name}\n${time}・${gender === 'brother' ? '弟兄（藍色）' : '姊妹（粉紅色）'}`
    + (duplicate ? `\n⚠️ 名冊已有「${name}」，同名會讓總表分不清，請改名。` : '');
}

function openGroupEditModal() {
  document.getElementById('inputModalPaste').value = "";
  document.getElementById('inputModalSlot').value = "night";
  document.getElementById('inputModalLoc').value = "教會本堂";
  document.getElementById('inputModalZone').value = "";
  syncZoneSelect("");
  document.getElementById('inputModalCode').value = "";
  document.getElementById('inputModalName').value = "";
  document.getElementById('inputModalVenue').value = "n/a";
  document.getElementById('inputModalGender').value = "";
  updateGroupPreview();
  document.getElementById('groupEditModal').classList.remove('hidden');
}
function closeGroupEditModal() {
  document.getElementById('groupEditModal').classList.add('hidden');
}
async function confirmSaveGroupModal() {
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
  const gender = document.getElementById('inputModalGender').value;
  if (gender) newGroup.gender = gender;

  currentGroupsList.push(newGroup);
  updateGroupZoneFilterOptions();
  closeGroupEditModal();
  renderGroupsTable();
  await saveGroupsRegistry(); // 加入後直接存雲端，成功或失敗由它提示
}

async function saveGroupsRegistry() {
  if (!window.isAdmin) { alert('唯讀權限無法儲存。'); return; }
  const btn = document.getElementById('saveGroupsBtn');
  btn.innerText = "儲存中...";
  btn.disabled = true;

  try {
    const { changes, list } = planGroupNameChanges(currentGroupsList, groupNameBaseline);
    const config = window.db.collection("system_config");
    const venueKeys = changes.size ? Object.keys(OFFICIAL_SHEET_DEFAULTS) : [];
    // 名冊與常態空間一起成功或一起失敗
    await window.db.runTransaction(async transaction => {
      const docs = await Promise.all(venueKeys.map(key => transaction.get(config.doc(key))));
      transaction.set(config.doc("groups_registry"), {
        list,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      docs.forEach((doc, i) => {
        const saved = doc.exists ? doc.data().list : null;
        const venues = JSON.parse(JSON.stringify(saved && saved.length ? saved : OFFICIAL_SHEET_DEFAULTS[venueKeys[i]]));
        if (!applyGroupNameChanges(venues, changes)) return;
        transaction.set(config.doc(venueKeys[i]), {
          list: venues,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      });
    });
    currentGroupsList.forEach((g, i) => { Object.assign(g, list[i]); });
    groupNameBaseline = new Map(currentGroupsList.map(g => [g, g.shortName]));
    applyGroupNameChanges(currentList, changes); // 畫面上的常態空間同步，保留尚未儲存的其他編輯
    renderVenuesTable();
    const summary = Array.from(changes, ([from, to]) => to ? `${from} → ${to}` : `${from}（已釋放）`).join('\n');
    alert(`✅ 成功儲存！共 ${currentGroupsList.length} 個社青小組。\n小組登記頁面 (signup.html) 與後台統計已即時同步更新！${summary ? `\n\n常態空間連動：\n${summary}` : ''}`);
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
